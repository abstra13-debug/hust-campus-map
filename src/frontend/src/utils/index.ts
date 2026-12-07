/**
 * 通用小工具。放这里的都是「不依赖地图、不依赖接口」的纯函数。
 */

/** 防抖：本地搜索输入、类别计数刷新（150ms）等场景用 */
export function debounce<T extends (...args: never[]) => void>(
  fn: T,
  wait = 150,
): (...args: Parameters<T>) => void {
  let timer: number | undefined
  return (...args: Parameters<T>) => {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => fn(...args), wait)
  }
}

/**
 * 两个经纬度的直线距离（米）。
 * 前提：两点坐标系必须一致（校园数据统一 GCJ-02，见《接口规范》）。
 * 阶段 1 卡片上显示「距你 X 米」时用它；没有定位权限就不调用。
 */
export function distanceMeters(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number,
): number {
  const R = 6371000
  const rad = Math.PI / 180
  const dLat = (bLat - aLat) * rad
  const dLng = (bLng - aLng) * rad
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2
  return Math.round(2 * R * Math.asin(Math.sqrt(s)))
}

/** 数值夹取 */
export const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v))
