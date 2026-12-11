import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import puppeteer, { type Browser, type BrowserContext, type ElementHandle, type Page } from 'puppeteer-core'
import { preview, type PreviewServer } from 'vite'
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest'
import { encode } from '../src/share'

const URL = 'http://localhost:4173/'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function chromePath() {
  const c = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
  const found = c.find((p) => p && fs.existsSync(p))
  if (!found) throw new Error('Chrome not found; set CHROME_PATH')
  return found
}

let server: PreviewServer, browser: Browser
const errors: string[] = []
const consoleLog: string[] = []
const contexts: BrowserContext[] = []
const dirs: string[] = []

beforeAll(async () => {
  server = await preview({ preview: { port: 4173, strictPort: true, open: false } })
  browser = await puppeteer.launch({ executablePath: chromePath(), headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--window-size=1400,800'] })
})

afterEach(async () => {
  for (const c of contexts.splice(0)) await c.close()
})

afterAll(async () => {
  await browser?.close()
  await new Promise((r) => server?.httpServer.close(r))
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true })
})

// Every test gets its own browser context: empty localStorage, no state shared with other tests.
// `seed` is written before the app's first script runs, so there is no navigate/clear/reload race.
async function open(opts: { seed?: Record<string, string>; hash?: string } = {}) {
  const ctx = await browser.createBrowserContext()
  contexts.push(ctx)
  const page = await ctx.newPage()
  await page.setViewport({ width: 1400, height: 800 })
  const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'palette-erd-dl-'))
  dirs.push(downloads)
  const cdp = await page.createCDPSession()
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads, browserContextId: ctx.id })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warn') consoleLog.push(`${m.type()}: ${m.text()}`) })
  if (opts.seed) await page.evaluateOnNewDocument((kv) => { for (const k in kv) localStorage.setItem(k, kv[k]) }, opts.seed)
  await page.goto(URL + (opts.hash ? `#s=${opts.hash}` : ''))
  await page.waitForSelector('[data-table]')
  await sleep(1500) // first Auto Layout + fit
  return { page, downloads }
}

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

test('renders the sample: three tables, two colored groups, one relationship', async () => {
  const { page } = await open()
  expect(await page.$$eval('[data-table]', (e) => e.length)).toBe(3)
  expect(await page.$$eval('[data-group]', (e) => e.length)).toBe(2)
  const strokes = await page.$$eval('[data-group] rect', (e) => e.map((r) => r.getAttribute('stroke')))
  expect(new Set(strokes).size).toBe(2)
})

test('dragging a table moves it exactly with the pointer', async () => {
  const { page } = await open()
  const [x0, y0] = (await tableTransform(page, 'users'))!.match(/-?\d+(\.\d+)?/g)!.map(Number)
  await dragTable(page, 'users', 160, 120)
  const [x1, y1] = (await tableTransform(page, 'users'))!.match(/-?\d+(\.\d+)?/g)!.map(Number)
  const k = Number((await viewTransform(page)).match(/scale\(([\d.]+)\)/)![1])
  expect(x1 - x0).toBeCloseTo(160 / k, 0)
  expect(y1 - y0).toBeCloseTo(120 / k, 0)
})

test('clicking a group zooms to it and Esc restores the view', async () => {
  const { page } = await open()
  const before = await viewTransform(page)
  const pt = await page.$eval('[data-group="sales"] rect', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + 100, y: r.y + r.height - 6 } })
  await page.mouse.click(pt.x, pt.y)
  await sleep(700)
  expect(await viewTransform(page)).not.toBe(before)
  await page.keyboard.press('Escape')
  await sleep(700)
  expect(await viewTransform(page)).toBe(before)
})

test('dragging a group moves its tables together and leaves other groups alone', async () => {
  const { page } = await open()
  const xy = async (n: string) => (await tableTransform(page, n))!.match(/-?\d+(\.\d+)?/g)!.map(Number)
  const before = { orders: await xy('orders'), products: await xy('products'), users: await xy('users') }
  const view0 = await viewTransform(page)
  const k = Number(view0.match(/scale\(([\d.]+)\)/)![1])
  const pt = await page.$eval('[data-group="sales"] text', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + 4, y: r.y + r.height / 2 } })
  await page.mouse.move(pt.x, pt.y); await page.mouse.down(); await page.mouse.move(pt.x + 120, pt.y + 90, { steps: 8 }); await page.mouse.up()
  for (const t of ['orders', 'products'] as const) {
    const now = await xy(t)
    expect(now[0] - before[t][0]).toBeCloseTo(120 / k, 0)
    expect(now[1] - before[t][1]).toBeCloseTo(90 / k, 0)
  }
  expect(await xy('users')).toEqual(before.users)
  expect(await viewTransform(page)).toBe(view0) // a drag neither pans nor zooms (no Group Focus)
})

