import type { GetDayInput, GetDayResult, WorkoutDay, WorkoutGateway } from '@douding/shared'

export type MockFailureMode = 'none' | 'save' | 'get'

/**
 * 本地内存模拟适配器：仅用于 dev:web。
 * 与真实适配器实现同一契约，页面可切换故障注入以演练失败与重试。
 */
export class MockWorkoutGateway implements WorkoutGateway {
  private readonly store = new Map<string, WorkoutDay>()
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
}
