<script setup lang="ts">
/**
 * 底部上滑下拉面板 —— 三档停靠：收起 72px / 半屏 45% / 全屏 100%。
 *
 * 手势规则照 prototype/interact-v3.html（《交互规格-地图点击》§4）：
 *   · 可拖区域 = 面板顶部约 64px（把手 + 标题行），列表区域留给滚动
 *   · 1:1 跟手；惯性阈值 0.55 px/ms 直接翻一档；橡皮筋阻尼 0.35
 *   · 轻点标题行（位移 < 6px 且 < 320ms）＝ 收起 ↔ 半屏
 *   · 停靠高度按窗口高度实时计算，不写死 932（§10.4）
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps<{
  title?: string
  subtitle?: string
}>()

const emit = defineEmits<{ height: [px: number] }>()

const rootEl = ref<HTMLElement | null>(null)
const panelH = ref(420)
const dragging = ref(false)

/** 收起态判定：一行标题 + 一点余量 */
const mini = computed(() => panelH.value < 130)

let vh = 1080
let levels = { mini: 72, half: 420, full: 1080 }

function measure() {
  const h = window.innerHeight || 1080
  // 窗口变化时按比例保持当前档位
  const ratio = levels.full ? panelH.value / levels.full : 0.45
  vh = h
  levels = { mini: 72, half: Math.round(h * 0.45), full: h }
  panelH.value = Math.round(Math.max(levels.mini, Math.min(levels.full, ratio * h)))
  emit('height', panelH.value)
}

const rootStyle = computed(
  () => ({ '--ph': `${panelH.value}px` }) as Record<string, string>,
)

/** 吸附到某一档（MapHome 在点标记时也会调它把面板升起来） */
function snapTo(name: 'mini' | 'half' | 'full') {
  panelH.value = levels[name]
  emit('height', panelH.value)
}
defineExpose({ snapTo })

/** 轻点标题行：收起 ↔ 半屏（不是半屏 ↔ 全屏，见阶段0清单待确认项 3 的默认口径） */
function toggle() {
  if (panelH.value < 130) snapTo('half')
  else snapTo('mini')
}

/* ---------- 拖动状态 ---------- */
let press = false
let startY = 0
let startH = 0
let pressT = 0
let movedFar = false
let samples: Array<{ y: number; t: number }> = []

function onDown(e: PointerEvent) {
  // 箭头自己有点击行为，不作为拖动起点
  if ((e.target as HTMLElement).closest('.sheet-chev')) return
  press = true
  movedFar = false
  startY = e.clientY
  startH = panelH.value
  pressT = Date.now()
  samples = [{ y: e.clientY, t: pressT }]
  dragging.value = true
  rootEl.value?.setPointerCapture(e.pointerId)
}

function onMove(e: PointerEvent) {
  if (!press) return
  if (Math.abs(e.clientY - startY) > 6) movedFar = true
  let target = startH - (e.clientY - startY)
  // 橡皮筋：拖过上下限时阻力 0.35
  if (target > levels.full) target = levels.full + (target - levels.full) * 0.35
  if (target < levels.mini) target = levels.mini - (levels.mini - target) * 0.35
  panelH.value = Math.max(18, Math.min(levels.full + 60, target))
  const now = Date.now()
  samples.push({ y: e.clientY, t: now })
  if (samples.length > 10) samples.shift()
  emit('height', panelH.value)
}

function onUp() {
  if (!press) return
  press = false
  dragging.value = false

  const dur = Date.now() - pressT
  // 轻点（几乎没动 + 时间短）＝ 收起/展开切换
  if (!movedFar && dur < 320) {
    toggle()
    return
  }

  // 最近 130ms 的平均速度（px/ms），正 = 向下拖
  let v = 0
  const recent = samples.filter((s) => Date.now() - s.t < 130)
  if (recent.length > 1) {
    const a = recent[0]!
    const b = recent[recent.length - 1]!
    v = (b.y - a.y) / Math.max(1, b.t - a.t)
  }

  // 吸附：快速甩动翻一档，否则去最近一档
  const order = ['mini', 'half', 'full'] as const
  let best: (typeof order)[number] = 'half'
  let bd = Infinity
  for (const k of order) {
    const d = Math.abs(levels[k] - panelH.value)
    if (d < bd) {
      bd = d
      best = k
    }
  }
  let idx = order.indexOf(best)
  if (Math.abs(v) > 0.55 && movedFar) {
    idx = Math.max(0, Math.min(2, idx + (v > 0 ? -1 : 1)))
  }
  snapTo(order[idx])
}

onMounted(() => {
  measure()
  window.addEventListener('resize', measure)
})
onBeforeUnmount(() => window.removeEventListener('resize', measure))

const titleText = computed(() => props.title ?? '附近')
</script>

<template>
  <section
    ref="rootEl"
    class="sheet"
    :class="{ 'sheet--dragging': dragging, 'sheet--mini': mini }"
    :style="rootStyle"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
  >
    <!-- 可拖区域：把手 + 标题行，合计约 64px -->
    <div class="sheet-drag" @pointerdown="onDown">
      <div class="sheet-grab"><span></span></div>
      <div class="sheet-head">
        <h2 class="title-serif">{{ titleText }}</h2>
        <em>{{ subtitle }}</em>
        <button
          class="sheet-chev"
          type="button"
          aria-label="展开或收起"
          @click.stop="toggle"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M6 15l6-6 6 6" />
          </svg>
        </button>
      </div>
    </div>
    <div class="sheet-list"><slot /></div>
  </section>
</template>

<style scoped>
.sheet {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 30;
  height: 100%;
  background: var(--color-surface);
  border-radius: 22px 22px 0 0;
  box-shadow: var(--shadow-sheet);
  display: flex;
  flex-direction: column;
  transform: translateY(calc(100% - var(--ph, 420px)));
  transition: transform var(--dur-sheet) var(--ease-out);
  will-change: transform;
}
/* 面板上方多 12px 抓取区，贴着地图也能按到 */
.sheet::before {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: -12px;
  height: 16px;
}
.sheet--dragging {
  transition: none;
}

.sheet-drag {
  flex: none;
  touch-action: none;
  user-select: none;
  cursor: grab;
}
.sheet-drag:active {
  cursor: grabbing;
}
.sheet-grab {
  padding: 8px 0 2px;
  display: flex;
  justify-content: center;
}
.sheet-grab span {
  width: 38px;
  height: 4px;
  border-radius: 2px;
  background: #d8d0c2;
}
.sheet-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 16px 10px;
}
.sheet-head h2 {
  margin: 0;
  font-size: var(--text-lg);
  flex: none;
}
.sheet-head em {
  font-style: normal;
  font-size: var(--text-xs);
  color: var(--color-ink-2);
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sheet-chev {
  flex: none;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--color-paper);
  color: var(--color-ink-2);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.sheet-chev svg {
  transition: transform 0.28s var(--ease-out);
}
.sheet--mini .sheet-chev svg {
  transform: rotate(180deg);
}

.sheet-list {
  overflow-y: auto;
  padding: 2px 14px 28px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  flex: 1;
  overscroll-behavior: contain;
  scrollbar-width: none;
}
.sheet-list::-webkit-scrollbar {
  display: none;
}

/* 收起态：只留一行 */
.sheet--mini .sheet-head {
  padding-bottom: 12px;
}
.sheet--mini h2 {
  font-size: 15px;
}
.sheet--mini .sheet-list {
  padding-top: 0;
}
</style>
