export type Pt = { x: number; y: number }

// Polyline -> SVG path with rounded bends of radius r (clamped to half of the adjacent segments).
export function roundedPath(pts: Pt[], r: number): string {
  if (pts.length < 2) return ''
  let d = `M${pts[0].x} ${pts[0].y}`
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = pts[i - 1], b = pts[i + 1]
    const la = Math.hypot(p.x - a.x, p.y - a.y), lb = Math.hypot(b.x - p.x, b.y - p.y)
    if (la === 0 || lb === 0) continue
    const k = Math.min(r, la / 2, lb / 2)
    const s = { x: p.x + ((a.x - p.x) / la) * k, y: p.y + ((a.y - p.y) / la) * k }
    const e = { x: p.x + ((b.x - p.x) / lb) * k, y: p.y + ((b.y - p.y) / lb) * k }
    d += `L${s.x} ${s.y}Q${p.x} ${p.y} ${e.x} ${e.y}`
  }
  const last = pts[pts.length - 1]
  return d + `L${last.x} ${last.y}`
}

// Crow's foot (many) or bar (one) at `end`, pointing away from `from`.
export function endMarker(end: Pt, from: Pt, many: boolean): string {
  const len = Math.hypot(end.x - from.x, end.y - from.y) || 1
  const ux = (end.x - from.x) / len, uy = (end.y - from.y) / len // direction into the table
  const px = -uy, py = ux
  const at = (t: number, s: number) => `${end.x - ux * t + px * s} ${end.y - uy * t + py * s}`
  if (many) return `M${at(12, 0)}L${at(0, 7)}M${at(12, 0)}L${at(0, -7)}M${at(12, 0)}L${at(0, 0)}`
  return `M${at(10, 6)}L${at(10, -6)}`
}

// Transform that frames rect in a viewport with margin.
export function focusTransform(rect: { x: number; y: number; w: number; h: number }, vw: number, vh: number, margin = 60, maxK = 2) {
  const k = Math.min((vw - margin * 2) / rect.w, (vh - margin * 2) / rect.h, maxK)
  return { k, x: vw / 2 - (rect.x + rect.w / 2) * k, y: vh / 2 - (rect.y + rect.h / 2) * k }
}

type R = { x: number; y: number; w: number; h: number }

// Simple orthogonal route between two cards, used when ELK's route is stale (a card moved or was added).
export function routeEdge(a: R, b: R): Pt[] {
  const ay = a.y + a.h / 2, by = b.y + b.h / 2
  let pts: Pt[]
  if (a.x + a.w <= b.x) {
    const mx = (a.x + a.w + b.x) / 2
    pts = [{ x: a.x + a.w, y: ay }, { x: mx, y: ay }, { x: mx, y: by }, { x: b.x, y: by }]
  } else if (b.x + b.w <= a.x) {
    const mx = (b.x + b.w + a.x) / 2
    pts = [{ x: a.x, y: ay }, { x: mx, y: ay }, { x: mx, y: by }, { x: b.x + b.w, y: by }]
  } else {
    const ox = Math.max(a.x + a.w, b.x + b.w) + 30
    pts = [{ x: a.x + a.w, y: ay }, { x: ox, y: ay }, { x: ox, y: by }, { x: b.x + b.w, y: by }]
  }
  return pts.filter((p, i) => i === 0 || p.x !== pts[i - 1].x || p.y !== pts[i - 1].y)
}

// Orthogonal A* route from card a to card b that goes around every card in `obstacles` (a and b included).
// Leaves a's and b's side ports horizontally. Grid of STEP px; bends cost extra so routes stay simple.
// Falls back to routeEdge when no path is found. ponytail: no edge-to-edge channel separation (parallel edges may overlap).
const STEP = 12, BEND = 6, MARGIN = 8
export function routeAround(a: R, b: R, obstacles: R[]): Pt[] {
  const ay = a.y + a.h / 2, by = b.y + b.h / 2
  const aRight = a.x + a.w <= b.x || !(b.x + b.w <= a.x) // a leaves via its right side unless b is fully to its left
  const bRight = b.x + b.w <= a.x ? true : !(a.x + a.w <= b.x) // b is entered from its right side when b is left of a, or when they overlap horizontally
  const pa = { x: aRight ? a.x + a.w : a.x, y: ay }, pb = { x: bRight ? b.x + b.w : b.x, y: by }
  const sa = { x: pa.x + (aRight ? STEP : -STEP), y: pa.y }, sb = { x: pb.x + (bRight ? STEP : -STEP), y: pb.y }
  for (const pad of [260, 1200]) {
    const bx = Math.min(sa.x, sb.x, pa.x, pb.x) - pad, by0 = Math.min(sa.y, sb.y) - pad
    // grid origin aligned to the start port, so the first leg is exactly straight
    const x0 = sa.x - Math.ceil((sa.x - bx) / STEP) * STEP, y0 = sa.y - Math.ceil((sa.y - by0) / STEP) * STEP
    const path = search(sa, sb, obstacles, x0, y0, Math.max(sa.x, sb.x, pa.x, pb.x) + pad, Math.max(sa.y, sb.y) + pad)
    if (path) return tidy(orthogonal([pa, ...path, pb]))
  }
  return routeEdge(a, b)
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]]

