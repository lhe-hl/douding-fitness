import { useEffect, useState } from 'react'
import { VerifyPage } from './pages/verify/VerifyPage'
import { createPlatform } from './platform'
import type { PlatformContext } from './platform/types'

/**
 * 应用入口：装配平台上下文后渲染验证页。
 * 真实模式缺少宿主时显示明确错误并提供重试，禁止自动切换到本地模拟。
 */
export function App() {
  const [platform, setPlatform] = useState<PlatformContext | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    createPlatform()
      .then((context) => {
        if (!cancelled) setPlatform(context)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause)
      })
    return () => {
      cancelled = true
    }
  }, [attempt])

  if (error != null) {
    return (
      <main style={{ maxWidth: 560, margin: '48px auto', padding: '0 16px', textAlign: 'center' }}>
        <h1 style={{ fontSize: 18 }}>宿主不可用</h1>
        <p style={{ color: 'var(--text-muted)' }}>
          {error instanceof Error ? error.message : String(error)}
        </p>
        <button
          type="button"
          onClick={() => {
            setError(null)
            setAttempt((value) => value + 1)
          }}
          style={{
            minHeight: 48,
            padding: '0 24px',
            borderRadius: 10,
            border: '1px solid var(--accent)',
            background: 'var(--accent)',
            color: '#fff',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          重试连接
        </button>
      </main>
    )
  }

  if (platform == null) {
    return (
      <main style={{ maxWidth: 560, margin: '48px auto', padding: '0 16px', textAlign: 'center' }}>
        <p style={{ color: 'var(--text-muted)' }}>正在连接数据源…</p>
      </main>
    )
  }

  return <VerifyPage platform={platform} />
}
