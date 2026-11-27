import { createRoot } from 'react-dom/client'
import App from './App'
import '@fontsource/gowun-dodum/korean-400.css'
import '@fontsource/gowun-dodum/latin-400.css'
import '@fontsource/gowun-batang/korean-400.css'
import '@fontsource/gowun-batang/korean-700.css'
import '@fontsource/gowun-batang/latin-700.css'
import './styles.css'

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js', { type: 'module' }).catch((e) => console.warn('SW 등록 실패', e))
}
// 일부 안드로이드 크롬은 목소리 목록을 늦게 준다
if ('speechSynthesis' in window) window.speechSynthesis.getVoices()

createRoot(document.getElementById('root')).render(<App />)
