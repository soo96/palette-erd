import type { Model } from './script'

export type Rect = { x: number; y: number; w: number; h: number }
export type Layout = {
  groups: Record<string, Rect>
  tables: Record<string, Rect>
  edges: { from: string; to: string; points: { x: number; y: number }[] }[]
}

export const CARD_W = 180
export const ROW_H = 22
export const HEAD_H = 30
export const cardHeight = (fields: number) => HEAD_H + fields * ROW_H + 6

// ponytail: placeholder grid per group, replaced by ELK in M2
export function gridLayout(model: Model): Layout {
  const layout: Layout = { groups: {}, tables: {}, edges: [] }
  const byName = Object.fromEntries(model.tables.map((t) => [t.name, t]))
  let y = 0
  for (const g of model.groups) {
    let x = 20, rowH = 0, maxX = 0
    const top = y + 40
    let cy = top
    for (const n of g.tables) {
      const h = cardHeight(byName[n].fields.length)
      layout.tables[n] = { x, y: cy, w: CARD_W, h }
      x += CARD_W + 20; rowH = Math.max(rowH, h); maxX = Math.max(maxX, x)
      if (x > 800) { x = 20; cy += rowH + 20; rowH = 0 }
    }
    const bottom = cy + rowH
    layout.groups[g.name] = { x: 0, y, w: Math.max(maxX, 220), h: bottom - y + 20 }
    y = bottom + 60
  }
  return layout
}
