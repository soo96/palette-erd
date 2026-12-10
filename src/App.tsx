import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import Canvas, { type View } from './Canvas'
import { focusTransform } from './geometry'
import { elkLayout, type Layout } from './layout'
import { moveTable, reconcile } from './scene'
import { parse, ready, setGroupColor, UNGROUPED } from './script'

const SAMPLE = `Table users {
  id int [pk]
  name varchar
}
Table orders {
  id int [pk]
  user_id int
}
Table products {
  id int [pk]
  title varchar
}
Ref: orders.user_id > users.id
TableGroup accounts [color: #4E79A7] { users }
TableGroup sales { orders
  products }
`

const Editor = lazy(() => import('./Editor'))

const EMPTY: Layout = { groups: {}, tables: {}, edges: [] }

export default function App() {
  const [script, setScript] = useState(SAMPLE)
  const [parsedScript, setParsedScript] = useState(script)
  useEffect(() => { const t = setTimeout(() => setParsedScript(script), 300); return () => clearTimeout(t) }, [script]) // 300ms debounce
  const [loaded, setLoaded] = useState(false)
  useEffect(() => { void ready.then(() => setLoaded(true)) }, [])
  const { model, errors } = useMemo(() => parse(parsedScript), [parsedScript, loaded]) // eslint-disable-line
  const modelRef = useRef(model)
  modelRef.current = model
  const [layout, setLayout] = useState<Layout>(() => reconcile(EMPTY, model))
  const [history, setHistory] = useState<Layout[]>([])
  const [view, setView] = useState<View>({ x: 40, y: 80, k: 1 })
  const [before, setBefore] = useState<View | null>(null) // view to restore after Group Focus
  const [selected, setSelected] = useState<string | null>(null)
  const [listOpen, setListOpen] = useState(true)
  const canvasRef = useRef<HTMLDivElement>(null)

  const autoLayout = async () => {
    const next = await elkLayout(modelRef.current)
    setHistory((h) => [...h.slice(-19), layout])
    setLayout(reconcile(next, modelRef.current))
    setBefore(null)
  }
  useEffect(() => { if (loaded && !errors.length) void elkLayout(modelRef.current).then((l) => setLayout(reconcile(l, modelRef.current))) }, [loaded]) // eslint-disable-line -- first load only
  useEffect(() => { if (!errors.length) setLayout((l) => reconcile(l, model)) }, [model]) // eslint-disable-line

  const focus = (name: string) => {
    const r = layout.groups[name]
    const box = canvasRef.current?.getBoundingClientRect()
    if (!r || !box) return
    setBefore((b) => b ?? view)
    setView({ ...focusTransform(r, box.width, box.height), anim: true })
  }
  const restore = () => {
    if (before) setView({ ...before, anim: true })
    setBefore(null)
  }
  const undo = () => setHistory((h) => {
    if (!h.length) return h
    setLayout(h[h.length - 1])
    return h.slice(0, -1)
  })

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') restore()
      if ((e.metaKey || e.ctrlKey) && e.key === 'z' && !(e.target instanceof HTMLElement && e.target.closest('.editor'))) { e.preventDefault(); undo() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const recolor = (g: string, c: string) => setScript((s) => setGroupColor(s, g, c))

  return (
    <div className="app">
      <div className="editor">
        <Suspense fallback={null}><Editor value={script} onChange={setScript} errors={errors} /></Suspense>
        {errors.length > 0 && <div className="errors">{errors.map((e) => `L${e.line}: ${e.message}`).join('\n')}</div>}
      </div>
      <div className="canvas" ref={canvasRef}>
        <div className="toolbar">
          <button onClick={autoLayout}>Auto Layout</button>
          <button onClick={undo} disabled={!history.length}>Undo</button>
          {before && <button onClick={restore}>Back (Esc)</button>}
        </div>
        <div className="glist">
          <button onClick={() => setListOpen(!listOpen)}>Groups {listOpen ? '▾' : '▸'}</button>
          {listOpen && model.groups.map((g) => (
            <div key={g.name} className="gitem">
              {g.name === UNGROUPED
                ? <span className="dot" style={{ background: g.color }} />
                : <input type="color" className="swatch" value={g.color.length === 7 ? g.color : '#888888'} onChange={(e) => recolor(g.name, e.target.value)} />}
              <span className="gname" onClick={() => g.name !== UNGROUPED && focus(g.name)}>{g.name}</span>
              <span className="gcount">{g.tables.length}</span>
            </div>
          ))}
        </div>
        <Canvas
          model={model} layout={layout} view={view} onView={setView} selected={selected} onSelect={setSelected}
          onMove={(t, x, y) => setLayout((l) => moveTable(l, model, t, x, y))}
          onFocus={focus} onBackground={() => { setSelected(null); restore() }} onColor={recolor}
        />
      </div>
    </div>
  )
}
