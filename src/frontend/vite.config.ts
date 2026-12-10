import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

/**
 * 部署到 GitHub Pages 时站点在子路径下（https://<user>.github.io/hust-campus-map/），
 * 资源必须用相对该子路径的地址，否则 JS/CSS 会 404、页面全白。
 * CI 里会传 PAGES_BASE=/hust-campus-map/；本地和 Vercel 不传，base 保持 '/'。
 */
const base = process.env.PAGES_BASE || '/'

// 前端开发服务器配置
// 关键点：/api 代理到后端 3000 端口，浏览器里不会触发跨域问题
export default defineConfig({
  base,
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
