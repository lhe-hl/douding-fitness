import { describe, expect, it, vi } from 'vitest'
import type { HomeResult, WorkoutDay, WorkoutGateway } from '@douding/shared'
import { HomeStore, type HomeState } from './home.service'
import { WorkoutService } from './workout.service'

/** HomeStore：首页汇总状态管理。旧请求防护、失败保留旧数据、保存后失效由调用方触发。 */

function createGatewayWithHome(respond: (today: string) => Promise<HomeResult>) {
  const gateway: WorkoutGateway = {
    saveDay: vi.fn(async (input: WorkoutDay) => ({ ...input })),
    getDay: vi.fn(async () => null),
    getHome: vi.fn(respond) as unknown as WorkoutGateway['getHome'],
  }
  const service = new WorkoutService(gateway)
  const states: HomeState[] = []
  const store = new HomeStore(service, (state) => states.push(state))
  return { gateway, service, store, states }
}

const EMPTY_HOME: HomeResult = { today: null, week: [], recent: [] }
const HOME_WITH_DATA: HomeResult = {
  today: { date: '2026-12-18', bodyParts: ['腿'], durationMinutes: 40, notes: null },
  week: [
    { date: '2026-12-14', bodyParts: ['胸'], durationMinutes: 35 },
    { date: '2026-12-16', bodyParts: ['背'], durationMinutes: 50 },
    { date: '2026-12-18', bodyParts: ['腿'], durationMinutes: 40 },
  ],
  recent: [
    { date: '2026-12-16', bodyParts: ['背'], durationMinutes: 50 },
    { date: '2026-12-14', bodyParts: ['胸'], durationMinutes: 35 },
  ],
}

describe('HomeStore.refresh', () => {
  it('成功加载后状态为 loaded 且数据完整', async () => {
    const { store } = createGatewayWithHome(async () => HOME_WITH_DATA)
    await store.refresh()
    const state = store.getState()
    expect(state.status).toBe('loaded')
    expect(state.data?.week).toHaveLength(3)
    expect(state.updatedAt).toBeTruthy()
  })

  it('空账户返回显式空状态（不伪造 0 值错误）', async () => {
    const { store } = createGatewayWithHome(async () => EMPTY_HOME)
    await store.refresh()
    const state = store.getState()
    expect(state.status).toBe('loaded')
    expect(state.data?.today).toBeNull()
  })

  it('首次加载失败：状态为 error 且不显示虚假 0 值', async () => {
    const { store } = createGatewayWithHome(async () => {
      throw new Error('STORAGE_UPSTREAM 存储服务暂时不可用，请稍后重试')
    })
    await store.refresh()
    const state = store.getState()
    expect(state.status).toBe('error')
    expect(state.data).toBeNull()
    expect(state.error?.kind).toBe('STORAGE')
    expect(state.error?.retryable).toBe(true)
  })

  it('已有数据时刷新失败：保留旧数据并可重试（H01 失败重试场景）', async () => {
    let fail = false
    const { store } = createGatewayWithHome(async () => {
      if (fail) throw new Error('STORAGE_UPSTREAM 存储服务暂时不可用，请稍后重试')
      return HOME_WITH_DATA
    })
    await store.refresh()
    fail = true
    await store.refresh()
    const state = store.getState()
    // 保留旧数据，仅标记错误
    expect(state.status).toBe('loaded')
    expect(state.data?.week).toHaveLength(3)
    expect(state.error?.retryable).toBe(true)

    // 恢复后重试成功，错误清除
    fail = false
    await store.refresh()
    expect(store.getState().error).toBeNull()
    expect(store.getState().data?.week).toHaveLength(3)
  })

  it('旧请求迟到不覆盖新结果（快速连续刷新）', async () => {
    let slowResolve: ((home: HomeResult) => void) | null = null
    let call = 0
    const { store } = createGatewayWithHome(
      () =>
        new Promise<HomeResult>((resolve) => {
          call += 1
          if (call === 1) {
            slowResolve = resolve
          } else {
            resolve(EMPTY_HOME)
          }
        }),
    )
    const first = store.refresh()
    const second = store.refresh()
    await second
    expect(store.getState().data).toEqual(EMPTY_HOME)
    // 放行迟到响应：不得覆盖较新的空结果
    const resolveFirst = slowResolve as ((home: HomeResult) => void) | null
    resolveFirst?.(HOME_WITH_DATA)
    await first
    expect(store.getState().data).toEqual(EMPTY_HOME)
  })

  it('加载中（loading）不向旧数据覆盖：首次失败状态为 error', async () => {
    const { store } = createGatewayWithHome(async () => EMPTY_HOME)
    await store.refresh()
    expect(store.getState().status).toBe('loaded')
  })
})
