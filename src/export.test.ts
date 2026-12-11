import { expect, test } from 'vitest'
import { fromPostgres } from './export'
import { parse } from './script'

test('PostgreSQL DDL becomes a DBML Script whose Tables are all Ungrouped', async () => {
  const dbml = await fromPostgres(`
CREATE TABLE users (id int PRIMARY KEY, name varchar);
CREATE TABLE orders (id int PRIMARY KEY, user_id int REFERENCES users(id));`)
  const { model: m, errors } = parse(dbml)
  expect(errors).toEqual([])
  expect(m.tables.map((t) => t.name).sort()).toEqual(['orders', 'users'])
  expect(m.relationships).toHaveLength(1)
  expect(m.groups.map((g) => g.name)).toEqual(['Ungrouped'])
})

test('invalid SQL rejects', async () => {
  await expect(fromPostgres('CREATE TABL nope (')).rejects.toBeDefined()
})
