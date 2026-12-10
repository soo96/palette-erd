// ponytail: @dbml/core bundles every SQL dialect parser (~15MB); loaded lazily so the UI shell paints first.
// Slimming it (e.g. @dbml/parse directly) is an M6 perf item.
let core: typeof import('@dbml/core') | null = null
export const ready: Promise<void> = import('@dbml/core').then((m) => { core = m })
export const loadCore = () => ready.then(() => core!)

export type Field = { name: string; type: string; pk: boolean }
export type Table = { name: string; fields: Field[] }
export type Endpoint = { table: string; field: string; many: boolean }
export type Relationship = { from: Endpoint; to: Endpoint }
export type Group = { name: string; color: string; tables: string[] }
export type ScriptError = { message: string; line: number; column: number }
export type Model = { tables: Table[]; relationships: Relationship[]; groups: Group[] }

export const UNGROUPED = 'Ungrouped'
// ponytail: fixed palette, colorblind-friendly (Okabe-Ito based); cycles after 8 groups
export const PALETTE = ['#4E79A7', '#F28E2B', '#59A14F', '#B07AA1', '#E15759', '#76B7B2', '#EDC948', '#9C755F']

// Beyond the palette, walk the hue circle by the golden angle so every group keeps a distinct color.
export function groupColor(i: number): string {
  if (i < PALETTE.length) return PALETTE[i]
  const h = ((i - PALETTE.length + 1) * 137.508) % 360
  const f = (n: number) => {
    const k = (n + h / 30) % 12, a = 0.5 * Math.min(0.55, 1 - 0.55)
    return Math.round(255 * (0.55 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
  }
  return '#' + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('')
}

const empty: Model = { tables: [], relationships: [], groups: [] }

export function parse(text: string): { model: Model; errors: ScriptError[] } {
  if (!core) return { model: empty, errors: [] }
  let db
  try {
    db = new core.Parser().parse(text, 'dbmlv2').normalize()
  } catch (e: any) {
    const diags: any[] = e?.diags ?? []
    const errors = diags.length
      ? diags.map((d) => ({ message: d.message, line: d.location?.start.line ?? 1, column: d.location?.start.column ?? 1 }))
      : [{ message: String(e?.message ?? e), line: 1, column: 1 }]
    return { model: empty, errors }
  }
  const tableName = (id: number) => db.tables[id].name
  const tables = Object.values<any>(db.tables).map((t) => ({
    name: t.name as string,
    fields: t.fieldIds.map((id: number) => ({ name: db.fields[id].name, type: db.fields[id].type.type_name, pk: !!db.fields[id].pk })),
  }))
  const relationships = Object.values<any>(db.refs).map((r) => {
    const [a, b] = r.endpointIds.map((id: number) => db.endpoints[id])
    const ep = (e: any): Endpoint => ({ table: tableName(db.fields[e.fieldIds[0]].tableId), field: db.fields[e.fieldIds[0]].name, many: e.relation === '*' })
    return { from: ep(a), to: ep(b) }
  })
  const errors: ScriptError[] = []
  const seen = new Map<string, string>()
  const groups = Object.values<any>(db.tableGroups).map((g, i) => {
    const names: string[] = g.tableIds.map(tableName)
    for (const n of names) {
      if (seen.has(n)) errors.push({ message: `Table "${n}" is in two TableGroups ("${seen.get(n)}" and "${g.name}")`, line: lineOf(text, g.name), column: 1 })
      else seen.set(n, g.name)
    }
    return { name: g.name as string, color: (g.color as string) ?? groupColor(i), tables: names }
  })
  const loose = tables.map((t) => t.name).filter((n) => !seen.has(n))
  if (loose.length) groups.push({ name: UNGROUPED, color: '#9A9A9A', tables: loose })
  return { model: { tables, relationships, groups }, errors }
}

function lineOf(text: string, group: string) {
  const i = text.split('\n').findIndex((l) => new RegExp(`^\\s*TableGroup\\s+${esc(group)}\\b`).test(l))
  return i < 0 ? 1 : i + 1
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Rewrites the [color: ...] on the group header, or adds one. ponytail: regex on the header line, no AST positions available.
export function setGroupColor(text: string, group: string, color: string): string {
  const re = new RegExp(`(^\\s*TableGroup\\s+${esc(group)})(\\s*\\[[^\\]]*\\])?(\\s*\\{)`, 'm')
  return text.replace(re, (_m, head, attrs: string | undefined, brace) => {
    if (!attrs) return `${head} [color: ${color}]${brace}`
    const rest = attrs.slice(attrs.indexOf('[') + 1, attrs.lastIndexOf(']')).split(',').map((s) => s.trim()).filter((s) => s && !/^color\s*:/.test(s))
    return `${head} [${[`color: ${color}`, ...rest].join(', ')}]${brace}`
  })
}
