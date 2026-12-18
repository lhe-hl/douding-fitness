import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import { randomUUID } from 'node:crypto'
import * as esbuild from 'esbuild'

export type Frame = {
  jsonrpc: string
  id?: string | number | null
  method?: string
  params?: {
    scope?: string
    key?: string
    value?: unknown
    context?: { invoke_id?: string }
    [key: string]: unknown
  }
  result?: unknown
  error?: { code: number; message: string; data?: unknown }
}

const FRAME_TIMEOUT_MS = 5_000

/**
 * 测试端扮演宿主（Agent）：
 * - 与正式构建一致地打包插件，并 spawn 真实进程，走真实的 stdio 协议；
 * - 应答插件的 storage/* 反向 RPC（内存版 APS，可注入错误）。
 */
export class AgentHarness {
  private proc!: ChildProcess
  private queue: Frame[] = []
  private resolvers: Array<(frame: Frame) => void> = []
  private stderrChunks = ''

  /** 插件进程的标准错误输出（用于日志脱敏断言）。 */
  stderr(): string {
    return this.stderrChunks
  }
  private exited: Promise<number | null> | null = null

  /** 插件发出的全部反向 RPC 请求帧（含 scope/key/invoke_id，供断言）。 */
  readonly reverseLog: Frame[] = []

  /** 内存版 APS。setCalls 记录 storage/set 次数，用于"非法输入无写入"断言。 */
  readonly aps = {
    store: new Map<string, unknown>(),
    setCalls: 0,
    forceError: null as { code: number; message: string } | null,
    /** 模拟本地内存后端的旧形状：miss 时仅返回 {value: null}，不带 exists 字段。 */
    omitExistsOnMiss: false,
    /** 覆盖 storage/get 的应答（返回原始 result 对象），用于注入畸形响应形状。 */
    getOverride: null as (() => unknown) | null,
    /** storage/list 每页键数；小于键总数时产生多页。 */
    listPageSize: 1000,
    /** 列表重复返回每个键（模拟重复键）。 */
    duplicateKeys: false,
    /** 列表游标固定不变（模拟循环游标）。 */
    loopCursor: false,
    /** 带游标的后续列表页直接返回该错误（模拟后续页失败）。 */
    failListNextPage: null as { code: number; message: string } | null,
    /** 列表项中混入非键垃圾项（模拟畸形响应）。 */
    malformedListItem: false,
    /** 列表中额外出现的外来键（非 workouts/v1/ 日期键），应被工具忽略。 */
    foreignKeys: [] as string[],
    /** storage/get 应答延迟（用于测量工具端的读取并发上限）。 */
    getDelayMs: 0,
    /** storage/get 在途统计：current 当前在途、max 峰值。 */
    getInFlight: { current: 0, max: 0 },
  }

  private static pluginFile: string | null = null

