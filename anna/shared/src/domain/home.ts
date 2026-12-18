import type { HomeResult, HomeSummary } from '../contracts/home'
import type { WorkoutDay } from '../contracts/workout'
import { isFutureDateString, isValidLocalDateString } from './date'
import { parseSaveDayInput } from './workout'

/**
 * 周区间与首页汇总纯函数。
 * 周一为一周之始，周日仍属当前周（上一周的周一算起）。
 */

/** 计算某本地日期所在周的周一（YYYY-MM-DD）。周日归属上一周一开头的周。 */
export function weekStart(date: string): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  const weekday = new Date(year, month - 1, day).getDay() // 0=周日
  const offset = (weekday + 6) % 7 // 周一=0 ... 周日=6
  const monday = new Date(year, month - 1, day - offset)
  const y = String(monday.getFullYear()).padStart(4, '0')
  const m = String(monday.getMonth() + 1).padStart(2, '0')
  const d = String(monday.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function shiftDate(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  const shifted = new Date(year, month - 1, day + days)
  const y = String(shifted.getFullYear()).padStart(4, '0')
  const m = String(shifted.getMonth() + 1).padStart(2, '0')
  const d = String(shifted.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** 本周七天（周一至周日）的日期序列。 */
export function weekDates(today: string): string[] {
  const start = weekStart(today)
  return Array.from({ length: 7 }, (_, index) => shiftDate(start, index))
}

/** 本周统计：天数与总分钟取自同一组记录，按日期去重后统计。 */
export function homeWeekStats(week: Array<{ date: string; durationMinutes: number }>): {
  days: number
  minutes: number
} {
  const unique = new Map<string, number>()
  for (const item of week) {
    unique.set(item.date, item.durationMinutes)
  }
  let minutes = 0
  for (const value of unique.values()) minutes += value
  return { days: unique.size, minutes }
}

export type WeekDaySlot = {
  date: string
  /** 当日记录；无记录为 null（休息日或未来日）。 */
  summary: { bodyParts: string[]; durationMinutes: number } | null
  isToday: boolean
  isFuture: boolean
}

/** 把周内记录映射到周一至周日七个槽位，供图表渲染；未来日由调用方禁用。 */
export function weekSlots(
  week: Array<{ date: string; bodyParts: string[]; durationMinutes: number }>,
  today: string,
): WeekDaySlot[] {
  const byDate = new Map(week.map((item) => [item.date, item]))
  return weekDates(today).map((date) => {
    const record = byDate.get(date)
    return {
      date,
      summary: record ? { bodyParts: record.bodyParts, durationMinutes: record.durationMinutes } : null,
      isToday: date === today,
      isFuture: isFutureDateString(date, today),
    }
  })
}

const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'] as const

/** 本地日期的中文星期名（如「星期五」）。 */
export function weekdayLabel(date: string): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  return `星期${WEEKDAY_NAMES[new Date(year, month - 1, day).getDay()] ?? ''}`
}

/** 短星期名（图表日标签用，如「五」）。 */
export function weekdayShort(date: string): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  return WEEKDAY_NAMES[new Date(year, month - 1, day).getDay()] ?? ''
}

/** 历史日期显示：同年省略年份，跨年带年份（如「2026年12月31日」）。 */
export function formatDateLabel(date: string, today: string): string {
  const recordYear = date.slice(0, 4)
  const currentYear = today.slice(0, 4)
  const monthDay = `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`
  return recordYear === currentYear ? monthDay : `${recordYear}年${monthDay}`
}

/** 问候语按本地小时分段（参考基准：14:26 → 下午好）。 */
export function greetingText(hour: number): string {
  if (hour >= 5 && hour < 11) return '早上好'
  if (hour >= 11 && hour < 14) return '中午好'
  if (hour >= 14 && hour < 18) return '下午好'
  if (hour >= 18 && hour < 23) return '晚上好'
  return '夜深了'
}

/** 校验 getHome 输入的 today。 */
export function isValidHomeInput(raw: unknown): raw is HomeInput {
  if (typeof raw !== 'object' || raw === null) return false
  const today = (raw as { today?: unknown }).today
  return typeof today === 'string' && isValidLocalDateString(today)
}

type HomeInput = { today: string }

type HomeSummaryLike = HomeSummary

function toSummary(day: WorkoutDay): HomeSummary {
  return { date: day.date, bodyParts: day.bodyParts, durationMinutes: day.durationMinutes }
}

/**
 * 由一组按日记录组装首页汇总。工具端与模拟适配器共用本函数，
 * 保证两端统计语义一致：按日期去重，本周取周一至今天，recent 取
 * 严格早于今天的前 5 日（降序），today 直接复用当日完整记录（含备注）。
 */
export function buildHomeResult(records: WorkoutDay[], today: string): HomeResult {
  const byDate = new Map<string, WorkoutDay>()
  for (const record of records) {
    if (!byDate.has(record.date)) byDate.set(record.date, record)
  }

  const weekStartOfToday = weekStart(today)
  const week: HomeSummary[] = []
  const recent: HomeSummary[] = []
  for (const [date, record] of byDate) {
    if (date >= weekStartOfToday && date <= today) week.push(toSummary(record))
    if (date < today) recent.push(toSummary(record))
  }
  week.sort((a, b) => (a.date < b.date ? -1 : 1))
  recent.sort((a, b) => (a.date > b.date ? -1 : 1))

  const todayRecord = byDate.get(today)
  return {
    today: todayRecord ? { ...todayRecord } : null,
    week,
    recent: recent.slice(0, 5),
  }
}

function parseSummary(raw: unknown): HomeSummary | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { date, bodyParts, durationMinutes } = raw as {
    date?: unknown
    bodyParts?: unknown
    durationMinutes?: unknown
  }
  if (typeof date !== 'string' || !isValidLocalDateString(date)) return null
  if (!Array.isArray(bodyParts)) return null
  const parts: string[] = []
  for (const part of bodyParts) {
    if (typeof part !== 'string' || part.trim() === '') return null
    parts.push(part)
  }
  if (parts.length === 0) return null
  if (
    typeof durationMinutes !== 'number' ||
    !Number.isInteger(durationMinutes) ||
    durationMinutes < 1 ||
    durationMinutes > 600
  ) {
    return null
  }
  return { date, bodyParts: parts, durationMinutes }
}

