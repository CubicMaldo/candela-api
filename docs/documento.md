# Candela — Documento del proyecto

Universidad del Norte · Bases de Datos · Proyecto Final

## 1. Descripción del problema

Los estudiantes de Barranquilla no tienen una forma sencilla de descubrir lugares nuevos ni un incentivo para salir con sus amigos. Candela propone un juego urbano: el usuario hace **check-in** solo cuando está físicamente dentro del radio (geocerca) de un lugar, gana **puntos** según el tipo de lugar, sube de **insignia**, compite en un **ranking** y crea **planes** (retos con plazo de 24, 48 o 72 horas) para ir con amigos.

**Alcance:** gestión de usuarios, lugares y categorías; amistades; check-ins validados por ubicación; libro de puntos; planes con participantes; ranking y auditoría. Toda regla que protege la integridad de los datos (geocerca, un check-in por lugar al día, solo invitar amigos, cálculo de puntos y estados) se implementa en PostgreSQL.

## 2. Modelo entidad-relación

![Diagrama ER](diagrama_er.png)

**Relaciones principales**

- `categories` 1:N `places`: cada lugar pertenece a una categoría que define los puntos base.
- `users` 1:N `check_ins` N:1 `places`: un check-in es la visita de un usuario a un lugar.
- `users` N:M `plans` mediante `plan_participants`, con el rol (`CREATOR`/`GUEST`) y el estado de cada participante.
- `users` N:M `users` mediante `friendships` (autorrelación). Un índice único sobre `(LEAST, GREATEST)` impide registrar la misma pareja dos veces.
- `point_transactions` registra cada punto ganado y se relaciona con el check-in o el plan que lo originó.
- `audit_log` no tiene FK: guarda referencias lógicas para conservar la historia aunque el registro se borre.

**Normalización**

- **1FN:** todos los atributos son atómicos; no hay listas en columnas (los participantes de un plan van en su propia tabla).
- **2FN:** las tablas con clave compuesta (`plan_participants`, `friendships`) solo tienen atributos que dependen de la clave completa.
- **3FN:** no hay dependencias transitivas. Los puntos base se movieron a `categories` (dependen de la categoría, no del lugar). La insignia no se guarda: se calcula con `fn_badge_level`. La distancia del check-in tampoco: se calcula en la vista con `fn_distance_meters`.
- **Desnormalización controlada:** `users.points_total` es la suma de `point_transactions`. Se guarda para que el ranking no recorra todo el libro de puntos, y un trigger garantiza que siempre coincida.

## 3. Diccionario de datos

**categories** — tipos de lugar

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| category_id | INT | PK, identity | Identificador |
| name | VARCHAR(30) | NOT NULL, UNIQUE | Nombre (Bar, Café…) |
| base_points | INT | NOT NULL, CHECK > 0 | Puntos por check-in |

**users** — usuarios

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| user_id | INT | PK, identity | Identificador |
| username | VARCHAR(30) | NOT NULL, UNIQUE, CHECK `^[a-z0-9_]{3,30}$` | Nombre de usuario |
| full_name | VARCHAR(100) | NOT NULL | Nombre completo |
| email | VARCHAR(255) | NOT NULL, UNIQUE, CHECK formato | Correo |
| password_hash | TEXT | NOT NULL | Hash bcrypt (pgcrypto) |
| birth_date | DATE | NOT NULL | Fecha de nacimiento |
| points_total | INT | NOT NULL, DEFAULT 0, CHECK ≥ 0 | Acumulado (lo mantiene un trigger) |
| created_at, updated_at | TIMESTAMPTZ | NOT NULL | Fechas de creación y modificación |

**places** — lugares

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| place_id | INT | PK, identity | Identificador |
| category_id | INT | FK → categories, NOT NULL | Categoría |
| name | VARCHAR(120) | NOT NULL | Nombre |
| description | TEXT | | Descripción |
| latitude, longitude | DOUBLE PRECISION | NOT NULL, CHECK rango válido | Coordenadas |
| geofence_meters | INT | NOT NULL, CHECK 20–300 | Radio permitido para el check-in |
| is_active | BOOLEAN | NOT NULL, DEFAULT TRUE | Si acepta check-ins |
| created_at, updated_at | TIMESTAMPTZ | NOT NULL | Fechas |

