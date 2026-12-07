<script setup lang="ts">
/**
 * 首页地图（阶段 0 主视图）。
 *
 * 已实现（对应阶段 0 完成标志）：
 *   · 地图能缩放拖动，限制在校园范围，缩放到上下限会停住
 *   · 12 个标记落在校园里，点击可选中（卡片 + 标记联动高亮）
 *   · 上滑面板三档吸附（收起 72 / 半屏 45% / 全屏 100%）
 *   · 类别行按「视野内数量」降序，moveend/缩放/面板停靠后自动重算（防抖 150ms）
 *   · 高德 Key 没配或脚本加载失败时不白屏，地图区显示占位提示
 *
 * 明确不做（防止做超，见交互规格 §7）：搜索面板（阶段 1）、定位（阶段 1）、
 * 招牌菜（阶段 2）、步行导航（阶段 3）、今天吃什么（阶段 4）。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Sheet from '../components/Sheet.vue'
import PlaceCard from '../components/PlaceCard.vue'
import { getPlaces } from '../api/places'
import type { Category, Place } from '../types'
import { debounce } from '../utils'
import * as amap from '../map/amap'

/* ---------- 数据 ---------- */
const places = ref<Place[]>([])
const loading = ref(true)
const loadError = ref(false)

async function load() {
  loading.value = true
  loadError.value = false
  try {
    places.value = await getPlaces()
  } catch {
    // 接口失败不白屏：地图保留，列表给出重试入口（交互规格 §6）
    loadError.value = true
  } finally {
    loading.value = false
  }
}

/* ---------- 地图 ---------- */
const mapOk = ref(false)
/** no-key = 没配 Key；load-failed = 脚本没加载出来 */
const mapMsg = ref<'' | 'no-key' | 'load-failed'>('')
const mapEl = ref<HTMLElement | null>(null)

async function setupMap() {
  if (!mapEl.value || mapOk.value) return
  if (!amap.isAmapConfigured()) {
    mapMsg.value = 'no-key'
    return
  }
  try {
    await amap.initMap(mapEl.value)
    // 视野变化 → 重算类别计数；防抖 150ms（交互规格 §10.3）
    amap.onViewportChanged(debounce(() => { tick.value++ }, 150))
    mapOk.value = true
    tick.value++
  } catch {
    mapMsg.value = 'load-failed'
  }
}

/* ---------- 窗口 / 面板尺寸 ---------- */
const vh = ref(1080)
const sheetH = ref(420)
/** 「视野内」计数的口径高度：列表全屏时沿用最近一次半屏的值，避免列表突然变空（§4 规则 7） */
let countH = 0
const tick = ref(0)

function measureVh() {
  vh.value = window.innerHeight || 1080
  if (!countH) countH = Math.round(vh.value * 0.55)
}
function onResize() {
  measureVh()
  tick.value++
}

function onSheetHeight(px: number) {
  sheetH.value = px
  if (px < vh.value - 90) countH = vh.value - px
  tick.value++
}

/* ---------- 类别行：视野内计数 + 排序 ---------- */
const activeCat = ref<'all' | Category>('all')
const activeId = ref<string | null>(null)

const CAT_META: Array<{ key: Category; label: string; color: string }> = [
  { key: 'canteen', label: '食堂', color: 'var(--color-canteen)' },
  { key: 'cafe', label: '咖啡', color: 'var(--color-cafe)' },
  { key: 'spot', label: '打卡点', color: 'var(--color-spot)' },
]

const visiblePool = computed(() => {
  tick.value // 依赖：地图移动 / 面板高度变化 → 重新计算
  if (!mapOk.value) return places.value
  return amap.visiblePlaces(places.value, countH || Math.max(0, vh.value - sheetH.value))
})

