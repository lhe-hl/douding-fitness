import type { WorkoutDay } from '@douding/shared'

/**
 * 今日编辑入口的数据新鲜度决策（H06 回归）。
 *
 * 背景：保存与单日读回成功后，首页 getHome 汇总可能刷新失败。
 * 此时首页显示旧快照（含"上次更新"横幅），编辑入口不得再拿旧快照回填。
 *
 * 规则：
 * - getHome 成功 → 记录"该汇总对哪个今天有效"与当天的今日快照；
 * - 保存读回成功 → 记录最新读回值（唯一可信的最新数据）；
 * - 汇总过期（刷新失败）、跨日、从未成功或刷新中 → 一律先 getDay 确认目标日，
 *   禁止直接用旧快照打开编辑器；
 * - getDay 读取失败 → 不打开编辑器（不得用空表单覆盖可能存在的记录）。
 */
export class TodayEntryController {
  /** 最近一次 getHome 成功时对应的本地今天。跨日后自动失效。 */
  private homeFreshFor: string | null = null
  /** 最新可信的按日记录（来自保存读回或成功的 getHome）。 */
  private latest: { date: string; record: WorkoutDay | null } | null = null

  /** getHome 成功：记录汇总生效的今天与今日记录快照。 */
  markHomeSuccess(today: string, record: WorkoutDay | null): void {
    this.homeFreshFor = today
    this.latest = { date: today, record }
  }

  /** 保存读回成功或 getDay 确认成功：更新最新可信记录。 */
  markLatest(date: string, record: WorkoutDay | null): void {
    this.latest = { date, record }
  }

  /** 汇总是否对当前今天有效（跨日自动失效）。 */
  isHomeFresh(today: string): boolean {
    return this.homeFreshFor === today
  }

  /** 持有该日最新记录时返回它（null 表示确认无记录）；未知返回 undefined。 */
  getLatest(date: string): WorkoutDay | null | undefined {
    return this.latest?.date === date ? this.latest.record : undefined
  }

  /**
   * 是否可以不经确认直接打开编辑器：
   * 汇总对当前今天有效、本次无刷新失败、且持有同日最新记录。
   * 任一条件不满足都必须先 getDay 确认。
   */
  canOpenDirectly(today: string, homeHasError: boolean): boolean {
    return (
      this.homeFreshFor === today && !homeHasError && this.latest != null && this.latest.date === today
    )
  }
}
