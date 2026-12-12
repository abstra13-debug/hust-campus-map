# 喻园漫游 · 华科校园地图

华中科技大学校园生活地图：找食堂特色菜、咖啡饮品与校园风景，选好地方后规划步行路线。当前前端已实现「找到 → 看详情 → 决定 → 走过去」的完整演示主线。

> 🌐 **在线体验：<https://abstra13-debug.github.io/hust-campus-map/>**
> 手机浏览器直接打开即可，无需 clone、无需配置；已接入真实高德地图。

## 环境要求

- Node.js 20 或更高版本
- pnpm 9 或更高版本（也可使用 npm）
- 可选：高德 JS API 2.0 的 Key 与安全密钥；不配置也能使用校园示意模式

## 启动前端

```powershell
cd src/frontend
pnpm install
pnpm dev
```

打开终端显示的地址，默认为 <http://localhost:5173>。首次启动默认使用本地 mock 数据，不需要启动后端，也不需要地图 Key。

### 可选环境变量

```powershell
copy .env.example .env
```

按需修改 `src/frontend/.env`：

| 变量 | 说明 |
|---|---|
| `VITE_USE_MOCK` | 默认 `true`；后端联调时设为 `false` |
| `VITE_API_BASE` | 接口前缀；开发期留空，由 Vite 将 `/api` 代理到 `http://localhost:3000` |
| `VITE_AMAP_KEY` | 高德 JS API 2.0 Key |
| `VITE_AMAP_SECURITY_CODE` | 与 Key 配对的安全密钥 |

修改环境变量后重启开发服务器。`.env` 已被 Git 排除，不要提交密钥。高德控制台需将演示域名与 `localhost` 加入白名单。

### 为什么我拉下来的代码只有「校园示意模式」

这是**预期行为**，不是 bug：`src/frontend/.env` 被 `.gitignore` 排除，**高德 Key 不会进仓库**。没有 Key 时前端会自动降级为校园示意地图，标记、列表、面板、导航全都照常可用。

想看到真实高德地图，按三步：

```powershell
cd src/frontend
copy .env.example .env
# 用记事本打开 .env，填 VITE_AMAP_KEY 和 VITE_AMAP_SECURITY_CODE
pnpm install
pnpm dev
```

- Key 找前端同学**私聊**要，不要发到公开群文件或 issue
- 填完必须重启 `pnpm dev`（Vite 只在启动时读取 `.env`）
- 还是白屏的话，去高德控制台确认 Key 的**域名白名单**里有 `localhost`

> 前端 Key 天然会出现在浏览器里，这不是泄露事故；保护靠**安全密钥 + 域名白名单 + 配额**。真正不能进前端的只有冰岩平台 Key 和大模型 Key，那两个必须放后端环境变量。

## 在线预览（GitHub Pages）

部署完成后，任何人点开就能看到完整产品（含真实高德地图），**不需要 clone、不需要装依赖、不需要自己配 Key**：

> 地址：<https://abstra13-debug.github.io/hust-campus-map/>
> 状态：**已上线**（2026-12-10 验证：真实高德地图加载正常，10 个地点与活动图层可用）

### 一次性启用步骤

**1. 合入 main**

Pages 只会部署默认分支，所以先把功能分支合进去：

```powershell
git switch main
git merge feat/env-map
git push origin main
```

**2. 配两个 Secrets**（仓库 → Settings → Secrets and variables → Actions → New repository secret）

| Name | Value |
|---|---|
| `VITE_AMAP_KEY` | 高德 JS API 2.0 的 Key |
| `VITE_AMAP_SECURITY_CODE` | 与 Key 配对的安全密钥 |

密钥存在 GitHub Secrets 里，构建时注入，**不会出现在仓库代码里**。

**3. 打开 Pages**（仓库 → Settings → Pages → Build and deployment）

- Source 选 **GitHub Actions**
- 不需要选分支和目录

**4. 触发部署**

推一次 `main` 就会自动跑；也可以到 Actions 页面手动 `Run workflow`。约 1–2 分钟后，`https://abstra13-debug.github.io/hust-campus-map/` 就能打开。

**5. 高德控制台加白名单**

把 `abstra13-debug.github.io` 加入 Key 的域名白名单，否则线上地图会白屏（本地 `localhost` 仍然保留）。

### 说明

- 站点在子路径 `/hust-campus-map/` 下，CI 会传 `PAGES_BASE=/hust-campus-map/`，Vite 据此生成资源路径；本地和 Vercel 不传，保持 `/`
- 工作流文件：`.github/workflows/deploy-pages.yml`
- 部署用的是 mock 数据（`VITE_USE_MOCK=true`），所以线上不需要后端也能完整演示
- **前端 Key 会出现在公开产物里**，这是前端 Key 的固有特性，不是泄露事故；保护手段是安全密钥 + 域名白名单 + 配额。真正需要保密的是冰岩平台 Key 和大模型 Key，那两个必须放后端

## 数据从哪来

地点和菜品数据**只有一份源头**：`src/backend/data/places.json`、`dishes.json`（产品同学采集维护）。

前端不手改数据，构建前自动同步：

```powershell
cd src/frontend
pnpm data:sync      # 手动同步（dev / build / typecheck 也会自动跑）
```

- 数据会写到 `src/frontend/src/mock/`，这两个生成文件已被 Git 忽略，**不要手动编辑**
- 同步脚本带校验：id 重复、类别非法、坐标跑出主校区、菜品挂在不存在的地点下，都会直接报错退出，坏数据进不了构建
- 改数据只需改 `src/backend/data/*.json`，前端和线上 Pages 会自动跟着更新

## 验证与生产构建

```powershell
cd src/frontend
pnpm typecheck
pnpm build
pnpm preview
```

生产文件输出到 `src/frontend/dist/`，可部署到静态网站托管服务。若部署在非域名根路径，需要同步配置 Vite `base`。

## 已实现

- 三类地点图层、地图/卡片联动、当前视野计数与排序
- 300ms 防抖搜索，支持地点、标签与菜名；类别和标签组合筛选
- 三档底部抽屉（移动端）与固定探索面板（桌面端）
- 地点详情、食堂招牌菜、菜品筛选与图片兜底
- 「今天吃什么」：预算、种类、招牌约束与连续重复保护
- 定位、手动起点、步行路线/距离/用时与失败降级
- 无地图 Key 时可拖动、缩放、选点并显示示意路线的校园地图

## 目录

- `src/frontend/`：Vue 3 + TypeScript + Vite 前端
- `src/backend/`：后端目录，待后端同学实现
- `product/README.md`：产品需求、阶段计划与演示主线
- `src/README.md`：模块实现、接口与降级说明

## 数据说明

当前 `src/frontend/src/mock/` 是开发演示数据，地点坐标与营业信息在正式发布前仍需产品同学实地核验。无 Key 时路线明确标注为「示意路线」，距离与用时为直线估算，不冒充真实道路规划。后端实现尚未包含在本仓库中。
