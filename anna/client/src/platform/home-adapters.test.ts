import { describe, expect, it, vi } from 'vitest'
import type { WorkoutDay } from '@douding/shared'
import { AnnaWorkoutGateway, type AnnaRuntime } from './anna-host'
import { MockWorkoutGateway, seedDemoData } from './mock-host'

/**
 * getHome 平台适配层测试：模拟与真实适配器遵循同一契约。
 * 模拟适配器与 saveDay/getDay 共用同一数据源；真实适配器校验应答结构，
 * 拒绝缺字段、重复日与不一致的今日状态。
 */

const TODAY = '2026-12-18' // 周五
const RECORD = (date: string, minutes: number, parts: string[] = ['胸'], notes: string | null = null): WorkoutDay => ({
  date,
  bodyParts: parts,
  durationMinutes: minutes,
  notes,
})

describe('MockWorkoutGateway.getHome', () => {
  it('与 saveDay 共用同一数据源：保存后汇总立即可见', async () => {
    const gateway = new MockWorkoutGateway()
    await gateway.saveDay(RECORD('2026-12-14', 35))
    await gateway.saveDay(RECORD('2026-12-16', 50, ['背']))
    await gateway.saveDay(RECORD(TODAY, 40, ['腿'], '深蹲比上次轻松'))

    const home = await gateway.getHome({ today: TODAY })
    expect(home.today?.notes).toBe('深蹲比上次轻松')
    expect(home.week.map((item) => item.date)).toEqual(['2026-12-14', '2026-12-16', TODAY])
    expect(home.recent.map((item) => item.date)).toEqual(['2026-12-16', '2026-12-14'])
  })

  it('空数据源返回显式空状态', async () => {
    const gateway = new MockWorkoutGateway()
    const home = await gateway.getHome({ today: TODAY })
    expect(home.today).toBeNull()
    expect(home.week).toEqual([])
    expect(home.recent).toEqual([])
  })

  it('无效 today 拒绝', async () => {
    const gateway = new MockWorkoutGateway()
    await expect(gateway.getHome({ today: '2026-13-01' })).rejects.toThrow('INVALID_DATE')
  })

  it('演示种子：与设计参考一致的本周 3 天 125 分钟', async () => {
    const gateway = new MockWorkoutGateway()
    seedDemoData(gateway, TODAY)
    const home = await gateway.getHome({ today: TODAY })
    expect(home.today).toMatchObject({ bodyParts: ['腿'], durationMinutes: 40 })
    expect(home.week.map((item) => item.date)).toEqual(['2026-12-14', '2026-12-16', TODAY])
    // recent 5 条从周三开始（排除今天）
    expect(home.recent.map((item) => item.date)).toEqual([
      '2026-12-16',
      '2026-12-14',
      '2026-12-12',
      '2026-12-10',
      '2026-12-08',
    ])
  })

  it('故障注入（home）抛错，恢复后可用', async () => {
    const gateway = new MockWorkoutGateway()
    gateway.failureMode = 'home'
    await expect(gateway.getHome({ today: TODAY })).rejects.toThrow('MOCK_FAILURE')
    gateway.failureMode = 'none'
    const home = await gateway.getHome({ today: TODAY })
    expect(home.week).toEqual([])
  })
})

describe('AnnaWorkoutGateway.getHome 应答校验', () => {
  function createGateway(respond: () => unknown): AnnaWorkoutGateway {
    const runtime: AnnaRuntime = {
      tools: {
        invoke: vi.fn(async () => respond()) as unknown as AnnaRuntime['tools']['invoke'],
      },
    }
    return new AnnaWorkoutGateway(runtime, 'tool-dev-douding-fitness-fitness')
  }

  const VALID = {
    today: RECORD(TODAY, 40, ['腿'], '备注'),
    week: [
      { date: '2026-12-14', bodyParts: ['胸'], durationMinutes: 35 },
      { date: '2026-12-16', bodyParts: ['背'], durationMinutes: 50 },
      { date: TODAY, bodyParts: ['腿'], durationMinutes: 40 },
    ],
    recent: [
      { date: '2026-12-16', bodyParts: ['背'], durationMinutes: 50 },
      { date: '2026-12-14', bodyParts: ['胸'], durationMinutes: 35 },
    ],
  }

  it('合法应答通过校验并返回数据', async () => {
    const gateway = createGateway(() => ({ ...VALID }))
    const home = await gateway.getHome({ today: TODAY })
    expect(home.today?.durationMinutes).toBe(40)
    expect(home.week).toHaveLength(3)
  })

  it('空对象应答（宿主把非 dict 载荷替换为空对象）：抛错而非空状态', async () => {
    const gateway = createGateway(() => ({}))
    await expect(gateway.getHome({ today: TODAY })).rejects.toThrow('INVALID_RESPONSE')
  })

  it('缺 week/recent 字段：抛错', async () => {
    const gateway = createGateway(() => ({ today: null }))
    await expect(gateway.getHome({ today: TODAY })).rejects.toThrow('INVALID_RESPONSE')
  })

  it('today 有记录但 week 缺今日：抛错', async () => {
    const gateway = createGateway(() => ({
      today: RECORD(TODAY, 40),
      week: [{ date: '2026-12-16', bodyParts: ['背'], durationMinutes: 50 }],
      recent: [],
    }))
    await expect(gateway.getHome({ today: TODAY })).rejects.toThrow('INVALID_RESPONSE')
  })

  it('week 含重复日期：抛错', async () => {
    const gateway = createGateway(() => ({
      today: null,
      week: [
        { date: '2026-12-14', bodyParts: ['胸'], durationMinutes: 35 },
        { date: '2026-12-14', bodyParts: ['胸'], durationMinutes: 35 },
      ],
      recent: [],
    }))
    await expect(gateway.getHome({ today: TODAY })).rejects.toThrow('INVALID_RESPONSE')
  })

  it('工具层失败（success:false 形态由 SDK 以错误 reject）保持原样透传', async () => {
    const runtime: AnnaRuntime = {
      tools: {
        invoke: vi.fn(async () => {
          throw Object.assign(new Error('STORAGE_UPSTREAM 存储服务暂时不可用，请稍后重试'), { code: 'tool_failed' })
        }) as unknown as AnnaRuntime['tools']['invoke'],
      },
    }
    const gateway = new AnnaWorkoutGateway(runtime, 'tool-id')
    await expect(gateway.getHome({ today: TODAY })).rejects.toMatchObject({ code: 'tool_failed' })
  })
})
