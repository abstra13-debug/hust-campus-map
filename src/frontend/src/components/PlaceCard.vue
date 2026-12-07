<script setup lang="ts">
/**
 * 地点卡片（抽屉列表里的一行）。
 * 阶段 0 只做：缩略图 + 名称 + 类别/标签 + 简介；距离和招牌菜在阶段 1/2 加。
 */
import { computed } from 'vue'
import type { Place } from '../types'

const props = defineProps<{
  place: Place
  active?: boolean
}>()

defineEmits<{ select: [id: string] }>()

const CAT_LABEL: Record<string, string> = {
  cafe: '咖啡',
  canteen: '食堂',
  spot: '打卡点',
}
const THUMB_CHAR: Record<string, string> = {
  cafe: '咖',
  canteen: '食',
  spot: '景',
}

const thumb = computed(() => THUMB_CHAR[props.place.category] ?? '·')
const catLabel = computed(() => CAT_LABEL[props.place.category] ?? '')
</script>

<template>
  <article
    class="pcard"
    :class="[`pcard--${place.category}`, { 'pcard--active': active }]"
    :data-id="place.id"
    @click="$emit('select', place.id)"
  >
    <div class="pcard-thumb">{{ thumb }}</div>
    <div class="pcard-body">
      <h3 class="title-serif">{{ place.name }}</h3>
      <div class="pcard-meta">
        <span class="pcard-cat">{{ catLabel }}</span>
        <span v-for="t in place.tags ?? []" :key="t" class="pcard-tag">{{ t }}</span>
      </div>
      <p v-if="place.intro" class="pcard-desc">{{ place.intro }}</p>
    </div>
    <span class="pcard-arrow">›</span>
  </article>
</template>

<style scoped>
.pcard {
  border: 1px solid var(--color-line);
  border-radius: 14px;
  padding: 11px 12px;
  display: flex;
  gap: 11px;
  background: var(--color-surface);
  cursor: pointer;
  transition:
    border-color 0.2s,
    background 0.2s,
    box-shadow 0.2s;
}
/* 选中：1px 主色边 + 主色 12% 外环 + 暖底（交互规格 §5） */
.pcard--active {
  border-color: var(--color-primary);
  background: #fefaf8;
  box-shadow: 0 0 0 3px rgba(163, 35, 43, 0.12);
}

.pcard-thumb {
  flex: none;
  width: 52px;
  height: 52px;
  border-radius: var(--radius-sm);
  background: var(--color-paper-2);
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-serif);
  font-size: 20px;
  color: var(--color-ink-2);
}
.pcard--cafe .pcard-thumb {
  background: #efe6da;
  color: var(--color-cafe);
}
.pcard--canteen .pcard-thumb {
  background: var(--color-primary-soft);
  color: var(--color-canteen);
}
.pcard--spot .pcard-thumb {
  background: #e3ede7;
  color: var(--color-spot);
}

.pcard-body {
  min-width: 0;
  flex: 1;
}
.pcard-body h3 {
  margin: 0 0 2px;
  font-size: var(--text-md);
  letter-spacing: 0.3px;
}
.pcard-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-xs);
  color: var(--color-ink-2);
  margin-bottom: 4px;
  flex-wrap: wrap;
}
.pcard-cat {
  font-size: 9.5px;
  padding: 1px 6px;
  border-radius: 20px;
  background: var(--color-paper);
  color: var(--color-ink-2);
  border: 1px solid var(--color-line);
}
.pcard-tag {
  font-size: 9.5px;
  padding: 1px 6px;
  border-radius: 20px;
  background: var(--color-paper);
  color: var(--color-ink-2);
  border: 1px solid var(--color-line);
}
.pcard-desc {
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.55;
  color: var(--color-ink-2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.pcard-arrow {
  flex: none;
  align-self: center;
  color: #c9c1b2;
  font-size: 15px;
}
</style>
