import { useEffect, useRef } from 'react'
import { loader, Editor as Monaco } from '@monaco-editor/react'
import * as monaco from 'monaco-editor/editor/editor.api'
import 'monaco-editor/features/register.all'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import type { ScriptError } from './script'
import { suggest } from './complete'

;(self as any).MonacoEnvironment = { getWorker: () => new EditorWorker() }
loader.config({ monaco })

monaco.languages.register({ id: 'dbml' })
monaco.languages.setMonarchTokensProvider('dbml', {
  tokenizer: {
    root: [
      [/\/\/.*$/, 'comment'],
      [/\b(Table|TableGroup|Ref|Enum|Project|Indexes|Note|as)\b/, 'keyword'],
      [/\b(pk|primary key|unique|not null|null|increment|default|ref|color)\b/, 'type'],
      [/#[0-9a-fA-F]{3,8}\b/, 'number'],
      [/'[^']*'|"[^"]*"/, 'string'],
      [/[<>-]+/, 'operator'],
    ],
  },
})
const KIND = { keyword: 'Keyword', table: 'Class', column: 'Field', color: 'Color' } as const
monaco.languages.registerCompletionItemProvider('dbml', {
  triggerCharacters: ['.', '#'],
  provideCompletionItems(model, pos) {
    const offset = model.getOffsetAt(pos)
    const { from, items } = suggest(model.getValue(), offset)
    const range = monaco.Range.fromPositions(model.getPositionAt(from), pos)
    return {
      suggestions: items.map((s) => ({
        label: s.label,
        kind: monaco.languages.CompletionItemKind[KIND[s.kind]],
        insertText: s.kind === 'keyword' || /^[\w#]+$/.test(s.label) ? s.label : `"${s.label}"`,
        range,
      })),
    }
  },
})

export default function Editor({ value, onChange, errors }: { value: string; onChange: (v: string) => void; errors: ScriptError[] }) {
  const ed = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const mark = () => {
    const m = ed.current?.getModel()
    if (!m) return
    monaco.editor.setModelMarkers(m, 'dbml', errors.map((e) => ({
      severity: monaco.MarkerSeverity.Error,
      message: e.message,
      startLineNumber: e.line, startColumn: e.column,
      endLineNumber: e.line, endColumn: m.getLineMaxColumn(Math.min(e.line, m.getLineCount())),
    })))
  }
  useEffect(mark, [errors, value])
  return (
    <Monaco
      language="dbml"
      theme={matchMedia('(prefers-color-scheme: dark)').matches ? 'vs-dark' : 'vs'}
      value={value}
      onChange={(v) => onChange(v ?? '')}
      onMount={(e) => { ed.current = e; mark() }}
      options={{ minimap: { enabled: false }, fontSize: 13, scrollBeyondLastLine: false, automaticLayout: true, tabSize: 2 }}
    />
  )
}
