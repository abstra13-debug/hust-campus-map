<script setup lang="ts">
/**
 * 校园地图双模式组件。
 * - 有可用高德 JS API 2.0：真实地图、真实 Walking 路线。
 * - 无 Key / 加载失败：可拖动缩放的校园 SVG 示意图，而非错误占位页。
 * 所有经纬度入参、返回值和路线点统一为 [lng, lat]。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type { Place } from '../types'
import {
  CAMPUS_BOUNDS,
  FOCUS_SPAN_METERS,
  NEARBY_SPAN_METERS,
  PIN_CHAR,
  createAmapAdapter,
  isAmapConfigured,
} from './amap'
import type { ActivityPin, LngLat, RouteResult } from './amap'

const props = withDefaults(
  defineProps<{
    /** 当前筛选后实际显示标记的地点。 */
    places: Place[]
    activeId: string | null
    /** 未被底部抽屉遮住的地图像素高度。 */
    visibleHeight: number
    userLocation: LngLat | null
    /** 可选：视野计数池；不传则使用 places，不影响实际显示标记。 */
    countPlaces?: Place[]
    /** 活动图层（阶段 5）：已匹配到地点的活动，空数组表示图层关闭。 */
    activities?: ActivityPin[]
  }>(),
  { activeId: null, userLocation: null, countPlaces: undefined, activities: () => [] },
)

const emit = defineEmits<{
  select: [id: string]
  blank: []
  viewport: [ids: string[]]
  mode: [mode: 'amap' | 'fallback']
  activity: [id: string]
}>()

type MapMode = 'amap' | 'fallback'

const rootEl = ref<HTMLElement | null>(null)
const amapEl = ref<HTMLElement | null>(null)
const fallbackEl = ref<HTMLElement | null>(null)
const mode = ref<MapMode>('fallback')
const routePath = ref<LngLat[]>([])
const currentLocation = ref<LngLat | null>(
  props.userLocation ? [props.userLocation[0], props.userLocation[1]] : null,
)
const localVisibleHeight = ref(Number.isFinite(props.visibleHeight) ? Math.max(0, props.visibleHeight) : 0)
const isDragging = ref(false)
/** 示意图模式下的定位扫描动画开关 */
const scanning = ref(false)
const adapter = createAmapAdapter()

const WORLD_WIDTH = 1200
const WORLD_HEIGHT = 840
const size = reactive({ width: 0, height: 0 })
const camera = reactive({ x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2, zoom: 1 })

let disposed = false
let loadVersion = 0
let routeVersion = 0
let viewportTimer: number | undefined
let cameraTween: number | undefined
let scanTimer: number | undefined
let resizeObserver: ResizeObserver | null = null
let cameraInitialised = false
let pendingFocus: Place | null = null
let announcedMode: MapMode | null = null
let ignoreBlankUntil = 0
let drag: {
  pointerId: number
  startX: number
  startY: number
  cameraX: number
  cameraY: number
  moved: boolean
} | null = null

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function effectiveVisibleHeight(): number {
  if (!size.height) return localVisibleHeight.value
  return clamp(localVisibleHeight.value, 0, size.height)
}

const baseScale = computed(() => {
  if (!size.width || !size.height) return 1
  return Math.max(size.width / WORLD_WIDTH, size.height / WORLD_HEIGHT)
})

const currentScale = computed(() => Math.max(0.01, baseScale.value * camera.zoom))
const labelSize = computed(() => 14 / currentScale.value)
const smallLabelSize = computed(() => 11 / currentScale.value)

function worldPoint(position: LngLat): { x: number; y: number } {
  const lngSpan = CAMPUS_BOUNDS.ne[0] - CAMPUS_BOUNDS.sw[0]
  const latSpan = CAMPUS_BOUNDS.ne[1] - CAMPUS_BOUNDS.sw[1]
  return {
    x: ((position[0] - CAMPUS_BOUNDS.sw[0]) / lngSpan) * WORLD_WIDTH,
    y: ((CAMPUS_BOUNDS.ne[1] - position[1]) / latSpan) * WORLD_HEIGHT,
  }
}

function screenPoint(position: LngLat): { x: number; y: number } {
  const point = worldPoint(position)
  return {
    x: size.width / 2 + (point.x - camera.x) * currentScale.value,
    y: size.height / 2 + (point.y - camera.y) * currentScale.value,
  }
}

const worldTransform = computed(() => {
  const scale = currentScale.value
  return `translate(${size.width / 2} ${size.height / 2}) scale(${scale}) translate(${-camera.x} ${-camera.y})`
})

