<script setup lang="ts">
/**
 * 阶段 5：校园活动面板。
 * 数据来自冰岩平台热点动态（后端代理 + 缓存），规则见《统一提示词》§6.5：
 *   · 能匹配到地点的显示在地图上，"在地图上看看"跳到该地点
 *   · 匹配不到的进「未定位」区，不显示在地图上
 *   · 平台挂了显示"活动暂时拿不到"，不影响地图和列表
 */
import { computed, ref, watch } from 'vue'
import type { Activity } from '../types'
import { timeAgo } from '../api/request'
import AppIcon from './AppIcon.vue'

const props = defineProps<{
  activities: Activity[]
  loading: boolean
  error: string
  range: 'today' | 'week'
  /** 点地图上的活动标记时传进来：自动展开该地点的第一条活动 */
  focusPlaceId?: string | null
}>()
const emit = defineEmits<{
  close: []
  range: [range: 'today' | 'week']
  place: [placeId: string]
  retry: []
}>()

const expanded = ref<string | null>(null)
const showFloating = ref(false)

const located = computed(() => props.activities.filter((item) => item.place_id))
const floating = computed(() => props.activities.filter((item) => !item.place_id))

watch(
  () => props.focusPlaceId,
  (placeId) => {
    if (!placeId) return
    const first = props.activities.find((item) => item.place_id === placeId)
    if (first) expanded.value = first.id
  },
  { immediate: true },
)

function toggle(id: string): void {
  expanded.value = expanded.value === id ? null : id
}
</script>

<template>
  <section class="activity-panel" aria-label="校园活动">
    <header class="activity-top">
      <button type="button" class="round" aria-label="关闭活动列表" @click="emit('close')">
        <AppIcon name="chevronLeft" :size="21" />
      </button>
      <div class="activity-title">
        <h2 class="title-serif">校园活动</h2>
        <span>来自冰岩开放平台 · 今天在发生什么</span>
      </div>
    </header>

    <div class="activity-filter" role="tablist" aria-label="活动时间范围">
      <button
        type="button"
        role="tab"
        :aria-selected="range === 'today'"
        :class="{ active: range === 'today' }"
        @click="emit('range', 'today')"
      >
        今天
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="range === 'week'"
        :class="{ active: range === 'week' }"
        @click="emit('range', 'week')"
      >
        本周
      </button>
      <span class="activity-count">{{ activities.length }} 条</span>
    </div>

    <div class="activity-list">
      <!-- 加载 -->
      <template v-if="loading">
        <div v-for="n in 3" :key="n" class="act-skeleton">
          <span></span><span></span><span></span>
        </div>
      </template>

      <!-- 平台挂了 -->
      <div v-else-if="error" class="activity-state error">
        <AppIcon name="info" :size="26" />
        <strong>活动暂时拿不到</strong>
        <p>{{ error }}。地图和地点列表不受影响，可以继续逛。</p>
        <button type="button" class="retry" @click="emit('retry')">重试</button>
      </div>

      <!-- 空 -->
      <div v-else-if="!activities.length" class="activity-state">
        <AppIcon name="info" :size="26" />
        <strong>这段时间没有活动</strong>
        <p>切换到「本周」看看，或者等平台更新。</p>
      </div>

      <!-- 正常 -->
      <template v-else>
        <article
          v-for="item in located"
          :key="item.id"
          class="act-card"
          :class="{ open: expanded === item.id }"
          @click="toggle(item.id)"
        >
          <div class="act-head">
            <h3>{{ item.title }}</h3>
            <span class="act-time">{{ timeAgo(item.publish_time) }}</span>
          </div>
          <div class="act-meta">
            <span class="act-source">{{ item.publisher }}</span>
            <span v-if="item.location" class="act-place"><AppIcon name="locate" :size="11" /> {{ item.location }}</span>
          </div>
          <p class="act-content" :class="{ clamp: expanded !== item.id }">{{ item.content }}</p>
          <div v-if="item.place_id" class="act-actions">
            <button type="button" @click.stop="emit('place', item.place_id!)">
              <AppIcon name="navigation" :size="13" /> 在地图上看看
            </button>
          </div>
        </article>

        <!-- 未定位 -->
        <div v-if="floating.length" class="floating-block">
          <button type="button" class="floating-toggle" @click="showFloating = !showFloating">
            未定位 {{ floating.length }} 条
            <AppIcon :name="showFloating ? 'chevronUp' : 'chevronDown'" :size="13" />
          </button>
          <template v-if="showFloating">
            <article v-for="item in floating" :key="item.id" class="act-card floating" @click="toggle(item.id)">
              <div class="act-head">
                <h3>{{ item.title }}</h3>
                <span class="act-time">{{ timeAgo(item.publish_time) }}</span>
              </div>
              <div class="act-meta">
                <span class="act-source">{{ item.publisher }}</span>
                <span class="act-place muted">未匹配到地点</span>
              </div>
              <p class="act-content" :class="{ clamp: expanded !== item.id }">{{ item.content }}</p>
            </article>
          </template>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.activity-panel {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 58%;
  z-index: 47;
  display: flex;
  flex-direction: column;
  background: var(--color-paper);
  border-radius: 22px 22px 0 0;
  box-shadow: 0 -8px 28px rgba(60, 40, 20, 0.14);
  animation: panel-in var(--dur-base) var(--ease-out);
}
@keyframes panel-in {
  from { opacity: 0; transform: translateY(18px); }
  to { opacity: 1; transform: none; }
}

