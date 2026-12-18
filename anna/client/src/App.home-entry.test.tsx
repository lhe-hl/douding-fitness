// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkoutDay } from '@douding/shared'
import { App } from './App'
import { MockWorkoutGateway } from './platform/mock-host'
import type { PlatformContext } from './platform/types'

/**
 * H06 回归（Codex 首轮独立验收复现场景）：
 * 1. 保存与单日读回成功、getHome 汇总刷新失败 → 首页显示旧快照，
 *    再次打开编辑器必须显示最新读回值，而不是旧快照；
 * 2. 首页卡片入口与全局快捷入口（底栏第三格）共用同一确认逻辑；
 * 3. 无法确认最新数据时先 getDay；读取失败不得用空表单覆盖已有记录；
 * 4. 覆盖首次新增与仅改备注场景。
 */

let testContext: PlatformContext | null = null

function getContext(): PlatformContext {
  if (testContext == null) throw new Error('测试上下文尚未初始化')
  return testContext
}

vi.mock('./platform', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./platform')>()
  return {
    ...actual,
    createPlatform: () => Promise.resolve(getContext()),
  }
})

const TODAY = '2026-12-18'

function useTestGateway(gateway: MockWorkoutGateway): void {
  testContext = { gateway, sourceLabel: '本地模拟数据', isMock: true, mock: gateway }
}

function seedToday(gateway: MockWorkoutGateway, minutes: number, notes: string | null = null): void {
  gateway.store.set(TODAY, { date: TODAY, bodyParts: ['腿'], durationMinutes: minutes, notes })
}

/** jsdom 不应用模块 CSS：底栏圆形按钮无文本内容，页头按钮带文本，以此区分同名入口。 */
function clickBottomBarAction(label: string): void {
  const buttons = screen.getAllByRole('button', { name: label })
  const bar = buttons.find((button) => (button.textContent ?? '').length === 0)
  if (bar == null) throw new Error(`未找到底栏快捷按钮：${label}`)
  fireEvent.click(bar)
}

function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(element, value)
  element.dispatchEvent(new Event('input', { bubbles: true }))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 18, 15, 0, 0).getTime() })
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia
  // jsdom 非视觉模式：提供 rAF 桩，保证关闭/导航后的焦点恢复路径可执行
  if (typeof window.requestAnimationFrame !== 'function') {
    window.requestAnimationFrame = ((callback: FrameRequestCallback) =>
      window.setTimeout(() => callback(Date.now()), 0)) as typeof window.requestAnimationFrame
  }
})

afterEach(() => {
  cleanup()
  testContext = null
  vi.useRealTimers()
})

it('手机底栏按首页、健身、今日快捷操作排列', async () => {
  useTestGateway(new MockWorkoutGateway())
  render(<App />)
  await screen.findByRole('region', { name: '今日训练' })
  const nav = screen.getByRole('button', { name: '健身' }).closest('nav')!
  const buttons = within(nav).getAllByRole('button')
  expect(buttons.map(button => button.getAttribute('aria-label') ?? button.textContent))
    .toEqual(['首页', '健身', '记录训练'])
})

