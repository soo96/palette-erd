import type { Rect } from './layout'

type Box = { id: string; w: number; h: number }
type Pair = [string, string]

// Compact placement for one group: connected tables are ordered breadth-first from their most connected table,
// the order is arranged middle-out (hubs end up in the middle), then packed row by row into a roughly `aspect`-shaped block.
// Sizes are exact, so nothing overlaps. Returns positions relative to (0,0).
// ponytail: edge-agnostic beyond the ordering (no crossing minimization); good for hub-and-spoke groups.
export function packGroup(boxes: Box[], pairs: Pair[], aspect = 1.6, gap = 30): Record<string, Rect> {
  const byId = new Map(boxes.map((b) => [b.id, b]))
  const adj = new Map<string, Set<string>>(boxes.map((b) => [b.id, new Set()]))
  for (const [a, b] of pairs) if (a !== b && adj.has(a) && adj.has(b)) { adj.get(a)!.add(b); adj.get(b)!.add(a) }
  const deg = (id: string) => adj.get(id)!.size
  const seen = new Set<string>()
  const comps: string[][] = []
  for (const start of [...boxes].sort((p, q) => deg(q.id) - deg(p.id)).map((b) => b.id)) {
    if (seen.has(start)) continue
    const order: string[] = []
    const queue = [start]
    seen.add(start)
    while (queue.length) {
      const id = queue.shift()!
      order.push(id)
      for (const n of [...adj.get(id)!].sort((p, q) => deg(q) - deg(p))) if (!seen.has(n)) { seen.add(n); queue.push(n) }
    }
    comps.push(order)
  }
  const order = comps.sort((a, b) => b.length - a.length).flat()
  const area = boxes.reduce((s, b) => s + (b.w + gap) * (b.h + gap), 0)
  const rowW = Math.max(Math.sqrt(area * aspect), ...boxes.map((b) => b.w))
  const place = (list: string[]) => {
    const out: Record<string, Rect> = {}
    let x = 0, y = 0, rowH = 0
    for (const id of list) {
      const b = byId.get(id)!
      if (x > 0 && x + b.w > rowW) { x = 0; y += rowH + gap; rowH = 0 }
      out[id] = { x, y, w: b.w, h: b.h }
      x += b.w + gap
      rowH = Math.max(rowH, b.h)
    }
    return out
  }
  // The rest are ordered middle-out (closest to the hub nearest the middle); the hub (order[0]) is then tried at
  // every slot and kept where it lands closest to the center of the packed block.
  const [hub, ...rest] = order
  const arranged: string[] = []
  rest.forEach((id, i) => (i % 2 ? arranged.push(id) : arranged.unshift(id)))
  let best = place(order), bestD = Infinity
  for (let k = 0; k <= arranged.length; k++) {
    const out = place([...arranged.slice(0, k), hub, ...arranged.slice(k)])
    const rs = Object.values(out)
    const cx = Math.max(...rs.map((r) => r.x + r.w)) / 2, cy = Math.max(...rs.map((r) => r.y + r.h)) / 2
    const h = out[hub]
    const d = Math.hypot(h.x + h.w / 2 - cx, h.y + h.h / 2 - cy)
    if (d < bestD) { best = out; bestD = d }
  }
  return best
}
