# Glossary

**Script**
The declarative text that fully describes an ERD. The single source of truth: the canvas is a rendering of it, and canvas edits that matter (e.g. group color) are written back into it.

**Table**
A named entity with columns, declared in the Script.

**Relationship**
A declared link between columns of two Tables (a foreign-key style reference). Relationships drive how close Tables are placed.

**TableGroup**
A named set of Tables, drawn as a colored region on the canvas. A Table belongs to at most one TableGroup; declaring it in two is an error.

**Ungrouped**
The implicit TableGroup holding every Table not declared in any TableGroup.

**Group Color**
The color of a TableGroup. Set in the Script or via the canvas color picker (which rewrites the Script). Groups without one get a color automatically from the palette.

**Auto Layout**
Computing positions for Tables and TableGroups so related Tables sit adjacent and nothing overlaps. Runs on first load and on explicit request, not on every Script change.

**Pinned Position**
A position the user set by dragging a Table. Preserved across Script edits and page reloads; Auto Layout on request recomputes everything.

**Group Focus**
Zooming the view to frame one TableGroup, triggered by clicking the group or its entry in the Group List. Dismissed by Esc or clicking empty canvas, which restores the previous view.

**Group List**
A collapsible floating panel listing every TableGroup with its color, name, and Table count. Selecting an entry triggers Group Focus.
