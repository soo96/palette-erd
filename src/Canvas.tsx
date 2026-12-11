import { useRef } from 'react'
import type { Model } from './script'
import { UNGROUPED } from './script'
import type { Layout } from './layout'
import { HEAD_H, ROW_H } from './layout'
import { endMarker, roundedPath, routeEdge } from './geometry'

export const R_CARD = 8
export const R_GROUP = 16
export const R_EDGE = 8

export type View = { x: number; y: number; k: number; anim?: boolean }

type Props = {
  model: Model
  layout: Layout
  view: View
  onView: (v: View) => void
  selected: string | null
  onSelect: (t: string | null) => void
  onMove: (t: string, x: number, y: number) => void
  onMoveGroup: (group: string, start: Layout, dx: number, dy: number) => void
  collapsed: Set<string>
  onToggle: (group: string) => void
  onDragStart: () => void
  onDragEnd: () => void
  onFocus: (group: string) => void
  onBackground: () => void
  onColor: (group: string, color: string) => void
}

type Drag = { kind: 'pan' | 'table' | 'group'; name?: string; sx: number; sy: number; ox: number; oy: number; moved: boolean; start: Layout; gx: number; gy: number }

export default function Canvas({ model, layout, view, onView, selected, onSelect, onMove, onMoveGroup, collapsed, onToggle, onDragStart, onDragEnd, onFocus, onBackground, onColor }: Props) {
  const drag = useRef<Drag | null>(null)
  const color = Object.fromEntries(model.groups.flatMap((g) => g.tables.map((t) => [t, g.color])))
  // 접힌 그룹은 이름과 테이블 수만 보이는 작은 상자가 되고, 그 안 테이블의 관계선은 상자에 붙는다.
  const groupOf = Object.fromEntries(model.groups.flatMap((g) => g.tables.map((t) => [t, g.name])))
  const box = (g: string) => { const r = layout.groups[g]; return { x: r.x, y: r.y, w: Math.min(r.w, 230), h: 56 } }
  const seen = new Set<string>()
  const manyAt = (t: string, o: string) =>
    model.relationships.some((r) => (r.from.table === t && r.to.table === o && r.from.many) || (r.to.table === t && r.from.table === o && r.to.many))

  const down = (e: React.PointerEvent) => {
    const el = e.target as Element
    const tbl = el.closest('[data-table]')?.getAttribute('data-table')
    const grp = el.closest('[data-group]')?.getAttribute('data-group')
    const r = tbl ? layout.tables[tbl] : null
    drag.current = { kind: tbl ? 'table' : grp ? 'group' : 'pan', name: tbl ?? grp ?? undefined, sx: e.clientX, sy: e.clientY, ox: r ? r.x : view.x, oy: r ? r.y : view.y, moved: false, start: layout, gx: e.clientX, gy: e.clientY }
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    if (!d.moved && d.kind !== 'pan') onDragStart() // 드래그가 시작되는 순간 한 번만
    d.moved = true
    if (d.kind === 'table') onMove(d.name!, d.ox + dx / view.k, d.oy + dy / view.k)
    else if (d.kind === 'group') onMoveGroup(d.name!, d.start, (e.clientX - d.gx) / view.k, (e.clientY - d.gy) / view.k)
    else {
      onView({ ...view, x: view.x + (e.clientX - d.sx), y: view.y + (e.clientY - d.sy), anim: false })
      d.sx = e.clientX
      d.sy = e.clientY
    }
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (d?.moved && d.kind !== 'pan') onDragEnd()
    if (!d || d.moved) return
    if (d.kind === 'table') onSelect(selected === d.name ? null : d.name!)
    else if (d.kind === 'group' && d.name !== UNGROUPED) onFocus(d.name!)
    else onBackground()
  }
  const wheel = (e: React.WheelEvent) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left, py = e.clientY - rect.top
    const k = Math.min(3, Math.max(0.1, view.k * Math.exp(-e.deltaY * 0.0015)))
    onView({ k, x: px - ((px - view.x) / view.k) * k, y: py - ((py - view.y) / view.k) * k, anim: false })
  }

  return (
    <svg onPointerDown={down} onPointerMove={move} onPointerUp={up} onWheel={wheel}>
      <g style={{ transform: `translate(${view.x}px,${view.y}px) scale(${view.k})`, transformOrigin: '0 0', transition: view.anim ? 'transform .4s ease' : 'none' }}>
        {model.groups.map((g) => {
          const full = layout.groups[g.name]
          if (!full) return null
          const off = collapsed.has(g.name)
          const r = off ? box(g.name) : full
          return (
            <g key={g.name} data-group={g.name} data-collapsed={off || undefined} style={{ cursor: 'grab' }}>
              <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={R_GROUP} fill={g.color} fillOpacity={off ? 0.3 : 0.12} stroke={g.color} strokeWidth={1.5} />
              <text x={r.x + 14} y={r.y + 24} fontWeight={600} fill={g.color}>{g.name}</text>
              {off && <text x={r.x + 14} y={r.y + 44} fontSize={12} fill="var(--fg)" opacity={0.7}>{g.tables.length} {g.tables.length === 1 ? 'table' : 'tables'}</text>}
              <text data-toggle={g.name} x={r.x + r.w - 26} y={r.y + 25} fontSize={16} fill={g.color} style={{ cursor: 'pointer' }}
                onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={() => onToggle(g.name)}>{off ? '▸' : '▾'}</text>
              {!off && g.name !== UNGROUPED && (
                <foreignObject x={r.x + 22 + g.name.length * 8} y={r.y + 10} width={18} height={18} onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
                  <input type="color" className="swatch" value={g.color.length === 7 ? g.color : '#888888'} onChange={(e) => onColor(g.name, e.target.value)} title="Group color" />
                </foreignObject>
              )}
            </g>
          )
        })}
        {layout.edges.map((e) => {
          const ca = collapsed.has(groupOf[e.from]), cb = collapsed.has(groupOf[e.to])
          if (ca && cb && groupOf[e.from] === groupOf[e.to]) return null // 접힌 그룹 안의 관계선
          if ((ca || cb) && seen.has(`${ca ? groupOf[e.from] : e.from}>${cb ? groupOf[e.to] : e.to}`)) return null // 같은 상자 사이의 중복
          if (ca || cb) seen.add(`${ca ? groupOf[e.from] : e.from}>${cb ? groupOf[e.to] : e.to}`)
          const p = ca || cb ? routeEdge(ca ? box(groupOf[e.from]) : layout.tables[e.from], cb ? box(groupOf[e.to]) : layout.tables[e.to]) : e.points, n = p.length
          if (n < 2) return null
          const on = !selected || e.from === selected || e.to === selected
          return (
            <g key={e.from + e.to} fill="none" stroke="var(--fg)" strokeOpacity={selected ? (on ? 0.9 : 0.12) : 0.55} strokeWidth={selected && on ? 2.2 : 1.5} pointerEvents="none">
              <path d={roundedPath(p, R_EDGE)} />
              {!ca && <path d={endMarker(p[0], p[1], manyAt(e.from, e.to))} />}
              {!cb && <path d={endMarker(p[n - 1], p[n - 2], manyAt(e.to, e.from))} />}
            </g>
          )
        })}
        {model.tables.map((t) => {
          const r = layout.tables[t.name]
          if (!r || collapsed.has(groupOf[t.name])) return null
          return (
            <g key={t.name} data-table={t.name} transform={`translate(${r.x} ${r.y})`} style={{ cursor: 'grab' }}>
              {t.note && <title>{t.note}</title>}
              <clipPath id={`c-${t.name}`}><rect width={r.w} height={r.h} rx={R_CARD} /></clipPath>
              <rect width={r.w} height={r.h} rx={R_CARD} fill="var(--bg)" stroke={color[t.name]} strokeWidth={selected === t.name ? 3 : 1.5} />
              <g clipPath={`url(#c-${t.name})`}><rect width={r.w} height={HEAD_H} fill={color[t.name]} /></g>
              <text x={10} y={20} fill="#fff" fontWeight={600}>{t.name}</text>
              {t.fields.map((f, i) => (
                <text key={f.name} x={10} y={HEAD_H + 16 + i * ROW_H} fill="var(--fg)" fontSize={12}>
                  {f.note && <title>{f.note}</title>}
                  {f.pk ? '🔑 ' : ''}{f.name}<tspan x={r.w - 10} textAnchor="end" opacity={0.6}>{f.type}</tspan>
                </text>
              ))}
            </g>
          )
        })}
      </g>
    </svg>
  )
}
