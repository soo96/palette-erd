# Implementation Plan

Stack: React + Vite + TypeScript, Monaco, `@dbml/core`, `elkjs` (in a Web Worker), Vitest. No state library; one `useReducer`/context is enough.

## Modules (deep, small interfaces)

| Module | Interface | Hides |
|---|---|---|
| `script` | `parse(text) → { model, errors }`; `setGroupColor(text, group, color) → text` | `@dbml/core`, duplicate-group validation, palette auto-assign, source-text rewriting |
| `layout` | `layout(model, pinned) → { groups, tables, edges }` (async) | ELK compound graph, two-stage group-first ordering, incremental placement of new Tables, pinned override |
| `geometry` | `roundedPath(points, r) → svgPath`; `focusTransform(rect, viewport) → transform` | corner arcs, crow's-foot ends, zoom framing math |
| `canvas` | `<Canvas layout model onPin onFocusGroup onColor />` | SVG render, pan/zoom, drag, highlight, Group Focus animation |
| `export` | `exportAs(kind, model, svg) → Blob` (png/svg/dbml/pgsql) | SVG→PNG, `@dbml/core` exporter |
| `share` | `encode(text) → hash`; `decode(hash) → text` | native CompressionStream + base64url, localStorage |

Seams are real only where two adapters exist: `layout` (ELK vs. a trivial grid used in tests). Everything else is tested at its interface with plain inputs.

## Milestones

**M0 Scaffold.** Vite + TS + Vitest, split layout (Monaco left, empty SVG right), dark mode.

**M1 Spike + parse + static render.** First verify two unknowns against `@dbml/core`: (a) `TableGroup [color]` survives parsing, (b) parse output carries source positions for the color rewrite. If (b) fails, `setGroupColor` uses a regex on the `TableGroup name {` header line. Render Tables with a naive grid. Tests: duplicate-group error, auto palette.

**M2 Layout.** ELK in a Worker; groups as compound nodes, edges with orthogonal routing; `roundedPath` for bends. Tests (property-style on fixtures): no Table/group rectangle overlaps, every Table inside its group box, related Tables closer than unrelated on a known fixture.

**M3 Groups.** Color auto-assign + swatch picker writing back via `setGroupColor`; Group Focus (click, Esc, restore); Group List panel; Pinned Positions + Auto Layout button with undo.

**M4 Editor polish.** Monaco DBML highlighting, error markers, 300ms debounce, incremental placement for newly added Tables.

**M5 Export and share.** PNG/SVG/.dbml/PostgreSQL, URL hash, localStorage, .dbml open/save.

**M6 Perf and ship.** Generate a 100-table / 200-relationship fixture; budget: layout < 2s, 60fps pan/zoom (virtualize off-screen Tables if not). Then deploy (below).

## Deploy
- Public GitHub repo (created in M0: `git init`, push). Add a license for our own code (MIT) and a third-party notice for Apache-2.0 deps (`@dbml/core`).
- Cloudflare Pages connected to the repo: build `npm run build`, output `dist/`, Node version pinned. Push to `main` deploys production; every PR gets a preview URL.
- URL-hash sharing means no redirect rules. Default `*.pages.dev` domain for now; custom domain and final site name later (must not resemble "dbdiagram").
- Pre-release checks on the production build: ELK Worker and `@dbml/core` load, bundle size, dark mode, 100-table fixture, export (PNG/SVG/.dbml/PostgreSQL) works.
- Moving to another static host later only needs `dist/`.

## Risks
- ELK cross-group edges need hierarchy handling set to include children, otherwise routing ignores group borders. Check in M2 first.
- `@dbml/core` bundle size in the browser; lazy-load it if the first paint suffers.
- Layout stability: Pinned Positions must survive Script edits that rename Tables (key by Table name; renames reset that pin).