const projectedPins = computed(() =>
  props.places
    .map((place) => ({ place, point: screenPoint([place.lng, place.lat]) }))
    .filter(
      ({ point }) =>
        point.x >= -48 &&
        point.x <= size.width + 48 &&
        point.y >= -52 &&
        point.y <= size.height + 48,
    ),
)

const projectedUserLocation = computed(() =>
  currentLocation.value ? screenPoint(currentLocation.value) : null,
)

/** 活动图层在示意图模式下的投影（真实地图走 amap adapter 的 Marker） */
const projectedActivities = computed(() =>
  (props.activities ?? [])
    .map((item) => ({ item, point: screenPoint([item.lng, item.lat]) }))
    .filter(
      ({ point }) =>
        point.x >= -48 &&
        point.x <= size.width + 48 &&
        point.y >= -52 &&
        point.y <= size.height + 48,
    ),
)

const routeLinePoints = computed(() =>
  routePath.value
    .map((position) => {
      const point = worldPoint(position)
      return `${point.x},${point.y}`
    })
    .join(' '),
)

const routeEndpoints = computed(() => {
  if (routePath.value.length < 2) return []
  const first = worldPoint(routePath.value[0])
  const last = worldPoint(routePath.value[routePath.value.length - 1])
  return [
    { ...first, kind: 'start', text: '起' },
    { ...last, kind: 'end', text: '终' },
  ]
})

const controlsStyle = computed(() => {
  const obscured = Math.max(0, size.height - effectiveVisibleHeight())
  const bottom = size.height ? clamp(obscured + 12, 12, Math.max(12, size.height - 56)) : 12
  return { bottom: `${bottom}px` }
})

function announceMode(value: MapMode): void {
  mode.value = value
  if (announcedMode !== value) {
    announcedMode = value
    emit('mode', value)
  }
}

function scheduleViewport(): void {
  if (disposed) return
  window.clearTimeout(viewportTimer)
  viewportTimer = window.setTimeout(() => {
    if (disposed) return
    const pool = props.countPlaces ?? props.places
    const height = effectiveVisibleHeight()
    const ids =
      mode.value === 'amap' && adapter.isReady()
        ? adapter.visiblePlaces(pool, height).map((place) => place.id)
        : pool
            .filter((place) => {
              const point = screenPoint([place.lng, place.lat])
              return point.x >= 0 && point.x <= size.width && point.y >= 0 && point.y <= height
            })
            .map((place) => place.id)
    emit('viewport', ids)
  }, 150)
}

function renderRealMarkers(): void {
  if (mode.value !== 'amap' || !adapter.isReady()) return
  adapter.renderMarkers(props.places, {
    activeId: props.activeId,
    onSelect: (id) => emit('select', id),
  })
  // 活动图层跟着一起重画：真实地图用金色 Marker，示意图模式用下面的 HTML 标记
  adapter.renderActivityMarkers(props.activities ?? [], {
    onSelect: (id) => emit('activity', id),
  })
}

function setVisibleHeight(px: number): void {
  const next = Number.isFinite(px) ? Math.max(0, px) : 0
  if (next === localVisibleHeight.value) return
  localVisibleHeight.value = next
  adapter.setVisibleHeight(next)
  scheduleViewport()
}

function clampCamera(): void {
  // 允许越过校园边缘少量拖动，外围仍有道路与绿地，不会露出白屏。
  camera.x = clamp(camera.x, -120, WORLD_WIDTH + 120)
  camera.y = clamp(camera.y, -120, WORLD_HEIGHT + 120)
}

function fitZoom(): number {
  if (!size.width || !size.height) return 1
  const height = effectiveVisibleHeight() || size.height
  const fitScale = Math.min(size.width / WORLD_WIDTH, height / WORLD_HEIGHT)
  return clamp(fitScale / baseScale.value, 0.15, 1)
}

function resetFallbackView(): void {
  cancelCameraTween()
  const desiredY = effectiveVisibleHeight() > 0 ? effectiveVisibleHeight() / 2 : size.height / 2
  camera.zoom = fitZoom()
  camera.x = WORLD_WIDTH / 2
  camera.y = WORLD_HEIGHT / 2 - (desiredY - size.height / 2) / currentScale.value
  clampCamera()
}

/** 示意图模式：校园范围换算成每个世界单位多少米（北纬 30.5 附近 1 经度约 96 km） */
function metersPerWorldUnit(): number {
  const lngSpan = CAMPUS_BOUNDS.ne[0] - CAMPUS_BOUNDS.sw[0]
  return (lngSpan * 96000) / WORLD_WIDTH
}

