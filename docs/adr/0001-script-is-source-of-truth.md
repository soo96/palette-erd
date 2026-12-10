# Script is the source of truth; no GUI structure editing

The Script fully describes the ERD. The canvas only renders it and never adds, removes, or renames Tables or columns. The only canvas edits that write back are Group Color (rewrites the `color` attribute) and Pinned Positions (stored separately from the Script).

## Why
Two-way sync between a text model and a free-form canvas is the hardest part of diagram tools and the usual source of drift and lost edits. Keeping one direction makes the Script diffable, shareable by URL, and exportable without a conversion step.

## Considered
- GUI editing with the Script generated from the canvas model: friendlier for beginners, but needs bidirectional sync and conflicts with Auto Layout and TableGroup ownership.

## Consequences
Structure changes are text-only. Revisit only if user demand for GUI editing outweighs the sync cost.
