import { describe, expect, it } from 'vitest'
import {
  buildHomeResult,
  formatDateLabel,
  greetingText,
  homeWeekStats,
  isValidHomeInput,
  parseHomeResult,
  weekDates,
  weekSlots,
  weekStart,
  weekdayLabel,
  weekdayShort,
} from './home'

describe('weekStart（周日归属当前周）', () => {
  it('周一至周六返回本周一', () => {
    expect(weekStart('2026-12-16')).toBe('2026-12-14') // 周三
    expect(weekStart('2026-12-14')).toBe('2026-12-14') // 周一
    expect(weekStart('2026-12-19')).toBe('2026-12-14') // 周六
  })
  it('周日归属上一个周一开头的周（H03 跨周语义）', () => {
    expect(weekStart('2026-12-20')).toBe('2026-12-14') // 周日
    expect(weekStart('2027-01-03')).toBe('2026-12-28') // 2027-01-03 是周日
  })
  it('跨年周正确（12-28 周一跨到次年 1-3 周日）', () => {
    expect(weekDates('2027-01-03')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ])
  })
  it('月初与月末日期不越界（2027-03-01 本身是周一）', () => {
    expect(weekStart('2026-12-01')).toBe('2026-11-30')
    expect(weekStart('2027-03-01')).toBe('2027-03-01')
    expect(weekStart('2027-02-28')).toBe('2027-02-22') // 周日
  })
})

describe('homeWeekStats（去重统计）', () => {
  it('天数与分钟取自同一组记录', () => {
    const stats = homeWeekStats([
      { date: '2026-12-14', durationMinutes: 35 },
      { date: '2026-12-16', durationMinutes: 50 },
      { date: '2026-12-18', durationMinutes: 40 },
    ])
    expect(stats).toEqual({ days: 3, minutes: 125 })
  })
  it('重复日期只计一天一次', () => {
    const stats = homeWeekStats([
      { date: '2026-12-18', durationMinutes: 30 },
      { date: '2026-12-18', durationMinutes: 45 },
    ])
    expect(stats).toEqual({ days: 1, minutes: 45 })
  })
  it('空数组为 0 天 0 分钟', () => {
    expect(homeWeekStats([])).toEqual({ days: 0, minutes: 0 })
  })
})

describe('buildHomeResult', () => {
  const record = (date: string, minutes: number, parts: string[] = ['胸']) => ({
    date,
    bodyParts: parts,
    durationMinutes: minutes,
    notes: null,
  })

  it('H02：周五今天，周一/三/五记录 → today=周五，week 3 条，recent 从周三开始', () => {
    const result = buildHomeResult(
      [record('2026-12-18', 40, ['腿']), record('2026-12-16', 50, ['背']), record('2026-12-14', 35)],
      '2026-12-18',
    )
    expect(result.today?.durationMinutes).toBe(40)
    expect(result.week.map((item) => item.date)).toEqual(['2026-12-14', '2026-12-16', '2026-12-18'])
    expect(result.recent.map((item) => item.date)).toEqual(['2026-12-16', '2026-12-14'])
  })

  it('recent 严格早于今天且最多 5 日（降序）', () => {
    const records = Array.from({ length: 8 }, (_, i) => record(`2026-12-0${8 - i}`, 20))
    const result = buildHomeResult([...records, record('2026-12-18', 30)], '2026-12-18')
    expect(result.recent.map((item) => item.date)).toEqual([
      '2026-12-08',
      '2026-12-07',
      '2026-12-06',
      '2026-12-05',
      '2026-12-04',
    ])
  })

  it('H03：周日今天，跨年周内 12-31 与 01-01 各 20 分钟', () => {
    const result = buildHomeResult(
      [record('2026-12-31', 20), record('2027-01-01', 20)],
      '2027-01-03',
    )
    expect(result.today).toBeNull()
    expect(result.week.map((item) => item.date)).toEqual(['2026-12-31', '2027-01-01'])
    expect(result.recent.map((item) => item.date)).toEqual(['2027-01-01', '2026-12-31'])
  })

  it('H03：周一新周归零，历史仍在 recent', () => {
    const result = buildHomeResult(
      [record('2026-12-31', 20), record('2027-01-01', 20)],
      '2027-01-04',
    )
    expect(result.week).toEqual([])
    expect(result.today).toBeNull()
    expect(result.recent.map((item) => item.date)).toEqual(['2027-01-01', '2026-12-31'])
  })

  it('重复日期去重（首条优先）', () => {
    const result = buildHomeResult([record('2026-12-18', 30), record('2026-12-18', 99)], '2026-12-18')
    expect(result.today?.durationMinutes).toBe(30)
    expect(result.week).toHaveLength(1)
  })

  it('间隔超过一个月的历史进入 recent，本周无记录为空', () => {
    const result = buildHomeResult([record('2026-10-20', 60), record('2026-09-05', 90)], '2026-12-18')
    expect(result.week).toEqual([])
    expect(result.recent.map((item) => item.date)).toEqual(['2026-10-20', '2026-09-05'])
  })
})

