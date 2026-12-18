import {
  buildHomeResult,
  isValidHomeInput,
  weekStart,
  type GetDayInput,
  type GetDayResult,
  type HomeInput,
  type HomeResult,
  type WorkoutDay,
  type WorkoutGateway,
} from '@douding/shared'

export type MockFailureMode = 'none' | 'save' | 'get' | 'home'

/**
 * 本地内存模拟适配器：仅用于 dev:web。
 * 与真实适配器实现同一契约（saveDay/getDay/getHome 共用同一份内存数据），
 * 页面可切换故障注入以演练失败与重试。
 */
export class MockWorkoutGateway implements WorkoutGateway {
  readonly store = new Map<string, WorkoutDay>()
  failureMode: MockFailureMode = 'none'

  async saveDay(input: WorkoutDay): Promise<WorkoutDay> {
    if (this.failureMode === 'save') {
      throw new Error('MOCK_FAILURE 模拟保存失败（故障注入开启中）')
    }
    const saved: WorkoutDay = {
      date: input.date,
      bodyParts: [...input.bodyParts],
      durationMinutes: input.durationMinutes,
      notes: input.notes,
    }
    this.store.set(saved.date, saved)
    return { ...saved }
  }

  async getDay(input: GetDayInput): Promise<GetDayResult> {
    if (this.failureMode === 'get') {
      throw new Error('MOCK_FAILURE 模拟读取失败（故障注入开启中）')
    }
    const found = this.store.get(input.date)
    return found != null ? { ...found } : null
  }

  async getHome(input: HomeInput): Promise<HomeResult> {
    if (this.failureMode === 'home') {
      throw new Error('MOCK_FAILURE 模拟首页汇总失败（故障注入开启中）')
    }
    if (!isValidHomeInput(input)) {
      throw new Error('INVALID_DATE today 必须为真实存在的本地日历日（YYYY-MM-DD）')
    }
    return buildHomeResult([...this.store.values()], input.today)
  }
}

/** 填充演示数据：供 dev:web 的 ?seed=demo 显式开发入口使用，不进入正式路径。 */
export function seedDemoData(gateway: MockWorkoutGateway, today: string): void {
  const add = (date: string, bodyParts: string[], minutes: number, notes: string | null = null) => {
    gateway.store.set(date, { date, bodyParts, durationMinutes: minutes, notes })
  }
  const shift = (base: string, offsetDays: number): string => {
    const [year, month, day] = base.split('-').map(Number) as [number, number, number]
    const date = new Date(year, month - 1, day + offsetDays)
    const y = String(date.getFullYear()).padStart(4, '0')
    const m = String(date.getMonth() + 1).padStart(2, '0')
    const d = String(date.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  gateway.store.clear()
  const monday = weekStart(today)
  // 本周一（胸 35）与周三（背 50）：仅在不晚于今天时加入，避免未来日记录
  if (monday <= today) add(monday, ['胸'], 35)
  const wednesday = shift(monday, 2)
  if (wednesday <= today) add(wednesday, ['背'], 50)
  // 今天（周五示例：腿部 40）
  add(today, ['腿'], 40, '深蹲比上次轻松')
  // 更早的历史：保证最近训练列表有 5 条（今天除外）
  add(shift(today, -6), ['肩'], 30)
  add(shift(today, -8), ['有氧'], 25)
  add(shift(today, -10), ['胸'], 40)
}
