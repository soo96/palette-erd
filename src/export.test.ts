import { expect, test } from 'vitest'
import { fromPostgres, toSql } from './export'
import { parse } from './script'

const script = 'Table users { id int [pk]\n name varchar }\nTable posts { id int [pk]\n user_id int [ref: > users.id] }'

test('exports each SQL dialect with its own quoting', async () => {
  expect(await toSql(script, 'pgsql')).toContain('CREATE TABLE "users"')
  expect(await toSql(script, 'mysql')).toContain('CREATE TABLE `users`')
  expect(await toSql(script, 'mssql')).toContain('CREATE TABLE [users]')
})

test('a broken script fails with a readable message', async () => {
  await expect(toSql('Table a { id int [pk', 'mysql')).rejects.toThrow(/closing bracket/)
})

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