/** 视野宽度约 spanMeters 时对应的 camera.zoom */
function zoomForSpan(spanMeters: number): number {
  if (!size.width) return camera.zoom
  const targetScale = size.width / (spanMeters / metersPerWorldUnit())
  return clamp(targetScale / baseScale.value, fitZoom(), 4.5)
}

function cancelCameraTween(): void {
  if (cameraTween !== undefined) {
    window.cancelAnimationFrame(cameraTween)
    cameraTween = undefined
  }
}

/** 用 620ms 缓出曲线把相机推过去；用户一拖动或缩放就立刻让出控制权 */
function animateCameraTo(target: { x: number; y: number; zoom: number }, duration = 620): void {
  cancelCameraTween()
  const reduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced || duration <= 0) {
    camera.x = target.x
    camera.y = target.y
    camera.zoom = target.zoom
    clampCamera()
    scheduleViewport()
    return
  }
  const from = { x: camera.x, y: camera.y, zoom: camera.zoom }
  const start = performance.now()
  const step = (now: number) => {
    const progress = Math.min(1, (now - start) / duration)
    const eased = 1 - Math.pow(1 - progress, 3)
    camera.x = from.x + (target.x - from.x) * eased
    camera.y = from.y + (target.y - from.y) * eased
    camera.zoom = from.zoom + (target.zoom - from.zoom) * eased
    if (progress < 1) {
      cameraTween = window.requestAnimationFrame(step)
    } else {
      cameraTween = undefined
      clampCamera()
      scheduleViewport()
    }
  }
  cameraTween = window.requestAnimationFrame(step)
}

/** 把地点放到可见区域中心，并把视野缩到约 spanMeters 宽（带动画） */
function focusFallbackTo(position: LngLat, spanMeters: number): void {
  const point = worldPoint(position)
  const visibleHeight = effectiveVisibleHeight()
  const desiredY = visibleHeight > 0 ? visibleHeight / 2 : size.height / 2
  const zoom = Math.max(camera.zoom, zoomForSpan(spanMeters))
  const scale = Math.max(0.01, baseScale.value * zoom)
  animateCameraTo({
    x: point.x,
    y: point.y - (desiredY - size.height / 2) / scale,
    zoom,
  })
}

/** 定位成功后在定位点播一次雷达扫描 */
function startScan(): void {
  window.clearTimeout(scanTimer)
  scanning.value = false
  // 下一帧再打开，保证原地重复定位时动画能重播
  void nextTick(() => {
    scanning.value = true
    scanTimer = window.setTimeout(() => {
      scanning.value = false
    }, 2600)
  })
}

function fitFallbackRoute(path: LngLat[]): void {
  if (path.length < 2 || !size.width || !size.height) return
  // 路线规划可能紧跟在定位之后（起点选「我的位置」），先掐掉定位的镜头动画，否则它会把路线视野覆盖掉。
  cancelCameraTween()
  const points = path.map(worldPoint)
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const visibleHeight = effectiveVisibleHeight() || size.height
  const availableWidth = Math.max(80, size.width - 112)
  const availableHeight = Math.max(80, visibleHeight - 112)
  const fitScale = Math.min(
    availableWidth / Math.max(1, maxX - minX),
    availableHeight / Math.max(1, maxY - minY),
  )
  camera.zoom = clamp(fitScale / baseScale.value, Math.min(0.35, fitZoom()), 4.5)
  camera.x = (minX + maxX) / 2
  camera.y = (minY + maxY) / 2 - (visibleHeight / 2 - size.height / 2) / currentScale.value
  clampCamera()
}

function panToPlace(place: Place): void {
  pendingFocus = place
  if (mode.value === 'amap' && adapter.isReady()) {
    adapter.panToPlace(place, effectiveVisibleHeight())
    pendingFocus = null
  } else {
    focusFallbackTo([place.lng, place.lat], FOCUS_SPAN_METERS)
  }
  scheduleViewport()
}

