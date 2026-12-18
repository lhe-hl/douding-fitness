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
import { useToday } from './hooks/useResponsive'
import { PencilIcon, PlusIcon } from './components/Icons'
import styles from './App.module.css'

type EditorState = { date: string; initial: WorkoutDay | null } | null

/**
 * 应用入口：装配平台上下文、导航路由、首页汇总与轻量编辑器。
 * - 默认首页；「健身」进入当天记录；日期控件切换历史日
 * - 保存成功后以读回数据刷新受影响的详情与首页汇总
 * - 回到前台或本地跨日时重新拉取汇总，避免旧日期写入新的一天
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
  const isVerify = useMemo(() => window.location.hash === '#verify', [])
  const today = useToday()

  const workout = useMemo(
    () => (platform != null ? new WorkoutService(platform.gateway) : null),
    [platform],
  )
  const homeStoreRef = useRef<HomeStore | null>(null)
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
    }
    return homeStoreRef.current
  }, [workout])

  const refreshHome = useCallback(() => {
    void homeStoreRef.current?.refresh()
  }, [])

  // 平台就绪 / 重试 / 本地跨日时重新拉取汇总
  useEffect(() => {
    if (platform != null) refreshHome()
  }, [platform, today, attempt, refreshHome])

  // 回到前台时刷新：跨日或后台变化后避免旧数据
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshHome()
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
    (date: string) => {
      void date
      // 以读回数据刷新受影响的详情与首页汇总，避免直接累加
      setRefreshToken((token) => token + 1)
      refreshHome()
      setEditor(null)
      requestAnimationFrame(() => {
        triggerRef.current?.focus?.()
      })
    },
    [refreshHome],
  )

  // 全局快捷操作：读取中或失败时进入记录页（不猜状态），已知状态直接打开当日编辑器
  const handleQuickAction = useCallback(() => {
    const data = homeState.data
    if (data == null) {
      openRecords(today)
      return
    }
    openEditor(today, data.today)
  }, [homeState.data, openEditor, openRecords, today])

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
  const quickActionLabel = todayRecord != null ? '编辑今日训练' : '记录训练'

  return (
    <AppLayout
      view={view}
      onNavigate={handleNavigate}
      scrollRef={scrollRef}
      desktopAction={
        <button type="button" className={styles.quickButton} onClick={handleQuickAction}>
          {todayRecord != null ? <PencilIcon size={18} /> : <PlusIcon size={18} />}
          {quickActionLabel}
        </button>
      }
      fab={
        <button
          type="button"
          className={styles.fab}
          onClick={handleQuickAction}
          aria-label={quickActionLabel}
        >
          {todayRecord != null ? <PencilIcon size={24} /> : <PlusIcon size={24} />}
        </button>
      }
    >
      <div hidden={view !== 'home'}>
        <HomePage
          home={homeState}
          today={today}
          onRetry={refreshHome}
          onOpenRecords={openRecords}
          onEditToday={() => openEditor(today, todayRecord)}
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
