import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sortAlbums } from '../frontend/src/lib/albumSort.js';
import {
  ALBUM_SORT_STORAGE_KEY,
  readAlbumSort,
  writeAlbumSort,
} from '../frontend/src/lib/albumSortPreference.js';

const ids = (albums) => albums.map((album) => album.id);

const albums = [
  { id: 3, name: 'Zebra', created_at: '2026-01-02 00:00:00' },
  { id: 1, name: 'Äpfel', created_at: '2026-01-01 00:00:00' },
  { id: 2, name: 'Mango', created_at: '2026-01-02 00:00:00' },
];

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, value),
  };
}

test('an absent album sort preference reads as newest-created first', () => {
  assert.equal(readAlbumSort(fakeStorage()), 'created_desc');
});

test('only known sort tokens count; everything else reads as newest-created first', () => {
  for (const value of ['', 'date_desc', 'NAME_ASC', '{"sort":"name_asc"}', 'created_desc ']) {
    assert.equal(
      readAlbumSort(fakeStorage({ [ALBUM_SORT_STORAGE_KEY]: value })),
      'created_desc',
      `value ${JSON.stringify(value)} must fall back to the default`
    );
  }
  assert.equal(readAlbumSort(fakeStorage({ [ALBUM_SORT_STORAGE_KEY]: 'name_desc' })), 'name_desc');
});

test('writing a token round-trips through the reader', () => {
  const storage = fakeStorage();
  writeAlbumSort(storage, 'name_asc');
  assert.equal(storage.getItem(ALBUM_SORT_STORAGE_KEY), 'name_asc');
  assert.equal(readAlbumSort(storage), 'name_asc');

  writeAlbumSort(storage, 'created_asc');
  assert.equal(readAlbumSort(storage), 'created_asc');
});

test('a denied or missing storage never throws', () => {
  const denied = {
    getItem() {
      throw new Error('denied');
    },
    setItem() {
      throw new Error('denied');
    },
  };
  assert.equal(readAlbumSort(denied), 'created_desc');
  assert.doesNotThrow(() => writeAlbumSort(denied, 'name_asc'));
  assert.equal(readAlbumSort(null), 'created_desc');
  assert.doesNotThrow(() => writeAlbumSort(null, 'name_asc'));
});

test('created_desc matches the server order: newest first, id desc within a timestamp', () => {
  assert.deepEqual(ids(sortAlbums(albums, 'created_desc', 'de')), [3, 2, 1]);
});

test('created_asc is the mirror order: oldest first, id asc within a timestamp', () => {
  assert.deepEqual(ids(sortAlbums(albums, 'created_asc', 'de')), [1, 2, 3]);
});

test('name sorting is locale-aware, so umlauts sort near their base letter', () => {
  // Byte order would place "Äpfel" after "Zebra"; the collator must not.
  for (const locale of ['de', 'en']) {
    assert.deepEqual(ids(sortAlbums(albums, 'name_asc', locale)), [1, 2, 3], `locale ${locale}`);
    assert.deepEqual(ids(sortAlbums(albums, 'name_desc', locale)), [3, 2, 1], `locale ${locale}`);
  }
});

test('equal names keep a deterministic id-desc tie-break', () => {
  const sameName = [
    { id: 6, name: 'Trip', created_at: '2026-01-01 00:00:00' },
    { id: 7, name: 'Trip', created_at: '2026-01-01 00:00:00' },
  ];
  assert.deepEqual(ids(sortAlbums(sameName, 'name_asc', 'de')), [7, 6]);
  assert.deepEqual(ids(sortAlbums(sameName, 'name_desc', 'de')), [7, 6]);
});

test('an unknown sort token behaves like created_desc', () => {
  assert.deepEqual(ids(sortAlbums(albums, 'bogus', 'de')), [3, 2, 1]);
});

test('sorting never mutates or reorders the stored album list', () => {
  const input = [...albums];
  const sorted = sortAlbums(input, 'name_asc', 'de');
  assert.notEqual(sorted, input);
  assert.deepEqual(ids(input), [3, 1, 2]);
});