function zoomFallbackAt(nextZoom: number, clientX?: number, clientY?: number): void {
  const element = fallbackEl.value
  if (!element || !size.width || !size.height) return
  const rect = element.getBoundingClientRect()
  const visibleHeight = effectiveVisibleHeight()
  const localX = clientX == null ? size.width / 2 : clientX - rect.left
  const localY = clientY == null ? (visibleHeight || size.height) / 2 : clientY - rect.top
  const oldScale = currentScale.value
  const anchorWorldX = camera.x + (localX - size.width / 2) / oldScale
  const anchorWorldY = camera.y + (localY - size.height / 2) / oldScale
  const minimum = Math.min(0.35, fitZoom())
  camera.zoom = clamp(nextZoom, minimum, 4.5)
  camera.x = anchorWorldX - (localX - size.width / 2) / currentScale.value
  camera.y = anchorWorldY - (localY - size.height / 2) / currentScale.value
  clampCamera()
  scheduleViewport()
}

function zoomIn(): void {
  if (mode.value === 'amap' && adapter.isReady()) {
    adapter.zoomIn()
    scheduleViewport()
  } else {
    cancelCameraTween()
    zoomFallbackAt(camera.zoom * 1.35)
  }
}

function zoomOut(): void {
  if (mode.value === 'amap' && adapter.isReady()) {
    adapter.zoomOut()
    scheduleViewport()
  } else {
    cancelCameraTween()
    zoomFallbackAt(camera.zoom / 1.35)
  }
}

function resetView(): void {
  pendingFocus = null
  cancelCameraTween()
  if (mode.value === 'amap' && adapter.isReady()) {
    adapter.resetView(effectiveVisibleHeight())
  } else {
    resetFallbackView()
  }
  scheduleViewport()
}

async function locate(): Promise<LngLat> {
  // 只在主 agent 或用户显式调用时执行，不在 mounted/watch 中自动请求权限。
  const position = await adapter.locate()
  if (disposed) return position
  currentLocation.value = [position[0], position[1]]
  if (mode.value === 'amap' && adapter.isReady()) {
    adapter.setUserLocation(position, { scan: true })
    adapter.panToCoordinate(position, effectiveVisibleHeight(), NEARBY_SPAN_METERS)
  } else {
    focusFallbackTo(position, NEARBY_SPAN_METERS)
    startScan()
  }
  scheduleViewport()
  return [position[0], position[1]]
}

async function planRoute(start: LngLat, end: LngLat): Promise<RouteResult> {
  const version = ++routeVersion
  // 无 SDK、Walking 插件失败或无路线时，adapter 会返回并绘制起终点降级线。
  const result = await adapter.planRoute(start, end)
  if (version === routeVersion && !disposed) {
    routePath.value = result.path.map((point) => [point[0], point[1]])
    if (mode.value === 'fallback') fitFallbackRoute(result.path)
    scheduleViewport()
  }
  return result
}

function clearRoute(): void {
  routeVersion++
  routePath.value = []
  adapter.clearRoute()
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0 || event.isPrimary === false || mode.value !== 'fallback') return
  cancelCameraTween()
  drag = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    cameraX: camera.x,
    cameraY: camera.y,
    moved: false,
  }
  isDragging.value = true
  const target = event.currentTarget as HTMLElement
  target.setPointerCapture?.(event.pointerId)
}

function onPointerMove(event: PointerEvent): void {
  if (!drag || drag.pointerId !== event.pointerId) return
  const dx = event.clientX - drag.startX
  const dy = event.clientY - drag.startY
  if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true
  camera.x = drag.cameraX - dx / currentScale.value
  camera.y = drag.cameraY - dy / currentScale.value
  clampCamera()
  if (drag.moved) event.preventDefault()
}

function finishPointer(event: PointerEvent): void {
  if (!drag || drag.pointerId !== event.pointerId) return
  if (drag.moved) {
    ignoreBlankUntil = Date.now() + 300
    scheduleViewport()
  }
  const target = event.currentTarget as HTMLElement
  if (target.hasPointerCapture?.(event.pointerId)) target.releasePointerCapture(event.pointerId)
  drag = null
  isDragging.value = false
}

function onFallbackBlank(): void {
  if (Date.now() < ignoreBlankUntil) return
  emit('blank')
}

function onWheel(event: WheelEvent): void {
  cancelCameraTween()
  const factor = Math.exp(-event.deltaY * 0.0015)
  zoomFallbackAt(camera.zoom * factor, event.clientX, event.clientY)
}

function measure(): void {
  const element = rootEl.value
  if (!element || disposed) return
  const rect = element.getBoundingClientRect()
  const width = Math.max(0, Math.round(rect.width))
  const height = Math.max(0, Math.round(rect.height))
  const changed = width !== size.width || height !== size.height
  size.width = width
  size.height = height
  if (!cameraInitialised && width && height) {
    cameraInitialised = true
    resetFallbackView()
  } else {
    clampCamera()
  }
  if (changed) {
    adapter.resize()
    scheduleViewport()
  }
}

