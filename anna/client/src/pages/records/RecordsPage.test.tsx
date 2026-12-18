// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkoutDay, WorkoutGateway } from '@douding/shared'
import { RecordsPage } from './RecordsPage'
import { WorkoutService } from '../../services/workout.service'

/**
 * 记录页：按日查看、历史日补记、未来日导航禁用、读取失败重试（H05 入口行为）。
 */

const TODAY = '2026-12-18'
const RECORD: WorkoutDay = { date: '2026-12-16', bodyParts: ['背'], durationMinutes: 50, notes: null }

type DeferredGateway = WorkoutGateway & {
  getCalls: Array<{ date: string; resolve: (day: WorkoutDay | null) => void; reject: (error: unknown) => void }>
}

function createDeferredGateway(): DeferredGateway {
  const getCalls: DeferredGateway['getCalls'] = []
  const gateway: WorkoutGateway = {
    saveDay: () => Promise.reject(new Error('saveDay 不应被记录页调用')),
    getDay: (input: { date: string }) =>
      new Promise((resolve, reject) => {
        getCalls.push({ date: input.date, resolve, reject })
      }),
    getHome: () => Promise.reject(new Error('getHome 不应被记录页调用')),
  }
  return Object.assign(gateway, { getCalls }) as DeferredGateway
}

function renderRecords(date: string, gateway: DeferredGateway) {
  const onDateChange = vi.fn()
  const onEditDay = vi.fn()
  render(
    <RecordsPage
      date={date}
      today={TODAY}
      workout={new WorkoutService(gateway)}
      refreshToken={0}
      onDateChange={onDateChange}
      onEditDay={onEditDay}
    />,
  )
  return { onDateChange, onEditDay }
}

const settle = (flush: () => void) =>
  act(async () => {
    flush()
  })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 18, 15, 0, 0).getTime() })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('记录页', () => {
  it('有记录日：显示部位、时长与编辑入口', async () => {
    const gateway = createDeferredGateway()
    renderRecords('2026-12-16', gateway)
    expect(gateway.getCalls).toHaveLength(1)
    await settle(() => {
      gateway.getCalls[0]!.resolve(RECORD)
    })
    expect(screen.getByText('12月16日 星期三')).toBeTruthy()
    expect(screen.getByText('背部训练')).toBeTruthy()
    expect(screen.getByText('50')).toBeTruthy()
    expect(screen.getByRole('button', { name: '编辑' })).toBeTruthy()
  })

  it('空白历史日：显示补记入口，今天显示记录入口', async () => {
    const gateway = createDeferredGateway()
    const { onEditDay } = renderRecords('2026-12-15', gateway)
    await settle(() => {
      gateway.getCalls[0]!.resolve(null)
    })
    const backfill = screen.getByRole('button', { name: /补记 12月15日 的训练/ })
    expect(backfill).toBeTruthy()
    fireEvent.click(backfill)
    expect(onEditDay).toHaveBeenCalledWith('2026-12-15', null)
  })

  it('未来日导航禁用：今天的"后一天"不可点', () => {
    const gateway = createDeferredGateway()
    const { onDateChange } = renderRecords(TODAY, gateway)
    const next = screen.getByRole('button', { name: '查看后一天' }) as HTMLButtonElement
    expect(next.disabled).toBe(true)
    fireEvent.click(next)
    expect(onDateChange).not.toHaveBeenCalled()
    // 前一天可点
    fireEvent.click(screen.getByRole('button', { name: '查看前一天' }))
    expect(onDateChange).toHaveBeenCalledWith('2026-12-17')
  })

  it('读取失败：显示错误与重试，重试重新拉取同一日期', async () => {
    const gateway = createDeferredGateway()
    renderRecords('2026-12-16', gateway)
    await settle(() => {
      gateway.getCalls[0]!.reject(new Error('STORAGE_UPSTREAM 存储服务暂时不可用，请稍后重试'))
    })
    expect(screen.getByText(/读取失败：STORAGE_UPSTREAM/)).toBeTruthy()
    const retry = screen.getByRole('button', { name: /重新读取/ })
    expect(retry).toBeTruthy()
    await settle(() => {
      fireEvent.click(retry)
    })
    expect(gateway.getCalls).toHaveLength(2)
    expect(gateway.getCalls[1]!.date).toBe('2026-12-16')
    await settle(() => {
      gateway.getCalls[1]!.resolve(RECORD)
    })
    expect(screen.getByText('背部训练')).toBeTruthy()
  })

  it('refreshToken 变化后重取当日详情（保存后失效）', async () => {
    const gateway = createDeferredGateway()
    const { rerender } = render(
      <RecordsPage
        date="2026-12-16"
        today={TODAY}
        workout={new WorkoutService(gateway)}
        refreshToken={0}
        onDateChange={() => {}}
        onEditDay={() => {}}
      />,
    )
    await settle(() => {
      gateway.getCalls[0]!.resolve(RECORD)
    })
    rerender(
      <RecordsPage
        date="2026-12-16"
        today={TODAY}
        workout={new WorkoutService(gateway)}
        refreshToken={1}
        onDateChange={() => {}}
        onEditDay={() => {}}
      />,
    )
    expect(gateway.getCalls).toHaveLength(2)
    await settle(() => {
      gateway.getCalls[1]!.resolve({ ...RECORD, durationMinutes: 45 })
    })
    expect(screen.getByText('45')).toBeTruthy()
  })
})
