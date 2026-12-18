import { isValidLocalDateString, parseSaveDayInput, type WorkoutDay } from '@douding/shared'
import { logError } from '../protocol'
import { ReverseRpcClient, ReverseRpcError } from '../reverse-rpc'

/** APS 作用域：tool（该工具在每位用户下的私有桶），数据按用户和工具隔离，授权一律来自宿主令牌。 */
const STORAGE_SCOPE = 'tool'
const KEY_PREFIX = 'workouts/v1/'

/** 固定键规则：workouts/v1/YYYY-MM-DD，同日覆盖、不同日独立。 */
export function workoutKey(date: string): string {
  return `${KEY_PREFIX}${date}`
}

/** 存储访问失败分类，作为错误消息前缀返回，前端据此区分失败阶段。 */
export type StorageFailureCode =
  | 'STORAGE_NOT_GRANTED'
  | 'QUOTA_EXCEEDED'
  | 'VALUE_TOO_LARGE'
  | 'STORAGE_UPSTREAM'
  | 'STORAGE_TIMEOUT'
  | 'STORAGE_UNAVAILABLE'

export class StorageCallError extends Error {
  constructor(
    public readonly code: StorageFailureCode,
    message: string,
  ) {
    super(message)
    this.name = 'StorageCallError'
  }
}

const STORAGE_ERROR_MAP: Record<number, StorageFailureCode> = {
  [-32021]: 'STORAGE_NOT_GRANTED', // 工具未安装或被用户停用
  [-32024]: 'QUOTA_EXCEEDED',
  [-32025]: 'VALUE_TOO_LARGE',
  [-32029]: 'STORAGE_UPSTREAM', // Nexus 网络 / 5xx，可重试
}

const FAILURE_MESSAGES: Record<StorageFailureCode, string> = {
  STORAGE_NOT_GRANTED: '存储访问被拒绝（工具未安装或未启用）',
  QUOTA_EXCEEDED: '存储配额不足，无法保存记录',
  VALUE_TOO_LARGE: '记录内容超出存储单值大小限制',
  STORAGE_UPSTREAM: '存储服务暂时不可用，请稍后重试',
  STORAGE_TIMEOUT: '存储访问超时，请重试',
  STORAGE_UNAVAILABLE: '存储读写失败',
}

function toStorageCallError(error: unknown, op: 'get' | 'set' | 'list'): StorageCallError {
  if (error instanceof ReverseRpcError) {
    // 脱敏诊断：宿主错误原文与 data 可能携带用户内容或令牌，不得写入日志；
    // 仅记录操作名与错误码，失败分类与用户提示由错误码映射得出
    logError(`storage rpc failed: op=${op} code=${error.code}`)
    const numeric = Number(error.code)
    const mapped = Number.isInteger(numeric) ? STORAGE_ERROR_MAP[numeric] : undefined
    const code =
      mapped ?? (error.code === 'REVERSE_RPC_TIMEOUT' ? 'STORAGE_TIMEOUT' : 'STORAGE_UNAVAILABLE')
    return new StorageCallError(code, FAILURE_MESSAGES[code])
  }
  return new StorageCallError('STORAGE_UNAVAILABLE', FAILURE_MESSAGES.STORAGE_UNAVAILABLE)
}

/** 键不存在的判定必须来自宿主的 exists:false；数据损坏一律报错，不得当作无记录。 */
function assertStoredDay(value: unknown, date: string): WorkoutDay {
  const parsed = parseSaveDayInput(value)
  if (!parsed.ok || parsed.value.date !== date) {
    throw new StorageCallError('STORAGE_UNAVAILABLE', '存储记录结构损坏')
  }
  return parsed.value
}

/** APS 键值数据访问：storage/get、storage/set（tool 作用域）。 */
export class WorkoutStorage {
  constructor(private readonly rpc: ReverseRpcClient) {}

  /**
   * 读取单日记录。仅接受明确的未命中信号：exists:false、-32022、
   * 或本地内存后端旧形状的显式 value:null。
   * value/exists 字段缺失、exists 为畸形值一律报结构异常，禁止当作无记录。
   */
  async getDay(date: string, invokeId: string | null): Promise<WorkoutDay | null> {
    let raw: unknown
    try {
      raw = await this.rpc.request('storage/get', { scope: STORAGE_SCOPE, key: workoutKey(date) }, invokeId)
    } catch (error) {
      if (error instanceof ReverseRpcError && Number(error.code) === -32022) {
        // NOT_FOUND：宿主确认键不存在
        return null
      }
      throw toStorageCallError(error, 'get')
    }
    if (typeof raw !== 'object' || raw === null) {
      throw new StorageCallError('STORAGE_UNAVAILABLE', '存储响应结构异常')
    }
    const result = raw as { value?: unknown; exists?: unknown }
    const hasValue = 'value' in result
    if (result.exists === false) return null
    if (result.exists === true) {
      if (!hasValue) {
        throw new StorageCallError('STORAGE_UNAVAILABLE', '存储响应结构异常')
      }
      return assertStoredDay(result.value, date)
    }
    if (result.exists == null) {
      // 本地内存后端旧形状不带 exists：未命中为 {value: null}，有值为 {value: ...}。
      // value 字段缺失属于畸形响应，禁止当作无记录。
      if (result.value === null) return null
      if (!hasValue) {
        throw new StorageCallError('STORAGE_UNAVAILABLE', '存储响应结构异常')
      }
      return assertStoredDay(result.value, date)
    }
    throw new StorageCallError('STORAGE_UNAVAILABLE', '存储响应结构异常')
  }

