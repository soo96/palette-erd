# palette-erd

Browser-only ERD tool: DBML script in, auto-laid-out diagram out, TableGroups color-coded. Read first: `GLOSSARY.md` (terms), `docs/mvp-spec.md`, `docs/implementation-plan.md`, `docs/adr/0001-script-is-source-of-truth.md`. Use the glossary terms (Script, Table, Relationship, TableGroup, Ungrouped, Group Color, Auto Layout, Pinned Position, Group Focus, Group List).

## Workflow
Every change: GitHub issue -> branch `feat/<issue>-<name>` (or `chore/`, `fix/`) -> commit referencing `(#<issue>)` -> push -> PR with `Closes #<issue>` -> squash merge and delete the branch. 이슈 제목/본문, 커밋 메시지, PR 제목/본문은 한글로 쓴다. 이슈와 PR 제목 앞에 `[FEAT]`, `[FIX]`, `[CHORE]` 중 하나를 붙인다 (커밋 메시지에는 붙이지 않는다). Open work is tracked in GitHub issues (labels: `phase-2`, `bug`, `chore`, `needs-user`). Do not push to `main` directly.

## Commands
`npm run dev` · `npm test` (Vitest) · `npm run lint` (oxlint, must be clean) · `npx tsc -b` · `npm run build`. Run all four (plus `npm run e2e` for UI changes) before a PR; CI runs them too and a PR is merged only when green.

## Architecture (src/)
- `script.ts`: DBML -> `Model` (`parse`, synchronous, uses `@dbml/parse`'s `Compiler` + `rawDb`), `setGroupColor` (regex rewrite of the group header), palette.
- `layout.ts`: `elkLayout(model)` in two stages: each group is laid out alone (ELK layered, wrapped to ~1.6:1; if the result is too tall or flat, ratio outside 0.5..2.6 with 6+ tables, it is re-packed by `pack.ts`), then the group boxes are placed as nodes joined by the relationships between groups. Cross-group edges are not routed by ELK; `reconcile` routes them with `routeAround` (A* around every card). `cardWidth` estimates card width from text.
- `pack.ts`: `packGroup`, compact row packing for hub-heavy groups: breadth-first order from the most connected table, hub tried at every slot and kept nearest the block center.
- `scene.ts`: pure layout updates: `reconcile` (keep positions, place new tables next to a neighbor, re-route stale edges by `sig`), `moveTable`. Group boxes are always derived from their tables' bounding box.
- `geometry.ts`: `roundedPath`, `endMarker` (crow's foot), `routeEdge` (cheap, used while dragging), `routeAround` (A* around cards; `refine()` swaps rough routes after a drag), `focusTransform`.
- `search.ts`: `search(model, query)` ranks table and column matches (prefix before substring); `App.tsx` shows them under the toolbar and zooms to the picked table.
- `Minimap.tsx`: 오른쪽 아래 미니맵(그룹 상자 + 보이는 영역), 클릭/드래그로 이동.
- 그룹 접기: `Canvas` 의 `collapsed`(App 상태, 저장 안 함). 접힌 그룹은 작은 상자가 되고 관계선은 `routeEdge` 로 상자에 붙는다.
- `complete.ts`: `suggest(text, offset)`, editor completions read from the raw text (keywords, table names in Ref/TableGroup, columns after `table.` in a Ref, palette after `color:`); `Editor.tsx` registers it with Monaco.
- `Canvas.tsx`: SVG render, pan/zoom, drag, Group Focus clicks. `App.tsx`: state, toolbar, Group List, first-load flow. `Editor.tsx`: Monaco. `export.ts`: exports and Import SQL (`fromPostgres`, lazy `@dbml/core` importer; result is all Ungrouped). `share.ts`: URL hash, localStorage (script and layout).

## Gotchas
- Type check does not catch SVG attribute mistakes (a missing group box once shipped past `tsc`). Look at a real screenshot for rendering changes.
- `monaco-editor` 0.58 exports map is `./*` -> `esm/vs/*.js`: import `monaco-editor/editor/editor.api`, `monaco-editor/features/register.all`, `monaco-editor/editor/editor.worker?worker`.
- `@dbml/core` is ~15MB (it bundles every SQL dialect parser). Do not import it statically: only `export.ts` loads it, lazily, for the SQL exporters (PostgreSQL, MySQL, SQL Server) and the PostgreSQL importer (Import SQL). An E2E test guards the first-load script size.
- ELK edge points are relative to `edge.container`; `elkLayout` converts them to absolute.
- `useState` named `history` shadows `window.history`; use `window.history`.
- Shared links (`#s=...`) must be decoded before the first layout and must not reuse locally saved positions.

## Verifying in a browser
`npm run e2e` builds, starts `vite preview` and drives a real Chrome with `puppeteer-core` (`e2e/app.e2e.ts`): sample render, exact drag, Group Focus + `Esc`, reload persistence, shared link, the four exports, a 100-table fixture. It finds Chrome via `CHROME_PATH` or the usual macOS/Linux paths. CI (`.github/workflows/ci.yml`) runs lint, tsc, unit tests and the E2E on every PR. For visual changes, still take a screenshot and look at it (headless Chrome `--screenshot`).

## Decisions made with the owner
Hand-drawn style is out of the MVP. Corners are rounded (card 8px, group 16px, edge bends 8px). Hosting: Cloudflare Pages (owner connects it; no CLI login on dev machines). Public repo, MIT; third-party notices in `NOTICE.md`; do not use the dbdiagram name or branding.
