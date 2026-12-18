import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AgentHarness, type Frame } from './agent-harness'

/**
 * 工具端协议集成测试：真实打包产物 + 真实 stdio 协议 + 内存版 APS。
 * 对应验收用例 T01–T04 的工具侧行为。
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

describe('协议与注册', () => {
  it('initialize 完成握手：回显 v2 协议并声明存储能力，不声明采样', async () => {
    const response = await harness.rpc('initialize', {
      protocolVersion: '2.0',
      clientInfo: { name: 'test-agent', version: '0.0.0' },
      capabilities: {},
    })
    expect(response.error).toBeUndefined()
    expect(response.result).toMatchObject({
      protocolVersion: '2.0',
      capabilities: { storage: {} },
    })
    const result = response.result as { capabilities: Record<string, unknown> }
    expect(result.capabilities.sampling).toBeUndefined()
  })

  it('describe 注册 saveDay 与 getDay 两个训练操作', async () => {
    const response = await harness.rpc('describe', {})
    const result = response.result as { tools: Array<{ name: string }> }
    expect(result.tools.map((tool) => tool.name)).toEqual(['saveDay', 'getDay', 'getHome'])
  })

  it('health 返回 ready', async () => {
    const response = await harness.rpc('health', {})
    expect(response.result).toEqual({ status: 'ready' })
  })

  it('invoke 缺少 tool 参数返回 -32602', async () => {
    const response = await harness.rpc('invoke', { arguments: {} })
    expect(response.error?.code).toBe(-32602)
  })

  it('未知工具返回 -32601（程序员错误用错误帧）', async () => {
    const response = await harness.invoke('not-a-tool', {})
    expect(response.error?.code).toBe(-32601)
  })

  it('未知 RPC 方法返回 -32601', async () => {
    const response = await harness.rpc('bogus-method', {})
    expect(response.error?.code).toBe(-32601)
  })
})

describe('T01 输入校验：非法输入被拒绝且不产生存储写入', () => {
  const today = '2026-12-18'
  const valid = { date: '2026-12-17', bodyParts: ['胸'], durationMinutes: 30, notes: null, today }

  it.each([
    ['无效日期 2026-13-01', { ...valid, date: '2026-13-01' }],
    ['无效日期 2026-02-30', { ...valid, date: '2026-02-30' }],
    ['非补零日期', { ...valid, date: '2026-12-1' }],
    ['未来日期', { ...valid, date: '2026-12-19' }],
    ['空部位', { ...valid, bodyParts: [] }],
    ['全空白部位', { ...valid, bodyParts: ['  '] }],
    ['部位非字符串', { ...valid, bodyParts: ['胸', 1] }],
    ['时长 0', { ...valid, durationMinutes: 0 }],
    ['时长 601', { ...valid, durationMinutes: 601 }],
    ['时长小数', { ...valid, durationMinutes: 30.5 }],
    ['时长字符串', { ...valid, durationMinutes: '30' }],
    ['today 无效', { ...valid, today: '2026-13-99' }],
    ['非对象入参', 'not-an-object'],
  ])('%s', async (_name, args) => {
    const response = await harness.invoke('saveDay', args)
    expect(response.result).toMatchObject({ success: false })
    const result = response.result as { success: false; error: string }
    expect(result.error).toMatch(
      /^(INVALID_DATE|FUTURE_DATE|EMPTY_BODY_PARTS|INVALID_DURATION) /,
    )
    // 关键断言：非法输入不得触发任何存储写入
    expect(harness.aps.setCalls).toBe(0)
    expect(harness.reverseLog).toHaveLength(0)
  })

  it('边界值 1 与 600 分钟通过', async () => {
    const one = await harness.invoke('saveDay', { ...valid, date: '2026-12-16', durationMinutes: 1 })
    expect(one.result).toMatchObject({ success: true })
    const six = await harness.invoke('saveDay', { ...valid, date: '2026-12-15', durationMinutes: 600 })
    expect(six.result).toMatchObject({ success: true })
  })

  it('getDay 非法日期被拒绝', async () => {
    const response = await harness.invoke('getDay', { date: '2026-02-30' })
    expect(response.result).toMatchObject({ success: false })
    const result = response.result as { success: false; error: string }
    expect(result.error).toMatch(/^INVALID_DATE /)
  })
})

describe('T02/T03 保存与读取语义', () => {
  it('空白测试日读取为 null，保存后读回一致', async () => {
    const empty = await harness.invoke('getDay', { date: '2026-12-17' })
    expect(empty.result).toEqual({ success: true, data: { record: null } })

    const saved = await harness.invoke('saveDay', {
      date: '2026-12-17',
      bodyParts: ['胸', '肩'],
      durationMinutes: 30,
      notes: '训练顺利',
      today: '2026-12-18',
    })
    expect(saved.result).toEqual({
      success: true,
      data: { record: { date: '2026-12-17', bodyParts: ['胸', '肩'], durationMinutes: 30, notes: '训练顺利' } },
    })

    const read = await harness.invoke('getDay', { date: '2026-12-17' })
    expect(read.result).toEqual({
      success: true,
      data: { record: { date: '2026-12-17', bodyParts: ['胸', '肩'], durationMinutes: 30, notes: '训练顺利' } },
    })
  })

  it('同日覆盖：45 分钟覆盖 30 分钟，仅一条记录', async () => {
    await harness.invoke('saveDay', { date: '2026-12-17', bodyParts: ['胸'], durationMinutes: 30, notes: null })
    await harness.invoke('saveDay', { date: '2026-12-17', bodyParts: ['胸'], durationMinutes: 45, notes: null })

    const read = await harness.invoke('getDay', { date: '2026-12-17' })
    const result = read.result as { data: { record: { durationMinutes: number } | null } }
    expect(result.data?.record?.durationMinutes).toBe(45)
  })

  it('不同日独立：另一天保存 20 分钟互不影响', async () => {
    await harness.invoke('saveDay', { date: '2026-12-17', bodyParts: ['胸'], durationMinutes: 45, notes: null })
    await harness.invoke('saveDay', { date: '2026-12-16', bodyParts: ['腿'], durationMinutes: 20, notes: null })

    const day17 = await harness.invoke('getDay', { date: '2026-12-17' })
    const day16 = await harness.invoke('getDay', { date: '2026-12-16' })
    expect((day17.result as { data: { record: { durationMinutes: number } } }).data.record.durationMinutes).toBe(45)
    expect((day16.result as { data: { record: { durationMinutes: number } } }).data.record.durationMinutes).toBe(20)
  })

  it('空白备注保存为 null', async () => {
    const saved = await harness.invoke('saveDay', {
      date: '2026-12-17', bodyParts: ['胸'], durationMinutes: 30, notes: '   ',
    })
    expect((saved.result as { data: { record: { notes: string | null } } }).data.record.notes).toBeNull()
  })

  it('写入使用固定键 workouts/v1/YYYY-MM-DD、tool 作用域并回显 invoke_id', async () => {
    const invokeId = 'invoke-echo-check-0001'
    await harness.invoke('saveDay', { date: '2026-12-17', bodyParts: ['胸'], durationMinutes: 30, notes: null }, invokeId)

    const setFrames = harness.reverseLog.filter((frame) => frame.method === 'storage/set')
    expect(setFrames).toHaveLength(1)
    expect(setFrames[0]!.params).toMatchObject({
      scope: 'tool',
      key: 'workouts/v1/2026-12-17',
      context: { invoke_id: invokeId },
    })
  })
})

describe('T04 存储失败分类', () => {
  it('配额不足（-32024）→ QUOTA_EXCEEDED', async () => {
    harness.aps.forceError = { code: -32024, message: 'quota exceeded' }
    const response = await harness.invoke('saveDay', {
      date: '2026-12-17', bodyParts: ['胸'], durationMinutes: 30, notes: null,
    })
    const result = response.result as { success: false; error: string }
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/^QUOTA_EXCEEDED /)
  })

  it('授权失败（-32021）→ STORAGE_NOT_GRANTED', async () => {
    harness.aps.forceError = { code: -32021, message: 'storage not granted' }
    const response = await harness.invoke('saveDay', {
      date: '2026-12-17', bodyParts: ['胸'], durationMinutes: 30, notes: null,
    })
    const result = response.result as { success: false; error: string }
    expect(result.error).toMatch(/^STORAGE_NOT_GRANTED /)
  })

  it('上游错误（-32029）→ STORAGE_UPSTREAM，可重试', async () => {
    harness.aps.forceError = { code: -32029, message: 'upstream error' }
    const failed = await harness.invoke('saveDay', {
      date: '2026-12-17', bodyParts: ['胸'], durationMinutes: 30, notes: null,
    })
    expect((failed.result as { error: string }).error).toMatch(/^STORAGE_UPSTREAM /)

    // 故障恢复后重试成功
    harness.aps.forceError = null
    const retried = await harness.invoke('saveDay', {
      date: '2026-12-17', bodyParts: ['胸'], durationMinutes: 30, notes: null,
    })
    expect(retried.result).toMatchObject({ success: true })
  })

  it('读回失败（getDay 时存储报错）→ 不伪造成无记录', async () => {
    await harness.invoke('saveDay', { date: '2026-12-17', bodyParts: ['胸'], durationMinutes: 30, notes: null })
    harness.aps.forceError = { code: -32029, message: 'upstream error' }
    const response = await harness.invoke('getDay', { date: '2026-12-17' })
    const result = response.result as { success: false; error: string }
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/^STORAGE_UPSTREAM /)
  })

  it('存储数据损坏时 getDay 报错而非返回 null', async () => {
    harness.aps.store.set('workouts/v1/2026-12-17', { date: '2026-12-17', broken: true })
    const response = await harness.invoke('getDay', { date: '2026-12-17' })
    const result = response.result as { success: boolean; error?: string }
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/^STORAGE_UNAVAILABLE /)
  })

  it('兼容本地内存后端形状：miss 时无 exists 字段也正确返回 null', async () => {
    harness.aps.omitExistsOnMiss = true
    const response = await harness.invoke('getDay', { date: '2026-12-17' })
    expect(response.result).toEqual({ success: true, data: { record: null } })
  })

  it('键不存在错误（-32022）视为无记录而非失败', async () => {
    harness.aps.forceError = { code: -32022, message: 'not found' }
    const response = await harness.invoke('getDay', { date: '2026-12-17' })
    expect(response.result).toEqual({ success: true, data: { record: null } })
  })

  it('存储键值与请求日期不一致时报错而非返回错误数据', async () => {
    harness.aps.store.set('workouts/v1/2026-12-17', {
      date: '2026-12-16', bodyParts: ['胸'], durationMinutes: 30, notes: null,
    })
    const response = await harness.invoke('getDay', { date: '2026-12-17' })
    expect(response.result).toMatchObject({ success: false })
  })
})

describe('T04 回归：异常存储响应不得判为无记录', () => {
  it('storage/get 返回空对象（缺 value 与 exists）→ 报结构异常而非无记录', async () => {
    harness.aps.getOverride = () => ({})
    const response = await harness.invoke('getDay', { date: '2026-12-17' })
    const result = response.result as { success: boolean; error?: string }
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/^STORAGE_UNAVAILABLE /)
  })

  it('storage/get 返回 {value: null}（本地旧形状显式未命中）→ 视为无记录', async () => {
    harness.aps.getOverride = () => ({ value: null })
    const response = await harness.invoke('getDay', { date: '2026-12-17' })
    expect(response.result).toEqual({ success: true, data: { record: null } })
  })

  it('storage/get exists:true 但缺 value 字段 → 报结构异常', async () => {
    harness.aps.getOverride = () => ({ exists: true })
    const response = await harness.invoke('getDay', { date: '2026-12-17' })
    const result = response.result as { success: boolean; error?: string }
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/^STORAGE_UNAVAILABLE /)
  })

  it('storage/get exists 为畸形值（非布尔）→ 报结构异常', async () => {
    harness.aps.getOverride = () => ({ exists: 'yes' })
    const response = await harness.invoke('getDay', { date: '2026-12-17' })
    const result = response.result as { success: boolean; error?: string }
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/^STORAGE_UNAVAILABLE /)
  })

  it('storage/get exists 缺失且 value 为畸形记录 → 报结构损坏而非无记录', async () => {
    harness.aps.getOverride = () => ({ value: { date: '2026-12-17', broken: true } })
    const response = await harness.invoke('getDay', { date: '2026-12-17' })
    const result = response.result as { success: boolean; error?: string }
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/^STORAGE_UNAVAILABLE /)
  })
})

describe('回归：存储错误日志脱敏', () => {
  it('标准错误仅记录操作名与错误码，不输出宿主错误原文与数据', async () => {
    // 注入含虚构令牌与私人备注的错误，验证日志不落原文
    harness.aps.forceError = {
      code: -32029,
      message: 'upstream failed, token=sk-fake-TOKEN-9f8e7d, notes=用户私人备注ABC',
    }
    const response = await harness.invoke('saveDay', {
      date: '2026-12-17', bodyParts: ['胸'], durationMinutes: 30, notes: null,
    })
    expect(response.result).toMatchObject({ success: false })

    const stderr = harness.stderr()
    // 日志保留了可诊断的最小信息
    expect(stderr).toContain('storage rpc failed: op=set code=-32029')
    // 宿主错误原文与敏感内容不得出现在标准错误
    expect(stderr).not.toContain('sk-fake-TOKEN-9f8e7d')
    expect(stderr).not.toContain('用户私人备注ABC')
    expect(stderr).not.toContain('upstream failed')
  })
})

describe('进程生命周期', () => {
  it('stdin 关闭后进程以 0 退出（长驻进程契约）', async () => {
    const code = await harness.close()
    expect(code).toBe(0)
  })
})
