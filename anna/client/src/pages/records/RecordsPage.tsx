import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { addDays, formatDateLabel, weekdayLabel, type WorkoutDay } from '@douding/shared'
import { CalendarIcon, PencilIcon, PlusIcon, RetryIcon } from '../../components/Icons'
import { partsTrainingTitle } from '../../components/parts'
import { RequestGuard } from '../../services/request-guard'
import { WorkoutService, WorkoutServiceError } from '../../services/workout.service'
import styles from './RecordsPage.module.css'

export type RecordsPageProps = {
  date: string
  today: string
  workout: WorkoutService
  /** 保存成功后递增，驱动本页重取当日详情。 */
  refreshToken: number
  onDateChange: (date: string) => void
  /** 打开当日编辑器（新增或编辑）。 */
  onEditDay: (date: string, initial: WorkoutDay | null) => void
  /** 桌面端右上角快捷操作（≥1024px 显示，与页标题同行）。 */
  headerAction?: ReactNode
}

type DayState =
  | { phase: 'loading' }
  | { phase: 'loaded'; day: WorkoutDay | null }
  | { phase: 'error'; message: string; retryable: boolean }

/**
 * 训练记录页（08 前的轻量形态）：按日查看与补记入口。
 * 日期控件切换历史日（未来不可达）；当日详情先展示，再由用户进入新增或编辑。
 */
export function RecordsPage({
  date,
  today,
  workout,
  refreshToken,
  onDateChange,
  onEditDay,
  headerAction,
}: RecordsPageProps) {
  const [day, setDay] = useState<DayState>({ phase: 'loading' })
  // 读取失败后的页面内重试：同日期重取不能依赖父组件改 prop（同值不触发 effect）
  const [retryTick, setRetryTick] = useState(0)
  const guardRef = useRef(new RequestGuard())

  useEffect(() => {
    if (date === '') return
    const token = guardRef.current.begin()
    setDay({ phase: 'loading' })
    workout
      .getDay(date)
      .then((result) => {
        if (!guardRef.current.isCurrent(token)) return
        if (result != null && result.date !== date) return
        setDay({ phase: 'loaded', day: result })
      })
      .catch((error: unknown) => {
        if (!guardRef.current.isCurrent(token)) return
        const serviceError =
          error instanceof WorkoutServiceError
            ? error
            : new WorkoutServiceError('UNKNOWN', String(error), true)
        setDay({ phase: 'error', message: serviceError.message, retryable: serviceError.retryable })
      })
  }, [date, refreshToken, workout, retryTick])

  const isToday = date === today
  const dateText = useMemo(
    () => `${formatDateLabel(date, today)} ${weekdayLabel(date)}${isToday ? ' · 今天' : ''}`,
    [date, today, isToday],
  )

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className={styles.title}>训练记录</h1>
        {headerAction != null && <div className={styles.headAction}>{headerAction}</div>}
      </header>

      <div className={styles.dateNav} role="group" aria-label="选择查看日期">
        <button
          type="button"
          className={styles.dateStep}
          onClick={() => onDateChange(addDays(date, -1))}
          aria-label="查看前一天"
        >
          ‹
        </button>
        <label className={styles.dateLabel}>
          <span className="visually-hidden">查看日期</span>
          <input
            type="date"
            className={styles.dateInput}
            value={date}
            max={today}
            min="2000-01-01"
            onChange={(event) => {
              if (event.target.value !== '') onDateChange(event.target.value)
            }}
          />
        </label>
        <button
          type="button"
          className={styles.dateStep}
          onClick={() => onDateChange(addDays(date, 1))}
          disabled={date >= today}
          aria-label="查看后一天"
        >
          ›
        </button>
      </div>

      <section className={styles.card} aria-labelledby="day-title">
        <div className={styles.cardHead}>
          <span className={styles.cardIcon}>
            <CalendarIcon size={20} />
          </span>
          <h2 id="day-title" className={styles.cardTitle}>
            {dateText}
          </h2>
        </div>

        {day.phase === 'loading' && (
          <div className={styles.dayBody}>
            <div className="skeleton" style={{ height: 56, width: '70%' }} />
            <div className="skeleton" style={{ height: 24, width: '40%' }} />
          </div>
        )}

        {day.phase === 'error' && (
          <div className={styles.dayBody}>
            <p className={styles.errorText}>读取失败：{day.message}</p>
            <button
              type="button"
              className={styles.retryButton}
              disabled={!day.retryable}
              onClick={() => setRetryTick((tick) => tick + 1)}
            >
              <RetryIcon size={18} />
              重新读取
            </button>
          </div>
        )}

        {day.phase === 'loaded' && day.day == null && (
          <div className={styles.dayBody}>
            <p className={styles.emptyText}>
              {isToday ? '今天还没有训练记录' : '该日无训练记录，可补记'}
            </p>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => onEditDay(date, null)}
              aria-label={`${isToday ? '记录' : '补记'} ${formatDateLabel(date, today)} 的训练`}
            >
              <PlusIcon size={20} />
              {isToday ? '记录今日训练' : '补记这一天'}
            </button>
          </div>
        )}

        {day.phase === 'loaded' && day.day != null && (
          <div className={styles.dayBody}>
            <p className={styles.dayParts}>{partsTrainingTitle(day.day.bodyParts)}</p>
            <p className={styles.dayMinutes}>
              <span className={`${styles.dayMinutesValue} num`}>{day.day.durationMinutes}</span>
              <span className={styles.dayMinutesUnit}>分钟</span>
            </p>
            {day.day.notes != null && <p className={styles.dayNote}>{day.day.notes}</p>}
            <button
              type="button"
              className={styles.editButton}
              onClick={() => onEditDay(date, day.day)}
            >
              <PencilIcon size={16} />
              编辑
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