const chipList = computed(() => {
  const counts: Record<Category, number> = { cafe: 0, canteen: 0, spot: 0 }
  for (const p of visiblePool.value) counts[p.category]++

  // 数量为 0 的不显示（选中的除外，半透明显示）；其余按数量降序（§10.3）
  const rows = CAT_META.map((m) => ({ ...m, count: counts[m.key] })).filter(
    (r) => r.count > 0 || r.key === activeCat.value,
  )
  rows.sort((a, b) => b.count - a.count)

  const list: Array<{ key: 'all' | Category; label: string; color: string; count: number }> = [
    { key: 'all', label: '全部', color: 'var(--color-ink-3)', count: visiblePool.value.length },
  ]
  // 选中的类别固定在「全部」后面，不参与重排（§10.3 规则 3）
  if (activeCat.value !== 'all') {
    const sel = rows.find((r) => r.key === activeCat.value)
    if (sel) list.push(sel)
  }
  for (const r of rows) {
    if (r.key !== activeCat.value) list.push(r)
  }
  return list
})

function setCat(key: 'all' | Category) {
  activeCat.value = key
  // 选中的地点不属于当前类别时取消选中
  if (activeId.value) {
    const a = places.value.find((p) => p.id === activeId.value)
    if (a && key !== 'all' && a.category !== key) activeId.value = null
  }
}

/* ---------- 列表 ---------- */
const CAT_ORDER: Record<Category, number> = { canteen: 0, cafe: 1, spot: 2 }

const listPlaces = computed(() => {
  const pool = visiblePool.value
  const filtered =
    activeCat.value === 'all' ? pool : pool.filter((p) => p.category === activeCat.value)
  // 没定位权限拿不到距离：先按「类别 + 名称」排（交互规格 §9 待定项的默认口径）
  return [...filtered].sort(
    (a, b) =>
      CAT_ORDER[a.category] - CAT_ORDER[b.category] ||
      a.name.localeCompare(b.name, 'zh'),
  )
})

const sheetSubtitle = computed(
  () =>
    `${listPlaces.value.length} 个结果 · ${sheetH.value < 130 ? '上滑展开' : '下拉收起'}`,
)

const sheetRef = ref<InstanceType<typeof Sheet> | null>(null)

function selectPlace(id: string) {
  activeId.value = id
  // 面板在收起态时点标记 → 自动升到半屏（交互规格 §4 规则 8）
  if (sheetH.value < 130) sheetRef.value?.snapTo('half')
  const p = places.value.find((x) => x.id === id)
  if (p && mapOk.value) amap.panToPlace(p)
  nextTick(() => {
    const card = document.querySelector(`[data-id="${CSS.escape(id)}"]`)
    card?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
}

/* ---------- 标记渲染：筛选/选中变化时整体重建 ---------- */
watch([places, activeCat, activeId, mapOk], () => {
  if (!mapOk.value) return
  const pool =
    activeCat.value === 'all'
      ? places.value
      : places.value.filter((p) => p.category === activeCat.value)
  amap.renderMarkers(pool, {
    activeId: activeId.value,
    onSelect: (id) => {
      if (id !== activeId.value) selectPlace(id)
    },
  })
})

/* ---------- 占位交互 ---------- */
const toast = ref('')
let toastTimer: number | undefined
function showToast(msg: string) {
  toast.value = msg
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toast.value = ''
  }, 1800)
}

/* ---------- 浮动按钮跟随面板高度（§10.4） ---------- */
const floatStyle = computed(() => {
  const bottom = Math.min(sheetH.value, vh.value) + 14
  const show = sheetH.value < vh.value - 90
  return {
    bottom: `${bottom}px`,
    opacity: show ? '1' : '0',
    pointerEvents: show ? 'auto' : 'none',
  } as Record<string, string>
})

/* ---------- 生命周期 ---------- */
onMounted(async () => {
  measureVh()
  window.addEventListener('resize', onResize)
  load()
  await nextTick()
  setupMap()
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
  amap.destroyMap()
})
</script>

