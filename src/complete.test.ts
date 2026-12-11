import { expect, test } from 'vitest'
import { suggest, tablesIn } from './complete'
import { PALETTE } from './script'

const base = 'Table users {\n  id int [pk]\n  "full name" varchar\n  Note: \'x\'\n}\nTable orders {\n  id int [pk]\n  user_id int\n}\n'
const at = (tail: string) => {
  const text = base + tail
  const r = suggest(text, text.length)
  return { from: text.length - r.from, labels: r.items.map((i) => i.label) }
}

test('tablesIn reads tables and columns, skipping Note lines', () => {
  expect([...tablesIn(base)]).toEqual([['users', ['id', 'full name']], ['orders', ['id', 'user_id']]])
})

test('top level offers keywords', () => {
  expect(at('Tab').labels).toContain('TableGroup')
  expect(at('Tab').from).toBe(3)
})

test('Ref offers table names, then columns after `table.`', () => {
  expect(at('Ref: ord').labels).toEqual(['users', 'orders'])
  expect(at('Ref: orders.us').labels).toEqual(['id', 'user_id'])
  expect(at('Ref: orders.us').from).toBe(2)
  expect(at('Ref: orders.user_id > users.').labels).toEqual(['id', 'full name'])
  expect(at('Ref r {\n  orders.').labels).toEqual(['id', 'user_id'])
})

test('inline ref inside a column offers tables and columns', () => {
  expect(at('Table x {\n  uid int [ref: > ').labels).toEqual(['users', 'orders', 'x'])
  expect(at('Table x {\n  uid int [ref: > users.').labels).toEqual(['id', 'full name'])
})

test('TableGroup body offers table names; color: offers the palette with the # in the replace range', () => {
  expect(at('TableGroup g {\n  ').labels).toEqual(['users', 'orders'])
  expect(at('TableGroup g { users\n  o').labels).toEqual(['users', 'orders'])
  expect(at('TableGroup g [color: #4E').labels).toEqual(PALETTE)
  expect(at('TableGroup g [color: #4E').from).toBe(3)
  expect(at('TableGroup g { users }\n').labels).toContain('Table') // block closed: back to keywords
})
