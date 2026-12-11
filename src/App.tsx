import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import Canvas, { type View } from './Canvas'
import { focusTransform } from './geometry'
import { search } from './search'
import Minimap from './Minimap'
import { elkLayout, type Layout } from './layout'
import { groupOrder, moveGroup, moveTable, reconcile, refine } from './scene'
import { buildSvg, download, fromPostgres, SQL_DIALECTS, type SqlDialect, svgToPng, toSql } from './export'
import { decode, encode, loadLayout, loadSaved, save, saveLayout } from './share'
import { parse, setGroupColor, UNGROUPED } from './script'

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

const HASH = location.hash.match(/^#s=(.+)$/)?.[1] ?? null // shared script in the URL, read once at startup

const PANEL_KEY = 'palette-erd:panel'
const clampW = (w: number) => Math.round(Math.min(Math.max(w, 240), Math.max(240, window.innerWidth - 320)))
function loadPanel() {
  try {
    const p = JSON.parse(localStorage.getItem(PANEL_KEY) ?? 'null')
    return { w: clampW(Number(p?.w) || 480), hidden: !!p?.hidden }
  } catch {
    return { w: 480, hidden: false }
  }
}

const EMPTY: Layout = { groups: {}, tables: {}, edges: [] }

export default function App() {
  const [script, setScript] = useState(() => loadSaved() ?? SAMPLE)
  const [parsedScript, setParsedScript] = useState(script)
  useEffect(() => { const t = setTimeout(() => setParsedScript(script), 300); return () => clearTimeout(t) }, [script]) // 300ms debounce
  useEffect(() => { save(parsedScript) }, [parsedScript])
  const [hashPending, setHashPending] = useState(!!HASH)
  useEffect(() => { // a shared link (#s=...) wins over localStorage; first layout waits for it
    if (HASH) void decode(HASH).then((t) => { setScript(t); setParsedScript(t) }).catch(() => {}).finally(() => setHashPending(false))
  }, [])
  const savedLayout = useRef<Layout | null>(HASH ? null : loadLayout()) // a shared script must not inherit our positions
  const { model, errors } = useMemo(() => parse(parsedScript), [parsedScript])
  const modelRef = useRef(model)
  useEffect(() => { modelRef.current = model }, [model])
  const [layout, setLayout] = useState<Layout>(() => reconcile(EMPTY, model))
  // 실행 취소/다시 실행: 배치와 스크립트(색 변경 포함)의 스냅샷
  type Snap = { layout: Layout; script: string }
  const [history, setHistory] = useState<Snap[]>([])
  const [future, setFuture] = useState<Snap[]>([])
  const cur = useRef<Snap>(null as unknown as Snap)
  const [view, setView] = useState<View>({ x: 40, y: 80, k: 1 })
  const [before, setBefore] = useState<View | null>(null) // view to restore after Group Focus
  const [selected, setSelected] = useState<string | null>(null)
  const [listOpen, setListOpen] = useState(true)
  const canvasRef = useRef<HTMLDivElement>(null)
  const [panel, setPanel] = useState(loadPanel) // editor width and collapsed state
  useEffect(() => { localStorage.setItem(PANEL_KEY, JSON.stringify(panel)) }, [panel])
  const resize = useRef<{ x: number; w: number } | null>(null)

  const fit = (l: Layout) => {
    const box = canvasRef.current?.getBoundingClientRect()
    const rs = Object.values(l.groups)
    if (!box || !rs.length) return
    const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y))
    const t = focusTransform({ x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y }, box.width, box.height, 40, 1)
    setView({ ...t, anim: true })
  }
  const commit = () => { setHistory((h) => [...h.slice(-49), cur.current]); setFuture([]) }
  const autoLayout = async () => {
    const next = await elkLayout(modelRef.current)
    commit()
    const l = reconcile(next, modelRef.current)
    setLayout(l)
    setBefore(null)
    fit(l)
  }
  const booted = useRef(false)
  useEffect(() => {
    if (hashPending || errors.length) return
    const known = model.tables.filter((t) => layout.tables[t.name]).length
    setLayout((l) => reconcile(l, model)) // eslint-disable-line -- shows tables right away, near their neighbors
    // Most tables are new (a pasted script): lay everything out (undoable) instead of stacking them one by one.
    if (booted.current && model.tables.length >= 3 && known < model.tables.length / 2) void autoLayout()
  }, [model]) // eslint-disable-line
  useEffect(() => { // first load: restore saved positions, otherwise Auto Layout
    if (hashPending || errors.length || booted.current) return
    booted.current = true
    const saved = savedLayout.current
    if (saved && Object.keys(saved.tables).length) {
      const l = reconcile(saved, modelRef.current)
      setLayout(l)
      fit(l)
    } else void elkLayout(modelRef.current).then((n) => { const l = reconcile(n, modelRef.current); setLayout(l); fit(l) })
  }, [hashPending]) // eslint-disable-line
  useEffect(() => { // persist positions (debounced); only once the first layout is settled
    if (!booted.current || !Object.keys(layout.tables).length) return
    const t = setTimeout(() => saveLayout(layout), 300)
    return () => clearTimeout(t)
  }, [layout])

  const focus = (name: string) => {
    const r = layout.groups[name]
    const box = canvasRef.current?.getBoundingClientRect()
    if (!r || !box) return
    setBefore((b) => b ?? view)
    setView({ ...focusTransform(r, box.width, box.height), anim: true })
  }
  const [size, setSize] = useState({ w: 800, h: 600 })
  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const toggle = (g: string) => setCollapsed((c) => { const n = new Set(c); if (!n.delete(g)) n.add(g); return n })
  const [query, setQuery] = useState('')
  const hits = useMemo(() => search(model, query), [model, query])
  const goTo = (table: string) => {
    const r = layout.tables[table]
    const box = canvasRef.current?.getBoundingClientRect()
    if (!r || !box) return
    setSelected(table)
    setCollapsed((c) => { const n = new Set(c); for (const g of model.groups) if (g.tables.includes(table)) n.delete(g.name); return n }) // 접힌 그룹 안이면 펼친다
    setBefore((b) => b ?? view)
    setView({ ...focusTransform(r, box.width, box.height, 120, 1.5), anim: true })
    setQuery('')
  }
  const restore = () => {
    if (before) setView({ ...before, anim: true })
    setBefore(null)
  }
  useEffect(() => { cur.current = { layout, script } })
  const restoreSnap = (sn: Snap) => { setLayout(sn.layout); setScript(sn.script) }
  const undo = () => {
    const sn = history[history.length - 1]
    if (!sn) return
    setHistory(history.slice(0, -1)); setFuture([...future, cur.current]); restoreSnap(sn)
  }
  const redo = () => {
    const sn = future[future.length - 1]
    if (!sn) return
    setFuture(future.slice(0, -1)); setHistory([...history, cur.current]); restoreSnap(sn)
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') restore()
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !(e.target instanceof HTMLElement && e.target.closest('.editor'))) { e.preventDefault(); if (e.shiftKey) redo(); else undo() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const [msg, setMsg] = useState('')
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 2500) }
  const svgEl = () => canvasRef.current!.querySelector('svg') as SVGSVGElement
  const exportAs = async (kind: string) => {
    try {
      if (kind === 'dbml') download(new Blob([script], { type: 'text/plain' }), 'diagram.dbml')
      else if (kind in SQL_DIALECTS) {
        const d = SQL_DIALECTS[kind as SqlDialect]
        setMsg(`Preparing ${d.label} export…`) // first use downloads the SQL exporter (~15MB)
        try { download(new Blob([await toSql(script, kind as SqlDialect)], { type: 'text/plain' }), d.file) } finally { setMsg('') }
      }
      else {
        const { text, w, h } = buildSvg(svgEl(), layout)
        if (kind === 'svg') download(new Blob([text], { type: 'image/svg+xml' }), 'diagram.svg')
        else download(await svgToPng(text, w, h), 'diagram.png')
      }
    } catch (e: any) { flash(`Export failed: ${e?.message ?? e}`) }
  }
  const share = async () => {
    const url = `${location.origin}${location.pathname}#s=${await encode(script)}`
    window.history.replaceState(null, '', url)
    await navigator.clipboard.writeText(url).catch(() => {})
    flash('Link copied')
  }
  const load = (t: string) => { setScript(t); setParsedScript(t); setLayout(EMPTY); void elkLayoutSoon() }
  const open = (f?: File) => f && void f.text().then(load)
  const importSql = async (f?: File) => {
    if (!f) return
    setMsg('Importing SQL…') // first use downloads the SQL importer (~15MB)
    try { load(await fromPostgres(await f.text())); setMsg('') } catch (e: any) { flash(`Import failed: ${e?.diags?.[0]?.message ?? e?.message ?? e}`) }
  }
  const elkLayoutSoon = () => setTimeout(() => void autoLayout(), 50)

  const orderedGroups = useMemo(() => {
    const byName = Object.fromEntries(model.groups.map((g) => [g.name, g]))
    return groupOrder(layout, model).map((n) => byName[n])
  }, [layout, model])
  const lastRecolor = useRef(0)
  const recolor = (g: string, c: string) => {
    if (Date.now() - lastRecolor.current > 800) commit() // 색 선택기를 끌 때 연속 변경은 한 번으로 묶는다
    lastRecolor.current = Date.now()
    setScript((s) => setGroupColor(s, g, c))
  }

  return (
    <div className="app" style={{ gridTemplateColumns: panel.hidden ? '0 0 1fr' : `${panel.w}px 6px 1fr` }}>
      <div className="editor" style={panel.hidden ? { borderRight: 0 } : undefined}>
        <Suspense fallback={null}><Editor value={script} onChange={setScript} errors={errors} /></Suspense>
        {errors.length > 0 && <div className="errors">{errors.map((e) => `L${e.line}: ${e.message}`).join('\n')}</div>}
      </div>
      <div
        className="divider"
        title="Drag to resize, double-click to collapse"
        onPointerDown={(e) => { resize.current = { x: e.clientX, w: panel.w }; e.currentTarget.setPointerCapture(e.pointerId) }}
        onPointerMove={(e) => { const r = resize.current; if (r) setPanel((p) => ({ ...p, w: clampW(r.w + e.clientX - r.x) })) }}
        onPointerUp={() => { resize.current = null }}
        onDoubleClick={() => setPanel((p) => ({ ...p, hidden: true }))}
      />
      <div className="canvas" ref={canvasRef}>
        <div className="search">
          <input value={query} placeholder="Search tables and columns" aria-label="Search"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) goTo(hits[0].table); if (e.key === 'Escape') { setQuery(''); e.stopPropagation() } }} />
          {hits.length > 0 && <div className="hits">{hits.map((h) => (
            <button key={h.table + '.' + (h.field ?? '')} onClick={() => goTo(h.table)}>{h.table}{h.field && <span>.{h.field}</span>}</button>
          ))}</div>}
        </div>
        <div className="toolbar">
          <button onClick={() => setPanel((p) => ({ ...p, hidden: !p.hidden }))} title="Show or hide the editor">{panel.hidden ? 'Show editor' : 'Hide editor'}</button>
          <button onClick={autoLayout}>Auto Layout</button>
          <button onClick={() => fit(layout)}>Fit</button>
          <button onClick={undo} disabled={!history.length}>Undo</button>
          <button onClick={redo} disabled={!future.length}>Redo</button>
          <select value="" onChange={(e) => { if (e.target.value) void exportAs(e.target.value) }} title="Export">
            <option value="">Export…</option>
            <option value="png">PNG</option><option value="svg">SVG</option>
            <option value="dbml">.dbml</option>
            {Object.entries(SQL_DIALECTS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
          </select>
          <button onClick={share}>Share</button>
          <label className="btn">Open<input type="file" accept=".dbml,.txt" hidden onChange={(e) => open(e.target.files?.[0])} /></label>
          <label className="btn" title="PostgreSQL DDL; imported tables are Ungrouped">Import SQL<input type="file" accept=".sql" hidden onChange={(e) => { void importSql(e.target.files?.[0]); e.target.value = '' }} /></label>
          {before && <button onClick={restore}>Back (Esc)</button>}
        </div>
        {msg && <div className="toast">{msg}</div>}
        <div className="glist">
          <button onClick={() => setListOpen(!listOpen)}>Groups {listOpen ? '▾' : '▸'}</button>
          {listOpen && orderedGroups.map((g) => (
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
          collapsed={collapsed} onToggle={toggle}
          onDragStart={commit}
          onDragEnd={() => setLayout((l) => refine(l))}
          onMoveGroup={(g, start, dx, dy) => setLayout(moveGroup(start, model, g, dx, dy))}
          onFocus={focus} onBackground={() => { setSelected(null); restore() }} onColor={recolor}
        />
        <Minimap model={model} layout={layout} view={view} size={size} onView={setView} />
      </div>
    </div>
  )
}