<template>
  <div class="home">
    <!-- 地图：Key 就绪后才挂高德实例 -->
    <div v-show="mapOk" ref="mapEl" class="map-holder" aria-label="校园地图"></div>

    <!-- 地图占位层：不白屏，列表照常可用 -->
    <div v-if="!mapOk" class="map-fallback">
      <b class="title-serif">地图还没接上</b>
      <p v-if="mapMsg === 'no-key'">
        高德 Key 还没配置：把仓库根目录的 <code>.env.example</code> 复制成
        <code>.env</code>，填入 <code>VITE_AMAP_KEY</code> 和
        <code>VITE_AMAP_SECURITY_CODE</code>，再重启 <code>pnpm dev</code>。
      </p>
      <p v-else>地图脚本没有加载出来，检查网络后刷新页面。下面的列表和面板不受影响。</p>
    </div>

    <!-- 顶部：品牌 + 搜索位 + 类别行 -->
    <header class="home-top">
      <div class="brand">
        <span class="brand-seal">科</span>
        <h1 class="title-serif">校园地图</h1>
        <span class="brand-sub">主校区</span>
      </div>
      <button
        class="search-bar"
        type="button"
        @click="showToast('搜索面板在阶段 1 开放')"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <span class="search-ph">搜食堂、咖啡、打卡点</span>
        <i></i>
        <b>筛选</b>
      </button>
      <div class="chips">
        <button
          v-for="c in chipList"
          :key="c.key"
          type="button"
          class="chip"
          :class="{
            'chip--active': activeCat === c.key,
            'chip--zero': c.count === 0,
          }"
          @click="setCat(c.key)"
        >
          <i class="chip-dot" :style="{ background: c.color }"></i>{{ c.label
          }}<span class="chip-n">{{ c.count }}</span>
        </button>
      </div>
    </header>

    <!-- 浮动控件：阶段 4 / 阶段 1 才有真功能，先占位 -->
    <button
      class="fab"
      type="button"
      :style="floatStyle"
      @click="showToast('「今天吃什么」在阶段 4 开放')"
    >
      今天吃什么
    </button>
    <button
      class="locate"
      type="button"
      aria-label="定位"
      :style="floatStyle"
      @click="showToast('定位在阶段 1 开放')"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="3.2" />
        <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
      </svg>
    </button>

    <!-- 底部上滑面板 -->
    <Sheet ref="sheetRef" :subtitle="sheetSubtitle" @height="onSheetHeight">
      <div v-if="loading" class="state-tip">正在拿数据…</div>
      <div
        v-else-if="loadError"
        class="state-tip state-tip--retry"
        role="button"
        @click="load()"
      >
        数据没拿到，点这里重试
      </div>
      <div v-else-if="!listPlaces.length" class="state-tip">
        这一片没有 · 拖一下地图，或点「全部」看看其它类别
      </div>
      <template v-else>
        <PlaceCard
          v-for="p in listPlaces"
          :key="p.id"
          :place="p"
          :active="p.id === activeId"
          @select="selectPlace"
        />
      </template>
    </Sheet>

    <div class="toast" :class="{ 'toast--show': toast }">{{ toast }}</div>
  </div>
</template>

<style scoped>
.home {
  position: relative;
  height: 100%;
  overflow: hidden;
  background: var(--color-paper);
}

