import { cardHeight, cardWidth, sigOf, type Layout, type Rect } from './layout'
import { routeAround, routeEdge } from './geometry'
import type { Model } from './script'

const PAD = { top: 40, side: 20, bottom: 20 }

// Group boxes are derived: the bounding box of their tables, so dragging a table keeps its group around it.
function fitGroups(l: Layout, model: Model) {
  l.groups = {}
  for (const g of model.groups) {
    const rs = g.tables.map((t) => l.tables[t]).filter(Boolean)
    if (!rs.length) continue
    const x = Math.min(...rs.map((r) => r.x)) - PAD.side, y = Math.min(...rs.map((r) => r.y)) - PAD.top
    l.groups[g.name] = { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) + PAD.side - x, h: Math.max(...rs.map((r) => r.y + r.h)) + PAD.bottom - y }
  }
}

// Careful route around every card; the cheap routeEdge is used while a drag is in progress (then refine()).
const routeFor = (l: Layout, a: string, b: string) => routeAround(l.tables[a], l.tables[b], Object.values(l.tables))

const hits = (a: Rect, b: Rect, m = 20) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m

// Keeps existing positions (pins), places new tables next to a related table, re-routes stale edges.
export function reconcile(prev: Layout, model: Model): Layout {
  const l: Layout = { groups: {}, tables: {}, edges: [] }
  const neighbor = (t: string) => {
    for (const r of model.relationships) {
      const o = r.from.table === t ? r.to.table : r.to.table === t ? r.from.table : null
      if (o && l.tables[o]) return l.tables[o]
    }
  }
  for (const t of model.tables) {
    const old = prev.tables[t.name]
    if (old) l.tables[t.name] = { ...old, w: cardWidth(t), h: cardHeight(t.fields.length) }
  }
  for (const t of model.tables) {
    if (l.tables[t.name]) continue
    const n = neighbor(t.name)
    const all = Object.values(l.tables)
    const bottom = all.length ? Math.max(...all.map((r) => r.y + r.h)) : 0
    const r: Rect = n ? { x: n.x + n.w + 60, y: n.y, w: cardWidth(t), h: cardHeight(t.fields.length) } : { x: 0, y: bottom + 60, w: cardWidth(t), h: cardHeight(t.fields.length) }
    while (Object.values(l.tables).some((o) => hits(r, o))) r.y += 30
    l.tables[t.name] = r
  }
  fitGroups(l, model)
  const old = new Map(prev.edges.map((e) => [e.from + '>' + e.to, e]))
  const seen = new Set<string>()
  for (const r of model.relationships) {
    const a = r.from.table, b = r.to.table, key = a + '>' + b
    if (a === b || seen.has(key)) continue
    seen.add(key)
    const o = old.get(key)
    const sig = sigOf(l, a, b)
    l.edges.push(o && o.sig === sig && !o.rough ? o : { from: a, to: b, points: routeFor(l, a, b), sig })
  }
  return l
}

export function moveTable(l: Layout, model: Model, name: string, x: number, y: number): Layout {
  const n: Layout = { ...l, tables: { ...l.tables, [name]: { ...l.tables[name], x, y } } }
  fitGroups(n, model)
  n.edges = l.edges.map((e) => {
    if (e.from !== name && e.to !== name) return e
    const sig = sigOf(n, e.from, e.to)
    return { ...e, points: routeEdge(n.tables[e.from], n.tables[e.to]), sig, rough: true }
  })
  return n
}

// Group names in reading order of the layout: rows top to bottom, left to right within a row.
// A group joins the current row while its top is above the middle of the row's first group.
export function groupOrder(l: Layout, model: Model): string[] {
  const gs = model.groups.filter((g) => l.groups[g.name]).map((g) => ({ name: g.name, r: l.groups[g.name] })).sort((a, b) => a.r.y - b.r.y || a.r.x - b.r.x)
  const rows: typeof gs[] = []
  for (const g of gs) {
    const row = rows[rows.length - 1]
    if (row && g.r.y < row[0].r.y + row[0].r.h / 2) row.push(g)
    else rows.push([g])
  }
  const ordered = rows.flatMap((row) => row.sort((a, b) => a.r.x - b.r.x)).map((g) => g.name)
  return [...ordered, ...model.groups.map((g) => g.name).filter((n) => !ordered.includes(n))] // groups without a box yet keep script order
}

// Moves a whole group by (dx, dy), computed from the layout at the start of the drag.
// Edges between two moved tables keep their routed shape (translated); edges to other tables are re-routed.
export function moveGroup(start: Layout, model: Model, group: string, dx: number, dy: number): Layout {
  const names = new Set(model.groups.find((g) => g.name === group)?.tables ?? [])
  const n: Layout = { ...start, tables: { ...start.tables } }
  for (const t of names) if (start.tables[t]) n.tables[t] = { ...start.tables[t], x: start.tables[t].x + dx, y: start.tables[t].y + dy }
  fitGroups(n, model)
  n.edges = start.edges.map((e) => {
    const a = names.has(e.from), b = names.has(e.to)
    if (!a && !b) return e
    const inner = a && b
    const points = inner ? e.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) : routeEdge(n.tables[e.from], n.tables[e.to])
    return { ...e, points, sig: sigOf(n, e.from, e.to), rough: inner ? e.rough : true }
  })
  return n
}

// After a drag: replaces the cheap routes made while dragging with careful ones.
export function refine(l: Layout): Layout {
  if (!l.edges.some((e) => e.rough)) return l
  return { ...l, edges: l.edges.map((e) => (e.rough ? { ...e, points: routeFor(l, e.from, e.to), sig: sigOf(l, e.from, e.to), rough: false } : e)) }
}
