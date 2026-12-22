import { useState } from 'react'
import { store, subscribePush } from './lib/core'
import UserApp from './user/UserApp'
import AdminApp from './admin/AdminApp'

// 시연 계정(코드 고정): 휴대폰 = 사용자, 노트북 = 관리자
const ACCOUNTS = { user: '김순자 어르신 (사용자)', admin: '수정2동 담당자 (관리자)' }

function Setup({ onDone }) {
  const [out, setOut] = useState('')
  const [err, setErr] = useState('')
  return (
    <div className="setup">
      <h2>푸시 준비 (시연 전 한 번)</h2>
      <ol>
        <li>실제 배포 주소(production)에서 이 화면을 엽니다.</li>
        <li>아래 버튼 → 알림 허용 → 나온 구독 정보를 복사합니다.</li>
        <li>Vercel 환경 변수에 넣습니다: 폰은 <code>SUB_USER</code>, 노트북은 <code>SUB_ADMIN</code>. 넣은 뒤 <b>재배포</b>.</li>
      </ol>
      <button className="btn primary" onClick={async () => { setErr(''); try { setOut(await subscribePush()) } catch (e) { setErr(String(e.message || e)) } }}>알림 허용 + 구독 정보 만들기</button>
      {err && <p className="err">{err}</p>}
      {out && <><textarea readOnly value={out} rows={6} /><button className="btn" onClick={() => navigator.clipboard.writeText(out)}>복사</button></>}
      <button className="link" onClick={onDone}>← 돌아가기</button>
    </div>
  )
}

export default function App() {
  // ?as=admin / ?as=user : 한 브라우저에서 두 화면을 같이 띄워 테스트할 때(탭끼리는 BroadcastChannel로 연동)
  const [role, setRole] = useState(() => new URLSearchParams(location.search).get('as') || store.get('role'))
  const [setup, setSetup] = useState(false)
  const logout = () => { store.del('role'); setRole(null) }
  if (setup) return <Setup onDone={() => setSetup(false)} />
  if (role === 'user') return <UserApp onLogout={logout} />
  if (role === 'admin') return <AdminApp onLogout={logout} />
  return (
    <div className="login">
      <div className="hero">🛒👵🚐</div>
      <h1>To Market Together</h1>
      <p className="muted">같이 장보러 가요 · 시연 계정으로 들어가기</p>
      {Object.entries(ACCOUNTS).map(([k, label]) => (
        <button key={k} className="btn huge" onClick={() => { store.set('role', k); setRole(k) }}>{k === 'user' ? '📱' : '💻'} {label}</button>
      ))}
      <button className="link" onClick={() => setSetup(true)}>푸시 준비</button>
    </div>
  )
}
