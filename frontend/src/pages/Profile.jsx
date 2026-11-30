import { api, Async, Avatar, Notice, Status, timeAgo, useAction, useData } from '../ui.jsx'

export default function Profile({ user, onUserChange }) {
  const id = user.user_id
  const [data, reload] = useData(() => Promise.all([
    api(`/users/${id}`),
    api(`/users/${id}/friends`),
    api('/users'),
    api(`/checkins?user_id=${id}`),
  ]))
  const { run, busy, notice } = useAction()

  function act(fn, okText) {
    run(fn, okText).then(() => { reload(); onUserChange() })
  }

  function saveProfile(e) {
    e.preventDefault()
    const body = Object.fromEntries(new FormData(e.currentTarget))
    act(() => api(`/users/${id}`, { method: 'PUT', body }), 'Perfil actualizado')
  }

  function addFriend(e) {
    e.preventDefault()
    const addressee = Number(new FormData(e.currentTarget).get('addressee_id'))
    act(() => api('/friendships', { method: 'POST', body: { requester_id: id, addressee_id: addressee } }), 'Solicitud enviada')
  }

  return (
    <Async promise={data}>
      {([me, friends, users, checkins]) => {
        const related = new Set(friends.map(f => f.user_id))
        const strangers = users.filter(u => u.user_id !== id && !related.has(u.user_id))
        return (
          <>
            <section className="card profile">
              <Avatar name={me.full_name} />
              <div>
                <h2>{me.full_name}</h2>
                <p className="muted">@{me.username} · {me.email}</p>
              </div>
              <dl className="kpis">
                <div><dt>Puntos</dt><dd>{me.points_total}</dd></div>
                <div><dt>Insignia</dt><dd>{me.badge_level}</dd></div>
                <div><dt>Puesto</dt><dd>#{me.position}</dd></div>
                <div><dt>Check-ins</dt><dd>{me.total_checkins}</dd></div>
              </dl>
            </section>
            <Notice notice={notice} />
            <div className="columns">
              <section className="card">
                <h3>Amigos</h3>
                <ul className="list">
                  {friends.map(f => (
                    <li key={f.user_id} className="friend">
                      <span className="who"><Avatar name={f.full_name} />@{f.username}</span>
                      {f.status === 'ACCEPTED' && <span className="badge">{f.badge_level}</span>}
                      {f.status === 'PENDING' && f.direction === 'INCOMING' && (
                        <button className="primary" disabled={busy}
                          onClick={() => act(() => api('/friendships', { method: 'PUT', body: { requester_id: f.user_id, addressee_id: id } }), 'Solicitud aceptada')}>
                          Aceptar
                        </button>
                      )}
                      {f.status === 'PENDING' && f.direction === 'OUTGOING' && <Status value="PENDING" />}
                      <button className="link" disabled={busy}
                        onClick={() => act(() => api(`/friendships/${id}/${f.user_id}`, { method: 'DELETE' }))}>
                        Quitar
                      </button>
                    </li>
                  ))}
                </ul>
                {strangers.length > 0 && (
                  <form className="row" onSubmit={addFriend}>
                    <label>Agregar amigo
                      <select name="addressee_id">
                        {strangers.map(u => <option key={u.user_id} value={u.user_id}>@{u.username}</option>)}
                      </select>
                    </label>
                    <button className="primary" disabled={busy}>Enviar solicitud</button>
                  </form>
                )}
              </section>
              <section className="card">
                <h3>Mis check-ins</h3>
                <p className="hint">Al borrar un check-in, el trigger descuenta sus puntos.</p>
                <ul className="list">
                  {checkins.map(c => (
                    <li key={c.checkin_id} className="friend">
                      <span><strong>{c.place_name}</strong> <span className="muted small">{timeAgo(c.checked_in_at)}</span></span>
                      <span className="points">+{c.points_awarded}</span>
                      <button className="link" disabled={busy}
                        onClick={() => act(() => api(`/checkins/${c.checkin_id}`, { method: 'DELETE' }), 'Check-in eliminado')}>
                        Borrar
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            <form className="card form" onSubmit={saveProfile} key={me.email + me.full_name}>
              <h3>Editar perfil</h3>
              <div className="row">
                <label>Nombre completo<input name="full_name" defaultValue={me.full_name} required /></label>
                <label>Correo<input name="email" type="email" defaultValue={me.email} required /></label>
              </div>
              <button className="primary" disabled={busy}>Guardar</button>
            </form>
          </>
        )
      }}
    </Async>
  )
}
