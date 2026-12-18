import { useEffect, useState } from 'react'

/** 媒体查询 hook：换宽度只改变展示数量，不触发新的数据请求。 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(query).matches : false,
  )

  useEffect(() => {
    const list = window.matchMedia(query)
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches)
    setMatches(list.matches)
    list.addEventListener('change', onChange)
    return () => list.removeEventListener('change', onChange)
  }, [query])

  return matches
}

/** 本地今天；用于跨日检测（回到前台或计时器触发时由调用方比对）。 */
export function useToday(): string {
  const [today, setToday] = useState(() => localToday())
  useEffect(() => {
    const timer = window.setInterval(() => {
      setToday((current) => {
        const next = localToday()
        return next !== current ? next : current
      })
    }, 30_000)
    return () => window.clearInterval(timer)
  }, [])
  return today
}

function localToday(): string {
  const now = new Date()
  const y = String(now.getFullYear()).padStart(4, '0')
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}
