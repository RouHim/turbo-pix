import { enterSelectionMode, selectionState, toggleSelected } from './state.svelte.js';
import { mergeRange, withRange } from './selectionRange.js';

/**
 * Shared state machine for the card range gestures on card surfaces.
 * Each surface owns one instance; the keys come from `selectionState.orderedKeys`,
 * which every card view already publishes for shift-click and select-all.
 *
 * Touch long-press and Shift+Click replace the range (the gesture only starts
 * when selection is inactive or from an explicit click). A mouse/pen paint
 * merges: it keeps the selection captured when the drag began and recomputes
 * the range on top of it, so dragging back only shrinks the painted range.
 */
export function createCardRangeSelection() {
  let anchor = null;
  let base = null;
  let merge = false;

  return {
    begin(key, source = 'touch') {
      const wantsMerge = source !== 'touch';
      if (selectionState.active && !wantsMerge) return false;

      base = wantsMerge ? { ...selectionState.selected } : null;
      merge = wantsMerge;
      anchor = key;
      if (!selectionState.active) enterSelectionMode();

      if (merge) {
        selectionState.selected = { ...base, [key]: true };
        selectionState.anchorKey = key;
      } else {
        toggleSelected(key);
      }
      return true;
    },

    move(key) {
      if (!anchor) return;
      const ordered = selectionState.orderedKeys;
      if (!ordered.includes(key)) return;

      const next = merge ? mergeRange(ordered, base, anchor, key) : withRange(ordered, anchor, key);
      if (!next) return;
      selectionState.selected = next;
      selectionState.anchorKey = key;
    },

    end() {
      anchor = null;
      base = null;
      merge = false;
    },
  };
}