watch(
  () => props.places,
  () => {
    renderRealMarkers()
    scheduleViewport()
  },
  { deep: true },
)

watch(
  () => props.activeId,
  () => renderRealMarkers(),
)

watch(
  () => props.activities,
  () => renderRealMarkers(),
  { deep: true },
)

watch(
  () => props.countPlaces,
  () => scheduleViewport(),
  { deep: true },
)

watch(
  () => props.visibleHeight,
  (height) => setVisibleHeight(height),
)

watch(
  () => props.userLocation,
  (position) => {
    currentLocation.value = position ? [position[0], position[1]] : null
    if (mode.value === 'amap' && adapter.isReady()) adapter.setUserLocation(position)
  },
)

onMounted(async () => {
  adapter.onViewportChanged(scheduleViewport)
  adapter.onBlank(() => emit('blank'))
  adapter.setVisibleHeight(localVisibleHeight.value)
  await nextTick()
  measure()

  if (typeof ResizeObserver !== 'undefined' && rootEl.value) {
    resizeObserver = new ResizeObserver(measure)
    resizeObserver.observe(rootEl.value)
  } else {
    window.addEventListener('resize', measure)
  }

  // 先交付可操作示意图；高德就绪后再无白屏切换。
  announceMode('fallback')
  scheduleViewport()
  if (!isAmapConfigured() || !amapEl.value) return

  const version = ++loadVersion
  try {
    await adapter.init(amapEl.value)
    if (disposed || version !== loadVersion || !amapEl.value) return
    adapter.setVisibleHeight(effectiveVisibleHeight())
    announceMode('amap')
    renderRealMarkers()
    adapter.setUserLocation(currentLocation.value)
    if (routePath.value.length >= 2) adapter.renderRoute(routePath.value)
    if (pendingFocus) {
      adapter.panToPlace(pendingFocus, effectiveVisibleHeight())
      pendingFocus = null
    }
    await nextTick()
    adapter.resize()
    scheduleViewport()
  } catch {
    if (disposed || version !== loadVersion) return
    announceMode('fallback')
    await nextTick()
    resetFallbackView()
    scheduleViewport()
  }
})

onBeforeUnmount(() => {
  disposed = true
  loadVersion++
  routeVersion++
  window.clearTimeout(viewportTimer)
  window.clearTimeout(scanTimer)
  cancelCameraTween()
  resizeObserver?.disconnect()
  window.removeEventListener('resize', measure)
  adapter.destroy()
})

defineExpose({
  panToPlace,
  setVisibleHeight,
  locate,
  planRoute,
  clearRoute,
  resetView,
})
</script>

