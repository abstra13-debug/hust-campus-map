<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type { Dish, Place } from '../types'
import { DEFAULT_MEAL_CONSTRAINTS, filterDishes, pickDish, type MealKind } from '../utils/meal'
import AppIcon from './AppIcon.vue'

const props = defineProps<{ places: Place[]; dishes: Dish[]; history: string[] }>()
const emit = defineEmits<{
  close: []
  picked: [dishId: string]
  navigate: [placeId: string, dishId: string]
}>()

const constraints = reactive({ ...DEFAULT_MEAL_CONSTRAINTS })
const current = ref<Dish | null>(null)
const localHistory = ref<string[]>([...props.history])
const pool = computed(() => filterDishes(props.dishes, constraints))
const canteen = computed(() => props.places.find((place) => place.id === current.value?.canteen_id) ?? null)

function pick() {
  current.value = pickDish(pool.value, localHistory.value)
  if (current.value) {
    localHistory.value.push(current.value.id)
    if (localHistory.value.length > 20) localHistory.value.shift()
    emit('picked', current.value.id)
  }
}
function reset() {
  Object.assign(constraints, DEFAULT_MEAL_CONSTRAINTS)
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close')
}
watch(() => [constraints.budget, constraints.kind, constraints.signatureOnly], pick)
onMounted(() => {
  pick()
  window.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

const kinds: Array<{ key: MealKind; label: string }> = [
  { key: 'all', label: '都可以' },
  { key: 'noodle', label: '面食' },
  { key: 'rice', label: '米饭' },
  { key: 'snack', label: '小吃' },
]
</script>

<template>
  <div class="meal-backdrop" @click.self="emit('close')">
    <section class="meal" role="dialog" aria-modal="true" aria-label="今天吃什么">
      <button class="meal-close" type="button" aria-label="关闭今天吃什么" @click="emit('close')"><AppIcon name="close" :size="19" /></button>
      <div class="meal-heading">
        <span class="meal-spark"><AppIcon name="sparkles" :size="23" /></span>
        <span class="meal-eyebrow">A LITTLE CAMPUS SURPRISE</span>
        <h2 class="title-serif">今天，吃点什么？</h2>
        <p>把选择交给一点运气，把期待留给下一餐。</p>
      </div>

      <div class="meal-constraints">
        <div class="constraint-row">
          <span><AppIcon name="wallet" :size="14" /> 预算</span>
          <div>
            <button type="button" :class="{ active: constraints.budget === null }" @click="constraints.budget = null">不限</button>
            <button type="button" :class="{ active: constraints.budget === 10 }" @click="constraints.budget = 10">¥10 内</button>
            <button type="button" :class="{ active: constraints.budget === 15 }" @click="constraints.budget = 15">¥15 内</button>
          </div>
        </div>
        <div class="constraint-row">
          <span><AppIcon name="utensils" :size="14" /> 想吃</span>
          <div>
            <button v-for="kind in kinds" :key="kind.key" type="button" :class="{ active: constraints.kind === kind.key }" @click="constraints.kind = kind.key">{{ kind.label }}</button>
          </div>
        </div>
        <label class="signature-toggle">
          <span><AppIcon name="check" :size="14" /> 只从招牌菜里选</span>
          <input v-model="constraints.signatureOnly" type="checkbox" />
          <i></i>
        </label>
      </div>

      <div v-if="current && canteen" class="meal-result">
        <div class="result-top"><span>{{ canteen.name }}</span><small>{{ current.is_signature ? '同学推荐的招牌菜' : '今天的小幸运' }}</small></div>
        <div class="result-main">
          <div><span class="result-label">就吃这个</span><h3 class="title-serif">{{ current.name }}</h3></div>
          <strong><i>¥</i>{{ current.price }}</strong>
        </div>
        <p>{{ current.reason || '无需纠结，就去尝尝这一份吧。' }}</p>
        <div class="result-actions">
          <button type="button" class="again" @click="pick"><AppIcon name="refresh" :size="17" /> 换一个</button>
          <button type="button" class="go" @click="emit('navigate', canteen.id, current.id)"><AppIcon name="navigation" :size="17" /> 就去这里</button>
        </div>
      </div>
      <div v-else class="meal-empty">
        <AppIcon name="utensils" :size="30" />
        <h3>这一组条件还没找到菜</h3>
        <p>放宽预算或换个种类，美味马上回来。</p>
        <button type="button" @click="reset">清空条件，重新抽</button>
      </div>
      <div class="meal-footnote">NO MORE INDECISION · 好好吃饭，好好生活</div>
    </section>
  </div>
</template>

<style scoped>
.meal-backdrop { position: absolute; inset: 0; z-index: 75; display: flex; align-items: flex-end; justify-content: center; background: rgba(31,28,24,.4); backdrop-filter: blur(5px); }
.meal { position: relative; width: 100%; max-height: 94%; overflow-y: auto; padding: 27px 20px calc(17px + env(safe-area-inset-bottom)); border-radius: 27px 27px 0 0; background: var(--color-surface); box-shadow: 0 -20px 60px rgba(30,25,20,.18); animation: meal-in .3s var(--ease-out); }
@keyframes meal-in { from { opacity: 0; transform: translateY(35px) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
.meal-close { position: absolute; top: 15px; right: 15px; width: 40px; height: 40px; display: grid; place-items: center; border-radius: 50%; background: var(--color-paper); color: var(--color-ink-2); cursor: pointer; }
.meal-heading { text-align: center; }
.meal-spark { width: 46px; height: 46px; margin: 0 auto 10px; display: grid; place-items: center; border: 1px solid #d9b8aa; border-radius: 50%; color: var(--color-primary); background: var(--color-primary-soft); }
.meal-eyebrow { color: var(--color-primary); font-family: Georgia,serif; font-size: 8px; letter-spacing: 2px; }
.meal-heading h2 { margin: 5px 0 6px; font-size: 27px; }
.meal-heading p { margin: 0; color: var(--color-ink-2); font-size: 11px; }
.meal-constraints { margin: 20px 0 15px; padding: 12px 14px; border-radius: 16px; background: var(--color-paper); }
.constraint-row { display: flex; align-items: center; gap: 10px; margin: 4px 0 10px; }
.constraint-row > span, .signature-toggle > span { width: 50px; flex: none; display: flex; align-items: center; gap: 5px; color: var(--color-ink-2); font-size: 10.5px; }
.constraint-row > div { flex: 1; display: flex; gap: 5px; }
.constraint-row button { flex: 1; min-height: 31px; padding: 4px 6px; border-radius: 8px; border: 1px solid var(--color-line); background: white; color: var(--color-ink-2); font-size: 10px; cursor: pointer; }
.constraint-row button.active { border-color: var(--color-primary); background: var(--color-primary-soft); color: var(--color-primary); font-weight: 600; }
.signature-toggle { position: relative; display: flex; align-items: center; justify-content: space-between; min-height: 28px; cursor: pointer; }
.signature-toggle > span { width: auto; }
.signature-toggle input { position: absolute; opacity: 0; }
.signature-toggle i { position: relative; width: 35px; height: 21px; border-radius: 20px; background: #d4cec4; transition: background .2s; }
.signature-toggle i::after { content: ''; position: absolute; top: 3px; left: 3px; width: 15px; height: 15px; border-radius: 50%; background: white; transition: transform .2s; box-shadow: 0 1px 3px rgba(0,0,0,.15); }
.signature-toggle input:checked + i { background: var(--color-primary); }
.signature-toggle input:checked + i::after { transform: translateX(14px); }
.signature-toggle input:focus-visible + i { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.meal-result { padding: 18px; border: 1px solid #d8b5aa; border-radius: 19px; background: linear-gradient(145deg,#fffdfb,#fff7f1); box-shadow: 0 9px 25px rgba(120,60,40,.08); animation: result-pop .26s var(--ease-out); }
@keyframes result-pop { from { transform: scale(.96); opacity: .4; } to { transform: scale(1); opacity: 1; } }
.result-top { display: flex; justify-content: space-between; align-items: center; gap: 10px; color: var(--color-primary); font-size: 11px; }
.result-top small { color: var(--color-ink-3); font-size: 9px; }
.result-main { display: flex; align-items: flex-end; justify-content: space-between; margin: 17px 0 9px; }
.result-label { color: var(--color-ink-3); font-size: 9px; letter-spacing: 2px; }
.result-main h3 { margin: 3px 0 0; font-size: 32px; line-height: 1.15; }
.result-main strong { color: var(--color-primary); font-family: Georgia,serif; font-size: 32px; font-weight: 500; }
.result-main strong i { font-size: 14px; font-style: normal; }
.meal-result > p { min-height: 34px; margin: 0; color: var(--color-ink-2); font-size: 11.5px; line-height: 1.65; }
.result-actions { display: flex; gap: 9px; margin-top: 17px; }
.result-actions button { flex: 1; min-height: 44px; display: flex; align-items: center; justify-content: center; gap: 6px; border-radius: 12px; font-size: 12px; font-weight: 600; cursor: pointer; }
.result-actions .again { border: 1px solid var(--color-line); background: white; color: var(--color-ink-2); }
.result-actions .go { background: var(--color-primary); color: white; box-shadow: var(--shadow-float); }
.meal-empty { padding: 27px 15px; text-align: center; color: var(--color-ink-3); }
.meal-empty h3 { margin: 10px 0 4px; color: var(--color-ink); font-size: 15px; }
.meal-empty p { margin: 0; font-size: 11px; }
.meal-empty button { min-height: 40px; margin-top: 15px; padding: 0 15px; border-radius: 10px; background: var(--color-primary); color: white; font-size: 11px; cursor: pointer; }
.meal-footnote { margin-top: 15px; text-align: center; color: #b0a696; font-family: Georgia,serif; font-size: 8px; letter-spacing: 1.5px; }
@media (min-width: 600px) {
  .meal-backdrop { align-items: center; padding: 24px; }
  .meal { width: 480px; border-radius: 27px; padding: 29px 25px 18px; animation-name: meal-desktop-in; }
  @keyframes meal-desktop-in { from { opacity: 0; transform: translateY(14px) scale(.96); } to { opacity: 1; transform: translateY(0) scale(1); } }
}
</style>
