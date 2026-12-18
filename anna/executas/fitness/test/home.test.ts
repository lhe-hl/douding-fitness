import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AgentHarness, type Frame } from './agent-harness'

/**
 * getHome 工具操作集成测试：真实打包产物 + 真实 stdio 协议 + 内存 APS。
 * 对应验收用例 H02（本周统计）、H03（跨年周与未来日）与 H04（列表健壮性）。
 */

let harness: AgentHarness

beforeAll(async () => {
  await AgentHarness.buildPlugin()
})

afterAll(async () => {
  await AgentHarness.cleanupPlugin()
})

beforeEach(async () => {
  harness = new AgentHarness()
  await harness.start()
})

afterEach(async () => {
  await harness.close()
})

const SAVE = (date: string, minutes: number, parts: string[] = ['胸'], notes: string | null = null) =>
  harness.invoke('saveDay', { date, bodyParts: parts, durationMinutes: minutes, notes, today: '2027-01-10' })

async function getHome(today: string): Promise<Frame> {
  return harness.invoke('getHome', { today })
}

describe('注册与输入校验', () => {
  it('describe 注册 getHome 操作', async () => {
    const response = await harness.rpc('describe', {})
    const result = response.result as { tools: Array<{ name: string }> }
    expect(result.tools.map((tool) => tool.name)).toEqual(['saveDay', 'getDay', 'getHome'])
  })

  it.each([[{}], [{ today: '2026-13-01' }], [{ today: 20261218 }], ['not-object']])(
    '非法 today（%j）被拒绝且不触发存储访问',
    async (args) => {
      const response = await harness.invoke('getHome', args)
      const result = response.result as { success: boolean; error: string }
      expect(result.success).toBe(false)
      expect(result.error).toMatch(/^INVALID_DATE /)
      expect(harness.reverseLog).toHaveLength(0)
    },
  )
})

describe('H02 本周统计与今日复用', () => {
  it('周一/三/五记录 → today=周五完整记录、week 3 条升序、recent 从周三开始', async () => {
    await SAVE('2026-12-14', 35)
    await SAVE('2026-12-16', 50, ['背'])
    await SAVE('2026-12-18', 40, ['腿'], '深蹲比上次轻松')

    const response = await getHome('2026-12-18')
    const result = response.result as {
      success: boolean
      data: {
        today: { date: string; bodyParts: string[]; durationMinutes: number; notes: string | null } | null
        week: Array<{ date: string; durationMinutes: number }>
        recent: Array<{ date: string; durationMinutes: number }>
      }
    }
    expect(result.success).toBe(true)
    expect(result.data.today).toMatchObject({
      date: '2026-12-18',
      bodyParts: ['腿'],
      durationMinutes: 40,
      notes: '深蹲比上次轻松',
    })
    expect(result.data.week.map((item) => item.date)).toEqual(['2026-12-14', '2026-12-16', '2026-12-18'])
    expect(result.data.week.map((item) => item.durationMinutes)).toEqual([35, 50, 40])
    expect(result.data.recent.map((item) => item.date)).toEqual(['2026-12-16', '2026-12-14'])
  })

  it('编辑周五为 45 分钟后汇总随读回数据更新（3 天 130 分钟语义由前端计算，数据源正确）', async () => {
    await SAVE('2026-12-14', 35)
    await SAVE('2026-12-16', 50, ['背'])
    await SAVE('2026-12-18', 40, ['腿'])
    await SAVE('2026-12-18', 45, ['腿'])

    const response = await getHome('2026-12-18')
    const result = response.result as { data: { week: Array<{ date: string; durationMinutes: number }> } }
    expect(result.data.week.find((item) => item.date === '2026-12-18')?.durationMinutes).toBe(45)
  })

  it('空账户 → 显式空状态（today null 与空数组）', async () => {
    const response = await getHome('2026-12-18')
    const result = response.result as { data: { today: unknown; week: unknown[]; recent: unknown[] } }
    expect(result.data.today).toBeNull()
    expect(result.data.week).toEqual([])
    expect(result.data.recent).toEqual([])
  })

  it('today 复用本周读取：有今日记录时 storage/get 恰好读并集各一次', async () => {
    await SAVE('2026-12-14', 35)
    await SAVE('2026-12-16', 50, ['背'])
    await SAVE('2026-12-18', 40, ['腿'])
    harness.reverseLog.length = 0

    await getHome('2026-12-18')
    const gets = harness.reverseLog.filter((frame) => frame.method === 'storage/get')
    expect(gets).toHaveLength(3) // 12-14、12-16、12-18 各一次，今日不重复读
  })
})

