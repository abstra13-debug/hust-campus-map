<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import AppIcon from './AppIcon.vue'

const props = withDefaults(defineProps<{ title?: string; subtitle?: string }>(), {
  title: '附近',
  subtitle: '',
})
const emit = defineEmits<{
  height: [px: number]
  snap: [name: 'mini' | 'half' | 'full']
}>()

const rootEl = ref<HTMLElement | null>(null)
const panelH = ref(420)
const dragging = ref(false)
const mini = computed(() => panelH.value < 130)
const rootStyle = computed(() => ({ '--ph': `${panelH.value}px` }) as Record<string, string>)
let vh = 1080
let levels = { mini: 76, half: 420, full: 1080 }
/** 是否处于全屏档：全屏时顶部栏淡出，保证把手永远可拖 */
const atFull = computed(() => panelH.value >= levels.full - 2)
let currentSnap: 'mini' | 'half' | 'full' = 'half'

function measure() {
  const nextVh = window.innerHeight || 1080
  const ratio = levels.full ? panelH.value / levels.full : 0.45
  vh = nextVh
  levels = { mini: 76, half: Math.round(vh * 0.45), full: vh }
  panelH.value = Math.round(Math.max(levels.mini, Math.min(levels.full, ratio * vh)))
  emit('height', panelH.value)
}

function snapTo(name: 'mini' | 'half' | 'full') {
  currentSnap = name
  panelH.value = levels[name]
  emit('height', panelH.value)
  emit('snap', name)
}
defineExpose({ snapTo })

function toggle() {
  snapTo(panelH.value < 130 ? 'half' : 'mini')
}

let press = false
let startY = 0
let startH = 0
let pressT = 0
let movedFar = false
let samples: Array<{ y: number; t: number }> = []

function onDown(event: PointerEvent) {
  if (window.matchMedia('(min-width: 960px)').matches) return
  if ((event.target as HTMLElement).closest('button')) return
  press = true
  movedFar = false
  startY = event.clientY
  startH = panelH.value
  pressT = Date.now()
  samples = [{ y: event.clientY, t: pressT }]
  dragging.value = true
  rootEl.value?.setPointerCapture(event.pointerId)
}

function onMove(event: PointerEvent) {
  if (!press) return
  if (Math.abs(event.clientY - startY) > 6) movedFar = true
  let target = startH - (event.clientY - startY)
  if (target > levels.full) target = levels.full + (target - levels.full) * 0.35
  if (target < levels.mini) target = levels.mini - (levels.mini - target) * 0.35
  panelH.value = Math.max(20, Math.min(levels.full + 60, target))
  samples.push({ y: event.clientY, t: Date.now() })
  if (samples.length > 10) samples.shift()
  emit('height', panelH.value)
}

function onUp() {
  if (!press) return
  press = false
  dragging.value = false
  const duration = Date.now() - pressT
  if (!movedFar && duration < 320) {
    toggle()
    return
  }

  let velocity = 0
  const recent = samples.filter((sample) => Date.now() - sample.t < 130)
  if (recent.length > 1) {
    const first = recent[0]!
    const last = recent[recent.length - 1]!
    velocity = (last.y - first.y) / Math.max(1, last.t - first.t)
  }

  const order = ['mini', 'half', 'full'] as const
  let best = currentSnap
  let bestDistance = Infinity
  for (const name of order) {
    const distance = Math.abs(levels[name] - panelH.value)
    if (distance < bestDistance) {
      bestDistance = distance
      best = name
    }
  }
  let index = order.indexOf(best)
  if (Math.abs(velocity) > 0.55 && movedFar) {
    index = Math.max(0, Math.min(2, index + (velocity > 0 ? -1 : 1)))
  }
  snapTo(order[index])
}

onMounted(() => {
  measure()
  window.addEventListener('resize', measure)
})
onBeforeUnmount(() => window.removeEventListener('resize', measure))
</script>

