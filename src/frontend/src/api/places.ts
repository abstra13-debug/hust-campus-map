/**
 * 地点 / 菜品接口。
 * 规则（规范 §5）：前端只认《接口规范》里的路径和字段名；
 * 后端没就绪时用 VITE_USE_MOCK=true 走本地 JSON，切真接口只改环境变量。
 */
import placesMock from '../mock/places.json'
import dishesMock from '../mock/dishes.json'
import type { Dish, Place } from '../types'
import { apiGet, USE_MOCK } from './request'

// mock 文件存的是整个 HTTP 响应（{code, message, data}），这里只取 data
const MOCK_PLACES = placesMock.data as unknown as Place[]
const MOCK_DISHES = dishesMock.data as unknown as Dish[]

/** GET /api/places?category=cafe|canteen|spot —— 图层开关用它 */
export async function getPlaces(category?: Place['category']): Promise<Place[]> {
  if (USE_MOCK) {
    return category ? MOCK_PLACES.filter((p) => p.category === category) : MOCK_PLACES
  }
  return apiGet<Place[]>(category ? `/api/places?category=${category}` : '/api/places')
}

/** GET /api/places/:id —— 详情页 */
export async function getPlace(id: string): Promise<Place> {
  if (USE_MOCK) {
    const hit = MOCK_PLACES.find((p) => p.id === id)
    if (!hit) throw new Error('没有找到这个地点')
    return hit
  }
  return apiGet<Place>(`/api/places/${id}`)
}

/** GET /api/canteens/:id/dishes —— 特色菜排前面（排序由后端负责，前端不再排） */
export async function getDishes(canteenId: string): Promise<Dish[]> {
  if (USE_MOCK) return MOCK_DISHES.filter((d) => d.canteen_id === canteenId)
  return apiGet<Dish[]>(`/api/canteens/${canteenId}/dishes`)
}