describe('H03 跨年周与未来日', () => {
  it('今天为 2027-01-03（周日）：12-31 与 01-01 记录计入本周', async () => {
    await SAVE('2026-12-31', 20)
    await SAVE('2027-01-01', 20)

    const response = await getHome('2027-01-03')
    const result = response.result as {
      data: { today: unknown; week: Array<{ date: string }>; recent: Array<{ date: string }> }
    }
    expect(result.data.today).toBeNull()
    expect(result.data.week.map((item) => item.date)).toEqual(['2026-12-31', '2027-01-01'])
    expect(result.data.recent.map((item) => item.date)).toEqual(['2027-01-01', '2026-12-31'])
  })

  it('切到 2027-01-04（周一）：新周归零，历史仍在 recent', async () => {
    await SAVE('2026-12-31', 20)
    await SAVE('2027-01-01', 20)

    const response = await getHome('2027-01-04')
    const result = response.result as { data: { week: unknown[]; recent: Array<{ date: string }> } }
    expect(result.data.week).toEqual([])
    expect(result.data.recent.map((item) => item.date)).toEqual(['2027-01-01', '2026-12-31'])
  })

  it('未来日不可记录（沿用 saveDay 校验）', async () => {
    const response = await harness.invoke('saveDay', {
      date: '2027-01-05',
      bodyParts: ['胸'],
      durationMinutes: 30,
      notes: null,
      today: '2027-01-04',
    })
    const result = response.result as { success: boolean; error: string }
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/^FUTURE_DATE /)
  })
})

describe('H04 列表健壮性', () => {
  it('乱序插入 + 重复键 + 多页列表 + 外来键：正确去重、排序且不多读', async () => {
    // 乱序写入 6 个历史日 + 今日；间隔超过一个月
    await SAVE('2026-11-02', 60)
    await SAVE('2026-12-06', 25, ['有氧'])
    await SAVE('2026-12-01', 90)
    await SAVE('2026-12-04', 40)
    await SAVE('2026-12-08', 30, ['肩'])
    await SAVE('2026-12-02', 70)
    await SAVE('2026-12-07', 35, ['胸'])
    harness.aps.listPageSize = 2
    harness.aps.duplicateKeys = true
    harness.aps.foreignKeys = ['other/v1/x', 'workouts/v1/not-a-date']
    harness.reverseLog.length = 0

    const response = await getHome('2026-12-08')
    const result = response.result as {
      success: boolean
      data: { week: Array<{ date: string; durationMinutes: number }>; recent: Array<{ date: string }> }
    }
    expect(result.success).toBe(true)
    // 本周（12-07 周一 .. 12-08）：07 与 08
    expect(result.data.week.map((item) => item.date)).toEqual(['2026-12-07', '2026-12-08'])
    // recent 严格早于今天的前 5 日（降序）：昨天的周一也在其中，11-02 未入前五不读取
    expect(result.data.recent.map((item) => item.date)).toEqual([
      '2026-12-07',
      '2026-12-06',
      '2026-12-04',
      '2026-12-02',
      '2026-12-01',
    ])
    // 读取次数 = 并集大小（本周 2 日 ∪ recent 5 日 = 6 个唯一日期），重复键与外来键不产生额外读取
    const gets = harness.reverseLog.filter((frame) => frame.method === 'storage/get')
    expect(gets).toHaveLength(6)
  })

  it('循环游标：整体失败，不返回部分结果', async () => {
    await SAVE('2026-12-14', 35)
    await SAVE('2026-12-16', 50, ['背'])
    harness.aps.listPageSize = 1
    harness.aps.loopCursor = true

    const response = await getHome('2026-12-18')
    const result = response.result as { success: boolean; error: string }
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/^STORAGE_UNAVAILABLE /)
  })

  it('后续页失败：整体失败并映射为 STORAGE_UPSTREAM', async () => {
    await SAVE('2026-12-14', 35)
    await SAVE('2026-12-16', 50, ['背'])
    harness.aps.listPageSize = 1
    harness.aps.failListNextPage = { code: -32029, message: 'upstream error' }

    const response = await getHome('2026-12-18')
    const result = response.result as { success: boolean; error: string }
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/^STORAGE_UPSTREAM /)
  })

  it('畸形列表项：整体失败而非静默丢弃', async () => {
    await SAVE('2026-12-16', 50, ['背'])
    harness.aps.malformedListItem = true

    const response = await getHome('2026-12-18')
    const result = response.result as { success: boolean; error: string }
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/^STORAGE_UNAVAILABLE /)
  })

  it('存储记录正文损坏：整体失败而非当作无记录', async () => {
    harness.aps.store.set('workouts/v1/2026-12-16', { date: '2026-12-16', broken: true })

    const response = await getHome('2026-12-18')
    const result = response.result as { success: boolean; error: string }
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/^STORAGE_UNAVAILABLE /)
  })

  it('读取并发不超过 4（分批串行，批内并发）', async () => {
    for (const day of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07']) {
      await SAVE(day, 20)
    }
    harness.aps.getDelayMs = 20

    const response = await getHome('2026-12-08')
    const result = response.result as { success: boolean }
    expect(result.success).toBe(true)
    expect(harness.aps.getInFlight.max).toBeLessThanOrEqual(4)
    expect(harness.aps.getInFlight.max).toBeGreaterThanOrEqual(2)
  })
})

describe('诊断日志脱敏', () => {
  it('getHome 统计日志只含分页/读取/耗时，不落任何用户内容', async () => {
    await SAVE('2026-12-14', 35, ['胸'], '私人备注内容XYZ')
    await getHome('2026-12-18')

    const stderr = harness.stderr()
    expect(stderr).toMatch(/getHome stats: pages=\d+ keys=\d+ reads=\d+ ms=\d+/)
    expect(stderr).not.toContain('私人备注内容XYZ')
    expect(stderr).not.toContain('胸')
  })
})
