import { beforeAll, expect, test } from 'vitest'
import { cardWidth, elkLayout, type Rect } from './layout'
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

test('card width grows for long names and wide glyphs, and layout respects it', async () => {
  const { model } = parse('Table honey_routine_survey_log_with_a_really_long_name {\n id int [pk]\n created_at timestamptz\n}\nTable 사용자_설문_응답_로그_테이블 {\n id int\n}\nTable t {\n id int\n}\nTableGroup g { honey_routine_survey_log_with_a_really_long_name\n 사용자_설문_응답_로그_테이블\n t }')
  const [long, cjk, short] = model.tables.map(cardWidth)
  expect(short).toBe(180)
  expect(long).toBeGreaterThan(300)
  expect(cjk).toBeGreaterThan(180)
  const l = await elkLayout(model)
  expect(l.tables[model.tables[0].name].w).toBe(long)
  for (const r of Object.values(l.tables)) expect(r.w).toBeGreaterThanOrEqual(180)
})

function hubScript(spokes: number) {
  let s = 'Table user {\n idx int [pk]\n}\nTable auth {\n idx int [pk]\n userIdx int\n}\n'
  for (let i = 0; i < spokes; i++) s += `Table t${i} {\n idx int [pk]\n created_at timestamptz\n${Array.from({ length: 3 + (i % 8) }, (_, k) => ` f${k} varchar`).join('\n')}\n userIdx int\n}\n`
  s += 'Ref: auth.userIdx > user.idx\n'
  for (let i = 0; i < spokes; i++) s += `Ref: t${i}.userIdx > ${i % 5 === 0 ? 'auth' : 'user'}.idx\n`
  return s + `TableGroup hub { user\n auth\n${Array.from({ length: spokes }, (_, i) => `t${i}`).join('\n')} }\nTable other { id int }\nRef: other.id > user.idx\nTableGroup side { other }`
}

test('a hub group stays compact (not one tall column), without overlaps, hub near the middle', async () => {
  const { model, errors } = parse(hubScript(28))
  expect(errors).toEqual([])
  const l = await elkLayout(model)
  const g = l.groups.hub
  expect(g.w / g.h).toBeGreaterThan(0.5)
  expect(g.w / g.h).toBeLessThan(2.6)
  const hubTables = Object.entries(l.tables).filter(([n]) => model.groups[0].tables.includes(n))
  for (const [i, [, a]] of hubTables.entries()) for (const [, b] of hubTables.slice(i + 1)) expect(overlap(a, b)).toBe(false)
  for (const [, r] of hubTables) expect(inside(r, g)).toBe(true)
  const u = l.tables.user, cx = g.x + g.w / 2, cy = g.y + g.h / 2
  expect(Math.abs(u.x + u.w / 2 - cx)).toBeLessThan(g.w * 0.35)
  expect(Math.abs(u.y + u.h / 2 - cy)).toBeLessThan(g.h * 0.35)
})

test('groups are placed using the relationships between them (related groups are neighbors)', async () => {
  const { model } = parse(hubScript(8))
  const l = await elkLayout(model)
  const a = l.groups.hub, b = l.groups.side
  expect(overlap(a, b)).toBe(false)
  const gap = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h))
  expect(gap).toBeLessThan(200)
})
