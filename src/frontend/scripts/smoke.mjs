/**
 * 无第三方依赖的 Chrome/CDP 冒烟测试。
 * 默认测试 dist 生产包；先执行 pnpm build，再执行 node scripts/smoke.mjs。
 * 也可通过 SMOKE_URL 指定一个已经运行的开发/预览服务。
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, resolve, sep } from 'node:path'

let baseUrl = process.env.SMOKE_URL
const outputDir = resolve('test-results')
const chromeCandidates = [
  process.env.CHROME_BIN,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean)
const chromePath = chromeCandidates.find((path) => existsSync(path))
if (!chromePath) throw new Error('未找到 Chrome；可设置 CHROME_BIN 后重试')
await mkdir(outputDir, { recursive: true })

let server
if (!baseUrl) {
  const distDir = resolve('dist')
  if (!existsSync(join(distDir, 'index.html'))) throw new Error('请先执行 pnpm build')
  const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' }
  server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url || '/', 'http://localhost').pathname)
      const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '')
      const filePath = resolve(distDir, relative)
      if (filePath !== distDir && !filePath.startsWith(distDir + sep)) {
        response.writeHead(403).end()
        return
      }
      try {
        const content = await readFile(filePath)
        response.writeHead(200, { 'Content-Type': mime[extname(filePath)] || 'application/octet-stream' })
        response.end(content)
      } catch {
        // 前端路由回退；带扩展名的资源不存在时仍返回 404。
        if (extname(filePath)) response.writeHead(404).end()
        else {
          const content = await readFile(join(distDir, 'index.html'))
          response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
          response.end(content)
        }
      }
    } catch {
      response.writeHead(400).end()
    }
  })
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
  baseUrl = `http://127.0.0.1:${server.address().port}`
}

const debugPort = 9300 + (process.pid % 300)
const profile = join(tmpdir(), `campus-map-smoke-${process.pid}`)
const chrome = spawn(chromePath, [
  '--headless=new',
  `--remote-debugging-port=${debugPort}`,
  '--remote-allow-origins=*',
  `--user-data-dir=${profile}`,
  '--no-first-run',
  '--disable-gpu',
  '--disable-breakpad',
  '--disable-crashpad',
  '--disable-crash-reporter',
  '--noerrdialogs',
  '--hide-scrollbars',
  '--enable-logging=stderr',
  'about:blank',
], { stdio: ['ignore', 'ignore', 'inherit'] })

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let socket
const pending = new Map()
const browserErrors = []
let commandId = 0

async function waitForHttp(url, timeout = 10000) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    try {
      const response = await fetch(url)
      if (response.ok) return response.json()
    } catch { /* Chrome 仍在启动 */ }
    await sleep(100)
  }
  throw new Error(`等待 ${url} 超时`)
}

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++commandId
    pending.set(id, { resolve, reject })
    socket.send(JSON.stringify({ id, method, params }))
  })
}

async function evaluate(expression) {
  const response = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  })
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.text || '页面脚本执行失败')
  return response.result?.value
}

async function waitFor(expression, timeout = 8000) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (await evaluate(`Boolean(${expression})`)) return
    await sleep(100)
  }
  throw new Error(`等待条件超时：${expression}`)
}

