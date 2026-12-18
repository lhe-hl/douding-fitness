import type { ReactNode, RefObject } from 'react'
import { DumbbellIcon, HomeIcon } from '../components/Icons'
import styles from './AppLayout.module.css'

export type NavView = 'home' | 'records'

type AppLayoutProps = {
  view: NavView
  onNavigate: (view: NavView) => void
  /** 手机底部导航第三格的圆形快捷操作（<1024px 显示）。 */
  quickAction?: ReactNode
  /** 主滚动容器引用，供页面切换时保存/恢复滚动位置。 */
  scrollRef?: RefObject<HTMLDivElement | null>
  children: ReactNode
}

/**
 * 双端应用框架：≥1024px 左侧导航（页面头部自行承载桌面快捷操作）；
 * <1024px 底部导航三格——「首页 / 圆形快捷操作 / 健身」，快捷操作在栏内，
 * 不悬浮遮挡正文。导航选中态跟随当前页面；正文末项滚动到底栏上方（安全区留白）。
 */
export function AppLayout({ view, onNavigate, quickAction, scrollRef, children }: AppLayoutProps) {
  const navItems: Array<{ id: NavView; icon: ReactNode; shortLabel: string; fullLabel: string }> = [
    { id: 'home', icon: <HomeIcon size={22} />, shortLabel: '首页', fullLabel: '首页' },
    { id: 'records', icon: <DumbbellIcon size={22} />, shortLabel: '健身', fullLabel: '健身记录' },
  ]

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <span className={styles.brandMark}>
            <DumbbellIcon size={20} />
          </span>
          <span className={styles.brandName}>豆丁健身</span>
        </div>
        <nav aria-label="主导航" className={styles.sideNav}>
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`${styles.sideItem} ${view === item.id ? styles.sideItemActive : ''}`}
              aria-current={view === item.id ? 'page' : undefined}
              onClick={() => onNavigate(item.id)}
            >
              {item.icon}
              <span>{item.fullLabel}</span>
            </button>
          ))}
        </nav>
      </aside>

      <div className={styles.main}>
        <div className={styles.scrollArea} ref={scrollRef}>
          <div className={styles.content}>{children}</div>
          {/* 底部留白：窄屏避开底栏与安全区 */}
          <div className={styles.bottomGuard} />
        </div>
      </div>

      <nav aria-label="主导航" className={styles.bottomNav}>
        <button
          type="button"
          className={`${styles.bottomItem} ${view === 'home' ? styles.bottomItemActive : ''}`}
          aria-current={view === 'home' ? 'page' : undefined}
          onClick={() => onNavigate('home')}
        >
          {navItems[0]!.icon}
          <span>首页</span>
        </button>
        {quickAction != null ? (
          <div className={styles.barSlot}>{quickAction}</div>
        ) : (
          <span className={styles.bottomGhost} aria-hidden="true" />
        )}
        <button
          type="button"
          className={`${styles.bottomItem} ${view === 'records' ? styles.bottomItemActive : ''}`}
          aria-current={view === 'records' ? 'page' : undefined}
          onClick={() => onNavigate('records')}
        >
          {navItems[1]!.icon}
          <span>健身</span>
        </button>
      </nav>
    </div>
  )
}