  /** 写入单日记录（同日覆盖）。反向 RPC 无错误即视为宿主已接受写入。 */
  async saveDay(day: WorkoutDay, invokeId: string | null): Promise<void> {
    let raw: unknown
    try {
      raw = await this.rpc.request(
        'storage/set',
        { scope: STORAGE_SCOPE, key: workoutKey(day.date), value: day },
        invokeId,
      )
    } catch (error) {
      throw toStorageCallError(error, 'set')
    }
    if (typeof raw !== 'object' || raw === null) {
      throw new StorageCallError('STORAGE_UNAVAILABLE', '存储写入响应异常')
    }
  }

  /**
   * 列出全部训练日期（storage/list 前缀分页）。
   * 消费后续游标直至结束；循环游标与超出安全页数均视为失败。
   * 键不保证有序，也不假设包含记录正文——日期与正文由 getDays 补读。
   * 匹配 workouts/v1/YYYY-MM-DD 的键收集日期；同桶其他键忽略（前向兼容）。
   */
  async listWorkoutDates(
    invokeId: string | null,
    onProgress?: (info: { pages: number; keys: number }) => void,
  ): Promise<{ dates: Set<string>; pages: number; keys: number }> {
    const dates = new Set<string>()
    const seenCursors = new Set<string>()
    let cursor: string | undefined
    let pages = 0
    let keys = 0
    for (;;) {
      if (pages >= MAX_LIST_PAGES) {
        throw new StorageCallError('STORAGE_UNAVAILABLE', '存储键分页超出安全上限')
      }
      const params: Record<string, unknown> = {
        scope: STORAGE_SCOPE,
        prefix: KEY_PREFIX,
        limit: LIST_PAGE_SIZE,
      }
      if (cursor != null) params.cursor = cursor
      let raw: unknown
      try {
        raw = await this.rpc.request('storage/list', params, invokeId)
      } catch (error) {
        throw toStorageCallError(error, 'list')
      }
      pages += 1
      if (typeof raw !== 'object' || raw === null || !Array.isArray((raw as { items?: unknown }).items)) {
        throw new StorageCallError('STORAGE_UNAVAILABLE', '存储列表响应结构异常')
      }
      for (const item of (raw as { items: unknown[] }).items) {
        const key = typeof item === 'string' ? item : typeof item === 'object' && item !== null ? (item as { key?: unknown }).key : undefined
        if (typeof key !== 'string') {
          throw new StorageCallError('STORAGE_UNAVAILABLE', '存储列表项缺少键名')
        }
        keys += 1
        const date = workoutDateFromKey(key)
        if (date != null) dates.add(date)
      }
      const next = (raw as { next_cursor?: unknown }).next_cursor
      if (next == null || next === '') {
        onProgress?.({ pages, keys })
        return { dates, pages, keys }
      }
      if (typeof next !== 'string') {
        throw new StorageCallError('STORAGE_UNAVAILABLE', '存储列表游标格式异常')
      }
      if (seenCursors.has(next)) {
        throw new StorageCallError('STORAGE_UNAVAILABLE', '存储列表游标循环')
      }
      seenCursors.add(next)
      cursor = next
    }
  }

  /**
   * 批量读取多日记录，限制并发（分批串行执行，批内并发）。
   * 任一日读取失败或记录畸形则整体失败，禁止把部分结果当完整统计。
   */
  async getDays(
    dates: Iterable<string>,
    invokeId: string | null,
  ): Promise<Map<string, WorkoutDay>> {
    const list = [...dates]
    const records = new Map<string, WorkoutDay>()
    for (let start = 0; start < list.length; start += READ_CONCURRENCY) {
      const batch = list.slice(start, start + READ_CONCURRENCY)
      const days = await Promise.all(batch.map((date) => this.getDay(date, invokeId)))
      batch.forEach((date, index) => {
        const day = days[index]
        if (day != null) records.set(date, day)
      })
    }
    return records
  }
}

const LIST_PAGE_SIZE = 200
const MAX_LIST_PAGES = 100
const READ_CONCURRENCY = 4
const WORKOUT_KEY_PATTERN = /^workouts\/v1\/(\d{4}-\d{2}-\d{2})$/

/** 从存储键解析训练日期；非训练键返回 null。 */
function workoutDateFromKey(key: string): string | null {
  const match = WORKOUT_KEY_PATTERN.exec(key)
  if (match == null) return null
  const date = match[1] ?? ''
  return date.length === 10 && /^\d{4}-\d{2}-\d{2}$/.test(date) && isValidLocalDateString(date)
    ? date
    : null
}
