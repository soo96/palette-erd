import { beforeAll, expect, test } from 'vitest'
import { ready, parse, setGroupColor, groupColor, PALETTE, UNGROUPED } from './script'

beforeAll(() => ready)

const src = `Table a { id int [pk] }
Table b {
  id int [pk]
  a_id int
}
Table c { id int }
Ref: b.a_id > a.id
TableGroup g1 [color: #ff0000] {
  a
  b
}
`

test('parses tables, relationships, group color and Ungrouped', () => {
  const { model, errors } = parse(src)
  expect(errors).toEqual([])
  expect(model.tables.map((t) => t.name)).toEqual(['a', 'b', 'c'])
  expect(model.relationships).toHaveLength(1)
  expect(model.groups[0]).toEqual({ name: 'g1', color: '#ff0000', tables: ['a', 'b'] })
  expect(model.groups[1]).toMatchObject({ name: UNGROUPED, tables: ['c'] })
})

test('auto-assigns palette color when none given', () => {
  const { model } = parse('Table a { id int }\nTableGroup g { a }')
  expect(model.groups[0].color).toBe(PALETTE[0])
})

test('table in two groups is an error', () => {
  const { errors } = parse('Table a { id int }\nTableGroup g1 { a }\nTableGroup g2 { a }')
  expect(errors.length).toBeGreaterThan(0)
})

test('syntax errors carry a line', () => {
  const { errors } = parse('Table a {')
  expect(errors[0].line).toBeGreaterThan(0)
})

test('setGroupColor replaces and adds', () => {
  expect(setGroupColor(src, 'g1', '#00ff00')).toContain('TableGroup g1 [color: #00ff00] {')
  const added = setGroupColor('TableGroup g2 {\n a\n}', 'g2', '#123456')
  expect(added).toBe('TableGroup g2 [color: #123456] {\n a\n}')
  expect(parse('Table a { id int }\n' + added).model.groups[0].color).toBe('#123456')
})

test('every group gets a distinct valid color, even beyond the palette', () => {
  const colors = Array.from({ length: 40 }, (_, i) => groupColor(i))
  expect(new Set(colors).size).toBe(40)
  for (const c of colors) expect(c).toMatch(/^#[0-9a-f]{6}$/i)
})
