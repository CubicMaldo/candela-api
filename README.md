# Candela — Proyecto Final de Bases de Datos

Candela es una app para descubrir lugares de Barranquilla: los usuarios hacen **check-in** cuando están físicamente en un lugar (validado por geocerca), ganan **puntos**, suben de **insignia**, compiten en un **ranking** y crean **planes** con sus amigos.

La lógica de negocio vive en **PostgreSQL** (funciones, procedimientos, vistas y triggers). Una **API REST en Go** la expone y un **frontend React (Vite)** la consume. Todo se levanta con `docker compose`.

![Arquitectura](docs/arquitectura.png)

## Requisitos del enunciado

| Requisito | Mínimo | Entregado | Dónde |
|---|---|---|---|
| Tablas relacionadas y normalizadas (3FN) | 6 | 9 | [sql/01_schema.sql](sql/01_schema.sql), [docs/diagrama_er.png](docs/diagrama_er.png) |
| Funciones | 2 | 4 | [sql/02_functions.sql](sql/02_functions.sql) |
| Procedimientos con transacciones | 2 | 3 | [sql/03_procedures.sql](sql/03_procedures.sql) |
| Vistas (una multi-tabla) | 2 | 5 | [sql/04_views.sql](sql/04_views.sql) |
| Triggers con propósito | 2 | 7 (4 funciones de trigger) | [sql/05_triggers.sql](sql/05_triggers.sql) |
| Datos de prueba (seed) | sí | 8 usuarios + 1 admin, 18 lugares, 49 check-ins, 3 planes | [sql/06_seed.sql](sql/06_seed.sql) |
| Contenedor APP + contenedor BD + red + volumen | sí | `app`, `db`, `candela_net`, `db_data` | [docker-compose.yml](docker-compose.yml) |
| API REST con CRUD que usa la lógica de la BD | sí | 27 endpoints | [app/src](app/src) |
| Documento (problema, ER, diccionario, arquitectura, justificación) | sí | | [docs/documento.pdf](docs/documento.pdf) |

## Cómo levantar el proyecto

Requisito: Docker Desktop encendido.

```bash
docker compose up --build
```

Abrir **http://localhost:8000**. Usuarios de prueba (contraseña `candela123` para todos):

| Usuario | Para qué sirve en la demo |
|---|---|
| `admin` (contraseña `admin123`) | Administrador: ve la pestaña **Auditoría** con el historial de cambios |
| `ana_uninorte` | Usuario principal: tiene una invitación pendiente, una solicitud de amistad entrante y un plan aceptado en el Malecón |
| `caro_barrios` | Tiene 115 pts: un check-in en una discoteca la sube de insignia en vivo |
| `el_rey_del_parche` | Primer lugar del ranking |

La primera vez, PostgreSQL ejecuta en orden los scripts de `sql/` (esquema → funciones → procedimientos → vistas → triggers → seed). Los datos quedan en el volumen `db_data`, así que sobreviven a `docker compose down`.

| Acción | Comando |
|---|---|
| Detener | `docker compose down` |
| Reiniciar con datos de prueba limpios | `docker compose down -v` y luego `docker compose up --build` |
| Consola SQL | `docker compose exec db psql -U candela -d candela` |
| Prueba automática de la lógica de BD | `docker compose exec db psql -U candela -d candela -f /tests/smoke_test.sql` |
| Ver peticiones de la API | `docker compose logs -f app` |

La prueba automática ejecuta los procedimientos y verifica los triggers dentro de una transacción que se revierte al final, así que no altera los datos. Debe imprimir `OK: funciones, procedimientos, vistas y triggers verificados`.

## Objetos de la base de datos

