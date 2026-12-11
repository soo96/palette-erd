# MVP Spec (working name: erd-site)

Goal: a free dbdiagram.io-style ERD tool where TableGroups are first-class. Terms are defined in `GLOSSARY.md`.

## Product shape
- Static SPA, no backend or accounts. React + Vite + TypeScript.
- Layout: left Script editor (Monaco), right infinite canvas with a floating minimal toolbar. Light and dark mode.
- Persistence: localStorage (script and table positions), URL-hash sharing (script only; a shared link gets a fresh layout), `.dbml` import/export.

## Script
- DBML subset parsed with `@dbml/core` (Apache-2.0): `Table`, `Ref` (`>` `<` `-` `<>`), `TableGroup`.
- Group color via `TableGroup name [color: #xxx]`. The Script is the single source of truth; the color picker rewrites it.
- A Table in two TableGroups is a parse-level error.
- Editor: syntax highlight, error line markers, ~300ms debounced live render. No autocomplete.

## Auto Layout
- ELK (`elkjs`); each TableGroup is a compound node, Ungrouped is an implicit group.
- Two stages: arrange group boxes by inter-group relationship weight, then Tables inside each group. Group cohesion wins over relationship adjacency.
- Runs on first load and on the Auto Layout button (full re-layout, discards Pinned Positions, undoable with Ctrl+Z). New Tables are placed incrementally near their related Tables.
- Target: 100 Tables, 200 Relationships.

## Rendering
- Clean SVG, no sketch effect. Rounded corners everywhere: Table 8px, group box 16px, relationship bends 8px (constants in one place).
- Relationships: crow's-foot ends, orthogonal routing with rounded bends.
- Group colors: auto-assigned from a colorblind-friendly 8-10 color palette, overridable.

## Canvas interaction
- Pan/zoom, drag Tables, click a Table to highlight its Relationships.
- Click a group (header or background) = Group Focus; color changed only via the swatch beside the group label. Esc or empty click restores the view.
- Group List panel (floating, top-left, collapsible).
- No GUI structure editing (add/delete Table or column): text only.

## Export
PNG, SVG, `.dbml`, PostgreSQL DDL (`@dbml/core` exporter).

## Import
Open a `.dbml` file, or Import SQL: a PostgreSQL DDL `.sql` file converted to DBML by the `@dbml/core` importer (loaded lazily) and laid out like a pasted script. SQL has no TableGroups, so every imported Table is Ungrouped until the user adds `TableGroup`s. A failed conversion shows a toast and leaves the Script unchanged.

## Deploy
Static hosting only.

## Phase 2 (ordered)
1. Table/column search, minimap
2. Group collapse/expand
3. Autocomplete, notes/comments display
4. Other SQL dialects, SQL DDL import
5. Sketch style, schema diff, accounts + server save, realtime collaboration
