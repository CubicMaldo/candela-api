import { api, Async, timeAgo, useData } from '../ui.jsx'

const KINDS = [
  ['FUNCTION', 'Funciones'],
  ['PROCEDURE', 'Procedimientos'],
  ['VIEW', 'Vistas'],
  ['TRIGGER', 'Triggers'],
  ['TRIGGER_FUNCTION', 'Funciones de trigger'],
]

export default function Database() {
  const [objects] = useData(() => api('/db/objects'))
  const [audit, reloadAudit] = useData(() => api('/audit'))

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
      <section className="card">
        <div className="page-head">
          <h3>Auditoría <span className="muted small">audit_log · trg_fn_audit</span></h3>
          <button onClick={reloadAudit}>Actualizar</button>
        </div>
        <Async promise={audit}>
          {rows => rows.length === 0 ? <p className="muted">Sin cambios registrados. Crea, edita o elimina un lugar o usuario.</p> : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>#</th><th>Tabla</th><th>Operación</th><th>ID</th><th>Cambios</th><th>Cuándo</th></tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.audit_id}>
                      <td>{r.audit_id}</td>
                      <td><code>{r.table_name}</code></td>
                      <td><span className={`chip chip-op-${r.operation.toLowerCase()}`}>{r.operation}</span></td>
                      <td>{r.record_id}</td>
                      <td className="diff">{describe(r)}</td>
                      <td className="muted small">{timeAgo(r.changed_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Async>
      </section>
    </>
  )
}

function describe({ operation, old_data, new_data }) {
  if (operation === 'INSERT') return `Nuevo: ${new_data.name ?? new_data.username}`
  if (operation === 'DELETE') return `Eliminado: ${old_data.name ?? old_data.username}`
  return Object.keys(new_data)
    .filter(k => k !== 'updated_at' && JSON.stringify(old_data[k]) !== JSON.stringify(new_data[k]))
    .map(k => `${k}: ${old_data[k]} → ${new_data[k]}`)
    .join(' · ')
}
