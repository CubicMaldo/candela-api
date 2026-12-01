import { useCallback, useMemo, useState } from 'react'
import { api, Async, Notice, timeAgo, useAction, useData } from '../ui.jsx'
import { PlaceMap, isLive } from '../brand.jsx'
import { navigate } from '../router.jsx'

const UNINORTE = { lat: 11.0195, lng: -74.8505 }

const openPlace = id => navigate(id ? `/usuario/mapa/${id}` : '/usuario/mapa', { replace: true })

export default function Places({ user, params, onUserChange }) {
  const [data, reload] = useData(() => Promise.all([api(`/places?user_id=${user.user_id}`), api('/categories')]))
  return (
    <Async promise={data}>
      {([places, categories]) => (
        <PlacesView places={places} categories={categories} user={user} placeId={Number(params.placeId) || null} reload={reload} onUserChange={onUserChange} />
      )}
    </Async>
  )
}

function PlacesView({ places, categories, user, placeId, reload, onUserChange }) {
  const [category, setCategory] = useState('')
  const [editing, setEditing] = useState(null)
  const { run, notice } = useAction()
  const selectPlace = useCallback(p => openPlace(p.place_id), [])
  const visible = useMemo(() => places.filter(p => !category || p.category === category), [places, category])
  const live = places.filter(isLive)
  const selected = places.find(p => p.place_id === placeId) ?? live[0] ?? places[0]

  function remove(place) {
    if (!confirm(`¿Eliminar ${place.name}?`)) return
    run(() => api(`/places/${place.place_id}`, { method: 'DELETE' }), 'Lugar eliminado').then(r => {
      if (r === null) openPlace(null)
      reload()
    })
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h2>Mapa</h2>
          <p className="muted"><span className="dot" /> {live.length} lugares con check-ins en las últimas 24 horas</p>
        </div>
        <button className="btn" onClick={() => setEditing({})}>Nuevo lugar</button>
      </div>

      {editing && (
        <PlaceForm
          key={editing.place_id ?? 'new'}
          place={editing}
          categories={categories}
          onDone={() => { setEditing(null); reload() }}
          onCancel={() => setEditing(null)}
        />
      )}

      <div className="map-layout">
        <PlaceMap places={visible} onSelect={selectPlace} className="map-main" />
        {selected && (
          <PlaceSheet
            key={selected.place_id}
            place={selected}
            user={user}
            onCheckin={() => { reload(); onUserChange() }}
            onEdit={() => setEditing(selected)}
            onDelete={() => remove(selected)}
          />
        )}
      </div>

      <Notice notice={notice} />

      <div className="filters" role="group" aria-label="Filtrar por categoría">
        <button className={category === '' ? 'pill active' : 'pill'} onClick={() => setCategory('')}>Todo</button>
        {categories.map(c => (
          <button key={c.category_id} className={category === c.name ? 'pill active' : 'pill'} onClick={() => setCategory(c.name)}>
            {c.name}
          </button>
        ))}
      </div>

      <ul className="rows place-rows">
        {visible.map(p => (
          <li key={p.place_id}>
            <button className={p.place_id === selected?.place_id ? 'row-button selected' : 'row-button'} onClick={() => openPlace(p.place_id)}>
              <span className="row-name">{isLive(p) && <span className="dot" />}{p.name}</span>
              <span className="muted">{p.category}</span>
              <span className="muted">{p.total_checkins} check-ins</span>
              <span className="muted">{p.checked_in_today ? 'Hecho hoy' : `${p.base_points} pts`}</span>
            </button>
          </li>
        ))}
      </ul>

      <Nearby />
    </>
  )
}

function PlaceSheet({ place, user, onCheckin, onEdit, onDelete }) {
  const [open, setOpen] = useState(false)
  const { run, busy, notice } = useAction()
  const live = isLive(place)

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
    <aside className={place.is_active ? 'sheet' : 'sheet inactive'} aria-label={`Ficha de ${place.name}`}>
      <div>
        <h3>{place.name}</h3>
        <p className="muted">{place.category} · radio de {place.geofence_meters} m{!place.is_active && ' · inactivo'}</p>
      </div>
      {place.description && <p>{place.description}</p>}
      <dl className="sheet-stats">
        <div><dt>Check-ins</dt><dd>{place.total_checkins}</dd></div>
        <div><dt>Visitantes</dt><dd>{place.unique_visitors}</dd></div>
        <div><dt>Puntos base</dt><dd>{place.base_points}</dd></div>
      </dl>
      <p className={live ? 'live-line' : 'muted'}>
        {place.last_checkin_at ? `${live ? 'Prendido · ' : ''}último check-in ${timeAgo(place.last_checkin_at)}` : 'Nadie ha hecho check-in todavía'}
      </p>
      {place.checked_in_today && <p className="done-today">Ya hiciste check-in aquí hoy</p>}
      {!place.checked_in_today && place.is_active && !open && (
        <button className="btn live" onClick={() => setOpen(true)}>Hacer check-in aquí</button>
      )}
      {open && (
        <form className="checkin" onSubmit={checkin}>
          <p className="hint">Tu ubicación. Cámbiala para simular que estás lejos del lugar.</p>
          <div className="row">
            <label>Latitud<input name="latitude" type="number" step="any" defaultValue={place.latitude} required /></label>
            <label>Longitud<input name="longitude" type="number" step="any" defaultValue={place.longitude} required /></label>
          </div>
          <div className="actions">
            <button className="btn live" disabled={busy}>Confirmar check-in</button>
            <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Cancelar</button>
          </div>
        </form>
      )}
      <Notice notice={notice} />
      <div className="sheet-admin">
        <button className="link" onClick={onEdit}>Editar lugar</button>
        <button className="link danger" onClick={onDelete}>Eliminar</button>
      </div>
    </aside>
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
    <section className="section">
      <h3>Lugares cerca de un punto <span className="muted small">fn_nearby_places</span></h3>
      <form className="row" onSubmit={search} key={`${coords.lat},${coords.lng}`}>
        <label>Latitud<input name="lat" type="number" step="any" defaultValue={coords.lat} required /></label>
        <label>Longitud<input name="lng" type="number" step="any" defaultValue={coords.lng} required /></label>
        <label>Radio (m)<input name="radius" type="number" min="100" step="100" defaultValue="3000" required /></label>
        <button className="btn" disabled={busy}>Buscar</button>
        <button type="button" className="btn ghost" onClick={locate}>Usar mi GPS</button>
      </form>
      <Notice notice={notice} />
      {result && (
        result.length === 0
          ? <p className="muted">No hay lugares en ese radio.</p>
          : <ul className="rows">
              {result.map(p => (
                <li key={p.place_id} className="row-static">
                  <span className="row-name">{p.name}</span>
                  <span className="muted">{p.category}</span>
                  <span className="muted">a {p.distance_meters} m</span>
                </li>
              ))}
            </ul>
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
        <button className="btn primary" disabled={busy}>Guardar</button>
        <button type="button" className="btn ghost" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  )
}
