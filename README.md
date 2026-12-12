# 喻园漫游 · 华科校园地图

华中科技大学校园生活地图：找食堂特色菜、咖啡饮品与校园风景，选好地方后规划步行路线。主线是「找到 → 看详情 → 决定 → 走过去」。

> 🌐 **在线体验：<https://abstra13-debug.github.io/hust-campus-map/>**
> 手机浏览器直接打开，无需 clone、无需配置；已接入真实高德地图。

## 仓库结构

```
├── src/                 代码
│   ├── README.md        实现说明
│   ├── frontend/        Vue 3 + TypeScript + Vite 前端
│   └── backend/         后端目录（目前只有数据，接口待实现）
├── README.md            如何部署（本文）
└── product/README.md    需求文档（PRD）
```

## 环境要求

- Node.js 20 或更高版本
- pnpm 9 或更高版本（也可使用 npm）
- 可选：高德 JS API 2.0 的 Key 与安全密钥；不配置也能使用校园示意模式

## 本地运行

```powershell
cd src/frontend
pnpm install
pnpm dev
```

打开终端显示的地址，默认为 <http://localhost:5173>。不需要启动后端，也不需要地图 Key。

## 环境变量（可选）

```powershell
cd src/frontend
copy .env.example .env
```

按需修改 `src/frontend/.env`：

| 变量 | 说明 |
|---|---|
| `VITE_USE_MOCK` | 默认 `true`，读本地同步的数据；后端联调时设为 `false` |
| `VITE_API_BASE` | 接口前缀；开发期留空，由 Vite 将 `/api` 代理到 `http://localhost:3000` |
| `VITE_AMAP_KEY` | 高德 JS API 2.0 Key |
| `VITE_AMAP_SECURITY_CODE` | 与 Key 配对的安全密钥 |

改完环境变量要重启开发服务器。`.env` 已被 Git 排除，不要提交密钥。

### 为什么拉下来的代码只有「校园示意模式」

这是预期行为，不是 bug：`src/frontend/.env` 被 `.gitignore` 排除，高德 Key 不会进仓库。没有 Key 时前端自动降级为校园示意地图，标记、列表、面板、导航、镜头动画全都照常可用。

想看到真实高德地图：

```powershell
cd src/frontend
copy .env.example .env
# 用记事本打开 .env，填 VITE_AMAP_KEY 和 VITE_AMAP_SECURITY_CODE
pnpm dev
```

- Key 找前端同学私聊要，不要发到公开群文件或 issue
- 填完必须重启 `pnpm dev`（Vite 只在启动时读 `.env`）
- 还是白屏的话，去高德控制台确认 Key 的域名白名单里有 `localhost`

前端 Key 天然会出现在浏览器里，这不是泄露事故；保护靠安全密钥、域名白名单和配额。真正不能进前端的是冰岩平台 Key 和大模型 Key，那两个必须放后端环境变量。

## 部署到 GitHub Pages

站点已经上线：

> <https://abstra13-debug.github.io/hust-campus-map/>

推一次 `main` 就会自动重新构建并发布，约 1–2 分钟后生效。也可以到 Actions 页面手动 `Run workflow`。

工作流在 `.github/workflows/deploy-pages.yml`，它做的事：

1. 用 pnpm 装依赖、构建 `src/frontend`
2. 从仓库 Secrets 注入高德 Key 和安全密钥
3. 检查产物里确实写入了高德 SDK 地址，没有就报错
4. 发布到 Pages

换仓库或换 Key 时需要重新配三处：

| 位置 | 要配什么 |
|---|---|
| Settings → Secrets and variables → Actions | `VITE_AMAP_KEY`、`VITE_AMAP_SECURITY_CODE` |
| Settings → Pages → Build and deployment | Source 选 **GitHub Actions** |
| 高德控制台 | 域名白名单加上站点域名，保留 `localhost` |

说明：

- 站点在子路径 `/hust-campus-map/` 下，CI 会传 `PAGES_BASE=/hust-campus-map/`，Vite 据此生成资源路径；本地不传，保持 `/`
- 线上构建用 `VITE_USE_MOCK=true`，所以没有后端也能完整演示
- 前端 Key 会出现在公开产物里，这是前端 Key 的固有特性；需要保密的只有冰岩平台 Key 和大模型 Key

## 数据从哪来

地点和菜品数据只有一份源头：`src/backend/data/places.json`、`src/backend/data/dishes.json`。

前端不手改数据，构建前自动同步：

```powershell
cd src/frontend
pnpm data:sync      # 手动同步（dev / build / typecheck 也会自动跑）
```

- 数据会写到 `src/frontend/src/mock/`，这两个生成文件已被 Git 忽略，不要手动编辑
- 同步脚本带校验：id 重复、类别非法、坐标跑出主校区、菜品挂在不存在的地点下，都会直接报错退出，坏数据进不了构建
- 改数据只改 `src/backend/data/*.json`，本地和线上都会跟着更新

当前数据：37 个地点（20 个食堂、10 个咖啡馆、7 个打卡点）、50 道菜。字段说明和待核实事项见 `src/backend/data/README.md`。

## 验证与生产构建

```powershell
cd src/frontend
pnpm typecheck
pnpm build
pnpm preview
pnpm test:smoke     # 可选：用本机 Chrome 自动验收 dist 的移动/桌面主线
```

生产文件输出到 `src/frontend/dist/`，可部署到任意静态托管服务。部署在非域名根路径时要同步配置 Vite 的 `base`。

## 已实现

- 三类地点图层、地图/卡片联动、当前视野计数与排序
- 300ms 防抖搜索，支持地点、标签与菜名；类别和标签组合筛选
- 三档底部抽屉（移动端）与固定探索面板（桌面端）
- 地点详情、食堂招牌菜、菜品筛选与图片兜底
- 「今天吃什么」：预算、种类、招牌约束与连续重复保护
- 定位、手动起点、步行路线/距离/用时、失败降级，以及跳到高德地图导航
- 校园活动图层：今天/本周筛选、地图金色标记、上游挂掉时的降级
- 镜头动画：选中地点自动缩进，定位后以自己为中心播雷达扫描
- 无地图 Key 时可拖动、缩放、选点并显示示意路线的校园地图

## 还没做

- 后端接口：`GET /api/places`、`GET /api/places/:id`、`GET /api/canteens/:id/dishes`、`GET /api/activities`。前端现在读同步的本地数据，后端目录里只有数据文件
- AI 找地点助手、点评、评分与收藏
- 数据补全：图片、营业时间、简介；50 道菜的价格还没实地核实

## 数据说明

地点坐标和店名是实地采集的；菜品名和价格来自小红书笔记（2025-10 到 2026-04），可能已经变了，使用前要核实。35 个地点缺简介或营业时间，图片字段全空。

无 Key 时路线明确标注为「示意路线」，距离与用时是直线估算，不冒充真实道路规划。
