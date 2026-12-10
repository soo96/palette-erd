import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import puppeteer, { type Browser, type Page } from 'puppeteer-core'
import { preview, type PreviewServer } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { encode } from '../src/share'

const URL = 'http://localhost:4173/'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function chromePath() {
  const c = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
  const found = c.find((p) => p && fs.existsSync(p))
  if (!found) throw new Error('Chrome not found; set CHROME_PATH')
  return found
}

let server: PreviewServer, browser: Browser, page: Page
const errors: string[] = []
const consoleLog: string[] = []
const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'palette-erd-dl-'))

beforeAll(async () => {
  server = await preview({ preview: { port: 4173, strictPort: true, open: false } })
  browser = await puppeteer.launch({ executablePath: chromePath(), headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--window-size=1400,800'] })
  page = await browser.newPage()
  await page.setViewport({ width: 1400, height: 800 })
  const cdp = await page.createCDPSession()
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warn') consoleLog.push(`${m.type()}: ${m.text()}`) })
})

afterAll(async () => {
  await browser?.close()
  await new Promise((r) => server?.httpServer.close(r))
  fs.rmSync(downloads, { recursive: true, force: true })
})

const tableTransform = (p: Page, name: string) => p.$eval(`[data-table="${name}"]`, (e) => e.getAttribute('transform'))
const viewTransform = (p: Page) => p.$eval('svg > g', (e) => (e as SVGGElement).style.transform)
const clickButton = (p: Page, label: string) =>
  p.evaluate((l) => (([...document.querySelectorAll('button')].find((b) => b.textContent === l)) as HTMLButtonElement).click(), label)

async function dragTable(p: Page, name: string, dx: number, dy: number) {
  const box = (await (await p.$(`[data-table="${name}"]`))!.boundingBox())!
  await p.mouse.move(box.x + 40, box.y + 12)
  await p.mouse.down()
  await p.mouse.move(box.x + 40 + dx, box.y + 12 + dy, { steps: 8 })
  await p.mouse.up()
}

async function fresh(p: Page, url = URL) {
  await p.goto(URL)
  await p.evaluate(() => localStorage.clear())
  await p.goto(url)
  if (url !== URL) await p.reload()
  await p.waitForSelector('[data-table]')
  await sleep(1500) // first Auto Layout + fit
}

test('renders the sample: three tables, two colored groups, one relationship', async () => {
  await fresh(page)
  expect(await page.$$eval('[data-table]', (e) => e.length)).toBe(3)
  expect(await page.$$eval('[data-group]', (e) => e.length)).toBe(2)
  const fills = await page.$$eval('[data-group] rect', (e) => e.map((r) => r.getAttribute('stroke')))
  expect(new Set(fills).size).toBe(2)
})

test('dragging a table moves it exactly with the pointer', async () => {
  await fresh(page)
  const [x0, y0] = (await tableTransform(page, 'users'))!.match(/-?\d+(\.\d+)?/g)!.map(Number)
  await dragTable(page, 'users', 160, 120)
  const [x1, y1] = (await tableTransform(page, 'users'))!.match(/-?\d+(\.\d+)?/g)!.map(Number)
  const k = Number((await viewTransform(page)).match(/scale\(([\d.]+)\)/)![1])
  expect(x1 - x0).toBeCloseTo(160 / k, 0)
  expect(y1 - y0).toBeCloseTo(120 / k, 0)
})

test('clicking a group zooms to it and Esc restores the view', async () => {
  await fresh(page)
  const before = await viewTransform(page)
  const pt = await page.$eval('[data-group="sales"] rect', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + 100, y: r.y + r.height - 6 } })
  await page.mouse.click(pt.x, pt.y)
  await sleep(700)
  expect(await viewTransform(page)).not.toBe(before)
  await page.keyboard.press('Escape')
  await sleep(700)
  expect(await viewTransform(page)).toBe(before)
})

test('dragged positions survive a reload; Auto Layout resets them (and that is saved too)', async () => {
  await fresh(page)
  await dragTable(page, 'users', 200, 160)
  const dragged = await tableTransform(page, 'users')
  await sleep(600) // save debounce
  await page.reload(); await page.waitForSelector('[data-table]'); await sleep(1500)
  expect(await tableTransform(page, 'users')).toBe(dragged)
  await clickButton(page, 'Auto Layout'); await sleep(1200)
  const reset = await tableTransform(page, 'users')
  expect(reset).not.toBe(dragged)
  await sleep(600)
  await page.reload(); await page.waitForSelector('[data-table]'); await sleep(1500)
  expect(await tableTransform(page, 'users')).toBe(reset)
})

