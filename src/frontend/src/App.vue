<script setup lang="ts">
/**
 * 阶段 0 的页面：验证「工程能跑 + 数据能拿 + 视觉方向对」。
 * 地图区还是占位（下一阶段接高德 JS API），其余交互基本按 docs 里的交互规格来。
 */
import { computed, onMounted, ref } from 'vue'
import { getDishes, getPlaces } from './api/places'
import { USE_MOCK } from './api/request'
import type { Dish, Place } from './types'

const places = ref<Place[]>([])
const loading = ref(true)
const error = ref('')
const activeCat = ref<'all' | Place['category']>('all')
const activeId = ref<string | null>(null)
const activeDishes = ref<Dish[]>([])

const CATEGORY_LABEL: Record<string, string> = { cafe: '咖啡馆', canteen: '食堂', spot: '打卡点' }
const CATEGORY_CHAR: Record<string, string> = { cafe: '咖', canteen: '食', spot: '景' }
const CATEGORY_COLOR: Record<string, string> = {
  cafe: 'var(--color-cafe)',
  canteen: 'var(--color-canteen)',
  spot: 'var(--color-spot)',
}

/** 占位地图的范围：把经纬度线性映射成百分比，接高德后这段就删掉 */
const BBOX = { lng0: 114.405, lng1: 114.421, lat0: 30.506, lat1: 30.519 }

const filtered = computed(() =>
  activeCat.value === 'all' ? places.value : places.value.filter((p) => p.category === activeCat.value),
)

const chips = computed(() => {
  const cats: Array<'all' | Place['category']> = ['all', 'cafe', 'canteen', 'spot']
  return cats.map((key) => ({
    key,
    label: key === 'all' ? '全部' : CATEGORY_LABEL[key],
    color: key === 'all' ? 'var(--color-ink-3)' : CATEGORY_COLOR[key],
    count: key === 'all' ? places.value.length : places.value.filter((p) => p.category === key).length,
  }))
})

function pinStyle(p: Place) {
  const x = 6 + ((p.lng - BBOX.lng0) / (BBOX.lng1 - BBOX.lng0)) * 88
  const y = 6 + (1 - (p.lat - BBOX.lat0) / (BBOX.lat1 - BBOX.lat0)) * 88
  return {
    left: `${Math.min(94, Math.max(6, x))}%`,
    top: `${Math.min(94, Math.max(6, y))}%`,
  }
}

async function select(p: Place) {
  activeId.value = p.id
  activeDishes.value = []
  if (p.category !== 'canteen') return
  try {
    activeDishes.value = await getDishes(p.id)
  } catch {
    activeDishes.value = []
  }
}

