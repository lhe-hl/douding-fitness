const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** 校验真实存在的本地日历日期字符串（YYYY-MM-DD），拒绝 2026-02-30、非补零、带时间等形式。 */
export function isValidLocalDateString(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false
  const year = Number(value.slice(0, 4))
  const month = Number(value.slice(5, 7))
  const day = Number(value.slice(8, 10))
  if (month < 1 || month > 12) return false
  // new Date(year, month, 0)：month 为 1 基月份时，返回该月最后一天的日期
  const lastDay = new Date(year, month, 0).getDate()
  return day >= 1 && day <= lastDay
}

/** 用户本地时区的今天（YYYY-MM-DD），按本地年月日拼接，禁止 UTC 截断。 */
export function localTodayString(now: Date = new Date()): string {
  const year = String(now.getFullYear())
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** YYYY-MM-DD 字典序与时间序一致，可直接比较。 */
export function isFutureDateString(date: string, today: string): boolean {
  return date > today
}

/** 本地日期平移 N 天（N 可为负），保持本地时区语义。 */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  const shifted = new Date(year, month - 1, day + days)
  const y = String(shifted.getFullYear()).padStart(4, '0')
  const m = String(shifted.getMonth() + 1).padStart(2, '0')
  const d = String(shifted.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}
