import ELK from 'elkjs/lib/elk.bundled.js'
import { packGroup } from './pack'
import type { Model, Table } from './script'

export type Rect = { x: number; y: number; w: number; h: number }
export type Layout = {
  groups: Record<string, Rect>
  tables: Record<string, Rect>
  edges: { from: string; to: string; points: { x: number; y: number }[]; sig?: string; rough?: boolean }[]
}

export const CARD_W = 180
export const ROW_H = 22
export const HEAD_H = 30
// Card width from its text (no DOM, so layout stays testable): wide glyphs (CJK) count double.
// ponytail: char-count estimate for system-ui 14px bold header / 12px rows; swap for real text measurement if it drifts.
const units = (s: string) => [...s].reduce((n, c) => n + ((c.codePointAt(0) ?? 0) >= 0x1100 ? 2 : 1), 0)
export function cardWidth(t: Table): number {
  const head = units(t.name) * 8.6 + 28
  const rows = Math.max(0, ...t.fields.map((f) => units(f.name) * 6.9 + units(f.type) * 6.6 + (f.pk ? 22 : 0) + 44))
  return Math.min(480, Math.max(CARD_W, Math.ceil(Math.max(head, rows))))
}
export const cardHeight = (fields: number) => HEAD_H + fields * ROW_H + 6

// ponytail: placeholder grid per group, replaced by ELK in M2
export function gridLayout(model: Model): Layout {
  const layout: Layout = { groups: {}, tables: {}, edges: [] }
  const byName = Object.fromEntries(model.tables.map((t) => [t.name, t]))
  let y = 0
  for (const g of model.groups) {
    let x = 20, rowH = 0, maxX = 0
    const top = y + 40
    let cy = top
    for (const n of g.tables) {
      const h = cardHeight(byName[n].fields.length)
      layout.tables[n] = { x, y: cy, w: CARD_W, h }
      x += CARD_W + 20; rowH = Math.max(rowH, h); maxX = Math.max(maxX, x)
      if (x > 800) { x = 20; cy += rowH + 20; rowH = 0 }
    }
    const bottom = cy + rowH
    layout.groups[g.name] = { x: 0, y, w: Math.max(maxX, 220), h: bottom - y + 20 }
    y = bottom + 60
  }
  return layout
}

export const sigOf = (l: Layout, a: string, b: string) => JSON.stringify([l.tables[a], l.tables[b]])

const PAD = { top: 40, side: 20, bottom: 20 }
const FLOW = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.aspectRatio': '1.6',
  'elk.layered.wrapping.strategy': 'MULTI_EDGE',
  'elk.spacing.nodeNode': '30',
  'elk.layered.spacing.nodeNodeBetweenLayers': '60',
  'elk.spacing.componentComponent': '40',
}
// A group whose layered layout is shaped worse than this (width/height) is re-packed compactly instead:
// a hub table referenced by dozens of tables otherwise becomes one very tall column.
const MIN_RATIO = 0.5, MAX_RATIO = 2.6, PACK_MIN_TABLES = 6

type Inner = { w: number; h: number; tables: Record<string, Rect>; edges: Layout['edges'] } // relative to the group's origin

const uniquePairs = (pairs: [string, string][]) => {
  const seen = new Set<string>()
  return pairs.filter(([a, b]) => a !== b && !seen.has(a + '>' + b) && seen.add(a + '>' + b))
}

