/**
 * 高德 JS API 2.0 的唯一入口。
 *
 * 组件只跟 AmapAdapter 交互，不直接访问 window.AMap 或 new AMap.*。
 * 所有公开坐标均为 [lng, lat]，校园业务数据使用 GCJ-02。
 */
import type { Category, Place } from '../types'
import './map.css'

export type LngLat = [number, number]

export interface RouteResult {
  distance: number
  duration: number
  path: LngLat[]
  is_fallback: boolean
}

/**
 * 主校区范围（含东校区/韵苑/光谷一侧，留约 300–500 m 边距）；
 * 同时也用于降级示意图的经纬度投影。
 * 旧值只有 1.6×1.55 km，导致往东拖被 setLimitBounds 挡住，看不到东边校区。
 */
export const CAMPUS_BOUNDS = {
  sw: [114.39, 30.492] as LngLat,
  ne: [114.45, 30.54] as LngLat,
}

export const CAMPUS_CENTER: LngLat = [114.42, 30.516]
/** 默认缩放：一屏基本能看到整个主校区 */
export const DEFAULT_ZOOM = 13.9
/** 下限 13 级：约 7 km 宽，足够容纳整个校园；上限 19 级看到街道 */
const ZOOM_RANGE: [number, number] = [13, 19]
/** 选中地点后把视野缩到约 1.2 km 宽；定位后约 1.5 km */
export const FOCUS_SPAN_METERS = 1200
export const NEARBY_SPAN_METERS = 1500
const WALKING_SPEED = 1.3 // 米/秒，仅用于降级路线的步行时间估算

export const PIN_CHAR: Record<Category, string> = {
  cafe: '咖',
  canteen: '食',
  spot: '景',
}

// 高德没有随项目安装类型包，以下私有类型只描述运行时适配层。
// eslint 与 TS 均允许显式 any；所有 any 都留在 map/ 内。
type AmapNS = any
type AmapInstance = any
type AmapOverlay = any

interface MarkerOptions {
  activeId: string | null
  onSelect: (id: string) => void
}

/** 活动图层上的一个点：来自冰岩动态，已匹配到地图上的地点 */
export interface ActivityPin {
  id: string
  lng: number
  lat: number
  title: string
}

export interface AmapAdapter {
  init(el: HTMLElement): Promise<void>
  isReady(): boolean
  onViewportChanged(cb: () => void): () => void
  onBlank(cb: () => void): () => void
  renderMarkers(places: Place[], opts: MarkerOptions): void
  /** 活动图层：单独一套金色标记，和地点标记互不干扰 */
  renderActivityMarkers(pins: ActivityPin[], opts: { onSelect: (id: string) => void }): void
  clearActivityMarkers(): void
  panToPlace(place: Place, visibleHeight?: number): void
  /** spanMeters 给了就同时把视野缩到约这么宽（带动画），只放大不缩小 */
  panToCoordinate(position: LngLat, visibleHeight?: number, spanMeters?: number): void
  visiblePlaces(places: Place[], visibleHeightPx: number): Place[]
  setVisibleHeight(px: number): void
  /** scan 为 true 时在定位点上播一次雷达扫描动画 */
  setUserLocation(position: LngLat | null, opts?: { scan?: boolean }): void
  locate(): Promise<LngLat>
  planRoute(start: LngLat, end: LngLat): Promise<RouteResult>
  renderRoute(path: LngLat[]): void
  clearRoute(): void
  resetView(visibleHeight?: number): void
  zoomIn(): void
  zoomOut(): void
  resize(): void
  destroy(): void
}

const KEY = (import.meta.env.VITE_AMAP_KEY || '').trim()
const SECURITY_CODE = (import.meta.env.VITE_AMAP_SECURITY_CODE || '').trim()

/** 没 Key 时不发任何高德网络请求，调用方直接使用校园示意图。 */
export const isAmapConfigured = (): boolean => KEY.length > 0

