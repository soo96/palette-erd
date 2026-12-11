# palette-erd

Free, browser-only ERD tool: write a schema in DBML, get an auto-arranged diagram where **TableGroups are first-class and color-coded**.

- DBML subset: `Table`, `Ref`, `TableGroup` (`TableGroup name [color: #4E79A7] { ... }`)
- Auto Layout (ELK): groups are laid out as units, related tables sit next to each other, nothing overlaps
- Each group gets its own color automatically; change it in the script or with the swatch next to the group name
- Click a group (or pick it in the Group List) to zoom to it; `Esc` returns
- Drag tables, pan/zoom, click a table to highlight its relationships
- Export PNG / SVG / `.dbml` / PostgreSQL DDL; share by URL; saved in localStorage
- Import SQL: a PostgreSQL DDL file (`.sql`) becomes a DBML script; it has no TableGroups, so every table starts in Ungrouped (add `TableGroup`s to the script)

The script is the single source of truth (see `docs/adr/0001-script-is-source-of-truth.md`). Terms: `GLOSSARY.md`. Spec: `docs/mvp-spec.md`.

## Develop

```
npm install
npm run dev      # http://localhost:5173
npm test
npm run build    # -> dist/
```

## Deploy (Cloudflare Pages)

Connect this repo in the Cloudflare dashboard (Workers & Pages → Create → Pages → Connect to Git):

- Build command: `npm run build`
- Build output directory: `dist`
- Environment variable: `NODE_VERSION` = `22`

Every push to `main` deploys production; every PR gets a preview URL. The app is a static SPA (state lives in the URL hash), so no redirect rules are needed.

## License

MIT, see `LICENSE`. Third-party notices: `NOTICE.md`.