.activity-top {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: max(10px, env(safe-area-inset-top)) 14px 8px;
}
.round {
  width: 40px;
  height: 40px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  cursor: pointer;
}
.activity-title h2 { margin: 0; font-size: 18px; letter-spacing: 1px; }
.activity-title span { display: block; margin-top: 2px; font-size: 9.5px; color: var(--color-ink-3); letter-spacing: .5px; }

.activity-filter {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 14px 10px;
}
.activity-filter button {
  height: 28px;
  padding: 0 13px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-line);
  background: var(--color-surface);
  color: var(--color-ink-2);
  font-size: 11.5px;
  cursor: pointer;
}
.activity-filter button.active {
  background: var(--color-ink);
  border-color: var(--color-ink);
  color: var(--color-paper);
}
.activity-count { margin-left: auto; font-size: 10px; color: var(--color-ink-3); }

.activity-list {
  flex: 1;
  overflow-y: auto;
  padding: 2px 14px calc(24px + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.act-card {
  padding: 13px 14px;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-left: 3px solid #b8862f;
  border-radius: var(--radius-card);
  cursor: pointer;
}
.act-card.floating { border-left-color: var(--color-line); }
.act-head { display: flex; align-items: baseline; gap: 8px; }
.act-head h3 {
  margin: 0;
  flex: 1;
  min-width: 0;
  font-family: var(--font-serif);
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.35;
}
.act-time { flex: none; font-size: 9.5px; color: var(--color-ink-3); }
.act-meta { display: flex; align-items: center; gap: 8px; margin-top: 5px; font-size: 10px; color: var(--color-ink-2); }
.act-source { padding: 1px 6px; border-radius: var(--radius-pill); background: var(--color-paper); border: 1px solid var(--color-line); }
.act-place { display: inline-flex; align-items: center; gap: 3px; color: var(--color-spot); }
.act-place.muted { color: var(--color-ink-3); }
.act-content { margin: 8px 0 0; font-size: 12px; line-height: 1.65; color: var(--color-ink-2); }
.act-content.clamp {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.act-actions { margin-top: 10px; display: flex; gap: 8px; }
.act-actions button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 34px;
  padding: 0 12px;
  border-radius: 10px;
  border: 1px solid var(--color-line);
  background: var(--color-paper);
  color: var(--color-ink);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.floating-block { display: flex; flex-direction: column; gap: 8px; }
.floating-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 38px;
  border: 1px dashed var(--color-line);
  border-radius: 11px;
  background: transparent;
  color: var(--color-ink-2);
  font-size: 11px;
  cursor: pointer;
}

.activity-state {
  margin-top: 40px;
  padding: 0 18px;
  text-align: center;
  color: var(--color-ink-2);
}
.activity-state strong { display: block; margin: 10px 0 6px; font-family: var(--font-serif); font-size: 15px; color: var(--color-ink); }
.activity-state p { margin: 0; font-size: 12px; line-height: 1.7; }
.activity-state.error { color: var(--color-primary); }
.activity-state.error strong { color: var(--color-primary); }
.activity-state .retry {
  margin-top: 14px;
  min-height: 36px;
  padding: 0 16px;
  border-radius: 10px;
  background: var(--color-primary);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.act-skeleton {
  padding: 14px;
  border-radius: var(--radius-card);
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.act-skeleton span { height: 10px; border-radius: 4px; background: var(--color-paper-2); }
.act-skeleton span:nth-child(1) { width: 70%; height: 14px; }
.act-skeleton span:nth-child(3) { width: 55%; }

@media (min-width: 960px) {
  .activity-panel { left: auto; right: 28px; top: 24px; bottom: auto; height: calc(100% - 48px); width: 420px; border-radius: 20px; overflow: hidden; box-shadow: 0 18px 55px rgba(60, 48, 33, .18); }
  .activity-top { padding-top: 14px; }
}
</style>
