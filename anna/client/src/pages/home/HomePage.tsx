import { useMemo, type ReactNode } from 'react'
import {
  formatDateLabel,
  greetingText,
  homeWeekStats,
  weekdayLabel,
  weekdayShort,
  weekSlots,
} from '@douding/shared'
import type { HomeState } from '../../services/home.service'
import { partsTrainingTitle, partFullName, partStyle } from '../../components/parts'
import {
  CalendarIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  DumbbellIcon,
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
  /** 新增或编辑今天的训练（打开当日编辑器；调用方负责先确认最新数据）。 */
  onEditToday: () => void
  /** 桌面端右上角快捷操作（≥1024px 显示，与问候同行）。 */
  headerAction?: ReactNode
  /** 入口确认中：禁用今日入口，防止连点。 */
  busy?: boolean
}

/**
 * 首页四区：问候、本周训练、今日训练、最近训练。一次汇总供全部卡片使用。
 * 方案 B：数字为视觉核心，列表用部位专属图标与主副标题，空账户收窄居中。
 */
export function HomePage({
  home,
  today,
  onRetry,
  onOpenRecords,
  onEditToday,
  headerAction,
  busy = false,
}: HomePageProps) {
  const wide = useMediaQuery('(min-width: 1024px)')
  const greeting = greetingText(new Date().getHours())
  const dateLine = useMemo(() => {
    const monthDay = `${Number(today.slice(5, 7))}月${Number(today.slice(8, 10))}日`
    return `${monthDay} ${weekdayLabel(today)}`
  }, [today])

  const data = home.data
  const loading = home.status === 'loading' && data == null
  const failedWithoutData = home.status === 'error' && data == null
  const noRecent = data != null && data.recent.length === 0

  return (
    <div className={`${styles.page} ${noRecent ? styles.pageNarrow : ''}`}>
      <header className={styles.greeting}>
        <div className={styles.greetingText}>
          <p className={styles.dateLine}>{dateLine}</p>
          <h1 className={styles.greetingTitle}>{greeting}</h1>
        </div>
        {headerAction != null && <div className={styles.headerAction}>{headerAction}</div>}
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
          <div className={`${styles.grid} ${noRecent ? styles.gridNoRecent : ''}`}>
            <WeekCard data={data} today={today} onOpenRecords={onOpenRecords} />
            <TodayCard
              todayRecord={data.today}
              today={today}
              onEditToday={onEditToday}
              busy={busy}
            />
            {!noRecent && (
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
  const isEmptyWeek = stats.days === 0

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

      <div
        className={`${styles.chart} ${isEmptyWeek ? styles.chartEmpty : ''}`}
        role="group"
        aria-label="本周每日训练分钟"
      >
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
              onClick={() => onOpenRecords(slot.date)}
            >
              <span
                className={`${styles.barValue} num ${slot.summary ? '' : styles.barValueHidden}`}
                aria-hidden="true"
              >
                {slot.summary ? minutes : '0'}
              </span>
              <span className={styles.barTrack} aria-hidden="true">
                {slot.summary ? (
                  <span className={styles.bar} />
                ) : (
                  <span
                    className={`${styles.barDash} ${slot.isToday ? styles.barDashToday : ''}`}
                  />
                )}
              </span>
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
  busy,
}: {
  todayRecord: NonNullable<HomeState['data']>['today']
  today: string
  onEditToday: () => void
  busy: boolean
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
          <p className={styles.todayEmptyTitle}>今天还没有训练记录</p>
          <p className={styles.todayEmptyHint}>记录今天的训练，开始积累本周数据</p>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={onEditToday}
            disabled={busy}
            aria-label={`记录 ${formatDateLabel(today, today)} 的训练`}
          >
            <PlusIcon size={20} />
            记录今日训练
          </button>
        </div>
      ) : (
        <div className={styles.todayBody}>
          <div className={styles.todayInfo}>
            <p className={styles.todayParts}>{partsTrainingTitle(todayRecord.bodyParts)}</p>
            {todayRecord.notes != null && (
              <p className={styles.todayNote}>{todayRecord.notes}</p>
            )}
          </div>
          <div className={styles.todayMeta}>
            <p className={styles.todayMinutes}>
              <span className={`${styles.todayMinutesValue} num`}>
                {todayRecord.durationMinutes}
              </span>
              <span className={styles.todayMinutesUnit}>分钟</span>
            </p>
            <button
              type="button"
              className={styles.editLink}
              onClick={onEditToday}
              disabled={busy}
            >
              编辑
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

/* ---------- 最近训练 ---------- */

function RecentCard({
  recent,
  today,
  wide,
  onOpenRecords,
}: {
  recent: NonNullable<HomeState['data']>['recent']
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
          const style = partStyle(item.bodyParts[0] ?? '')
          const fullNames = item.bodyParts.map(partFullName).join('、')
          const dateLabel = formatDateLabel(item.date, today)
          const Icon = style.Icon
          return (
            <li key={item.date}>
              <button
                type="button"
                className={styles.recentRow}
                onClick={() => onOpenRecords(item.date)}
                aria-label={`${dateLabel} ${fullNames} ${item.durationMinutes} 分钟，查看详情`}
              >
                <span
                  className={styles.recentIcon}
                  style={{ background: style.bg, color: style.fg }}
                  aria-hidden="true"
                >
                  <Icon size={22} />
                </span>
                <span className={styles.recentTitles}>
                  <span className={styles.recentPart}>{fullNames}</span>
                  <span className={styles.recentDate}>{dateLabel}</span>
                </span>
                <span className={styles.recentMinutes}>
                  <span className={`${styles.recentMinutesValue} num`}>
                    {item.durationMinutes}
                  </span>
                  <span className={styles.recentMinutesUnit}>分钟</span>
                </span>
                <span className={styles.recentChevron} aria-hidden="true">
                  <ChevronRightIcon size={16} />
                </span>
              </button>
            </li>
          )
        })}
      </ul>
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
