import type { Place } from '../types'

/** 细分只存在于前端，接口仍严格保持 cafe / canteen / spot 三类。 */
export function subCategory(place: Place): string {
  const text = `${place.name} ${(place.tags ?? []).join(' ')}`
  if (place.category === 'spot') return '校园风景'
  if (/便利店|饭团/.test(text)) return '便利店'
  if (/面包|芝士|甜品/.test(text)) return '面包甜品'
  if (/茶百道|奶茶/.test(text)) return '奶茶饮品'
  if (/咖啡/.test(text)) return '咖啡'
  if (/拉面|面食|热干面/.test(text)) return '面食'
  if (/夜宵|22 点|烤冷面/.test(text)) return '小吃夜宵'
  return '食堂正餐'
}
