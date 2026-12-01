import { api, Async, useData } from '../ui.jsx'

const KINDS = [
  ['FUNCTION', 'Funciones'],
  ['PROCEDURE', 'Procedimientos'],
  ['VIEW', 'Vistas'],
  ['TRIGGER', 'Triggers'],
  ['TRIGGER_FUNCTION', 'Funciones de trigger'],
]

export default function Database() {
  const [objects] = useData(() => api('/db/objects'))

  return (
    <>
      <div className="page-head">
        <h2>Base de datos</h2>
        <p className="muted">Objetos leídos en vivo desde el catálogo de PostgreSQL (pg_proc, pg_views, pg_trigger).</p>
      </div>
      <Async promise={objects}>
        {rows => KINDS.map(([kind, label]) => {
          const items = rows.filter(r => r.kind === kind)
          return (
            <section key={kind} className="card">
              <h3>{label} <span className="count">{items.length}</span></h3>
              {items.map(o => (
                <details key={o.name} className="object">
                  <summary><code>{o.name}</code> <span className="muted">{o.description}</span></summary>
                  <pre>{o.definition}</pre>
                </details>
              ))}
            </section>
          )
        })}
      </Async>
    </>
  )
}

