INSERT INTO categories (name, base_points) VALUES
    ('Restaurante', 30),
    ('Café', 25),
    ('Bar', 40),
    ('Discoteca', 50),
    ('Parque', 20),
    ('Universidad', 15),
    ('Centro comercial', 15),
    ('Evento', 60);

INSERT INTO users (username, full_name, email, password_hash, birth_date)
SELECT v.username, v.full_name, v.email, crypt('candela123', gen_salt('bf', 8)), v.birth_date::date
FROM (VALUES
    (1, 'el_rey_del_parche', 'Sebastián Rojas',     'sebastian@candela.app', '1999-08-14'),
    (2, 'valen_curramba',    'Valentina Herrera',   'valentina@candela.app', '2001-02-18'),
    (3, 'andres_mendoza',    'Andrés Mendoza',      'andres@candela.app',    '2000-05-03'),
    (4, 'ana_uninorte',      'Ana Gómez',           'ana@candela.app',       '2003-11-22'),
    (5, 'caro_barrios',      'Carolina Barrios',    'carolina@candela.app',  '2002-07-09'),
    (6, 'juanpa_bq',         'Juan Pablo Ortiz',    'juanpa@candela.app',    '2001-12-01'),
    (7, 'mafe_salsa',        'María Fernanda Díaz', 'mafe@candela.app',      '2000-03-30'),
    (8, 'dani_nocturno',     'Daniel Pérez',        'daniel@candela.app',    '1998-09-15')
) AS v(n, username, full_name, email, birth_date)
ORDER BY v.n;

INSERT INTO users (username, full_name, email, password_hash, birth_date, is_admin)
VALUES ('admin', 'Administrador', 'admin@candela.app', crypt('admin123', gen_salt('bf', 8)), '1990-01-01', TRUE);

INSERT INTO places (category_id, name, description, latitude, longitude, geofence_meters)
SELECT c.category_id, v.name, v.description, v.lat, v.lng, v.geofence
FROM (VALUES
    ('Bar',              'La Troja',                        'Ícono de la salsa en Barranquilla.',            10.9982, -74.8075, 100),
    ('Bar',              'Bourbon St. Bar',                 'Bar de cócteles en Alto Prado.',                11.0065, -74.8115,  80),
    ('Bar',              'El Callejón Barrio Abajo',        'Bar de barrio con música en vivo.',             10.9925, -74.7865,  80),
    ('Discoteca',        'Díscolo Nightclub',               'Discoteca electrónica.',                        11.0118, -74.8235, 120),
    ('Discoteca',        'Frogg Club',                      'Rumba crossover hasta tarde.',                  11.0105, -74.8155, 120),
    ('Restaurante',      'Caimán del Río',                  'Mercado gastronómico frente al río.',           11.0125, -74.7890, 150),
    ('Restaurante',      'Narcobollo Tradición Costeña',    'Comida típica costeña.',                        11.0110, -74.8210,  80),
    ('Restaurante',      'Restaurante Cucayo',              'Cocina caribeña contemporánea.',                11.0040, -74.8100,  80),
    ('Café',             'Café San Alberto',                'Café de especialidad.',                         11.0035, -74.8090,  70),
    ('Café',             'Juan Valdez Alto Prado',          'Café para estudiar o reunirse.',                11.0070, -74.8120,  70),
    ('Parque',           'Gran Malecón del Río',            'Malecón sobre el río Magdalena.',               11.0080, -74.7850, 150),
    ('Parque',           'Plaza de la Paz',                 'Plaza principal del centro.',                   10.9895, -74.7930, 150),
    ('Parque',           'Parque Cultural del Caribe',      'Museo y espacio cultural.',                     10.9855, -74.7810, 120),
    ('Universidad',      'Universidad del Norte',           'Campus Uninorte, km 5 vía Puerto Colombia.',    11.0195, -74.8505, 200),
    ('Universidad',      'Universidad Simón Bolívar',       'Sede principal.',                               10.9995, -74.7950, 150),
    ('Centro comercial', 'C.C. Viva Barranquilla',          'Centro comercial en la Cra. 51B.',              11.0120, -74.8220, 150),
    ('Centro comercial', 'C.C. Buenavista',                 'Centro comercial en la Calle 98.',              11.0190, -74.8280, 150),
    ('Evento',           'Estadio Metropolitano',           'Partidos de la Selección y del Junior.',        10.9271, -74.8000, 250)
) AS v(category, name, description, lat, lng, geofence)
JOIN categories c ON c.name = v.category;

