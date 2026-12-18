import { parseSaveDayInput, type WorkoutDay } from '@douding/shared'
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

function toStorageCallError(error: unknown): StorageCallError {
  if (error instanceof ReverseRpcError) {
    // 诊断信息写标准错误：仅记录错误码与消息，不含令牌等敏感内容
    logError(`storage rpc failed: code=${error.code} message=${error.message} data=${JSON.stringify(error.data ?? null)}`)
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

  /** 读取单日记录。仅当宿主确认键不存在（exists:false 或 -32022）时视为无记录。 */
  async getDay(date: string, invokeId: string | null): Promise<WorkoutDay | null> {
    let raw: unknown
    try {
      raw = await this.rpc.request('storage/get', { scope: STORAGE_SCOPE, key: workoutKey(date) }, invokeId)
    } catch (error) {
      if (error instanceof ReverseRpcError && Number(error.code) === -32022) {
        // NOT_FOUND：宿主确认键不存在
        return null
      }
      throw toStorageCallError(error)
    }
    if (typeof raw !== 'object' || raw === null) {
      throw new StorageCallError('STORAGE_UNAVAILABLE', '存储响应结构异常')
    }
    const result = raw as { value?: unknown; exists?: unknown }
    if (result.exists === false) return null
    if (result.exists === true) return assertStoredDay(result.value, date)
    if (result.exists == null) {
      // 兼容本地内存后端：miss 时仅返回 {value: null}，不带 exists 字段。
      // 本工具存储的值恒为 WorkoutDay 对象，value 为 null 只能来自键不存在。
      if (result.value == null) return null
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
      throw toStorageCallError(error)
    }
    if (typeof raw !== 'object' || raw === null) {
      throw new StorageCallError('STORAGE_UNAVAILABLE', '存储写入响应异常')
    }
  }
}
