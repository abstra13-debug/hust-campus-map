# 喻园漫游 · 华科校园地图

华中科技大学校园生活地图：找食堂特色菜、咖啡饮品与校园风景，选好地方后规划步行路线。当前前端已实现「找到 → 看详情 → 决定 → 走过去」的完整演示主线。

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
