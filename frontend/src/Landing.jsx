import { useState } from 'react'
import { api, Async, timeAgo } from './ui.jsx'
import { Logo, PlaceMap, isLive } from './brand.jsx'

const KIND_LABELS = [
  ['FUNCTION', 'funciones'],
  ['PROCEDURE', 'procedimientos'],
  ['VIEW', 'vistas'],
  ['TRIGGER', 'triggers'],
]

export default function Landing({ onEnter, signedIn }) {
  const [data] = useState(() => Promise.all([api('/places'), api('/checkins'), api('/db/objects')]))

  return (
    <div className="landing">
      <header className="landing-nav wrap">
        <Logo />
        <nav aria-label="Secciones">
          <a href="#como-funciona">Cómo funciona</a>
          <a href="#base-de-datos">Base de datos</a>
        </nav>
        <button className="btn" onClick={onEnter}>{signedIn ? 'Ir a mi mapa' : 'Entrar'}</button>
      </header>

      <Async promise={data}>
        {([places, checkins, objects]) => {
          const live = places.filter(isLive)
          return (
            <main>
              <section className="hero wrap" data-enter>
                <div className="hero-copy">
                  <p className="eyebrow"><span className="dot" /> {live.length} lugares prendidos en las últimas 24 horas</p>
                  <h1>El mapa de lo que está prendido en Barranquilla</h1>
                  <p className="lead">
                    Haces check-in cuando estás en el lugar, sumas puntos y armas planes con tus amigos.
                    {` ${places.length}`} lugares, de La Troja al Estadio Metropolitano.
                  </p>
                  <div className="actions">
                    <button className="btn primary" onClick={onEnter}>Entrar a Candela</button>
                    <a className="btn ghost" href="#como-funciona">Ver cómo funciona</a>
                  </div>
                </div>
                <div className="app-frame">
                  <PlaceMap places={places} interactive={false} className="map-hero" />
                  <div className="frame-bar">
                    <span>Prendido ahora</span>
                    <strong>{live.reduce((n, p) => n + p.total_checkins, 0)} check-ins en {live.length} lugares</strong>
                  </div>
                </div>
              </section>

              <section id="como-funciona" className="band wrap">
                <div className="band-copy">
                  <h2>Cómo funciona un check-in</h2>
                  <ol className="steps">
                    <li>
                      <strong>Llegas al lugar</strong>
                      <span>La base de datos calcula tu distancia y solo acepta el check-in si estás dentro del radio del lugar, de 20 a 300 metros.</span>
                    </li>
                    <li>
                      <strong>Sumas puntos</strong>
                      <span>Cada categoría da sus puntos base, 10 más por el primero del día y 50 si completas un plan. Con los puntos subes de insignia.</span>
                    </li>
                    <li>
                      <strong>Armas planes</strong>
                      <span>Invitas a tus amigos a un lugar con un plazo de 24, 48 o 72 horas. Se completa cuando hacen check-in allá.</span>
                    </li>
                  </ol>
                </div>
                <div className="panel feed-panel">
                  <p className="panel-title">Últimos check-ins</p>
                  <ul className="rows">
                    {checkins.slice(0, 6).map(c => (
                      <li key={c.checkin_id}>
                        <span><strong>@{c.username}</strong> en {c.place_name}</span>
                        <span className="muted small">{timeAgo(c.checked_in_at)}</span>
                        <span className="points">+{c.points_awarded}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>

              <section id="base-de-datos" className="band night wrap">
                <div className="band-copy">
                  <h2>Las reglas viven en PostgreSQL</h2>
                  <p className="lead">
                    La API en Go solo traduce HTTP a SQL. La geocerca, los puntos, el estado de los planes y la auditoría
                    los resuelven funciones, procedimientos, vistas y triggers dentro de la base de datos.
                  </p>
                  <dl className="figures">
                    <div><dt>tablas</dt><dd>9</dd></div>
                    {KIND_LABELS.map(([kind, label]) => (
                      <div key={kind}><dt>{label}</dt><dd>{objects.filter(o => o.kind === kind).length}</dd></div>
                    ))}
                  </dl>
                </div>
                <div className="panel code-panel">
                  <p className="panel-title">sp_register_checkin</p>
                  <pre>{`v_distance := fn_distance_meters(
    p_lat, p_lng,
    v_place.latitude, v_place.longitude);

IF v_distance > v_place.geofence_meters THEN
  RAISE EXCEPTION
    'Estás a % m de %', round(v_distance), v_place.name;
END IF;`}</pre>
                </div>
              </section>

              <section className="close wrap">
                <h2>Entra con una cuenta de prueba</h2>
                <p className="lead">Usuario <code>ana_uninorte</code>, contraseña <code>candela123</code>.</p>
                <button className="btn primary" onClick={onEnter}>Entrar a Candela</button>
              </section>
            </main>
          )
        }}
      </Async>

      <footer className="landing-footer wrap">
        <Logo />
        <span>Proyecto Final de Bases de Datos · Universidad del Norte · 2026</span>
        <span>Mapa © colaboradores de OpenStreetMap</span>
      </footer>
    </div>
  )
}