<template>
  <section
    ref="rootEl"
    class="sheet"
    :class="{ 'sheet--dragging': dragging, 'sheet--mini': mini, 'sheet--full': atFull }"
    :style="rootStyle"
    aria-label="地点列表"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
  >
    <div class="sheet-drag" @pointerdown="onDown">
      <div class="sheet-grab"><span></span></div>
      <div class="sheet-head">
        <div class="sheet-heading">
          <h2 class="title-serif">{{ props.title }}</h2>
          <span class="sheet-count">{{ props.subtitle }}</span>
        </div>
        <span class="sheet-hint">{{ mini ? '上滑探索' : '拖动调整视野' }}</span>
        <button class="sheet-chev" type="button" aria-label="展开或收起地点列表" @click.stop="toggle">
          <AppIcon name="chevronUp" :size="17" />
        </button>
      </div>
    </div>
    <div class="sheet-list"><slot /></div>
  </section>
</template>

<style scoped>
.sheet {
  position: absolute;
  inset: 0 0 0;
  /* 必须高于 .home-top(40)：全屏档时把手不能被顶部搜索栏盖住，否则抽屉卡死无法拉回 */
  z-index: 46;
  height: 100%;
  background: var(--color-surface);
  border: 1px solid rgba(101, 78, 51, 0.08);
  border-bottom: 0;
  border-radius: 24px 24px 0 0;
  box-shadow: var(--shadow-sheet);
  display: flex;
  flex-direction: column;
  transform: translateY(calc(100% - var(--ph, 420px)));
  transition: transform var(--dur-sheet) var(--ease-out);
  will-change: transform;
}
.sheet::before {
  content: '';
  position: absolute;
  inset: -12px 0 auto;
  height: 16px;
}
.sheet--dragging { transition: none; }
.sheet-drag { flex: none; touch-action: none; user-select: none; cursor: grab; }
/* 全屏档：避开刘海/状态栏，把手仍然露在最上面 */
.sheet--full .sheet-drag { padding-top: max(4px, env(safe-area-inset-top)); }
.sheet-drag:active { cursor: grabbing; }
.sheet-grab { padding: 9px 0 3px; display: flex; justify-content: center; }
.sheet-grab span { width: 38px; height: 4px; border-radius: 4px; background: #d9d3c9; }
.sheet-head { min-height: 48px; display: flex; align-items: center; gap: 10px; padding: 2px 18px 11px; }
.sheet-heading { display: flex; align-items: baseline; gap: 9px; min-width: 0; }
.sheet-head h2 { margin: 0; font-size: 18px; white-space: nowrap; }
.sheet-count { color: var(--color-primary); font-size: 11px; font-weight: 650; white-space: nowrap; }
.sheet-hint { flex: 1; text-align: right; color: var(--color-ink-3); font-size: 10px; white-space: nowrap; }
.sheet-chev {
  flex: none;
  width: 32px;
  height: 32px;
  margin: -4px -5px -4px 0;
  border-radius: 50%;
  background: var(--color-paper);
  color: var(--color-ink-2);
  display: grid;
  place-items: center;
}
.sheet-chev .app-icon { transition: transform var(--dur-base) var(--ease-out); }
.sheet--mini .sheet-chev .app-icon { transform: rotate(180deg); }
.sheet-list {
  overflow-y: auto;
  padding: 2px 14px calc(28px + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: 1;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--color-line) transparent;
}
.sheet--mini .sheet-hint { font-size: 0; }
.sheet--mini .sheet-hint::after { content: '上滑探索'; font-size: 10px; }

@media (min-width: 960px) {
  .sheet {
    inset: 166px auto 24px 28px;
    width: 396px;
    height: auto;
    border: 1px solid rgba(101, 78, 51, 0.12);
    border-bottom: 1px solid rgba(101, 78, 51, 0.12);
    border-radius: 24px;
    transform: none !important;
    box-shadow: 0 18px 55px rgba(60, 48, 33, 0.15);
  }
  .sheet::before, .sheet-grab, .sheet-chev, .sheet-hint { display: none; }
  .sheet-drag { touch-action: auto; cursor: default; }
  .sheet-head { min-height: 62px; padding: 17px 20px 10px; }
  .sheet-head h2 { font-size: 20px; }
  .sheet-count { font-size: 12px; }
  .sheet-list { padding: 4px 14px 18px; }
}
</style>
