import { createRoot } from 'react-dom/client'
import App from './App'
import '@fontsource/gowun-dodum/korean-400.css'
import '@fontsource/gowun-dodum/latin-400.css'
import '@fontsource/gowun-batang/korean-400.css'
import '@fontsource/gowun-batang/korean-700.css'
import '@fontsource/gowun-batang/latin-700.css'
import './styles.css'

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // 새 버전이 올라와 서비스 워커가 바뀌면 화면을 한 번 새로 연다 (안 그러면 앱을 두 번 껐다 켜야 새 화면이 나옴)
  const hadController = !!navigator.serviceWorker.controller
  let reloaded = false
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload() } })
  navigator.serviceWorker.register('/sw.js', { type: 'module' }).catch((e) => console.warn('SW 등록 실패', e))
}
// 일부 안드로이드 크롬은 목소리 목록을 늦게 준다
if ('speechSynthesis' in window) window.speechSynthesis.getVoices()

createRoot(document.getElementById('root')).render(<App />)
