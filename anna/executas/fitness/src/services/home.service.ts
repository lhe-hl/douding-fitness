import {
  buildHomeResult,
  isValidHomeInput,
  weekStart,
  type HomeResult,
  type WorkoutDay,
} from '@douding/shared'
import { StorageCallError, type WorkoutStorage } from '../repositories/aps.repository'
import { logError } from '../protocol'

/**
 * getHome 工具操作：一次调用返回首页所需的全部汇总。
 *
 * 实现约定（与 07 任务书一致）：
 * - 键不保证有序、列表结果不含记录正文——先列键取日期，再按需补读正文；
 * - 只补读「本周至今天」与「严格早于今天的前 5 日」两组日期的并集，
 *   today 直接复用该并集中的当日记录，不重复读取；
 * - 正文读取限制并发；列表分页消费全部游标，循环游标与畸形响应整体失败，
 *   禁止把部分结果当作完整统计；
 * - 无效 today、越界或畸形数据以 success:false 前缀错误返回。
 */
export async function handleGetHome(
  args: unknown,
  storage: WorkoutStorage,
  invokeId: string | null,
): Promise<{ success: true; data: HomeResult } | { success: false; error: string }> {
  if (!isValidHomeInput(args)) {
    return { success: false, error: 'INVALID_DATE today 必须为真实存在的本地日历日（YYYY-MM-DD）' }
  }
  const today = args.today
  const startedAt = Date.now()

  let listed: { dates: Set<string>; pages: number; keys: number }
  try {
    listed = await storage.listWorkoutDates(invokeId)
  } catch (error) {
    return { success: false, error: storageFailureMessage(error) }
  }

  const weekStartOfToday = weekStart(today)
  const weekDates: string[] = []
  const recentDates: string[] = []
  for (const date of listed.dates) {
    // 两个范围独立判断：本周内早于今天的日子同时计入 week 与 recent 候选，
    // 否则 recent 前五会漏掉本周较早的训练日（如周一），并集也会多读无用日期
    if (date >= weekStartOfToday && date <= today) weekDates.push(date)
    if (date < today) recentDates.push(date)
  }
  recentDates.sort((a, b) => (a > b ? -1 : 1))
  const recentTop5 = recentDates.slice(0, 5)

  const union = new Set<string>([...weekDates, ...recentTop5])
  let records: Map<string, WorkoutDay>
  try {
    records = await storage.getDays(union, invokeId)
  } catch (error) {
    return { success: false, error: storageFailureMessage(error) }
  }

  // 脱敏诊断：仅记录分页次数、键数、读取数与耗时，不含任何用户内容
  logError(
    `getHome stats: pages=${listed.pages} keys=${listed.keys} reads=${union.size} ms=${Date.now() - startedAt}`,
  )
  return { success: true, data: buildHomeResult([...records.values()], today) }
}

function storageFailureMessage(error: unknown): string {
  if (error instanceof StorageCallError) {
    return `${error.code} ${error.message}`
  }
  return 'STORAGE_UNAVAILABLE 存储读写失败'
}
