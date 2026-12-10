# palette-erd

Browser-only ERD tool: DBML script in, auto-laid-out diagram out, TableGroups color-coded. Read first: `GLOSSARY.md` (terms), `docs/mvp-spec.md`, `docs/implementation-plan.md`, `docs/adr/0001-script-is-source-of-truth.md`. Use the glossary terms (Script, Table, Relationship, TableGroup, Ungrouped, Group Color, Auto Layout, Pinned Position, Group Focus, Group List).

## Workflow
Every change: GitHub issue -> branch `feat/<issue>-<name>` (or `chore/`, `fix/`) -> commit referencing `(#<issue>)` -> push -> PR with `Closes #<issue>` -> squash merge and delete the branch. Open work is tracked in GitHub issues (labels: `phase-2`, `bug`, `chore`, `needs-user`). Do not push to `main` directly.

## Commands
`npm run dev` · `npm test` (Vitest) · `npm run lint` (oxlint, must be clean) · `npx tsc -b` · `npm run build`. Run all four before a PR.

## Architecture (src/)
- `script.ts`: DBML -> `Model` (`parse`), `setGroupColor` (regex rewrite of the group header), palette. `@dbml/core` is loaded lazily; await `ready` before `parse` (tests do `beforeAll(() => ready)`).
- `layout.ts`: `elkLayout(model)` (ELK, groups as compound nodes, `SEPARATE_CHILDREN`, options also set on each group node, layer wrapping for aspect ratio).
- `scene.ts`: pure layout updates: `reconcile` (keep positions, place new tables next to a neighbor, re-route stale edges by `sig`), `moveTable`. Group boxes are always derived from their tables' bounding box.
- `geometry.ts`: `roundedPath`, `endMarker` (crow's foot), `routeEdge`, `focusTransform`.
- `Canvas.tsx`: SVG render, pan/zoom, drag, Group Focus clicks. `App.tsx`: state, toolbar, Group List, first-load flow. `Editor.tsx`: Monaco. `export.ts`, `share.ts`: exports, URL hash, localStorage (script and layout).

## Gotchas
- Type check does not catch SVG attribute mistakes (a missing group box once shipped past `tsc`). Look at a real screenshot for rendering changes.
- `monaco-editor` 0.58 exports map is `./*` -> `esm/vs/*.js`: import `monaco-editor/editor/editor.api`, `monaco-editor/features/register.all`, `monaco-editor/editor/editor.worker?worker`.
- `@dbml/core` is ~15.8MB because it bundles every SQL dialect parser (issue: slim it). Keep it behind the dynamic import.
- ELK edge points are relative to `edge.container`; `elkLayout` converts them to absolute.
- `useState` named `history` shadows `window.history`; use `window.history`.
- Shared links (`#s=...`) must be decoded before the first layout and must not reuse locally saved positions.

## Verifying in a browser
No E2E in the repo yet (issue). Previous checks drove system Chrome with `puppeteer-core` against `npx vite preview --port 4173`: drag a table, click a group (zoom) and `Esc`, the four exports, reload persistence, shared link, and a 100-table fixture (budget: first layout ~1s, zoom frames ~16ms).

## Decisions made with the owner
Hand-drawn style is out of the MVP. Corners are rounded (card 8px, group 16px, edge bends 8px). Hosting: Cloudflare Pages (owner connects it; no CLI login on dev machines). Public repo, MIT; third-party notices in `NOTICE.md`; do not use the dbdiagram name or branding.
