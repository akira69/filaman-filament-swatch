<script setup lang="ts">
withDefaults(defineProps<{ size?: number }>(), { size: 18 });
</script>

<template>
  <svg class="color-library-icon shrink-0" :width="size" :height="size" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 4.5A1.5 1.5 0 0 1 4.5 3h4A1.5 1.5 0 0 1 10 4.5V17a3.5 3.5 0 0 1-7 0Z" />
    <path d="M10 8.2l2.9-2.9a1.5 1.5 0 0 1 2.1 0l2.8 2.8a1.5 1.5 0 0 1 0 2.1L8.9 19.1" />
    <path d="M15.2 14H19.5A1.5 1.5 0 0 1 21 15.5v4a1.5 1.5 0 0 1-1.5 1.5H6.5" />
    <circle cx="6.5" cy="17" r="1" />
    <path d="M3 8h7M3 12h7" />
  </svg>
</template>
