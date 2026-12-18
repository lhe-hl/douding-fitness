import { randomUUID } from 'node:crypto'
import type { JsonRpcEnvelope } from './protocol'

export class ReverseRpcError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly data?: unknown,
  ) {
    super(message)
    this.name = 'ReverseRpcError'
  }
}

type PendingEntry = {
  resolve: (value: unknown) => void
  reject: (error: ReverseRpcError) => void
  timer: ReturnType<typeof setTimeout>
}

/**
 * 反向 RPC 客户端：向宿主发起 storage/* 等请求，并等待同 id 的响应帧。
 * 插件的响应帧可能与宿主的请求帧交错，读取循环先用 handleFrame 分流响应。
 */
export class ReverseRpcClient {
  private readonly pending = new Map<string, PendingEntry>()

  constructor(
    private readonly options: {
      send: (env: JsonRpcEnvelope) => void
      timeoutMs?: number
    },
  ) {}

  request(method: string, params: Record<string, unknown>, invokeId: string | null): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const id = randomUUID()
      const timeoutMs = this.options.timeoutMs ?? 15_000
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) {
          reject(new ReverseRpcError('REVERSE_RPC_TIMEOUT', `反向调用超时：${method}`))
        }
      }, timeoutMs)
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer)
          resolve(value)
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        },
        timer,
      })
      // 反向 RPC 必须回显 invoke_id，宿主才能关联到对应的外层调用
      const frameParams: Record<string, unknown> = { ...params }
      if (invokeId != null) {
        frameParams.context = { invoke_id: invokeId }
      }
      this.options.send({ jsonrpc: '2.0', id, method, params: frameParams })
    })
  }

  /** 处理一帧：属于本客户端的响应则消费并返回 true，否则返回 false 交由上层处理。 */
  handleFrame(env: JsonRpcEnvelope): boolean {
    if (env.method != null) return false
    if (env.id == null) return false
    const key = String(env.id)
    const entry = this.pending.get(key)
    if (entry == null) return false
    this.pending.delete(key)
    if (env.error) {
      entry.reject(new ReverseRpcError(String(env.error.code), env.error.message, env.error.data))
    } else {
      entry.resolve(env.result)
    }
    return true
  }
}
