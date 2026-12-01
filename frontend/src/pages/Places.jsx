import { useState } from 'react'
import { api, Async, Notice, useAction, useData } from '../ui.jsx'

const UNINORTE = { lat: 11.0195, lng: -74.8505 }

export default function Places({ user, onUserChange }) {
  const [data, reload] = useData(() => Promise.all([api(`/places?user_id=${user.user_id}`), api('/categories')]))
  const [category, setCategory] = useState('')
  const [editing, setEditing] = useState(null)
  const { run, notice } = useAction()

  function remove(place) {
    if (!confirm(`¿Eliminar ${place.name}?`)) return
    run(() => api(`/places/${place.place_id}`, { method: 'DELETE' }), 'Lugar eliminado').then(reload)
  }

  return (
    <Async promise={data}>
      {([places, categories]) => (
        <>
          <div className="page-head">
            <h2>Lugares</h2>
            <button className="primary" onClick={() => setEditing({})}>Nuevo lugar</button>
          </div>
          <Nearby />
          {editing && (
            <PlaceForm
              key={editing.place_id ?? "new"}
              place={editing}
              categories={categories}
              onDone={() => { setEditing(null); reload() }}
              onCancel={() => setEditing(null)}
            />
          )}
          <div className="filters">
            <button className={category === '' ? 'pill active' : 'pill'} onClick={() => setCategory('')}>Todos</button>
            {categories.map(c => (
              <button key={c.category_id} className={category === c.name ? 'pill active' : 'pill'} onClick={() => setCategory(c.name)}>
                {c.name}
              </button>
            ))}
          </div>
          <Notice notice={notice} />
          <div className="grid">
            {places.filter(p => !category || p.category === category).map(p => (
              <PlaceCard
                key={p.place_id}
                place={p}
                user={user}
                onCheckin={() => { reload(); onUserChange() }}
                onEdit={() => setEditing(p)}
                onDelete={() => remove(p)}
              />
            ))}
          </div>
        </>
      )}
    </Async>
  )
}

function PlaceCard({ place, user, onCheckin, onEdit, onDelete }) {
  const [open, setOpen] = useState(false)
  const { run, busy, notice } = useAction()

  function checkin(e) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    run(
      () => api('/checkins', {
        method: 'POST',
        body: {
          user_id: user.user_id,
          place_id: place.place_id,
          latitude: Number(form.get('latitude')),
          longitude: Number(form.get('longitude')),
        },
      }),
      c => `Check-in registrado: +${c.points_awarded} puntos`,
    ).then(c => {
      if (!c) return
      setOpen(false)
      onCheckin()
    })
  }

  return (
    <article className={place.is_active ? 'card place' : 'card place inactive'}>
      <div className="place-head">
        <h3>{place.name}</h3>
        <span className="chip">{place.category}</span>
      </div>
      {place.checked_in_today && <p className="done-today">Ya hiciste check-in aquí hoy</p>}
      {place.description && <p className="muted">{place.description}</p>}
      <p className="stats">
        <span><strong>{place.total_checkins}</strong> check-ins</span>
        <span><strong>{place.unique_visitors}</strong> visitantes</span>
        <span><strong>{place.base_points}</strong> pts base</span>
      </p>
      {!place.is_active && <p className="muted">Inactivo</p>}
      <div className="actions">
        <button className="primary" disabled={place.checked_in_today || !place.is_active} onClick={() => setOpen(!open)}>
          {place.checked_in_today ? 'Hecho hoy' : 'Check-in'}
        </button>
        <button onClick={onEdit}>Editar</button>
        <button className="danger" onClick={onDelete}>Eliminar</button>
      </div>
      {open && !place.checked_in_today && (
        <form className="checkin" onSubmit={checkin}>
          <p className="hint">Tu ubicación (radio permitido: {place.geofence_meters} m). Cámbiala para simular que estás lejos.</p>
          <div className="row">
            <label>Latitud<input name="latitude" type="number" step="any" defaultValue={place.latitude} required /></label>
            <label>Longitud<input name="longitude" type="number" step="any" defaultValue={place.longitude} required /></label>
          </div>
          <button className="primary" disabled={busy}>Confirmar check-in</button>
        </form>
      )}
      <Notice notice={notice} />
    </article>
  )
}