let sdkPromise: Promise<AmapNS> | null = null
const SCRIPT_ID = 'hust-amap-jsapi-v2'

function loadSDK(): Promise<AmapNS> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('AMAP_BROWSER_ONLY'))
  }
  if (!isAmapConfigured()) return Promise.reject(new Error('AMAP_KEY_MISSING'))

  const existed = (window as unknown as { AMap?: AmapNS }).AMap
  if (existed?.Map) return Promise.resolve(existed)
  if (sdkPromise) return sdkPromise

  sdkPromise = new Promise<AmapNS>((resolve, reject) => {
    if (SECURITY_CODE) {
      const target = window as unknown as { _AMapSecurityConfig?: Record<string, string> }
      target._AMapSecurityConfig = {
        ...target._AMapSecurityConfig,
        securityJsCode: SECURITY_CODE,
      }
    }

    let script = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null
    let ownedScript = false
    if (!script) {
      script = document.createElement('script')
      script.id = SCRIPT_ID
      script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(KEY)}`
      script.async = true
      script.defer = true
      ownedScript = true
    }

    let settled = false
    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      fn()
    }
    const timer = window.setTimeout(() => {
      finish(() => {
        sdkPromise = null
        if (ownedScript) script?.remove()
        reject(new Error('AMAP_SCRIPT_TIMEOUT'))
      })
    }, 15000)

    script.addEventListener('load', () => {
      finish(() => {
        const ns = (window as unknown as { AMap?: AmapNS }).AMap
        if (ns?.Map) resolve(ns)
        else {
          sdkPromise = null
          reject(new Error('AMAP_GLOBAL_MISSING'))
        }
      })
    })
    script.addEventListener('error', () => {
      finish(() => {
        sdkPromise = null
        if (ownedScript) script?.remove()
        reject(new Error('AMAP_SCRIPT_FAILED'))
      })
    })
    if (ownedScript) document.head.appendChild(script)
  })

  return sdkPromise
}

function loadPlugin(ns: AmapNS, name: 'Walking' | 'Geolocation'): Promise<void> {
  if (ns[name]) return Promise.resolve()
  return new Promise((resolve, reject) => {
    let settled = false
    const timer = window.setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error(`AMAP_${name.toUpperCase()}_TIMEOUT`))
    }, 12000)
    try {
      ns.plugin(`AMap.${name}`, () => {
        if (settled) return
        settled = true
        window.clearTimeout(timer)
        if (ns[name]) resolve()
        else reject(new Error(`AMAP_${name.toUpperCase()}_MISSING`))
      })
    } catch (error) {
      settled = true
      window.clearTimeout(timer)
      reject(error instanceof Error ? error : new Error(`AMAP_${name.toUpperCase()}_FAILED`))
    }
  })
}

function asLngLat(value: any): LngLat | null {
  if (Array.isArray(value) && value.length >= 2) {
    const lng = Number(value[0])
    const lat = Number(value[1])
    return Number.isFinite(lng) && Number.isFinite(lat) ? [lng, lat] : null
  }
  if (value && typeof value.getLng === 'function' && typeof value.getLat === 'function') {
    const lng = Number(value.getLng())
    const lat = Number(value.getLat())
    return Number.isFinite(lng) && Number.isFinite(lat) ? [lng, lat] : null
  }
  if (value && 'lng' in value && 'lat' in value) {
    const lng = Number(value.lng)
    const lat = Number(value.lat)
    return Number.isFinite(lng) && Number.isFinite(lat) ? [lng, lat] : null
  }
  return null
}

function validPosition(position: LngLat): boolean {
  return (
    Array.isArray(position) &&
    position.length === 2 &&
    Number.isFinite(position[0]) &&
    Number.isFinite(position[1]) &&
    Math.abs(position[0]) <= 180 &&
    Math.abs(position[1]) <= 90
  )
}

function assertPosition(position: LngLat): void {
  if (!validPosition(position)) throw new Error('INVALID_LNGLAT')
}

function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return DEFAULT_ZOOM
  return Math.max(ZOOM_RANGE[0], Math.min(ZOOM_RANGE[1], zoom))
}

/**
 * Web 墨卡托下，屏幕宽 widthPx 像素正好显示 spanMeters 米时对应的缩放级别。
 * 用来把「选中地点后缩进多少」统一成按屏幕宽度算，手机和桌面得到的视野一致。
 */
function zoomForSpan(widthPx: number, lat: number, spanMeters: number): number {
  const metersPerPixelAtZoom0 = 156543.03392 * Math.cos((lat * Math.PI) / 180)
  if (!Number.isFinite(widthPx) || widthPx <= 0 || spanMeters <= 0) return DEFAULT_ZOOM
  return clampZoom(Math.log2((widthPx * metersPerPixelAtZoom0) / spanMeters))
}

function distanceMeters(a: LngLat, b: LngLat): number {
  const rad = Math.PI / 180
  const dLat = (b[1] - a[1]) * rad
  const dLng = (b[0] - a[0]) * rad
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2
  return Math.round(2 * 6371000 * Math.asin(Math.sqrt(Math.max(0, s))))
}

function fallbackRoute(start: LngLat, end: LngLat): RouteResult {
  const distance = distanceMeters(start, end)
  return {
    distance,
    duration: distance > 0 ? Math.max(1, Math.round(distance / WALKING_SPEED)) : 0,
    path: [
      [start[0], start[1]],
      [end[0], end[1]],
    ],
    is_fallback: true,
  }
}

function browserLocate(): Promise<LngLat> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('GEOLOCATION_UNSUPPORTED'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve([position.coords.longitude, position.coords.latitude]),
      (error) => reject(new Error(`GEOLOCATION_FAILED_${error.code}`)),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    )
  })
}

function numberValue(value: unknown): number {
  const result = Number(value)
  return Number.isFinite(result) ? result : 0
}

export function createAmapAdapter(): AmapAdapter {
  let ns: AmapNS = null
  let map: AmapInstance = null
  let container: HTMLElement | null = null
  let initPromise: Promise<void> | null = null
  let markers: AmapOverlay[] = []
  let activityMarkers: AmapOverlay[] = []
  let routeOverlays: AmapOverlay[] = []
  let userMarker: AmapOverlay | null = null
  let userPosition: LngLat | null = null
  let scanTimer: number | undefined
  let walking: AmapInstance = null
  let routeVersion = 0
  let lifecycleVersion = 0
  let pendingInstance: AmapInstance = null
  let visibleHeight = 0
  let lastMarkerSelection = 0
  const viewportCallbacks = new Set<() => void>()
  const blankCallbacks = new Set<() => void>()

  const emitViewport = () => viewportCallbacks.forEach((cb) => cb())
  const emitBlank = () => {
    // 某些高德版本 Marker 的 DOM 事件与地图 click 都会触发。
    if (Date.now() - lastMarkerSelection > 250) blankCallbacks.forEach((cb) => cb())
  }

  function isReady(): boolean {
    return Boolean(map && ns)
  }

  function removeRouteOverlays(): void {
    if (map && routeOverlays.length) map.remove(routeOverlays)
    routeOverlays = []
  }

  function drawRoute(path: LngLat[]): void {
    removeRouteOverlays()
    if (!map || !ns || path.length < 2) return

    const line = new ns.Polyline({
      path: path.map((point) => [point[0], point[1]]),
      strokeColor: '#A3232B',
      strokeWeight: 5,
      strokeOpacity: 0.9,
      lineJoin: 'round',
      lineCap: 'round',
      zIndex: 90,
      showDir: true,
    })
    routeOverlays.push(line)

    const endpoints: Array<{ position: LngLat; kind: 'start' | 'end'; text: string }> = [
      { position: path[0], kind: 'start', text: '起' },
      { position: path[path.length - 1], kind: 'end', text: '终' },
    ]
    for (const endpoint of endpoints) {
      const el = document.createElement('div')
      el.className = `campus-map-route-endpoint campus-map-route-endpoint--${endpoint.kind}`
      el.textContent = endpoint.text
      el.setAttribute('aria-hidden', 'true')
      const marker = new ns.Marker({
        position: endpoint.position,
        content: el,
        anchor: 'center',
        zIndex: 100,
      })
      routeOverlays.push(marker)
    }
    map.add(routeOverlays)
  }

  function fitRoute(): void {
    if (!map || !routeOverlays.length || typeof map.setFitView !== 'function') return
    const size = map.getSize()
    const height = Number(size?.getHeight?.() ?? size?.height ?? container?.clientHeight ?? 0)
    const bottom = Math.max(48, height - visibleHeight + 48)
    map.setFitView(routeOverlays, false, [48, 48, bottom, 48], 18)
  }

  function init(el: HTMLElement): Promise<void> {
    if (isReady()) {
      map.resize?.()
      return Promise.resolve()
    }
    if (initPromise) return initPromise

    const lifecycle = lifecycleVersion
    const promise = (async () => {
      const loaded = await loadSDK()
      if (lifecycle !== lifecycleVersion) throw new Error('AMAP_INIT_CANCELLED')
      let instance: AmapInstance = null
      try {
        instance = new loaded.Map(el, {
          viewMode: '2D',
          zoom: DEFAULT_ZOOM,
          center: CAMPUS_CENTER,
          zooms: ZOOM_RANGE,
          dragEnable: true,
          zoomEnable: true,
          doubleClickZoom: true,
          showLabel: true,
        })
        pendingInstance = instance
        instance.setLimitBounds(new loaded.Bounds(CAMPUS_BOUNDS.sw, CAMPUS_BOUNDS.ne))
        instance.on('moveend', emitViewport)
        instance.on('zoomend', emitViewport)
        instance.on('click', emitBlank)

        // 脚本成功不等于地图可用：Key/安全密钥错误时保留示意图，直到 complete。
        await new Promise<void>((resolve, reject) => {
          let settled = false
          const finish = (error?: Error) => {
            if (settled) return
            settled = true
            window.clearTimeout(timer)
            if (error) reject(error)
            else resolve()
          }
          const timer = window.setTimeout(() => finish(new Error('AMAP_MAP_TIMEOUT')), 15000)
          instance.on('complete', () => finish())
          instance.on('error', () => finish(new Error('AMAP_MAP_FAILED')))
        })
        if (lifecycle !== lifecycleVersion) throw new Error('AMAP_INIT_CANCELLED')

        ns = loaded
        map = instance
        container = el
        pendingInstance = null
      } catch (error) {
        instance?.destroy?.()
        if (pendingInstance === instance) pendingInstance = null
        throw error
      }
    })()
    initPromise = promise
    // 失败后允许重试；同时给 rejection 挂接处理，避免未挂载时产生未处理拒绝。
    promise.catch(() => {
      if (initPromise === promise) initPromise = null
    })
    return promise
  }

  function onViewportChanged(cb: () => void): () => void {
    viewportCallbacks.add(cb)
    return () => viewportCallbacks.delete(cb)
  }

  function onBlank(cb: () => void): () => void {
    blankCallbacks.add(cb)
    return () => blankCallbacks.delete(cb)
  }

  function renderMarkers(places: Place[], opts: MarkerOptions): void {
    if (!map || !ns) return
    if (markers.length) map.remove(markers)
    markers = []

    for (const place of places) {
      const position: LngLat = [place.lng, place.lat]
      if (!validPosition(position)) continue
      const el = document.createElement('button')
      el.type = 'button'
      el.className = `pin pin--${place.category}${place.id === opts.activeId ? ' pin--on' : ''}`
      el.dataset.placeId = place.id
      el.setAttribute('aria-label', `查看${place.name}`)
      el.title = place.name

      const char = document.createElement('b')
      char.setAttribute('aria-hidden', 'true')
      char.textContent = PIN_CHAR[place.category]
      const stem = document.createElement('i')
      stem.setAttribute('aria-hidden', 'true')
      const label = document.createElement('span')
      label.className = 'pin__label'
      label.textContent = place.name
      el.append(char, stem, label)

      const select = () => {
        lastMarkerSelection = Date.now()
        opts.onSelect(place.id)
      }
      // 必须阻止冒泡，否则一次选点会同时触发 blank。
      el.addEventListener('click', (event) => {
        event.stopPropagation()
        select()
      })
      for (const eventName of ['pointerdown', 'mousedown', 'touchstart', 'dblclick']) {
        el.addEventListener(eventName, (event) => event.stopPropagation())
      }

      const marker = new ns.Marker({
        position,
        content: el,
        anchor: 'bottom-center',
        zIndex: place.id === opts.activeId ? 120 : 110,
        extData: { id: place.id },
      })
      markers.push(marker)
    }
    if (markers.length) map.add(markers)
  }

  /** 活动图层标记：金色方角「活」字，点击打开活动详情 */
  function renderActivityMarkers(pins: ActivityPin[], opts: { onSelect: (id: string) => void }): void {
    if (map && activityMarkers.length) map.remove(activityMarkers)
    activityMarkers = []
    if (!map || !ns) return

    for (const pin of pins) {
      const position: LngLat = [pin.lng, pin.lat]
      if (!validPosition(position)) continue
      const el = document.createElement('button')
      el.type = 'button'
      el.className = 'pin pin--activity'
      el.dataset.activityId = pin.id
      el.title = pin.title
      el.setAttribute('aria-label', `查看活动：${pin.title}`)

      const char = document.createElement('b')
      char.setAttribute('aria-hidden', 'true')
      char.textContent = '活'
      const stem = document.createElement('i')
      stem.setAttribute('aria-hidden', 'true')
      el.append(char, stem)

      el.addEventListener('click', (event) => {
        event.stopPropagation()
        opts.onSelect(pin.id)
      })
      for (const eventName of ['pointerdown', 'mousedown', 'touchstart', 'dblclick']) {
        el.addEventListener(eventName, (event) => event.stopPropagation())
      }

      activityMarkers.push(
        new ns.Marker({
          position,
          content: el,
          anchor: 'bottom-center',
          zIndex: 105,
          extData: { activityId: pin.id },
        }),
      )
    }
    if (activityMarkers.length) map.add(activityMarkers)
  }

  function clearActivityMarkers(): void {
    if (map && activityMarkers.length) map.remove(activityMarkers)
    activityMarkers = []
  }

  function setVisibleHeight(px: number): void {
    visibleHeight = Number.isFinite(px) ? Math.max(0, px) : 0
  }

  function panToCoordinate(position: LngLat, height = visibleHeight, spanMeters?: number): void {
    assertPosition(position)
    if (!map) return
    setVisibleHeight(height)
    const size = map.getSize()
    const width = Number(size?.getWidth?.() ?? size?.width ?? container?.clientWidth ?? 0)
    const fullHeight = Number(size?.getHeight?.() ?? size?.height ?? container?.clientHeight ?? 0)
    const usableHeight = Math.min(fullHeight, Math.max(0, height))
    const offsetPx = usableHeight > 0 && usableHeight < fullHeight ? fullHeight / 2 - usableHeight / 2 : 0

    // 需要缩进时：按目标缩放把抽屉遮挡的那段换算成纬度偏移，一次性带动画平移 + 放大。
    // 不依赖当前像素投影，所以缩放动画过程中不会被抽屉带偏。
    if (spanMeters) {
      const currentZoom = Number(map.getZoom?.() ?? DEFAULT_ZOOM)
      const targetZoom = Math.max(currentZoom, zoomForSpan(width, position[1], spanMeters))
      if (targetZoom > currentZoom + 0.01) {
        const metersPerPixel = (156543.03392 * Math.cos((position[1] * Math.PI) / 180)) / Math.pow(2, targetZoom)
        const center: LngLat = [position[0], position[1] - (offsetPx * metersPerPixel) / 111320]
        if (typeof map.setZoomAndCenter === 'function') map.setZoomAndCenter(targetZoom, center)
        else {
          map.setZoom?.(targetZoom)
          map.setCenter?.(center)
        }
        return
      }
    }

    // 抽屉遮住下半屏时，把地点放到未遮住区域的中心，而非整张地图中心。
    if (offsetPx > 0 && map.containerToLngLat) {
      const point = map.lngLatToContainer(position)
      const px = Number(point?.getX?.() ?? point?.x ?? 0)
      const py = Number(point?.getY?.() ?? point?.y ?? 0)
      const target = map.containerToLngLat([px, py + offsetPx])
      const center = asLngLat(target)
      if (center) {
        map.panTo(center)
        return
      }
    }
    map.panTo(position)
  }

  function panToPlace(place: Place, height = visibleHeight): void {
    panToCoordinate([place.lng, place.lat], height, FOCUS_SPAN_METERS)
  }

  function visiblePlaces(places: Place[], visibleHeightPx: number): Place[] {
    if (!map) return []
    const size = map.getSize()
    const width = Number(size?.getWidth?.() ?? size?.width ?? container?.clientWidth ?? 0)
    const height = Number(size?.getHeight?.() ?? size?.height ?? container?.clientHeight ?? 0)
    const limitY = Math.max(0, Math.min(height, visibleHeightPx))
    return places.filter((place) => {
      const point = map.lngLatToContainer([place.lng, place.lat])
      const x = Number(point?.getX?.() ?? point?.x ?? -1)
      const y = Number(point?.getY?.() ?? point?.y ?? -1)
      return Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= width && y >= 0 && y <= limitY
    })
  }

  function setUserLocation(position: LngLat | null, opts?: { scan?: boolean }): void {
    if (position) assertPosition(position)
    if (!map || !ns) return
    const unchanged =
      Boolean(position) &&
      Boolean(userPosition) &&
      position![0] === userPosition![0] &&
      position![1] === userPosition![1]
    // 位置没变、也不重播扫描时不重建 Marker，否则会把正在播的扫描动画掐掉。
    if (unchanged && !opts?.scan) return
    if (userMarker) {
      map.remove(userMarker)
      userMarker = null
    }
    window.clearTimeout(scanTimer)
    userPosition = position ? [position[0], position[1]] : null
    if (!position) return

    const el = document.createElement('div')
    el.className = 'campus-map-user-location'
    el.setAttribute('aria-label', '我的位置')
    if (opts?.scan) {
      el.classList.add('is-scanning')
      const radar = document.createElement('span')
      radar.className = 'campus-map-user-location__radar'
      radar.setAttribute('aria-hidden', 'true')
      el.append(radar)
      scanTimer = window.setTimeout(() => el.classList.remove('is-scanning'), 2600)
    }
    userMarker = new ns.Marker({
      position,
      content: el,
      anchor: 'center',
      zIndex: 140,
    })
    map.add(userMarker)
  }

  async function locate(): Promise<LngLat> {
    if (!map || !ns) return browserLocate()
    try {
      await loadPlugin(ns, 'Geolocation')
    } catch {
      // SDK 插件加载失败时仍可用浏览器定位；权限拒绝不会再次请求。
      return browserLocate()
    }

    return new Promise<LngLat>((resolve, reject) => {
      const geolocation = new ns.Geolocation({
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
        showButton: false,
        showMarker: false,
        showCircle: false,
        panToLocation: false,
        zoomToAccuracy: false,
      })
      geolocation.getCurrentPosition((status: string, result: any) => {
        const position = status === 'complete' ? asLngLat(result?.position) : null
        if (position) resolve(position)
        else reject(new Error(result?.message || `AMAP_GEOLOCATION_${status || 'FAILED'}`))
      })
    })
  }

  async function planRoute(start: LngLat, end: LngLat): Promise<RouteResult> {
    assertPosition(start)
    assertPosition(end)
    const version = ++routeVersion
    removeRouteOverlays()

    if (!map || !ns) return fallbackRoute(start, end)

    try {
      await loadPlugin(ns, 'Walking')
      if (version !== routeVersion) return fallbackRoute(start, end)
      if (!walking) walking = new ns.Walking({ hideMarkers: true })

      const result = await new Promise<RouteResult>((resolve, reject) => {
        walking.search(start, end, (status: string, value: any) => {
          if (status !== 'complete') {
            reject(new Error(value?.info || `AMAP_WALKING_${status || 'FAILED'}`))
            return
          }
          const route = value?.routes?.[0]
          const path: LngLat[] = []
          for (const step of route?.steps || []) {
            for (const raw of step?.path || []) {
              const point = asLngLat(raw)
              const previous = path[path.length - 1]
              if (point && (!previous || previous[0] !== point[0] || previous[1] !== point[1])) {
                path.push(point)
              }
            }
          }
          if (path.length < 2) {
            reject(new Error('AMAP_WALKING_EMPTY_PATH'))
            return
          }
          const distance = numberValue(route.distance)
          const duration = numberValue(route.duration ?? route.time)
          resolve({
            distance: distance || distanceMeters(start, end),
            duration: duration || Math.max(1, Math.round((distance || distanceMeters(start, end)) / WALKING_SPEED)),
            path,
            is_fallback: false,
          })
        })
      })

      if (version === routeVersion) {
        drawRoute(result.path)
        fitRoute()
      }
      return result
    } catch {
      const result = fallbackRoute(start, end)
      if (version === routeVersion) {
        drawRoute(result.path)
        fitRoute()
      }
      return result
    }
  }

  function renderRoute(path: LngLat[]): void {
    routeVersion++
    if (path.some((point) => !validPosition(point))) throw new Error('INVALID_ROUTE_PATH')
    drawRoute(path.map((point) => [point[0], point[1]]))
  }

  function clearRoute(): void {
    routeVersion++
    removeRouteOverlays()
  }

  function resetView(height = visibleHeight): void {
    if (!map) return
    setVisibleHeight(height)
    if (typeof map.setZoomAndCenter === 'function') map.setZoomAndCenter(DEFAULT_ZOOM, CAMPUS_CENTER)
    else {
      map.setZoom?.(DEFAULT_ZOOM)
      map.setCenter?.(CAMPUS_CENTER)
    }
    // 等待 zoom 的像素投影更新后再补偿抽屉高度。
    window.setTimeout(() => {
      if (map) panToCoordinate(CAMPUS_CENTER, height)
    }, 0)
  }

  function resize(): void {
    map?.resize?.()
  }

  function zoomIn(): void {
    map?.zoomIn?.()
  }

  function zoomOut(): void {
    map?.zoomOut?.()
  }

  function destroy(): void {
    routeVersion++
    lifecycleVersion++
    markers = []
    routeOverlays = []
    userMarker = null
    userPosition = null
    window.clearTimeout(scanTimer)
    walking = null
    viewportCallbacks.clear()
    blankCallbacks.clear()
    pendingInstance?.destroy?.()
    pendingInstance = null
    map?.destroy?.()
    map = null
    ns = null
    container = null
    initPromise = null
  }

  return {
    init,
    isReady,
    onViewportChanged,
    onBlank,
    renderMarkers,
    renderActivityMarkers,
    clearActivityMarkers,
    panToPlace,
    panToCoordinate,
    visiblePlaces,
    setVisibleHeight,
    setUserLocation,
    locate,
    planRoute,
    renderRoute,
    clearRoute,
    resetView,
    zoomIn,
    zoomOut,
    resize,
    destroy,
  }
}
