import { createApp } from 'vue'
import App from './App.vue'
// 设计 token 是全局的，只在这里引一次；组件里只用 var(--xxx)
import './styles/tokens.css'

createApp(App).mount('#app')