  /** 与正式构建一致地打包一次插件（beforeAll 调用）。落盘由 node 完成（见 esbuild.mjs 注释）。 */
  static async buildPlugin(): Promise<void> {
    if (AgentHarness.pluginFile) return
    const dir = await mkdtemp(join(tmpdir(), 'fitness-executa-'))
    const outfile = join(dir, 'plugin.mjs')
    const entry = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'plugin.ts')
    const result = await esbuild.build({
      entryPoints: [entry],
      outfile,
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node22',
      banner: { js: '#!/usr/bin/env node' },
      write: false,
      logLevel: 'silent',
    })
    for (const file of result.outputFiles ?? []) {
      await mkdir(dirname(file.path), { recursive: true })
      await writeFile(file.path, file.contents)
    }
    AgentHarness.pluginFile = outfile
  }

  static async cleanupPlugin(): Promise<void> {
    if (!AgentHarness.pluginFile) return
    await rm(dirname(AgentHarness.pluginFile), { recursive: true, force: true })
    AgentHarness.pluginFile = null
  }

  async start(): Promise<void> {
    const pluginFile = AgentHarness.pluginFile
    if (!pluginFile) throw new Error('先调用 AgentHarness.buildPlugin()')
    this.proc = spawn(process.execPath, [pluginFile], { stdio: ['pipe', 'pipe', 'pipe'] })
    this.proc.stderr?.on('data', (chunk: Buffer) => {
      this.stderrChunks += chunk.toString('utf8')
    })
    createInterface({ input: this.proc.stdout! }).on('line', (line) => this.onLine(line))
    this.exited = new Promise((resolve) => {
      this.proc.once('exit', (code) => resolve(code))
    })
  }

  private onLine(line: string): void {
    const trimmed = line.trim()
    if (trimmed === '') return
    const frame = JSON.parse(trimmed) as Frame
    const resolve = this.resolvers.shift()
    if (resolve) resolve(frame)
    else this.queue.push(frame)
  }

  private nextFrame(): Promise<Frame> {
    const queued = this.queue.shift()
    if (queued) return Promise.resolve(queued)
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const index = this.resolvers.indexOf(resolveFrame)
        if (index >= 0) this.resolvers.splice(index, 1)
        reject(new Error(`等待插件帧超时（stderr 尾部：${this.stderrChunks.slice(-200)}）`))
      }, FRAME_TIMEOUT_MS)
      const resolveFrame = (frame: Frame) => {
        clearTimeout(timer)
        resolve(frame)
      }
      this.resolvers.push(resolveFrame)
    })
  }

  private send(frame: unknown): void {
    this.proc.stdin!.write(`${JSON.stringify(frame)}\n`)
  }

  /** 内存 APS 应答插件的 storage 反向请求。 */
  private answerReverse(frame: Frame): void {
    if (frame.method === 'storage/get') {
      const respond = () => {
        if (this.aps.getOverride != null) {
          this.send({ jsonrpc: '2.0', id: frame.id, result: this.aps.getOverride() })
          return
        }
        if (this.aps.forceError) {
          this.send({ jsonrpc: '2.0', id: frame.id, error: this.aps.forceError })
          return
        }
        const key = frame.params?.key as string
        if (!this.aps.store.has(key)) {
          this.send(
            this.aps.omitExistsOnMiss
              ? { jsonrpc: '2.0', id: frame.id, result: { value: null } }
              : { jsonrpc: '2.0', id: frame.id, result: { value: null, exists: false, etag: null } },
          )
          return
        }
        this.send({
          jsonrpc: '2.0',
          id: frame.id,
          result: { value: this.aps.store.get(key), exists: true, etag: `"${randomUUID()}"` },
        })
      }
      if (this.aps.getDelayMs > 0) {
        // 延迟应答用于测量插件端读取并发：统计在途峰值
        this.aps.getInFlight.current += 1
        this.aps.getInFlight.max = Math.max(this.aps.getInFlight.max, this.aps.getInFlight.current)
        setTimeout(() => {
          this.aps.getInFlight.current -= 1
          respond()
        }, this.aps.getDelayMs)
        return
      }
      respond()
      return
    }
    if (frame.method === 'storage/set') {
      if (this.aps.forceError) {
        this.send({ jsonrpc: '2.0', id: frame.id, error: this.aps.forceError })
        return
      }
      this.aps.setCalls += 1
      this.aps.store.set(frame.params?.key as string, frame.params?.value)
      this.send({ jsonrpc: '2.0', id: frame.id, result: { etag: `"${randomUUID()}"`, size_bytes: 64 } })
      return
    }
    if (frame.method === 'storage/list') {
      const params = (frame.params ?? {}) as { cursor?: unknown }
      const cursor = typeof params.cursor === 'string' ? params.cursor : null
      if (cursor != null && this.aps.failListNextPage != null) {
        this.send({ jsonrpc: '2.0', id: frame.id, error: this.aps.failListNextPage })
        return
      }
      const keys = [...this.aps.store.keys(), ...this.aps.foreignKeys]
      const expanded = this.aps.duplicateKeys ? keys.flatMap((key) => [key, key]) : keys
      const startIndex = cursor != null ? Number(cursor) : 0
      const page = Number.isFinite(startIndex) ? expanded.slice(startIndex, startIndex + this.aps.listPageSize) : []
      const items = this.aps.malformedListItem
        ? [...page.map((key) => ({ key })), 42]
        : page.map((key) => ({ key }))
      let nextCursor: string | null = null
      if (this.aps.loopCursor) {
        nextCursor = expanded.length > 0 ? 'stuck-cursor' : null
      } else if (startIndex + page.length < expanded.length) {
        nextCursor = String(startIndex + page.length)
      }
      this.send({ jsonrpc: '2.0', id: frame.id, result: { items, next_cursor: nextCursor } })
      return
    }
    this.send({ jsonrpc: '2.0', id: frame.id, error: { code: -32601, message: `harness 不支持的反向方法：${frame.method}` } })
  }

  /**
   * 发起一个宿主 → 插件请求，返回其响应帧。
   * 期间插件可能先发出反向 RPC（storage/*），由内存 APS 应答后继续等待响应。
   */
  async rpc(method: string, params: unknown): Promise<Frame> {
    const id = `host-${randomUUID()}`
    this.send({ jsonrpc: '2.0', id, method, params })
    for (;;) {
      const frame = await this.nextFrame()
      if (frame.id === id && frame.method == null) return frame
      if (frame.method != null) {
        this.reverseLog.push(frame)
        this.answerReverse(frame)
        continue
      }
      throw new Error(`意外的帧：${JSON.stringify(frame)}`)
    }
  }

  invoke(tool: string, args: unknown, invokeId: string = randomUUID()): Promise<Frame> {
    return this.rpc('invoke', { tool, arguments: args, context: { invoke_id: invokeId } })
  }

  /** 结束进程：关闭 stdin，等待退出。返回退出码。幂等，可安全重复调用。 */
  async close(): Promise<number | null> {
    if (this.proc.stdin && !this.proc.stdin.destroyed) {
      this.proc.stdin.end()
    }
    const code = await this.exited
    return code
  }
}
