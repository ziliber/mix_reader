import path from 'node:path'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    proxy: {
      // 开发期将 API 与健康检查代理到后端（默认 :8100），保持前端任意路由不冲突。
      '/api': 'http://localhost:8100',
      '/health': 'http://localhost:8100',
      '/ready': 'http://localhost:8100',
    },
  },
})