test('editor panel can be resized, collapsed, and remembers both across reloads', async () => {
  const { page } = await open()
  const width = (sel: string) => page.$eval(sel, (e) => e.getBoundingClientRect().width)
  const w0 = await width('.editor')
  const d = (await (await page.$('.divider'))!.boundingBox())!
  await page.mouse.move(d.x + 3, d.y + 300); await page.mouse.down(); await page.mouse.move(d.x + 3 + 150, d.y + 300, { steps: 6 }); await page.mouse.up()
  await sleep(200) // let the last pointermove render
  const w1 = await width('.editor')
  expect(w1 - w0).toBeCloseTo(150, 0)
  const canvas1 = await width('.canvas')
  await clickButton(page, 'Hide editor')
  expect(await width('.editor')).toBe(0)
  expect(await width('.canvas')).toBeGreaterThan(canvas1 + w1 - 10) // the canvas takes the freed space
  await page.reload(); await page.waitForSelector('[data-table]'); await sleep(1000)
  expect(await width('.editor')).toBe(0) // collapsed state remembered
  await clickButton(page, 'Show editor')
  expect(await width('.editor')).toBeCloseTo(w1, 0) // and so is the width
})

test('dragged positions survive a reload; Auto Layout resets them (and that is saved too)', async () => {
  const { page } = await open()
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
  const { page } = await open({ hash: await encode(script) })
  await page.waitForFunction(() => document.querySelectorAll('[data-table]').length === 3)
  const r = await page.$$eval('[data-table]', (es) => es.map((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height] }))
  const overlap = r.some((a, i) => r.slice(i + 1).some((c) => a[0] < c[0] + c[2] && c[0] < a[0] + a[2] && a[1] < c[1] + c[3] && c[1] < a[1] + a[3]))
  expect(overlap).toBe(false)
  expect(await page.$$eval('svg path', (e) => e.length)).toBeGreaterThan(0)
})

test('exports PNG, SVG, .dbml and PostgreSQL / MySQL / SQL Server', async () => {
  const { page, downloads } = await open()
  const files: Record<string, string> = { svg: 'diagram.svg', png: 'diagram.png', dbml: 'diagram.dbml', pgsql: 'schema.sql', mysql: 'schema.mysql.sql', mssql: 'schema.mssql.sql' }
  for (const kind of Object.keys(files)) {
    await page.select('select', kind)
    // the first PostgreSQL export downloads the (large) SQL exporter, so wait for the file instead of a fixed delay
    const deadline = Date.now() + 30_000
    while (!fs.existsSync(path.join(downloads, files[kind])) && Date.now() < deadline) await sleep(100)
  }
  expect(fs.readdirSync(downloads).sort()).toEqual(['diagram.dbml', 'diagram.png', 'diagram.svg', 'schema.mssql.sql', 'schema.mysql.sql', 'schema.sql'])
  expect(fs.readFileSync(path.join(downloads, 'schema.sql'), 'utf8')).toContain('CREATE TABLE "')
  expect(fs.readFileSync(path.join(downloads, 'schema.mysql.sql'), 'utf8')).toContain('CREATE TABLE `')
  expect(fs.readFileSync(path.join(downloads, 'schema.mssql.sql'), 'utf8')).toContain('CREATE TABLE [')
  expect(fs.readFileSync(path.join(downloads, 'diagram.svg'), 'utf8')).toContain('<svg')
  expect(fs.statSync(path.join(downloads, 'diagram.png')).size).toBeGreaterThan(1000)
})