INSERT INTO friendships (requester_id, addressee_id, status)
SELECT r.user_id, a.user_id, v.status
FROM (VALUES
    ('ana_uninorte',      'valen_curramba', 'ACCEPTED'),
    ('caro_barrios',      'ana_uninorte',   'ACCEPTED'),
    ('ana_uninorte',      'juanpa_bq',      'ACCEPTED'),
    ('mafe_salsa',        'ana_uninorte',   'ACCEPTED'),
    ('el_rey_del_parche', 'valen_curramba', 'ACCEPTED'),
    ('andres_mendoza',    'dani_nocturno',  'ACCEPTED'),
    ('valen_curramba',    'mafe_salsa',     'ACCEPTED'),
    ('dani_nocturno',     'ana_uninorte',   'PENDING'),
    ('ana_uninorte',      'el_rey_del_parche', 'PENDING')
) AS v(requester, addressee, status)
JOIN users r ON r.username = v.requester
JOIN users a ON a.username = v.addressee;

INSERT INTO check_ins (user_id, place_id, latitude, longitude, checked_in_at)
SELECT u.user_id, p.place_id, p.latitude + 0.0002, p.longitude - 0.0002,
       (date_trunc('day', NOW() AT TIME ZONE 'America/Bogota')
         - make_interval(days => v.days_ago) + make_interval(hours => v.hour)) AT TIME ZONE 'America/Bogota'
FROM (VALUES
    ('el_rey_del_parche', 'La Troja', 1, 22), ('el_rey_del_parche', 'Díscolo Nightclub', 1, 23),
    ('el_rey_del_parche', 'Díscolo Nightclub', 2, 23), ('el_rey_del_parche', 'Frogg Club', 3, 23),
    ('el_rey_del_parche', 'Bourbon St. Bar', 4, 21), ('el_rey_del_parche', 'La Troja', 6, 22),
    ('el_rey_del_parche', 'Caimán del Río', 7, 13), ('el_rey_del_parche', 'Estadio Metropolitano', 9, 19),
    ('el_rey_del_parche', 'El Callejón Barrio Abajo', 10, 21), ('el_rey_del_parche', 'Díscolo Nightclub', 12, 23),
    ('el_rey_del_parche', 'Café San Alberto', 13, 9),
    ('valen_curramba', 'Juan Valdez Alto Prado', 1, 9), ('valen_curramba', 'Bourbon St. Bar', 2, 21),
    ('valen_curramba', 'Caimán del Río', 3, 13), ('valen_curramba', 'Díscolo Nightclub', 5, 23),
    ('valen_curramba', 'Gran Malecón del Río', 6, 17), ('valen_curramba', 'La Troja', 8, 22),
    ('valen_curramba', 'Plaza de la Paz', 10, 18), ('valen_curramba', 'C.C. Viva Barranquilla', 11, 15),
    ('andres_mendoza', 'Frogg Club', 1, 23), ('andres_mendoza', 'Narcobollo Tradición Costeña', 2, 12),
    ('andres_mendoza', 'El Callejón Barrio Abajo', 4, 21), ('andres_mendoza', 'Estadio Metropolitano', 9, 19),
    ('andres_mendoza', 'Restaurante Cucayo', 11, 13), ('andres_mendoza', 'Universidad Simón Bolívar', 12, 10),
    ('ana_uninorte', 'Universidad del Norte', 1, 8), ('ana_uninorte', 'Café San Alberto', 1, 16),
    ('ana_uninorte', 'Universidad del Norte', 2, 8), ('ana_uninorte', 'Gran Malecón del Río', 3, 18),
    ('ana_uninorte', 'Caimán del Río', 5, 13), ('ana_uninorte', 'Universidad del Norte', 6, 8),
    ('ana_uninorte', 'Parque Cultural del Caribe', 8, 16),
    ('caro_barrios', 'Universidad del Norte', 1, 9), ('caro_barrios', 'Juan Valdez Alto Prado', 2, 10),
    ('caro_barrios', 'C.C. Viva Barranquilla', 4, 16), ('caro_barrios', 'Plaza de la Paz', 7, 18),
    ('juanpa_bq', 'Universidad del Norte', 2, 9), ('juanpa_bq', 'C.C. Buenavista', 3, 17),
    ('juanpa_bq', 'Bourbon St. Bar', 5, 22), ('juanpa_bq', 'Estadio Metropolitano', 9, 19),
    ('mafe_salsa', 'La Troja', 1, 22), ('mafe_salsa', 'El Callejón Barrio Abajo', 3, 21),
    ('mafe_salsa', 'La Troja', 6, 22), ('mafe_salsa', 'Plaza de la Paz', 7, 18),
    ('mafe_salsa', 'Caimán del Río', 10, 13),
    ('dani_nocturno', 'Díscolo Nightclub', 1, 23), ('dani_nocturno', 'Frogg Club', 2, 1),
    ('dani_nocturno', 'Díscolo Nightclub', 4, 23), ('dani_nocturno', 'Bourbon St. Bar', 6, 22)
) AS v(username, place, days_ago, hour)
JOIN users u  ON u.username = v.username
JOIN places p ON p.name = v.place;

