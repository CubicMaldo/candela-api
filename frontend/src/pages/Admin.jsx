import { startTransition, useState } from 'react'
import { api, Async, timeAgo } from '../ui.jsx'

const TABLES = [['', 'Todas'], ['users', 'Usuarios'], ['places', 'Lugares']]
const OPERATIONS = [['', 'Todas'], ['INSERT', 'Creados'], ['UPDATE', 'Modificados'], ['DELETE', 'Eliminados']]
const OP_LABELS = { INSERT: 'Creado', UPDATE: 'Modificado', DELETE: 'Eliminado' }
const TABLE_LABELS = { users: 'Usuario', places: 'Lugar' }

const dateFormat = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'America/Bogota' })

function load(userId, filters) {
  const params = new URLSearchParams({ user_id: userId, table: filters.table, operation: filters.operation })
  return api(`/audit?${params}`)
}

export default function Admin({ user }) {
  const [filters, setFilters] = useState({ table: '', operation: '' })
  const [rows, setRows] = useState(() => load(user.user_id, filters))

  function apply(next) {
    const merged = { ...filters, ...next }
    setFilters(merged)
    startTransition(() => setRows(load(user.user_id, merged)))
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h2>Auditoría</h2>
          <p className="muted">Cada cambio en usuarios y lugares, registrado por los triggers <code>trg_users_audit</code> y <code>trg_places_audit</code>. Fuente: <code>vw_audit_trail</code>.</p>
        </div>
        <button className="btn" onClick={() => apply({})}>Actualizar</button>
      </div>

      <div className="audit-filters">
        <div className="filters" role="group" aria-label="Filtrar por tabla">
          {TABLES.map(([value, label]) => (
            <button key={label} className={filters.table === value ? 'pill active' : 'pill'} onClick={() => apply({ table: value })}>{label}</button>
          ))}
        </div>
        <div className="filters" role="group" aria-label="Filtrar por operación">
          {OPERATIONS.map(([value, label]) => (
            <button key={label} className={filters.operation === value ? 'pill active' : 'pill'} onClick={() => apply({ operation: value })}>{label}</button>
          ))}
        </div>
      </div>

      <Async promise={rows}>
        {items => (
          <>
            <dl className="audit-summary">
              <div><dt>Registros</dt><dd>{items.length}</dd></div>
              {Object.entries(OP_LABELS).map(([op, label]) => (
                <div key={op}><dt>{label}s</dt><dd>{items.filter(i => i.operation === op).length}</dd></div>
              ))}
            </dl>
            {items.length === 0
              ? <p className="muted">Todavía no hay cambios registrados. Crea, edita o elimina un lugar, o edita un perfil, y pulsa Actualizar.</p>
              : <ul className="rows audit-list">{items.map(item => <AuditRow key={item.audit_id} item={item} />)}</ul>}
          </>
        )}
      </Async>
    </>
  )
}

function AuditRow({ item }) {
  return (
    <li>
      <details className="audit-entry">
        <summary>
          <span className="audit-when">
            <span>{dateFormat.format(new Date(item.changed_at))}</span>
            <span className="muted small">{timeAgo(item.changed_at)}</span>
          </span>
          <span className="audit-what">
            <span className={`chip chip-op-${item.operation.toLowerCase()}`}>{OP_LABELS[item.operation]}</span>
            <span>{TABLE_LABELS[item.table_name] ?? item.table_name} <strong>{item.record_label ?? `#${item.record_id}`}</strong></span>
            <span className="muted small">#{item.record_id}</span>
          </span>
          <span className="audit-changes">{summary(item)}</span>
        </summary>
        <div className="audit-detail">
          <Snapshot title="Antes" data={item.old_data} other={item.new_data} />
          <Snapshot title="Después" data={item.new_data} other={item.old_data} />
        </div>
      </details>
    </li>
  )
}

function summary(item) {
  if (item.operation === 'INSERT') return 'Registro creado'
  if (item.operation === 'DELETE') return 'Registro eliminado'
  if (!item.changes?.length) return 'Sin cambios visibles'
  return item.changes.map(c => (
    <span key={c.field} className="change">
      <code>{c.field}</code> {format(c.before)} <span aria-label="cambió a">→</span> <strong>{format(c.after)}</strong>
    </span>
  ))
}

function Snapshot({ title, data, other }) {
  return (
    <div className="snapshot">
      <p className="panel-title">{title}</p>
      {data ? (
        <dl>
          {Object.entries(data).map(([key, value]) => (
            <div key={key} className={other && JSON.stringify(other[key]) !== JSON.stringify(value) ? 'changed' : undefined}>
              <dt>{key}</dt>
              <dd>{format(value)}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="muted">No existía</p>}
    </div>
  )
}

function format(value) {
  if (value === null || value === undefined) return 'vacío'
  if (typeof value === 'boolean') return value ? 'sí' : 'no'
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) return dateFormat.format(new Date(value))
  return String(value)
}
