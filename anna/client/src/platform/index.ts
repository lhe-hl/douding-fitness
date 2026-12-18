import { localTodayString } from '@douding/shared'
import { AnnaWorkoutGateway, FITNESS_TOOL_ID, connectAnnaRuntime } from './anna-host'
import { MockWorkoutGateway, seedDemoData } from './mock-host'
import { HostUnavailableError, type PlatformContext } from './types'

let cached: Promise<PlatformContext> | null = null

/** 创建平台上下文。同一结果被缓存；失败后自动清空以便重试。 */
export function createPlatform(): Promise<PlatformContext> {
  if (cached == null) {
    cached = buildPlatform().catch((error: unknown) => {
      cached = null
      throw error
    })
  }
  return cached
}

async function buildPlatform(): Promise<PlatformContext> {
  if (__DATA_MODE__ === 'mock') {
    const mockGateway = new MockWorkoutGateway()
    const params = new URLSearchParams(window.location.search)
    // ?seed=demo：显式开发入口，填充与设计参考一致的演示数据（仅模拟模式）
    if (params.get('seed') === 'demo') {
      seedDemoData(mockGateway, localTodayString())
    }
    // ?failure=save|get|home：显式开发入口，演示对应操作的失败与重试态（仅模拟模式）
    const failure = params.get('failure')
    if (failure === 'save' || failure === 'get' || failure === 'home') {
      mockGateway.failureMode = failure
    }
    return {
      gateway: mockGateway,
      sourceLabel: '本地模拟数据',
      isMock: true,
      mock: mockGateway,
    }
  }
  // 宿主模式：缺少宿主必须显式失败，禁止自动切换到本地模拟
  try {
    const runtime = await connectAnnaRuntime()
    return {
      gateway: new AnnaWorkoutGateway(runtime, FITNESS_TOOL_ID),
      sourceLabel: 'Anna 宿主',
      isMock: false,
    }
  } catch (error) {
    if (error instanceof HostUnavailableError) throw error
    throw new HostUnavailableError(
      `宿主连接失败：${error instanceof Error ? error.message : String(error)}`,
    )
  }
}

export { HostUnavailableError }
export type { PlatformContext }
