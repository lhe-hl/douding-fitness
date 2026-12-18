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
      <path d="M2.5 9.5v5M5.5 7v10M21.5 9.5v5M18.5 7v10M5.5 12h13" />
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

/** 胸：卧推杠铃（横杆 + 两侧配重片） */
export function ChestIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3.5 12h17" />
      <path d="M6 8.5v7" />
      <path d="M18 8.5v7" />
      <path d="M8.5 6.5v11" />
      <path d="M15.5 6.5v11" />
    </svg>
  )
}

/** 背：引体向上（单杠 + 悬垂身体） */
export function BackIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 4.5h16" />
      <path d="M8.5 4.5v5.5" />
      <path d="M15.5 4.5v5.5" />
      <path d="M8.5 10v2c0 3.6 1.5 5.8 3.5 5.8s3.5-2.2 3.5-5.8v-2" />
    </svg>
  )
}

/** 肩：侧平举（身体 + 两侧平举手与哑铃） */
export function ShoulderIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="5.6" r="2.1" />
      <path d="M9.9 8.4H4.3M14.1 8.4h5.6" />
      <path d="M3.9 6.9v3M20.1 6.9v3" />
      <path d="M12 7.9v5.6" />
      <path d="M12 13.5 9.8 19M12 13.5l2.2 5.5" />
    </svg>
  )
}

/** 手臂：弯举哑铃（斜置短杆 + 两端配重） */
export function ArmIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M8 16 14.5 9.5" />
      <path d="M12.2 11.8 16.8 7.2" />
      <path d="M5.7 18.3 10.3 13.7" />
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

/** 有氧：心率（心脏 + 脉搏线） */
export function CardioIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 19.8c-4.8-3.3-8.2-6.6-8.2-10 0-3 2.2-5 4.6-5 1.5 0 2.7.8 3.6 2.2.9-1.4 2.1-2.2 3.6-2.2 2.4 0 4.6 2 4.6 5 0 3.4-3.4 6.7-8.2 10Z" />
      <path d="M8 12h2.2l1.3-2.2 1.8 4.4 1.3-2.2H16" />
    </svg>
  )
}
