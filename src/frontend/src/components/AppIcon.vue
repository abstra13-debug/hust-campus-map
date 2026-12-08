<script setup lang="ts">
const props = withDefaults(defineProps<{ name: string; size?: number; strokeWidth?: number }>(), {
  size: 20,
  strokeWidth: 1.8,
})

const paths: Record<string, string[]> = {
  search: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z', 'm16 16 4 4'],
  filter: ['M4 6h16', 'M7 12h10', 'M10 18h4'],
  chevronRight: ['m9 5 7 7-7 7'],
  chevronLeft: ['m15 5-7 7 7 7'],
  chevronDown: ['m5 9 7 7 7-7'],
  chevronUp: ['m5 15 7-7 7 7'],
  close: ['m6 6 12 12', 'M18 6 6 18'],
  locate: ['M12 21s7-5.1 7-12A7 7 0 0 0 5 9c0 6.9 7 12 7 12Z', 'M12 6.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z'],
  crosshair: ['M12 2v3', 'M12 19v3', 'M2 12h3', 'M19 12h3', 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z', 'M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z'],
  sparkles: ['m12 3 1.4 4.1L17.5 8.5l-4.1 1.4L12 14l-1.4-4.1-4.1-1.4 4.1-1.4L12 3Z', 'm18.5 14 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z', 'm5 14 .7 1.8 1.8.7-1.8.7L5 19l-.7-1.8-1.8-.7 1.8-.7L5 14Z'],
  clock: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 7v5l3 2'],
  walk: ['M13 4a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z', 'm9 21 2-6-2-3 1-5 4 3 4 1', 'm11 15 4 2 1 4', 'm7 12-3 2'],
  utensils: ['M7 3v7', 'M4 3v4a3 3 0 0 0 6 0V3', 'M7 10v11', 'M16 3c-2 3-2 7 0 9v9', 'M16 3c3 2 4 6 0 9'],
  coffee: ['M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Z', 'M16 10h1a3 3 0 0 1 0 6h-2', 'M7 3v2', 'M11 3v2', 'M5 22h12'],
  landmark: ['m3 9 9-6 9 6', 'M5 10v8', 'M9 10v8', 'M15 10v8', 'M19 10v8', 'M3 21h18', 'M2 9h20'],
  refresh: ['M20 7v5h-5', 'M4 17v-5h5', 'M6.1 8a7 7 0 0 1 11.8-1L20 12', 'm4 12 2.1 5a7 7 0 0 0 11.8-1'],
  navigation: ['m21 3-8 18-2.5-7.5L3 11 21 3Z'],
  arrowRight: ['M4 12h16', 'm14 6 6 6-6 6'],
  wallet: ['M3 6a3 3 0 0 1 3-3h12v4H6a3 3 0 0 1 0-6', 'M3 6v12a3 3 0 0 0 3 3h15V7H6', 'M16 13h5v4h-5a2 2 0 0 1 0-4Z'],
  check: ['m5 12 4 4L19 6'],
  plus: ['M12 5v14', 'M5 12h14'],
  minus: ['M5 12h14'],
  info: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 11v6', 'M12 7h.01'],
  compass: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'm15.5 8.5-2 5-5 2 2-5 5-2Z'],
  list: ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4 6h.01', 'M4 12h.01', 'M4 18h.01'],
}
</script>

<template>
  <svg
    class="app-icon"
    :width="props.size"
    :height="props.size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="props.strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path v-for="path in paths[props.name] ?? paths.info" :key="path" :d="path" />
  </svg>
</template>
