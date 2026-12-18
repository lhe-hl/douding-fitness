import { localTodayString, type HomeResult } from '@douding/shared'
import { RequestGuard } from './request-guard'
import { WorkoutService, WorkoutServiceError } from './workout.service'

export type HomeStatus = 'idle' | 'loading' | 'loaded' | 'error'

export type HomeState = {
  status: HomeStatus
  /** 最近一次成功加载的数据；刷新失败时保留并显示"上次更新"。 */
  data: HomeResult | null
  /** 加载成功时刻的本地时钟文本。 */
  updatedAt: string | null
  error: WorkoutServiceError | null
}

/**
 * 首页汇总状态：一次刷新供问候、本周、今日与最近训练全部卡片使用。
 * - 旧请求令牌防护：迟到响应不得覆盖新查询；
 * - 查询失败保留旧数据并给出可重试错误，禁止把失败显示为 0 天 0 分钟；
 * - 保存成功后由调用方调用 refresh() 失效并重取，避免直接累加导致重复计数；
 * - today 每次取当前本地今天，跨日后刷新自动落入新周区间。
 */
export class HomeStore {
  private readonly guard = new RequestGuard()
  private state: HomeState = { status: 'idle', data: null, updatedAt: null, error: null }

  constructor(
    private readonly workout: WorkoutService,
    private readonly onStateChange: (state: HomeState) => void,
  ) {}

  getState(): HomeState {
    return this.state
  }

  /** 拉取一次首页汇总。 */
  async refresh(): Promise<void> {
    const today = localTodayString()
    const token = this.guard.begin()
    if (this.state.data == null) {
      this.setState({ status: 'loading', data: null, updatedAt: null, error: null })
    }
    try {
      const data = await this.workout.getHome(today)
      if (!this.guard.isCurrent(token)) return
      this.setState({
        status: 'loaded',
        data,
        updatedAt: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
        error: null,
      })
    } catch (error) {
      if (!this.guard.isCurrent(token)) return
      const serviceError =
        error instanceof WorkoutServiceError
          ? error
          : new WorkoutServiceError('UNKNOWN', String(error), true)
      // 保留旧数据：仅标记本次刷新失败，不覆盖已加载内容
      this.setState({
        status: this.state.data != null ? 'loaded' : 'error',
        data: this.state.data,
        updatedAt: this.state.updatedAt,
        error: serviceError,
      })
    }
  }

  private setState(next: HomeState): void {
    this.state = next
    this.onStateChange(next)
  }
}
