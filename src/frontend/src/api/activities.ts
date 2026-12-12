/**
 * 校园活动接口（阶段 5）。
 * 数据来自冰岩开放平台的热点动态，由后端代理 + 缓存后给前端干净数据：
 *   GET /api/activities?range=today|week
 * 规范要点（《统一提示词》§6.5）：
 *   · 平台动态没有地点字段，`place_id` 是后端从正文匹配出来的；匹配不到就不返回
 *   · 平台挂了返回 503，前端显示"活动暂时拿不到"，但不影响地图和列表
 */
import activitiesMock from '../mock/activities.json'
import type { Activity } from '../types'
import { ApiError, apiGet, parseTime, USE_MOCK } from './request'

export type ActivityRange = 'today' | 'week'

const MOCK_ACTIVITIES = activitiesMock.data as unknown as Activity[]

/** 今天 0 点之后为 today；最近 7 天（含今天）为 week */
function inRange(item: Activity, range: ActivityRange): boolean {
  const published = parseTime(item.publish_time)
  if (!published) return false
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const from = range === 'today' ? todayStart : todayStart - 6 * 24 * 3600 * 1000
  return published.getTime() >= from
}

function formatLocal(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

/**
 * mock 数据里写的是固定日期，放几天后「今天」就空了、演示会显得没活动。
 * 这里按发布时间排序，重新排成「最新一条 = 40 分钟前，之后每 2 小时一条」，
 * 保证任何一天打开：今天有若干条、本周有全部。接真实后端后这段自然不再生效。
 */
function freshen(list: Activity[]): Activity[] {
  const ranked = [...list].sort(
    (a, b) => (parseTime(b.publish_time)?.getTime() ?? 0) - (parseTime(a.publish_time)?.getTime() ?? 0),
  )
  const now = Date.now()
  const newest = now - 40 * 60 * 1000
  const step = 2 * 3600 * 1000
  return list.map((item) => {
    const rank = ranked.findIndex((entry) => entry.id === item.id)
    return { ...item, publish_time: formatLocal(new Date(newest - Math.max(0, rank) * step)) }
  })
}

export async function getActivities(range: ActivityRange = 'week'): Promise<Activity[]> {
  if (USE_MOCK) {
    // 演示"平台挂了"的兜底：在地址后面加 ?activityDown=1
    if (typeof window !== 'undefined' && window.location.search.includes('activityDown=1')) {
      throw new ApiError(50301, '活动暂时拿不到')
    }
    return freshen(MOCK_ACTIVITIES).filter((item) => inRange(item, range)).sort(
      (a, b) => (parseTime(b.publish_time)?.getTime() ?? 0) - (parseTime(a.publish_time)?.getTime() ?? 0),
    )
  }
  return apiGet<Activity[]>(`/api/activities?range=${range}`)
}
