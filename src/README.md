# 实现说明

## 目录

- `frontend/`：前端。地图、页面、交互。
- `backend/`：后端。数据、接口、对接冰岩开放平台。

## 技术栈

- 前端：Vue 3 + TypeScript + Vite（目录 `src/frontend`）
- 地图 SDK：高德 JS API 2.0（待接入；坐标用 GCJ-02，采集和画标记必须是同一套）
- 后端：（待定，第 1 天确认后填写）

### 启动前端

```
cd src/frontend
pnpm install          # 或 npm install
copy .env.example .env   # 在 src/frontend 目录里复制，填 VITE_AMAP_KEY 等
pnpm dev              # 打开 http://localhost:5173
```

- `.env` 里 `VITE_USE_MOCK=true` 时用本地假数据（`src/mock/*.json`），不依赖后端
- `/api` 请求由 vite 代理到 `http://localhost:3000`，跨域问题在开发期不会出现
- 高德地图需要在 `.env` 填 `VITE_AMAP_KEY` 和 `VITE_AMAP_SECURITY_CODE`，否则地图区显示占位图

## 各模块

开发过程中补充，每个模块写清楚怎么实现的、踩了什么坑：

- 地图与图层（可缩放、可拖动）
- 食堂特色菜
- 步行导航
- 今天吃什么
- 校园活动图层（对接冰岩开放平台的公开接口）
- AI 找地点助手
- 点评、评分与收藏

## 数据从哪来

- 地点、食堂、菜品：人工采集，存成 JSON 文件。
- 活动：调冰岩开放平台的热点接口（`GET /v1/hot/posts`），后端缓存。