test('100 tables / 10 groups lay out and render in reasonable time without overlap', async () => {
  let s = ''
  for (let g = 0; g < 10; g++) for (let i = 0; i < 10; i++) s += `Table t${g}_${i} {\n id int [pk]\n ref_id int\n}\n`
  for (let g = 0; g < 10; g++) { for (let i = 1; i < 10; i++) s += `Ref: t${g}_${i}.ref_id > t${g}_${i - 1}.id\n`; if (g) s += `Ref: t${g}_0.ref_id > t${g - 1}_0.id\n` }
  for (let g = 0; g < 10; g++) s += `TableGroup g${g} {\n${Array.from({ length: 10 }, (_, i) => `t${g}_${i}`).join('\n')}\n}\n`
  const t0 = Date.now()
  const { page } = await open({ seed: { 'palette-erd:script': s } })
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
  expect(Date.now() - t0).toBeLessThan(10_000) // generous: catches regressions, not noise
  const groups = await page.$$eval('[data-group] rect', (es) => es.map((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height] }))
  expect(groups).toHaveLength(10)
  const overlap = groups.some((a, i) => groups.slice(i + 1).some((c) => a[0] < c[0] + c[2] - 1 && c[0] < a[0] + a[2] - 1 && a[1] < c[1] + c[3] - 1 && c[1] < a[1] + a[3] - 1))
  expect(overlap).toBe(false)
})

test('pasting a whole script lays it out immediately (same result as Auto Layout)', async () => {
  let s = ''
  for (let g = 0; g < 3; g++) for (let i = 0; i < 5; i++) s += `Table p${g}_${i} {\n  id int [pk]\n  ref_id int\n}\n`
  for (let g = 0; g < 3; g++) for (let i = 1; i < 5; i++) s += `Ref: p${g}_${i}.ref_id > p${g}_${i - 1}.id\n`
  for (let g = 0; g < 3; g++) s += `TableGroup pg${g} {\n${Array.from({ length: 5 }, (_, i) => `p${g}_${i}`).join('\n')}\n}\n`
  const { page } = await open()
  const positions = () => page.$$eval('[data-table]', (es) => es.map((e) => `${e.getAttribute('data-table')}=${e.getAttribute('transform')}`).sort().join('|'))
  await page.click('.monaco-editor')
  await page.keyboard.down(process.platform === 'darwin' ? 'Meta' : 'Control')
  await page.keyboard.press('a')
  await page.keyboard.up(process.platform === 'darwin' ? 'Meta' : 'Control')
  await page.keyboard.sendCharacter(s) // one input event, like a paste
  await page.waitForFunction(() => document.querySelectorAll('[data-table]').length === 15)
  await sleep(2500) // debounce + ELK
  const pasted = await positions()
  await clickButton(page, 'Auto Layout'); await sleep(1500)
  expect(await positions()).toBe(pasted)
})

test('the heavy SQL-dialect library is not downloaded until PostgreSQL export is used', async () => {
  const { page } = await open()
  const scriptBytes = () => page.evaluate(() => performance.getEntriesByType('resource').filter((r) => (r as PerformanceResourceTiming).initiatorType === 'script' || r.name.endsWith('.js')).reduce((n, r) => n + ((r as PerformanceResourceTiming).decodedBodySize || 0), 0))
  const before = await scriptBytes()
  expect(before).toBeGreaterThan(1_000_000) // app + editor really loaded
  expect(before).toBeLessThan(8_000_000) // @dbml/core alone is ~15MB
  await page.select('select', 'pgsql')
  const deadline = Date.now() + 30_000
  while ((await scriptBytes()) < before + 10_000_000 && Date.now() < deadline) await sleep(200)
  expect(await scriptBytes()).toBeGreaterThan(before + 10_000_000) // loaded on demand
})

test('searching a column name lists it; picking it zooms to that table', async () => {
  const { page } = await open()
  const before = await viewTransform(page)
  await page.type('input[aria-label="Search"]', 'users')
  await page.waitForSelector('.hits button')
  const first = await page.$eval('.hits button', (b) => b.textContent)
  expect(first).toContain('users')
  await page.click('.hits button')
  await sleep(700)
  expect(await viewTransform(page)).not.toBe(before)
  expect(await page.$eval('input[aria-label="Search"]', (i) => (i as HTMLInputElement).value)).toBe('')
})

test('미니맵: 그룹 수만큼 상자가 있고, 클릭하면 보이는 영역이 이동한다', async () => {
  const { page } = await open()
  expect(await page.$$eval('[data-minimap] rect:not([data-viewport])', (e) => e.length)).toBe(2)
  const before = await viewTransform(page)
  const pt = await page.$eval('[data-minimap]', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + 10, y: r.y + 10 } })
  await page.mouse.click(pt.x, pt.y)
  await sleep(300)
  expect(await viewTransform(page)).not.toBe(before)
})

