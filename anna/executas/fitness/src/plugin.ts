// shebang 由 esbuild banner 注入（#!/usr/bin/env node）
import { createInterface } from 'node:readline'
import { MANIFEST, PLUGIN_VERSION } from './manifest'
import { logError, RpcProtocolError, writeEnvelope, type JsonRpcEnvelope } from './protocol'
import { ReverseRpcClient } from './reverse-rpc'
import { WorkoutStorage } from './repositories/aps.repository'
import { handleInvoke } from './services/workout.service'

const rpc = new ReverseRpcClient({ send: writeEnvelope })
const storage = new WorkoutStorage(rpc)

/**
 * v2 能力握手：声明存储能力（本阶段不使用采样，不调用模型）。
 * 回显 protocolVersion 后，宿主在每次 invoke 注入 storage_token。
 */
function handleInitialize(id: JsonRpcEnvelope['id']): void {
  writeEnvelope({
    jsonrpc: '2.0',
    id,
    result: {
      protocolVersion: '2.0',
      server_info: { name: MANIFEST.display_name, version: PLUGIN_VERSION },
      capabilities: { storage: {} },
    },
  })
}

type InvokeParams = {
  tool?: unknown
  arguments?: unknown
  context?: { invoke_id?: unknown }
}

async function dispatch(env: { id?: string | number | null; method?: unknown; params?: unknown }): Promise<void> {
  const { method, id, params } = env

  if (method === 'initialize') {
    handleInitialize(id)
    return
  }
  if (method === 'describe') {
    writeEnvelope({ jsonrpc: '2.0', id, result: MANIFEST })
    return
  }
  if (method === 'health') {
    writeEnvelope({ jsonrpc: '2.0', id, result: { status: 'ready' } })
    return
  }
  if (method === 'invoke') {
    const invokeParams = (params ?? {}) as InvokeParams
    if (typeof invokeParams.tool !== 'string') {
      writeEnvelope({ jsonrpc: '2.0', id, error: { code: -32602, message: 'invoke 缺少 tool 参数' } })
      return
    }
    const invokeId =
      typeof invokeParams.context?.invoke_id === 'string' ? invokeParams.context.invoke_id : null
    try {
      const result = await handleInvoke(
        { tool: invokeParams.tool, args: invokeParams.arguments, invokeId },
        storage,
      )
      writeEnvelope({ jsonrpc: '2.0', id, result })
    } catch (error) {
      if (error instanceof RpcProtocolError) {
        writeEnvelope({ jsonrpc: '2.0', id, error: { code: error.code, message: error.message } })
        return
      }
      logError(`invoke error: ${error instanceof Error ? error.message : String(error)}`)
      writeEnvelope({ jsonrpc: '2.0', id, error: { code: -32603, message: 'internal error' } })
    }
    return
  }

  writeEnvelope({ jsonrpc: '2.0', id, error: { code: -32601, message: `unknown rpc: ${String(method)}` } })
}

// 长驻进程：仅在 stdin EOF 时退出，每响应一帧后立即 flush
const readline = createInterface({ input: process.stdin })
readline.on('line', (raw: string) => {
  const trimmed = raw.trim()
  if (trimmed === '') return
  let env: JsonRpcEnvelope
  try {
    env = JSON.parse(trimmed) as JsonRpcEnvelope
  } catch (error) {
    logError(`bad json: ${error instanceof Error ? error.message : String(error)}`)
    return
  }
  // 反向 RPC 的响应帧优先分流，其余按宿主请求分发
  if (rpc.handleFrame(env)) return
  if (typeof env.method === 'string') {
    dispatch(env).catch((error) => {
      logError(`dispatch error: ${error instanceof Error ? error.message : String(error)}`)
      writeEnvelope({ jsonrpc: '2.0', id: env.id, error: { code: -32603, message: 'internal error' } })
    })
  }
})
