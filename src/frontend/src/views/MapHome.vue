<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { CSSProperties } from 'vue'
import Sheet from '../components/Sheet.vue'
import PlaceCard from '../components/PlaceCard.vue'
import PlaceDetail from '../components/PlaceDetail.vue'
import MealPicker from '../components/MealPicker.vue'
import NavigationPanel from '../components/NavigationPanel.vue'
import AppIcon from '../components/AppIcon.vue'
import ActivityPanel from '../components/ActivityPanel.vue'
import CampusMap from '../map/CampusMap.vue'
import type { ActivityPin, LngLat, RouteResult } from '../map/amap'
import { getAllDishes, getPlaces } from '../api/places'
import { getActivities } from '../api/activities'
import type { ActivityRange } from '../api/activities'
import type { Activity, Category, Dish, NavigationOrigin, Place } from '../types'
import { debounce, distanceMeters } from '../utils'
import { subCategory } from '../utils/subCategory'
import { buildAmapWalkingUrl, openUrl } from '../utils/amapLink'

/* ---------- 数据：默认 mock，后端就绪后只切换环境变量 ---------- */
const places = ref<Place[]>([])
const dishes = ref<Dish[]>([])
const loading = ref(true)
const loadError = ref('')
const dishError = ref(false)

async function load() {
  loading.value = true
  loadError.value = ''
  dishError.value = false
  try {
    const result = await getPlaces()
    places.value = result
    try {
      dishes.value = await getAllDishes(result.filter((place) => place.category === 'canteen').map((place) => place.id))
    } catch {
      // 菜品失败不影响地图和地点主线。
      dishError.value = true
    }
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '数据没拿到，请稍后重试'
  } finally {
    loading.value = false
  }
}

/* ---------- 地图、窗口和底部抽屉 ---------- */
const mapRef = ref<InstanceType<typeof CampusMap> | null>(null)
const sheetRef = ref<InstanceType<typeof Sheet> | null>(null)
const mapMode = ref<'amap' | 'fallback'>('fallback')
const viewportIds = ref<string[]>([])
const viewportReady = ref(false)
const vh = ref(1080)
const sheetH = ref(420)
/** 抽屉当前档位：全屏时顶部搜索栏要让位，否则把手被盖住、抽屉拉不回来 */
const sheetSnap = ref<'mini' | 'half' | 'full'>('half')
const sheetFull = computed(() => sheetSnap.value === 'full')
const isDesktop = ref(false)
const activeId = ref<string | null>(null)

function measure() {
  vh.value = window.innerHeight || 1080
  isDesktop.value = window.matchMedia('(min-width: 960px)').matches
}
/** 记住最近一次「地图真正露出来」时的面板高度：列表全屏时沿用它，避免列表瞬间变空（交互规格 §4 规则 7） */
const lastSheetH = ref(Math.round(vh.value * 0.55))
watch(sheetH, (px) => {
  if (px > 130 && px < vh.value - 200) lastSheetH.value = px
})
const visibleMapHeight = computed(() => {
  if (navigationPlace.value || isDesktop.value) return vh.value
  // 活动面板占下半屏时，地图只露出上面那部分
  if (activityOpen.value) return Math.max(180, Math.round(vh.value * 0.42))
  // 面板接近全屏时地图其实已经看不见了，沿用上一次分屏时的可见高度，列表才不会突然空掉
  const effectiveSheet = sheetFull.value ? lastSheetH.value : sheetH.value
  return Math.max(180, vh.value - effectiveSheet)
})
function onSheetHeight(px: number) {
  sheetH.value = px
}
/** 视野内 POI 的快照：全屏列表时地图看不见了，沿用上一次的视野，否则列表会空（交互规格 §4 规则 7） */
const frozenIds = ref<string[]>([])
function onViewport(ids: string[]) {
  viewportIds.value = ids
  viewportReady.value = true
  if (!sheetFull.value) frozenIds.value = ids
}
const visiblePool = computed(() => {
  if (!viewportReady.value) return places.value
  const atFull = sheetFull.value && frozenIds.value.length > 0
  const ids = new Set(atFull ? frozenIds.value : viewportIds.value)
  return places.value.filter((place) => ids.has(place.id))
})

/* ---------- 搜索、类别和标签筛选 ---------- */
const activeCat = ref<'all' | Category>('all')
const activeTag = ref('')
const queryInput = ref('')
const query = ref('')
const filtersOpen = ref(false)
const searchEl = ref<HTMLInputElement | null>(null)
const updateQuery = debounce((value: string) => { query.value = value.trim() }, 300)
watch(queryInput, (value) => updateQuery(value))