/* ---------- 地图占位层 ---------- */
.map-fallback {
  position: absolute;
  inset: 0;
  z-index: 5;
  background:
    radial-gradient(120% 80% at 78% 16%, #fbf8f2 0%, var(--color-paper) 58%, var(--color-paper-2) 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 0 36px;
  text-align: center;
}
.map-fallback b {
  font-size: 17px;
  color: var(--color-ink);
}
.map-fallback p {
  margin: 0;
  font-size: var(--text-base);
  line-height: 1.8;
  color: var(--color-ink-2);
}
.map-fallback code {
  font-family: Consolas, monospace;
  font-size: 12px;
  background: var(--color-paper-2);
  border: 1px solid var(--color-line);
  border-radius: 4px;
  padding: 1px 5px;
}

/* ---------- 顶部 ---------- */
.home-top {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  z-index: 20;
  padding: 12px 14px 8px;
  background: linear-gradient(
    to bottom,
    rgba(247, 243, 236, 0.97) 66%,
    rgba(247, 243, 236, 0)
  );
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.brand {
  display: flex;
  align-items: center;
  gap: 8px;
}
.brand-seal {
  width: 24px;
  height: 24px;
  border-radius: 5px;
  background: var(--color-primary);
  color: #fff;
  font-family: var(--font-serif);
  font-size: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.brand h1 {
  margin: 0;
  font-size: 17px;
  letter-spacing: 1px;
}
.brand-sub {
  font-size: 10.5px;
  color: var(--color-ink-2);
  letter-spacing: 1px;
  margin-left: auto;
}

.search-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: var(--radius-pill);
  padding: 9px 12px;
  box-shadow: 0 3px 12px rgba(60, 40, 20, 0.06);
  cursor: pointer;
  color: var(--color-ink-2);
  font-size: var(--text-base);
  text-align: left;
}
.search-ph {
  flex: 1;
}
.search-bar i {
  width: 1px;
  height: 14px;
  background: var(--color-line);
}
.search-bar b {
  font-size: 12px;
  color: var(--color-primary);
  font-weight: 600;
}

/* 类别行（小号，26px，见交互规格 §10.1） */
.chips {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding: 0 0 2px;
  scrollbar-width: none;
}
.chips::-webkit-scrollbar {
  display: none;
}
.chips .chip {
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 9px;
  border-radius: var(--radius-pill);
  font-size: var(--text-sm);
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  color: var(--color-ink);
  cursor: pointer;
  transition:
    background 0.18s,
    color 0.18s,
    border-color 0.18s;
}
.chip-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  display: block;
  flex: none;
}
.chip-n {
  font-size: 10px;
  color: var(--color-ink-3);
  font-variant-numeric: tabular-nums;
}
.chip--active {
  background: var(--color-ink);
  border-color: var(--color-ink);
  color: var(--color-paper);
}
.chip--active .chip-n {
  color: rgba(255, 255, 255, 0.6);
}
.chip--zero {
  opacity: 0.45;
}

/* ---------- 浮动控件 ---------- */
.fab {
  position: absolute;
  left: 14px;
  z-index: 15;
  display: flex;
  align-items: center;
  gap: 6px;
  background: var(--color-primary);
  color: #fff;
  border-radius: var(--radius-pill);
  padding: 10px 14px;
  font-size: var(--text-base);
  font-weight: 600;
  box-shadow: var(--shadow-float);
  cursor: pointer;
  transition:
    bottom 0.28s var(--ease-out),
    opacity 0.2s;
}
.locate {
  position: absolute;
  right: 14px;
  z-index: 15;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  box-shadow: 0 6px 16px rgba(60, 40, 20, 0.14);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: var(--color-primary);
  transition:
    bottom 0.28s var(--ease-out),
    opacity 0.2s;
}

/* ---------- 列表状态提示 ---------- */
.state-tip {
  padding: 40px 20px;
  text-align: center;
  color: var(--color-ink-2);
  font-size: 12.5px;
  line-height: 1.8;
}
.state-tip--retry {
  cursor: pointer;
  color: var(--color-primary);
}

/* ---------- Toast ---------- */
.toast {
  position: absolute;
  left: 50%;
  top: 170px;
  transform: translate(-50%, -6px);
  background: rgba(31, 29, 26, 0.9);
  color: #fff;
  font-size: 12px;
  padding: 8px 13px;
  border-radius: var(--radius-pill);
  opacity: 0;
  pointer-events: none;
  transition:
    opacity 0.2s,
    transform 0.2s;
  z-index: 60;
  white-space: nowrap;
}
.toast--show {
  opacity: 1;
  transform: translate(-50%, 0);
}
</style>
