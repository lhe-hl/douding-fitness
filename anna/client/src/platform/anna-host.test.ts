import { describe, expect, it, vi } from 'vitest'
import type { WorkoutDay } from '@douding/shared'
import { AnnaWorkoutGateway, type AnnaRuntime } from './anna-host'

/**
 * T04 回归：前端适配层对异常应答的校验。
 * 复核复现：给 tools.invoke 注入空对象应答时，getDay 不得把缺失的 record 当作无记录。
 * 缺字段、畸形对象、日期不匹配一律抛可重试错误（INVALID_RESPONSE 前缀）。
 */

const RECORD: WorkoutDay = { date: '2026-12-18', bodyParts: ['胸'], durationMinutes: 30, notes: null }

function createGateway(respond: (method: string, args: unknown) => unknown): AnnaWorkoutGateway {
  const runtime: AnnaRuntime = {
    tools: {
      invoke: vi.fn(async (request: { method: string; args: unknown }) =>
        respond(request.method, request.args),
      ) as unknown as AnnaRuntime['tools']['invoke'],
    },
  }
  return new AnnaWorkoutGateway(runtime, 'tool-dev-douding-fitness-fitness')
}

describe('AnnaWorkoutGateway.getDay 应答校验', () => {
  it('空对象应答（缺 record 字段）：抛错而非当作无记录', async () => {
    const gateway = createGateway(() => ({}))
    await expect(gateway.getDay({ date: RECORD.date })).rejects.toThrow('INVALID_RESPONSE')
  })

  it('record 显式为 null：视为无记录', async () => {
    const gateway = createGateway(() => ({ record: null }))
    await expect(gateway.getDay({ date: RECORD.date })).resolves.toBeNull()
  })

  it('应答含无关字段但缺 record：抛错', async () => {
    const gateway = createGateway(() => ({ ok: true }))
    await expect(gateway.getDay({ date: RECORD.date })).rejects.toThrow('INVALID_RESPONSE')
  })

  it('record 日期与请求不一致：抛错', async () => {
    const gateway = createGateway(() => ({ record: { ...RECORD, date: '2026-12-17' } }))
    await expect(gateway.getDay({ date: RECORD.date })).rejects.toThrow('INVALID_RESPONSE')
  })

  it('record 为非对象：抛错', async () => {
    const gateway = createGateway(() => ({ record: 'garbage' }))
    await expect(gateway.getDay({ date: RECORD.date })).rejects.toThrow('INVALID_RESPONSE')
  })

  it('record 结构残缺（缺 bodyParts）：抛错', async () => {
    const gateway = createGateway(() => ({
      record: { date: RECORD.date, durationMinutes: 30, notes: null },
    }))
    await expect(gateway.getDay({ date: RECORD.date })).rejects.toThrow('INVALID_RESPONSE')
  })

  it('合法 record：返回该记录', async () => {
    const gateway = createGateway(() => ({ record: RECORD }))
    await expect(gateway.getDay({ date: RECORD.date })).resolves.toEqual(RECORD)
  })
})

describe('AnnaWorkoutGateway.saveDay 应答校验', () => {
  it('record 缺失（空对象应答）：抛错', async () => {
    const gateway = createGateway(() => ({}))
    await expect(gateway.saveDay(RECORD)).rejects.toThrow('INVALID_RESPONSE')
  })

  it('record 为 null：抛错而非保存成功', async () => {
    const gateway = createGateway(() => ({ record: null }))
    await expect(gateway.saveDay(RECORD)).rejects.toThrow('INVALID_RESPONSE')
  })

  it('record 日期与保存目标不一致：抛错', async () => {
    const gateway = createGateway(() => ({ record: { ...RECORD, date: '2026-12-17' } }))
    await expect(gateway.saveDay(RECORD)).rejects.toThrow('INVALID_RESPONSE')
  })

  it('合法 record：返回该记录', async () => {
    const gateway = createGateway(() => ({ record: RECORD }))
    await expect(gateway.saveDay(RECORD)).resolves.toEqual(RECORD)
  })
})