describe('H06 今日编辑入口（App 集成）', () => {
  it('保存读回成功但汇总刷新失败后，两个入口都回填最新值而非旧快照', async () => {
    const gateway = new MockWorkoutGateway()
    useTestGateway(gateway)
    seedToday(gateway, 40)
    render(<App />)

    const todayRegion = await screen.findByRole('region', { name: '今日训练' })
    expect(within(todayRegion).getByText('40')).toBeTruthy()

    // 打开编辑器（汇总新鲜，走快路径）：回填 40
    fireEvent.click(screen.getByRole('button', { name: '编辑' }))
    const input = (await screen.findByLabelText(/训练时长/)) as HTMLInputElement
    expect(input.value).toBe('40')

    // 改为 45 保存；随后令 getHome 汇总刷新失败（保存与单日读回不受影响）
    setNativeValue(input, '45')
    gateway.failureMode = 'home'
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    // 编辑器关闭，首页显示旧快照与过期横幅（Codex 复现态）
    expect(await screen.findByText(/数据更新失败/)).toBeTruthy()
    expect(screen.queryByLabelText(/训练时长/)).toBeNull()

    // 首页卡片入口：必须显示最新读回的 45，不得回填旧快照 40
    fireEvent.click(screen.getByRole('button', { name: '编辑' }))
    const reopened = (await screen.findByLabelText(/训练时长/)) as HTMLInputElement
    expect(reopened.value).toBe('45')

    // 关闭后走全局快捷入口（底栏第三格），同样是 45
    fireEvent.click(screen.getByRole('button', { name: '关闭编辑器' }))
    clickBottomBarAction('编辑今日训练')
    const viaBar = (await screen.findByLabelText(/训练时长/)) as HTMLInputElement
    expect(viaBar.value).toBe('45')

    // 仅改备注再保存：时长保持 45，备注生效（汇总仍失败也不影响回填）
    setNativeValue(screen.getByLabelText(/备注（选填）/) as HTMLTextAreaElement, '状态很好')
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByText(/数据更新失败/)).toBeTruthy()
    expect(screen.queryByLabelText(/训练时长/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '编辑' }))
    const afterNotes = (await screen.findByLabelText(/训练时长/)) as HTMLInputElement
    expect(afterNotes.value).toBe('45')
    expect((screen.getByLabelText(/备注（选填）/) as HTMLTextAreaElement).value).toBe('状态很好')
  })

  it('汇总失败且 getDay 确认也失败：不开空编辑器覆盖记录，恢复后正常打开', async () => {
    const gateway = new MockWorkoutGateway()
    useTestGateway(gateway)
    seedToday(gateway, 40)
    // 首次汇总失败：无任何可信数据
    gateway.failureMode = 'home'
    render(<App />)
    expect(await screen.findByText('暂时无法加载训练数据')).toBeTruthy()

    // 汇总不可信 → 走 getDay 确认；读取也失败 → 只提示，不打开编辑器
    gateway.failureMode = 'get'
    clickBottomBarAction('记录训练')
    expect(await screen.findByText(/读取今日记录失败/)).toBeTruthy()
    expect(screen.queryByLabelText(/训练时长/)).toBeNull()

    // 恢复后重新进入：读回真实记录再打开
    gateway.failureMode = 'none'
    clickBottomBarAction('记录训练')
    const input = (await screen.findByLabelText(/训练时长/)) as HTMLInputElement
    expect(input.value).toBe('40')
  })

  it('空账户首次新增：确认无记录后以新增模式打开，保存后快捷入口切换为编辑', async () => {
    const gateway = new MockWorkoutGateway()
    useTestGateway(gateway)
    render(<App />)

    // 空账户：0 天 0 分钟 + 记录入口（限定今日训练卡片区域，排除隐藏记录页的同文案）
    const todayRegion = await screen.findByRole('region', { name: '今日训练' })
    expect(within(todayRegion).getByText('今天还没有训练记录')).toBeTruthy()

    // 底栏快捷入口：getHome 确认无记录 → 新增模式打开
    clickBottomBarAction('记录训练')
    expect(await screen.findByRole('heading', { name: '记录训练' })).toBeTruthy()
    const input = (await screen.findByLabelText(/训练时长/)) as HTMLInputElement
    expect(input.value).toBe('30')

    // 选胸 45 分钟保存：首页刷新为新数据
    fireEvent.click(screen.getByRole('button', { name: '胸' }))
    setNativeValue(input, '45')
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    const refreshedToday = await screen.findByRole('region', { name: '今日训练' })
    expect(within(refreshedToday).getByText('45')).toBeTruthy()
    expect(screen.queryByLabelText(/训练时长/)).toBeNull()

    // 快捷入口切换为编辑；再次进入回填 45
    clickBottomBarAction('编辑今日训练')
    const reopened = (await screen.findByLabelText(/训练时长/)) as HTMLInputElement
    expect(reopened.value).toBe('45')
  })
})