test('a shared link gets its own non-overlapping layout', async () => {
  const script = 'Table a { id int [pk] }\nTable b { id int [pk]\n a_id int }\nTable c { id int [pk]\n a_id int }\nRef: b.a_id > a.id\nRef: c.a_id > a.id\nTableGroup g { a\n b\n c }\n'
  await fresh(page, `${URL}#s=${await encode(script)}`)
  await page.waitForFunction(() => document.querySelectorAll('[data-table]').length === 3)
  const r = await page.$$eval('[data-table]', (es) => es.map((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height] }))
  const overlap = r.some((a, i) => r.slice(i + 1).some((c) => a[0] < c[0] + c[2] && c[0] < a[0] + a[2] && a[1] < c[1] + c[3] && c[1] < a[1] + a[3]))
  expect(overlap).toBe(false)
  expect(await page.$$eval('svg path', (e) => e.length)).toBeGreaterThan(0)
})

test('exports PNG, SVG, .dbml and PostgreSQL', async () => {
  await fresh(page)
  for (const kind of ['svg', 'png', 'dbml', 'pgsql']) { await page.select('select', kind); await sleep(800) }
  expect(fs.readdirSync(downloads).sort()).toEqual(['diagram.dbml', 'diagram.png', 'diagram.svg', 'schema.sql'])
  expect(fs.readFileSync(path.join(downloads, 'schema.sql'), 'utf8')).toContain('CREATE TABLE')
  expect(fs.readFileSync(path.join(downloads, 'diagram.svg'), 'utf8')).toContain('<svg')
  expect(fs.statSync(path.join(downloads, 'diagram.png')).size).toBeGreaterThan(1000)
})

test('100 tables / 10 groups lay out and render in reasonable time without overlap', async () => {
  let s = ''
  for (let g = 0; g < 10; g++) for (let i = 0; i < 10; i++) s += `Table t${g}_${i} {\n id int [pk]\n ref_id int\n}\n`
  for (let g = 0; g < 10; g++) { for (let i = 1; i < 10; i++) s += `Ref: t${g}_${i}.ref_id > t${g}_${i - 1}.id\n`; if (g) s += `Ref: t${g}_0.ref_id > t${g - 1}_0.id\n` }
  for (let g = 0; g < 10; g++) s += `TableGroup g${g} {\n${Array.from({ length: 10 }, (_, i) => `t${g}_${i}`).join('\n')}\n}\n`
  await page.goto(URL)
  await page.evaluate((t) => { localStorage.clear(); localStorage.setItem('palette-erd:script', t) }, s)
  const t0 = Date.now()
  await page.reload()
  try {
    await page.waitForFunction(() => document.querySelectorAll('[data-table]').length === 100)
  } catch (e) {
    const info = await page.evaluate(() => ({
      tables: document.querySelectorAll('[data-table]').length,
      groups: document.querySelectorAll('[data-group]').length,
      editorErrors: document.querySelector('.errors')?.textContent ?? null,
      url: location.href,
      scriptLen: localStorage.getItem('palette-erd:script')?.length,
    }))
    throw new Error(`100 tables never appeared: ${JSON.stringify(info)}\nconsole: ${consoleLog.slice(-10).join(' | ')}\n${e}`)
  }
  await sleep(1500)
  expect(Date.now() - t0).toBeLessThan(10_000) // generous: catches regressions, not noise
  const groups = await page.$$eval('[data-group] rect', (es) => es.map((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height] }))
  expect(groups).toHaveLength(10)
  const overlap = groups.some((a, i) => groups.slice(i + 1).some((c) => a[0] < c[0] + c[2] - 1 && c[0] < a[0] + a[2] - 1 && a[1] < c[1] + c[3] - 1 && c[1] < a[1] + a[3] - 1))
  expect(overlap).toBe(false)
})

test('no uncaught page errors during the run', () => {
  expect(errors).toEqual([])
})
