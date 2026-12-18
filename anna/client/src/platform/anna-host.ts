import {
  FITNESS_TOOL_OPERATIONS,
  localTodayString,
  parseHomeResult,
  parseSaveDayInput,
  type GetDayInput,
  type GetDayResult,
  type HomeInput,
  type HomeResult,
  type WorkoutDay,
  type WorkoutGateway,
} from '@douding/shared'
import { HostUnavailableError } from './types'

/** 宿主 SDK 的静态地址（宿主同源提供；Vite 不应解析该 URL，运行时动态加载）。 */
const SDK_URL = '/static/anna-apps/_sdk/latest/index.js'

/** 本项目固定工具 ID：与 manifest、executa.json、package.json 保持一致。 */
declare global {
  interface Window {
    __ANNA_TOOL_IDS__?: Record<string, string>
  }
}

export const FITNESS_TOOL_ID = globalThis.window?.__ANNA_TOOL_IDS__?.fitness ?? 'tool-dev-douding-fitness-fitness'

/**
 * 工具载荷形状：{ record: WorkoutDay | null }。
 * 已在本地宿主（anna_app_core 0.41.0）实测确认：tools.invoke 的 resolve 值
 * 就是插件应答的 data 字段本体（分发器做两层解包，非 dict 载荷会被替换为空对象）；
 * 工具层 success:false 则以 { code: 'tool_failed', message } 形式 reject。
 */
type ToolPayload = { record?: WorkoutDay | null }

export type AnnaRuntime = {
  tools: {
    invoke(args: {
      tool_id: string
      method: string
      args: unknown
      timeoutMs?: number
    }): Promise<ToolPayload>
  }
}

/** 工具应答结构异常（缺字段、畸形对象、日期不匹配）。服务层映射为可重试错误，禁止当作无记录。 */
export class ToolInvokeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ToolInvokeError'
  }
}

/** 仅在 Anna 宿主 iframe 内（wid & t 参数且存在父窗口）才加载 SDK。 */
async function loadSdk(): Promise<{ AnnaAppRuntime: { connect(): Promise<AnnaRuntime> } }> {
  const params = new URLSearchParams(window.location.search)
  const hasHostParams = params.get('wid') != null && params.get('t') != null
  if (!hasHostParams || window.parent === window) {
    throw new HostUnavailableError()
  }
  try {
    return (await import(/* @vite-ignore */ SDK_URL)) as {
      AnnaAppRuntime: { connect(): Promise<AnnaRuntime> }
    }
  } catch {
    throw new HostUnavailableError('宿主 SDK 加载失败：当前环境不是 Anna 宿主')
  }
}

export async function connectAnnaRuntime(): Promise<AnnaRuntime> {
  const sdk = await loadSdk()
  return sdk.AnnaAppRuntime.connect()
}

/** 校验应答中的非 null 记录：结构残缺或日期不匹配一律抛错。 */
function assertResponseRecord(record: unknown, expectedDate: string): WorkoutDay {
  const parsed = parseSaveDayInput(record)
  if (!parsed.ok || parsed.value.date !== expectedDate) {
    throw new ToolInvokeError('INVALID_RESPONSE 工具应答记录结构或日期异常')
  }
  return parsed.value
}

/**
 * 适配层：把 WorkoutGateway 契约映射到 Anna tools.invoke 协议。
 * 不传用户 ID——授权一律来自宿主令牌；工具端按 APS tool 作用域隔离用户数据。
 */
export class AnnaWorkoutGateway implements WorkoutGateway {
  constructor(
    private readonly runtime: AnnaRuntime,
    private readonly toolId: string,
  ) {}

  private async invoke(method: string, args: unknown): Promise<ToolPayload> {
    const payload = await this.runtime.tools.invoke({
      tool_id: this.toolId,
      method,
      args,
      timeoutMs: 30_000,
    })
    if (payload == null || typeof payload !== 'object') {
      throw new ToolInvokeError('INVALID_RESPONSE 工具返回结构异常')
    }
    return payload
  }

  async saveDay(input: WorkoutDay): Promise<WorkoutDay> {
    // 工具端拒绝未来日期需要用户本地今天；不依赖云端时区
    const payload = await this.invoke(FITNESS_TOOL_OPERATIONS.saveDay, {
      ...input,
      today: localTodayString(),
    })
    if (payload.record == null) {
      // 保存应答必须带回记录；缺失或为 null 均属结构异常
      throw new ToolInvokeError('INVALID_RESPONSE 保存应答缺少记录')
    }
    return assertResponseRecord(payload.record, input.date)
  }

  async getDay(input: GetDayInput): Promise<GetDayResult> {
    const payload = await this.invoke(FITNESS_TOOL_OPERATIONS.getDay, { date: input.date })
    if (!('record' in payload) || payload.record === undefined) {
      // 缺 record 字段（如宿主把非 dict 载荷替换为空对象）：异常，禁止当作无记录
      throw new ToolInvokeError('INVALID_RESPONSE 工具应答缺少 record 字段')
    }
    // record 显式为 null 是唯一的"无记录"信号
    if (payload.record === null) return null
    return assertResponseRecord(payload.record, input.date)
  }

  async getHome(input: HomeInput): Promise<HomeResult> {
    const payload = await this.invoke(FITNESS_TOOL_OPERATIONS.getHome, { today: input.today })
    // 拒绝缺字段、重复日、越界日期与不一致的今日状态；显式空值才表示空状态
    const parsed = parseHomeResult(payload, input.today)
    if (!parsed.ok) {
      throw new ToolInvokeError(`INVALID_RESPONSE ${parsed.error}`)
    }
    return parsed.value
  }
}
