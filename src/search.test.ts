import { expect, test } from 'vitest'
import { search } from './search'
import { parse } from './script'

const { model } = parse('Table users {\n id int [pk]\n user_name varchar\n}\nTable orders {\n id int [pk]\n user_id int\n}\nTable audit_users {\n id int\n}')

test('prefix matches rank before substring matches; same rank keeps script order', () => {
  expect(search(model, 'user')).toEqual([
    { table: 'users' }, // table, prefix
    { table: 'users', field: 'user_name' }, // columns, prefix (same rank keeps script order)
    { table: 'orders', field: 'user_id' },
    { table: 'audit_users' }, // table, substring
  ])
})

test('case-insensitive, empty query gives nothing, limit is respected', () => {
  expect(search(model, 'ORD')).toEqual([{ table: 'orders' }])
  expect(search(model, '  ')).toEqual([])
  expect(search(model, 'id', 2)).toHaveLength(2)
  expect(search(model, 'zzz')).toEqual([])
})
