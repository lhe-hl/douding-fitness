import { defineConfig } from 'vitest/config'

// 单次执行全部子工程测试并退出，失败返回非零状态。
// client 侧仅测试纯逻辑（服务与请求守卫），DOM 行为由浏览器验证承接。
export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'shared/src/**/*.test.ts',
      'executas/fitness/test/**/*.test.ts',
      'client/src/**/*.test.ts',
      'client/src/**/*.test.tsx',
    ],
    reporters: ['default'],
    passWithNoTests: false,
  },
})