function Nearby() {
  const [result, setResult] = useState(null)
  const [coords, setCoords] = useState(UNINORTE)
  const { run, busy, notice } = useAction()

  function search(e) {
    e.preventDefault()
    const form = Object.fromEntries(new FormData(e.currentTarget))
    run(() => api(`/places/nearby?lat=${form.lat}&lng=${form.lng}&radius=${form.radius}`)).then(r => r && setResult(r))
  }

  function locate() {
    navigator.geolocation?.getCurrentPosition(
      pos => setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => alert('No se pudo obtener la ubicación'),
    )
  }

  return (
    <section className="card">
      <h3>Cerca de mí <span className="muted small">fn_nearby_places</span></h3>
      <form className="row" onSubmit={search} key={`${coords.lat},${coords.lng}`}>
        <label>Latitud<input name="lat" type="number" step="any" defaultValue={coords.lat} required /></label>
        <label>Longitud<input name="lng" type="number" step="any" defaultValue={coords.lng} required /></label>
        <label>Radio (m)<input name="radius" type="number" min="100" step="100" defaultValue="3000" required /></label>
        <button className="primary" disabled={busy}>Buscar</button>
        <button type="button" onClick={locate}>Usar mi GPS</button>
      </form>
      <Notice notice={notice} />
      {result && (
        result.length === 0
          ? <p className="muted">No hay lugares en ese radio.</p>
          : <ol className="nearby">
              {result.map(p => (
                <li key={p.place_id}><strong>{p.name}</strong> <span className="muted">{p.category} · a {p.distance_meters} m</span></li>
              ))}
            </ol>
      )}
    </section>
  )
}

function PlaceForm({ place, categories, onDone, onCancel }) {
  const { run, busy, notice } = useAction()
  const isNew = !place.place_id

  function submit(e) {
    e.preventDefault()
    const form = Object.fromEntries(new FormData(e.currentTarget))
    const body = {
      ...form,
      category_id: Number(form.category_id),
      latitude: Number(form.latitude),
      longitude: Number(form.longitude),
      geofence_meters: Number(form.geofence_meters),
      is_active: form.is_active === 'on',
    }
    run(() => isNew
      ? api('/places', { method: 'POST', body })
      : api(`/places/${place.place_id}`, { method: 'PUT', body })).then(r => r && onDone())
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h3>{isNew ? 'Nuevo lugar' : `Editar ${place.name}`}</h3>
      <div className="row">
        <label>Nombre<input name="name" defaultValue={place.name} required /></label>
        <label>Categoría
          <select name="category_id" defaultValue={place.category_id ?? categories[0]?.category_id}>
            {categories.map(c => <option key={c.category_id} value={c.category_id}>{c.name}</option>)}
          </select>
        </label>
      </div>
      <label>Descripción<input name="description" defaultValue={place.description ?? ''} /></label>
      <div className="row">
        <label>Latitud<input name="latitude" type="number" step="any" defaultValue={place.latitude ?? UNINORTE.lat} required /></label>
        <label>Longitud<input name="longitude" type="number" step="any" defaultValue={place.longitude ?? UNINORTE.lng} required /></label>
        <label>Radio (m)<input name="geofence_meters" type="number" defaultValue={place.geofence_meters ?? 100} required /></label>
      </div>
      <label className="check"><input name="is_active" type="checkbox" defaultChecked={place.is_active ?? true} /> Activo</label>
      <Notice notice={notice} />
      <div className="actions">
        <button className="primary" disabled={busy}>Guardar</button>
        <button type="button" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  )
}
