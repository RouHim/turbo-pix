# Easy multi-select for consecutive photos

Branch: `add-easy-multiselect-consecutive-photos`

## Goal

Add a mouse/pen drag-paint range selection to the card surfaces and let Shift+Click
start a selection without pressing the header's "Select" button first. Touch
long-press + drag stays exactly as it is.

## Settled decisions

- **Drag-paint trigger.** Hold the primary mouse button and drag across cards;
  pen behaves like the mouse. The range begins after a movement threshold; below
  the threshold the gesture stays an ordinary click (the viewer opens). Starting
  a drag in normal mode activates selection mode itself. Touch keeps long-press +
  drag.
- **Shift+Click outside selection mode.** The first Shift+Click activates
  selection mode and selects that card as the anchor; the next Shift+Click
  extends the range from it. A plain click outside selection mode still opens
  the viewer.
- **Surfaces.** Photo grid, collages, housekeeping and people cards. The albums
  list is excluded: album rows are not photo cards and have no long-press range
  wiring.
- **Range shape.** Linear in display order across row wraps, like the existing
  mobile gesture and Shift+Click. Moving back shrinks the range. The nearest
  scroll container auto-scrolls at its 48 px edges.
- **Union.** An existing selection survives a drag: the drag adds
  `range(anchor..pointer)` on top of a snapshot taken at drag start. Moving back
  removes only the keys this drag added.
- **A drag starting on an already-selected card also adds.** Deselecting stays a
  click; drags never toggle off.
- **Shift+Click with an active selection extends from `anchorKey`** (existing
  behaviour).

## Rejected alternatives

- Replace-on-drag: would destroy a selection the user just built; mobile only
  gets away with replace because its long-press starts only when inactive.
- Row-only ranges: broken by responsive column counts and inconsistent with
  Shift+Click.
- Hover checkboxes and rubber-band rectangles: collide with the calm contact
  sheet and are imprecise over a tile grid.
- Remembering the last viewer photo as an implicit Shift+Click anchor: invisible
  state.

## Defaults (no open questions)

- No drag starts on card action controls (`.card-action-btn`, `.person-action`),
  links, or form fields.
- Native image drag and text selection are suppressed for the gesture.
- The click following a paint drag is swallowed so the viewer cannot open; only
  that one click — the next deliberate click passes (one-shot guard).
- Pointer capture is taken only once a paint actually starts, so ordinary clicks
  keep their original target on cards whose click handler is an inner element.
- A viewer or dialog over the grid blocks the gesture naturally (cards are not
  hit-testable).

## Implementation seams

- `frontend/src/lib/longpress.js` — the shared Svelte action learns pointer
  paint for `mouse`/`pen` and forwards the source (`touch` | `mouse` | `pen`).
- `frontend/src/lib/selectionRangeController.js` —
  `begin(key, source)` selects replace semantics for touch and merge semantics
  for mouse/pen; `move` recomputes the merged selection from the base snapshot.
- `frontend/src/lib/selectionRange.js` — pure `mergeRange(orderedKeys, base,
  anchorKey, targetKey)` used by the controller; unit seam in
  `tests/selection-range.test.js`.
- Views (`PhotoGrid`, `CollagesView`, `HousekeepingView`, `PeopleView`) forward
  the gesture source and reject Shift+Click only when no anchor exists.
- E2E seam: `tests/e2e/specs/batch-select.e2e.spec.js`.

## Acceptance

- From normal mode, dragging across N consecutive cards selects exactly those N,
  shows the selection bar, and does not open the viewer.
- Shift+Click in normal mode selects the first card; a second Shift+Click selects
  the range.
- With an existing selection, a drag adds its range; dragging back shrinks the
  range while keeping the pre-drag selection.
- Mobile long-press range behaviour is unchanged.
- Photo grid, collages, housekeeping and people all get the desktop gesture.
