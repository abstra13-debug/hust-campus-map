# 喻园漫游 · 华科校园地图

华中科技大学校园生活地图：找食堂特色菜、咖啡饮品与校园风景，选好地方后规划步行路线。

> 🌐 **在线体验：<https://abstra13-debug.github.io/hust-campus-map/>**
> 手机浏览器直接打开，无需注册、无需安装。

## 能做什么

- **三类图层**：食堂、咖啡饮品、打卡点，可多选
- **搜索与筛选**：地点、标签、菜名都搜得到，类别和标签能组合筛
- **食堂特色菜**：地图卡片直接显示招牌菜，详情页可按全部、招牌、10 元以内筛
- **今天吃什么**：按预算、种类、是否招牌随机推荐
- **步行导航**：定位或手动选起点，显示路线、距离、用时，可一键跳到高德地图
- **校园活动**：今天/本周的活动，地图上有标记
- **镜头动画**：选中地点自动缩进，定位后以自己为中心播雷达扫描

## 本地运行

**前端**

```powershell
cd src/frontend
pnpm install
pnpm dev
```

打开 <http://localhost:5173>。不需要后端，也不需要地图 Key；没有 Key 时前端用自带的校园示意地图，标记、列表、导航、动画都照常。

**后端**（可选，零依赖，不用装包）

```powershell
cd src/backend
node server.mjs
```

默认跑在 <http://localhost:3000>，端口用 `PORT` 覆盖。起来之后在前端 `.env` 里把 `VITE_USE_MOCK` 改成 `false`，前端就走真接口。

| 接口 | 说明 |
|---|---|
| `GET /api/health` | 健康检查 |
| `GET /api/places?category=cafe\|canteen\|spot` | 地点列表，不传返回全部 |
| `GET /api/places/:id` | 地点详情 |
| `GET /api/canteens/:id/dishes` | 食堂菜品，招牌菜排前面 |
| `GET /api/activities?range=today\|week` | 活动列表，不传返回全部 |

返回外壳是 `{ code, message, data }`，`code` 为 0 才算成功；字段一律下划线。

## 环境变量

前端 `src/frontend/.env`（复制 `.env.example`）：

| 变量 | 说明 |
|---|---|
| `VITE_USE_MOCK` | 默认 `true`，读构建前同步的本地数据；接后端时设为 `false` |
| `VITE_API_BASE` | 接口前缀；开发期留空，由 Vite 把 `/api` 代理到 `http://localhost:3000` |
| `VITE_AMAP_KEY` | 高德 JS API 2.0 Key |
| `VITE_AMAP_SECURITY_CODE` | 与 Key 配对的安全密钥 |

改完要重启开发服务器。`.env` 已被 Git 排除，不要提交密钥。

没有高德 Key 时看到的是「校园示意模式」，这是预期行为：Key 不进仓库，前端自动降级。想要真实地图，填上面两个变量再重启；Key 找前端同学私聊要，白屏就检查高德控制台的域名白名单里有没有 `localhost`。

## 部署

**前端**已经发布在 GitHub Pages，推一次 `main` 自动重新构建，约 1–2 分钟生效。

工作流在 `.github/workflows/deploy-pages.yml`：装依赖、构建、从仓库 Secrets 注入高德 Key、检查产物里确实写入了高德 SDK 地址、发布。换仓库或换 Key 时要配三处：

| 位置 | 要配什么 |
|---|---|
| Settings → Secrets and variables → Actions | `VITE_AMAP_KEY`、`VITE_AMAP_SECURITY_CODE` |
| Settings → Pages → Build and deployment | Source 选 **GitHub Actions** |
| 高德控制台 | 域名白名单加上站点域名，保留 `localhost` |

站点在子路径 `/hust-campus-map/` 下，CI 会传 `PAGES_BASE`，Vite 据此生成资源路径。线上构建用 `VITE_USE_MOCK=true`，所以没有后端也能完整演示。

**后端**是单个 Node 文件，放到任何支持 Node 20 的主机上 `node server.mjs` 即可，端口用 `PORT` 指定。前端接它时把 `VITE_USE_MOCK` 设成 `false`、`VITE_API_BASE` 指向它的地址。

## 目录结构

```
├── src/
│   ├── README.md        实现说明
│   ├── frontend/        Vue 3 + TypeScript + Vite 前端
│   └── backend/         Node 后端（server.mjs）和数据（data/）
├── README.md            如何部署（本文）
└── product/README.md    需求文档（PRD）
```

## 数据

地点、菜品、活动只有一份源头：`src/backend/data/`。前端构建前由 `src/frontend/scripts/sync-data.mjs` 同步到 `src/frontend/src/mock/`，并校验 id、类别、坐标范围、菜品归属和价格；坏数据进不了构建。改数据只改 `src/backend/data/*.json`。

当前是 37 个地点（20 个食堂、10 个咖啡馆、7 个打卡点）、50 道菜、14 条活动。

两点说明：菜品名和价格来自小红书笔记，还没实地核实；活动是演示数据，日期会按当前时间重排，保证任何一天打开都有活动。

## 后续规划

- 接入冰岩开放平台的真实活动数据
- AI 找地点助手
- 点评、评分与收藏
