import { Compiler, DEFAULT_ENTRY, MemoryProjectLayout } from '@dbml/parse'

export type Field = { name: string; type: string; pk: boolean; note?: string }
export type Table = { name: string; fields: Field[]; note?: string }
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

// Parses with @dbml/parse directly (the SQL-dialect parsers in @dbml/core are not needed for reading DBML).
export function parse(text: string): { model: Model; errors: ScriptError[] } {
  const layout = new MemoryProjectLayout()
  layout.setSource(DEFAULT_ENTRY, text)
  const compiler = new Compiler(layout)
  const diags = compiler.parse.errors(DEFAULT_ENTRY) as readonly { diagnostic: string; start: number }[]
  if (diags.length) return { model: empty, errors: diags.map((d) => ({ message: d.diagnostic, ...lineCol(text, d.start) })) }
  const db: any = compiler.parse.rawDb(DEFAULT_ENTRY)
  const tables: Table[] = db.tables.map((t: any) => ({
    name: t.name as string,
    fields: t.fields.map((f: any) => ({ name: f.name, type: f.type.type_name, pk: !!f.pk, ...(f.note && { note: f.note.value as string }) })),
    ...(t.note && { note: t.note.value as string }),
  }))
  const ep = (e: any): Endpoint => ({ table: e.tableName, field: e.fieldNames[0], many: e.relation === '*' })
  const relationships: Relationship[] = db.refs.map((r: any) => ({ from: ep(r.endpoints[0]), to: ep(r.endpoints[1]) }))
  const errors: ScriptError[] = []
  const seen = new Map<string, string>()
  const groups: Group[] = db.tableGroups.map((g: any, i: number) => {
    const names: string[] = g.tables.map((t: any) => t.name)
    for (const n of names) {
      if (seen.has(n)) errors.push({ message: `Table "${n}" is in two TableGroups ("${seen.get(n)}" and "${g.name}")`, line: g.token?.start?.line ?? 1, column: 1 })
      else seen.set(n, g.name)
    }
    return { name: g.name as string, color: (g.color as string) ?? groupColor(i), tables: names }
  })
  const loose = tables.map((t) => t.name).filter((n) => !seen.has(n))
  if (loose.length) groups.push({ name: UNGROUPED, color: '#9A9A9A', tables: loose })
  return { model: { tables, relationships, groups }, errors }
}

function lineCol(text: string, offset: number) {
  const before = text.slice(0, offset).split('\n')
  return { line: before.length, column: before[before.length - 1].length + 1 }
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
