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
  build: {
    rollupOptions: {
      output: {
        // 拆分体积较大的第三方库，避免单 chunk 过大导致首屏与缓存效率下降。
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (id.includes('react-virtuoso') || id.includes('@tanstack')) return 'vendor-tanstack'
          if (id.includes('zod') || id.includes('lucide-react')) return 'vendor-ui'
          if (id.includes('/react-dom/') || id.includes('/react/') || id.includes('/scheduler/'))
            return 'vendor-react'
        },
      },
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
