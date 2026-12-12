# 实现说明

## 技术栈

- 前端：Vue 3、TypeScript、Vite，无额外运行时组件库
- 地图：高德 JS API 2.0；无 Key 时使用同一组件内的 SVG 校园示意图
- 数据：`src/backend/data/*.json` 是唯一源头，构建前由脚本同步到前端；`VITE_USE_MOCK=false` 时切到团队接口
- 坐标：地点与路线统一使用 GCJ-02，数组格式为 `[lng, lat]`
- 后端：零依赖的 Node HTTP 服务（`backend/server.mjs`），开发代理目标为 `http://localhost:3000`

## 启动与检查

```powershell
cd frontend
pnpm install
pnpm dev
pnpm typecheck
pnpm build

# 可选：用本机 Chrome 自动验收 dist 的移动/桌面主线
pnpm test:smoke
```

不创建 `.env` 也能启动。需要真实地图时复制 `frontend/.env.example` 为 `frontend/.env`，填写高德 Key 和安全密钥后重启。

## 前端模块

```text
frontend/
├── scripts/
│   ├── sync-data.mjs    # 把 ../backend/data 同步到 src/mock，带校验
│   └── smoke.mjs        # Chrome/CDP 冒烟验收
└── src/
    ├── api/              # 统一响应拆包、地点/菜品/活动接口、mock 切换
    ├── components/       # 抽屉、卡片、详情、随机推荐、导航、活动面板和图标
    ├── map/              # 高德 SDK、示意地图、标记、定位、路线和镜头动画；SDK 不泄漏到页面
    ├── mock/             # 同步生成的演示数据（已忽略，不要手改）
    ├── styles/           # 设计 token 与全局/注入 DOM 样式
    ├── types/            # snake_case 数据契约
    ├── utils/            # 搜索防抖、距离、时间、推荐算法与前端细分类
    └── views/MapHome.vue # 页面状态与主线串联
```

## 数据流

```
src/backend/data/{places,dishes}.json      产品维护，唯一源头
        │  scripts/sync-data.mjs（dev / build / typecheck 前自动跑）
        ▼
src/frontend/src/mock/{places,dishes}.json  生成文件，已被 Git 忽略
        │  api/*.ts 读它；VITE_USE_MOCK=false 时改走 /api
        ▼
页面
```

同步脚本会校验：id 重复、类别非法、缺经纬度、坐标跑出主校区、菜品挂在不存在的地点下、菜品缺价格。任一项不过就报错退出，坏数据进不了构建产物。

活动数据是演示数据：后端从 `src/backend/data/activities.json` 读，前端无后端模式读 `src/frontend/src/mock/activities.json`，两份内容一致。

## 地图：双模式与镜头动画

`map/CampusMap.vue` 是页面唯一地图入口，`map/amap.ts` 负责 SDK 生命周期、视野、标记、定位与 Walking 路线。组件只跟 `AmapAdapter` 交互，不直接碰 `window.AMap`；没 Key、SDK 加载失败或 Key 配错时，组件退回自带的 SVG 校园示意图，页面代码不变。

食堂、咖啡饮品、打卡点三类标记共享 `activeId`；点地图空白只取消选中，不重置搜索或抽屉。类别计数使用当前地图视野，视野停止变化后防抖更新。桌面端为左侧探索面板；移动端为 76px / 45% / 100% 三档抽屉，标题行支持拖动、惯性吸附与轻点收起。

### 选中地点自动缩进

选中地点时把视野缩到约 1.2 km 宽，并把地点放到没被抽屉遮住的那块区域中心。

- 目标缩放按屏幕宽度换算（Web 墨卡托下每像素多少米），手机和桌面得到的视野一致
- 只放大不缩小，用户已经放大过就保持原样
- 高德模式用 `setZoomAndCenter` 一次带动画完成平移和放大；示意图模式用 620ms 缓出曲线补间相机
- 抽屉遮挡的补偿按目标缩放换算成纬度偏移，不依赖当前像素投影，动画过程中不会被抽屉带偏

### 定位后雷达扫描

定位成功时把视野缩到约 1.5 km 宽，以自己为中心，同时在定位点上播一次 2.6 秒的扫描动画：扇形旋转加扩散环，播完自动淡出。

- 两种模式共用同一份样式（`map/map.css`）
- 用户拖动、滚轮、点缩放按钮会立刻打断相机补间，把控制权交回去
- 路线规划紧跟在定位之后时（起点选「我的位置」），先掐掉定位的镜头动画，避免把路线视野覆盖掉
- 示意图模式下 `prefers-reduced-motion` 不做相机补间；两种模式都不播扫描

## 搜索与筛选

输入经 300ms 防抖后在本地匹配地点名、简介、标签、细分类与菜名，不额外请求接口。类别和标签可组合使用。搜索完全无结果时列表显示空态，底图保留标记，方便调整关键词。

## 食堂特色菜

首页并行取得食堂菜品；卡片展示至多三道招牌菜。点击菜名进入详情并滚动到对应菜品。食堂详情支持全部、招牌菜、10 元以内三种筛选。菜品接口失败不会阻断地点和地图。

## 今天吃什么

`utils/meal.ts` 从既有菜品字段派生面食/米饭/小吃，不修改团队接口。支持预算、种类和招牌约束。候选充足时避免立即重复，并阻止同一结果连续出现三次；候选为空时提供清空条件的恢复入口。

## 定位与步行导航

定位只在用户点击后请求，失败不白屏。起点可选我的位置或三个演示起点。配置高德后调用 Walking 并绘制实际路线；无 Key、SDK 或规划失败时返回明确标记的示意路线，按直线距离和步行速度估算时间。重新规划使用请求序号避免旧响应覆盖新路线。导航面板可以一键跳到高德地图，用的是本次路线实际使用的起终点坐标。

## 校园活动图层

`components/ActivityPanel.vue` 加 `api/activities.ts`：今天/本周筛选、地图上的金色「活」字标记、匹配不到地点的活动单独分组、上游返回 503 时降级提示，不影响地图和列表。

现在读的是演示数据。演示数据里写的是固定日期，放几天「今天」就空了，所以 `freshen()` 会按发布时间重排成「最新一条 40 分钟前，之后每 2 小时一条」，保证任何一天打开都有活动。地址后面加 `?activityDown=1` 可以演示上游挂掉的降级。接真实后端后这段自然不再生效。

## 接口约定

后端 `src/backend/server.mjs` 已实现下面四个接口，零依赖，`node server.mjs` 启动，默认端口 3000。

- `GET /api/places`（可带 `category=cafe|canteen|spot`）
- `GET /api/places/:id`
- `GET /api/canteens/:id/dishes`（招牌菜排前面）
- `GET /api/activities?range=today|week`
- 响应外壳：`{ code, message, data }`，只有 `code === 0` 视为成功
- 业务失败也返回 HTTP 200，靠 `code` 区分（40401 找不到、40001 参数错）；只有路径不存在才返回 HTTP 404
- 地点与菜品字段保持团队规定的 `snake_case`，不做驼峰转换
- 时间字符串使用 `parseTime()` 将空格替换为 `T`，兼容 iOS Safari

## 已知边界

- 菜品名和价格来自小红书笔记，还没实地核实；35 个地点缺简介或营业时间，图片字段全空
- 无 Key 的示意图和路线只用于开发和答辩降级，不能当作真实地理导航
- 高德 Key 的域名白名单、实际步行道路与定位精度仍需在真机上验证
- 活动是演示数据，后端接口已经通了，但还没接冰岩开放平台的真实数据源
- AI 助手、点评与收藏属于后续加分阶段，本次未加入主线
