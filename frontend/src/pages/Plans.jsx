import { useState } from 'react'
import { api, Async, Notice, Status, timeAgo, useAction, useData } from '../ui.jsx'

export default function Plans({ user, onUserChange }) {
  const [data, reload] = useData(() => Promise.all([
    api(`/plans?user_id=${user.user_id}`),
    api('/places'),
    api('/users'),
    api(`/users/${user.user_id}/friends`),
  ]))
  const [creating, setCreating] = useState(false)

  return (
    <Async promise={data}>
      {([plans, places, users, friends]) => (
        <>
          <div className="page-head">
            <h2>Planes <span className="muted small">vw_plan_details</span></h2>
            <button className="primary" onClick={() => setCreating(!creating)}>Nuevo plan</button>
          </div>
          {creating && (
            <PlanForm
              user={user}
              places={places}
              users={users}
              friends={friends}
              onDone={() => { setCreating(false); reload() }}
            />
          )}
          {plans.length === 0 && <p className="muted">No tienes planes todavía.</p>}
          <div className="grid">
            {plans.map(p => <PlanCard key={p.plan_id} plan={p} user={user} onChange={() => { reload(); onUserChange() }} />)}
          </div>
        </>
      )}
    </Async>
  )
}

function PlanCard({ plan, user, onChange }) {
  const { run, busy, notice } = useAction()
  const me = plan.participants.find(p => p.user_id === user.user_id)
  const canRespond = me?.status === 'INVITED' && plan.status !== 'EXPIRED'

  function respond(accept) {
    run(() => api(`/plans/${plan.plan_id}/respond`, { method: 'POST', body: { user_id: user.user_id, accept } }))
      .then(r => r && onChange())
  }

  function remove() {
    if (!confirm('¿Eliminar este plan?')) return
    run(() => api(`/plans/${plan.plan_id}`, { method: 'DELETE' })).then(r => r === null && onChange())
  }

  return (
    <article className="card">
      <div className="place-head">
        <h3>{plan.place_name}</h3>
        <Status value={plan.status} />
      </div>
      {plan.message && <p>“{plan.message}”</p>}
      <p className="muted small">Creado por @{plan.creator_username} · vence {timeAgo(plan.deadline_at)}</p>
      <ul className="participants">
        {plan.participants.map(p => (
          <li key={p.user_id}>@{p.username} <Status value={p.status} /></li>
        ))}
      </ul>
      <div className="actions">
        {canRespond && <button className="primary" disabled={busy} onClick={() => respond(true)}>Aceptar</button>}
        {canRespond && <button disabled={busy} onClick={() => respond(false)}>Rechazar</button>}
        {plan.creator_id === user.user_id && <button className="danger" disabled={busy} onClick={remove}>Eliminar</button>}
      </div>
      <Notice notice={notice} />
    </article>
  )
}

function PlanForm({ user, places, users, friends, onDone }) {
  const { run, busy, notice } = useAction()
  const friendIds = new Set(friends.filter(f => f.status === 'ACCEPTED').map(f => f.user_id))
  const others = users
    .filter(u => u.user_id !== user.user_id)
    .sort((a, b) => friendIds.has(b.user_id) - friendIds.has(a.user_id))

  function submit(e) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    run(() => api('/plans', {
      method: 'POST',
      body: {
        creator_id: user.user_id,
        place_id: Number(form.get('place_id')),
        guest_ids: form.getAll('guest_ids').map(Number),
        message: form.get('message'),
        deadline_hours: Number(form.get('deadline_hours')),
      },
    })).then(r => r && onDone())
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h3>Nuevo plan <span className="muted small">sp_create_plan</span></h3>
      <div className="row">
        <label>Lugar
          <select name="place_id">
            {places.filter(p => p.is_active).map(p => <option key={p.place_id} value={p.place_id}>{p.name}</option>)}
          </select>
        </label>
        <label>Plazo
          <select name="deadline_hours" defaultValue="48">
            <option value="24">24 horas</option>
            <option value="48">48 horas</option>
            <option value="72">72 horas</option>
          </select>
        </label>
      </div>
      <label>Mensaje<input name="message" placeholder="¿Qué plan tienes en mente?" maxLength={200} /></label>
      <fieldset>
        <legend>Invitados</legend>
        <p className="hint">Si invitas a alguien que no es tu amigo, el procedimiento revierte todo el plan.</p>
        <div className="guests">
          {others.map(u => (
            <label key={u.user_id} className="check">
              <input type="checkbox" name="guest_ids" value={u.user_id} />
              @{u.username} {friendIds.has(u.user_id) ? <span className="chip chip-accepted">amigo</span> : <span className="muted small">no es amigo</span>}
            </label>
          ))}
        </div>
      </fieldset>
      <Notice notice={notice} />
      <button className="primary" disabled={busy}>Crear plan</button>
    </form>
  )
}
