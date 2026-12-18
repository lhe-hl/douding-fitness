import {
  FITNESS_TOOL_OPERATIONS,
  localTodayString,
  type GetDayInput,
  type GetDayResult,
  type WorkoutDay,
  type WorkoutGateway,
} from '@douding/shared'
import { HostUnavailableError } from './types'

/** 宿主 SDK 的静态地址（宿主同源提供；Vite 不应解析该 URL，运行时动态加载）。 */
const SDK_URL = '/static/anna-apps/_sdk/latest/index.js'

/** 本项目固定工具 ID：与 manifest、executa.json、package.json 保持一致。 */
export const FITNESS_TOOL_ID = 'tool-dev-douding-fitness-fitness'

/**
 * 工具载荷形状：{ record: WorkoutDay | null }。
 * 已在本地宿主（anna_app_core 0.41.0）实测确认：tools.invoke 的 resolve 值
 * 就是插件应答的 data 字段本体（分发器做两层解包，非 dict 载荷会被替换为空对象）；
 * 工具层 success:false 则以 { code: 'tool_failed', message } 形式 reject。
 */
type ToolPayload = { record?: WorkoutDay | null }

type AnnaRuntime = {
  tools: {
    invoke(args: {
      tool_id: string
      method: string
      args: unknown
      timeoutMs?: number
    }): Promise<ToolPayload>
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
      throw new Error('工具返回结构异常')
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
      throw new Error('保存应答缺少记录')
    }
    return payload.record
  }

  async getDay(input: GetDayInput): Promise<GetDayResult> {
    const payload = await this.invoke(FITNESS_TOOL_OPERATIONS.getDay, { date: input.date })
    return payload.record ?? null
  }
}