function search(s: Pt, g: Pt, obstacles: R[], x0: number, y0: number, x1: number, y1: number): Pt[] | null {
  const W = Math.ceil((x1 - x0) / STEP) + 1, H = Math.ceil((y1 - y0) / STEP) + 1
  const blocked = new Uint8Array(W * H)
  for (const o of obstacles) {
    const cx0 = Math.max(0, Math.floor((o.x - MARGIN - x0) / STEP)), cx1 = Math.min(W - 1, Math.ceil((o.x + o.w + MARGIN - x0) / STEP))
    const cy0 = Math.max(0, Math.floor((o.y - MARGIN - y0) / STEP)), cy1 = Math.min(H - 1, Math.ceil((o.y + o.h + MARGIN - y0) / STEP))
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const px = x0 + cx * STEP, py = y0 + cy * STEP
      if (px > o.x - MARGIN && px < o.x + o.w + MARGIN && py > o.y - MARGIN && py < o.y + o.h + MARGIN) blocked[cy * W + cx] = 1
    }
  }
  const cell = (p: Pt) => ({ cx: Math.round((p.x - x0) / STEP), cy: Math.round((p.y - y0) / STEP) })
  const S = cell(s), G = cell(g)
  if (S.cx < 0 || S.cy < 0 || S.cx >= W || S.cy >= H || G.cx < 0 || G.cy < 0 || G.cx >= W || G.cy >= H) return null
  blocked[S.cy * W + S.cx] = 0; blocked[G.cy * W + G.cx] = 0 // ports sit just outside their card
  const N = W * H * 4
  const dist = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1)
  const heap: [number, number][] = [] // [f, state]
  const push = (f: number, st: number) => { heap.push([f, st]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m } } return top }
  const h = (cx: number, cy: number) => Math.abs(cx - G.cx) + Math.abs(cy - G.cy)
  const startDir = s.x < g.x ? 0 : 1 // leave in the direction away from the card; the first step keeps it
  const st0 = (S.cy * W + S.cx) * 4 + startDir
  dist[st0] = 0; push(h(S.cx, S.cy), st0)
  let end = -1
  while (heap.length) {
    const [, st] = pop()
    const dir = st & 3, idx = st >> 2, cx = idx % W, cy = (idx / W) | 0
    if (cx === G.cx && cy === G.cy) { end = st; break }
    for (let d = 0; d < 4; d++) {
      const nx = cx + DIRS[d][0], ny = cy + DIRS[d][1]
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || blocked[ny * W + nx]) continue
      const ns = (ny * W + nx) * 4 + d
      const nd = dist[st] + 1 + (d === dir ? 0 : BEND)
      if (nd < dist[ns]) { dist[ns] = nd; prev[ns] = st; push(nd + h(nx, ny), ns) }
    }
  }
  if (end < 0) return null
  const pts: Pt[] = []
  for (let st = end; st >= 0; st = prev[st]) { const idx = st >> 2; pts.push({ x: x0 + (idx % W) * STEP, y: y0 + ((idx / W) | 0) * STEP }) }
  return pts.reverse()
}

// Inserts a corner wherever two consecutive points are not axis-aligned (only next to the ports, where the card
// side and the grid differ): the first leg leaves horizontally, the last leg arrives horizontally.
function orthogonal(pts: Pt[]): Pt[] {
  const out: Pt[] = [pts[0]]
  for (let i = 1; i < pts.length; i++) {
    const p = out[out.length - 1], q = pts[i]
    if (p.x !== q.x && p.y !== q.y) out.push(i === pts.length - 1 ? { x: p.x, y: q.y } : { x: q.x, y: p.y })
    out.push(q)
  }
  return out
}

// Drops collinear and duplicate points, and snaps the tiny grid-alignment jogs next to the ports flat.
function tidy(pts: Pt[]): Pt[] {
  const out: Pt[] = []
  for (const p of pts) {
    if (out.length && out[out.length - 1].x === p.x && out[out.length - 1].y === p.y) continue
    out.push(p)
  }
  return out.filter((p, i) => {
    if (i === 0 || i === out.length - 1) return true
    const a = out[i - 1], b = out[i + 1]
    return !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y))
  })
}
