/**
 * The album-list sort preference. Storage is injected so the module stays
 * node-testable, mirroring `sidebarPreference.js`; the ordering itself lives in
 * `albumSort.js`.
 */
import { ALBUM_SORT_OPTIONS, DEFAULT_ALBUM_SORT } from './albumSort.js';

export const ALBUM_SORT_STORAGE_KEY = 'turbopix_album_sort';

const isAlbumSort = (value) => ALBUM_SORT_OPTIONS.includes(value);

/** An unknown or unavailable preference reads as the server's default order. */
export const readAlbumSort = (storage) => {
  try {
    const value = storage?.getItem(ALBUM_SORT_STORAGE_KEY);
    return isAlbumSort(value) ? value : DEFAULT_ALBUM_SORT;
  } catch {
    return DEFAULT_ALBUM_SORT;
  }
};

/** A denied write keeps the in-memory choice; it must never throw. */
export const writeAlbumSort = (storage, value) => {
  try {
    storage?.setItem(ALBUM_SORT_STORAGE_KEY, isAlbumSort(value) ? value : DEFAULT_ALBUM_SORT);
  } catch {
    // Storage unavailable or full: nothing to remember.
  }
};
