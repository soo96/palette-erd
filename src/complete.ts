import { PALETTE } from './script'

export type Suggestion = { label: string; kind: 'keyword' | 'table' | 'column' | 'color' }

export const KEYWORDS = ['Table', 'Ref', 'TableGroup', 'Enum', 'Note', 'Project', 'Indexes', 'pk', 'ref', 'unique', 'not null', 'increment', 'default', 'note', 'color']

const unquote = (s: string) => s.replace(/"/g, '')

// Tables and their columns, read straight from the text: the Script is often invalid mid-typing, so the parser is no help here.
// ponytail: regex scan; misses columns after a nested `indexes { }` block and ignores comments/strings.
export function tablesIn(text: string): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const m of text.matchAll(/^\s*Table\s+("[^"]+"|[\w.]+)[^{\n]*\{([^}]*)/gm)) {
    const cols = m[2].split('\n').map((l) => l.trim().match(/^("[^"]+"|\w+)/)?.[1]).filter((c): c is string => !!c && !/^(Note|indexes|Indexes)$/.test(c))
    out.set(unquote(m[1]), cols.map(unquote))
  }
  return out
}

// What to offer at `offset`, and where the token being completed starts (`from`), for the editor's replace range.
export function suggest(text: string, offset: number): { from: number; items: Suggestion[] } {
  const before = text.slice(0, offset)
  const line = before.slice(before.lastIndexOf('\n') + 1)
  const from = offset - (line.match(/[\w#]*$/)?.[0].length ?? 0)
  const tables = tablesIn(text)
  const tableItems = (): Suggestion[] => [...tables.keys()].map((label) => ({ label, kind: 'table' }))

  // Header of the innermost open `{` block before the cursor.
  const stack: string[] = []
  for (let i = 0; i < before.length; i++) {
    if (before[i] === '{') stack.push(before.slice(before.lastIndexOf('\n', i) + 1, i))
    else if (before[i] === '}') stack.pop()
  }
  const block = stack.at(-1)?.trim() ?? ''

  if (/\bcolor:\s*[\w#]*$/.test(line)) return { from, items: PALETTE.map((label) => ({ label, kind: 'color' })) }
  const inRef = /^\s*Ref\b/.test(line) || /\bref:[^\]]*$/.test(line) || /^Ref\b/.test(block)
  if (inRef) {
    const dot = line.match(/("[^"]+"|\w+)\.\w*$/)
    if (dot) return { from, items: (tables.get(unquote(dot[1])) ?? []).map((label) => ({ label, kind: 'column' })) }
    return { from, items: tableItems() }
  }
  if (/^TableGroup\b/.test(block)) return { from, items: tableItems() }
  return { from, items: KEYWORDS.map((label) => ({ label, kind: 'keyword' })) }
}
