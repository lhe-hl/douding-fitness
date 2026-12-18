// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GetDayInput, WorkoutDay, WorkoutGateway } from '@douding/shared'
import type { PlatformContext } from '../../platform/types'
import { VerifyPage } from './VerifyPage'

/**
 * T05 回归：保存响应跨日期切换的异步竞态。
 * 复核复现路径：挂起 A 日保存 → 切换到 B 日并完成读取 → 放行 A 日保存。
 * 要求结果区与状态提示始终与选中日期一致，过期保存不得触发读回。
 */

type SaveCall = {
  input: WorkoutDay
  resolve: (day: WorkoutDay) => void
  reject: (error: unknown) => void
}
type GetCall = {
  date: string
  resolve: (day: WorkoutDay | null) => void
  reject: (error: unknown) => void
}

/** 可控网关：每次调用挂起，由测试决定放行时机与结果。 */
class DeferredGateway implements WorkoutGateway {
  readonly saveCalls: SaveCall[] = []
  readonly getCalls: GetCall[] = []

  saveDay(input: WorkoutDay): Promise<WorkoutDay> {
    return new Promise((resolve, reject) => {
      this.saveCalls.push({ input, resolve, reject })
    })
  }

  getDay(input: GetDayInput): Promise<WorkoutDay | null> {
    return new Promise((resolve, reject) => {
      this.getCalls.push({ date: input.date, resolve, reject })
    })
  }
}

const TODAY = '2026-12-18'
const OTHER_DATE = '2026-11-10'
const TODAY_RECORD: WorkoutDay = { date: TODAY, bodyParts: ['胸'], durationMinutes: 30, notes: null }
const OTHER_RECORD: WorkoutDay = {
  date: OTHER_DATE,
  bodyParts: ['背'],
  durationMinutes: 20,
  notes: '十一月记录',
}

function renderPage(): DeferredGateway {
  const gateway = new DeferredGateway()
  const platform: PlatformContext = { gateway, sourceLabel: '回归测试', isMock: false }
  render(<VerifyPage platform={platform} />)
  return gateway
}

function selectChest(): void {
  fireEvent.click(screen.getByRole('button', { name: '胸' }))
}

function clickSave(): void {
  fireEvent.click(screen.getByTestId('save'))
}

/** 用原型 setter 写值再派发 input 事件，绕开 React 值追踪，真实触发 onChange。 */
function changeDate(value: string): void {
  const input = document.querySelector('#workout-date') as HTMLInputElement
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

async function settle(flush: () => void): Promise<void> {
  await act(async () => {
    flush()
  })
}

beforeEach(() => {
  // 固定时钟：今天恒为 2026-12-18（仅伪造 Date，不伪造计时器）
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 18, 10, 0, 0).getTime() })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('T05 回归：保存跨日期竞态', () => {
  it('保存响应延迟成功：不得覆盖切换后日期的读回结果', async () => {
    const gateway = renderPage()
    await settle(() => {
      gateway.getCalls[0]!.resolve(null) // 初始读取今天：当日无记录
    })

    selectChest()
    clickSave()
    expect(gateway.saveCalls).toHaveLength(1)
    expect(gateway.saveCalls[0]!.input.date).toBe(TODAY)

    await settle(() => {
      changeDate(OTHER_DATE)
    })
    await settle(() => {
      gateway.getCalls[1]!.resolve(OTHER_RECORD)
    })
    expect(screen.getByText(OTHER_DATE)).toBeTruthy()

    // 放行今天的保存响应（此时选中日期已切换）
    await settle(() => {
      gateway.saveCalls[0]!.resolve(TODAY_RECORD)
    })

    // 结果区仍显示选中日 11-10 的记录
    expect(screen.getByText(OTHER_DATE)).toBeTruthy()
    expect(screen.getByText(OTHER_RECORD.notes!)).toBeTruthy()
    // 结果区不得出现 12-18 的数据
    expect(screen.queryByText(TODAY)).toBeNull()
    // 过期保存不得针对旧日期发起读回
    expect(gateway.getCalls).toHaveLength(2)

    // 状态标注实际保存的日期，且不声称当前选中日期已保存
    const status = screen.getByTestId('status')
    expect(status.textContent).toContain(TODAY)
    expect(status.textContent).toContain('非当前查看日期')
    expect(status.textContent).not.toContain(`已保存 ${OTHER_DATE}`)
  })

  it('保存响应延迟失败：结果区保持选中日，状态标注原日期且不提示可重试', async () => {
    const gateway = renderPage()
    await settle(() => {
      gateway.getCalls[0]!.resolve(null)
    })

    selectChest()
    clickSave()
    expect(gateway.saveCalls).toHaveLength(1)

    await settle(() => {
      changeDate(OTHER_DATE)
    })
    await settle(() => {
      gateway.getCalls[1]!.resolve(OTHER_RECORD)
    })

    await settle(() => {
      gateway.saveCalls[0]!.reject(new Error('STORAGE_UPSTREAM 存储服务暂时不可用，请稍后重试'))
    })

    // 结果区仍是选中日 11-10 的记录
    expect(screen.getByText(OTHER_RECORD.notes!)).toBeTruthy()
    expect(screen.queryByText(TODAY)).toBeNull()
    expect(gateway.getCalls).toHaveLength(2)

    // 状态标注 12-18 的保存未完成，不提示可重试（当前表单已属另一日期）
    const status = screen.getByTestId('status')
    expect(status.textContent).toContain(TODAY)
    expect(status.textContent).toContain('未完成')
    expect(status.textContent).not.toContain('可重试')
    expect(status.textContent).not.toContain(OTHER_DATE)
  })

  it('保存期间清空日期：清空后的视图不被过期保存覆盖', async () => {
    const gateway = renderPage()
    await settle(() => {
      gateway.getCalls[0]!.resolve(null)
    })

    selectChest()
    clickSave()
    expect(gateway.saveCalls).toHaveLength(1)

    await settle(() => {
      changeDate('')
    })
    expect(screen.getByText('选择日期后显示当日记录')).toBeTruthy()

    await settle(() => {
      gateway.saveCalls[0]!.resolve(TODAY_RECORD)
    })

    // 结果区保持清空后的空态提示
    expect(screen.getByText('选择日期后显示当日记录')).toBeTruthy()
    // 状态标注原日期的保存结果
    const status = screen.getByTestId('status')
    expect(status.textContent).toContain(TODAY)
    expect(status.textContent).toContain('非当前查看日期')
    // 日期为空时保存按钮禁用
    expect((screen.getByTestId('save') as HTMLButtonElement).disabled).toBe(true)
  })

  it('未切换日期时保存后正常读回当前日期（原行为保持）', async () => {
    const gateway = renderPage()
    await settle(() => {
      gateway.getCalls[0]!.resolve(null)
    })

    selectChest()
    clickSave()
    expect(gateway.saveCalls).toHaveLength(1)

    await settle(() => {
      gateway.saveCalls[0]!.resolve(TODAY_RECORD)
    })
    // 保存成功后对当前日期发起读回
    expect(gateway.getCalls).toHaveLength(2)
    expect(gateway.getCalls[1]!.date).toBe(TODAY)
    await settle(() => {
      gateway.getCalls[1]!.resolve(TODAY_RECORD)
    })

    expect(screen.getByText(TODAY)).toBeTruthy()
    expect(screen.getByText('30 分钟')).toBeTruthy()
    const status = screen.getByTestId('status')
    expect(status.textContent).toBe(`已保存 ${TODAY} · 30 分钟`)
  })
})
