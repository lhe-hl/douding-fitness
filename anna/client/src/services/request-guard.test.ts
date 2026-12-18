import { describe, expect, it } from 'vitest'
import { RequestGuard } from './request-guard'

describe('RequestGuard（T05 迟到响应防护）', () => {
  it('最新请求通过校验', () => {
    const guard = new RequestGuard()
    const token = guard.begin()
    expect(guard.isCurrent(token)).toBe(true)
  })

  it('发起更新请求后，旧令牌失效', () => {
    const guard = new RequestGuard()
    const first = guard.begin()
    const second = guard.begin()
    expect(guard.isCurrent(first)).toBe(false)
    expect(guard.isCurrent(second)).toBe(true)
  })

  it('多个过期请求全部失效，仅最新有效', () => {
    const guard = new RequestGuard()
    const tokens = [guard.begin(), guard.begin(), guard.begin()]
    const latest = tokens[tokens.length - 1]!
    for (const token of tokens) {
      expect(guard.isCurrent(token)).toBe(token === latest)
    }
  })
})
