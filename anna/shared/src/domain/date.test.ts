import { describe, expect, it } from 'vitest'
import { isFutureDateString, isValidLocalDateString, localTodayString } from './date'

describe('isValidLocalDateString', () => {
  it.each([
    ['2026-12-18', true],
    ['2026-02-28', true],
    ['2024-02-29', true],
    ['2100-02-28', true],
    ['2026-13-01', false],
    ['2026-00-15', false],
    ['2026-02-30', false],
    ['2024-02-30', false],
    ['2026-12-31', true],
    ['2026-12-1', false],
    ['2026-12-188', false],
    ['2026/12/18', false],
    ['2026-12-18T00:00:00.000Z', false],
    ['20261218', false],
    ['0001-01-01', true],
    ['', false],
  ])('%s → %s', (input, expected) => {
    expect(isValidLocalDateString(input as string)).toBe(expected)
  })
})

describe('localTodayString', () => {
  it('按本地时区输出 YYYY-MM-DD', () => {
    expect(localTodayString(new Date(2026, 11, 18, 23, 30))).toBe('2026-12-18')
    expect(localTodayString(new Date(2027, 0, 1, 0, 5))).toBe('2027-01-01')
  })
  it('月份与日期补零', () => {
    expect(localTodayString(new Date(2026, 2, 7, 10, 0))).toBe('2026-03-07')
  })
  it('临近午夜不受 UTC 影响', () => {
    // 本地 2026-12-31 23:59 仍属 12-31，禁止 UTC 截断到次日
    expect(localTodayString(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
  })
})

describe('isFutureDateString', () => {
  it('字典序比较日期', () => {
    expect(isFutureDateString('2026-12-19', '2026-12-18')).toBe(true)
    expect(isFutureDateString('2026-12-18', '2026-12-18')).toBe(false)
    expect(isFutureDateString('2026-12-17', '2026-12-18')).toBe(false)
  })
  it('跨年周正确比较', () => {
    expect(isFutureDateString('2027-01-01', '2026-12-31')).toBe(true)
    expect(isFutureDateString('2026-12-31', '2027-01-01')).toBe(false)
  })
})
