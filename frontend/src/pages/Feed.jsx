import { useState } from 'react'
import { api, Async, Avatar, timeAgo } from '../ui.jsx'

export default function Feed({ user }) {
  const [onlyMine, setOnlyMine] = useState(false)
  const [feed, setFeed] = useState(() => api('/checkins'))

  function toggle(mine) {
    setOnlyMine(mine)
    setFeed(api(mine ? `/checkins?user_id=${user.user_id}` : '/checkins'))
  }

  return (
    <>
      <div className="page-head">
        <h2>Feed <span className="muted small">vw_checkin_feed</span></h2>
        <div className="filters">
          <button className={!onlyMine ? 'pill active' : 'pill'} onClick={() => toggle(false)}>Todos</button>
          <button className={onlyMine ? 'pill active' : 'pill'} onClick={() => toggle(true)}>Solo yo</button>
        </div>
      </div>
      <Async promise={feed}>
        {items => items.length === 0 ? <p className="muted">Aún no hay check-ins.</p> : (
          <ul className="list card">
            {items.map(c => (
              <li key={c.checkin_id} className="feed-item">
                <Avatar name={c.full_name} />
                <div>
                  <p><strong>@{c.username}</strong> hizo check-in en <strong>{c.place_name}</strong></p>
                  <p className="muted small">{c.category} · a {c.distance_meters} m · {timeAgo(c.checked_in_at)}</p>
                </div>
                <span className="points">+{c.points_awarded}</span>
              </li>
            ))}
          </ul>
        )}
      </Async>
    </>
  )
}
