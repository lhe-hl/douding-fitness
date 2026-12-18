import type { WorkoutDay } from './workout'

/** 首页汇总条目：不含备注与动作，仅用于周统计与历史列表。 */
export type HomeSummary = Pick<WorkoutDay, 'date' | 'bodyParts' | 'durationMinutes'>

export type HomeInput = { today: string }

/**
 * getHome 汇总结果。
 * week 为本周周一至今天内实际有记录的日子（升序），recent 为严格早于今天的
 * 最近若干日（降序）。显式 null 与空数组才表示相应空状态。
 */
export type HomeResult = {
  today: WorkoutDay | null
  week: HomeSummary[]
  recent: HomeSummary[]
}

/** 运行时校验失败信息。 */
export type HomeParseFailure = { field: string; message: string }

export type ParseHomeResult =
  | { ok: true; value: HomeResult }
  | { ok: false; error: HomeParseFailure }
