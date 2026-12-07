/**
 * 高德地图封装（阶段 0）
 *
 * 三条硬规则（来自《前端设计执行计划 v2》§4）：
 *   1. SDK 实例只活在这个文件里，页面/组件不直接 new AMap.*
 *   2. 地图限制在校园范围内（setLimitBounds），缩放上下限定死
 *   3. Key 没配 / 脚本加载失败都不能白屏：initMap 会 reject，
 *      由 MapHome 显示占位提示，列表和面板照常工作
 *
 * 待办（Key 到位后实测，见执行计划 §6「Day-1 必须实测的 4 件事」）：
 *   · CAMPUS 边界和 CENTER 是占位值，要按真实校园范围微调
 *   · 用教学楼→食堂跑一次步行规划，看路线是否合理（阶段 3）
 */
import type { Category, Place } from '../types'

/** 校园边界（GCJ-02，占位值：拿到 Key 后按实测微调） */
const CAMPUS = {
  sw: [114.393, 30.492] as [number, number],
  ne: [114.448, 30.536] as [number, number],
}
/** 地图中心：主校区中部（占位值） */
const CENTER: [number, number] = [114.4135, 30.5125]
/** 缩放范围：下限 = 全校刚好可见，上限 = 街道级（交互规格 §7） */
const ZOOM_RANGE: [number, number] = [13, 19]

/** 标记上的字：类别一眼可辨 */
export const PIN_CHAR: Record<Category, string> = {
  cafe: '咖',
  canteen: '食',
  spot: '景',
}

let AMapNS: any = null
let map: any = null
let markers: any[] = []

const env = (import.meta as any).env ?? {}
const KEY: string = env.VITE_AMAP_KEY || ''
const SECURITY_CODE: string = env.VITE_AMAP_SECURITY_CODE || ''

/** Key 是否已配置（没配时 MapHome 直接走占位层，不发请求） */
export const isAmapConfigured = (): boolean => Boolean(KEY)

/** 注入 SDK 脚本；重复调用复用同一个全局命名空间 */
function loadSDK(): Promise<any> {
  const existed = (window as any).AMap
  if (existed) return Promise.resolve(existed)
  return new Promise((resolve, reject) => {
    // 2.0 必须配安全密钥，否则地图白屏（执行计划 §6）
    if (SECURITY_CODE) (window as any)._AMapSecurityConfig = { securityJsCode: SECURITY_CODE }
    const script = document.createElement('script')
    script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(KEY)}`
    script.async = true
    script.onload = () => {
      const ns = (window as any).AMap
      if (ns) resolve(ns)
      else reject(new Error('AMAP_GLOBAL_MISSING'))
    }
    script.onerror = () => reject(new Error('AMAP_SCRIPT_FAILED'))
    document.head.appendChild(script)
  })
}

/** 初始化地图：容器、中心、缩放上下限、校园边界 */
export async function initMap(el: HTMLElement): Promise<void> {
  AMapNS = await loadSDK()
  map = new AMapNS.Map(el, {
    zoom: 14.5,
    center: CENTER,
    zooms: ZOOM_RANGE,
    dragEnable: true,
    zoomEnable: true,
  })
  map.setLimitBounds(new AMapNS.Bounds(CAMPUS.sw, CAMPUS.ne))
}

/** 注册视野变化回调（拖动结束 / 缩放结束）。调用方自己负责防抖 */
export function onViewportChanged(cb: () => void): void {
  if (!map) return
  map.on('moveend', cb)
  map.on('zoomend', cb)
}

/**
 * 重建全部标记（交互规格 §8：筛选时重建，而不是改 class）。
 * 数据驱动：传什么画什么，不做任何业务判断。
 */
export function renderMarkers(
  places: Place[],
  opts: { activeId: string | null; onSelect: (id: string) => void },
): void {
  if (!map || !AMapNS) return
  if (markers.length) {
    map.remove(markers)
    markers = []
  }
  for (const p of places) {
    const el = document.createElement('div')
    el.className = `pin pin--${p.category}${p.id === opts.activeId ? ' pin--on' : ''}`
    el.innerHTML = `<b>${PIN_CHAR[p.category]}</b><i></i>`
    // 点击要 stopPropagation，否则冒泡到地图会被当成「点空白」（交互规格 §8）
    el.addEventListener('click', (e) => {
      e.stopPropagation()
      opts.onSelect(p.id)
    })
    const marker = new AMapNS.Marker({
      position: [p.lng, p.lat],
      content: el,
      anchor: 'bottom-center',
      zIndex: p.id === opts.activeId ? 120 : 110,
    })
    markers.push(marker)
  }
  map.add(markers)
}

/** 选中后平移，让标记落进可见区（精确的像素补偿留到阶段 1） */
export function panToPlace(p: Place): void {
  map?.panTo([p.lng, p.lat])
}

/**
 * 「视野内」筛选（类别行计数的口径，交互规格 §10.3）。
 * 用像素坐标判断：可见高度 = 地图高度 - 面板高度，四周留 24px 余量。
 */
export function visiblePlaces(places: Place[], visibleHeightPx: number): Place[] {
  if (!map) return places
  const size = map.getSize()
  const limitY = Math.min(size.getHeight(), visibleHeightPx + 24)
  return places.filter((p) => {
    const px = map.lngLatToContainer([p.lng, p.lat])
    return (
      px.getX() > -24 &&
      px.getX() < size.getWidth() + 24 &&
      px.getY() > -24 &&
      px.getY() < limitY + 24
    )
  })
}

/** 页面卸载时销毁地图实例，避免监听器泄漏 */
export function destroyMap(): void {
  markers = []
  map?.destroy?.()
  map = null
}
