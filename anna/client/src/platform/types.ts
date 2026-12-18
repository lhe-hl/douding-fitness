import type { WorkoutGateway } from '@douding/shared'
import type { MockWorkoutGateway } from './mock-host'

export type PlatformContext = {
  gateway: WorkoutGateway
  /** 数据来源标识，页面据此区分当前数据源。 */
  sourceLabel: string
  isMock: boolean
  /** 仅模拟模式存在：暴露模拟网关供故障注入开关使用。 */
  mock?: MockWorkoutGateway
}

/** 宿主不可用：真实模式下必须显式报错，禁止自动切换到本地模拟。 */
export class HostUnavailableError extends Error {
  constructor(message = 'Anna 宿主不可用：请在 Anna 应用环境中打开本页面') {
    super(message)
    this.name = 'HostUnavailableError'
  }
}