onMounted(async () => {
  try {
    places.value = await getPlaces()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '数据没拿到'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="app">
    <!-- 顶部：标题 + 搜索 + 类别 -->
    <header class="top">
      <div class="brand">
        <span class="seal">科</span>
        <h1>校园地图</h1>
        <span class="campus">主校区</span>
      </div>
      <div class="search">
        <span class="ico">⌕</span>
        <p>搜食堂、咖啡、打卡点</p>
        <span class="filter">筛选</span>
      </div>
      <div class="chips">
        <button
          v-for="c in chips"
          :key="c.key"
          class="chip"
          :class="{ on: activeCat === c.key }"
          @click="activeCat = c.key"
        >
          <i :style="{ background: c.color }"></i>{{ c.label }}<span class="n">{{ c.count }}</span>
        </button>
      </div>
    </header>

    <!-- 地图占位：下一阶段换成高德 -->
    <main class="map">
      <div class="hill hill-a"></div>
      <div class="hill hill-b"></div>
      <div class="road road-a"></div>
      <div class="road road-b"></div>
      <button
        v-for="p in filtered"
        :key="p.id"
        class="pin"
        :class="[p.category, { on: activeId === p.id }]"
        :style="pinStyle(p)"
        :title="p.name"
        @click="select(p)"
      >
        <b>{{ CATEGORY_CHAR[p.category] }}</b><i></i>
      </button>
      <span class="notice">底图占位 · 下一步接入高德 JS API</span>
    </main>

    <!-- 底部面板（阶段 1 加上滑下拉手势，先做静态版） -->
    <section class="sheet">
      <div class="grab"></div>
      <div class="sheet-head">
        <h2>附近</h2>
        <em>按距离 · {{ filtered.length }} 个结果</em>
      </div>
      <div class="list">
        <p v-if="loading" class="state">正在拿数据…</p>
        <p v-else-if="error" class="state err">{{ error }}</p>
        <p v-else-if="!filtered.length" class="state">这一片没有，换个类别看看</p>
        <article
          v-for="p in filtered"
          :key="p.id"
          class="p-card"
          :class="[p.category, { sel: activeId === p.id }]"
          @click="select(p)"
        >
          <div class="thumb">{{ CATEGORY_CHAR[p.category] }}</div>
          <div class="p-body">
            <h3>{{ p.name }}</h3>
            <div class="meta">
              <span class="kind">{{ CATEGORY_LABEL[p.category] }}</span>
              <span v-if="p.hours">{{ p.hours }}</span>
              <span v-if="p.floors">{{ p.floors }}</span>
            </div>
            <p class="desc">{{ p.intro }}</p>
            <div v-if="activeId === p.id && activeDishes.length" class="dishes">
              <span v-for="d in activeDishes.slice(0, 3)" :key="d.id" class="dish">
                <b v-if="d.is_signature">招牌</b>{{ d.name }} ¥{{ d.price }}
              </span>
            </div>
          </div>
          <span class="arrow">›</span>
        </article>
      </div>
    </section>

    <div class="status">
      阶段 0 · 工程骨架就绪 ｜ 数据：{{ USE_MOCK ? '本地 mock' : '后端接口' }} ｜ 共
      {{ places.length }} 条
    </div>
  </div>
</template>

<style scoped>
.app {
  position: relative;
  width: 100%;
  max-width: 480px;
  height: 100vh;
  margin: 0 auto;
  background: var(--color-paper);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

/* ---------- 顶部 ---------- */
.top {
  position: absolute;
  inset: 0 0 auto 0;
  z-index: 20;
  padding: 12px 14px 8px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  background: linear-gradient(to bottom, rgba(247, 243, 236, 0.97) 66%, rgba(247, 243, 236, 0));
}
.brand {
  display: flex;
  align-items: center;
  gap: 8px;
}
.seal {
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
  font-family: var(--font-serif);
  font-size: 17px;
  letter-spacing: 1px;
  font-weight: 600;
}
.campus {
  margin-left: auto;
  font-size: 10.5px;
  color: var(--color-ink-2);
  letter-spacing: 1px;
}
.search {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: var(--radius-pill);
  box-shadow: var(--shadow-card);
}
.search p {
  margin: 0;
  flex: 1;
  font-size: 13px;
  color: var(--color-ink-2);
}
.search .filter {
  font-size: 12px;
  color: var(--color-primary);
  font-weight: 600;
}
.chips {
  display: flex;
  gap: 6px;
  overflow-x: auto;
}
.chip {
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 9px;
  font-size: var(--text-sm);
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: var(--radius-pill);
  color: var(--color-ink);
}
.chip i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
}
.chip .n {
  font-size: var(--text-xs);
  color: var(--color-ink-3);
}
.chip.on {
  background: var(--color-ink);
  border-color: var(--color-ink);
  color: var(--color-paper);
}
.chip.on .n {
  color: rgba(255, 255, 255, 0.6);
}

/* ---------- 地图占位 ---------- */
.map {
  position: relative;
  flex: 1;
  overflow: hidden;
  background: radial-gradient(120% 80% at 78% 16%, #fbf8f2 0%, var(--color-paper) 58%, var(--color-paper-2) 100%);
}
.hill {
  position: absolute;
  border-radius: 50%;
  background: #dce7d6;
  opacity: 0.9;
}
.hill-a {
  width: 300px;
  height: 210px;
  right: -60px;
  top: 120px;
}
.hill-b {
  width: 220px;
  height: 160px;
  left: -70px;
  top: 470px;
  opacity: 0.65;
}
.road {
  position: absolute;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid var(--color-line);
  border-radius: 2px;
}
.road-a {
  left: -40px;
  top: 300px;
  width: 520px;
  height: 14px;
  transform: rotate(-13deg);
}
.road-b {
  left: 110px;
  top: 60px;
  width: 12px;
  height: 430px;
  transform: rotate(9deg);
}
.pin {
  position: absolute;
  transform: translate(-50%, -100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  transition: transform var(--dur-fast) var(--ease-out);
}
.pin b {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid #fff;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.22);
}
.pin i {
  width: 2px;
  height: 7px;
  background: rgba(0, 0, 0, 0.18);
}
.pin.cafe b {
  background: var(--color-cafe);
}
.pin.canteen b {
  background: var(--color-canteen);
}
.pin.spot b {
  background: var(--color-spot);
}
.pin.on {
  transform: translate(-50%, -100%) scale(1.22);
  z-index: 6;
}
.pin.on b {
  box-shadow: 0 0 0 6px rgba(163, 35, 43, 0.2), 0 6px 16px rgba(0, 0, 0, 0.28);
}
.notice {
  position: absolute;
  left: 12px;
  bottom: 10px;
  font-size: 10px;
  color: var(--color-ink-3);
  background: rgba(255, 255, 255, 0.7);
  padding: 3px 8px;
  border-radius: var(--radius-pill);
}

/* ---------- 底部面板 ---------- */
.sheet {
  position: relative;
  z-index: 30;
  flex: none;
  height: 46%;
  display: flex;
  flex-direction: column;
  background: var(--color-surface);
  border-radius: 22px 22px 0 0;
  box-shadow: var(--shadow-sheet);
}
.grab {
  width: 38px;
  height: 4px;
  border-radius: 2px;
  background: #d8d0c2;
  margin: 8px auto 0;
}
.sheet-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 6px 16px 8px;
}
.sheet-head h2 {
  margin: 0;
  font-family: var(--font-serif);
  font-size: var(--text-lg);
  letter-spacing: 0.5px;
}
.sheet-head em {
  font-style: normal;
  font-size: var(--text-sm);
  color: var(--color-ink-2);
}
.list {
  flex: 1;
  overflow-y: auto;
  padding: 0 14px 20px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.state {
  margin: 20px 0;
  text-align: center;
  font-size: 12.5px;
  color: var(--color-ink-2);
}
.state.err {
  color: var(--color-primary);
}
.p-card {
  display: flex;
  gap: 11px;
  padding: 11px 12px;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: 14px;
  cursor: pointer;
  transition: border-color var(--dur-fast), box-shadow var(--dur-fast);
}
.p-card.sel {
  border-color: var(--color-primary);
  background: #fefaf8;
  box-shadow: 0 0 0 3px rgba(163, 35, 43, 0.12);
}
.thumb {
  flex: none;
  width: 52px;
  height: 52px;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-serif);
  font-size: 20px;
  background: var(--color-paper-2);
  color: var(--color-ink-2);
}
.p-card.cafe .thumb {
  background: #efe6da;
  color: var(--color-cafe);
}
.p-card.canteen .thumb {
  background: var(--color-primary-soft);
  color: var(--color-primary);
}
.p-card.spot .thumb {
  background: #e3ede7;
  color: var(--color-spot);
}
.p-body {
  flex: 1;
  min-width: 0;
}
.p-body h3 {
  margin: 0 0 2px;
  font-family: var(--font-serif);
  font-size: var(--text-md);
  font-weight: 600;
}
.meta {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 10.5px;
  color: var(--color-ink-2);
  margin-bottom: 4px;
}
.kind {
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  background: var(--color-paper);
  border: 1px solid var(--color-line);
}
.desc {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--color-ink-2);
}
.dishes {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
  margin-top: 5px;
}
.dish {
  font-size: 10.5px;
  padding: 2px 7px;
  border-radius: 6px;
  background: var(--color-paper);
}
.dish b {
  color: var(--color-primary);
  margin-right: 2px;
}
.arrow {
  align-self: center;
  color: #c9c1b2;
  font-size: 15px;
}

/* ---------- 底部状态条（阶段 0 临时用，后面删） ---------- */
.status {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 40;
  padding: 4px 10px;
  font-size: 10px;
  color: var(--color-ink-3);
  background: rgba(247, 243, 236, 0.92);
  text-align: center;
}
</style>
