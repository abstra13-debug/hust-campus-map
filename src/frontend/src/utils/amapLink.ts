/**
 * 高德 URI API：把「起点 → 终点」带到高德地图里做真正的步行导航。
 *
 * 为什么用它：导航的实时定位、语音、离线路线交给高德，我们只负责"决定去哪"。
 * 约定：
 *   1. 坐标必须是 **GCJ-02**（我们地图用的就是高德坐标，直接传，不要转换）
 *   2. `callnative=1` 会优先唤起高德 App；没装 App 时自动落到网页版
 *   3. 网页版地址是 https，iOS/Android 浏览器都能打开
 * 参考：高德 URI API 文档 https://lbs.amap.com/api/uri-api/guide/travel/route
 */

export interface NavPoint {
  lng: number
  lat: number
  /** 可选，显示在高德的起终点名称 */
  name?: string
}

function formatPoint(point: NavPoint): string {
  const base = `${point.lng},${point.lat}`
  // 名称里有中文和括号，必须单独编码；经纬度不要编码
  return point.name ? `${base},${encodeURIComponent(point.name)}` : base
}

/** 生成步行导航链接（mode=walk） */
export function buildAmapWalkingUrl(from: NavPoint, to: NavPoint): string {
  const params = [
    `from=${formatPoint(from)}`,
    `to=${formatPoint(to)}`,
    'mode=walk',
    'policy=1', // 1 = 速度优先，校园内够用
    'src=hust-campus-map',
    'coordinate=gaode', // 明确告诉高德：传进来的是 GCJ-02
    'callnative=1', // 先试 App，失败会落到网页版
  ]
  return `https://uri.amap.com/navigation?${params.join('&')}`
}

/** 在浏览器里打开链接（用新标签，不打断当前页面） */
export function openUrl(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer')
}

/** 直接打开高德导航，返回生成的链接（便于日志/测试） */
export function openAmapNavigation(from: NavPoint, to: NavPoint): string {
  const url = buildAmapWalkingUrl(from, to)
  openUrl(url)
  return url
}
