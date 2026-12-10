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
