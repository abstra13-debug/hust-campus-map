/**
 * 校园地图后端：零依赖的 Node HTTP 服务。
 *
 * 数据来自 data/*.json（产品维护），返回外壳和字段名按《接口规范》：
 *   { code, message, data }，code 0 成功；字段一律 snake_case。
 *
 * 启动：node server.mjs（或 pnpm start），默认端口 3000，可用 PORT 覆盖。
 */
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = resolve(here, 'data')
const PORT = Number(process.env.PORT || 3000)
const CATEGORIES = new Set(['cafe', 'canteen', 'spot'])
const RANGES = new Set(['today', 'week'])

const ok = (data) => ({ code: 0, message: 'ok', data })
const fail = (code, message) => ({ code, message, data: null })

async function loadData(name) {
  const raw = await readFile(resolve(DATA_DIR, name), 'utf8')
  const parsed = JSON.parse(raw)
  return Array.isArray(parsed?.data) ? parsed.data : []
}

const [places, dishes, activities] = await Promise.all([
  loadData('places.json'),
  loadData('dishes.json'),
  loadData('activities.json'),
])

const placeById = new Map(places.map((place) => [place.id, place]))

/** 特色菜排前面；同组内按推荐次数从高到低，没有推荐次数的保持采集顺序 */
function sortDishes(list) {
  return list
    .map((dish, index) => ({ dish, index }))
    .sort((a, b) => {
      if (a.dish.is_signature !== b.dish.is_signature) return a.dish.is_signature ? -1 : 1
      const left = Number.isFinite(a.dish.recommend_count) ? a.dish.recommend_count : -1
      const right = Number.isFinite(b.dish.recommend_count) ? b.dish.recommend_count : -1
      if (left !== right) return right - left
      return a.index - b.index
    })
    .map((entry) => entry.dish)
}

function parseTime(value) {
  if (typeof value !== 'string' || !value) return null
  const date = new Date(value.replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? null : date
}

function formatLocal(date) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

const publishedAt = (item) => parseTime(item.publish_time)?.getTime() ?? 0

/**
 * 活动是演示数据，发布日期写死，放几天「今天」就空了。
 * 这里按发布时间重排成「最新一条 40 分钟前，之后每 2 小时一条」，保证任何一天打开都有活动。
 * 换成真实数据源后删掉这段。
 */
function freshen(list) {
  const ranked = [...list].sort((a, b) => publishedAt(b) - publishedAt(a))
  const newest = Date.now() - 40 * 60 * 1000
  const step = 2 * 3600 * 1000
  return list.map((item) => {
    const rank = Math.max(0, ranked.findIndex((entry) => entry.id === item.id))
    return { ...item, publish_time: formatLocal(new Date(newest - rank * step)) }
  })
}

function inRange(item, range) {
  const published = parseTime(item.publish_time)
  if (!published) return false
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const from = range === 'today' ? todayStart : todayStart - 6 * 24 * 3600 * 1000
  return published.getTime() >= from
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

function send(res, status, body) {
  res.writeHead(status, {
    ...CORS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

const server = createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS)
    res.end()
    return
  }
  if (req.method !== 'GET') {
    send(res, 405, fail(40001, '只支持 GET'))
    return
  }

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
  const path = url.pathname.replace(/\/+$/, '') || '/'

  try {
    if (path === '/api/health') {
      send(res, 200, ok({ status: 'ok' }))
      return
    }

    if (path === '/api/places') {
      const category = url.searchParams.get('category')
      if (category && !CATEGORIES.has(category)) {
        send(res, 200, fail(40001, 'category 只能是 cafe、canteen 或 spot'))
        return
      }
      send(res, 200, ok(category ? places.filter((place) => place.category === category) : places))
      return
    }

    const placeMatch = path.match(/^\/api\/places\/([^/]+)$/)
    if (placeMatch) {
      const place = placeById.get(decodeURIComponent(placeMatch[1]))
      if (!place) {
        send(res, 200, fail(40401, '没有找到这个地点'))
        return
      }
      send(res, 200, ok(place))
      return
    }

    const dishMatch = path.match(/^\/api\/canteens\/([^/]+)\/dishes$/)
    if (dishMatch) {
      const id = decodeURIComponent(dishMatch[1])
      if (!placeById.has(id)) {
        send(res, 200, fail(40401, '没有找到这个食堂'))
        return
      }
      send(res, 200, ok(sortDishes(dishes.filter((dish) => dish.canteen_id === id))))
      return
    }

    if (path === '/api/activities') {
      const range = url.searchParams.get('range')
      if (range && !RANGES.has(range)) {
        send(res, 200, fail(40001, 'range 只能是 today 或 week'))
        return
      }
      const list = freshen(activities)
      const filtered = range ? list.filter((item) => inRange(item, range)) : list
      send(res, 200, ok([...filtered].sort((a, b) => publishedAt(b) - publishedAt(a))))
      return
    }

    send(res, 404, fail(40401, '接口不存在'))
  } catch (error) {
    console.error('[api] 未处理的错误：', error)
    send(res, 500, fail(50001, '服务出错了，稍后再试'))
  }
})

server.listen(PORT, () => {
  console.log(`[api] 已启动 http://localhost:${PORT}`)
  console.log(`[api] 地点 ${places.length}，菜品 ${dishes.length}，活动 ${activities.length}`)
})
