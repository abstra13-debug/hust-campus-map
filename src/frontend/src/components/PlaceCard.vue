<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Dish, Place } from '../types'
import { formatDistance } from '../utils'
import AppIcon from './AppIcon.vue'

const props = withDefaults(defineProps<{
  place: Place
  active?: boolean
  distance?: number | null
  dishes?: Dish[]
}>(), { active: false, distance: null, dishes: () => [] })

const emit = defineEmits<{
  select: [id: string]
  detail: [id: string]
  dish: [placeId: string, dishId: string]
}>()

const labels = { cafe: '咖啡饮品', canteen: '校园食堂', spot: '校园风景' }
const icons = { cafe: 'coffee', canteen: 'utensils', spot: 'landmark' }
const signatureDishes = computed(() => props.dishes.filter((dish) => dish.is_signature).slice(0, 3))
const imageFailed = ref(false)
watch(() => props.place.image, () => { imageFailed.value = false })
</script>

<template>
  <article class="pcard" :class="[`pcard--${place.category}`, { 'pcard--active': active }]" :data-id="place.id">
    <button class="pcard-main" type="button" :aria-label="`在地图上选中${place.name}`" @click="emit('select', place.id)">
      <span class="pcard-thumb">
        <img v-if="place.image && !imageFailed" :src="place.image" :alt="place.name" @error="imageFailed = true" />
        <AppIcon v-else :name="icons[place.category]" :size="27" :stroke-width="1.45" />
        <span class="thumb-ring"></span>
      </span>
      <span class="pcard-body">
        <span class="pcard-eyebrow">
          {{ labels[place.category] }}
          <i v-if="distance !== null">·</i>
          <span v-if="distance !== null">{{ formatDistance(distance) }}</span>
        </span>
        <strong class="title-serif">{{ place.name }}</strong>
        <span v-if="place.intro || (place.tags ?? []).length" class="pcard-desc">{{ place.intro || (place.tags ?? []).join(' · ') }}</span>
      </span>
    </button>

    <button class="pcard-open" type="button" :aria-label="`查看${place.name}详情`" @click="emit('detail', place.id)">
      <AppIcon name="chevronRight" :size="17" />
    </button>

    <div v-if="signatureDishes.length" class="pcard-dishes">
      <span class="dish-caption"><AppIcon name="sparkles" :size="12" /> 招牌</span>
      <button
        v-for="dish in signatureDishes"
        :key="dish.id"
        type="button"
        @click="emit('dish', place.id, dish.id)"
      >{{ dish.name }} <b>¥{{ dish.price }}</b></button>
    </div>

    <footer class="pcard-footer">
      <span v-if="place.hours"><AppIcon name="clock" :size="12" /> {{ place.hours }}</span>
      <span v-else-if="(place.tags ?? []).length">{{ (place.tags ?? []).slice(0, 2).join(' · ') }}</span>
      <button type="button" @click="emit('detail', place.id)">看看这里 <AppIcon name="arrowRight" :size="13" /></button>
    </footer>
  </article>
</template>

<style scoped>
.pcard {
  position: relative;
  border: 1px solid var(--color-line);
  border-radius: 17px;
  padding: 13px 13px 0;
  background: var(--color-surface);
  transition: border-color var(--dur-fast), background var(--dur-fast), box-shadow var(--dur-fast), transform var(--dur-fast);
}
.pcard:hover { border-color: #c9bba6; transform: translateY(-1px); }
.pcard--active { border-color: var(--color-primary); background: #fffaf7; box-shadow: 0 0 0 3px rgba(158, 42, 43, 0.11); }
.pcard-main { width: 100%; display: flex; gap: 12px; padding: 0 25px 12px 0; text-align: left; cursor: pointer; }
.pcard-thumb {
  position: relative;
  flex: none;
  width: 65px;
  height: 65px;
  border-radius: 15px;
  display: grid;
  place-items: center;
  overflow: hidden;
  background: var(--color-paper-2);
  color: var(--color-ink-2);
}
.pcard-thumb::before { content: ''; position: absolute; width: 46px; height: 46px; border: 1px solid currentColor; border-radius: 50%; opacity: .12; }
.pcard-thumb img { width: 100%; height: 100%; object-fit: cover; }
.pcard-thumb .app-icon { position: relative; z-index: 1; }
.thumb-ring { position: absolute; inset: 5px; border: 1px solid currentColor; border-radius: 11px; opacity: .08; }
.pcard--cafe .pcard-thumb { background: #eee5d9; color: var(--color-cafe); }
.pcard--canteen .pcard-thumb { background: #f4e4df; color: var(--color-canteen); }
.pcard--spot .pcard-thumb { background: #e2ebe2; color: var(--color-spot); }
.pcard-body { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.pcard-eyebrow { display: flex; align-items: center; gap: 5px; color: var(--color-ink-3); font-size: 10px; line-height: 1.3; }
.pcard-eyebrow i { font-style: normal; }
.pcard-body strong { margin-top: 4px; font-size: 16px; line-height: 1.35; letter-spacing: .2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pcard-desc { margin-top: 5px; font-size: 11.5px; line-height: 1.5; color: var(--color-ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pcard-open { position: absolute; top: 15px; right: 10px; width: 32px; height: 36px; display: grid; place-items: center; color: var(--color-ink-3); cursor: pointer; border-radius: 10px; }
.pcard-open:hover { background: var(--color-paper); color: var(--color-primary); }
.pcard-dishes { display: flex; align-items: center; gap: 5px; overflow-x: auto; padding: 0 0 11px; scrollbar-width: none; }
.pcard-dishes::-webkit-scrollbar { display: none; }
.dish-caption { display: inline-flex; align-items: center; gap: 3px; flex: none; color: var(--color-primary); font-size: 10px; margin-right: 1px; }
.pcard-dishes button { flex: none; min-height: 26px; padding: 3px 8px; border-radius: 7px; background: var(--color-paper); color: var(--color-ink-2); font-size: 10.5px; cursor: pointer; }
.pcard-dishes button:hover { background: var(--color-primary-soft); color: var(--color-primary); }
.pcard-dishes b { color: var(--color-primary); font-weight: 600; margin-left: 2px; }
.pcard-footer { min-height: 32px; margin: 0 -13px; padding: 0 13px; border-top: 1px solid #eee8de; display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--color-ink-3); font-size: 10px; }
.pcard-footer > span { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pcard-footer button { min-height: 32px; display: inline-flex; align-items: center; gap: 3px; flex: none; color: var(--color-primary); font-size: 10.5px; cursor: pointer; }
</style>