describe('weekSlots（七天槽位）', () => {
  it('全零周维持七日基线，不出现 NaN 高度', () => {
    const slots = weekSlots([], '2026-12-18')
    expect(slots).toHaveLength(7)
    expect(slots.every((slot) => slot.summary === null)).toBe(true)
  })
  it('今天高亮、未来日禁用、过去无记录日为空', () => {
    const slots = weekSlots(
      [{ date: '2026-12-14', bodyParts: ['胸'], durationMinutes: 35 }],
      '2026-12-18',
    )
    const friday = slots.find((slot) => slot.date === '2026-12-18')
    const saturday = slots.find((slot) => slot.date === '2026-12-19')
    const monday = slots.find((slot) => slot.date === '2026-12-14')
    expect(friday?.isToday).toBe(true)
    expect(friday?.isFuture).toBe(false)
    expect(saturday?.isFuture).toBe(true)
    expect(monday?.summary?.durationMinutes).toBe(35)
  })
})

describe('格式化与问候', () => {
  it('日期显示：同年省略年份，跨年带年份', () => {
    expect(formatDateLabel('2026-12-16', '2026-12-18')).toBe('12月16日')
    expect(formatDateLabel('2026-12-31', '2027-01-03')).toBe('2026年12月31日')
    expect(formatDateLabel('2027-01-01', '2026-12-31')).toBe('2027年1月1日')
  })
  it('星期名称', () => {
    expect(weekdayLabel('2026-12-18')).toBe('星期五')
    expect(weekdayLabel('2026-12-20')).toBe('星期日')
    expect(weekdayShort('2026-12-18')).toBe('五')
  })
  it('分时问候（参考基准 14:26 → 下午好）', () => {
    expect(greetingText(14)).toBe('下午好')
    expect(greetingText(8)).toBe('早上好')
    expect(greetingText(12)).toBe('中午好')
    expect(greetingText(19)).toBe('晚上好')
    expect(greetingText(2)).toBe('夜深了')
    expect(greetingText(5)).toBe('早上好')
    expect(greetingText(23)).toBe('夜深了')
  })
})

describe('isValidHomeInput', () => {
  it('合法 today 通过', () => {
    expect(isValidHomeInput({ today: '2026-12-18' })).toBe(true)
  })
  it.each([[null], ['x'], [{ today: '2026-13-01' }], [{ today: 20261218 }], ['2026-12-18']])(
    '非法输入 %s 拒绝',
    (raw) => {
      expect(isValidHomeInput(raw)).toBe(false)
    },
  )
})

describe('parseHomeResult（应答校验）', () => {
  const summary = (date: string, minutes = 30) => ({
    date,
    bodyParts: ['胸'],
    durationMinutes: minutes,
  })

  it('合法应答通过并保留数据', () => {
    const raw = {
      today: { ...summary('2026-12-18', 40), notes: null },
      week: [summary('2026-12-18', 40)],
      recent: [summary('2026-12-16')],
    }
    const parsed = parseHomeResult(raw, '2026-12-18')
    expect(parsed.ok).toBe(true)
  })

  it('today 为显式 null 与空数组表示空状态', () => {
    const parsed = parseHomeResult({ today: null, week: [], recent: [] }, '2026-12-18')
    expect(parsed.ok).toBe(true)
  })

  it.each([
    ['缺 today 字段', { week: [], recent: [] }],
    ['today 记录日期不一致', { today: { ...summary('2026-12-17') }, week: [summary('2026-12-17')], recent: [] }],
    ['week 非数组', { today: null, week: 'x', recent: [] }],
    ['recent 非数组', { today: null, week: [], recent: {} }],
    ['week 条目无效', { today: null, week: [summary('bad-date')], recent: [] }],
    ['week 周区间外', { today: null, week: [summary('2026-12-13')], recent: [] }],
    ['week 未来日', { today: null, week: [summary('2026-12-19')], recent: [] }],
    ['week 重复日', { today: null, week: [summary('2026-12-14'), summary('2026-12-14')], recent: [] }],
    ['today 有记录但 week 缺今日', { today: { ...summary('2026-12-18') }, week: [summary('2026-12-16')], recent: [] }],
    ['today 无记录但 week 含今日', { today: null, week: [summary('2026-12-18')], recent: [] }],
    ['recent 含今日', { today: null, week: [], recent: [summary('2026-12-18')] }],
    ['recent 含未来日', { today: null, week: [], recent: [summary('2026-12-19')] }],
    ['recent 重复日', { today: null, week: [], recent: [summary('2026-12-16'), summary('2026-12-16')] }],
    ['summary 缺部位', { today: null, week: [{ date: '2026-12-16', durationMinutes: 30 }], recent: [] }],
    ['summary 时长越界', { today: null, week: [{ ...summary('2026-12-16'), durationMinutes: 601 }], recent: [] }],
    ['非对象应答', 'nope'],
  ])('拒绝：%s', (_name, raw) => {
    const parsed = parseHomeResult(raw, '2026-12-18')
    expect(parsed.ok).toBe(false)
  })
})
