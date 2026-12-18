import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { WorkoutDay } from '@douding/shared'
import { AppLayout, type NavView } from './layouts/AppLayout'
import { HomePage } from './pages/home/HomePage'
import { RecordsPage } from './pages/records/RecordsPage'
import { DayEditor } from './pages/records/DayEditor'
import { VerifyPage } from './pages/verify/VerifyPage'
import { createPlatform, type PlatformContext } from './platform'
import { HomeStore, type HomeState } from './services/home.service'
import { WorkoutService } from './services/workout.service'
import { TodayEntryController } from './services/today-entry'
import { useToday } from './hooks/useResponsive'
import { PencilIcon, PlusIcon } from './components/Icons'
import styles from './App.module.css'

type EditorState = { date: string; initial: WorkoutDay | null } | null

/**
 * 应用入口：装配平台上下文、导航路由、首页汇总与轻量编辑器。
 * - 默认首页；「健身」进入当天记录；日期控件切换历史日
 * - 保存成功后以读回数据刷新受影响的详情与首页汇总
 * - 今日编辑入口（首页卡片 + 全局快捷操作）先确认最新数据：
 *   汇总新鲜且持有同日读回值直接打开；过期/跨日/刷新中先 getDay 确认；
 *   读取失败不开空编辑器覆盖可能存在的记录（H06）
 * - `#verify` 为显式开发入口（03 验证页），不进入正式导航
 */
