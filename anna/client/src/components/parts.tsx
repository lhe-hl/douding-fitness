import type { ComponentType } from 'react'
import {
  ArmIcon,
  BackIcon,
  CardioIcon,
  ChestIcon,
  CoreIcon,
  DumbbellIcon,
  LegIcon,
  ShoulderIcon,
} from './Icons'

/**
 * 训练部位的展示层映射：完整名称、专属矢量图标与浅色圆形背景。
 * 正文与列表使用完整自然名称（腿部训练 / 背部）；柱状图空间有限，允许用简称。
 * 存储值本身不收敛枚举：未知部位回退为原名、通用图标与中性色。
 */

const PART_FULL_NAMES: Record<string, string> = {
  胸: '胸部',
  肩: '肩部',
  背: '背部',
  腿: '腿部',
  手臂: '手臂',
  核心: '核心',
  有氧: '有氧',
}

export function partFullName(part: string): string {
  return PART_FULL_NAMES[part] ?? part
}

/** 正文标题：腿部训练 / 胸部、肩部训练。 */
export function partsTrainingTitle(parts: string[]): string {
  return `${parts.map(partFullName).join('、')}训练`
}

type PartStyle = { bg: string; fg: string; Icon: ComponentType<{ size?: number }> }

const PART_STYLES: Record<string, PartStyle> = {
  胸: { bg: 'var(--red-100)', fg: 'var(--red-600)', Icon: ChestIcon },
  肩: { bg: '#efeaf9', fg: '#7048b7', Icon: ShoulderIcon },
  背: { bg: '#e5f0fa', fg: 'var(--blue-600)', Icon: BackIcon },
  手臂: { bg: '#efeaf9', fg: '#7048b7', Icon: ArmIcon },
  核心: { bg: '#e5f0fa', fg: 'var(--blue-600)', Icon: CoreIcon },
  腿: { bg: 'var(--green-100)', fg: 'var(--green-700)', Icon: LegIcon },
  有氧: { bg: '#fdf0e0', fg: 'var(--orange-500)', Icon: CardioIcon },
}

const FALLBACK_STYLE: PartStyle = { bg: '#eceef2', fg: 'var(--text-secondary)', Icon: DumbbellIcon }

export function partStyle(part: string): PartStyle {
  return PART_STYLES[part] ?? FALLBACK_STYLE
}
