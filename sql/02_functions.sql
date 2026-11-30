CREATE OR REPLACE FUNCTION fn_distance_meters(
    lat1 DOUBLE PRECISION, lng1 DOUBLE PRECISION,
    lat2 DOUBLE PRECISION, lng2 DOUBLE PRECISION
) RETURNS DOUBLE PRECISION
LANGUAGE sql IMMUTABLE STRICT AS $$
    SELECT 2 * 6371000 * asin(LEAST(1.0, sqrt(
        power(sin(radians(lat2 - lat1) / 2), 2) +
        cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
    )))
$$;

CREATE OR REPLACE FUNCTION fn_badge_level(p_points INT)
RETURNS VARCHAR
LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
        WHEN p_points >= 5000 THEN 'Leyenda'
        WHEN p_points >= 1500 THEN 'Teso'
        WHEN p_points >= 500  THEN 'Parroquiano'
        WHEN p_points >= 150  THEN 'Callejero'
        ELSE 'Nuevo en la vuelta'
    END
$$;

CREATE OR REPLACE FUNCTION fn_nearby_places(
    p_lat DOUBLE PRECISION, p_lng DOUBLE PRECISION, p_radius_m INT DEFAULT 3000
) RETURNS TABLE (
    place_id INT, name VARCHAR, category VARCHAR,
    latitude DOUBLE PRECISION, longitude DOUBLE PRECISION,
    geofence_meters INT, distance_meters INT
)
LANGUAGE sql STABLE AS $$
    SELECT p.place_id, p.name, c.name, p.latitude, p.longitude, p.geofence_meters,
           round(fn_distance_meters(p_lat, p_lng, p.latitude, p.longitude))::INT
    FROM places p
    JOIN categories c ON c.category_id = p.category_id
    WHERE p.is_active
      AND fn_distance_meters(p_lat, p_lng, p.latitude, p.longitude) <= p_radius_m
    ORDER BY 7
$$;

CREATE OR REPLACE FUNCTION fn_authenticate(p_username VARCHAR, p_password TEXT)
RETURNS INT
LANGUAGE sql STABLE AS $$
    SELECT user_id
    FROM users
    WHERE username = lower(p_username)
      AND password_hash = crypt(p_password, password_hash)
$$;

COMMENT ON FUNCTION fn_distance_meters(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION)
    IS 'Distancia en metros entre dos coordenadas (fórmula de Haversine). La usan el check-in, la búsqueda de cercanos y el feed.';
COMMENT ON FUNCTION fn_badge_level(INT)
    IS 'Traduce los puntos acumulados a la insignia del usuario. Evita guardar la insignia como columna derivada (3FN).';
COMMENT ON FUNCTION fn_nearby_places(DOUBLE PRECISION, DOUBLE PRECISION, INT)
    IS 'Función que retorna una tabla: lugares activos dentro de un radio, ordenados por distancia.';
COMMENT ON FUNCTION fn_authenticate(VARCHAR, TEXT)
    IS 'Valida usuario y contraseña contra el hash bcrypt (pgcrypto). Retorna el user_id o NULL.';
