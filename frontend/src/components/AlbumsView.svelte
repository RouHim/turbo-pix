<script>
  import { onMount, untrack } from 'svelte';
  import { get } from 'svelte/store';
  import { getLocale, locale, t, translateError } from '../lib/i18n.js';
  import { formatDate } from '../lib/datetime.js';
  import { api } from '../lib/api.js';
  import { sortAlbums } from '../lib/albumSort.js';
  import {
    addToast,
    albums,
    appState,
    loadAlbums,
    selectionState,
    toggleSelected,
    selectRange,
    pruneSelection,
  } from '../lib/state.svelte.js';
  import { route, pushState } from '../lib/router.svelte.js';
  import { askConfirm } from '../lib/confirmDialog.svelte.js';
  import { getThumbnailUrl } from '../lib/utils.js';
  import Icon from './Icon.svelte';
  import AlbumDialog from './AlbumDialog.svelte';

  let albumDialogOpen = $state(false);
  let editingAlbum = $state(null);
  // Album id -> first member's hash, shown as the row cover. Covers resolve
  // lazily after the list so one slow album never blocks the overview.
  let covers = $state({});
  // Displayed order; the store stays in server order (covers and picker).
  // `$locale` makes a locale switch re-sort without a remount.
  const sortedAlbums = $derived(sortAlbums(albums, appState.albumSort, $locale || 'en'));

  async function loadCovers(ids) {
    const entries = await Promise.all(
      ids.map(async (id) => {
        try {
          const data = await api.getAlbumPhotos(id, { page: 1, limit: 1 });
          return [id, data?.photos?.[0]?.hash_sha256 ?? null];
        } catch {
          return [id, null];
        }
      })
    );
    const next = { ...covers };
    for (const [id, hash] of entries) {
      if (hash) next[id] = hash;
    }
    covers = next;
  }
  // Keep covers in sync with the albums store: drop entries for deleted
  // ids and fetch covers for ids missing from the map (new albums, or
  // albums whose first members arrived after the last fetch). Covers are
  // read inside untrack so cover writes never re-trigger this effect —
  // only albums-store changes do.
  function syncCovers(ids) {
    const live = new Set(ids.map(String));
    let dropped = false;
    const next = {};
    for (const [id, hash] of Object.entries(covers)) {
      if (live.has(id)) next[id] = hash;
      else dropped = true;
    }
    if (dropped) covers = next;
    const missing = ids.filter((id) => !(id in next));
    if (missing.length) loadCovers(missing);
  }
  $effect(() => {
    const ids = albums.map((a) => a.id);
    untrack(() => syncCovers(ids));
  });
  // Member adds via the picker don't touch the albums store, so they
  // can't trip the effect above — refresh a missing cover on demand.
  // Removals dispatch the same event with removed:true: a removal can change
  // the cover even when one is cached, and an emptied album must fall back
  // to the placeholder — so invalidate the cached cover and refetch.
  function onMembersChanged(e) {
    const id = e.detail?.albumId;
    if (id == null) return;
    if (e.detail?.removed) {
      const next = { ...covers };
      delete next[id];
      covers = next;
      loadCovers([id]);
    } else if (!(id in covers)) {
      loadCovers([id]);
    }
  }
  onMount(() => {
    loadAlbums();
    window.addEventListener('openCreateAlbum', openCreateAlbum);
    window.addEventListener('albumMembersChanged', onMembersChanged);
    return () => {
      window.removeEventListener('openCreateAlbum', openCreateAlbum);
      window.removeEventListener('albumMembersChanged', onMembersChanged);
    };
  });

  function openCreateAlbum() {
    editingAlbum = null;
    albumDialogOpen = true;
  }

  function openEditAlbum(item) {
    editingAlbum = item;
    albumDialogOpen = true;
  }

  function openAlbum(item) {
    appState.mobileSearchOpen = false;
    if (route.album === item.id) return;
    pushState({
      album: item.id,
      view: 'all',
      query: null,
      year: null,
      month: null,
      to_year: null,
      to_month: null,
    });
  }

  function handleRowClick(e, item) {
    if (selectionState.active) {
      const key = String(item.id);
      if (e.shiftKey && selectionState.anchorKey != null) {
        selectRange(
          selectionState.anchorKey,
          key,
          sortedAlbums.map((a) => String(a.id))
        );
      } else {
        toggleSelected(key);
      }
      return;
    }
    openAlbum(item);
  }

  // Surface keys in display order for select-all-visible and range
  // selection (album ids as strings, mirroring the collages surface);
  // prune keys of albums deleted elsewhere.
  $effect(() => {
    const ids = sortedAlbums.map((a) => String(a.id));
    selectionState.orderedKeys = ids;
    untrack(() => pruneSelection(ids));
  });

  async function deleteAlbum(item) {
    const msg = get(t)('albums.deleteConfirm', {
      default: 'Permanently delete album "{name}"? Photos are kept.',
      values: { name: item.name },
    });
    const confirmed = await askConfirm(msg, {
      slide: {
        onConfirm: async () => {
          try {
            await api.deleteAlbum(item.id);
          } catch (error) {
            const raw = error instanceof Error ? error.message : '';
            const match = raw.match(/HTTP \d+: (.+)/);
            // The open dialog owns the failure feedback; a toast would be
            // painted behind the modal's top layer.
            throw new Error(
              translateError(match?.[1] || raw) ||
                get(t)('ui.action_failed', { default: 'Action failed' }),
              { cause: error }
            );
          }
        },
      },
    });
    if (!confirmed) return;
    const idx = albums.findIndex((a) => a.id === item.id);
    if (idx !== -1) albums.splice(idx, 1);
    // Refetch so a loadAlbums that started before this delete committed
    // cannot resurrect the deleted row with its stale snapshot.
    loadAlbums();
    addToast(get(t)('albums.deleted', { default: 'Album deleted' }), item.name, 'success', 3000);
    if (route.album === item.id) {
      pushState({ album: null, view: 'albums' });
    }
  }

  function formatUpdated(value) {
    return formatDate(value, getLocale());
  }
