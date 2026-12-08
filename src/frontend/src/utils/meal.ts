import type { Dish } from '../types'

export type MealKind = 'all' | 'noodle' | 'rice' | 'snack'

export interface MealConstraints {
  budget: number | null
  kind: MealKind
  signatureOnly: boolean
}

/** 菜品分类只在前端派生，不修改团队约定的数据字段。 */
export function mealKind(dish: Dish): Exclude<MealKind, 'all'> {
  if (/面|粉/.test(dish.name)) return 'noodle'
  if (/饭|牛腩|时蔬|红烧肉/.test(dish.name)) return 'rice'
  return 'snack'
}

export function filterDishes(dishes: Dish[], constraints: MealConstraints): Dish[] {
  return dishes.filter((dish) => {
    if (constraints.budget !== null && dish.price > constraints.budget) return false
    if (constraints.signatureOnly && !dish.is_signature) return false
    if (constraints.kind !== 'all' && mealKind(dish) !== constraints.kind) return false
    return true
  })
}

/**
 * 等概率抽取；候选充足时避免立即重复。
 * 即使只剩同一道菜，也绝不会让它连续出现三次。
 */
export function pickDish(pool: Dish[], history: string[]): Dish | null {
  if (!pool.length) return null
  let candidates = pool
  const last = history.at(-1)
  const previous = history.at(-2)

  if (last && previous === last) {
    const withoutLastTwo = pool.filter((dish) => dish.id !== last)
    if (withoutLastTwo.length) candidates = withoutLastTwo
    else return null
  } else if (last && pool.length > 1) {
    candidates = pool.filter((dish) => dish.id !== last)
  }

  return candidates[Math.floor(Math.random() * candidates.length)] ?? null
}

export const DEFAULT_MEAL_CONSTRAINTS: MealConstraints = {
  budget: null,
  kind: 'all',
  signatureOnly: false,
}
