import { beforeAll, expect, test } from 'vitest'
import { elkLayout } from './layout'
import { groupOrder, moveTable, reconcile } from './scene'
import { ready, parse } from './script'

beforeAll(() => ready)

const base = 'Table a { id int [pk] }\nTable b { id int [pk]\n a_id int }\nRef: b.a_id > a.id\nTableGroup g { a\n b }\n'

test('existing positions survive edits; new table lands next to its neighbor without overlap', async () => {
  const m1 = parse(base).model
  const l1 = await elkLayout(m1)
  const m2 = parse(base.replace('TableGroup g', 'Table c { id int\n a_id int }\nRef: c.a_id > a.id\nTableGroup g') .replace('b }', 'b\n c }')).model
  const l2 = reconcile(l1, m2)
  expect(l2.tables.a).toEqual(l1.tables.a)
  expect(l2.tables.b).toEqual(l1.tables.b)
  const { a, b, c } = l2.tables
  expect(c.x).toBeGreaterThan(a.x)
  for (const o of [a, b]) expect(c.x < o.x + o.w && o.x < c.x + c.w && c.y < o.y + o.h && o.y < c.y + c.h).toBe(false)
  expect(l2.groups.g.x).toBeLessThanOrEqual(Math.min(a.x, b.x, c.x))
})

test('dragging re-routes only edges of the moved table and the group follows', async () => {
  const m = parse(base).model
  const l = await elkLayout(m)
  const l2 = moveTable(l, m, 'b', l.tables.b.x + 500, l.tables.b.y + 300)
  expect(l2.edges[0].points).not.toEqual(l.edges[0].points)
  expect(l2.groups.g.x + l2.groups.g.w).toBeGreaterThanOrEqual(l2.tables.b.x + l2.tables.b.w)
})

test('groupOrder follows rows top to bottom, left to right, regardless of script order', () => {
  const model = parse('Table a { id int }\nTable b { id int }\nTable c { id int }\nTable d { id int }\nTableGroup g1 { a }\nTableGroup g2 { b }\nTableGroup g3 { c }\nTableGroup g4 { d }').model
  const box = (x: number, y: number, h = 100) => ({ x, y, w: 100, h })
  // script order g1..g4; layout: g3 top-left, g1 top-right, g4 second row left (a bit lower), g2 second row right
  const l = { tables: {}, edges: [], groups: { g1: box(300, 0), g2: box(300, 220), g3: box(0, 10), g4: box(0, 230) } }
  expect(groupOrder(l, model)).toEqual(['g3', 'g1', 'g4', 'g2'])
  expect(groupOrder({ ...l, groups: {} }, model)).toEqual(['g1', 'g2', 'g3', 'g4'])
})