</script>

<div class="albums-view">
  {#if albums.length === 0}
    <div class="albums-empty">
      <span class="albums-empty-tile"><Icon name="image" width={28} height={28} /></span>
      <p>{$t('albums.emptyList', { default: 'No albums yet' })}</p>
      <button type="button" class="btn-primary albums-empty-btn" onclick={openCreateAlbum}>
        <Icon name="plus" width={16} height={16} />
        <span>{$t('albums.newAlbum', { default: 'New album' })}</span>
      </button>
    </div>
  {:else}
    <div class="album-list">
      {#each sortedAlbums as item, index (item.id)}
        {@const selected = !!selectionState.selected[String(item.id)]}
        <div class="album-row" style="--index: {index}" data-testid="album-row" class:selected>
          {#if selectionState.active}
            <span
              class="album-select-badge"
              aria-hidden="true"
              onclick={(e) => handleRowClick(e, item)}
            >
              <Icon name={selected ? 'check-square' : 'square'} width={18} height={18} />
            </span>
          {/if}
          <button
            type="button"
            class="album-open"
            title={item.name}
            onclick={(e) => handleRowClick(e, item)}
            aria-pressed={selectionState.active ? selected : undefined}
            data-testid="album-open"
          >
            <span class="album-tile">
              {#if covers[item.id]}
                <img
                  class="album-cover"
                  src={getThumbnailUrl({ hash_sha256: covers[item.id] }, 'small')}
                  alt=""
                  loading="lazy"
                />
              {:else}
                <Icon name="image" width={18} height={18} />
              {/if}
            </span>
            <span class="album-text">
              <span class="album-name" data-testid="album-name">{item.name}</span>
              {#if formatUpdated(item.updated_at)}
                <span class="album-meta">{formatUpdated(item.updated_at)}</span>
              {/if}
            </span>
          </button>
          {#if !selectionState.active}
            <button
              type="button"
              class="album-action"
              title={$t('albums.rename', { default: 'Rename' })}
              aria-label={$t('albums.rename', { default: 'Rename' })}
              onclick={() => openEditAlbum(item)}
              data-testid="album-rename"><Icon name="edit-2" width={14} height={14} /></button
            >
            <button
              type="button"
              class="album-action album-delete"
              title={$t('albums.delete', { default: 'Delete' })}
              aria-label={$t('albums.delete', { default: 'Delete' })}
              onclick={() => deleteAlbum(item)}
              data-testid="album-delete"><Icon name="trash-2" width={14} height={14} /></button
            >
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</div>

<AlbumDialog bind:open={albumDialogOpen} album={editingAlbum} />

<style>
  .albums-view {
    max-width: 720px;
    margin: 0 auto;
    padding: 0 var(--space-4) var(--space-8);
  }

  .albums-empty-btn {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    white-space: nowrap;
  }

  .album-cover {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .albums-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-16) var(--space-4);
    text-align: center;
  }

  .albums-empty-tile {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 72px;
    height: 72px;
    border-radius: var(--radius-lg);
    background: var(--background-secondary);
    color: var(--text-muted);
  }

  .albums-empty p {
    margin: 0;
    color: var(--text-secondary);
  }

  .album-list {
    display: flex;
    flex-direction: column;
  }

  .album-row.selected {
    background: color-mix(in oklch, var(--primary-color) 14%, transparent);
  }
  .album-row {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-1) var(--space-2);
    border-bottom: 1px solid var(--divider-color);
    animation: album-enter var(--transition-medium) backwards;
    animation-delay: calc(min(var(--index, 0), 10) * 40ms);
  }

  .album-row:first-child {
    border-top: 1px solid var(--divider-color);
  }

  .album-select-badge {
    display: flex;
    align-items: center;
    flex: none;
    color: var(--primary-color);
    cursor: pointer;
  }

  @keyframes album-enter {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  .album-open {
    flex: 1;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
    padding: var(--space-2);
    border: none;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--text-primary);
    cursor: pointer;
    text-align: left;
    transition: background var(--transition-fast);
  }

  .album-open:hover {
    background: var(--background-secondary);
  }

  .album-open:active {
    transform: scale(0.99);
  }

  .album-tile {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    overflow: hidden;
    border-radius: var(--radius-md);
    background: var(--background-secondary);
    color: var(--primary-color);
  }

  .album-text {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .album-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: var(--font-medium);
  }

  .album-meta {
    font-size: var(--font-xs);
    color: var(--text-muted);
  }

  .album-action {
    flex: none;
    display: flex;
    padding: var(--space-2);
    border: none;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
    transition:
      color var(--transition-fast),
      background var(--transition-fast);
  }

  .album-action:hover {
    color: var(--text-primary);
    background: var(--background-secondary);
  }

  .album-delete:hover {
    color: var(--color-danger);
  }

  @media (prefers-reduced-motion: reduce) {
    .album-row {
      animation: none;
    }
  }
</style>
