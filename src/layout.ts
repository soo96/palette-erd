import ELK from 'elkjs/lib/elk.bundled.js'
import type { Model, Table } from './script'

export type Rect = { x: number; y: number; w: number; h: number }
export type Layout = {
  groups: Record<string, Rect>
  tables: Record<string, Rect>
  edges: { from: string; to: string; points: { x: number; y: number }[]; sig?: string }[]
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

const PAD = '[top=40,left=20,bottom=20,right=20]'
const OPTS = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.hierarchyHandling': 'SEPARATE_CHILDREN',
  'elk.aspectRatio': '1.6',
  'elk.layered.wrapping.strategy': 'MULTI_EDGE',
  'elk.spacing.nodeNode': '30',
  'elk.layered.spacing.nodeNodeBetweenLayers': '60',
  'elk.spacing.componentComponent': '40',
}

// Group-first: groups are compound nodes, tables inside, cross-group edges routed by ELK (INCLUDE_CHILDREN).
// ponytail: runs on the main thread; move to a Web Worker if 100-table layout blocks the UI.
export async function elkLayout(model: Model): Promise<Layout> {
  const byName = Object.fromEntries(model.tables.map((t) => [t.name, t]))
  const seen = new Set<string>()
  const edges = model.relationships.flatMap((r) => {
    const key = `${r.from.table}>${r.to.table}`
    if (r.from.table === r.to.table || seen.has(key)) return []
    seen.add(key)
    return [{ id: key, sources: [r.from.table], targets: [r.to.table] }]
  })
  const graph = await new ELK().layout({
    id: 'root',
    layoutOptions: OPTS,
    children: model.groups.map((g) => ({
      id: `group:${g.name}`,
      layoutOptions: { ...OPTS, 'elk.padding': PAD },
      children: g.tables.map((n) => ({ id: n, width: cardWidth(byName[n]), height: cardHeight(byName[n].fields.length) })),
    })),
    edges,
  } as any)
  const layout: Layout = { groups: {}, tables: {}, edges: [] }
  const origin: Record<string, { x: number; y: number }> = { root: { x: 0, y: 0 } }
  for (const g of graph.children as any[]) {
    origin[g.id] = { x: g.x, y: g.y }
    layout.groups[g.id.slice(6)] = { x: g.x, y: g.y, w: g.width, h: g.height }
    for (const t of g.children ?? []) {
      layout.tables[t.id] = { x: g.x + t.x, y: g.y + t.y, w: t.width, h: t.height }
      origin[t.id] = { x: g.x + t.x, y: g.y + t.y }
    }
  }
  for (const e of (graph.edges ?? []) as any[]) {
    const o = origin[e.container ?? 'root'] ?? origin.root
    const sec = e.sections?.[0]
    if (!sec) continue
    const pts = [sec.startPoint, ...(sec.bendPoints ?? []), sec.endPoint].map((p: any) => ({ x: p.x + o.x, y: p.y + o.y }))
    layout.edges.push({ from: e.sources[0], to: e.targets[0], points: pts, sig: sigOf(layout, e.sources[0], e.targets[0]) })
  }
  return layout
}