export function App() {
  const [platform, setPlatform] = useState<PlatformContext | null>(null)
  const [platformError, setPlatformError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)
  const [homeState, setHomeState] = useState<HomeState>({
    status: 'idle',
    data: null,
    updatedAt: null,
    error: null,
  })
  const [view, setView] = useState<NavView>('home')
  const [recordsDate, setRecordsDate] = useState('')
  const [editor, setEditor] = useState<EditorState>(null)
  const [refreshToken, setRefreshToken] = useState(0)
  const [entryPending, setEntryPending] = useState(false)
  const [entryError, setEntryError] = useState<string | null>(null)
  const isVerify = useMemo(() => window.location.hash === '#verify', [])
  const today = useToday()

  const workout = useMemo(
    () => (platform != null ? new WorkoutService(platform.gateway) : null),
    [platform],
  )
  const homeStoreRef = useRef<HomeStore | null>(null)
  const entryRef = useRef<TodayEntryController | null>(null)
  const entryPendingRef = useRef(false)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const homeScrollRef = useRef(0)
  const triggerRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    let cancelled = false
    createPlatform()
      .then((context) => {
        if (!cancelled) setPlatform(context)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setPlatformError(cause)
      })
    return () => {
      cancelled = true
    }
  }, [attempt])

  const homeStore = useMemo(() => {
    if (workout == null) return null
    if (homeStoreRef.current == null) {
      homeStoreRef.current = new HomeStore(workout, setHomeState)
      entryRef.current = new TodayEntryController()
    }
    return homeStoreRef.current
  }, [workout])

  const refreshHome = useCallback(async () => {
    const store = homeStoreRef.current
    if (store == null) return
    await store.refresh()
    const state = store.getState()
    if (state.status === 'loaded' && state.error == null) {
      entryRef.current?.markHomeSuccess(today, state.data?.today ?? null)
    }
  }, [today])

  // 平台就绪 / 重试 / 本地跨日时重新拉取汇总
  useEffect(() => {
    if (platform != null) void refreshHome()
  }, [platform, today, attempt, refreshHome])

  // 回到前台时刷新：跨日或后台变化后避免旧数据
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshHome()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refreshHome])

  const captureHomePosition = useCallback(() => {
    if (view === 'home') {
      homeScrollRef.current = scrollRef.current?.scrollTop ?? 0
      triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    }
  }, [view])

  const handleNavigate = useCallback(
    (next: NavView) => {
      if (next === 'records') {
        captureHomePosition()
        setRecordsDate((current) => (current === '' ? today : current))
        setView('records')
      } else {
        setView('home')
        // 恢复首页滚动位置与原触发控件焦点
        requestAnimationFrame(() => {
          scrollRef.current?.scrollTo({ top: homeScrollRef.current })
          triggerRef.current?.focus?.()
        })
      }
    },
    [captureHomePosition, today],
  )

  const openRecords = useCallback(
    (date?: string) => {
      captureHomePosition()
      triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      setRecordsDate(date ?? today)
      setView('records')
    },
    [captureHomePosition, today],
  )

  const openEditor = useCallback((date: string, initial: WorkoutDay | null) => {
    triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setEditor({ date, initial })
  }, [])

  const closeEditor = useCallback(() => {
    setEditor(null)
    requestAnimationFrame(() => {
      triggerRef.current?.focus?.()
    })
  }, [])

  const handleEditorSaved = useCallback(
    (date: string, record: WorkoutDay) => {
      // 读回成功：这是最新可信记录，后续编辑入口不得再用旧汇总快照
      entryRef.current?.markLatest(date, record)
      // 以读回数据刷新受影响的详情与首页汇总，避免直接累加
      setRefreshToken((token) => token + 1)
      void refreshHome()
      setEditor(null)
      requestAnimationFrame(() => {
        triggerRef.current?.focus?.()
      })
    },
    [refreshHome],
  )

  /**
   * 今日编辑入口（首页卡片与全局快捷操作共用）：
   * - 汇总对当前今天有效、无刷新失败且持有同日最新读回值 → 直接打开；
   * - 汇总过期/跨日/刷新中/从未成功 → 先 getDay 确认，再打开；
   * - 读取失败 → 提示重试，不以空表单覆盖可能存在的记录。
   */
  const openTodayEntry = useCallback(async () => {
    const service = workout
    if (service == null || entryPendingRef.current) return
    setEntryError(null)
    const entry = entryRef.current
    if (
      entry != null &&
      entry.canOpenDirectly(today, homeState.error != null) &&
      homeState.status === 'loaded'
    ) {
      const latest = entry.getLatest(today)
      if (latest !== undefined) {
        openEditor(today, latest)
        return
      }
    }
    entryPendingRef.current = true
    setEntryPending(true)
    try {
      const day = await service.getDay(today)
      entry?.markLatest(today, day)
      openEditor(today, day)
    } catch (error) {
      setEntryError(error instanceof Error ? error.message : String(error))
    } finally {
      entryPendingRef.current = false
      setEntryPending(false)
    }
  }, [homeState.error, homeState.status, openEditor, today, workout])

  if (platformError != null) {
    return (
      <main className={styles.fallback}>
        <h1 className={styles.fallbackTitle}>宿主不可用</h1>
        <p className={styles.fallbackText}>
          {platformError instanceof Error ? platformError.message : String(platformError)}
        </p>
        <button
          type="button"
          className={styles.fallbackButton}
          onClick={() => {
            setPlatformError(null)
            setAttempt((value) => value + 1)
          }}
        >
          重试连接
        </button>
      </main>
    )
  }

  if (platform == null || workout == null || homeStore == null) {
    return (
      <main className={styles.fallback}>
        <p className={styles.fallbackText}>正在连接数据源…</p>
      </main>
    )
  }

  // 显式开发入口：03 验证页（含故障注入），不进入正式导航
  if (isVerify) {
    return <VerifyPage platform={platform} />
  }

  const todayRecord = homeState.data?.today ?? null
  const quickLabel = todayRecord != null ? '编辑今日训练' : '记录训练'
  const QuickIcon = todayRecord != null ? PencilIcon : PlusIcon

  return (
    <AppLayout
      view={view}
      onNavigate={handleNavigate}
      scrollRef={scrollRef}
      quickAction={
        <button
          type="button"
          className={styles.barQuick}
          onClick={() => void openTodayEntry()}
          disabled={entryPending}
          aria-label={quickLabel}
        >
          <QuickIcon size={24} />
        </button>
      }
    >
      {entryError != null && (
        <div className={styles.entryBanner} role="alert">
          <p className={styles.entryBannerText}>
            读取今日记录失败，暂不打开编辑器以免覆盖已有记录：{entryError}
          </p>
          <button
            type="button"
            className={styles.entryBannerClose}
            onClick={() => setEntryError(null)}
          >
            知道了
          </button>
        </div>
      )}

      <div hidden={view !== 'home'}>
        <HomePage
          home={homeState}
          today={today}
          onRetry={() => void refreshHome()}
          onOpenRecords={openRecords}
          onEditToday={() => void openTodayEntry()}
          busy={entryPending}
          headerAction={
            <button
              type="button"
              className={styles.quickButton}
              onClick={() => void openTodayEntry()}
              disabled={entryPending}
            >
              <QuickIcon size={18} />
              {quickLabel}
            </button>
          }
        />
      </div>
      <div hidden={view !== 'records'}>
        <RecordsPage
          date={recordsDate === '' ? today : recordsDate}
          today={today}
          workout={workout}
          refreshToken={refreshToken}
          onDateChange={setRecordsDate}
          onEditDay={openEditor}
          headerAction={
            <button
              type="button"
              className={styles.quickButton}
              onClick={() => void openTodayEntry()}
              disabled={entryPending}
            >
              <QuickIcon size={18} />
              {quickLabel}
            </button>
          }
        />
      </div>

      {editor != null && (
        <DayEditor
          key={editor.date}
          date={editor.date}
          today={today}
          initial={editor.initial}
          workout={workout}
          onClose={closeEditor}
          onSaved={handleEditorSaved}
        />
      )}
    </AppLayout>
  )
}
