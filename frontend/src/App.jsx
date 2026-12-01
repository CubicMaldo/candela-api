import { useState } from 'react'
import { api, Notice, useAction } from './ui.jsx'
import { Logo, Mark } from './brand.jsx'
import Landing from './Landing.jsx'
import Places from './pages/Places.jsx'
import Feed from './pages/Feed.jsx'
import Plans from './pages/Plans.jsx'
import Ranking from './pages/Ranking.jsx'
import Profile from './pages/Profile.jsx'
import Database from './pages/Database.jsx'
import Admin from './pages/Admin.jsx'

const TABS = [
  ['places', 'Mapa', Places],
  ['feed', 'Feed', Feed],
  ['plans', 'Planes', Plans],
  ['ranking', 'Ranking', Ranking],
  ['profile', 'Perfil', Profile],
  ['db', 'Base de datos', Database],
]

const ADMIN_TAB = ['admin', 'Auditoría', Admin]

const STORAGE_KEY = 'candela.user'

function loadUser() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY))
  } catch {
    return null
  }
}

function saveUser(user) {
  try {
    if (user) localStorage.setItem(STORAGE_KEY, JSON.stringify(user))
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    return
  }
}

export default function App() {
  const [user, setUser] = useState(loadUser)
  const [tab, setTab] = useState('places')
  const [entering, setEntering] = useState(false)

  function changeUser(next) {
    saveUser(next)
    setUser(next)
    if (!next) setEntering(false)
  }

  if (!user) {
    return entering
      ? <Login onLogin={changeUser} onBack={() => setEntering(false)} />
      : <Landing onEnter={() => setEntering(true)} />
  }

  const refreshMe = () => api(`/users/${user.user_id}`).then(changeUser)
  const tabs = user.is_admin ? [...TABS, ADMIN_TAB] : TABS
  const Page = (tabs.find(([key]) => key === tab) ?? tabs[0])[2]

  return (
    <div className="shell">
      <header className="topbar">
        <Logo />
        <nav className="tabs" aria-label="Secciones">
          {tabs.map(([key, label]) => (
            <button key={key} className={key === tab ? 'tab active' : 'tab'} aria-current={key === tab ? 'page' : undefined} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </nav>
        <div className="me">
          <span className="muted">@{user.username}</span>
          {user.is_admin ? <span className="badge">Admin</span> : (
            <>
              <strong>{user.points_total} pts</strong>
              <span className="badge">{user.badge_level}</span>
            </>
          )}
          <button className="link" onClick={() => changeUser(null)}>Salir</button>
        </div>
      </header>
      <main className="content">
        <Page key={tab} user={user} onUserChange={refreshMe} />
      </main>
    </div>
  )
}

function Login({ onLogin, onBack }) {
  const [mode, setMode] = useState('login')
  const { run, busy, notice } = useAction()

  function submit(e) {
    e.preventDefault()
    const form = Object.fromEntries(new FormData(e.currentTarget))
    run(async () => onLogin(mode === 'login'
      ? await api('/login', { method: 'POST', body: form })
      : await api('/users', { method: 'POST', body: form })))
  }

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit} data-enter>
        <Mark size={44} />
        <div>
          <h1>{mode === 'login' ? 'Entrar' : 'Crear cuenta'}</h1>
          <p className="muted">{mode === 'login' ? 'Vuelve a lo que está prendido.' : 'Empieza a sumar puntos en Barranquilla.'}</p>
        </div>
        {mode === 'register' && (
          <>
            <label>Nombre completo<input name="full_name" required /></label>
            <label>Correo<input name="email" type="email" required /></label>
            <label>Fecha de nacimiento<input name="birth_date" type="date" required /></label>
          </>
        )}
        <label>Usuario<input name="username" autoComplete="username" placeholder="ana_uninorte" required /></label>
        <label>Contraseña<input name="password" type="password" autoComplete="current-password" required /></label>
        <Notice notice={notice} />
        <button className="btn primary" disabled={busy}>{mode === 'login' ? 'Entrar' : 'Crear cuenta'}</button>
        <button type="button" className="link" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
          {mode === 'login' ? 'Crear una cuenta' : 'Ya tengo cuenta'}
        </button>
        {mode === 'login' && <p className="hint">Cuenta de prueba: <code>ana_uninorte</code> / <code>candela123</code></p>}
        <button type="button" className="link back" onClick={onBack}>Volver al inicio</button>
      </form>
    </div>
  )
}
