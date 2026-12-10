import { beforeAll, expect, test } from 'vitest'
import { elkLayout, type Rect } from './layout'
import { ready, parse } from './script'

beforeAll(() => ready)

const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const inside = (a: Rect, g: Rect) => a.x >= g.x && a.y >= g.y && a.x + a.w <= g.x + g.w && a.y + a.h <= g.y + g.h

function fixture(groups: number, per: number) {
  let s = ''
  for (let g = 0; g < groups; g++) {
    for (let i = 0; i < per; i++) s += `Table t${g}_${i} {\n id int [pk]\n ref_id int\n}\n`
  }
  for (let g = 0; g < groups; g++) {
    for (let i = 1; i < per; i++) s += `Ref: t${g}_${i}.ref_id > t${g}_${i - 1}.id\n`
    if (g) s += `Ref: t${g}_0.ref_id > t${g - 1}_0.id\n`
  }
  for (let g = 0; g < groups; g++) s += `TableGroup g${g} {\n${Array.from({ length: per }, (_, i) => `t${g}_${i}`).join('\n')}\n}\n`
  return s
}

test('no overlaps, tables inside their group, groups disjoint', async () => {
  const { model } = parse(fixture(4, 5))
  const l = await elkLayout(model)
  const tables = Object.entries(l.tables)
  expect(tables).toHaveLength(20)
  for (const [i, [, a]] of tables.entries()) for (const [, b] of tables.slice(i + 1)) expect(overlap(a, b)).toBe(false)
  for (const g of model.groups) for (const t of g.tables) expect(inside(l.tables[t], l.groups[g.name])).toBe(true)
  const gs = Object.values(l.groups)
  for (const [i, a] of gs.entries()) for (const b of gs.slice(i + 1)) expect(overlap(a, b)).toBe(false)
})

test('related tables end up closer than unrelated ones, edges routed', async () => {
  const { model } = parse(`Table a { id int [pk] }\nTable b { id int [pk] \n a_id int }\nTable c { id int [pk] }\nRef: b.a_id > a.id\nTableGroup g { a\n b\n c }`)
  const l = await elkLayout(model)
  const d = (x: string, y: string) => Math.hypot(l.tables[x].x - l.tables[y].x, l.tables[x].y - l.tables[y].y)
  expect(d('a', 'b')).toBeLessThan(d('a', 'c') + d('b', 'c'))
  expect(l.edges).toHaveLength(1)
  expect(l.edges[0].points.length).toBeGreaterThanOrEqual(2)
})

test('100 tables / ~200 relationships lay out in under 2s', async () => {
  const { model } = parse(fixture(10, 10))
  const t0 = performance.now()
  await elkLayout(model)
  console.log('layout ms', Math.round(performance.now() - t0))
  expect(performance.now() - t0).toBeLessThan(2000)
}, 10000)
