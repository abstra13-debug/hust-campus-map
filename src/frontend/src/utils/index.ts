/** 不依赖地图、不依赖接口的通用纯函数。 */

export interface DebouncedFunction<T extends (...args: any[]) => void> {
  (...args: Parameters<T>): void
  cancel: () => void
}

export function debounce<T extends (...args: any[]) => void>(
  fn: T,
  wait = 150,
): DebouncedFunction<T> {
  let timer: number | undefined
  const wrapped = (...args: Parameters<T>) => {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => fn(...args), wait)
  }
  wrapped.cancel = () => window.clearTimeout(timer)
  return wrapped
}

/** GCJ-02 坐标之间的直线距离（米）。 */
export function distanceMeters(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number,
): number {
  const radius = 6371000
  const rad = Math.PI / 180
  const dLat = (bLat - aLat) * rad
  const dLng = (bLng - aLng) * rad
  const value =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2
  return Math.round(2 * radius * Math.asin(Math.sqrt(value)))
}

export function formatDistance(meters?: number | null): string {
  if (meters === undefined || meters === null || !Number.isFinite(meters)) return ''
  if (meters < 1000) return `${Math.max(1, Math.round(meters))} m`
  return `${(meters / 1000).toFixed(meters >= 10000 ? 0 : 1)} km`
}

export function formatDuration(seconds?: number | null): string {
  if (seconds === undefined || seconds === null || !Number.isFinite(seconds)) return ''
  return `${Math.max(1, Math.round(seconds / 60))} 分钟`
}

export const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value))

/** iOS Safari 兼容团队约定的 "2026-12-07 14:30:00" 时间格式。 */
export function parseTime(value?: string): Date | null {
  if (!value) return null
  const date = new Date(value.replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? null : date
}