<template>
  <div
    ref="rootEl"
    class="campus-map"
    :class="`campus-map--${mode}`"
    aria-label="华中科技大学校园地图"
  >
    <!-- 初始化时也保留完整尺寸，但由示意图覆盖，避免 SDK display:none 测量为 0。 -->
    <div
      ref="amapEl"
      class="campus-map__amap"
      :aria-hidden="mode !== 'amap'"
      aria-label="高德校园地图"
    ></div>

    <div
      v-if="mode === 'fallback'"
      ref="fallbackEl"
      class="campus-map__fallback"
      :class="{ 'campus-map__fallback--dragging': isDragging }"
      role="region"
      aria-label="校园示意地图，可拖动、使用滚轮或按钮缩放"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="finishPointer"
      @pointercancel="finishPointer"
      @click="onFallbackBlank"
      @wheel.prevent="onWheel"
    >
      <svg
        class="campus-map__drawing"
        :viewBox="`0 0 ${Math.max(1, size.width)} ${Math.max(1, size.height)}`"
        :aria-hidden="true"
      >
        <rect width="100%" height="100%" class="map-paper" />
        <g :transform="worldTransform">
          <!-- 外围也绘制地面与道路，缩小和拖动时不会出现空白错误页。 -->
          <rect x="-1400" y="-1100" width="4000" height="3100" class="map-paper" />
          <rect x="0" y="0" width="1200" height="840" rx="34" class="campus-ground" />

          <g class="green-areas">
            <path d="M710 12H1180V238Q1070 275 948 218T710 178Z" />
            <path d="M424 245Q535 190 676 258L705 430Q575 475 450 420T424 245Z" />
            <path d="M20 512Q164 460 298 542L280 825H20Z" />
            <path d="M915 548Q1075 492 1190 545V828H970Z" />
            <path d="M-100 40Q120 -40 260 68L210 250Q48 290 -120 214Z" />
          </g>
          <g class="woodland">
            <circle cx="1020" cy="116" r="74" />
            <circle cx="1100" cy="152" r="54" />
            <circle cx="946" cy="154" r="48" />
            <circle cx="534" cy="322" r="44" />
            <circle cx="610" cy="344" r="51" />
            <circle cx="168" cy="648" r="82" />
          </g>

          <!-- 道路双层描边：纸色路肩 + 浅棕路面 + 中心线。 -->
          <g class="roads roads--major">
            <path d="M-260 354C120 328 350 340 610 356S1100 350 1460 320" />
            <path d="M632 -180C620 120 652 408 640 1040" />
            <path d="M278 -120C294 168 352 466 390 1000" />
            <path d="M900 -120C904 190 898 442 962 1000" />
            <path d="M-160 628C190 602 420 616 698 628S1090 654 1360 620" />
          </g>
          <g class="roads roads--minor">
            <path d="M82 162C310 204 500 174 716 198S1020 252 1160 238" />
            <path d="M118 486C316 454 472 490 596 480S894 448 1080 478" />
            <path d="M482 34C468 176 486 318 474 514S448 730 474 870" />
            <path d="M754 208C806 322 786 452 802 568S822 740 806 862" />
          </g>
          <g class="road-centers">
            <path d="M-260 354C120 328 350 340 610 356S1100 350 1460 320" />
            <path d="M632 -180C620 120 652 408 640 1040" />
            <path d="M278 -120C294 168 352 466 390 1000" />
            <path d="M900 -120C904 190 898 442 962 1000" />
          </g>

          <g class="buildings">
            <g transform="translate(448 366)">
              <rect width="116" height="64" rx="5" />
              <path d="M12 13H104M12 25H104M24 0V64M92 0V64" />
            </g>
            <g transform="translate(742 398)">
              <rect width="136" height="58" rx="4" />
              <path d="M18 0V58M45 0V58M72 0V58M99 0V58" />
            </g>
            <g transform="translate(314 510)">
              <rect width="104" height="72" rx="4" />
              <path d="M14 18H90M14 36H90M14 54H90" />
            </g>
            <g transform="translate(326 184)">
              <rect width="118" height="54" rx="5" />
              <path d="M20 0V54M42 0V54M64 0V54M86 0V54" />
            </g>
            <g transform="translate(814 260)">
              <rect width="122" height="54" rx="5" />
              <path d="M12 15H110M12 34H110" />
            </g>
            <g transform="translate(584 510)">
              <rect width="88" height="56" rx="12" />
              <path d="M18 12H70V44H18Z" />
            </g>
            <g transform="translate(430 570)">
              <rect width="82" height="54" rx="6" />
              <path d="M14 14H68M14 28H68M14 42H68" />
            </g>
            <g transform="translate(686 734)">
              <rect width="90" height="40" rx="4" />
              <path d="M45 0V40" />
            </g>
          </g>

          <g
            class="building-labels"
            :font-size="labelSize"
            text-anchor="middle"
          >
            <text x="506" y="454">图书馆</text>
            <text x="810" y="482">东九教学楼</text>
            <text x="366" y="604">西十二教学楼</text>
            <text x="385" y="164">韵苑学生公寓</text>
            <text x="875" y="244">东一生活区</text>
            <text x="628" y="590">喻园餐厅</text>
            <text x="470" y="650">集贤楼</text>
            <text x="730" y="804">南一门</text>
          </g>
          <g
            class="map-annotations"
            :font-size="smallLabelSize"
            text-anchor="middle"
          >
            <text x="1028" y="78">喻家山</text>
            <text x="574" y="290">青年园</text>
            <text x="188" y="776">西区绿地</text>
            <text x="562" y="334" transform="rotate(3 562 334)">梧桐大道</text>
            <text x="662" y="684" transform="rotate(90 662 684)">校园中路</text>
            <text x="926" y="514" transform="rotate(84 926 514)">东区步道</text>
          </g>

          <rect
            x="8"
            y="8"
            width="1184"
            height="824"
            rx="28"
            class="campus-boundary"
          />

          <g v-if="routePath.length >= 2" class="fallback-route">
            <polyline :points="routeLinePoints" class="fallback-route__halo" />
            <polyline :points="routeLinePoints" class="fallback-route__line" />
            <g
              v-for="endpoint in routeEndpoints"
              :key="endpoint.kind"
              class="fallback-route__endpoint"
              :class="`fallback-route__endpoint--${endpoint.kind}`"
            >
              <circle
                :cx="endpoint.x"
                :cy="endpoint.y"
                :r="12 / currentScale"
              />
              <text
                :x="endpoint.x"
                :y="endpoint.y"
                :font-size="11 / currentScale"
                text-anchor="middle"
                dominant-baseline="central"
              >{{ endpoint.text }}</text>
            </g>
          </g>
        </g>
      </svg>

      <div class="campus-map__pin-layer">
        <button
          v-for="{ item, point } in projectedActivities"
          :key="`activity-${item.id}`"
          type="button"
          class="pin pin--activity"
          :style="{ left: `${point.x}px`, top: `${point.y}px`, transform: 'translate(-50%, -100%)' }"
          :data-activity-id="item.id"
          :aria-label="`查看活动：${item.title}`"
          :title="item.title"
          @pointerdown.stop
          @mousedown.stop
          @dblclick.stop
          @click.stop="emit('activity', item.id)"
        >
          <b aria-hidden="true">活</b>
          <i aria-hidden="true"></i>
        </button>
        <button
          v-for="{ place, point } in projectedPins"
          :key="place.id"
          type="button"
          class="pin"
          :class="[`pin--${place.category}`, { 'pin--on': place.id === activeId }]"
          :style="{
            left: `${point.x}px`,
            top: `${point.y}px`,
            transform: `translate(-50%, -100%)${place.id === activeId ? ' scale(1.2)' : ''}`,
          }"
          :data-place-id="place.id"
          :aria-label="`查看${place.name}`"
          :title="place.name"
          @pointerdown.stop
          @mousedown.stop
          @dblclick.stop
          @click.stop="emit('select', place.id)"
        >
          <b aria-hidden="true">{{ PIN_CHAR[place.category] }}</b>
          <i aria-hidden="true"></i>
          <span class="pin__label">{{ place.name }}</span>
        </button>
        <div
          v-if="projectedUserLocation"
          class="campus-map-user-location campus-map__user"
          :class="{ 'is-scanning': scanning }"
          :style="{
            left: `${projectedUserLocation.x}px`,
            top: `${projectedUserLocation.y}px`,
          }"
          role="img"
          aria-label="我的位置"
        >
          <span class="campus-map-user-location__radar" aria-hidden="true"></span>
        </div>
      </div>

      <div class="campus-map__badge" aria-hidden="true">
        <span>HUST</span>
        <strong>校园示意图</strong>
        <i>N ↑</i>
      </div>
    </div>

    <div
      class="campus-map__controls"
      :style="controlsStyle"
      aria-label="地图缩放控件"
      @pointerdown.stop
      @click.stop
    >
      <button type="button" aria-label="放大地图" title="放大" @click.stop="zoomIn">
        <span aria-hidden="true">＋</span>
      </button>
      <button type="button" aria-label="缩小地图" title="缩小" @click.stop="zoomOut">
        <span aria-hidden="true">−</span>
      </button>
      <button type="button" aria-label="重置校园视野" title="重置视野" @click.stop="resetView">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <path d="M4 9V4h5M20 15v5h-5M5 4l4 4M19 20l-4-4M20 9V4h-5M4 15v5h5M19 4l-4 4M5 20l4-4" />
        </svg>
      </button>
    </div>

    <span class="campus-map__sr-only" aria-live="polite">
      {{ mode === 'amap' ? '已显示高德校园地图' : '已显示可交互校园示意图' }}
    </span>
  </div>
