import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { localTodayString, type WorkoutDay } from '@douding/shared'
import type { MockFailureMode, MockWorkoutGateway } from '../../platform/mock-host'
import type { PlatformContext } from '../../platform/types'
import { RequestGuard } from '../../services/request-guard'
import { WorkoutService, WorkoutServiceError, type FailureKind } from '../../services/workout.service'
import styles from './VerifyPage.module.css'

const BODY_PART_OPTIONS = ['胸', '肩', '背', '手臂', '核心', '腿', '有氧'] as const

const FAILURE_KIND_LABELS: Record<FailureKind, string> = {
  INPUT: '输入有误',
  HOST_UNAVAILABLE: '宿主不可用',
  PERMISSION: '授权失败',
  QUOTA: '配额不足',
  STORAGE: '存储读写失败',
  UNKNOWN: '操作失败',
}

type StatusState =
  | { phase: 'idle' }
  | { phase: 'saving' }
  | { phase: 'saved'; message: string }
  | { phase: 'error'; kind: FailureKind; message: string; retryable: boolean }

type ResultState =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'loaded'; day: WorkoutDay | null; at: string }
  | { phase: 'error'; message: string }

function formatClock(): string {
  return new Date().toLocaleTimeString('zh-CN', { hour12: false })
}

/**
 * V0.1 验证页：日期、部位、时长、备注、保存、重新读取、结果摘要与状态反馈。
 * 测试人员可区分数据来源（徽标）、正在编辑的草稿（表单）与已读回的记录（结果区）。
 */
