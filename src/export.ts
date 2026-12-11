import type { Layout } from './layout'

export const download = (blob: Blob, name: string) => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

// Export menu value -> label, @dbml/core exporter name, file name
export const SQL_DIALECTS = {
  pgsql: { label: 'PostgreSQL', name: 'postgres', file: 'schema.sql' },
  mysql: { label: 'MySQL', name: 'mysql', file: 'schema.mysql.sql' },
  mssql: { label: 'SQL Server', name: 'mssql', file: 'schema.mssql.sql' },
} as const
export type SqlDialect = keyof typeof SQL_DIALECTS

export async function toSql(script: string, dialect: SqlDialect): Promise<string> {
  // @dbml/core (all SQL dialect parsers, ~16MB) is only needed here, so it is loaded on demand
  const { exporter } = await import('@dbml/core')
  try {
    return exporter.export(script, SQL_DIALECTS[dialect].name)
  } catch (e: any) {
    // parse errors come as { diags: [{ message }] } without a message of their own
    throw e?.diags ? new Error(e.diags.map((d: any) => d.message).join('; ')) : e
  }
}

// PostgreSQL DDL -> DBML. The result has no TableGroup, so every Table lands in Ungrouped.
export async function fromPostgres(sql: string): Promise<string> {
  return (await import('@dbml/core')).importer.import(sql, 'postgres')
}

// Standalone SVG of the whole diagram (current style, independent of pan/zoom).
export function buildSvg(svg: SVGSVGElement, layout: Layout): { text: string; w: number; h: number } {
  const rects = [...Object.values(layout.groups), ...Object.values(layout.tables)]
  const pad = 30
  const x = Math.min(...rects.map((r) => r.x)) - pad, y = Math.min(...rects.map((r) => r.y)) - pad
  const w = Math.max(...rects.map((r) => r.x + r.w)) + pad - x, h = Math.max(...rects.map((r) => r.y + r.h)) + pad - y
  const cs = getComputedStyle(document.documentElement)
  const bg = cs.getPropertyValue('--bg').trim() || '#fff', fg = cs.getPropertyValue('--fg').trim() || '#000'
  const c = svg.cloneNode(true) as SVGSVGElement
  c.querySelectorAll('foreignObject').forEach((n) => n.remove())
  const root = c.querySelector(':scope > g') as SVGGElement
  root.removeAttribute('style')
  root.setAttribute('transform', `translate(${-x} ${-y})`)
  c.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  c.setAttribute('width', String(w)); c.setAttribute('height', String(h)); c.setAttribute('viewBox', `0 0 ${w} ${h}`)
  c.removeAttribute('style')
  c.insertAdjacentHTML('afterbegin', `<rect width="${w}" height="${h}" fill="${bg}"/>`)
  c.setAttribute('font-family', 'system-ui, sans-serif'); c.setAttribute('font-size', '14')
  const text = new XMLSerializer().serializeToString(c).replace(/var\(--bg\)/g, bg).replace(/var\(--fg\)/g, fg)
  return { text, w, h }
}

export async function svgToPng(text: string, w: number, h: number, scale = 2): Promise<Blob> {
  const img = new Image()
  img.src = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
  await img.decode()
  const cv = document.createElement('canvas')
  cv.width = w * scale; cv.height = h * scale
  const ctx = cv.getContext('2d')!
  ctx.scale(scale, scale)
  ctx.drawImage(img, 0, 0, w, h)
  URL.revokeObjectURL(img.src)
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('png failed'))), 'image/png'))
}
