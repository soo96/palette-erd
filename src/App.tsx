import { useEffect, useMemo, useState } from 'react'
import Canvas from './Canvas'
import { elkLayout, gridLayout, type Layout } from './layout'
import { parse } from './script'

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

export default function App() {
  const [script, setScript] = useState(SAMPLE)
  const { model, errors } = useMemo(() => parse(script), [script])
  const [layout, setLayout] = useState<Layout>(() => gridLayout(model))
  const run = () => elkLayout(model).then(setLayout)
  // ponytail: re-layout on every valid change for now; M3 limits this to first load + button
  useEffect(() => { if (!errors.length) void run() }, [model]) // eslint-disable-line
  return (
    <div className="app">
      <div className="editor">
        <textarea value={script} onChange={(e) => setScript(e.target.value)} spellCheck={false} />
        {errors.length > 0 && <div className="errors">{errors.map((e) => `L${e.line}: ${e.message}`).join('\n')}</div>}
      </div>
      <div className="canvas">
        <div className="toolbar"><button onClick={run}>Auto Layout</button></div>
        <Canvas model={model} layout={layout} />
      </div>
    </div>
  )
}
