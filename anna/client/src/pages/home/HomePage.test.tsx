// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HomeResult, WorkoutDay, WorkoutGateway } from '@douding/shared'
import { HomePage } from './HomePage'
import type { HomeState } from '../../services/home.service'

/**
 * 首页四区渲染：空账户、已加载、失败保留旧数据与重试。
 * 数据边界对应 H01/H02；recent 数量切换由 useMediaQuery 控制（宽屏 5 / 窄屏 3）。
 */

const TODAY = '2026-12-18'

function homeStateOf(data: HomeResult | null, error: unknown = null): HomeState {
  if (data == null) {
    return {
      status: 'idle',
      data: null,
      updatedAt: null,
      error: error as HomeState['error'],
    }
  }
  return { status: 'loaded', data, updatedAt: '14:00:00', error: error as HomeState['error'] }
}

const LOADING_STATE: HomeState = { status: 'loading', data: null, updatedAt: null, error: null }

function renderHome(state: HomeState, handlers: Partial<Record<'onRetry' | 'onOpenRecords' | 'onEditToday', () => void>> = {}) {
  render(
    <HomePage
      home={state}
      today={TODAY}
      onRetry={handlers.onRetry ?? (() => {})}
      onOpenRecords={handlers.onOpenRecords ?? (() => {})}
      onEditToday={handlers.onEditToday ?? (() => {})}
    />,
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 18, 15, 0, 0).getTime() })
  // jsdom 自带 matchMedia 会把 (min-width:1024px) 判为匹配；无条件覆盖为窄屏，保证分支确定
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
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('H01 空账户首次打开', () => {
  it('显示 0 天 0 分钟、记录入口，最近训练区收起', () => {
    renderHome(homeStateOf({ today: null, week: [], recent: [] }))
    // 两个统计值都是 0，通过各自隐藏标签定位所在统计块断言
    expect(screen.getByText('本周已练天数').closest('div')?.textContent).toContain('0天')
    expect(screen.getByText('本周累计分钟').closest('div')?.textContent).toContain('0分钟')
    expect(screen.getAllByText('分钟').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: '记录 12月18日 的训练' })).toBeTruthy()
    // 最近训练区收起（不渲染卡片）
    expect(screen.queryByText('最近训练')).toBeNull()
  })

  it('首次读取失败：显示重试错误，不显示虚假 0 值', () => {
    renderHome({
      status: 'error',
      data: null,
      updatedAt: null,
      error: { kind: 'STORAGE', message: '存储服务暂时不可用', retryable: true, name: 'WorkoutServiceError' } as never,
    })
    expect(screen.getByText('暂时无法加载训练数据')).toBeTruthy()
    expect(screen.getByRole('button', { name: /重试/ })).toBeTruthy()
    // 不渲染 0 天统计（卡片骨架期不显示数值）
    expect(screen.queryByText('本周训练')).toBeNull()
  })

  it('加载中保持卡片布局（骨架），不显示数据', () => {
    renderHome(LOADING_STATE)
    expect(screen.getByLabelText('正在加载训练数据')).toBeTruthy()
    expect(screen.queryByText('本周训练')).toBeNull()
  })
})

describe('H02 已加载首页', () => {
  const DATA: HomeResult = {
    today: { date: TODAY, bodyParts: ['腿'], durationMinutes: 40, notes: '深蹲比上次轻松' },
    week: [
      { date: '2026-12-14', bodyParts: ['胸'], durationMinutes: 35 },
      { date: '2026-12-16', bodyParts: ['背'], durationMinutes: 50 },
      { date: TODAY, bodyParts: ['腿'], durationMinutes: 40 },
    ],
    recent: [
      { date: '2026-12-16', bodyParts: ['背'], durationMinutes: 50 },
      { date: '2026-12-14', bodyParts: ['胸'], durationMinutes: 35 },
      { date: '2026-12-12', bodyParts: ['肩'], durationMinutes: 30 },
      { date: '2026-12-10', bodyParts: ['有氧'], durationMinutes: 25 },
      { date: '2026-12-08', bodyParts: ['胸'], durationMinutes: 40 },
    ],
  }

  it('统计与今日卡片与最近训练正确渲染（窄屏 3 条）', () => {
    renderHome(homeStateOf(DATA))
    expect(screen.getByText('3')).toBeTruthy() // 3 天
    expect(screen.getByText('125')).toBeTruthy() // 125 分钟
    expect(screen.getByText('腿部训练')).toBeTruthy()
    expect(screen.getByText('深蹲比上次轻松')).toBeTruthy()
    expect(screen.getByText('已完成')).toBeTruthy()
    // 窄屏 recent 3 条（12-16/12-14/12-12），其余不渲染
    expect(screen.getByText('12月16日')).toBeTruthy()
    expect(screen.getByText('12月12日')).toBeTruthy()
    expect(screen.queryByText('12月10日')).toBeNull()
    expect(screen.queryByText('12月8日')).toBeNull()
  })

  it('今日始终不出现在最近训练（数据层已保证，渲染层再核验）', () => {
    renderHome(homeStateOf(DATA))
    // 只核验最近训练区的行；本周柱形里今天出现是预期行为
    const recent = within(screen.getByRole('region', { name: '最近训练' }))
    const rows = recent.getAllByRole('button', { name: /查看详情/ })
    expect(rows).toHaveLength(3)
    for (const row of rows) {
      expect(row.getAttribute('aria-label')).not.toContain('12月18日')
    }
  })

  it('刷新失败保留旧数据并显示上次更新与重试', () => {
    renderHome(
      homeStateOf(DATA, { kind: 'STORAGE', message: '存储服务暂时不可用', retryable: true, name: 'WorkoutServiceError' } as never),
    )
    expect(screen.getByText(/数据更新失败/)).toBeTruthy()
    expect(screen.getByText(/上次更新/)).toBeTruthy()
    expect(screen.getByText('125')).toBeTruthy() // 旧数据仍在
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy()
  })

  it('柱形可点击进入对应日期；未来日禁用', () => {
    const onOpenRecords = vi.fn()
    renderHome(homeStateOf(DATA), { onOpenRecords })
    const wed = screen.getByRole('button', { name: '12月16日 星期三，背 50 分钟，查看详情' })
    fireEvent.click(wed)
    expect(onOpenRecords).toHaveBeenCalledWith('2026-12-16')
    const sat = screen.getByRole('button', { name: /12月19日 星期六，未来日期/ })
    expect((sat as HTMLButtonElement).disabled).toBe(true)
  })
})
