import { useEffect, useRef, useState } from 'react'
import {
  formatDateLabel,
  parseSaveDayInput,
  weekdayLabel,
  type WorkoutDay,
} from '@douding/shared'
import { CloseIcon, RetryIcon } from '../../components/Icons'
import { WorkoutService } from '../../services/workout.service'
import styles from './DayEditor.module.css'

const BODY_PART_OPTIONS = ['胸', '肩', '背', '手臂', '核心', '腿', '有氧'] as const

export type DayEditorProps = {
  /** 目标日期：新增与编辑都锁定该日期，避免跨日覆盖。 */
  date: string
  today: string
  /** 已有记录则回填；null 为新增。 */
  initial: WorkoutDay | null
  workout: WorkoutService
  onClose: () => void
  /** 保存并读回成功后回调，携带读回记录（调用方据此更新最新可信数据并刷新汇总）。 */
  onSaved: (date: string, record: WorkoutDay) => void
}

type EditorStatus =
  | { phase: 'editing' }
  | { phase: 'saving' }
  | { phase: 'error'; message: string; retryable: boolean }
  /** 已写入但读回失败：只允许重试读取，禁止再次写入。 */
  | { phase: 'savedReadFailed'; message: string }

/**
 * 轻量训练编辑器：部位、时长（1–600 整数分钟）、备注。
 * 手机全屏、桌面右侧面板；布局切换只改 CSS，不卸载草稿。
 * 防重复提交、失败保留草稿、写成功读失败只重试读取（不重复写入）。
 */
