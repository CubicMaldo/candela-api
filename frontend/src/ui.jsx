import { Component, Suspense, startTransition, use, useState } from 'react'

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  if (res.status === 204) return null
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.error ?? `Error ${res.status}`)
  return data
}

export function useData(load) {
  const [promise, setPromise] = useState(load)
  return [promise, () => startTransition(() => setPromise(load()))]
}

export function useAction() {
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)
  async function run(fn, okText) {
    setBusy(true)
    setNotice(null)
    try {
      const result = await fn()
      if (okText) setNotice({ type: 'ok', text: typeof okText === 'function' ? okText(result) : okText })
      return result
    } catch (e) {
      setNotice({ type: 'error', text: e.message })
    } finally {
      setBusy(false)
    }
  }
  return { run, busy, notice }
}

class Boundary extends Component {
  state = { error: null, promise: null }
  static getDerivedStateFromError(error) {
    return { error }
  }
  static getDerivedStateFromProps(props, state) {
    return props.promise !== state.promise ? { error: null, promise: props.promise } : null
  }
  render() {
    return this.state.error ? <Notice notice={{ type: 'error', text: this.state.error.message }} /> : this.props.children
  }
}

function Resolved({ promise, children }) {
  return children(use(promise))
}

export function Async({ promise, children }) {
  return (
    <Boundary promise={promise}>
      <Suspense fallback={<p className="muted">Cargando…</p>}>
        <Resolved promise={promise}>{children}</Resolved>
      </Suspense>
    </Boundary>
  )
}

export function Notice({ notice }) {
  if (!notice) return null
  return <p className={`notice notice-${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>{notice.text}</p>
}

const STATUS_LABELS = {
  PENDING: 'Pendiente',
  ACCEPTED: 'Aceptado',
  COMPLETED: 'Completado',
  DECLINED: 'Rechazado',
  EXPIRED: 'Vencido',
  INVITED: 'Invitado',
  JOINED: 'Va',
}

export function Status({ value }) {
  return <span className={`chip chip-${value.toLowerCase()}`}>{STATUS_LABELS[value] ?? value}</span>
}

const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' })

export function timeAgo(iso) {
  const seconds = (new Date(iso) - Date.now()) / 1000
  for (const [unit, size] of [['day', 86400], ['hour', 3600], ['minute', 60]]) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit)
  }
  return 'justo ahora'
}

export function Avatar({ name }) {
  const initials = name.split(/[\s_]+/).slice(0, 2).map(w => w[0]?.toUpperCase()).join('')
  return <span className="avatar" aria-hidden="true">{initials}</span>
}
