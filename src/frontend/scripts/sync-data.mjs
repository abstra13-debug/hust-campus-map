/**
 * 把后端/产品维护的真实数据同步到前端 mock 目录。
 *
 * 为什么这么做：地点数据只有一份源头（src/backend/data/），前端不手改、不复制粘贴。
 * dev / build 前自动执行（package.json 的 dev、build 脚本里已经挂上）。
 *
 * 数据来源：src/backend/data/{places,dishes}.json
 * 输出：src/frontend/src/mock/{places,dishes}.json
 *
 * 校验失败会直接退出（exit 1），保证坏数据进不了构建产物。
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const FE = resolve(here, '..')
const SRC = resolve(FE, '../backend/data')
const DEST = resolve(FE, 'src/mock')
const CATEGORIES = new Set(['cafe', 'canteen', 'spot'])
/** 主校区范围（与 map/amap.ts 的 CAMPUS_BOUNDS 保持一致），用于拦明显错误的坐标 */
const BOUNDS = { sw: [114.39, 30.492], ne: [114.45, 30.54] }

const problems = []
const warn = (message) => problems.push(message)
const inCampus = (lng, lat) =>
  lng >= BOUNDS.sw[0] && lng <= BOUNDS.ne[0] && lat >= BOUNDS.sw[1] && lat <= BOUNDS.ne[1]

function unwrap(file, raw) {
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    throw new Error(`${file} 不是合法 JSON：${error.message}`)
  }
  if (!parsed || typeof parsed !== 'object') throw new Error(`${file} 顶层不是对象`)
  if (parsed.code !== 0) throw new Error(`${file} 的 code 不是 0（当前 ${parsed.code}）`)
  if (!Array.isArray(parsed.data)) throw new Error(`${file} 的 data 不是数组`)
  return parsed
}

async function load(file) {
  const path = resolve(SRC, file)
  if (!existsSync(path)) throw new Error(`缺少数据文件：${path}`)
  return unwrap(file, await readFile(path, 'utf8'))
}

const placesFile = await load('places.json')
const dishesFile = await load('dishes.json')

/* ---------- 校验地点 ---------- */
const placeIds = new Set()
for (const [index, place] of placesFile.data.entries()) {
  const at = `places[${index}]`
  if (!place.id) warn(`${at} 缺 id`)
  else if (placeIds.has(place.id)) warn(`${at} id 重复：${place.id}`)
  else placeIds.add(place.id)
  if (!place.name) warn(`${at} 缺 name`)
  if (!CATEGORIES.has(place.category)) warn(`${at} category 非法：${place.category}`)
  if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng)) warn(`${at} 缺经纬度`)
  else if (!inCampus(place.lng, place.lat)) warn(`${at} 坐标超出主校区范围：${place.lng},${place.lat}`)
}

/* ---------- 校验菜品 ---------- */
const dishIds = new Set()
for (const [index, dish] of dishesFile.data.entries()) {
  const at = `dishes[${index}]`
  if (!dish.id) warn(`${at} 缺 id`)
  else if (dishIds.has(dish.id)) warn(`${at} id 重复：${dish.id}`)
  else dishIds.add(dish.id)
  if (!dish.name) warn(`${at} 缺 name`)
  if (!Number.isFinite(dish.price)) warn(`${at} 缺 price`)
  if (typeof dish.is_signature !== 'boolean') warn(`${at} is_signature 不是布尔值`)
  if (dish.canteen_id && !placeIds.has(dish.canteen_id)) warn(`${at} 的 canteen_id 找不到对应地点：${dish.canteen_id}`)
}

/* ---------- 统计 ---------- */
const byCategory = placesFile.data.reduce((acc, place) => {
  acc[place.category] = (acc[place.category] || 0) + 1
  return acc
}, {})
const missingMeta = placesFile.data.filter((place) => !place.intro || !place.hours).length

console.log(
  `[data] 地点 ${placesFile.data.length}（食堂 ${byCategory.canteen || 0} / 咖啡 ${byCategory.cafe || 0} / 打卡点 ${byCategory.spot || 0}），菜品 ${dishesFile.data.length}`,
)
if (missingMeta) console.log(`[data] 提示：${missingMeta} 个地点缺 intro/hours，卡片上这几行会不显示`)

if (problems.length) {
  console.error(`[data] ✗ 数据校验失败 ${problems.length} 项：`)
  for (const message of problems.slice(0, 30)) console.error('  - ' + message)
  if (problems.length > 30) console.error(`  ...还有 ${problems.length - 30} 项`)
  process.exit(1)
}

/* ---------- 写文件 ---------- */
await mkdir(DEST, { recursive: true })
await writeFile(resolve(DEST, 'places.json'), JSON.stringify(placesFile, null, 2) + '\n', 'utf8')
await writeFile(resolve(DEST, 'dishes.json'), JSON.stringify(dishesFile, null, 2) + '\n', 'utf8')
console.log('[data] ✓ 已同步到 src/frontend/src/mock/')