**check_ins** — visitas validadas

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| checkin_id | INT | PK, identity | Identificador |
| user_id | INT | FK → users ON DELETE CASCADE | Quién |
| place_id | INT | FK → places ON DELETE RESTRICT | Dónde (no se puede borrar un lugar con historia) |
| latitude, longitude | DOUBLE PRECISION | NOT NULL | Ubicación reportada |
| checked_in_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Cuándo |
| — | índice único | (user_id, place_id, fecha en America/Bogota) | Un check-in por lugar al día |

**point_transactions** — libro de puntos

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| tx_id | INT | PK, identity | Identificador |
| user_id | INT | FK → users ON DELETE CASCADE | Beneficiario |
| points | INT | NOT NULL, CHECK ≠ 0 | Puntos |
| reason | VARCHAR(20) | CHECK CHECKIN, FIRST_OF_DAY, PLAN_COMPLETED, BONUS | Motivo |
| checkin_id | INT | FK → check_ins ON DELETE CASCADE | Check-in que lo originó |
| plan_id | INT | FK → plans ON DELETE SET NULL | Plan que lo originó |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha |

**friendships** — amistades

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| requester_id | INT | PK, FK → users | Quien envía la solicitud |
| addressee_id | INT | PK, FK → users, CHECK ≠ requester | Quien la recibe |
| status | VARCHAR(10) | CHECK PENDING, ACCEPTED | Estado |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha |

**plans** — planes

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| plan_id | INT | PK, identity | Identificador |
| creator_id | INT | FK → users | Creador |
| place_id | INT | FK → places | Lugar del plan |
| message | VARCHAR(200) | | Mensaje |
| status | VARCHAR(10) | CHECK PENDING, ACCEPTED, COMPLETED, DECLINED | Estado (lo mantiene un trigger) |
| deadline_at | TIMESTAMPTZ | NOT NULL, CHECK > created_at | Plazo |
| created_at, updated_at | TIMESTAMPTZ | NOT NULL | Fechas |

**plan_participants** — participantes (N:M)

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| plan_id | INT | PK, FK → plans ON DELETE CASCADE | Plan |
| user_id | INT | PK, FK → users ON DELETE CASCADE | Participante |
| role | VARCHAR(10) | CHECK CREATOR, GUEST | Rol |
| status | VARCHAR(10) | CHECK INVITED, JOINED, DECLINED, COMPLETED | Estado |
| responded_at | TIMESTAMPTZ | | Fecha de respuesta |

**audit_log** — bitácora

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| audit_id | BIGINT | PK, identity | Identificador |
| table_name | VARCHAR(50) | NOT NULL | Tabla afectada |
| operation | VARCHAR(10) | CHECK INSERT, UPDATE, DELETE | Operación |
| record_id | TEXT | NOT NULL | Clave del registro |
| old_data, new_data | JSONB | | Antes y después |
| db_user | TEXT | DEFAULT current_user | Usuario de BD |
| changed_at | TIMESTAMPTZ | NOT NULL | Fecha |

## 4. Arquitectura

![Arquitectura](arquitectura.png)

- **db** (`postgres:16-alpine`): contiene el modelo y la lógica programable. Al crearse ejecuta `sql/01…06` desde `/docker-entrypoint-initdb.d`. Su puerto 5432 no se publica: solo es accesible dentro de la red `candela_net`.
- **app** (Go 1.26): API REST con `net/http` y el driver `pgx`. Se conecta usando `db` como host (`DATABASE_URL`). También sirve el frontend React ya compilado, así que el cliente solo habla con el puerto 8000.
- **db_data**: volumen persistente; los datos sobreviven a reinicios y recreaciones del contenedor.
- El `Dockerfile` es multi-etapa: compila el frontend con Node, compila la API con Go y copia ambos artefactos a una imagen Alpine mínima.

