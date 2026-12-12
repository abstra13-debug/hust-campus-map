# 后端数据

`places.json` 和 `dishes.json` 是产品同学采集整理的数据，格式和《接口规范》一致：外壳 `{ code, message, data }`，字段用下划线，没有值的字段不返回。

## 内容

- `places.json`：37 个地点，20 个食堂、10 个咖啡馆、7 个打卡点
- `dishes.json`：50 道菜，都挂在食堂下（`canteen_id`），`is_signature` 都是 true

前端构建前会由 `src/frontend/scripts/sync-data.mjs` 把这两个文件同步到 `src/frontend/src/mock/`，并校验 id、类别、坐标范围、菜品归属和价格。

## 后端怎么用

- `GET /api/places`（可带 `category=cafe|canteen|spot`）
- `GET /api/places/:id`
- `GET /api/canteens/:id/dishes`（招牌菜排前面）

联调时把 `VITE_USE_MOCK` 改成 `false` 就切到真接口。

活动数据不在这里：现在是 `src/frontend/src/mock/activities.json` 里的演示数据，后端就绪后由 `GET /api/activities?range=today|week` 提供。

## 要注意的

1. **价格和菜名还没核实。** 50 道菜的价格来自小红书笔记（2025-10 到 2026-04 发的），可能已经变了。有条笔记提到韵苑食堂菜单写 15 元、实际刷卡 17 元，价格要以实际刷卡为准。

2. **还有不少菜只有菜名没有价格。** 价格是必填字段，这部分菜没进 `dishes.json`。六个食堂一道菜都没进：枫林湾、绿园餐厅、东三学生食堂、学生一食堂、学生二食堂、百盛园。

3. **35 个地点缺简介或营业时间。** 只有校史陈列馆和学生一食堂有营业时间。

4. **图片字段 `image` 全是空的。**

5. **咖啡馆和打卡点没有菜品。** 接口里菜品只挂食堂，这两类靠 `intro` 和 `tags` 撑。

6. **坐标范围。** 前端 `src/frontend/src/map/amap.ts` 里的 `CAMPUS_BOUNDS` 是 `sw [114.39, 30.492]` / `ne [114.45, 30.54]`，当前所有地点都在范围内；同步脚本会拦住跑出范围的坐标。

## 还没采的

- 食堂的简介、标签、营业时间、楼层
- 打卡点还有十来个候选没采（喻家山凤飞台、计算机大楼、图书馆五楼阳光房等）
- 图片
