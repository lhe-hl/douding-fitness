/**
 * 请求顺序守卫：快速切换日期时，旧请求的迟到响应不得覆盖新日期的结果（T05）。
 */
export class RequestGuard {
  private current = 0

  /** 发起一次请求，返回该次请求的令牌。 */
  begin(): number {
    this.current += 1
    return this.current
  }

  /** 响应返回时校验：true 表示该次请求仍是最新发起的请求。 */
  isCurrent(token: number): boolean {
    return token === this.current
  }
}
