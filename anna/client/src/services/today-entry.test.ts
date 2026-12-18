import { describe, expect, it } from 'vitest'
import type { WorkoutDay } from '@douding/shared'
import { TodayEntryController } from './today-entry'

/**
 * 今日编辑入口新鲜度决策（H06 回归）：
 * 保存读回成功但 getHome 汇总刷新失败时，编辑入口不得再用旧快照打开。
 */
const TODAY = '2026-12-18'

function record(minutes: number, notes: string | null = null): WorkoutDay {
  return { date: TODAY, bodyParts: ['腿'], durationMinutes: minutes, notes }
}

describe('TodayEntryController', () => {
  it('getHome 成功后：同日持有快照，可直接打开', () => {
    const entry = new TodayEntryController()
    entry.markHomeSuccess(TODAY, record(40))
    expect(entry.isHomeFresh(TODAY)).toBe(true)
    expect(entry.canOpenDirectly(TODAY, false)).toBe(true)
    expect(entry.getLatest(TODAY)).toEqual(record(40))
  })

  it('保存读回覆盖最新值，汇总仍视为新鲜', () => {
    const entry = new TodayEntryController()
    entry.markHomeSuccess(TODAY, record(40))
    entry.markLatest(TODAY, record(45))
    expect(entry.getLatest(TODAY)).toEqual(record(45))
    expect(entry.canOpenDirectly(TODAY, false)).toBe(true)
  })

  it('汇总刷新失败（error 横幅在屏）后不得直接打开，必须重新确认', () => {
    const entry = new TodayEntryController()
    entry.markHomeSuccess(TODAY, record(40))
    entry.markLatest(TODAY, record(45))
    expect(entry.canOpenDirectly(TODAY, true)).toBe(false)
  })

  it('跨日后旧快照与新汇总全部失效', () => {
    const entry = new TodayEntryController()
    entry.markHomeSuccess(TODAY, record(40))
    const tomorrow = '2026-12-19'
    expect(entry.isHomeFresh(tomorrow)).toBe(false)
    expect(entry.canOpenDirectly(tomorrow, false)).toBe(false)
    expect(entry.getLatest(tomorrow)).toBeUndefined()
  })

  it('从未成功加载汇总时不允许直接打开', () => {
    const entry = new TodayEntryController()
    expect(entry.canOpenDirectly(TODAY, false)).toBe(false)
    expect(entry.getLatest(TODAY)).toBeUndefined()
  })

  it('确认过的空记录（null）也允许直接打开：首次新增走快路径', () => {
    const entry = new TodayEntryController()
    entry.markHomeSuccess(TODAY, null)
    expect(entry.canOpenDirectly(TODAY, false)).toBe(true)
    expect(entry.getLatest(TODAY)).toBeNull()
  })

  it('getDay 确认结果同样更新最新值（含确认无记录）', () => {
    const entry = new TodayEntryController()
    entry.markLatest(TODAY, record(45))
    entry.markLatest(TODAY, null)
    expect(entry.getLatest(TODAY)).toBeNull()
  })
})
