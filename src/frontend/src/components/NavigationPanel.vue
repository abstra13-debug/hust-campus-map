<script setup lang="ts">
import type { NavigationOrigin, Place } from '../types'
import type { RouteResult } from '../map/amap'
import { formatDistance, formatDuration } from '../utils'
import AppIcon from './AppIcon.vue'

const props = defineProps<{
  destination: Place
  route: RouteResult | null
  loading: boolean
  locating: boolean
  error: string
  origin: NavigationOrigin
  /** 高德 URI 链接；空字符串表示当前没有可跳转的起终点 */
  amapUrl: string
}>()
const emit = defineEmits<{
  close: []
  retry: []
  relocate: []
  origin: [origin: NavigationOrigin]
  amap: []
}>()

function changeOrigin(event: Event) {
  emit('origin', (event.target as HTMLSelectElement).value as NavigationOrigin)
}
</script>

<template>
  <div class="navigation-ui">
    <header class="navigation-top">
      <button type="button" aria-label="退出导航" @click="emit('close')"><AppIcon name="chevronLeft" :size="21" /></button>
      <div><span>步行前往</span><strong>{{ destination.name }}</strong></div>
      <span class="walking-icon"><AppIcon name="walk" :size="21" /></span>
    </header>

    <section class="route-card" aria-live="polite">
      <div v-if="loading" class="route-loading">
        <span class="route-spinner"></span>
        <div><strong>正在规划步行路线</strong><p>为你寻找一条好走的校园小路…</p></div>
      </div>
      <template v-else-if="route">
        <div class="route-summary">
          <div><strong>{{ formatDuration(route.duration) }}</strong><span>预计用时</span></div>
          <i></i>
          <div><strong>{{ formatDistance(route.distance) }}</strong><span>步行距离</span></div>
          <span class="route-badge" :class="{ fallback: route.is_fallback }">{{ route.is_fallback ? '示意路线' : '步行路线' }}</span>
        </div>
        <p class="route-note"><AppIcon name="info" :size="13" /> {{ route.is_fallback ? '当前为直线估算，仅供演示；接入高德后显示实际道路。' : '路线由高德步行规划提供，请注意校内实际通行情况。' }}</p>
      </template>
      <div v-else class="route-error">
        <AppIcon name="info" :size="22" />
        <div><strong>暂时没规划出路线</strong><p>{{ error || '请换个起点，或稍后重试。' }}</p></div>
      </div>

      <div class="route-controls">
        <label>
          <AppIcon name="locate" :size="16" />
          <span>起点</span>
          <select :value="origin" aria-label="选择步行起点" @change="changeOrigin">
            <option value="location">我的位置</option>
            <option value="south-gate">南一门（演示）</option>
            <option value="east-gate">东九门（演示）</option>
            <option value="library">图书馆（演示）</option>
          </select>
          <AppIcon name="chevronDown" :size="13" />
        </label>
        <button type="button" :disabled="locating || loading" @click="origin === 'location' ? emit('relocate') : emit('retry')">
          <AppIcon name="refresh" :size="15" /> {{ locating ? '定位中' : origin === 'location' ? '重新定位' : '重新规划' }}
        </button>
      </div>

      <!-- 预览留在这里，真正的实时导航交给高德；data-amap-url 方便冒烟测试校验 -->
      <button
        v-if="route"
        type="button"
        class="route-amap"
        :data-amap-url="amapUrl"
        :disabled="!amapUrl"
        @click="emit('amap')"
      >
        <AppIcon name="navigation" :size="16" /> 开始导航（高德地图）
      </button>
    </section>
  </div>
</template>