async function click(selector) {
  const ok = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`)
  if (!ok) throw new Error(`找不到可点击元素：${selector}`)
}

async function setSearch(value) {
  await evaluate(`(() => {
    const input = document.querySelector('.search-bar input');
    if (!input) throw new Error('搜索框不存在');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`)
  await sleep(450)
}

async function screenshot(name) {
  const result = await send('Page.captureScreenshot', { format: 'png', fromSurface: true })
  await writeFile(join(outputDir, `${name}.png`), Buffer.from(result.data, 'base64'))
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
  console.log(`✓ ${message}`)
}

try {
  const targets = await waitForHttp(`http://127.0.0.1:${debugPort}/json/list`)
  const target = targets.find((item) => item.type === 'page')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id && pending.has(message.id)) {
      const item = pending.get(message.id)
      pending.delete(message.id)
      if (message.error) item.reject(new Error(message.error.message))
      else item.resolve(message.result)
    }
    if (message.method === 'Runtime.exceptionThrown') {
      browserErrors.push(message.params.exceptionDetails?.exception?.description || message.params.exceptionDetails?.text)
    }
  })
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  // 本组用例专门验证无 SDK 降级；避免本机 .env 中的 Key 造成中途切换。
  await send('Network.setBlockedURLs', { urls: ['https://webapi.amap.com/*'] })

  // 移动端完整主线。
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Page.navigate', { url: baseUrl })
  await waitFor(`document.querySelectorAll('.pcard').length > 0`, 12000)
  await sleep(400)
  assert(await evaluate(`document.querySelectorAll('.pcard').length >= 3`), '移动端加载地点列表')
  // 点卡片正文 = 直接打开详情（不用再点「查看详情」）
  await evaluate(`document.querySelector('.pcard-main')?.click()`)
  await waitFor(`document.querySelector('.detail')`, 8000)
  assert(true, '点卡片直接打开详情')
  await evaluate(`document.querySelector('.detail-nav .round-button')?.click()`)
  await sleep(500)
  assert(!(await evaluate(`Boolean(document.querySelector('.detail'))`)), '详情页可返回地图')
  assert(await evaluate(`document.querySelector('.campus-map--fallback') && document.body.innerText.includes('校园示意模式')`), 'SDK 不可用时保持校园示意模式')
  await screenshot('mobile-home')

  await setSearch('咖啡')
  assert(await evaluate(`document.querySelector('.sheet-count').textContent !== '0 个结果'`), '地点搜索返回咖啡结果')
  // 菜名搜索：从页面上取一道真实招牌菜，搜它应能定位到所属食堂（换数据不用改测试）
  await setSearch('')
  const dishSample = await evaluate(`(() => {
    const card = [...document.querySelectorAll('.pcard--canteen')].find((el) => el.querySelector('.pcard-dishes button'))
    if (!card) return null
    const btn = card.querySelector('.pcard-dishes button')
    const name = btn.textContent.replace(/\\s*¥\\s*\\d+(\\.\\d+)?/g, '').trim()
    const canteen = card.querySelector('.title-serif')?.textContent?.trim() || ''
    return name && canteen ? { name, canteen } : null
  })()`)
  if (dishSample) {
    await setSearch(dishSample.name)
    assert(
      await evaluate(`document.querySelector('.sheet-list').innerText.includes(${JSON.stringify(dishSample.canteen)})`),
      `菜名「${dishSample.name}」能定位到「${dishSample.canteen}」`,
    )
  } else {
    assert(true, '当前数据没有招牌菜数据，跳过菜名搜索')
  }
  await setSearch('不存在的地点xyz')
  assert(await evaluate(`document.querySelector('.state-tip')?.innerText.includes('没找到')`), '无搜索结果有恢复空态')
  await setSearch('')

  await click('.filter-button')
  await waitFor(`document.querySelector('.tag-panel')`)
  const tagCount = await evaluate(`document.querySelectorAll('.tag-options button').length`)
  if (tagCount > 0) {
    const tagName = await evaluate(`document.querySelector('.tag-options button')?.textContent?.trim() || ''`)
    await evaluate(`document.querySelector('.tag-options button')?.click()`)
    await sleep(300)
    assert(await evaluate(`document.querySelector('.sheet-list').innerText.length > 0`), `标签筛选可用（${tagName}）`)
    await evaluate(`document.querySelector('.tag-options button.active')?.click()`)
  } else {
    // 真实数据目前没有 tags 字段，标签面板为空是正常的
    assert(true, '数据暂无标签，筛选面板可打开')
  }
  await click('.filter-button')

  // 阶段 5：活动图层（数据来自冰岩平台，前端用本地 mock）
  await evaluate(`document.querySelector('.activity-toggle')?.click()`)
  await waitFor(`document.querySelector('.activity-panel')`, 8000)
  await waitFor(`document.querySelectorAll('.act-card').length > 0`, 8000)
  assert(await evaluate(`document.querySelectorAll('.act-card').length >= 2`), '活动面板加载出活动')
  assert(await evaluate(`document.querySelectorAll('.pin--activity').length >= 2`), '活动图层在地图上显示标记')
  await screenshot('mobile-activity')
  await evaluate(`([...document.querySelectorAll('.activity-filter button')].find((el) => el.textContent.trim() === '本周'))?.click()`)
  await sleep(600)
  assert(await evaluate(`document.querySelectorAll('.act-card').length >= 5`), '切到「本周」活动条数变多')
  assert(await evaluate(`document.body.innerText.includes('未定位')`), '匹配不到地点的活动进「未定位」')
  await evaluate(`document.querySelector('.activity-top .round')?.click()`)
  await sleep(400)
  assert(!(await evaluate(`Boolean(document.querySelector('.activity-panel'))`)), '活动面板可关闭且图层跟着关掉')

  // 食堂详情：优先点有招牌菜的食堂卡片
  const openedCanteen = await evaluate(`(() => {
    const cards = [...document.querySelectorAll('.pcard--canteen')]
    const rich = cards.find((card) => card.querySelectorAll('.pcard-dishes button').length >= 2) || cards[0]
    if (!rich) return false
    rich.querySelector('.pcard-open')?.click()
    return true
  })()`)
  assert(openedCanteen, '找到食堂卡片')
  await waitFor(`document.querySelector('.detail')`)
  const dishRows = await evaluate(`document.querySelectorAll('.dish-row').length`)
  assert(dishRows >= 1, `食堂详情展示菜品：${dishRows} 道`)
  await screenshot('mobile-canteen-detail')
  await evaluate(`([...document.querySelectorAll('.dish-filters button')].find((el) => el.textContent.includes('10 元以内')))?.click()`)
  await sleep(300)
  assert(
    await evaluate(`[...document.querySelectorAll('.dish-price')].every((el) => Number(el.textContent.replace('¥','')) <= 10)`),
    '菜品价格筛选生效',
  )
  // 详情页 →「导航到这里」：真实 Walking 或降级示意都必须给出用时（注意按钮在 .detail-action，不是 .detail-nav）
  await click('.detail-action button')
  await waitFor(`document.querySelector('.route-summary')`, 15000)
  assert(await evaluate(`document.querySelector('.route-summary').innerText.includes('分钟')`), '详情页可直接发起导航并给出用时')
  const amapUrl = await evaluate(`document.querySelector('[data-amap-url]')?.getAttribute('data-amap-url') || ''`)
  assert(
    amapUrl.startsWith('https://uri.amap.com/navigation?') && amapUrl.includes('mode=walk') && amapUrl.includes('coordinate=gaode'),
    '导航面板提供「在高德地图中打开」的链接',
  )
  await screenshot('mobile-detail-route')
  await evaluate(`document.querySelector('.navigation-top button')?.click()`)
  await sleep(400)
  await setSearch('')

  await click('.fab')
  await waitFor(`document.querySelector('.meal-result')`)
  const firstDish = await evaluate(`document.querySelector('.result-main h3').textContent`)
  await click('.result-actions .again')
  const secondDish = await evaluate(`document.querySelector('.result-main h3').textContent`)
  assert(firstDish !== secondDish, '“换一个”避免立即重复')
  await evaluate(`([...document.querySelectorAll('.constraint-row button')].find((el) => el.textContent.includes('¥10 内')))?.click()`)
  await sleep(200)
  assert(await evaluate(`Number(document.querySelector('.result-main strong').textContent.replace('¥','')) <= 10`), '随机推荐预算约束生效')
  await screenshot('mobile-meal')
  await click('.result-actions .go')
  await waitFor(`document.querySelector('.route-summary')`, 10000)
  assert(await evaluate(`document.querySelector('.route-summary').innerText.includes('分钟')`), '导航显示预计步行时间')
  assert(await evaluate(`document.querySelector('.route-summary').innerText.includes('示意路线')`), '无 Key 路线明确标注示意模式')
  await screenshot('mobile-navigation')
  await click('.navigation-top button')

  // 桌面布局与搜索复验。
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: baseUrl })
  await waitFor(`document.querySelectorAll('.pcard').length > 0`, 12000)
  await sleep(400)
  const sheetWidth = await evaluate(`document.querySelector('.sheet').getBoundingClientRect().width`)
  assert(sheetWidth >= 390 && sheetWidth <= 405, '桌面端显示固定宽度探索面板')
  await screenshot('desktop-home')
  await setSearch('茶百道')
  assert(await evaluate(`document.querySelector('.sheet-list').innerText.includes('茶百道')`), '桌面端搜索交互正常')

  // 平台挂了（用 mock 的 ?activityDown=1 模拟 503）：降级提示，但不影响其它功能
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Page.navigate', { url: `${baseUrl}?activityDown=1` })
  await waitFor(`document.querySelectorAll('.pcard').length > 0`, 12000)
  await evaluate(`document.querySelector('.activity-toggle')?.click()`)
  await waitFor(`document.body.innerText.includes('活动暂时拿不到')`, 10000)
  assert(true, '活动接口挂了时给出「活动暂时拿不到」')
  assert(await evaluate(`document.querySelectorAll('.pcard').length > 0`), '活动挂了不影响地点列表')
  await screenshot('mobile-activity-down')

  assert(browserErrors.length === 0, `浏览器无未捕获脚本异常${browserErrors.length ? `：${browserErrors.join('\n')}` : ''}`)
  await writeFile(join(outputDir, 'smoke-result.json'), JSON.stringify({ ok: true, baseUrl, checks: 'mobile + desktop main flow', browserErrors }, null, 2))
  console.log(`\n冒烟测试通过，截图与结果位于 ${outputDir}`)
} catch (error) {
  try { if (socket?.readyState === WebSocket.OPEN) await screenshot('failure') } catch { /* 保留原始错误 */ }
  await writeFile(join(outputDir, 'smoke-result.json'), JSON.stringify({ ok: false, error: String(error), browserErrors }, null, 2))
  throw error
} finally {
  if (socket) socket.close()
  chrome.kill()
  if (server) await new Promise((resolveClose) => server.close(resolveClose))
}
