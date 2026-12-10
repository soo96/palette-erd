import type { Layout } from './layout'
// Script <-> URL hash (deflate + base64url) and localStorage.
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

async function pipe(data: Uint8Array, s: CompressionStream | DecompressionStream) {
  const w = s.writable.getWriter()
  void w.write(data as BufferSource)
  void w.close()
  return new Uint8Array(await new Response(s.readable).arrayBuffer())
}

export const encode = async (text: string) => b64(await pipe(new TextEncoder().encode(text), new CompressionStream('deflate-raw')))
export const decode = async (hash: string) => new TextDecoder().decode(await pipe(unb64(hash), new DecompressionStream('deflate-raw')))

const KEY = 'palette-erd:script'
export const loadSaved = () => localStorage.getItem(KEY)
export const save = (text: string) => localStorage.setItem(KEY, text)

// Table positions and routed edges, so a reload keeps dragged cards where they were.
const LKEY = 'palette-erd:layout'
export const saveLayout = (l: Layout) => localStorage.setItem(LKEY, JSON.stringify(l))
export function loadLayout(): Layout | null {
  try {
    const l = JSON.parse(localStorage.getItem(LKEY) ?? 'null')
    return l && typeof l.tables === 'object' && typeof l.groups === 'object' && Array.isArray(l.edges) ? l : null
  } catch {
    return null
  }
}
