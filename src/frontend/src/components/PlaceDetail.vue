<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Dish, Place } from '../types'
import { formatDistance } from '../utils'
import AppIcon from './AppIcon.vue'

const props = withDefaults(defineProps<{
  place: Place
  dishes?: Dish[]
  distance?: number | null
  initialDishId?: string | null
}>(), { dishes: () => [], distance: null, initialDishId: null })
const emit = defineEmits<{ close: []; navigate: [place: Place] }>()

const labels = { cafe: '咖啡与饮品', canteen: '校园食堂', spot: '校园打卡点' }
const icons = { cafe: 'coffee', canteen: 'utensils', spot: 'landmark' }
const filter = ref<'all' | 'signature' | 'budget'>('all')
const rootEl = ref<HTMLElement | null>(null)
const imageFailed = ref(false)
const filteredDishes = computed(() => props.dishes.filter((dish) => {
  if (filter.value === 'signature') return dish.is_signature
  if (filter.value === 'budget') return dish.price <= 10
  return true
}))
const signatureCount = computed(() => props.dishes.filter((dish) => dish.is_signature).length)

async function scrollToDish(id?: string | null) {
  await nextTick()
  rootEl.value?.scrollTo({ top: 0 })
  if (!id) return
  filter.value = 'all'
  await nextTick()
  rootEl.value?.querySelector(`[data-dish="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}
watch(() => props.place.id, () => {
  filter.value = 'all'
  imageFailed.value = false
  scrollToDish(props.initialDishId)
})
watch(() => props.initialDishId, (id) => scrollToDish(id))

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close')
}
onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  scrollToDish(props.initialDishId)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="detail-backdrop" @click.self="emit('close')">
    <article ref="rootEl" class="detail" role="dialog" aria-modal="true" :aria-label="`${place.name}详情`">
      <header class="detail-nav">
        <button type="button" class="round-button" aria-label="返回地图" @click="emit('close')"><AppIcon name="chevronLeft" /></button>
        <span>地点详情</span>
        <span class="detail-nav-mark">HUST</span>
      </header>

      <div class="detail-scroll">
        <section class="detail-hero" :class="`detail-hero--${place.category}`">
          <img v-if="place.image && !imageFailed" :src="place.image" :alt="place.name" @error="imageFailed = true" />
          <template v-else>
            <span class="hero-grid"></span>
            <span class="hero-orbit hero-orbit--one"></span>
            <span class="hero-orbit hero-orbit--two"></span>
            <span class="hero-building"><AppIcon :name="icons[place.category]" :size="58" :stroke-width="1.05" /></span>
            <span class="hero-caption">HUST · CAMPUS FIELD NOTES</span>
          </template>
          <span class="hero-category">{{ labels[place.category] }}</span>
        </section>

        <div class="detail-content">
          <section class="detail-intro">
            <div class="detail-kicker"><span></span> 华科校园生活指南</div>
            <h1 class="title-serif">{{ place.name }}</h1>
            <p>{{ place.intro || '一起去发现校园里的日常风景。' }}</p>
            <div class="detail-tags">
              <span v-for="tag in place.tags ?? []" :key="tag"># {{ tag }}</span>
              <span v-if="place.floors">{{ place.floors }}</span>
            </div>
            <dl class="detail-facts">
              <div v-if="place.hours">
                <dt><AppIcon name="clock" :size="17" /> 开放时间</dt>
                <dd>{{ place.hours }}</dd>
              </div>
              <div v-if="distance !== null">
                <dt><AppIcon name="walk" :size="17" /> 与你的距离</dt>
                <dd>约 {{ formatDistance(distance) }}</dd>
              </div>
              <div>
                <dt><AppIcon name="locate" :size="17" /> 所在校区</dt>
                <dd>华中科技大学 · 主校区</dd>
              </div>
            </dl>
          </section>

          <section v-if="place.category === 'canteen'" class="dish-section">
            <div class="section-heading">
              <div>
                <span class="section-eyebrow">CANTEEN FAVORITES</span>
                <h2 class="title-serif">来这吃什么</h2>
              </div>
              <span>{{ signatureCount }} 道招牌</span>
            </div>
            <div class="dish-filters" aria-label="菜品筛选">
              <button type="button" :class="{ active: filter === 'all' }" @click="filter = 'all'">全部 {{ dishes.length }}</button>
              <button type="button" :class="{ active: filter === 'signature' }" @click="filter = 'signature'">招牌菜</button>
              <button type="button" :class="{ active: filter === 'budget' }" @click="filter = 'budget'">10 元以内</button>
            </div>
            <div v-if="filteredDishes.length" class="dish-list">
              <article v-for="(dish, index) in filteredDishes" :key="dish.id" class="dish-row" :data-dish="dish.id">
                <span class="dish-index">{{ String(index + 1).padStart(2, '0') }}</span>
                <div class="dish-info">
                  <div><h3>{{ dish.name }}</h3><span v-if="dish.is_signature">招牌</span></div>
                  <p>{{ dish.reason || '食堂里的日常好味道。' }}</p>
                  <small v-if="dish.recommend_count">{{ dish.recommend_count }} 位同学推荐</small>
                </div>
                <strong class="dish-price"><i>¥</i>{{ dish.price }}</strong>
              </article>
            </div>
            <div v-else class="dish-empty">这个条件下还没有菜品，换个筛选看看。</div>
          </section>

          <section v-else class="field-note">
            <AppIcon name="compass" :size="24" />
            <div><h2 class="title-serif">给自己一点校园时间</h2><p>{{ place.category === 'cafe' ? '带上一本书或电脑，选一个喜欢的位置慢慢坐。' : '不必赶路，顺着梧桐树影走过去，就是今天的小收获。' }}</p></div>
          </section>
        </div>
      </div>

      <footer class="detail-action">
        <div><span>准备好出发了吗</span><small>从当前位置或指定起点步行前往</small></div>
        <button type="button" @click="emit('navigate', place)"><AppIcon name="navigation" :size="18" /> 导航到这里</button>
      </footer>
    </article>
  </div>
</template>

<style scoped>
.detail-backdrop { position: absolute; inset: 0; z-index: 70; background: rgba(30, 28, 24, .24); backdrop-filter: blur(3px); }
.detail { position: absolute; inset: 0; background: var(--color-surface); display: flex; flex-direction: column; animation: detail-in .28s var(--ease-out); }
@keyframes detail-in { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: translateY(0); } }
.detail-nav { flex: none; height: calc(58px + env(safe-area-inset-top)); padding: env(safe-area-inset-top) 15px 0; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--color-line); background: rgba(255,255,255,.95); font-size: 13px; font-weight: 600; }
.round-button { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; cursor: pointer; }
.round-button:hover { background: var(--color-paper); }
.detail-nav-mark { font-family: Georgia, serif; font-size: 11px; letter-spacing: 2px; color: var(--color-primary); width: 40px; text-align: right; }
.detail-scroll { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.detail-hero { position: relative; height: 220px; overflow: hidden; display: grid; place-items: center; background: #ede3d5; color: var(--color-cafe); }
.detail-hero--canteen { background: #eee0d8; color: var(--color-canteen); }
.detail-hero--spot { background: #dfe9df; color: var(--color-spot); }
.detail-hero > img { width: 100%; height: 100%; object-fit: cover; }
.hero-grid { position: absolute; inset: 0; opacity: .18; background-image: linear-gradient(currentColor 1px,transparent 1px),linear-gradient(90deg,currentColor 1px,transparent 1px); background-size: 36px 36px; transform: perspective(300px) rotateX(58deg) scale(1.5); transform-origin: bottom; }
.hero-orbit { position: absolute; border: 1px solid currentColor; border-radius: 50%; opacity: .14; }
.hero-orbit--one { width: 260px; height: 260px; top: -95px; right: -50px; }
.hero-orbit--two { width: 180px; height: 180px; bottom: -105px; left: -35px; }
.hero-building { position: relative; width: 126px; height: 105px; display: grid; place-items: center; border: 1px solid currentColor; border-radius: 60px 60px 15px 15px; background: rgba(255,255,255,.25); box-shadow: 12px 12px 0 rgba(255,255,255,.2); }
.hero-caption { position: absolute; bottom: 21px; font-family: Georgia,serif; font-size: 9px; letter-spacing: 2.2px; opacity: .65; }
.hero-category { position: absolute; left: 18px; top: 18px; border: 1px solid currentColor; border-radius: 999px; padding: 5px 10px; background: rgba(255,255,255,.45); font-size: 10px; }
.detail-content { padding: 25px 20px 30px; }
.detail-kicker { display: flex; align-items: center; gap: 7px; color: var(--color-primary); font-size: 10px; letter-spacing: 1px; }
.detail-kicker span { width: 18px; height: 1px; background: var(--color-primary); }
.detail-intro h1 { margin: 9px 0 10px; font-size: 29px; line-height: 1.25; }
.detail-intro > p { margin: 0; color: var(--color-ink-2); font-size: 13px; line-height: 1.85; }
.detail-tags { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 15px; }
.detail-tags span { padding: 5px 9px; border-radius: 7px; background: var(--color-paper); color: var(--color-ink-2); font-size: 10.5px; }
.detail-facts { margin: 22px 0 0; padding: 5px 0; border-top: 1px solid var(--color-line); border-bottom: 1px solid var(--color-line); }
.detail-facts > div { display: flex; align-items: center; justify-content: space-between; gap: 14px; min-height: 43px; }
.detail-facts dt { display: flex; align-items: center; gap: 7px; color: var(--color-ink-2); font-size: 11.5px; }
.detail-facts dd { margin: 0; font-size: 11.5px; text-align: right; }
.dish-section { margin-top: 29px; }
.section-heading { display: flex; align-items: flex-end; justify-content: space-between; }
.section-eyebrow { color: var(--color-primary); font-family: Georgia,serif; font-size: 8px; letter-spacing: 1.8px; }
.section-heading h2 { margin: 4px 0 0; font-size: 21px; }
.section-heading > span { color: var(--color-ink-3); font-size: 10.5px; }
.dish-filters { display: flex; gap: 7px; margin: 15px 0 8px; }
.dish-filters button { min-height: 32px; padding: 5px 12px; border-radius: 999px; border: 1px solid var(--color-line); color: var(--color-ink-2); font-size: 11px; cursor: pointer; }
.dish-filters button.active { background: var(--color-ink); border-color: var(--color-ink); color: white; }
.dish-row { display: flex; align-items: flex-start; gap: 11px; padding: 17px 0; border-bottom: 1px solid #eee8de; scroll-margin: 100px; }
.dish-index { padding-top: 2px; font-family: Georgia,serif; color: #b8ac9a; font-size: 12px; }
.dish-info { flex: 1; min-width: 0; }
.dish-info > div { display: flex; align-items: center; gap: 7px; }
.dish-info h3 { margin: 0; font-size: 14px; }
.dish-info > div span { padding: 1px 5px; border-radius: 4px; background: var(--color-primary-soft); color: var(--color-primary); font-size: 8.5px; }
.dish-info p { margin: 5px 0; color: var(--color-ink-2); font-size: 11px; line-height: 1.6; }
.dish-info small { color: var(--color-ink-3); font-size: 9px; }
.dish-price { color: var(--color-primary); font-family: Georgia,serif; font-size: 21px; font-weight: 500; }
.dish-price i { font-size: 11px; font-style: normal; margin-right: 2px; }
.dish-empty { padding: 30px 0; text-align: center; color: var(--color-ink-3); font-size: 12px; }
.field-note { display: flex; gap: 13px; margin-top: 27px; padding: 18px; border-radius: 15px; background: var(--color-paper); color: var(--color-spot); }
.field-note h2 { margin: 0 0 5px; font-size: 16px; }
.field-note p { margin: 0; color: var(--color-ink-2); font-size: 11px; line-height: 1.7; }
.detail-action { flex: none; padding: 13px 16px calc(13px + env(safe-area-inset-bottom)); border-top: 1px solid var(--color-line); background: rgba(255,255,255,.97); display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.detail-action > div { display: flex; flex-direction: column; gap: 3px; }
.detail-action span { font-size: 11.5px; font-weight: 600; }
.detail-action small { color: var(--color-ink-3); font-size: 8.5px; }
.detail-action button { flex: none; min-height: 44px; padding: 0 16px; border-radius: 13px; display: flex; align-items: center; gap: 7px; background: var(--color-primary); color: white; box-shadow: var(--shadow-float); font-size: 12px; font-weight: 600; cursor: pointer; }

@media (min-width: 960px) {
  .detail-backdrop { background: rgba(30,28,24,.12); }
  .detail { inset: 24px 24px 24px auto; width: 450px; border-radius: 24px; overflow: hidden; box-shadow: 0 22px 65px rgba(44,35,26,.22); animation-name: detail-desktop-in; }
  @keyframes detail-desktop-in { from { opacity: 0; transform: translateX(22px); } to { opacity: 1; transform: translateX(0); } }
  .detail-nav { height: 58px; padding-top: 0; }
  .detail-hero { height: 205px; }
}
</style>