async function layoutInside(elk: InstanceType<typeof ELK>, tables: Table[], pairs: [string, string][]): Promise<Inner> {
  const boxes = tables.map((t) => ({ id: t.name, w: cardWidth(t), h: cardHeight(t.fields.length) }))
  const names = new Set(boxes.map((b) => b.id))
  const edges = pairs.filter(([a, b]) => names.has(a) && names.has(b))
  const res: any = await elk.layout({
    id: 'g',
    layoutOptions: { ...FLOW, 'elk.padding': `[top=${PAD.top},left=${PAD.side},bottom=${PAD.bottom},right=${PAD.side}]` },
    children: boxes.map((b) => ({ id: b.id, width: b.w, height: b.h })),
    edges: edges.map(([a, b], i) => ({ id: `e${i}`, sources: [a], targets: [b] })),
  } as any)
  const ratio = res.width / res.height
  if (boxes.length >= PACK_MIN_TABLES && (ratio < MIN_RATIO || ratio > MAX_RATIO)) {
    const placed = packGroup(boxes, edges)
    const out: Record<string, Rect> = {}
    for (const [id, r] of Object.entries(placed)) out[id] = { ...r, x: r.x + PAD.side, y: r.y + PAD.top }
    const rs = Object.values(out)
    // packed groups have no routed edges; reconcile() draws them with simple routes
    return { w: Math.max(...rs.map((r) => r.x + r.w)) + PAD.side, h: Math.max(...rs.map((r) => r.y + r.h)) + PAD.bottom, tables: out, edges: [] }
  }
  const tablesOut: Record<string, Rect> = {}
  for (const c of res.children) tablesOut[c.id] = { x: c.x, y: c.y, w: c.width, h: c.height }
  const routed: Layout['edges'] = []
  for (const e of (res.edges ?? []) as any[]) {
    const sec = e.sections?.[0]
    if (sec) routed.push({ from: e.sources[0], to: e.targets[0], points: [sec.startPoint, ...(sec.bendPoints ?? []), sec.endPoint].map((p: any) => ({ x: p.x, y: p.y })) })
  }
  return { w: res.width, h: res.height, tables: tablesOut, edges: routed }
}

// Two stages: (1) each group is laid out on its own, (2) the group boxes are placed as nodes, joined by the
// relationships that cross between groups. Cross-group edges are routed later by reconcile().
// ponytail: runs on the main thread; move to a Web Worker if 100-table layout blocks the UI.
export async function elkLayout(model: Model): Promise<Layout> {
  const elk = new ELK()
  const byName = Object.fromEntries(model.tables.map((t) => [t.name, t]))
  const groupOf = Object.fromEntries(model.groups.flatMap((g) => g.tables.map((t) => [t, g.name])))
  const pairs = uniquePairs(model.relationships.map((r) => [r.from.table, r.to.table] as [string, string]))
  const groups = model.groups.filter((g) => g.tables.length)
  const inner = await Promise.all(groups.map((g) => layoutInside(elk, g.tables.map((n) => byName[n]), pairs)))

  const crossing = uniquePairs(pairs.filter(([a, b]) => groupOf[a] && groupOf[b] && groupOf[a] !== groupOf[b]).map(([a, b]) => [`group:${groupOf[a]}`, `group:${groupOf[b]}`] as [string, string]))
  const root: any = await elk.layout({
    id: 'root',
    layoutOptions: { ...FLOW, 'elk.spacing.nodeNode': '50', 'elk.layered.spacing.nodeNodeBetweenLayers': '80' },
    children: groups.map((g, i) => ({ id: `group:${g.name}`, width: inner[i].w, height: inner[i].h })),
    edges: crossing.map(([a, b], i) => ({ id: `x${i}`, sources: [a], targets: [b] })),
  } as any)

  const layout: Layout = { groups: {}, tables: {}, edges: [] }
  const at = new Map<string, { x: number; y: number }>()
  for (const c of root.children as any[]) {
    const name = c.id.slice(6)
    layout.groups[name] = { x: c.x, y: c.y, w: c.width, h: c.height }
    at.set(name, { x: c.x, y: c.y })
  }
  groups.forEach((g, i) => {
    const o = at.get(g.name)!
    for (const [id, r] of Object.entries(inner[i].tables)) layout.tables[id] = { ...r, x: r.x + o.x, y: r.y + o.y }
    for (const e of inner[i].edges) layout.edges.push({ ...e, points: e.points.map((p) => ({ x: p.x + o.x, y: p.y + o.y })) })
  })
  for (const e of layout.edges) e.sig = sigOf(layout, e.from, e.to)
  return layout
}
