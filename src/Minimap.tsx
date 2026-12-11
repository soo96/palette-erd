import type { Layout } from './layout'
import type { Model } from './script'
import type { View } from './Canvas'

const W = 180, H = 120

// 전체 그룹 상자와 현재 보이는 영역. 클릭하면 그 지점이 화면 중앙에 오도록 이동한다.
export default function Minimap({ model, layout, view, size, onView }: { model: Model; layout: Layout; view: View; size: { w: number; h: number }; onView: (v: View) => void }) {
  const gs = Object.entries(layout.groups)
  if (!gs.length) return null
  const x0 = Math.min(...gs.map(([, r]) => r.x)), y0 = Math.min(...gs.map(([, r]) => r.y))
  const x1 = Math.max(...gs.map(([, r]) => r.x + r.w)), y1 = Math.max(...gs.map(([, r]) => r.y + r.h))
  const s = Math.min(W / (x1 - x0), H / (y1 - y0))
  const color = (n: string) => model.groups.find((g) => g.name === n)?.color ?? '#999'
  const go = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.buttons !== 1 && e.type !== 'pointerdown') return
    const b = e.currentTarget.getBoundingClientRect()
    const wx = x0 + (e.clientX - b.left) / s, wy = y0 + (e.clientY - b.top) / s
    onView({ k: view.k, x: size.w / 2 - wx * view.k, y: size.h / 2 - wy * view.k, anim: false })
  }
  // 보이는 영역(월드 좌표)
  const vx = -view.x / view.k, vy = -view.y / view.k, vw = size.w / view.k, vh = size.h / view.k
  return (
    <svg className="minimap" data-minimap width={W} height={H} onPointerDown={go} onPointerMove={go}>
      {gs.map(([n, r]) => <rect key={n} x={(r.x - x0) * s} y={(r.y - y0) * s} width={r.w * s} height={r.h * s} fill={color(n)} fillOpacity={0.35} stroke={color(n)} />)}
      <rect data-viewport x={(vx - x0) * s} y={(vy - y0) * s} width={vw * s} height={vh * s} fill="none" stroke="currentColor" strokeWidth={1.5} />
    </svg>
  )
}
