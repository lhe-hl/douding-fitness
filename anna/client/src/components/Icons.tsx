import type { SVGProps } from 'react'

/**
 * 统一的单色线性图标（可授权自绘矢量，currentColor 单色，20/24px）。
 * 纯图标按钮由调用方提供 aria-label。
 */

type IconProps = SVGProps<SVGSVGElement> & { size?: number }

function base({ size = 24, ...props }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    ...props,
  }
}

export function BeanMark() {
  return (
    <svg viewBox="0 0 40 40" width="100%" height="100%" aria-hidden="true">
      <path fill="#23c65d" d="M19 16C12 7 1 11 1 20c0 7 7 11 15 10-5-6-4-11 3-14Z" />
      <path fill="#00ae48" d="M15 21c3-4 6-4 8-9 3-7 13-6 15 2 3 10-7 19-17 17-6-1-9-6-6-10Z" />
    </svg>
  )
}

export function HomeIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1v-9.5Z" />
    </svg>
  )
}

export function DumbbellIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2 10v4M5.5 6v12M18.5 6v12M22 10v4M6 12h12" />
    </svg>
  )
}

export function CalendarIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 9.5h17M8 3v4M16 3v4" />
    </svg>
  )
}

export function ClockIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2.5" />
    </svg>
  )
}

export function ChevronRightIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />
    </svg>
  )
}

export function PlusIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

export function CheckIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m5 12.5 4.5 4.5L19 7" />
    </svg>
  )
}

export function PencilIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M16.8 3.7a2.2 2.2 0 0 1 3.1 3.1L7.6 19.1l-4.1 1 1-4.1L16.8 3.7Z" />
    </svg>
  )
}

export function CloseIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  )
}

export function RetryIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 8.5" />
      <path d="M19.5 3.5v5h-5" />
    </svg>
  )
}

export function SproutIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 21v-7" />
      <path d="M12 14c-4 0-7-2.5-7-6 3 0 5.5 1.5 7 4 1.5-2.5 4-4 7-4 0 3.5-3 6-7 6Z" />
    </svg>
  )
}

/* ---------- 训练部位专属图标（最近训练列表，一部位一图形，不再共用哑铃） ---------- */

/** 胸部与背部轮廓 */
export function ChestIcon(props: IconProps) {
  return (
    <svg {...base(props)} strokeWidth="1.45">
      <path d="M9 2v2c0 2-6 1-6 6v3m12-11v2c0 2 6 1 6 6v3M6 10v3l1 4v5m11-12v3l-1 4v5M6 13q3 2 6 0 3 2 6 0M12 9v4" />
    </svg>
  )
}

export function BackIcon(props: IconProps) {
  return (
    <svg {...base(props)} strokeWidth="1.45">
      <circle cx="12" cy="6" r="3" />
      <path d="m7 4-2-1-4 6 5 3 2 4v5M17 4l2-1 4 6-5 3-2 4v5M5 8q7 6 14 0M12 11v5" />
    </svg>
  )
}

/** 肩部轮廓 */
export function ShoulderIcon(props: IconProps) {
  return (
    <svg {...base(props)} strokeWidth="1.6">
      <circle cx="12" cy="6" r="3.5" />
      <path d="M2.5 18v-2c0-4 4-4.5 6-4.5h7c2 0 6 .5 6 4.5v2M6 16v5m12-5v5" />
    </svg>
  )
}

/** 手臂：弯举哑铃（斜置短杆 + 两端配重） */
export function ArmIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6 18 18 6M4 12l8 8M12 4l8 8" />
      <path d="M2 15l7 7" />
      <path d="M15 2l7 7" />
    </svg>
  )
}

/** 核心：平板支撑（头 + 撑地手臂与脚尖） */
export function CoreIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 18.5h18" />
      <circle cx="4.7" cy="13.5" r="1.9" />
      <path d="M6.6 13.5h10.9" />
      <path d="M9.5 13.5v5" />
      <path d="M17.5 13.5l2.8 5" />
    </svg>
  )
}

/** 腿：深蹲（头部 + 躯干 + 屈膝双腿） */
export function LegIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="4.8" r="2.1" />
      <path d="M12 7v4.5" />
      <path d="M12 11.5 7.8 15.2v3.6" />
      <path d="M12 11.5l4.2 3.7v3.6" />
    </svg>
  )
}

/** 有氧：跑步 */
export function CardioIcon(props: IconProps) {
  return (
    <svg {...base(props)} strokeWidth="2.2">
      <circle cx="15" cy="4" r="2" fill="currentColor" stroke="none" />
      <path d="m5 10 3-3 5 1-3 6 5 2 2 5M13 8l3 4 4-1M9 16l-2 3H3" />
    </svg>
  )
}
