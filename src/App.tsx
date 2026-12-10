import { useMemo, useState } from 'react'
import Canvas from './Canvas'
import { gridLayout } from './layout'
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
  const layout = useMemo(() => gridLayout(model), [model])
  return (
    <div className="app">
      <div className="editor">
        <textarea value={script} onChange={(e) => setScript(e.target.value)} spellCheck={false} />
        {errors.length > 0 && <div className="errors">{errors.map((e) => `L${e.line}: ${e.message}`).join('\n')}</div>}
      </div>
      <div className="canvas">
        <div className="toolbar"><button>Auto Layout</button></div>
        <Canvas model={model} layout={layout} />
      </div>
    </div>
  )
}