export function DayEditor({ date, today, initial, workout, onClose, onSaved }: DayEditorProps) {
  const [bodyParts, setBodyParts] = useState<string[]>(initial?.bodyParts ?? [])
  const [durationText, setDurationText] = useState(
    initial != null ? String(initial.durationMinutes) : '30',
  )
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [status, setStatus] = useState<EditorStatus>({ phase: 'editing' })
  const [inputError, setInputError] = useState<string | null>(null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const savingRef = useRef(false)
  const firstFieldRef = useRef<HTMLDivElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const overlayRef = useRef<HTMLDivElement | null>(null)
  const isToday = date === today

  // 打开后聚焦首个输入区；关闭后焦点由调用方恢复到触发控件
  useEffect(() => {
    firstFieldRef.current?.focus()
  }, [])

  const dirty =
    bodyParts.join('\u0000') !== (initial?.bodyParts ?? []).join('\u0000') ||
    durationText !== (initial != null ? String(initial.durationMinutes) : '30') ||
    notes !== (initial?.notes ?? '')

  const requestClose = () => {
    if (status.phase === 'saving') return // 保存中禁止关闭
    if (dirty && status.phase !== 'savedReadFailed') {
      setConfirmDiscard(true)
      return
    }
    onClose()
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        requestClose()
        return
      }
      if (event.key === 'Tab') {
        // 桌面弹层键盘圈定：Tab 在面板内循环
        const focusables = panelRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input, textarea, select, [tabindex]:not([tabindex="-1"])',
        )
        if (focusables == null || focusables.length === 0) return
        const first = focusables[0]!
        const last = focusables[focusables.length - 1]!
        const active = document.activeElement
        if (event.shiftKey) {
          if (active === first || active === overlayRef.current || active === document.body) {
            event.preventDefault()
            last.focus()
          }
        } else if (active === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, status.phase])

  const togglePart = (part: string) => {
    setBodyParts((previous) =>
      previous.includes(part) ? previous.filter((item) => item !== part) : [...previous, part],
    )
  }

  const readBack = async (saved: WorkoutDay): Promise<void> => {
    try {
      const day = await workout.getDay(saved.date)
      if (day != null && day.date === saved.date) {
        onSaved(saved.date, day)
        return
      }
      setStatus({ phase: 'savedReadFailed', message: '已保存，暂时无法读取最新内容' })
    } catch {
      setStatus({ phase: 'savedReadFailed', message: '已保存，暂时无法读取最新内容' })
    }
  }

  const handleSave = async () => {
    if (savingRef.current) return
    const draft: WorkoutDay = {
      date,
      bodyParts,
      durationMinutes: Number(durationText),
      notes: notes === '' ? null : notes,
    }
    const parsed = parseSaveDayInput({ ...draft, today })
    if (!parsed.ok) {
      setInputError(parsed.error.message)
      return
    }
    setInputError(null)
    savingRef.current = true
    setStatus({ phase: 'saving' })
    try {
      const saved = await workout.saveDay(draft)
      await readBack(saved)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const retryable = true
      setStatus({ phase: 'error', message, retryable })
    } finally {
      savingRef.current = false
    }
  }

  const retryRead = async () => {
    setStatus({ phase: 'saving' })
    try {
      const day = await workout.getDay(date)
      if (day != null && day.date === date) {
        onSaved(date, day)
      } else {
        setStatus({ phase: 'savedReadFailed', message: '已保存，暂时无法读取最新内容' })
      }
    } catch {
      setStatus({ phase: 'savedReadFailed', message: '已保存，暂时无法读取最新内容' })
    }
  }

  return (
    <div
      ref={overlayRef}
      className={styles.overlay}
      onClick={status.phase === 'saving' ? undefined : requestClose}
    >
      <div
        ref={panelRef}
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-label={`${initial != null ? '编辑' : '记录'}${formatDateLabel(date, today)}训练`}
        onClick={(event) => event.stopPropagation()}
      >
        <header className={styles.head}>
          <button
            type="button"
            className={styles.closeButton}
            onClick={requestClose}
            disabled={status.phase === 'saving'}
            aria-label="关闭编辑器"
          >
            <CloseIcon size={20} />
          </button>
          <div className={styles.headText}>
            <h2 className={styles.title}>{initial != null ? '编辑训练记录' : '记录训练'}</h2>
            <p className={styles.dateText}>
              {formatDateLabel(date, today)} {weekdayLabel(date)}
              {isToday ? ' · 今天' : ''}（日期锁定）
            </p>
          </div>
        </header>

        <div className={styles.body}>
          <div ref={firstFieldRef} className={styles.fieldGroup} tabIndex={-1}>
            <p className={styles.fieldLabel} id="editor-parts-label">
              训练部位（至少一项）
            </p>
            <div className={styles.chips} role="group" aria-labelledby="editor-parts-label">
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
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel} htmlFor="editor-duration">
              训练时长（分钟，1–600 的整数）
            </label>
            <input
              id="editor-duration"
              type="number"
              className={styles.input}
              min={1}
              max={600}
              step={1}
              inputMode="numeric"
              value={durationText}
              aria-invalid={inputError != null}
              onChange={(event) => setDurationText(event.target.value)}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel} htmlFor="editor-notes">
              备注（选填）
            </label>
            <textarea
              id="editor-notes"
              className={styles.input}
              rows={3}
              placeholder="今天练得怎么样"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>

          {inputError != null && (
            <p className={styles.fieldError} role="alert">
              {inputError}
            </p>
          )}
          {status.phase === 'error' && (
            <p className={styles.fieldError} role="alert">
              保存失败：{status.message}
              {status.retryable ? '（可重试）' : ''}
            </p>
          )}
          {status.phase === 'savedReadFailed' && (
            <div className={styles.readFail} role="status">
              <p className={styles.fieldError}>{status.message}</p>
              <button type="button" className={styles.retryReadButton} onClick={() => void retryRead()}>
                <RetryIcon size={16} />
                重新读取
              </button>
            </div>
          )}
        </div>

        <footer className={styles.footer}>
          <button
            type="button"
            className={styles.saveButton}
            disabled={status.phase === 'saving' || status.phase === 'savedReadFailed'}
            onClick={() => void handleSave()}
          >
            {status.phase === 'saving' ? '保存中…' : '保存'}
          </button>
        </footer>

        {confirmDiscard && (
          <div className={styles.confirmBar} role="alertdialog" aria-label="放弃未保存的修改">
            <p className={styles.confirmText}>有未保存的修改</p>
            <div className={styles.confirmActions}>
              <button
                type="button"
                className={styles.confirmSecondary}
                onClick={() => setConfirmDiscard(false)}
              >
                继续编辑
              </button>
              <button type="button" className={styles.confirmPrimary} onClick={onClose}>
                放弃修改
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