test('테이블 드래그를 실행 취소/다시 실행한다 (버튼과 단축키)', async () => {
  const { page } = await open()
  const t0 = await tableTransform(page, 'users')
  await dragTable(page, 'users', 160, 120)
  const t1 = await tableTransform(page, 'users')
  expect(t1).not.toBe(t0)
  await page.evaluate(() => [...document.querySelectorAll('.toolbar button')].find((b) => b.textContent === 'Undo')!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await sleep(200)
  expect(await tableTransform(page, 'users')).toBe(t0)
  await page.keyboard.down('Control'); await page.keyboard.down('Shift'); await page.keyboard.press('KeyZ'); await page.keyboard.up('Shift'); await page.keyboard.up('Control')
  await sleep(200)
  expect(await tableTransform(page, 'users')).toBe(t1)
  await page.keyboard.down('Control'); await page.keyboard.press('KeyZ'); await page.keyboard.up('Control')
  await sleep(200)
  expect(await tableTransform(page, 'users')).toBe(t0)
})

test('그룹을 접으면 테이블이 숨겨지고 상자에 테이블 수가 보이며, 펼치면 돌아온다', async () => {
  const { page } = await open()
  const tables = () => page.$$eval('[data-table]', (e) => e.length)
  const n = await tables()
  expect(n).toBe(3)
  await page.click('[data-toggle="sales"]')
  await sleep(200)
  const left = await tables()
  expect(left).toBeLessThan(n)
  expect(await page.$eval('[data-group="sales"]', (e) => e.getAttribute('data-collapsed') !== null && /tables/.test(e.textContent ?? ''))).toBe(true)
  await page.click('[data-toggle="sales"]')
  await sleep(200)
  expect(await tables()).toBe(n)
})

test('테이블/컬럼 노트가 SVG 툴팁(title)으로 붙는다', async () => {
  const script = "Table a {\n id int [pk, note: '컬럼 노트']\n Note: '테이블 노트'\n}\n"
  const { page } = await open({ hash: await encode(script) })
  expect(await page.$eval('[data-table="a"] > title', (e) => e.textContent)).toBe('테이블 노트')
  expect(await page.$eval('[data-table="a"] text title', (e) => e.textContent)).toBe('컬럼 노트')
})

test('에디터에서 Ref 안에 `테이블.`을 입력하면 그 테이블의 컬럼이 제안된다', async () => {
  const { page } = await open()
  await page.click('.monaco-editor')
  const mac = process.platform === 'darwin'
  await page.keyboard.down(mac ? 'Meta' : 'Control')
  await page.keyboard.press(mac ? 'ArrowDown' : 'End') // end of the Script
  await page.keyboard.up(mac ? 'Meta' : 'Control')
  await page.keyboard.type('Ref: orders.', { delay: 80 }) // human pace; instant typing can outrun the '.' trigger
  await page.waitForSelector('.suggest-widget.visible .monaco-list-row')
  const labels = await page.$$eval('.suggest-widget.visible .monaco-list-row', (rows) => rows.map((r) => r.getAttribute('aria-label') ?? ''))
  expect(labels.some((l) => l.includes('user_id'))).toBe(true)
  expect(labels.some((l) => l.includes('title'))).toBe(false) // products' column, not orders'
})

test('Import SQL로 PostgreSQL DDL을 가져오면 Ungrouped 테이블로 자동 배치된다', async () => {
  const { page, downloads } = await open()
  const sql = path.join(downloads, 'schema.sql')
  fs.writeFileSync(sql, 'CREATE TABLE authors (id int PRIMARY KEY);\nCREATE TABLE books (id int PRIMARY KEY, author_id int REFERENCES authors(id));\n')
  await ((await page.$('input[accept=".sql"]')) as ElementHandle<HTMLInputElement>).uploadFile(sql)
  await page.waitForFunction(() => [...document.querySelectorAll('[data-table]')].map((e) => e.getAttribute('data-table')).sort().join() === 'authors,books', { timeout: 30_000 })
  await sleep(1500) // Auto Layout
  const [a, b] = await Promise.all(['authors', 'books'].map((n) => page.$eval(`[data-table="${n}"]`, (e) => (e as SVGGElement).getBBox().width > 0 && e.getAttribute('transform'))))
  expect(a).not.toBe(b)
  expect(await page.$$eval('[data-group]', (es) => es.map((e) => e.getAttribute('data-group')))).toEqual(['Ungrouped'])
})

test('no uncaught page errors during the run', () => {
  expect(errors).toEqual([])
})
