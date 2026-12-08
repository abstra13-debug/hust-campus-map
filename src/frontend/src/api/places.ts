/**
 * 地点 / 菜品接口。页面只调这里的函数，不直接 fetch（目录结构规则 2）。
 * 路径与字段名严格照《接口规范》；后端没就绪时 VITE_USE_MOCK=true 走本地 JSON，
 * 切真接口只改环境变量，页面代码不动。
 */
import { USE_MOCK, apiGet } from './request'
import type { ApiResp, Dish, Place } from '../types'
import mockPlaces from '../mock/places.json'
import mockDishes from '../mock/dishes.json'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** mock 文件存的是整个 HTTP 响应（{code, message, data}），这里只取 data */
const MOCK_PLACES = (mockPlaces as unknown as ApiResp<Place[]>).data ?? []
const MOCK_DISHES = (mockDishes as unknown as ApiResp<Dish[]>).data ?? []

/**
 * GET /api/places?category=cafe|canteen|spot —— 首页标记与列表用它。
 * 注意：mock 里的坐标是占位值，上线前必须换成产品同学用高德采集的真实坐标。
 */
export async function getPlaces(category?: Place['category']): Promise<Place[]> {
  if (USE_MOCK) {
    await sleep(120) // 故意走一遍 loading 态，避免骨架屏一闪而过看不出问题
    return category ? MOCK_PLACES.filter((p) => p.category === category) : MOCK_PLACES
  }
  return apiGet<Place[]>(category ? `/api/places?category=${category}` : '/api/places')
}

/** GET /api/places/:id —— 详情页（阶段 1） */
export async function getPlace(id: string): Promise<Place> {
  if (USE_MOCK) {
    const hit = MOCK_PLACES.find((p) => p.id === id)
    if (!hit) throw new Error('没有找到这个地点')
    return hit
  }
  return apiGet<Place>(`/api/places/${id}`)
}

/** GET /api/canteens/:id/dishes —— 食堂特色菜（阶段 2），招牌排前面由后端负责 */
export async function getDishes(canteenId: string): Promise<Dish[]> {
  if (USE_MOCK) {
    await sleep(80)
    return MOCK_DISHES.filter((d) => d.canteen_id === canteenId)
  }
  return apiGet<Dish[]>(`/api/canteens/${canteenId}/dishes`)
}

/** 首页卡片和“今天吃什么”共用全量菜品；真实接口不可用时返回已经拿到的部分。 */
export async function getAllDishes(canteenIds: string[]): Promise<Dish[]> {
  const results = await Promise.allSettled(canteenIds.map((id) => getDishes(id)))
  const dishes = results.flatMap((result) => (result.status === 'fulfilled' ? result.value : []))
  if (!dishes.length && canteenIds.length) throw new Error('菜品数据暂时拿不到')
  return dishes
}
