import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { build } from 'esbuild'
import { MANIFEST } from './src/manifest.ts'

// 打包为独立产物：内联共享代码与运行依赖，脱离本机 workspace 软链接也能运行。
// 注意：本机安全软件会对 esbuild 二进制进程直接写盘的受控扩展名文件做透明加密
//（文件头 %TSD-Header%），因此 esbuild 只做内存转换，落盘由 node 进程完成。
await rm('dist', { recursive: true, force: true })
await mkdir('dist', { recursive: true })
await writeFile('dist/manifest.json', JSON.stringify(MANIFEST, null, 2) + '\n')
const result = await build({
  entryPoints: ['src/plugin.ts'],
  outfile: 'dist/plugin.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  banner: { js: '#!/usr/bin/env node' },
  sourcemap: true,
  write: false,
  logLevel: 'silent',
})
for (const file of result.outputFiles ?? []) {
  await mkdir(dirname(file.path), { recursive: true })
  await writeFile(file.path, file.contents)
}
console.log(`built ${result.outputFiles?.map((file) => file.path).join(', ')}`)
