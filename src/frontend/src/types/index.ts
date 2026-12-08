/**
 * 数据类型 —— 字段名严格照《校园地图-接口规范》第 2 节。
 * 规则：
 *   1. 一律 snake_case，不做驼峰转换（规范原话："不要用驼峰"）
 *   2. 没有值的字段，接口**不返回这个键**，所以这里全部可空
 *   3. 时间一律字符串 "2026-12-07 14:30:00"（不是 ISO），解析用 parseTime()
 */

/** 地点类别：咖啡馆 / 食堂 / 打卡点 */
export type Category = 'cafe' | 'canteen' | 'spot'

/** 地点（食堂也是地点，category 为 canteen） */
export interface Place {
  id: string
  name: string
  category: Category
  lat: number
  lng: number
  intro?: string
  tags?: string[]
  hours?: string
  image?: string
  /** 仅食堂：楼层说明，如 "1-3 层" */
  floors?: string
}

/** 菜品（直接挂在食堂下，没有窗口这一层） */
export interface Dish {
  id: string
  canteen_id: string
  name: string
  price: number
  reason?: string
  recommend_count?: number
  /** 是否特色菜；地图卡片只显示特色菜 */
  is_signature: boolean
}

/** 活动（来自冰岩平台，不存库，只缓存） */
export interface Activity {
  id: string
  title: string
  content: string
  media?: string[]
  publish_time: string
  publisher: string
  /** 从正文里抽取到的地点名 */
  location?: string
  /** 匹配到的地点 id；匹配不到不返回 */
  place_id?: string
}

export type NavigationOrigin = 'location' | 'south-gate' | 'east-gate' | 'library'

export type TargetType = 'place' | 'dish'

/** 点评 */
export interface Review {
  id: string
  target_type: TargetType
  target_id: string
  rating: number        // 1-5
  content?: string
  author: string
  created_at: string
}

/** 收藏 */
export interface Favorite {
  id: string
  target_type: TargetType
  target_id: string
  created_at: string
}

/** GET /api/reviews 的返回 data */
export interface ReviewList {
  average: number
  count: number
  items: Review[]
}

/** POST /api/ai/ask 的返回 data */
export interface AskResult {
  answer: string
  places: Array<Pick<Place, 'id' | 'name'>>
}

/**
 * 所有接口的统一外壳（规范 §1.2）：
 *   code 0 成功，非 0 失败；message 直接给用户看；data 没数据时为 null
 */
export interface ApiResp<T> {
  code: number
  message: string
  data: T | null
}

/** 业务错误码 → 用户能看懂的话（规范 §4） */
export const ERROR_TEXT: Record<number, string> = {
  40001: '请求参数有误',
  40401: '没有找到这个地点',
  40901: '已经收藏过了',
  42901: '请求太频繁，等一下再试',
  50001: '服务出错了，稍后再试',
  50301: '数据暂时拿不到',
}
