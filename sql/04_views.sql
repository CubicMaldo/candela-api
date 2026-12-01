CREATE OR REPLACE VIEW vw_checkin_feed AS
SELECT ci.checkin_id,
       ci.checked_in_at,
       u.user_id,
       u.username,
       u.full_name,
       p.place_id,
       p.name AS place_name,
       c.name AS category,
       round(fn_distance_meters(ci.latitude, ci.longitude, p.latitude, p.longitude))::INT AS distance_meters,
       COALESCE(SUM(pt.points), 0)::INT AS points_awarded
FROM check_ins ci
JOIN users u       ON u.user_id = ci.user_id
JOIN places p      ON p.place_id = ci.place_id
JOIN categories c  ON c.category_id = p.category_id
LEFT JOIN point_transactions pt ON pt.checkin_id = ci.checkin_id
GROUP BY ci.checkin_id, u.user_id, p.place_id, c.category_id;

CREATE OR REPLACE VIEW vw_user_ranking AS
SELECT RANK() OVER (PARTITION BY u.is_admin ORDER BY u.points_total DESC)::INT AS position,
       u.user_id,
       u.username,
       u.full_name,
       u.email,
       u.birth_date,
       u.is_admin,
       u.points_total,
       fn_badge_level(u.points_total) AS badge_level,
       COUNT(ci.checkin_id)::INT AS total_checkins,
       COUNT(DISTINCT ci.place_id)::INT AS places_visited,
       u.created_at
FROM users u
LEFT JOIN check_ins ci ON ci.user_id = u.user_id
GROUP BY u.user_id;

CREATE OR REPLACE VIEW vw_place_stats AS
SELECT p.place_id,
       p.name,
       p.description,
       c.category_id,
       c.name AS category,
       c.base_points,
       p.latitude,
       p.longitude,
       p.geofence_meters,
       p.is_active,
       COUNT(ci.checkin_id)::INT AS total_checkins,
       COUNT(DISTINCT ci.user_id)::INT AS unique_visitors,
       MAX(ci.checked_in_at) AS last_checkin_at
FROM places p
JOIN categories c ON c.category_id = p.category_id
LEFT JOIN check_ins ci ON ci.place_id = p.place_id
GROUP BY p.place_id, c.category_id;

CREATE OR REPLACE VIEW vw_plan_details AS
SELECT pl.plan_id,
       pl.message,
       CASE WHEN pl.status IN ('PENDING', 'ACCEPTED') AND pl.deadline_at < NOW()
            THEN 'EXPIRED' ELSE pl.status END AS status,
       pl.deadline_at,
       pl.created_at,
       pl.creator_id,
       cu.username AS creator_username,
       p.place_id,
       p.name AS place_name,
       json_agg(json_build_object(
           'user_id', u.user_id,
           'username', u.username,
           'role', pp.role,
           'status', pp.status
       ) ORDER BY pp.role, u.username) AS participants
FROM plans pl
JOIN users cu             ON cu.user_id = pl.creator_id
JOIN places p             ON p.place_id = pl.place_id
JOIN plan_participants pp ON pp.plan_id = pl.plan_id
JOIN users u              ON u.user_id = pp.user_id
GROUP BY pl.plan_id, cu.user_id, p.place_id;

CREATE OR REPLACE VIEW vw_audit_trail AS
SELECT a.audit_id,
       a.changed_at,
       a.table_name,
       a.operation,
       a.record_id,
       COALESCE(a.new_data ->> 'name', a.new_data ->> 'username',
                a.old_data ->> 'name', a.old_data ->> 'username') AS record_label,
       a.db_user,
       CASE WHEN a.operation = 'UPDATE' THEN (
           SELECT COALESCE(json_agg(json_build_object(
                      'field', k,
                      'before', a.old_data -> k,
                      'after', a.new_data -> k
                  ) ORDER BY k), '[]'::json)
           FROM jsonb_object_keys(a.new_data) AS k
           WHERE k <> 'updated_at' AND (a.old_data -> k) IS DISTINCT FROM (a.new_data -> k)
       ) END AS changes,
       a.old_data,
       a.new_data
FROM audit_log a;

COMMENT ON VIEW vw_audit_trail  IS 'Bitácora legible para el administrador: nombre del registro afectado y solo los campos que cambiaron en cada UPDATE.';
COMMENT ON VIEW vw_checkin_feed IS 'Feed de actividad: une check_ins, users, places, categories y point_transactions (5 tablas).';
COMMENT ON VIEW vw_user_ranking IS 'Ranking global con insignia calculada (fn_badge_level) y estadísticas de visitas. Usa la función de ventana RANK().';
COMMENT ON VIEW vw_place_stats  IS 'Lugares con su categoría y métricas de popularidad (check-ins, visitantes únicos, última visita).';
COMMENT ON VIEW vw_plan_details IS 'Planes con creador, lugar y la lista de participantes en JSON. Calcula el estado EXPIRED al vuelo.';