INSERT INTO point_transactions (user_id, points, reason, checkin_id, created_at)
SELECT ci.user_id, c.base_points, 'CHECKIN', ci.checkin_id, ci.checked_in_at
FROM check_ins ci
JOIN places p     ON p.place_id = ci.place_id
JOIN categories c ON c.category_id = p.category_id;

INSERT INTO point_transactions (user_id, points, reason, checkin_id, created_at)
SELECT user_id, 10, 'FIRST_OF_DAY', checkin_id, checked_in_at
FROM (
    SELECT ci.*, ROW_NUMBER() OVER (
        PARTITION BY ci.user_id, (ci.checked_in_at AT TIME ZONE 'America/Bogota')::date
        ORDER BY ci.checked_in_at
    ) AS n
    FROM check_ins ci
) first_of_day
WHERE n = 1;

INSERT INTO point_transactions (user_id, points, reason)
SELECT u.user_id, v.points, 'BONUS'
FROM (VALUES ('el_rey_del_parche', 5200), ('valen_curramba', 1400), ('andres_mendoza', 600))
     AS v(username, points)
JOIN users u ON u.username = v.username;

DO $$
DECLARE
    v_plan  INT;
    v_ana   INT := (SELECT user_id FROM users WHERE username = 'ana_uninorte');
    v_valen INT := (SELECT user_id FROM users WHERE username = 'valen_curramba');
    v_caro  INT := (SELECT user_id FROM users WHERE username = 'caro_barrios');
    v_mafe  INT := (SELECT user_id FROM users WHERE username = 'mafe_salsa');
    v_caiman  INT := (SELECT place_id FROM places WHERE name = 'Caimán del Río');
    v_malecon INT := (SELECT place_id FROM places WHERE name = 'Gran Malecón del Río');
    v_troja   INT := (SELECT place_id FROM places WHERE name = 'La Troja');
BEGIN
    CALL sp_create_plan(v_valen, v_caiman,
                        ARRAY[v_ana], 'Almuerzo en el Caimán del Río', 48, v_plan);

    v_plan := NULL;
    CALL sp_create_plan(v_ana, v_malecon,
                        ARRAY[v_caro, v_mafe], 'Atardecer en el Malecón', 72, v_plan);
    CALL sp_respond_plan(v_plan, v_caro, TRUE);

    v_plan := NULL;
    CALL sp_create_plan(v_mafe, v_troja,
                        ARRAY[v_valen], 'Salsa en La Troja', 24, v_plan);
    CALL sp_respond_plan(v_plan, v_valen, FALSE);
END;
$$;

TRUNCATE audit_log RESTART IDENTITY;
