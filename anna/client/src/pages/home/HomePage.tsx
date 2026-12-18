import { useMemo } from 'react'
import {
  formatDateLabel,
  greetingText,
  homeWeekStats,
  weekdayLabel,
  weekdayShort,
  weekSlots,
  type HomeSummary,
} from '@douding/shared'
import type { HomeState } from '../../services/home.service'
import {
  CalendarIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  DumbbellIcon,
  PencilIcon,
  PlusIcon,
  RetryIcon,
} from '../../components/Icons'
import { useMediaQuery } from '../../hooks/useResponsive'
import styles from './HomePage.module.css'

export type HomePageProps = {
  home: HomeState
  today: string
  /** 重新拉取首页汇总。 */
  onRetry: () => void
  /** 打开记录页；携带日期时直接定位该日。 */
  onOpenRecords: (date?: string) => void
  /** 新增或编辑今天的训练（打开当日编辑器）。 */
  onEditToday: () => void
}

/** 首页：问候、本周训练、今日训练、最近训练。一次汇总供全部卡片使用。 */
export function HomePage({ home, today, onRetry, onOpenRecords, onEditToday }: HomePageProps) {
  const wide = useMediaQuery('(min-width: 1024px)')
  const greeting = greetingText(new Date().getHours())
  const dateLine = useMemo(() => {
    const monthDay = `${Number(today.slice(5, 7))}月${Number(today.slice(8, 10))}日`
    return `${monthDay} ${weekdayLabel(today)}`
  }, [today])

  const data = home.data
  const loading = home.status === 'loading' && data == null
  const failedWithoutData = home.status === 'error' && data == null

  return (
    <div className={styles.page}>
      <header className={styles.greeting}>
        <p className={styles.dateLine}>{dateLine}</p>
        <h1 className={styles.greetingTitle}>{greeting}</h1>
      </header>

      {failedWithoutData && (
        <section className={styles.errorCard} role="alert">
          <p className={styles.errorText}>暂时无法加载训练数据</p>
          <button type="button" className={styles.retryButton} onClick={onRetry}>
            <RetryIcon size={18} />
            重试
          </button>
        </section>
      )}

      {loading && <HomeSkeleton />}

      {data != null && (
        <>
          {home.error != null && (
            <div className={styles.staleBanner} role="status">
              <span>数据更新失败，显示上次更新{home.updatedAt ?? ''}的内容</span>
              <button type="button" className={styles.retryLink} onClick={onRetry}>
                重试
              </button>
            </div>
          )}
          <div
            className={`${styles.grid} ${data.recent.length === 0 ? styles.gridNoRecent : ''}`}
          >
            <WeekCard data={data} today={today} onOpenRecords={onOpenRecords} />
            <TodayCard todayRecord={data.today} today={today} onEditToday={onEditToday} />
            {data.recent.length > 0 && (
              <RecentCard
                recent={data.recent}
                today={today}
                wide={wide}
                onOpenRecords={onOpenRecords}
              />
            )}
          </div>
        </>
      )}
    </div>
  )
}

/* ---------- 本周训练 ---------- */

