import { useState } from 'react'
import { api, Notice, useAction } from './ui.jsx'
import { Logo, Mark } from './brand.jsx'
import { Link, match, navigate, useLocation } from './router.jsx'
import Landing from './Landing.jsx'
import Places from './pages/Places.jsx'
import Feed from './pages/Feed.jsx'
import Plans from './pages/Plans.jsx'
import Ranking from './pages/Ranking.jsx'
import Profile from './pages/Profile.jsx'
import Database from './pages/Database.jsx'
import Admin from './pages/Admin.jsx'

const HOME = '/usuario/mapa'

const USER_SECTIONS = [
  { path: '/usuario/mapa', label: 'Mapa', page: Places, patterns: ['/usuario/mapa', '/usuario/mapa/:placeId'] },
  { path: '/usuario/feed', label: 'Feed', page: Feed },
  { path: '/usuario/planes', label: 'Planes', page: Plans },
  { path: '/usuario/ranking', label: 'Ranking', page: Ranking },
  { path: '/usuario/perfil', label: 'Perfil', page: Profile },
  { path: '/usuario/base-de-datos', label: 'Base de datos', page: Database },
]

const ADMIN_SECTIONS = [
  { path: '/admin/auditoria', label: 'Auditoría', page: Admin, admin: true },
]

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

function resolve(path, query, user) {
  if (path === '/') return { view: 'landing' }
  if (path === '/entrar') return user ? { redirect: query.get('next') || HOME } : { view: 'login' }

  const isPrivate = path.startsWith('/usuario') || path.startsWith('/admin')
  if (!isPrivate) return { view: 'not-found' }
  if (!user) return { redirect: `/entrar?next=${encodeURIComponent(path)}` }
  if (path === '/usuario') return { redirect: HOME }
  if (path === '/admin') return { redirect: ADMIN_SECTIONS[0].path }

  for (const section of [...USER_SECTIONS, ...ADMIN_SECTIONS]) {
    for (const pattern of section.patterns ?? [section.path]) {
      const params = match(pattern, path)
      if (!params) continue
      if (section.admin && !user.is_admin) return { redirect: HOME }
      return { view: 'app', section, params }
    }
  }
  return { view: 'not-found' }
}

export default function App() {
  const [user, setUser] = useState(loadUser)
  const { path, query } = useLocation()

  let route = resolve(path, query, user)
  if (route.redirect) {
    history.replaceState(null, '', route.redirect)
    const target = new URL(route.redirect, location.origin)
    route = resolve(target.pathname, target.searchParams, user)
  }

  function changeUser(next) {
    saveUser(next)
    setUser(next)
  }

  function logout() {
    changeUser(null)
    navigate('/')
  }

  if (route.view === 'landing') return <Landing onEnter={() => navigate(user ? HOME : '/entrar')} signedIn={Boolean(user)} />
  if (route.view === 'login') {
    return <Login onLogin={next => { changeUser(next); navigate(query.get('next') || HOME, { replace: true }) }} />
  }
  if (route.view === 'not-found') return <NotFound />

  const sections = user.is_admin ? [...USER_SECTIONS, ...ADMIN_SECTIONS] : USER_SECTIONS
  const refreshMe = () => api(`/users/${user.user_id}`).then(changeUser)
  const { section, params } = route
  const Page = section.page

  return (
    <div className="shell">
      <header className="topbar">
        <Link to="/" className="logo-link" aria-label="Candela, ir al inicio"><Logo /></Link>
        <nav className="tabs" aria-label="Secciones">
          {sections.map(s => (
            <Link key={s.path} to={s.path} className={s === section ? 'tab active' : 'tab'} aria-current={s === section ? 'page' : undefined}>
              {s.label}
            </Link>
          ))}
        </nav>
        <div className="me">
          <Link to="/usuario/perfil" className="muted me-link">@{user.username}</Link>
          {user.is_admin ? <span className="badge">Admin</span> : (
            <>
              <strong>{user.points_total} pts</strong>
              <span className="badge">{user.badge_level}</span>
            </>
          )}
          <button className="link" onClick={logout}>Salir</button>
        </div>
      </header>
      <main className="content">
        <Page key={section.path} user={user} params={params} onUserChange={refreshMe} />
      </main>
    </div>
  )
}

function NotFound() {
  return (
    <div className="login">
      <div className="login-card">
        <Mark size={44} />
        <h1>Esta página no existe</h1>
        <p className="muted">Revisa la dirección o vuelve al inicio.</p>
        <Link to="/" className="btn primary">Volver al inicio</Link>
      </div>
    </div>
  )
}

function Login({ onLogin }) {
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
        <Link to="/" className="link back">Volver al inicio</Link>
      </form>
    </div>
  )
}
