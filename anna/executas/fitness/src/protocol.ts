export type JsonRpcErrorShape = { code: number; message: string; data?: unknown }

export type JsonRpcEnvelope = {
  jsonrpc: '2.0'
  id?: string | number | null
  method?: string
  params?: unknown
  result?: unknown
  error?: JsonRpcErrorShape
}

/** 标准输出仅用于协议帧：每帧一行 UTF-8 JSON + LF，写完立即交由流刷新。 */
export function writeEnvelope(env: JsonRpcEnvelope): void {
  process.stdout.write(`${JSON.stringify(env)}\n`)
}

/** 诊断信息一律写标准错误，不得混入协议输出。 */
export function logError(message: string): void {
  process.stderr.write(`${message}\n`)
}

/** 程序员错误（未知工具、参数结构缺失等）以 JSON-RPC 错误帧返回。 */
export class RpcProtocolError extends Error {
  constructor(
    public readonly code: number,
    message: string,
  ) {
    super(message)
    this.name = 'RpcProtocolError'
  }
}
