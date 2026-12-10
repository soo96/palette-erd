import type { Model } from './script'
import type { Layout } from './layout'
import { HEAD_H, ROW_H } from './layout'
import { endMarker, roundedPath } from './geometry'

export const R_CARD = 8
export const R_GROUP = 16
export const R_EDGE = 8

export default function Canvas({ model, layout }: { model: Model; layout: Layout }) {
  const manyAt = (t: string, o: string) => model.relationships.some((r) => (r.from.table === t && r.to.table === o && r.from.many) || (r.to.table === t && r.from.table === o && r.to.many))
  const color = Object.fromEntries(model.groups.flatMap((g) => g.tables.map((t) => [t, g.color])))
  return (
    <svg>
      <g transform="translate(20 70)">
        {model.groups.map((g) => {
          const r = layout.groups[g.name]
          return r && (
            <g key={g.name}>
              <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={R_GROUP} fill={g.color} fillOpacity={0.12} stroke={g.color} strokeWidth={1.5} />
              <text x={r.x + 14} y={r.y + 24} fontWeight={600} fill={g.color}>{g.name}</text>
            </g>
          )
        })}
        {layout.edges.map((e) => {
          const p = e.points, n = p.length
          if (n < 2) return null
          return (
            <g key={e.from + e.to} fill="none" stroke="var(--fg)" strokeOpacity={0.55} strokeWidth={1.5}>
              <path d={roundedPath(p, R_EDGE)} />
              <path d={endMarker(p[0], p[1], manyAt(e.from, e.to))} />
              <path d={endMarker(p[n - 1], p[n - 2], manyAt(e.to, e.from))} />
            </g>
          )
        })}
        {model.tables.map((t) => {
          const r = layout.tables[t.name]
          if (!r) return null
          return (
            <g key={t.name} transform={`translate(${r.x} ${r.y})`}>
              <clipPath id={`c-${t.name}`}><rect width={r.w} height={r.h} rx={R_CARD} /></clipPath>
              <rect width={r.w} height={r.h} rx={R_CARD} fill="var(--bg)" stroke={color[t.name]} strokeWidth={1.5} />
              <g clipPath={`url(#c-${t.name})`}><rect width={r.w} height={HEAD_H} fill={color[t.name]} /></g>
              <text x={10} y={20} fill="#fff" fontWeight={600}>{t.name}</text>
              {t.fields.map((f, i) => (
                <text key={f.name} x={10} y={HEAD_H + 16 + i * ROW_H} fill="var(--fg)" fontSize={12}>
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
