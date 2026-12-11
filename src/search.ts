import type { Model } from './script'

export type Hit = { table: string; field?: string }

// Table and column search: prefix matches first, then substring matches; tables before their columns.
export function search(model: Model, query: string, limit = 30): Hit[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const scored: { hit: Hit; score: number }[] = []
  for (const t of model.tables) {
    const name = t.name.toLowerCase()
    const at = name.indexOf(q)
    if (at >= 0) scored.push({ hit: { table: t.name }, score: at === 0 ? 0 : 2 })
    for (const f of t.fields) {
      const fa = f.name.toLowerCase().indexOf(q)
      if (fa >= 0) scored.push({ hit: { table: t.name, field: f.name }, score: fa === 0 ? 1 : 3 })
    }
  }
  return scored.sort((a, b) => a.score - b.score).slice(0, limit).map((s) => s.hit)
}