function WeekCard({
  data,
  today,
  onOpenRecords,
}: {
  data: NonNullable<HomeState['data']>
  today: string
  onOpenRecords: (date?: string) => void
}) {
  const stats = homeWeekStats(data.week)
  const slots = useMemo(() => weekSlots(data.week, today), [data.week, today])
  const weekMax = Math.max(1, ...data.week.map((item) => item.durationMinutes))

  return (
    <section className={`${styles.card} ${styles.areaWeek}`} aria-labelledby="week-title">
      <div className={styles.cardHead}>
        <span className={`${styles.cardIcon} ${styles.cardIconGreen}`}>
          <DumbbellIcon size={20} />
        </span>
        <h2 id="week-title" className={styles.cardTitle}>
          本周训练
        </h2>
        <button
          type="button"
          className={styles.cardLink}
          onClick={() => onOpenRecords()}
          aria-label="查看本周训练记录"
        >
          查看记录
          <ChevronRightIcon size={16} />
        </button>
      </div>

      <div className={styles.statRow}>
        <div className={styles.stat}>
          <span className={`${styles.statValue} num`}>{stats.days}</span>
          <span className={styles.statUnit}>天</span>
          <span className="visually-hidden">本周已练天数</span>
        </div>
        <div className={styles.statDivider} aria-hidden="true" />
        <div className={styles.stat}>
          <span className={`${styles.statValue} num`}>{stats.minutes}</span>
          <span className={styles.statUnit}>分钟</span>
          <span className="visually-hidden">本周累计分钟</span>
        </div>
      </div>

      <div className={styles.chart} role="group" aria-label="本周每日训练分钟">
        {slots.map((slot) => {
          const minutes = slot.summary?.durationMinutes ?? 0
          const heightPct = slot.summary ? Math.max(6, (minutes / weekMax) * 100) : 0
          const label = slot.summary
            ? `${formatDateLabel(slot.date, today)} ${weekdayLabel(slot.date)}，${slot.summary.bodyParts.join('、')} ${minutes} 分钟`
            : slot.isFuture
              ? `${formatDateLabel(slot.date, today)} ${weekdayLabel(slot.date)}，未来日期`
              : `${formatDateLabel(slot.date, today)} ${weekdayLabel(slot.date)}，无训练记录`
          return (
            <button
              key={slot.date}
              type="button"
              disabled={slot.isFuture}
              className={styles.chartCol}
              style={{ ['--bar-h' as string]: `${heightPct}%` }}
              aria-label={`${label}${slot.isFuture ? '' : '，查看详情'}`}
              title={slot.summary ? `${minutes} 分钟` : undefined}
              onClick={() => onOpenRecords(slot.date)}
            >
              <span
                className={`${styles.barValue} num ${slot.summary ? '' : styles.barValueHidden}`}
                aria-hidden="true"
              >
                {slot.summary ? minutes : '0'}
              </span>
              {slot.summary ? (
                <span className={styles.bar} aria-hidden="true" />
              ) : (
                <span
                  className={`${styles.barDash} ${slot.isToday ? styles.barDashToday : ''}`}
                  aria-hidden="true"
                />
              )}
              <span
                className={`${styles.dayLabel} ${slot.isToday ? styles.dayLabelToday : ''} ${
                  slot.isFuture ? styles.dayLabelFuture : ''
                }`}
              >
                {weekdayShort(slot.date)}
              </span>
              <span
                className={`${styles.partLabel} ${slot.summary ? '' : styles.partLabelHidden}`}
                aria-hidden="true"
              >
                {shortParts(slot.summary?.bodyParts)}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function shortParts(parts: string[] | undefined): string {
  if (parts == null || parts.length === 0) return '·'
  const joined = parts.map((part) => part.slice(0, 2)).join('')
  return joined.length > 4 ? `${joined.slice(0, 4)}…` : joined
}

/* ---------- 今日训练 ---------- */

function TodayCard({
  todayRecord,
  today,
  onEditToday,
}: {
  todayRecord: NonNullable<HomeState['data']>['today']
  today: string
  onEditToday: () => void
}) {
  return (
    <section className={`${styles.card} ${styles.areaToday}`} aria-labelledby="today-title">
      <div className={styles.cardHead}>
        <span className={`${styles.cardIcon} ${styles.cardIconBlue}`}>
          <CalendarIcon size={20} />
        </span>
        <h2 id="today-title" className={styles.cardTitle}>
          今日训练
        </h2>
        {todayRecord != null && (
          <span className={styles.doneBadge}>
            <CheckIcon size={14} />
            已完成
          </span>
        )}
      </div>

      {todayRecord == null ? (
        <div className={styles.todayEmpty}>
          <p className={styles.todayEmptyText}>今天还没有训练记录</p>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={onEditToday}
            aria-label={`记录 ${formatDateLabel(today, today)} 的训练`}
          >
            <PlusIcon size={20} />
            记录今日训练
          </button>
        </div>
      ) : (
        <div className={styles.todayBody}>
          <div className={styles.todayInfo}>
            <p className={styles.todayParts}>{todayRecord.bodyParts.join('、')}训练</p>
            {todayRecord.notes != null && (
              <p className={styles.todayNote}>{todayRecord.notes}</p>
            )}
          </div>
          <div className={styles.todayRight}>
            <p className={styles.todayMinutes}>
              <span className={`${styles.todayMinutesValue} num`}>
                {todayRecord.durationMinutes}
              </span>
              <span className={styles.todayMinutesUnit}>分钟</span>
            </p>
            <button type="button" className={styles.editLink} onClick={onEditToday}>
              <PencilIcon size={16} />
              编辑
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

/* ---------- 最近训练 ---------- */

const PART_COLORS: Record<string, { bg: string; fg: string }> = {
  胸: { bg: 'var(--red-100)', fg: 'var(--red-600)' },
  肩: { bg: '#efeaf9', fg: '#7048b7' },
  背: { bg: '#e5f0fa', fg: 'var(--blue-600)' },
  手臂: { bg: '#efeaf9', fg: '#7048b7' },
  核心: { bg: '#e5f0fa', fg: 'var(--blue-600)' },
  腿: { bg: 'var(--green-100)', fg: 'var(--green-700)' },
  有氧: { bg: '#fdf0e0', fg: 'var(--orange-500)' },
}

function RecentCard({
  recent,
  today,
  wide,
  onOpenRecords,
}: {
  recent: HomeSummary[]
  today: string
  wide: boolean
  onOpenRecords: (date?: string) => void
}) {
  const visible = wide ? recent.slice(0, 5) : recent.slice(0, 3)
  return (
    <section className={`${styles.card} ${styles.areaRecent}`} aria-labelledby="recent-title">
      <div className={styles.cardHead}>
        <span className={`${styles.cardIcon} ${styles.cardIconOrange}`}>
          <ClockIcon size={20} />
        </span>
        <h2 id="recent-title" className={styles.cardTitle}>
          最近训练
        </h2>
        <button
          type="button"
          className={styles.cardLink}
          onClick={() => onOpenRecords()}
          aria-label="查看训练记录"
        >
          查看记录
          <ChevronRightIcon size={16} />
        </button>
      </div>

      <ul className={styles.recentList}>
        {visible.map((item) => {
          const color = PART_COLORS[item.bodyParts[0] ?? ''] ?? PART_COLORS['背']!
          return (
            <li key={item.date}>
              <button
                type="button"
                className={styles.recentRow}
                onClick={() => onOpenRecords(item.date)}
                aria-label={`${formatDateLabel(item.date, today)} ${item.bodyParts.join('、')} ${item.durationMinutes} 分钟，查看详情`}
              >
                <span
                  className={styles.recentIcon}
                  style={{ background: color.bg, color: color.fg }}
                  aria-hidden="true"
                >
                  <DumbbellIcon size={20} />
                </span>
                <span className={styles.recentDate}>{formatDateLabel(item.date, today)}</span>
                <span className={styles.recentParts}>{item.bodyParts.join('、')}</span>
                <span className={`${styles.recentMinutes} num`}>{item.durationMinutes} 分钟</span>
              </button>
            </li>
          )
        })}
      </ul>
      {!wide && recent.length > 3 && (
        <p className={styles.recentMore}>最近 {recent.length} 条，查看记录见全部</p>
      )}
    </section>
  )
}

/* ---------- 首次加载骨架 ---------- */

function HomeSkeleton() {
  return (
    <div className={styles.grid} aria-busy="true" aria-label="正在加载训练数据">
      <section className={styles.card}>
        <div className={`skeleton ${styles.skHead}`} />
        <div className={`skeleton ${styles.skStats}`} />
        <div className={`skeleton ${styles.skChart}`} />
      </section>
      <section className={styles.card}>
        <div className={`skeleton ${styles.skHead}`} />
        <div className={`skeleton ${styles.skToday}`} />
      </section>
      <section className={styles.card}>
        <div className={`skeleton ${styles.skHead}`} />
        <div className={`skeleton ${styles.skRows}`} />
      </section>
    </div>
  )
}
