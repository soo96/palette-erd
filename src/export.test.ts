import { expect, test } from 'vitest'
import { toSql } from './export'

const script = 'Table users { id int [pk]\n name varchar }\nTable posts { id int [pk]\n user_id int [ref: > users.id] }'

test('exports each SQL dialect with its own quoting', async () => {
  expect(await toSql(script, 'pgsql')).toContain('CREATE TABLE "users"')
  expect(await toSql(script, 'mysql')).toContain('CREATE TABLE `users`')
  expect(await toSql(script, 'mssql')).toContain('CREATE TABLE [users]')
})

test('a broken script fails with a readable message', async () => {
  await expect(toSql('Table a { id int [pk', 'mysql')).rejects.toThrow(/closing bracket/)
})
