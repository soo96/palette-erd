import { expect, test } from 'vitest'
import { focusTransform, roundedPath } from './geometry'

test('roundedPath rounds the bend and keeps endpoints', () => {
  const d = roundedPath([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], 8)
  expect(d).toBe('M0 0L92 0Q100 0 100 8L100 100')
})

test('radius clamps to half of a short segment', () => {
  expect(roundedPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 100 }], 8)).toContain('L5 0Q10 0 10 5')
})

test('focusTransform centers the rect', () => {
  const t = focusTransform({ x: 100, y: 100, w: 200, h: 100 }, 1000, 600, 0)
  expect(t.x + 200 * t.k).toBeCloseTo(500)
  expect(t.y + 150 * t.k).toBeCloseTo(300)
})

test('focusTransform caps the zoom and stays centered', () => {
  const t = focusTransform({ x: 0, y: 0, w: 100, h: 100 }, 1000, 600, 0, 1)
  expect(t.k).toBe(1)
  expect(t.x + 50 * t.k).toBeCloseTo(500)
})

import { routeAround, routeEdge } from './geometry'

type Box = { x: number; y: number; w: number; h: number }
const crosses = (p: { x: number; y: number }, q: { x: number; y: number }, r: Box) => {
  // axis-aligned segment p-q against the open interior of r
  const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y)
  return x0 < r.x + r.w && x1 > r.x && y0 < r.y + r.h && y1 > r.y
}

test('routeAround goes around cards in the way, stays orthogonal, and ends on the card sides', () => {
  const a = { x: 0, y: 100, w: 100, h: 60 }, b = { x: 600, y: 100, w: 100, h: 60 }
  const wall = [{ x: 250, y: 0, w: 120, h: 400 }, { x: 420, y: 60, w: 80, h: 200 }]
  const pts = routeAround(a, b, [a, b, ...wall])
  expect(pts[0]).toEqual({ x: 100, y: 130 })
  expect(pts[pts.length - 1]).toEqual({ x: 600, y: 130 })
  for (let i = 1; i < pts.length; i++) {
    expect(pts[i].x === pts[i - 1].x || pts[i].y === pts[i - 1].y).toBe(true)
    for (const o of [a, b, ...wall]) expect(crosses(pts[i - 1], pts[i], o)).toBe(false)
  }
  // the naive route would have cut straight through the wall
  const naive = routeEdge(a, b)
  expect(naive.some((p, i) => i && crosses(naive[i - 1], p, wall[0]))).toBe(true)
})

test('routeAround falls back gracefully when the target is boxed in', () => {
  const a = { x: 0, y: 0, w: 100, h: 60 }, b = { x: 500, y: 0, w: 100, h: 60 }
  const cage = [{ x: 380, y: -2000, w: 20, h: 4000 }]
  const pts = routeAround(a, b, [a, b, ...cage])
  expect(pts.length).toBeGreaterThanOrEqual(2)
})