<style scoped>
.navigation-ui { position: absolute; inset: 0; z-index: 45; pointer-events: none; }
.navigation-top { position: absolute; top: max(14px,env(safe-area-inset-top)); left: 14px; right: 14px; min-height: 65px; padding: 9px 12px; border: 1px solid rgba(110,90,65,.12); border-radius: 18px; background: rgba(255,255,255,.96); box-shadow: 0 10px 30px rgba(50,40,30,.14); display: flex; align-items: center; gap: 10px; pointer-events: auto; }
.navigation-top > button { width: 42px; height: 42px; flex: none; display: grid; place-items: center; border-radius: 12px; background: var(--color-paper); cursor: pointer; }
.navigation-top > div { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 3px; }
.navigation-top span { color: var(--color-ink-3); font-size: 9px; letter-spacing: 1px; }
.navigation-top strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; }
.walking-icon { width: 40px; height: 40px; display: grid; place-items: center; border-radius: 50%; background: #e5eee8; color: var(--color-spot) !important; }
.route-card { position: absolute; left: 14px; right: 14px; bottom: calc(16px + env(safe-area-inset-bottom)); padding: 18px; border-radius: 22px; background: var(--color-surface); box-shadow: 0 14px 45px rgba(50,40,30,.2); pointer-events: auto; }
.route-summary { display: flex; align-items: center; gap: 19px; }
.route-summary > div { display: flex; flex-direction: column; gap: 4px; }
.route-summary strong { font-family: Georgia,var(--font-serif); font-size: 25px; font-weight: 500; }
.route-summary > div span { color: var(--color-ink-3); font-size: 9px; }
.route-summary > i { width: 1px; height: 32px; background: var(--color-line); }
.route-badge { margin-left: auto; align-self: flex-start; padding: 4px 8px; border-radius: 999px; background: #e4eee7; color: var(--color-spot); font-size: 9px; }
.route-badge.fallback { background: #f2e9d7; color: #84652c; }
.route-note { display: flex; align-items: flex-start; gap: 5px; margin: 14px 0 0; padding-top: 12px; border-top: 1px solid var(--color-line); color: var(--color-ink-3); font-size: 9.5px; line-height: 1.5; }
.route-note .app-icon { flex: none; }
.route-controls { display: flex; align-items: center; gap: 9px; margin-top: 14px; }
.route-controls label { flex: 1; min-width: 0; min-height: 42px; display: flex; align-items: center; gap: 6px; padding: 0 10px; border: 1px solid var(--color-line); border-radius: 11px; color: var(--color-ink-2); }
.route-controls label > span { flex: none; font-size: 10px; }
.route-controls select { flex: 1; min-width: 0; border: 0; outline: 0; appearance: none; background: transparent; color: var(--color-ink); font-size: 11px; }
.route-controls button { min-height: 42px; padding: 0 11px; display: flex; align-items: center; gap: 5px; border-radius: 11px; background: var(--color-ink); color: white; font-size: 10px; cursor: pointer; }
.route-controls button:disabled { opacity: .55; cursor: wait; }
/* 去高德导航的主按钮：整个面板最显眼的一个动作 */
.route-amap { margin-top: 11px; width: 100%; min-height: 46px; display: flex; align-items: center; justify-content: center; gap: 7px; border-radius: 13px; background: var(--color-primary); color: #fff; font-size: 13px; font-weight: 650; box-shadow: var(--shadow-float); cursor: pointer; }
.route-amap:hover { background: var(--color-primary-deep); }
.route-amap:disabled { opacity: .5; cursor: not-allowed; }
.route-loading, .route-error { min-height: 67px; display: flex; align-items: center; gap: 13px; }
.route-loading strong, .route-error strong { font-size: 13px; }
.route-loading p, .route-error p { margin: 4px 0 0; color: var(--color-ink-3); font-size: 10px; }
.route-spinner { width: 27px; height: 27px; border: 2px solid var(--color-line); border-top-color: var(--color-primary); border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.route-error { color: var(--color-primary); }
.route-error > div { color: var(--color-ink); }
@media (min-width: 960px) {
  .navigation-top { top: 24px; left: 50%; right: auto; width: 420px; transform: translateX(-50%); }
  .route-card { left: auto; right: 28px; bottom: 28px; width: 390px; }
}
</style>
