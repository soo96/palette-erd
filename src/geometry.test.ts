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
