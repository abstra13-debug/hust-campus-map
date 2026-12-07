/**
 * 应用入口。
 * token 必须先于全局样式导入（tokens 定义了 global 用到的变量）。
 */
import { createApp } from 'vue'
import App from './App.vue'
import './styles/tokens.css'
import './styles/global.css'

createApp(App).mount('#app')