/**
 * 校验 getHome 应答：拒绝缺字段、重复日、周区间外的日期、与今日记录
 * 不一致的集合关系。显式 null 与空数组才表示相应空状态。
 * 不要求应答有序；消费方按需排序。today 为完整训练记录（含备注）。
 */
export function parseHomeResult(
  raw: unknown,
  today: string,
): { ok: true; value: HomeResult } | { ok: false; error: string } {
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: '应答必须为对象' }
  const { today: todayField, week, recent } = raw as {
    today?: unknown
    week?: unknown
    recent?: unknown
  }
  if (!('today' in raw)) return { ok: false, error: '应答缺少 today 字段' }

  let todayRecord: WorkoutDay | null = null
  if (todayField !== null) {
    const parsed = parseSaveDayInput(todayField)
    if (!parsed.ok || parsed.value.date !== today) {
      return { ok: false, error: 'today 记录日期与请求不一致' }
    }
    todayRecord = parsed.value
  }

  if (!Array.isArray(week)) return { ok: false, error: 'week 必须为数组' }
  if (!Array.isArray(recent)) return { ok: false, error: 'recent 必须为数组' }

  const weekStartOfToday = weekStart(today)
  const weekItems: HomeSummary[] = []
  const weekDates = new Set<string>()
  for (const item of week) {
    const parsed = parseSummary(item)
    if (parsed == null) return { ok: false, error: 'week 含无效条目' }
    if (parsed.date < weekStartOfToday || parsed.date > today) {
      return { ok: false, error: 'week 含周区间外的日期' }
    }
    if (weekDates.has(parsed.date)) return { ok: false, error: 'week 含重复日期' }
    weekDates.add(parsed.date)
    weekItems.push(parsed)
  }
  const hasTodayInWeek = weekDates.has(today)
  if (todayRecord != null && !hasTodayInWeek) {
    return { ok: false, error: 'today 有记录但 week 缺少今日' }
  }
  if (todayRecord == null && hasTodayInWeek) {
    return { ok: false, error: 'today 无记录但 week 含今日' }
  }

  const recentItems: HomeSummary[] = []
  const recentDates = new Set<string>()
  for (const item of recent) {
    const parsed = parseSummary(item)
    if (parsed == null) return { ok: false, error: 'recent 含无效条目' }
    if (parsed.date >= today) return { ok: false, error: 'recent 含今日或未来日期' }
    if (recentDates.has(parsed.date)) return { ok: false, error: 'recent 含重复日期' }
    recentDates.add(parsed.date)
    recentItems.push(parsed)
  }

  return { ok: true, value: { today: todayRecord, week: weekItems, recent: recentItems } }
}
