/**
 * 地点接口。页面只调这里的函数，不直接 fetch（目录结构规则 2）。
 * 对应《接口规范》：GET /api/places
 */
import { USE_MOCK, apiGet } from './request'
import type { ApiResp, Place } from '../types'
import mockPlaces from '../mock/places.json'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * 地点列表。
 * 后端没就绪时 VITE_USE_MOCK=true 走本地 JSON（src/mock/places.json，格式与接口完全一致）。
 * 注意：mock 里的坐标是占位值，上线前必须换成产品同学用高德采集的真实坐标。
 */
export async function getPlaces(): Promise<Place[]> {
  if (USE_MOCK) {
    await sleep(120) // 故意走一遍 loading 态，避免骨架屏一闪而过看不出问题
    return (mockPlaces as unknown as ApiResp<Place[]>).data ?? []
  }
  return apiGet<Place[]>('/api/places')
}
