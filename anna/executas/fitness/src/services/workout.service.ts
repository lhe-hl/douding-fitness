import {
  FITNESS_TOOL_OPERATIONS,
  parseGetDayInput,
  parseSaveDayInput,
  type WorkoutDay,
} from '@douding/shared'
import type { HomeResult } from '@douding/shared'
import { StorageCallError, WorkoutStorage } from '../repositories/aps.repository'
import { RpcProtocolError } from '../protocol'
import { handleGetHome } from './home.service'

/** 可恢复的业务结果：按协议以 result.success 表达，不使用 JSON-RPC 错误帧。 */
export type ToolResult =
  | { success: true; data: { record: WorkoutDay | null } }
  | { success: true; data: HomeResult }
  | { success: false; error: string }

function failure(code: string, message: string): string {
  return `${code} ${message}`
}

/**
 * 工具入口的业务分发。写入前重新校验参数（不依赖调用方的类型保证），
 * 存储访问失败映射为带前缀的消息，便于前端区分失败阶段。
 *
 * 数据载荷统一为 { record: ... }：
 * 宿主分发器对非 dict 的 data 会替换为空对象，因此"当日无记录"
 * 必须用 { record: null } 表达，不能用顶层 null。
 */
export async function handleInvoke(
  request: { tool: string; args: unknown; invokeId: string | null },
  storage: WorkoutStorage,
): Promise<ToolResult> {
  switch (request.tool) {
    case FITNESS_TOOL_OPERATIONS.saveDay: {
      const parsed = parseSaveDayInput(request.args)
      if (!parsed.ok) {
        return { success: false, error: failure(parsed.error.code, parsed.error.message) }
      }
      try {
        await storage.saveDay(parsed.value, request.invokeId)
      } catch (error) {
        if (error instanceof StorageCallError) {
          return { success: false, error: failure(error.code, error.message) }
        }
        throw error
      }
      return { success: true, data: { record: parsed.value } }
    }
    case FITNESS_TOOL_OPERATIONS.getDay: {
      const parsed = parseGetDayInput(request.args)
      if (!parsed.ok) {
        return { success: false, error: failure(parsed.error.code, parsed.error.message) }
      }
      try {
        const day = await storage.getDay(parsed.value.date, request.invokeId)
        return { success: true, data: { record: day } }
      } catch (error) {
        if (error instanceof StorageCallError) {
          return { success: false, error: failure(error.code, error.message) }
        }
        throw error
      }
    }
    case FITNESS_TOOL_OPERATIONS.getHome:
      return handleGetHome(request.args, storage, request.invokeId)
    default:
      // 程序员错误：未知工具按协议返回 -32601
      throw new RpcProtocolError(-32601, `unknown tool: ${request.tool}`)
  }
}