| Tipo | Nombre | Qué hace |
|---|---|---|
| Función | `fn_distance_meters` | Distancia Haversine en metros entre dos coordenadas |
| Función | `fn_badge_level` | Insignia según puntos (Nuevo en la vuelta → Callejero → Parroquiano → Teso → Leyenda) |
| Función | `fn_nearby_places` | Retorna una tabla con los lugares dentro de un radio, ordenados por distancia |
| Función | `fn_authenticate` | Login: compara la contraseña con el hash bcrypt (pgcrypto) |
| Procedimiento | `sp_register_checkin` | Valida geocerca, registra el check-in, otorga puntos y completa planes, de forma atómica |
| Procedimiento | `sp_create_plan` | Crea plan + participantes; si un invitado no es amigo, revierte todo |
| Procedimiento | `sp_respond_plan` | Acepta/rechaza una invitación con bloqueo `FOR UPDATE` |
| Vista | `vw_checkin_feed` | Feed: une 5 tablas (check_ins, users, places, categories, point_transactions) |
| Vista | `vw_user_ranking` | Ranking con `RANK()`, insignia y estadísticas |
| Vista | `vw_place_stats` | Lugares con categoría y métricas de popularidad |
| Vista | `vw_plan_details` | Planes con participantes en JSON y estado `EXPIRED` calculado |
| Vista | `vw_audit_trail` | Auditoría legible: nombre del registro y solo los campos que cambiaron |
| Trigger | `trg_point_transactions_apply` | Mantiene `users.points_total` (suma al insertar, resta al borrar) |
| Trigger | `trg_plan_participants_sync` | Recalcula el estado del plan cuando un participante responde o completa |
| Trigger | `trg_users_audit`, `trg_places_audit` | Auditoría con antes/después en JSONB (sin el hash de la contraseña) |
| Trigger | `trg_*_updated_at` | Actualiza `updated_at` en users, places y plans |

La pestaña **Base de datos** del frontend lee estos objetos en vivo desde el catálogo de PostgreSQL. La cuenta `admin` tiene además la pestaña **Auditoría**, que muestra `vw_audit_trail` con filtros por tabla y operación.

## API REST

Base: `http://localhost:8000/api`. Todas las respuestas son JSON. Los errores de la BD (validaciones de procedimientos, `CHECK`, `UNIQUE`, `FOREIGN KEY`) se devuelven como `{"error": "..."}` con código 400, 404 o 409.

| Método | Ruta | Usa |
|---|---|---|
| GET | `/health` | Ping a la BD |
| POST | `/login` | `fn_authenticate` |
| GET | `/categories` | tabla `categories` |
| GET · POST | `/users` | `vw_user_ranking` · INSERT con `crypt()` |
| GET · PUT · DELETE | `/users/{id}` | `vw_user_ranking` · UPDATE · DELETE (cascada) |
| GET | `/users/{id}/friends` | `friendships` + `fn_badge_level` |
| POST · PUT | `/friendships` | solicitar · aceptar amistad |
| DELETE | `/friendships/{a}/{b}` | eliminar amistad |
| GET · POST | `/places` | `vw_place_stats` · INSERT (dispara auditoría) |
| GET | `/places/nearby?lat=&lng=&radius=` | `fn_nearby_places` |
| GET · PUT · DELETE | `/places/{id}` | `vw_place_stats` · UPDATE · DELETE (FK `RESTRICT` si tiene check-ins) |
| GET | `/checkins?user_id=` | `vw_checkin_feed` |
| POST | `/checkins` | `CALL sp_register_checkin` |
| DELETE | `/checkins/{id}` | cascada a `point_transactions` → trigger descuenta puntos |
| GET | `/plans?user_id=` | `vw_plan_details` |
| POST | `/plans` | `CALL sp_create_plan` |
| POST | `/plans/{id}/respond` | `CALL sp_respond_plan` → trigger de estado |
| DELETE | `/plans/{id}` | DELETE (cascada a participantes) |
| GET | `/audit?user_id=&table=&operation=` | `vw_audit_trail` (solo si `user_id` es admin; si no, 403) |
| GET | `/db/objects` | catálogo: `pg_proc`, `pg_views`, `pg_trigger` |

Ejemplo:

```bash
curl -X POST http://localhost:8000/api/checkins -H "Content-Type: application/json" \
  -d '{"user_id": 4, "place_id": 13, "latitude": 11.008, "longitude": -74.785}'
```

## Rutas del frontend