## 5. Justificación de la lógica programable

**Funciones**

| Nombre | Justificación |
|---|---|
| `fn_distance_meters(lat1, lng1, lat2, lng2)` | Fórmula de Haversine. Se reutiliza en el check-in, la búsqueda de cercanos y el feed; al ser `IMMUTABLE` PostgreSQL puede optimizar su uso. |
| `fn_badge_level(puntos)` | Centraliza los umbrales de insignia. Evita guardar la insignia como columna derivada (rompería la 3FN). |
| `fn_nearby_places(lat, lng, radio)` | Función que retorna una tabla. La API la consulta como si fuera una tabla (`SELECT * FROM fn_nearby_places(...)`). |
| `fn_authenticate(usuario, contraseña)` | La contraseña nunca sale de la BD en claro: se compara con `crypt()` contra el hash bcrypt. |

**Procedimientos almacenados**

| Nombre | Justificación y manejo de transacciones |
|---|---|
| `sp_register_checkin` | Valida que el lugar esté activo y que el usuario esté dentro de la geocerca; inserta el check-in, los puntos base, el bono del primer check-in del día y el bono de planes completados. Los pasos van en un bloque `BEGIN … EXCEPTION`: si cualquiera falla (por ejemplo, el índice único detecta un check-in repetido) se revierte todo y se lanza un mensaje claro. |
| `sp_create_plan` | Inserta el plan, el creador y cada invitado. Si un invitado no es amigo aceptado, lanza una excepción y **se revierte también lo que ya se había insertado** (atomicidad). |
| `sp_respond_plan` | Valida que el usuario esté invitado, que no haya respondido y que el plan no haya vencido. Usa `SELECT … FOR UPDATE` para que dos respuestas simultáneas no se pisen. |

**Vistas**

| Nombre | Justificación |
|---|---|
| `vw_checkin_feed` | Combina 5 tablas (check_ins, users, places, categories, point_transactions) para el feed. La API no repite los JOIN. |
| `vw_user_ranking` | Ranking con la función de ventana `RANK()`, insignia calculada y conteo de visitas. |
| `vw_place_stats` | Lugares con su categoría y métricas de popularidad (check-ins, visitantes únicos, última visita). |
| `vw_plan_details` | Planes con creador, lugar y participantes agregados en JSON; calcula el estado `EXPIRED` sin necesidad de un proceso programado. |

**Triggers**

| Nombre | Propósito |
|---|---|
| `trg_point_transactions_apply` | **Actualización automática:** al insertar o borrar un movimiento de puntos actualiza `users.points_total`. Si se borra un check-in, la cascada elimina sus puntos y el trigger los descuenta. |
| `trg_plan_participants_sync` | **Actualización automática:** recalcula el estado del plan (PENDING, ACCEPTED, COMPLETED, DECLINED) cada vez que un participante cambia de estado. |
| `trg_users_audit`, `trg_places_audit` | **Auditoría:** registran en `audit_log` el antes y después en JSONB de cada INSERT, UPDATE o DELETE, excluyendo el hash de la contraseña. |
| `trg_users_updated_at`, `trg_places_updated_at`, `trg_plans_updated_at` | Mantienen `updated_at` sin depender de la aplicación. |

Un solo check-in encadena la lógica: `sp_register_checkin` → INSERT en `point_transactions` → `trg_point_transactions_apply` actualiza `users` → `trg_users_audit` deja constancia; si completa un plan, `trg_plan_participants_sync` actualiza su estado.

## 6. Conclusiones

- Llevar las reglas a la BD garantiza que se cumplan sin importar qué cliente escriba los datos (API, consola SQL o futuros servicios).
- Los procedimientos con bloques de excepción permiten operaciones de varios pasos que se aplican completas o no se aplican.
- Los triggers eliminan código repetido en la API (acumulados, estados, auditoría) y evitan inconsistencias.
- Docker Compose permite que cualquier integrante levante el entorno completo con un solo comando y con los mismos datos de prueba.
