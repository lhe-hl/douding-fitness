import type { ReactNode, RefObject } from 'react'
import { DumbbellIcon, HomeIcon, SproutIcon } from '../components/Icons'
import styles from './AppLayout.module.css'

export type NavView = 'home' | 'records'

type AppLayoutProps = {
  view: NavView
  onNavigate: (view: NavView) => void
  /** 桌面端右上角快捷操作（≥1024px 显示）。 */
  desktopAction?: ReactNode
  /** 手机端独立圆形快捷操作（<1024px 显示，独立于导航）。 */
  fab?: ReactNode
  /** 主滚动容器引用，供页面切换时保存/恢复滚动位置。 */
  scrollRef?: RefObject<HTMLDivElement | null>
  children: ReactNode
}

/**
 * 双端应用框架：≥1024px 左侧导航 + 右上角快捷操作；
 * <1024px 底部导航（首页 / 健身）+ 右侧独立圆形快捷操作。
 * 导航选中态跟随当前页面；正文末项滚动到底栏上方（安全区留白）。
 */
export function AppLayout({ view, onNavigate, desktopAction, fab, scrollRef, children }: AppLayoutProps) {
  const navItems: Array<{ id: NavView; icon: ReactNode; shortLabel: string; fullLabel: string }> = [
    { id: 'home', icon: <HomeIcon size={22} />, shortLabel: '首页', fullLabel: '首页' },
    { id: 'records', icon: <DumbbellIcon size={22} />, shortLabel: '健身', fullLabel: '健身记录' },
  ]

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <span className={styles.brandMark}>
            <SproutIcon size={20} />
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
        <div className={styles.topRow}>
          <div className={styles.topSpacer} />
          {desktopAction}
        </div>
        <div className={styles.scrollArea} ref={scrollRef}>
          <div className={styles.content}>{children}</div>
          {/* 底部留白：窄屏避开底栏与安全区 */}
          <div className={styles.bottomGuard} />
        </div>
      </div>

      {fab != null && <div className={styles.fabWrap}>{fab}</div>}

      <nav aria-label="主导航" className={styles.bottomNav}>
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`${styles.bottomItem} ${view === item.id ? styles.bottomItemActive : ''}`}
            aria-current={view === item.id ? 'page' : undefined}
            onClick={() => onNavigate(item.id)}
          >
            {item.icon}
            <span>{item.shortLabel}</span>
          </button>
        ))}
        {/* 占位：让两个导航项在窄屏居中，右侧留给快捷操作 */}
        <span className={styles.bottomGhost} aria-hidden="true" />
      </nav>
    </div>
  )
}