| Ruta | Pantalla | Acceso |
|---|---|---|
| `/` | Landing | Público |
| `/entrar` | Login y registro (`?next=` vuelve a la página pedida) | Público |
| `/usuario/mapa` y `/usuario/mapa/{place_id}` | Mapa con la ficha del lugar | Sesión iniciada |
| `/usuario/feed`, `/usuario/planes`, `/usuario/ranking`, `/usuario/perfil` | Secciones del usuario | Sesión iniciada |
| `/usuario/base-de-datos` | Objetos de la BD leídos del catálogo | Sesión iniciada |
| `/admin/auditoria` | Auditoría (`vw_audit_trail`) | Solo `admin` |

Sin sesión, cualquier ruta privada redirige a `/entrar`; un usuario normal que abre `/admin/...` vuelve a `/usuario/mapa`. El servidor Go responde `index.html` para toda ruta que no sea `/api/...` ni un archivo, así que recargar o abrir un enlace directo funciona.

## Guion sugerido para la sustentación

| Momento | Qué mostrar |
|---|---|
| 1. Problema y alcance (2 min) | Pantalla de login y pestaña Lugares |
| 2. Modelo de datos (3 min) | [docs/diagrama_er.png](docs/diagrama_er.png): 9 tablas, relación N:M `plan_participants`, catálogo `categories`, por qué la insignia no es columna (3FN) |
| 3. Arquitectura y contenedores (3 min) | [docs/arquitectura.png](docs/arquitectura.png), `docker-compose.yml`, `docker compose ps` |
| 4. Lógica programable (4 min) | Pestaña **Base de datos**: abrir cada objeto y leer su justificación |
| 5. Demo en vivo (4 min) | Ver abajo |
| 6. Conclusiones (2 min) | Qué se movió de la API a la BD y por qué |

Antes de presentar, reinicia los datos (`docker compose down -v` y `docker compose up --build`): las fechas del seed son relativas al momento de carga y los planes vencen en 24–72 horas.

Demo en vivo (con `ana_uninorte`):

1. **Lugares → Gran Malecón del Río → Check-in → Confirmar**: suma 80 pts (20 base + 10 primer check-in del día + 50 por completar el plan). Los puntos del encabezado cambian por el trigger.
2. La tarjeta queda marcada como *Hecho hoy*. Si se repite el check-in desde Postman o `curl`, la BD lo rechaza con 409 (índice único por usuario/lugar/día).
3. En otro lugar, cambiar la latitud a `11.05` y confirmar: `sp_register_checkin` lo rechaza por distancia.
4. **Planes → Nuevo plan**, invitar a un amigo y a `dani_nocturno` (no es amigo): el procedimiento revierte todo y el plan no se crea.
5. **Planes**: aceptar la invitación de Valentina → el trigger cambia el plan a *Aceptado*.
6. **Mapa → Editar lugar**, cambiar el radio y guardar. Luego entrar como `admin` → **Auditoría**: aparece el cambio con el antes y el después.
7. **Lugares → Eliminar** La Troja: la FK `ON DELETE RESTRICT` lo impide porque tiene check-ins.
8. **Perfil → Mis check-ins → Borrar**: el trigger descuenta los puntos.

## Desarrollo local del frontend

Con el stack corriendo (`docker compose up`):

```bash
cd frontend
npm install
npm run dev
```

Abrir http://localhost:5173 (Vite redirige `/api` al contenedor en el puerto 8000).

## Estructura

```
├── docker-compose.yml        # servicios app + db, red candela_net, volumen db_data
├── app/
│   ├── Dockerfile            # multi-etapa: build React → build Go → imagen alpine
│   ├── go.mod
│   └── src/                  # API REST (Go, net/http + pgx)
├── frontend/                 # React 19 + Vite
├── sql/                      # 01_schema … 06_seed (se ejecutan al crear la BD)
├── tests/smoke_test.sql      # prueba de funciones, procedimientos y triggers
└── docs/                     # diagrama ER, arquitectura y documento (PDF + fuente LaTeX)
```

## Simplificaciones respecto a la app original

Esta rama es una versión académica de la API de Candela. Se retiraron Redis, MinIO (fotos), PostGIS, JWT y Google Sign-In para que el foco quede en la base de datos. La API no maneja sesiones: el frontend envía el `user_id` del usuario que inició sesión, lo cual es suficiente para la demo pero no para producción.
