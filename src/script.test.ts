import { expect, test } from 'vitest'
import { parse, setGroupColor, groupColor, PALETTE, UNGROUPED } from './script'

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

test('inline refs, aliases, composite and many-to-many refs are all read', () => {
  const inline = parse('Table a { id int [pk] }\nTable b { id int [pk]\n a_id int [ref: > a.id] }').model
  expect(inline.relationships).toHaveLength(1)
  const ends = Object.fromEntries(inline.relationships[0] && [inline.relationships[0].from, inline.relationships[0].to].map((e) => [e.table, e])) // end order carries no meaning
  expect(ends.b).toMatchObject({ field: 'a_id', many: true })
  expect(ends.a).toMatchObject({ field: 'id', many: false })

  const alias = parse('Table accounts as A { id int [pk] }\nTable b { id int [pk]\n a_id int }\nRef: b.a_id > A.id').model
  expect([alias.relationships[0].from.table, alias.relationships[0].to.table].sort()).toEqual(['accounts', 'b'])

  const composite = parse('Table a { x int\n y int }\nTable b { x int\n y int }\nRef: b.(x, y) > a.(x, y)').model
  expect(composite.relationships).toHaveLength(1)
  expect(composite.relationships[0].from.field).toBe('x')

  const mm = parse('Table a { id int }\nTable b { id int }\nRef: a.id <> b.id').model.relationships[0]
  expect(mm.from.many && mm.to.many).toBe(true)
  const oo = parse('Table a { id int }\nTable b { id int }\nRef: a.id - b.id').model.relationships[0]
  expect(oo.from.many || oo.to.many).toBe(false)
})

test('syntax errors report a 1-based line and column of the problem', () => {
  const { errors } = parse('Table a {\n  id int\n}\nTable b {\n  id int [pk\n}\n')
  expect(errors.length).toBeGreaterThan(0)
  expect(errors[0].line).toBeGreaterThanOrEqual(5)
  expect(errors[0].column).toBeGreaterThan(0)
  expect(errors[0].message).toBeTruthy()
})

test('a column type keeps its arguments (shown on the card)', () => {
  const t = parse('Table a { name varchar(20)\n price decimal(10,2) }').model.tables[0]
  expect(t.fields.map((f) => f.type)).toEqual(['varchar(20)', 'decimal(10,2)'])
})

test('table and column notes are read; tables without notes have none', () => {
  const [a, b] = parse("Table a {\n id int [note: 'primary id']\n x int\n Note: 'table a'\n}\nTable b [note: 'header note'] { id int }").model.tables
  expect(a.note).toBe('table a')
  expect(a.fields.map((f) => f.note)).toEqual(['primary id', undefined])
  expect(b.note).toBe('header note')
  expect(parse('Table c { id int }').model.tables[0]).toEqual({ name: 'c', fields: [{ name: 'id', type: 'int', pk: false }] })
})
