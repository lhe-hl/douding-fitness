import type { HomeInput, HomeResult } from './home'

/** 单日训练记录。date 为用户本地日历日（YYYY-MM-DD），禁止用 UTC 截断替代本地日期。 */
export type WorkoutDay = {
  date: string
  bodyParts: string[]
  durationMinutes: number
  notes: string | null
}

export type SaveDayInput = WorkoutDay

export type GetDayInput = { date: string }

/** 无记录时为 null；仅当确认键不存在时才允许返回 null。 */
export type GetDayResult = WorkoutDay | null

/** 前端训练数据访问入口。适配层负责转换 Anna 工具协议，页面不感知平台响应格式。 */
export interface WorkoutGateway {
  saveDay(input: SaveDayInput): Promise<WorkoutDay>
  getDay(input: GetDayInput): Promise<GetDayResult>
  /** 首页汇总查询：一次调用返回今日、本周与最近训练。 */
  getHome(input: HomeInput): Promise<HomeResult>
}

/** 工具内的操作名（区别于工具 ID）。 */
export const FITNESS_TOOL_OPERATIONS = {
  saveDay: 'saveDay',
  getDay: 'getDay',
  getHome: 'getHome',
} as const

export type FitnessToolOperation =
  (typeof FITNESS_TOOL_OPERATIONS)[keyof typeof FITNESS_TOOL_OPERATIONS]