const CAT_META: Array<{ key: Category; label: string; color: string }> = [
  { key: 'canteen', label: '食堂', color: 'var(--color-canteen)' },
  { key: 'cafe', label: '咖啡饮品', color: 'var(--color-cafe)' },
  { key: 'spot', label: '打卡点', color: 'var(--color-spot)' },
]
const chipList = computed(() => {
  const counts: Record<Category, number> = { cafe: 0, canteen: 0, spot: 0 }
  for (const place of visiblePool.value) counts[place.category]++
  const rows = CAT_META.map((meta) => ({ ...meta, count: counts[meta.key] }))
    .filter((row) => row.count > 0 || row.key === activeCat.value)
    .sort((a, b) => b.count - a.count)
  const list: Array<{ key: 'all' | Category; label: string; color: string; count: number }> = [
    { key: 'all', label: '全部', color: 'var(--color-ink-3)', count: visiblePool.value.length },
  ]
  if (activeCat.value !== 'all') {
    const selected = rows.find((row) => row.key === activeCat.value)
    if (selected) list.push(selected)
  }
  for (const row of rows) if (row.key !== activeCat.value) list.push(row)
  return list
})
const allTags = computed(() => {
  const counts = new Map<string, number>()
  for (const place of places.value) {
    for (const tag of place.tags ?? []) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh')).slice(0, 10).map(([tag]) => tag)
})
const hasAdvancedFilter = computed(() => Boolean(activeTag.value))

function matchesFilters(place: Place): boolean {
  if (activeCat.value !== 'all' && place.category !== activeCat.value) return false
  if (activeTag.value && !(place.tags ?? []).includes(activeTag.value)) return false
  const keyword = query.value.toLocaleLowerCase()
  if (!keyword) return true
  const dishNames = dishes.value.filter((dish) => dish.canteen_id === place.id).map((dish) => dish.name).join(' ')
  const haystack = [place.name, place.intro, place.hours, subCategory(place), ...(place.tags ?? []), dishNames]
    .filter(Boolean).join(' ').toLocaleLowerCase()
  return haystack.includes(keyword)
}
const filteredAll = computed(() => places.value.filter(matchesFilters))
const mapPlaces = computed(() => {
  // 搜索无结果时保留底图标记，避免用户误以为数据消失（交互规格 §6）。
  if (query.value && !filteredAll.value.length) return places.value
  return filteredAll.value
})
const listPlaces = computed(() => {
  const result = visiblePool.value.filter(matchesFilters)
  return [...result].sort((a, b) => {
    if (userLocation.value) {
      const aDistance = distanceMeters(userLocation.value[1], userLocation.value[0], a.lat, a.lng)
      const bDistance = distanceMeters(userLocation.value[1], userLocation.value[0], b.lat, b.lng)
      return aDistance - bDistance
    }
    const order: Record<Category, number> = { canteen: 0, cafe: 1, spot: 2 }
    return order[a.category] - order[b.category] || a.name.localeCompare(b.name, 'zh')
  })
})
const sheetTitle = computed(() => query.value ? '搜索结果' : activeTag.value || '附近')
const sheetSubtitle = computed(() => `${listPlaces.value.length} 个结果`)

function setCat(key: 'all' | Category) {
  activeCat.value = key
  if (activeId.value) {
    const selected = places.value.find((place) => place.id === activeId.value)
    if (selected && key !== 'all' && selected.category !== key) activeId.value = null
  }
}
function clearFilters() {
  activeCat.value = 'all'
  activeTag.value = ''
  queryInput.value = ''
  updateQuery.cancel()
  query.value = ''
}
function onSearchFocus() {
  if (!isDesktop.value && sheetH.value < 130) sheetRef.value?.snapTo('half')
}
function clearSearch() {
  queryInput.value = ''
  updateQuery.cancel()
  query.value = ''
  searchEl.value?.focus()
}

/* ---------- 选中与详情 ---------- */
const detailPlaceId = ref<string | null>(null)
const detailDishId = ref<string | null>(null)
const detailPlace = computed(() => places.value.find((place) => place.id === detailPlaceId.value) ?? null)
const navigationPlaceId = ref<string | null>(null)
const navigationPlace = computed(() => places.value.find((place) => place.id === navigationPlaceId.value) ?? null)

function selectPlace(id: string) {
  if (navigationPlace.value) return
  activeId.value = id
  if (!isDesktop.value && sheetH.value < 130) sheetRef.value?.snapTo('half')
  const place = places.value.find((item) => item.id === id)
  if (place) mapRef.value?.panToPlace(place)
  nextTick(() => {
    document.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
}
function openDetail(id: string, dishId: string | null = null) {
  activeId.value = id
  detailDishId.value = dishId
  detailPlaceId.value = id
}
function closeDetail() {
  detailPlaceId.value = null
  detailDishId.value = null
}
/**
 * 点列表卡片 = 选中（标记高亮 + 地图平移）并直接打开详情。
 * 用户反馈：只做"选中"太绕，点地点后要点两下才看到导航入口。
 */
function openPlaceFromCard(id: string): void {
  selectPlace(id)
  openDetail(id)
}
function dishesFor(placeId: string) {
  return dishes.value.filter((dish) => dish.canteen_id === placeId)
}
function distanceFor(place: Place) {
  if (!userLocation.value) return null
  return distanceMeters(userLocation.value[1], userLocation.value[0], place.lat, place.lng)
}

/* ---------- 定位 ---------- */
const userLocation = ref<LngLat | null>(null)
const locating = ref(false)
async function locate() {
  if (locating.value || !mapRef.value) return
  locating.value = true
  try {
    userLocation.value = await mapRef.value.locate()
    showToast('已找到你的位置，附近距离已更新')
  } catch {
    showToast('定位不可用，可在导航中手动选择起点')
  } finally {
    locating.value = false
  }
}

/* ---------- 今天吃什么 ---------- */
const mealOpen = ref(false)
const mealHistory = ref<string[]>([])
function recordMeal(dishId: string) {
  mealHistory.value.push(dishId)
  if (mealHistory.value.length > 20) mealHistory.value.shift()
}

/* ---------- 步行导航 ---------- */
const route = ref<RouteResult | null>(null)
const routeLoading = ref(false)
const routeError = ref('')
const origin = ref<NavigationOrigin>('south-gate')
let routeRequest = 0
const MANUAL_ORIGINS: Record<Exclude<NavigationOrigin, 'location'>, LngLat> = {
  'south-gate': [114.4139, 30.5063],
  'east-gate': [114.4192, 30.513],
  library: [114.41128, 30.51392],
}
/** 起点名称，用于生成高德 URI 的 from 名称 */
const ORIGIN_LABEL: Record<NavigationOrigin, string> = {
  location: '我的位置',
  'south-gate': '南一门',
  'east-gate': '东九门',
  library: '图书馆',
}
/** 本次路线实际用的起点（高德跳转要和页面上的路线用同一份坐标） */
const routeFrom = ref<LngLat | null>(null)

async function startNavigation(place: Place) {
  closeDetail()
  mealOpen.value = false
  navigationPlaceId.value = place.id
  activeId.value = place.id
  origin.value = userLocation.value ? 'location' : 'south-gate'
  route.value = null
  await nextTick()
  await planRoute()
}

async function planRoute() {
  if (!navigationPlace.value || !mapRef.value) return
  const requestId = ++routeRequest
  routeLoading.value = true
  routeError.value = ''
  route.value = null
  let start: LngLat
  try {
    if (origin.value === 'location') {
      if (!userLocation.value) {
        locating.value = true
        try {
          userLocation.value = await mapRef.value.locate()
        } catch {
          origin.value = 'south-gate'
          showToast('未获得定位，已用南一门作为演示起点')
        } finally {
          locating.value = false
        }
      }
    }
    start = origin.value === 'location'
      ? userLocation.value ?? MANUAL_ORIGINS['south-gate']
      : MANUAL_ORIGINS[origin.value]
    if (origin.value === 'location' && !userLocation.value) start = MANUAL_ORIGINS['south-gate']
    routeFrom.value = start
    const destination = navigationPlace.value
    if (!destination || requestId !== routeRequest) return
    const result = await mapRef.value.planRoute(start, [destination.lng, destination.lat])
    if (requestId === routeRequest) route.value = result
  } catch (error) {
    if (requestId === routeRequest) routeError.value = error instanceof Error ? error.message : '路线规划失败，请重试'
  } finally {
    if (requestId === routeRequest) routeLoading.value = false
  }
}
function changeOrigin(value: NavigationOrigin) {
  origin.value = value
  planRoute()
}
function relocateRoute() {
  origin.value = 'location'
  userLocation.value = null
  planRoute()
}
/** 高德 URI：起终点取「本次路线实际使用的点」，保证和页面上画的是同一份数据 */
const amapUrl = computed(() => {
  const from = routeFrom.value
  const place = navigationPlace.value
  if (!from || !place) return ''
  return buildAmapWalkingUrl(
    { lng: from[0], lat: from[1], name: ORIGIN_LABEL[origin.value] },
    { lng: place.lng, lat: place.lat, name: place.name },
  )
})
function openInAmap() {
  if (!amapUrl.value) return
  openUrl(amapUrl.value)
  showToast('已在高德地图中打开步行导航')
}
function closeNavigation() {
  routeRequest++
  navigationPlaceId.value = null
  route.value = null
  routeLoading.value = false
  mapRef.value?.clearRoute()
  nextTick(() => sheetRef.value?.snapTo('half'))
}

/* ---------- 轻提示与生命周期 ---------- */
const toast = ref('')
let toastTimer: number | undefined
function showToast(message: string) {
  toast.value = message
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => { toast.value = '' }, 2400)
}
/* ---------- 活动图层（阶段 5，数据来自冰岩平台，后端代理） ---------- */
const activityOpen = ref(false)
const activityRange = ref<ActivityRange>('today')
const activities = ref<Activity[]>([])
const activityLoading = ref(false)
const activityError = ref('')
const activityFocusPlace = ref<string | null>(null)
let activityRequest = 0

async function loadActivities(range: ActivityRange = activityRange.value): Promise<void> {
  const requestId = ++activityRequest
  activityRange.value = range
  activityLoading.value = true
  activityError.value = ''
  try {
    const list = await getActivities(range)
    if (requestId === activityRequest) activities.value = list
  } catch (error) {
    if (requestId === activityRequest) {
      activities.value = []
      activityError.value = error instanceof Error ? error.message : '活动暂时拿不到'
    }
  } finally {
    if (requestId === activityRequest) activityLoading.value = false
  }
}
function openActivities(): void {
  activityOpen.value = true
  activityFocusPlace.value = null
  if (!activities.value.length && !activityLoading.value) void loadActivities()
}
function closeActivities(): void {
  activityOpen.value = false
  activityFocusPlace.value = null
  activityRequest++
  activities.value = []
  activityError.value = ''
}
function toggleActivities(): void {
  if (activityOpen.value) closeActivities()
  else openActivities()
}
/** 点地图上的活动标记：面板已经开着，就把这个地点的活动展开 */
function openActivitiesAt(placeId: string): void {
  activityFocusPlace.value = placeId
  if (!activityOpen.value) openActivities()
}
/** 地图上的活动标记：同一个地点只留一个，免得叠在一起 */
const activityPins = computed<ActivityPin[]>(() => {
  if (!activityOpen.value) return []
  const grouped = new Map<string, { placeId: string; count: number; title: string }>()
  for (const item of activities.value) {
    if (!item.place_id) continue
    const hit = grouped.get(item.place_id)
    if (hit) hit.count += 1
    else grouped.set(item.place_id, { placeId: item.place_id, count: 1, title: item.title })
  }
  const pins: ActivityPin[] = []
  for (const group of grouped.values()) {
    const place = places.value.find((item) => item.id === group.placeId)
    if (!place) continue
    pins.push({
      id: group.placeId,
      lng: place.lng,
      lat: place.lat,
      title: group.count > 1 ? `${place.name} · ${group.count} 个活动` : `${place.name} · ${group.title}`,
    })
  }
  return pins
})
function openActivityPlace(placeId: string): void {
  const place = places.value.find((item) => item.id === placeId)
  if (!place) {
    showToast('这个地点还没有收录')
    return
  }
  closeActivities()
  openDetail(place.id)
}
const activityStyle = computed<CSSProperties>(() => ({
  bottom: `${Math.min(sheetH.value, vh.value) + 62}px`,
  opacity: sheetH.value < vh.value - 90 ? '1' : '0',
  pointerEvents: sheetH.value < vh.value - 90 ? 'auto' : 'none',
}))

const floatStyle = computed<CSSProperties>(() => ({
  bottom: `${Math.min(sheetH.value, vh.value) + 14}px`,
  opacity: sheetH.value < vh.value - 90 ? '1' : '0',
  pointerEvents: sheetH.value < vh.value - 90 ? 'auto' : 'none',
}))

onMounted(() => {
  measure()
  window.addEventListener('resize', measure)
  load()
})
onBeforeUnmount(() => {
  routeRequest++
  updateQuery.cancel()
  window.clearTimeout(toastTimer)
  window.removeEventListener('resize', measure)
})
</script>

<template>
  <main class="home" :class="{ 'is-navigating': navigationPlace, 'is-sheet-full': sheetFull }">
    <CampusMap
      ref="mapRef"
      :places="mapPlaces"
      :count-places="places"
      :active-id="activeId"
      :visible-height="visibleMapHeight"
      :user-location="userLocation"
      :activities="activityPins"
      @select="selectPlace"
      @blank="activeId = null"
      @viewport="onViewport"
      @mode="mapMode = $event"
      @activity="openActivitiesAt"
    />

    <header v-if="!navigationPlace" class="home-top">
      <div class="brand">
        <span class="brand-seal">喻</span>
        <div><h1 class="title-serif">喻园漫游</h1><span>HUST CAMPUS MAP</span></div>
        <span class="brand-campus"><i></i> 主校区</span>
      </div>
      <div class="search-bar" :class="{ 'has-query': queryInput }">
        <AppIcon name="search" :size="18" />
        <input
          ref="searchEl"
          v-model="queryInput"
          type="search"
          placeholder="搜食堂、咖啡，或一道想吃的菜"
          aria-label="搜索校园地点和菜品"
          @focus="onSearchFocus"
          @keydown.esc="clearSearch"
        />
        <button v-if="queryInput" type="button" class="search-clear" aria-label="清空搜索" @click="clearSearch"><AppIcon name="close" :size="14" /></button>
        <span class="search-divider"></span>
        <button type="button" class="filter-button" :class="{ active: hasAdvancedFilter }" :aria-expanded="filtersOpen" @click="filtersOpen = !filtersOpen">
          <AppIcon name="filter" :size="16" /><span>筛选</span><i v-if="hasAdvancedFilter"></i>
        </button>
      </div>
      <div class="chips" aria-label="地点类别">
        <button
          v-for="chip in chipList"
          :key="chip.key"
          type="button"
          class="chip"
          :class="{ 'chip--active': activeCat === chip.key, 'chip--zero': chip.count === 0 }"
          @click="setCat(chip.key)"
        >
          <i class="chip-dot" :style="{ background: activeCat === chip.key ? 'currentColor' : chip.color }"></i>
          {{ chip.label }}<span class="chip-n">{{ chip.count }}</span>
        </button>
      </div>
      <div v-if="filtersOpen" class="tag-panel">
        <div><span>按标签筛选</span><button v-if="activeTag" type="button" @click="activeTag = ''">清除</button></div>
        <div class="tag-options">
          <button v-for="tag in allTags" :key="tag" type="button" :class="{ active: activeTag === tag }" @click="activeTag = activeTag === tag ? '' : tag">{{ tag }}</button>
        </div>
      </div>
    </header>

    <div v-if="!navigationPlace" class="map-caption">
      <span class="map-mode"><i :class="{ online: mapMode === 'amap' }"></i>{{ mapMode === 'amap' ? '高德地图' : '校园示意模式' }}</span>
      <span>在 1037 号森林，发现日常</span>
    </div>

    <template v-if="!navigationPlace">
      <button
        v-if="!navigationPlace"
        class="activity-toggle"
        :class="{ on: activityOpen }"
        type="button"
        :style="activityStyle"
        :aria-pressed="activityOpen"
        aria-label="校园活动图层"
        @click="toggleActivities"
      >
        活
        <span v-if="activities.length" class="activity-badge">{{ activities.length }}</span>
      </button>
      <button class="fab" type="button" :style="floatStyle" @click="mealOpen = true">
        <AppIcon name="sparkles" :size="18" /><span>今天吃什么</span>
      </button>
      <button class="locate" type="button" :style="floatStyle" :disabled="locating" aria-label="定位到我的位置" @click="locate">
        <AppIcon name="crosshair" :size="20" :class="{ spinning: locating }" />
      </button>

      <Sheet ref="sheetRef" :title="sheetTitle" :subtitle="sheetSubtitle" @height="onSheetHeight" @snap="sheetSnap = $event">
        <div v-if="loading && !places.length" class="card-skeletons" aria-label="正在加载地点">
          <div v-for="index in 3" :key="index" class="card-skeleton"><i></i><span><b></b><b></b><b></b></span></div>
        </div>
        <div v-else-if="loadError && !places.length" class="state-tip">
          <span class="state-icon"><AppIcon name="info" :size="25" /></span>
          <h3>这次没拿到校园数据</h3><p>{{ loadError }}</p>
          <button type="button" @click="load"><AppIcon name="refresh" :size="15" /> 重新加载</button>
        </div>
        <div v-else-if="!listPlaces.length" class="state-tip">
          <span class="state-icon"><AppIcon name="search" :size="25" /></span>
          <h3>{{ query ? `没找到“${query}”` : '这一片暂时没有结果' }}</h3>
          <p>{{ query ? '试试“食堂”“咖啡”，或搜一道菜名。' : '拖动地图看看别处，或清除当前筛选。' }}</p>
          <button type="button" @click="clearFilters"><AppIcon name="refresh" :size="15" /> 清空筛选</button>
        </div>
        <template v-else>
          <div class="list-context"><span>{{ query ? '地点与菜品匹配' : '当前地图视野' }}</span><small>{{ userLocation ? '按距离由近到远' : '上滑卡片，慢慢探索' }}</small></div>
          <PlaceCard
            v-for="place in listPlaces"
            :key="place.id"
            :place="place"
            :active="place.id === activeId"
            :distance="distanceFor(place)"
            :dishes="dishesFor(place.id)"
            @select="openPlaceFromCard"
            @detail="openDetail"
            @dish="openDetail"
          />
          <div v-if="dishError" class="dish-warning">部分菜品暂时没拿到，地点浏览不受影响。</div>
          <div class="list-end"><span></span> 在校园里，总有新发现 <span></span></div>
        </template>
      </Sheet>
    </template>

    <ActivityPanel
      v-if="activityOpen"
      :activities="activities"
      :loading="activityLoading"
      :error="activityError"
      :range="activityRange"
      :focus-place-id="activityFocusPlace"
      @close="closeActivities"
      @range="loadActivities"
      @retry="loadActivities()"
      @place="openActivityPlace"
    />

    <NavigationPanel
      v-if="navigationPlace"
      :destination="navigationPlace"
      :route="route"
      :loading="routeLoading"
      :locating="locating"
      :error="routeError"
      :origin="origin"
      :amap-url="amapUrl"
      @close="closeNavigation"
      @amap="openInAmap"
      @retry="planRoute"
      @relocate="relocateRoute"
      @origin="changeOrigin"
    />

    <PlaceDetail
      v-if="detailPlace"
      :place="detailPlace"
      :dishes="dishesFor(detailPlace.id)"
      :distance="distanceFor(detailPlace)"
      :initial-dish-id="detailDishId"
      @close="closeDetail"
      @navigate="startNavigation"
    />

    <MealPicker
      v-if="mealOpen"
      :places="places"
      :dishes="dishes"
      :history="mealHistory"
      @close="mealOpen = false"
      @picked="recordMeal"
      @navigate="(placeId) => { const place = places.find((item) => item.id === placeId); if (place) startNavigation(place) }"
    />

    <div class="toast" :class="{ 'toast--show': toast }" role="status" aria-live="polite">{{ toast }}</div>
  </main>
</template>

<style scoped>
.home { position: relative; height: 100%; overflow: hidden; background: var(--color-paper); }
.home-top { position: absolute; top: 0; left: 0; right: 0; z-index: 40; padding: max(12px,env(safe-area-inset-top)) 14px 10px; display: flex; flex-direction: column; gap: 10px; background: linear-gradient(to bottom,rgba(247,244,237,.98) 75%,rgba(247,244,237,0)); transition: opacity .22s var(--ease-out); }
/* 抽屉展开到全屏时要让出把手，否则顶部栏会把拖动区域吃掉 */
.is-sheet-full .home-top { opacity: 0; pointer-events: none; }
.brand { height: 31px; display: flex; align-items: center; gap: 9px; }
.brand-seal { width: 30px; height: 30px; border-radius: 8px 8px 8px 2px; display: grid; place-items: center; background: var(--color-primary); color: #fff; font-family: var(--font-serif); font-size: 16px; box-shadow: inset 0 0 0 2px rgba(255,255,255,.18); }
.brand > div { display: flex; flex-direction: column; }
.brand h1 { margin: 0; font-size: 17px; line-height: 1.15; letter-spacing: 1.5px; }
.brand > div > span { margin-top: 3px; color: var(--color-ink-3); font-family: Georgia,serif; font-size: 6.5px; letter-spacing: 1.65px; }
.brand-campus { margin-left: auto; display: flex; align-items: center; gap: 5px; color: var(--color-ink-2); font-size: 10px; }
.brand-campus i { width: 5px; height: 5px; border-radius: 50%; background: var(--color-spot); box-shadow: 0 0 0 3px rgba(47,93,80,.1); }
.search-bar { height: 45px; display: flex; align-items: center; gap: 9px; padding: 0 11px 0 14px; border: 1px solid rgba(117,97,72,.15); border-radius: 14px; background: rgba(255,255,255,.96); box-shadow: 0 6px 20px rgba(70,55,35,.08); color: var(--color-ink-3); }
.search-bar:focus-within { border-color: rgba(158,42,43,.5); box-shadow: 0 0 0 3px rgba(158,42,43,.07); }
.search-bar input { flex: 1; min-width: 0; height: 100%; border: 0; outline: 0; background: transparent; color: var(--color-ink); font-size: 12px; }
.search-bar input::placeholder { color: #9c958b; }
.search-bar input::-webkit-search-cancel-button { display: none; }
.search-clear { width: 25px; height: 30px; display: grid; place-items: center; border-radius: 50%; background: var(--color-paper); color: var(--color-ink-2); cursor: pointer; }
.search-divider { width: 1px; height: 17px; background: var(--color-line); }
.filter-button { position: relative; height: 38px; display: flex; align-items: center; gap: 4px; color: var(--color-primary); font-size: 11px; cursor: pointer; }
.filter-button i { position: absolute; top: 4px; right: -3px; width: 5px; height: 5px; border-radius: 50%; background: var(--color-primary); }
.chips { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px; scrollbar-width: none; }
.chips::-webkit-scrollbar { display: none; }
.chip { flex: none; height: 27px; padding: 0 10px; display: flex; align-items: center; gap: 5px; border: 1px solid rgba(117,97,72,.14); border-radius: 999px; background: rgba(255,255,255,.94); color: var(--color-ink-2); font-size: 10.5px; cursor: pointer; transition: background var(--dur-fast),color var(--dur-fast),border-color var(--dur-fast); }
.chip-dot { width: 5px; height: 5px; border-radius: 50%; }
.chip-n { color: var(--color-ink-3); font-size: 9px; font-variant-numeric: tabular-nums; }
.chip--active { background: var(--color-ink); border-color: var(--color-ink); color: white; }
.chip--active .chip-n { color: rgba(255,255,255,.65); }
.chip--zero { opacity: .5; }
.tag-panel { padding: 12px; border: 1px solid var(--color-line); border-radius: 14px; background: rgba(255,255,255,.98); box-shadow: var(--shadow-card); }
.tag-panel > div:first-child { display: flex; justify-content: space-between; margin-bottom: 9px; color: var(--color-ink-2); font-size: 10px; }
.tag-panel > div:first-child button { color: var(--color-primary); cursor: pointer; }
.tag-options { display: flex; flex-wrap: wrap; gap: 6px; }
.tag-options button { min-height: 28px; padding: 4px 9px; border: 1px solid var(--color-line); border-radius: 7px; color: var(--color-ink-2); font-size: 10px; cursor: pointer; }
.tag-options button.active { border-color: var(--color-primary); background: var(--color-primary-soft); color: var(--color-primary); }
.map-caption { position: absolute; z-index: 10; top: 146px; right: 14px; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; pointer-events: none; }
.map-caption > span:last-child { display: none; color: rgba(70,65,55,.55); font-family: var(--font-serif); font-size: 10px; letter-spacing: 1px; }
.map-mode { display: flex; align-items: center; gap: 5px; padding: 4px 7px; border-radius: 6px; background: rgba(255,255,255,.7); color: var(--color-ink-3); font-size: 8px; backdrop-filter: blur(5px); }
.map-mode i { width: 4px; height: 4px; border-radius: 50%; background: #a38245; }
.map-mode i.online { background: var(--color-spot); }
.fab, .locate { position: absolute; z-index: 25; transition: bottom var(--dur-sheet) var(--ease-out),opacity .2s,transform var(--dur-fast); }
.fab { left: 16px; min-height: 44px; padding: 0 16px; display: flex; align-items: center; gap: 7px; border: 1px solid rgba(255,255,255,.2); border-radius: 999px; background: var(--color-primary); color: white; box-shadow: var(--shadow-float); font-size: 12px; font-weight: 600; cursor: pointer; }
.fab:active, .locate:active { transform: scale(.96); }
.locate { right: 16px; width: 44px; height: 44px; display: grid; place-items: center; border: 1px solid rgba(117,97,72,.15); border-radius: 50%; background: rgba(255,255,255,.96); color: var(--color-primary); box-shadow: 0 7px 20px rgba(60,45,30,.15); cursor: pointer; }
.locate:disabled { opacity: .7; }
.spinning { animation: locating-spin 1s linear infinite; }
@keyframes locating-spin { to { transform: rotate(360deg); } }

/* 活动图层开关：位置在定位钮上方，开启后变成金色 */
.activity-toggle {
  position: absolute;
  right: 14px;
  z-index: 20;
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  box-shadow: 0 6px 16px rgba(60, 40, 20, 0.14);
  color: #8a6a2f;
  font-family: var(--font-serif);
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  transition: bottom var(--dur-sheet) var(--ease-out), opacity var(--dur-base), background var(--dur-fast), color var(--dur-fast);
}
.activity-toggle:hover { background: #f6efe1; }
.activity-toggle.on { background: #b8862f; border-color: #b8862f; color: #fff; }
.activity-badge {
  position: absolute;
  top: -5px;
  right: -5px;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  display: grid;
  place-items: center;
  border-radius: 9px;
  background: var(--color-primary);
  color: #fff;
  font-size: 9px;
  font-family: var(--font-sans);
  font-weight: 600;
}
.list-context { display: flex; justify-content: space-between; align-items: center; padding: 0 2px 1px; color: var(--color-ink-3); font-size: 9px; }
.list-context small { font-size: 9px; }
.state-tip { min-height: 230px; padding: 35px 20px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.state-icon { width: 52px; height: 52px; display: grid; place-items: center; border-radius: 50%; background: var(--color-paper); color: var(--color-primary); }
.state-tip h3 { margin: 13px 0 5px; font-family: var(--font-serif); font-size: 16px; }
.state-tip p { max-width: 270px; margin: 0; color: var(--color-ink-3); font-size: 11px; line-height: 1.7; }
.state-tip button { min-height: 38px; margin-top: 16px; padding: 0 14px; display: flex; align-items: center; gap: 6px; border-radius: 10px; background: var(--color-ink); color: white; font-size: 11px; cursor: pointer; }
.card-skeletons { display: flex; flex-direction: column; gap: 10px; }
.card-skeleton { height: 112px; padding: 14px; display: flex; gap: 12px; border: 1px solid var(--color-line); border-radius: 17px; }
.card-skeleton > i { width: 65px; height: 65px; border-radius: 14px; background: #eee9e0; }
.card-skeleton > span { flex: 1; padding-top: 5px; }
.card-skeleton b { display: block; height: 10px; margin-bottom: 10px; border-radius: 5px; background: #eee9e0; }
.card-skeleton b:nth-child(2) { width: 75%; }
.card-skeleton b:nth-child(3) { width: 90%; }
.card-skeleton > i, .card-skeleton b { background-image: linear-gradient(100deg,#eee9e0 20%,#f8f5ef 45%,#eee9e0 70%); background-size: 200% 100%; animation: skeleton 1.3s infinite; }
@keyframes skeleton { to { background-position-x: -200%; } }
.dish-warning { padding: 9px; border-radius: 8px; background: #f5eddd; color: #80652f; text-align: center; font-size: 10px; }
.list-end { display: flex; align-items: center; justify-content: center; gap: 10px; padding: 15px 0 7px; color: #b3aa9c; font-family: var(--font-serif); font-size: 9px; letter-spacing: 1px; }
.list-end span { width: 25px; height: 1px; background: var(--color-line); }
.toast { position: absolute; z-index: 100; left: 50%; top: 155px; max-width: calc(100% - 40px); padding: 10px 15px; border-radius: 999px; background: rgba(31,29,26,.92); color: white; box-shadow: 0 6px 20px rgba(0,0,0,.15); font-size: 11px; line-height: 1.4; text-align: center; opacity: 0; pointer-events: none; transform: translate(-50%,-7px); transition: opacity .2s,transform .2s; }
.toast--show { opacity: 1; transform: translate(-50%,0); }
.is-navigating .toast { top: 95px; }
@media (min-width: 960px) {
  .home-top { top: 24px; left: 28px; right: auto; width: 396px; padding: 0; gap: 10px; background: none; }
  .brand { height: 32px; padding: 0 3px; }
  .brand h1 { font-size: 19px; }
  .brand-seal { width: 32px; height: 32px; }
  .brand-campus { padding: 5px 8px; border-radius: 999px; background: rgba(255,255,255,.75); }
  .search-bar { height: 49px; border-radius: 15px; }
  .chips { padding-bottom: 0; }
  .chip { height: 28px; }
  .map-caption { top: 27px; right: 28px; align-items: flex-end; gap: 7px; }
  .map-caption > span:last-child { display: block; }
  .map-mode { padding: 5px 9px; font-size: 9px; }
  .fab { left: 446px; bottom: 28px !important; opacity: 1 !important; pointer-events: auto !important; }
  .locate { right: 28px; bottom: 28px !important; opacity: 1 !important; pointer-events: auto !important; }
  .toast { top: 30px; }
}
@media (prefers-reduced-motion: reduce) {
  .fab, .locate, .toast { transition: none; }
  .spinning, .card-skeleton > i, .card-skeleton b { animation: none; }
}
</style>
