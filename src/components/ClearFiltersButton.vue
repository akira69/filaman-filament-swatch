<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import ClearFilterIcon from './ClearFilterIcon.vue';

const { t } = useI18n();
</script>

<template>
  <button type="button" class="clear-filters-button" :aria-label="t('actions.clearFilters')" :title="t('actions.clearFilters')">
    <ClearFilterIcon />
  </button>
</template>

<style scoped>
.clear-filters-button {
  display: inline-flex;
  align-items: center;
  flex: none;
  padding: 7px 9px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: transparent;
  color: var(--accent);
  cursor: pointer;
}
.clear-filters-button:hover { background: var(--muted); }
.clear-filters-button:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
</style>
