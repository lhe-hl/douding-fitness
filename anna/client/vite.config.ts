import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// devweb 模式显式使用本地模拟适配器（dev:web）；
// 其余模式（正式构建）一律走真实宿主，缺少宿主时显式报错，禁止自动切换到本地模拟。
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react()],
  define: {
    __DATA_MODE__: JSON.stringify(mode === 'devweb' ? 'mock' : 'host'),
  },
  build: {
    outDir: '../bundle',
    emptyOutDir: true,
    target: 'es2022',
  },
  server: {
    port: 5173,
  },
}))