</template>

<style scoped>
.campus-map {
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  isolation: isolate;
  background: #eee9dc;
  color: #1f1d1a;
}

.campus-map__amap,
.campus-map__fallback {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.campus-map__amap {
  z-index: 1;
}

.campus-map--fallback .campus-map__amap {
  pointer-events: none;
}

.campus-map__fallback {
  z-index: 2;
  overflow: hidden;
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}

.campus-map__fallback--dragging {
  cursor: grabbing;
}

.campus-map__drawing {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.map-paper {
  fill: #eee9dc;
}

.campus-ground {
  fill: #f7f2e6;
  stroke: #d7cbb5;
  stroke-width: 2;
}

.green-areas {
  fill: #d8dfc5;
  stroke: #b7c49e;
  stroke-width: 2;
}

.woodland {
  fill: #bccba8;
  opacity: 0.72;
}

.roads {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.roads path,
.road-centers path {
  vector-effect: non-scaling-stroke;
}

.roads--major {
  stroke: #fffdf7;
  stroke-width: 24;
}

.roads--minor {
  stroke: #e8dfcf;
  stroke-width: 10;
}

.road-centers {
  fill: none;
  stroke: #d6c8b3;
  stroke-width: 1;
  stroke-dasharray: 7 8;
  opacity: 0.9;
}

.buildings rect {
  fill: #efe2ca;
  stroke: #9b8468;
  stroke-width: 2;
  filter: drop-shadow(3px 5px 0 rgba(105, 84, 57, 0.1));
}

.buildings path {
  fill: none;
  stroke: #c1a88b;
  stroke-width: 1.4;
}

.building-labels {
  fill: #473e32;
  font-family: "Noto Serif SC", "Source Han Serif SC", "Songti SC", serif;
  font-weight: 600;
  paint-order: stroke;
  stroke: rgba(247, 242, 230, 0.92);
  stroke-width: 3px;
  stroke-linejoin: round;
}

.map-annotations {
  fill: #58654c;
  font-family: "Noto Serif SC", "Songti SC", serif;
  letter-spacing: 1px;
  paint-order: stroke;
  stroke: rgba(247, 242, 230, 0.86);
  stroke-width: 3px;
}

.campus-boundary {
  fill: none;
  stroke: rgba(126, 92, 62, 0.36);
  stroke-width: 1.5;
  stroke-dasharray: 8 7;
  vector-effect: non-scaling-stroke;
  pointer-events: none;
}

.fallback-route {
  pointer-events: none;
}

.fallback-route__halo,
.fallback-route__line {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;
}

.fallback-route__halo {
  stroke: rgba(255, 255, 255, 0.92);
  stroke-width: 9;
}

.fallback-route__line {
  stroke: #a3232b;
  stroke-width: 5;
}

.fallback-route__endpoint circle {
  fill: #a3232b;
  stroke: #fff;
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}

.fallback-route__endpoint--start circle {
  fill: #2f5d50;
}

.fallback-route__endpoint text {
  fill: #fff;
  font-family: sans-serif;
  font-weight: 700;
}

.campus-map__pin-layer {
  position: absolute;
  inset: 0;
  overflow: visible;
  pointer-events: none;
}

.campus-map__pin-layer .pin {
  pointer-events: auto;
}

.campus-map__user {
  position: absolute;
  z-index: 7;
  transform: translate(-50%, -50%);
}

.campus-map__badge {
  position: absolute;
  left: 12px;
  top: 12px;
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 30px;
  padding: 6px 9px;
  border: 1px solid rgba(151, 129, 99, 0.3);
  border-radius: 8px;
  background: rgba(255, 253, 248, 0.88);
  box-shadow: 0 3px 12px rgba(65, 48, 30, 0.08);
  backdrop-filter: blur(6px);
  pointer-events: none;
}

.campus-map__badge span {
  color: #a3232b;
  font-family: Georgia, serif;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 1px;
}

.campus-map__badge strong {
  font-family: "Noto Serif SC", "Songti SC", serif;
  font-size: 11px;
  font-weight: 600;
}

.campus-map__badge i {
  padding-left: 7px;
  border-left: 1px solid #ded4c2;
  color: #6b655c;
  font-size: 10px;
  font-style: normal;
}

.campus-map__controls {
  position: absolute;
  right: 72px;
  z-index: 10;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid rgba(151, 129, 99, 0.3);
  border-radius: 12px;
  background: rgba(255, 253, 248, 0.95);
  box-shadow: 0 5px 18px rgba(65, 48, 30, 0.14);
  transition: bottom 180ms ease-out;
}

.campus-map__controls button {
  width: 44px;
  height: 44px;
  min-width: 44px;
  min-height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #51483c;
  cursor: pointer;
  touch-action: manipulation;
}

.campus-map__controls button + button {
  border-top: 1px solid #e6ddce;
}

.campus-map__controls button:hover {
  background: #f3ecdf;
  color: #a3232b;
}

.campus-map__controls button:active {
  background: #eadfcd;
}

.campus-map__controls button:focus-visible {
  position: relative;
  z-index: 1;
  outline: 3px solid #2f80ed;
  outline-offset: -3px;
}

.campus-map__controls button span {
  font-size: 22px;
  line-height: 1;
}

.campus-map__sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 520px) {
  .campus-map__badge {
    left: 10px;
    top: 10px;
  }

  .campus-map__controls {
    right: 72px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .campus-map__controls {
    transition: none;
  }
}
</style>
