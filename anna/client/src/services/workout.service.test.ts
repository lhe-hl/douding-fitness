import { describe, expect, it, vi } from 'vitest'
import type { GetDayInput, WorkoutDay, WorkoutGateway } from '@douding/shared'
import { WorkoutService } from './workout.service'

function createFakeGateway(overrides: Partial<Record<'saveDay' | 'getDay', unknown>> = {}) {
  const gateway: WorkoutGateway = {
    saveDay: overrides.saveDay as WorkoutGateway['saveDay'] ?? vi.fn(async (input: WorkoutDay) => ({ ...input })),
    getDay:
      overrides.getDay as WorkoutGateway['getDay'] ??
      vi.fn(async (_input: GetDayInput) => null),
    getHome: vi.fn(async () => ({ today: null, week: [], recent: [] })),
  }
  return {
    gateway,
    saveDay: gateway.saveDay as ReturnType<typeof vi.fn>,
    getDay: gateway.getDay as ReturnType<typeof vi.fn>,
  }
}

const validInput: WorkoutDay = {
  date: '2020-01-01',
  bodyParts: ['胸'],
  durationMinutes: 30,
  notes: null,
}

describe('WorkoutService.saveDay', () => {
  it('非法输入被即时拒绝（INPUT），不产生平台调用', async () => {
    const fake = createFakeGateway()
    const service = new WorkoutService(fake.gateway)

    await expect(
      service.saveDay({ ...validInput, date: '2026-13-01' }),
    ).rejects.toMatchObject({ kind: 'INPUT' })
    await expect(
      service.saveDay({ ...validInput, durationMinutes: 0 }),
    ).rejects.toMatchObject({ kind: 'INPUT' })
    await expect(
      service.saveDay({ ...validInput, bodyParts: [] }),
    ).rejects.toMatchObject({ kind: 'INPUT' })

    expect(fake.saveDay).not.toHaveBeenCalled()
  })

  it('合法输入透传网关并返回结果', async () => {
    const fake = createFakeGateway()
    const service = new WorkoutService(fake.gateway)
    const saved = await service.saveDay(validInput)
    expect(saved).toEqual(validInput)
    expect(fake.saveDay).toHaveBeenCalledTimes(1)
  })
})

describe('WorkoutService 失败分类（T04）', () => {
  it.each([
    ['agent_unavailable', 'HOST_UNAVAILABLE', true],
    ['invalid_token', 'HOST_UNAVAILABLE', true],
    ['permission_denied', 'PERMISSION', false],
  ])('宿主错误码 %s → %s', async (code, kind, retryable) => {
    const fake = createFakeGateway({
      saveDay: vi.fn(async () => {
        throw Object.assign(new Error('host says no'), { code })
      }),
    })
    const service = new WorkoutService(fake.gateway)
    const rejection = await service.saveDay(validInput).catch((error: unknown) => error)
    expect(rejection).toMatchObject({ kind, retryable })
  })

  it.each([
    ['QUOTA_EXCEEDED 存储配额不足', 'QUOTA', false],
    ['STORAGE_NOT_GRANTED 存储访问被拒绝（工具未安装或未启用）', 'PERMISSION', false],
    ['STORAGE_UPSTREAM 存储服务暂时不可用，请稍后重试', 'STORAGE', true],
    ['STORAGE_TIMEOUT 存储访问超时，请重试', 'STORAGE', true],
    ['INVALID_RESPONSE 工具应答缺少 record 字段', 'UNKNOWN', true],
    ['INVALID_RESPONSE 工具应答记录结构或日期异常', 'UNKNOWN', true],
  ])('工具错误前缀「%s」→ %s', async (message, kind, retryable) => {
    const fake = createFakeGateway({
      saveDay: vi.fn(async () => {
        throw new Error(message)
      }),
    })
    const service = new WorkoutService(fake.gateway)
    const rejection = await service.saveDay(validInput).catch((error: unknown) => error)
    expect(rejection).toMatchObject({ kind, retryable })
    expect((rejection as Error).message).toBe(message)
  })

  it('未知错误归为 UNKNOWN 且可重试', async () => {
    const fake = createFakeGateway({
      saveDay: vi.fn(async () => {
        throw new Error('something odd')
      }),
    })
    const service = new WorkoutService(fake.gateway)
    const rejection = await service.saveDay(validInput).catch((error: unknown) => error)
    expect(rejection).toMatchObject({ kind: 'UNKNOWN', retryable: true })
  })

  it('非 Error 抛出物也能归一分类', async () => {
    const fake = createFakeGateway({
      saveDay: vi.fn(async () => {
        throw 'QUOTA_EXCEEDED 字符串错误'
      }),
    })
    const service = new WorkoutService(fake.gateway)
    const rejection = await service.saveDay(validInput).catch((error: unknown) => error)
    expect(rejection).toMatchObject({ kind: 'QUOTA' })
  })
})

describe('WorkoutService.getDay', () => {
  it('非法日期被即时拒绝', async () => {
    const fake = createFakeGateway()
    const service = new WorkoutService(fake.gateway)
    await expect(service.getDay('2026-02-30')).rejects.toMatchObject({ kind: 'INPUT' })
    expect(fake.getDay).not.toHaveBeenCalled()
  })

  it('读取失败保留分类（读回失败不伪造成无记录）', async () => {
    const fake = createFakeGateway({
      getDay: vi.fn(async () => {
        throw new Error('STORAGE_UPSTREAM 存储服务暂时不可用，请稍后重试')
      }),
    })
    const service = new WorkoutService(fake.gateway)
    const rejection = await service.getDay('2020-01-01').catch((error: unknown) => error)
    expect(rejection).toMatchObject({ kind: 'STORAGE', retryable: true })
  })
})
