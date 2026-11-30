import { useState } from 'react'
import { api, Async, Avatar } from '../ui.jsx'

export default function Ranking({ user }) {
  const [ranking] = useState(() => api('/users'))

  return (
    <>
      <div className="page-head">
        <h2>Ranking <span className="muted small">vw_user_ranking</span></h2>
      </div>
      <Async promise={ranking}>
        {rows => (
          <div className="card table-wrap">
            <table>
              <thead>
                <tr><th>#</th><th>Usuario</th><th>Insignia</th><th>Puntos</th><th>Check-ins</th><th>Lugares</th></tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.user_id} className={r.user_id === user.user_id ? 'mine' : undefined}>
                    <td className="pos">{r.position}</td>
                    <td><span className="who"><Avatar name={r.full_name} />@{r.username}</span></td>
                    <td><span className="badge">{r.badge_level}</span></td>
                    <td><strong>{r.points_total}</strong></td>
                    <td>{r.total_checkins}</td>
                    <td>{r.places_visited}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Async>
    </>
  )
}
