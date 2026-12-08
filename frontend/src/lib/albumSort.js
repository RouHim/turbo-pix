/**
 * Album-list sorting and its persisted preference. Pure module: no Svelte,
 * api, or i18n imports, so `node --test` can load it directly (see
 * `tests/album-sort.test.js`); the locale is passed in by the callers.
 */
export const ALBUM_SORT_STORAGE_KEY = 'turbopix_album_sort';

export const DEFAULT_ALBUM_SORT = 'created_desc';

export const ALBUM_SORT_OPTIONS = ['created_desc', 'created_asc', 'name_asc', 'name_desc'];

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

// `created_at` is the fixed-width "YYYY-MM-DD HH:MM:SS" text SQLite writes, so
// a codepoint comparison is chronological. `localeCompare` would not be.
const compareCreated = (a, b) =>
  a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0;

/**
 * Sorts a copy of the album list. `created_desc` reproduces the server order
 * exactly (`created_at DESC, id DESC`), so it must stay the default.
 * @param {Array<{id: number, name: string, created_at: string}>} albums
 * @param {string} sort one of ALBUM_SORT_OPTIONS; unknown values use created_desc
 * @param {string} locale e.g. 'en' or 'de', for name collation
 */
export function sortAlbums(albums, sort, locale = 'en') {
  const list = [...albums];
  if (sort === 'created_asc') {
    return list.sort((a, b) => compareCreated(a, b) || a.id - b.id);
  }
  if (sort === 'name_asc' || sort === 'name_desc') {
    const collator = new Intl.Collator(locale);
    const direction = sort === 'name_asc' ? 1 : -1;
    return list.sort((a, b) => direction * collator.compare(a.name, b.name) || b.id - a.id);
  }
  return list.sort((a, b) => compareCreated(b, a) || b.id - a.id);
}
