import { expect, test } from 'vitest'
import { decode, encode } from './share'

test('hash roundtrip incl. unicode and long text', async () => {
  const t = 'Table 사용자 { id int [pk] }\n'.repeat(500)
  const h = await encode(t)
  expect(h).toMatch(/^[A-Za-z0-9_-]+$/)
  expect(h.length).toBeLessThan(t.length)
  expect(await decode(h)).toBe(t)
})
