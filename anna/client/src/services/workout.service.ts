import {
  isValidHomeInput,
  localTodayString,
  parseGetDayInput,
  parseSaveDayInput,
  type GetDayResult,
  type HomeResult as GetHomeResult,
  type WorkoutDay,
  type WorkoutGateway,
} from '@douding/shared'
import { HostUnavailableError } from '../platform/types'

export type FailureKind = 'INPUT' | 'HOST_UNAVAILABLE' | 'PERMISSION' | 'QUOTA' | 'STORAGE' | 'UNKNOWN'

export class WorkoutServiceError extends Error {
  constructor(
    public readonly kind: FailureKind,
    message: string,
    public readonly retryable: boolean,
  ) {
    super(message)
    this.name = 'WorkoutServiceError'
  }
}

/** 工具层错误消息前缀（与 executas/fitness 的约定一致）→ 失败分类。 */
const TOOL_ERROR_PREFIXES: Array<{ prefix: string; kind: FailureKind; retryable: boolean }> = [
  { prefix: 'STORAGE_NOT_GRANTED', kind: 'PERMISSION', retryable: false },
  { prefix: 'QUOTA_EXCEEDED', kind: 'QUOTA', retryable: false },
  { prefix: 'VALUE_TOO_LARGE', kind: 'INPUT', retryable: false },
  { prefix: 'STORAGE_UPSTREAM', kind: 'STORAGE', retryable: true },
  { prefix: 'STORAGE_TIMEOUT', kind: 'STORAGE', retryable: true },
  { prefix: 'STORAGE_UNAVAILABLE', kind: 'STORAGE', retryable: true },
  { prefix: 'INVALID_RESPONSE', kind: 'UNKNOWN', retryable: true },
  { prefix: 'INVALID_DATE', kind: 'INPUT', retryable: false },
  { prefix: 'FUTURE_DATE', kind: 'INPUT', retryable: false },
  { prefix: 'EMPTY_BODY_PARTS', kind: 'INPUT', retryable: false },
  { prefix: 'INVALID_DURATION', kind: 'INPUT', retryable: false },
  { prefix: 'INVALID_NOTES', kind: 'INPUT', retryable: false },
  { prefix: 'NOTES_TOO_LONG', kind: 'INPUT', retryable: false },
]

/** 宿主侧错误码（SDK 拒绝形态）→ 失败分类。 */
const HOST_ERROR_CODES: Record<string, { kind: FailureKind; retryable: boolean }> = {
  agent_unavailable: { kind: 'HOST_UNAVAILABLE', retryable: true },
  invalid_token: { kind: 'HOST_UNAVAILABLE', retryable: true },
  permission_denied: { kind: 'PERMISSION', retryable: false },
  not_implemented: { kind: 'HOST_UNAVAILABLE', retryable: false },
  tool_timeout: { kind: 'STORAGE', retryable: true },
  tool_failed: { kind: 'STORAGE', retryable: true },
  executa_error: { kind: 'STORAGE', retryable: true },
  rate_limited: { kind: 'STORAGE', retryable: true },
  result_too_large: { kind: 'UNKNOWN', retryable: false },
}

export function toServiceError(error: unknown): WorkoutServiceError {
  if (error instanceof WorkoutServiceError) return error

  if (error instanceof HostUnavailableError) {
    return new WorkoutServiceError('HOST_UNAVAILABLE', error.message, true)
  }

  // 宿主侧错误：SDK 以 { code, message } 形态拒绝
  const code = (error as { code?: unknown } | null)?.code
  if (typeof code === 'string' && HOST_ERROR_CODES[code] != null) {
    const mapped = HOST_ERROR_CODES[code]
    const rawMessage = error instanceof Error ? error.message : String(error)
    return new WorkoutServiceError(mapped.kind, `${code} ${rawMessage}`.trim(), mapped.retryable)
  }

  // 工具层 success:false：错误消息以约定前缀开头
  const message = error instanceof Error ? error.message : String(error)
  const matched = TOOL_ERROR_PREFIXES.find((entry) => message.startsWith(entry.prefix))
  if (matched != null) {
    return new WorkoutServiceError(matched.kind, message, matched.retryable)
  }

  return new WorkoutServiceError('UNKNOWN', message || '操作失败', true)
}

/**
 * 前端训练服务：页面只通过本服务读写训练数据。
 * 保存前用与工具端同一套规则做即时校验，非法输入不产生平台调用。
 */
export class WorkoutService {
  constructor(private readonly gateway: WorkoutGateway) {}

  async saveDay(input: WorkoutDay): Promise<WorkoutDay> {
    const parsed = parseSaveDayInput({ ...input, today: localTodayString() })
    if (!parsed.ok) {
      throw new WorkoutServiceError('INPUT', parsed.error.message, false)
    }
    try {
      return await this.gateway.saveDay(input)
    } catch (error) {
      throw toServiceError(error)
    }
  }

  async getDay(date: string): Promise<GetDayResult> {
    const parsed = parseGetDayInput({ date })
    if (!parsed.ok) {
      throw new WorkoutServiceError('INPUT', parsed.error.message, false)
    }
    try {
      return await this.gateway.getDay({ date })
    } catch (error) {
      throw toServiceError(error)
    }
  }

  /** 首页汇总：today 为用户本地今天；失败沿用统一分类。 */
  async getHome(today: string): Promise<GetHomeResult> {
    if (!isValidHomeInput({ today })) {
      throw new WorkoutServiceError('INPUT', 'today 必须为真实存在的本地日历日（YYYY-MM-DD）', false)
    }
    try {
      return await this.gateway.getHome({ today })
    } catch (error) {
      throw toServiceError(error)
    }
  }
}
