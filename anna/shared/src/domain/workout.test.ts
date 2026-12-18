import { describe, expect, it } from 'vitest'
import { parseGetDayInput, parseSaveDayInput } from './workout'

const base = { date: '2026-12-18', bodyParts: ['胸'], durationMinutes: 45, notes: null }

describe('parseSaveDayInput 日期', () => {
  it('接受合法记录', () => {
    expect(parseSaveDayInput({ ...base })).toEqual({
      ok: true,
      value: { date: '2026-12-18', bodyParts: ['胸'], durationMinutes: 45, notes: null },
    })
  })
  it.each([
    '2026-13-01',
    '2026-02-30',
    '2026-12-1',
    '2026/12/18',
    '2026-12-18T00:00:00.000Z',
    '',
  ])('拒绝无效日期 %s', (date) => {
    const result = parseSaveDayInput({ ...base, date })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.field).toBe('date')
      expect(result.error.code).toBe('INVALID_DATE')
    }
  })
  it('非字符串日期拒绝', () => {
    const result = parseSaveDayInput({ ...base, date: 20261218 })
    expect(result.ok).toBe(false)
  })
  it('today 存在时拒绝未来日期', () => {
    const result = parseSaveDayInput({ ...base, date: '2026-12-19', today: '2026-12-18' })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('FUTURE_DATE')
  })
  it('today 等于日期时通过', () => {
    expect(parseSaveDayInput({ ...base, today: '2026-12-18' }).ok).toBe(true)
  })
  it('today 无效时拒绝', () => {
    const result = parseSaveDayInput({ ...base, today: '2026-13-99' })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('INVALID_DATE')
  })
  it('today 为 null 时跳过未来日期校验', () => {
    expect(parseSaveDayInput({ ...base, today: null }).ok).toBe(true)
  })
})

describe('parseSaveDayInput 部位', () => {
  it('去除首尾空白并去重（保序）', () => {
    const result = parseSaveDayInput({ ...base, bodyParts: [' 胸 ', '胸', '肩 ', '肩'] })
    expect(result).toEqual({ ok: true, value: { date: '2026-12-18', bodyParts: ['胸', '肩'], durationMinutes: 45, notes: null } })
  })
  it('空数组拒绝', () => {
    const result = parseSaveDayInput({ ...base, bodyParts: [] })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('EMPTY_BODY_PARTS')
  })
  it('全空白拒绝', () => {
    const result = parseSaveDayInput({ ...base, bodyParts: ['  ', ' '] })
    expect(result.ok).toBe(false)
  })
  it('非字符串元素拒绝', () => {
    const result = parseSaveDayInput({ ...base, bodyParts: ['胸', 1] })
    expect(result.ok).toBe(false)
  })
  it('非数组拒绝', () => {
    const result = parseSaveDayInput({ ...base, bodyParts: '胸' })
    expect(result.ok).toBe(false)
  })
})

describe('parseSaveDayInput 时长', () => {
  it.each([0, -5, 601, 45.5, Number.NaN, Number.POSITIVE_INFINITY])('拒绝非法值 %s', (durationMinutes) => {
    const result = parseSaveDayInput({ ...base, durationMinutes })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('INVALID_DURATION')
  })
  it.each([1, 600])('接受边界值 %s', (durationMinutes) => {
    expect(parseSaveDayInput({ ...base, durationMinutes }).ok).toBe(true)
  })
  it('拒绝字符串时长', () => {
    const result = parseSaveDayInput({ ...base, durationMinutes: '45' })
    expect(result.ok).toBe(false)
  })
})

describe('parseSaveDayInput 备注', () => {
  it('空白保存为 null', () => {
    const result = parseSaveDayInput({ ...base, notes: '   ' })
    expect(result).toEqual({ ok: true, value: { date: '2026-12-18', bodyParts: ['胸'], durationMinutes: 45, notes: null } })
  })
  it('undefined 视为无备注', () => {
    const result = parseSaveDayInput({ date: '2026-12-18', bodyParts: ['胸'], durationMinutes: 45 })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.notes).toBeNull()
  })
  it('保留非空备注并去首尾空白', () => {
    const result = parseSaveDayInput({ ...base, notes: ' 练完感觉不错 ' })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.notes).toBe('练完感觉不错')
  })
  it('超长拒绝', () => {
    const result = parseSaveDayInput({ ...base, notes: 'a'.repeat(501) })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('NOTES_TOO_LONG')
  })
  it('非字符串拒绝', () => {
    const result = parseSaveDayInput({ ...base, notes: 123 })
    expect(result.ok).toBe(false)
  })
})

describe('parseSaveDayInput 顶层', () => {
  it('非对象拒绝', () => {
    for (const raw of [null, undefined, 'text', 123, [], true]) {
      const result = parseSaveDayInput(raw)
      expect(result.ok).toBe(false)
    }
  })
})

describe('parseGetDayInput', () => {
  it('接受合法日期', () => {
    expect(parseGetDayInput({ date: '2026-12-18' })).toEqual({ ok: true, value: { date: '2026-12-18' } })
  })
  it.each(['2026-13-01', '2026-02-30', '20261218', ''])('拒绝无效日期 %s', (date) => {
    const result = parseGetDayInput({ date })
    expect(result.ok).toBe(false)
  })
  it('非对象拒绝', () => {
    expect(parseGetDayInput('2026-12-18').ok).toBe(false)
    expect(parseGetDayInput(null).ok).toBe(false)
  })
})