export function VerifyPage({ platform }: { platform: PlatformContext }) {
  const service = useMemo(() => new WorkoutService(platform.gateway), [platform])
  const guardRef = useRef(new RequestGuard())
  const today = useMemo(() => localTodayString(), [])

  const [date, setDate] = useState(today)
  // 选中日期的同步镜像：保存流程用它判定"发起保存时的日期是否仍是当前选中日期"。
  // 状态更新是异步的，闭包里的 date 无法反映切换或清空，必须用 ref 同步跟踪。
  const dateRef = useRef(date)
  const [bodyParts, setBodyParts] = useState<string[]>([])
  const [durationText, setDurationText] = useState('30')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [status, setStatus] = useState<StatusState>({ phase: 'idle' })
  const [result, setResult] = useState<ResultState>({ phase: 'idle' })
  const mockGateway = platform.mock as MockWorkoutGateway | undefined

  const refreshResult = async (targetDate: string): Promise<void> => {
    const token = guardRef.current.begin()
    setResult({ phase: 'loading' })
    try {
      const day = await service.getDay(targetDate)
      // 迟到响应防护：仅应用最新请求的结果，且读回日期必须与请求一致
      if (!guardRef.current.isCurrent(token)) return
      if (day != null && day.date !== targetDate) return
      setResult({ phase: 'loaded', day, at: formatClock() })
    } catch (error) {
      if (!guardRef.current.isCurrent(token)) return
      const message = error instanceof WorkoutServiceError ? error.message : String(error)
      setResult({ phase: 'error', message })
    }
  }

  useEffect(() => {
    if (date === '') {
      // 清空日期：使在途读取令牌全部失效（等效于发起一次新请求的令牌推进），
      // 旧读取无论成功还是失败都不得再覆盖当前空闲视图
      guardRef.current.begin()
      setResult({ phase: 'idle' })
      return
    }
    void refreshResult(date)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, service])

  const handleSave = async (): Promise<void> => {
    // 同步 ref 守卫：同一事件循环内的连点也不会重复提交
    if (savingRef.current || date === '') return
    savingRef.current = true
    setSaving(true)
    setStatus({ phase: 'saving' })
    const targetDate = date
    try {
      const saved = await service.saveDay({
        date: targetDate,
        bodyParts,
        durationMinutes: Number(durationText),
        notes: notes === '' ? null : notes,
      })
      if (dateRef.current !== targetDate) {
        // 目标日期已被切换或清空：旧保存对当前视图失效。
        // 不再发起读回（避免抢占最新请求令牌、把别的日期写进结果区），状态只标注原日期。
        setStatus({
          phase: 'saved',
          message: `已保存 ${saved.date} · ${saved.durationMinutes} 分钟（非当前查看日期）`,
        })
        return
      }
      setStatus({ phase: 'saved', message: `已保存 ${saved.date} · ${saved.durationMinutes} 分钟` })
      // 保存成功后重新调用 getDay，以读回结果展示详情；读回失败不重复写入
      await refreshResult(targetDate)
    } catch (error) {
      const serviceError =
        error instanceof WorkoutServiceError
          ? error
          : new WorkoutServiceError('UNKNOWN', String(error), true)
      if (dateRef.current !== targetDate) {
        // 过期失败同样不触碰当前视图：标注原日期与"未完成"，
        // 且不提示可重试（当前表单已属于另一个日期，直接重试会保存错日期）
        setStatus({
          phase: 'error',
          kind: serviceError.kind,
          message: `${targetDate} 的保存未完成：${serviceError.message}`,
          retryable: false,
        })
      } else {
        setStatus({
          phase: 'error',
          kind: serviceError.kind,
          message: serviceError.message,
          retryable: serviceError.retryable,
        })
      }
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const togglePart = (part: string): void => {
    setBodyParts((previous) =>
      previous.includes(part) ? previous.filter((item) => item !== part) : [...previous, part],
    )
  }

  const applyMockFailure = (mode: MockFailureMode): void => {
    if (mockGateway != null) mockGateway.failureMode = mode
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>豆丁健身 · 训练记录验证页</h1>
        <span
          className={`${styles.badge} ${platform.isMock ? styles.badgeMock : styles.badgeHost}`}
          data-testid="data-source"
        >
          {platform.sourceLabel}
        </span>
      </header>

      <div className={styles.grid}>
        <form
          className={styles.panel}
          onSubmit={(event) => {
            event.preventDefault()
            void handleSave()
          }}
        >
          <h2 className={styles.panelTitle}>记录表单</h2>

          <label className={styles.field} htmlFor="workout-date">
            日期
          </label>
          <input
            id="workout-date"
            type="date"
            className={styles.input}
            value={date}
            max={today}
            onChange={(event) => {
              dateRef.current = event.target.value
              setDate(event.target.value)
            }}
          />

          <span className={styles.field} id="body-parts-label">
            训练部位（至少一项）
          </span>
          <div className={styles.chips} role="group" aria-labelledby="body-parts-label">
            {BODY_PART_OPTIONS.map((part) => {
              const selected = bodyParts.includes(part)
              return (
                <button
                  key={part}
                  type="button"
                  aria-pressed={selected}
                  className={`${styles.chip} ${selected ? styles.chipSelected : ''}`}
                  onClick={() => togglePart(part)}
                >
                  {part}
                </button>
              )
            })}
          </div>

          <label className={styles.field} htmlFor="workout-duration">
            训练时长（分钟，1–600 的整数）
          </label>
          <input
            id="workout-duration"
            type="number"
            className={styles.input}
            min={1}
            max={600}
            step={1}
            inputMode="numeric"
            value={durationText}
            onChange={(event) => setDurationText(event.target.value)}
          />

          <label className={styles.field} htmlFor="workout-notes">
            备注（可选）
          </label>
          <textarea
            id="workout-notes"
            className={styles.input}
            rows={3}
            placeholder="今天练得怎么样"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />

          <div className={styles.actions}>
            <button
              type="submit"
              className={`${styles.button} ${styles.buttonPrimary}`}
              data-testid="save"
              disabled={saving || date === ''}
            >
              {saving ? '保存中…' : '保存当日记录'}
            </button>
          </div>

          <div className={styles.status} role="status" data-testid="status" data-status={status.phase}>
            {renderStatus(status)}
          </div>

          {mockGateway != null && (
            <div className={styles.mockPanel}>
              <label className={styles.field} htmlFor="mock-failure">
                故障模拟（仅本地模拟数据模式）
              </label>
              <select
                id="mock-failure"
                className={styles.input}
                defaultValue="none"
                onChange={(event) => applyMockFailure(event.target.value as MockFailureMode)}
              >
                <option value="none">正常</option>
                <option value="save">保存失败</option>
                <option value="get">读取失败</option>
              </select>
            </div>
          )}
        </form>

        <section className={styles.panel} aria-labelledby="result-title">
          <div className={styles.resultHeader}>
            <h2 className={styles.panelTitle} id="result-title">
              读回结果
            </h2>
            <button
              type="button"
              className={`${styles.button} ${styles.buttonGhost}`}
              data-testid="reload"
              disabled={date === '' || result.phase === 'loading'}
              onClick={() => void refreshResult(date)}
            >
              重新读取
            </button>
          </div>
          {renderResult(result)}
        </section>
      </div>
    </div>
  )
}

function renderStatus(status: StatusState): ReactNode {
  if (status.phase === 'idle') return <span className={styles.statusText}>尚未保存</span>
  if (status.phase === 'saving') return <span className={styles.statusText}>正在保存…</span>
  if (status.phase === 'saved') {
    return (
      <span className={`${styles.statusText} ${styles.statusOk}`}>
        {status.message}
      </span>
    )
  }
  return (
    <span className={`${styles.statusText} ${styles.statusError}`}>
      {FAILURE_KIND_LABELS[status.kind]}：{status.message}
      {status.retryable ? '（可重试）' : ''}
    </span>
  )
}

function renderResult(result: ResultState): ReactNode {
  if (result.phase === 'idle') {
    return <p className={styles.resultEmpty}>选择日期后显示当日记录</p>
  }
  if (result.phase === 'loading') {
    return <p className={styles.resultEmpty}>正在读取…</p>
  }
  if (result.phase === 'error') {
    return (
      <div className={styles.resultBlock}>
        <p className={styles.errorText}>读取失败：{result.message}</p>
        <p className={styles.hint}>记录可能已保存，请点击「重新读取」确认，不要重复保存。</p>
      </div>
    )
  }
  if (result.day == null) {
    return <p className={styles.resultEmpty}>当日无记录</p>
  }
  return (
    <dl className={styles.resultList}>
      <div className={styles.resultRow}>
        <dt>日期</dt>
        <dd>{result.day.date}</dd>
      </div>
      <div className={styles.resultRow}>
        <dt>部位</dt>
        <dd>{result.day.bodyParts.join('、')}</dd>
      </div>
      <div className={styles.resultRow}>
        <dt>时长</dt>
        <dd>{result.day.durationMinutes} 分钟</dd>
      </div>
      <div className={styles.resultRow}>
        <dt>备注</dt>
        <dd>{result.day.notes ?? '（无）'}</dd>
      </div>
      <div className={styles.resultRow}>
        <dt>读取时间</dt>
        <dd>{result.at}</dd>
      </div>
    </dl>
  )
}
