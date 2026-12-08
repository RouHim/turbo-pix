<script>
  import { t } from '../lib/i18n.js';
  import { ALBUM_SORT_OPTIONS } from '../lib/albumSort.js';
  import { appState, setAlbumSort } from '../lib/state.svelte.js';

  const labels = {
    created_desc: { key: 'ui.newest_first', fallback: 'Newest First' },
    created_asc: { key: 'ui.oldest_first', fallback: 'Oldest First' },
    name_asc: { key: 'ui.name_a_z', fallback: 'Name A-Z' },
    name_desc: { key: 'ui.name_z_a', fallback: 'Name Z-A' },
  };
  const options = ALBUM_SORT_OPTIONS.map((value) => ({ value, ...labels[value] }));
</script>

<select
  class="sort-select"
  value={appState.albumSort}
  onchange={(e) => setAlbumSort(e.target.value)}
  aria-label={$t('ui.sort_by', { default: 'Sort by' })}
  data-testid="album-sort-select"
>
  {#each options as opt (opt.value)}
    <option value={opt.value}>{$t(opt.key, { default: opt.fallback })}</option>
  {/each}
</select>

<style>
  /* Base look comes from `.content-actions .sort-select` in app.css; the
     album select only mirrors SortControls' responsive behavior. */
  @media (width <= 768px) {
    .sort-select {
      min-height: var(--button-size);
    }
  }

  @media (width <= 480px) {
    .sort-select {
      width: 100%;
    }
  }
</style>
