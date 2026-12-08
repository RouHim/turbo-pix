/**
 * Album-list sorting. Pure module: no Svelte, api, i18n, or storage imports, so
 * `node --test` can load it directly (see `tests/album-sort.test.js`); the
 * locale is passed in by the callers. The persisted preference lives in
 * `albumSortPreference.js`.
 */
export const DEFAULT_ALBUM_SORT = 'created_desc';

export const ALBUM_SORT_OPTIONS = ['created_desc', 'created_asc', 'name_asc', 'name_desc'];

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
