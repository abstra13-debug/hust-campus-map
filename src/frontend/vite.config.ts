import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 前端开发服务器配置
// 关键点：/api 代理到后端 3000 端口，浏览器里不会触发跨域问题
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    open: true,
    watch: {
      // Windows 上编辑器的原子写入可能让原生 watcher 遇到 EBUSY。
      usePolling: true,
      interval: 250,
      ignored: ['**/test-results/**', '**/scripts/**'],
    },
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
})
