/**
 * 请求封装 —— 对应《接口规范》§1.2 的统一外壳：
 *   { code, message, data }
 *
 * 页面只调这里导出的函数，不直接 fetch；这样换地址、换 mock 都只改这一个文件。
 * 关键规则：
 *   · HTTP 200 也可能是业务失败，必须看 code
 *   · 任何失败都转成 ApiError，message 可以直接丢给 UI 显示（规范要求"出错时前端直接显示它"）
 *   · 后端没就绪时用 VITE_USE_MOCK=true 走本地 JSON
 */

import type { ApiResp } from '../types'
import { ERROR_TEXT } from '../types'

const env = (import.meta as any).env ?? {}

/**
 * 接口地址。
 * 默认留空 = 走 vite.config.ts 里的 /api 代理（→ http://localhost:3000），开发时不会跨域。
 * 部署到线上时，在 .env 里写完整地址，例如 VITE_API_BASE=https://api.example.com
 */
const BASE: string = env.VITE_API_BASE || ''

/** 本地假数据开关：后端没起来时用 */
export const USE_MOCK: boolean = (env.VITE_USE_MOCK || 'false') === 'true'

/** HTTP 状态码 → 用户能看懂的话（规范 §1.3） */
const HTTP_TEXT: Record<number, string> = {
  400: '请求参数有误',
  404: '接口不存在，检查一下路径',
  500: '服务出错了',
  503: '数据暂时拿不到',
}

export class ApiError extends Error {
  code: number
  constructor(code: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.code = code
  }
}

/**
 * 统一请求。
 * 成功返回 data（已拆壳），失败抛 ApiError。
 */
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(BASE + path, {
      headers: { 'Content-Type': 'application/json' },
      ...init,
    })
  } catch {
    // 断网、后端没起、跨域被拦，都会走到这里
    throw new ApiError(-1, '网络不太行，检查一下连接')
  }

  if (!res.ok) {
    throw new ApiError(res.status, HTTP_TEXT[res.status] || '服务出错了')
  }

  let json: ApiResp<T>
  try {
    json = (await res.json()) as ApiResp<T>
  } catch {
    throw new ApiError(-2, '返回格式不对，找后端看一下')
  }

  if (json.code !== 0) {
    // 优先用规范里的错误码文案，其次用后端给的 message
    throw new ApiError(json.code, ERROR_TEXT[json.code] || json.message || '请求失败')
  }
  return json.data as T
}

export const apiGet = <T>(path: string) => request<T>(path)

export const apiPost = <T>(path: string, body: unknown) =>
  request<T>(path, { method: 'POST', body: JSON.stringify(body) })

export const apiDelete = <T>(path: string) =>
  request<T>(path, { method: 'DELETE' })

/**
 * 时间解析。
 * 接口给的是 "2026-12-07 14:30:00"，iOS Safari 直接 new Date() 会得到 Invalid Date，
 * 必须把空格换成 T 再解析。
 */
export function parseTime(s?: string): Date | null {
  if (!s) return null
  const d = new Date(s.replace(' ', 'T'))
  return Number.isNaN(d.getTime()) ? null : d
}

/** 相对时间："3 分钟前"，用于点评/活动列表 */
export function timeAgo(s?: string): string {
  const d = parseTime(s)
  if (!d) return ''
  const diff = Date.now() - d.getTime()
  const min = Math.floor(diff / 60000)
  if (min < 1) return '刚刚'
  if (min < 60) return `${min} 分钟前`
  const hour = Math.floor(min / 60)
  if (hour < 24) return `${hour} 小时前`
  return `${Math.floor(hour / 24)} 天前`
}
