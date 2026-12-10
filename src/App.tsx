import { useState } from 'react'

export default function App() {
  const [script, setScript] = useState('Table users {\n  id int [pk]\n}\n')
  return (
    <div className="app">
      <div className="editor">
        <textarea value={script} onChange={(e) => setScript(e.target.value)} spellCheck={false} />
      </div>
      <div className="canvas">
        <div className="toolbar"><button>Auto Layout</button></div>
        <svg />
      </div>
    </div>
  )
}
