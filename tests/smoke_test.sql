BEGIN;

DO $$
DECLARE
    v_ana      INT := (SELECT user_id FROM users WHERE username = 'ana_uninorte');
    v_valen    INT := (SELECT user_id FROM users WHERE username = 'valen_curramba');
    v_dani     INT := (SELECT user_id FROM users WHERE username = 'dani_nocturno');
    v_place    places%ROWTYPE;
    v_before   INT;
    v_checkin  INT;
    v_id       INT;
    v_pts      INT;
BEGIN
    ASSERT fn_authenticate('ana_uninorte', 'candela123') = v_ana, 'login válido falló';
    ASSERT fn_authenticate('ana_uninorte', 'incorrecta') IS NULL, 'login inválido fue aceptado';
    ASSERT fn_badge_level(150) = 'Callejero' AND fn_badge_level(149) = 'Nuevo en la vuelta', 'umbral de insignia';
    ASSERT abs(fn_distance_meters(11.0195, -74.8505, 11.0190, -74.8280) - 2456) < 5, 'distancia Haversine';

    SELECT * INTO v_place FROM places WHERE name = 'Gran Malecón del Río';
    SELECT points_total INTO v_before FROM users WHERE user_id = v_ana;

    CALL sp_register_checkin(v_ana, v_place.place_id, v_place.latitude, v_place.longitude, v_checkin, v_pts);
    ASSERT v_pts = 20 + 10 + 50, format('se esperaban 80 puntos (base + primer check-in + plan), hubo %s', v_pts);
    ASSERT (SELECT points_total FROM users WHERE user_id = v_ana) = v_before + v_pts, 'trigger de puntos no sumó';
    ASSERT (SELECT pp.status FROM plan_participants pp JOIN plans pl USING (plan_id)
            WHERE pp.user_id = v_ana AND pl.place_id = v_place.place_id) = 'COMPLETED', 'el plan no se completó';

    BEGIN
        CALL sp_register_checkin(v_ana, v_place.place_id, v_place.latitude, v_place.longitude, v_id, v_pts);
        RAISE EXCEPTION 'se aceptó un check-in duplicado';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;

    BEGIN
        CALL sp_register_checkin(v_ana, v_place.place_id, v_place.latitude + 0.05, v_place.longitude, v_id, v_pts);
        RAISE EXCEPTION 'se aceptó un check-in lejano';
    EXCEPTION WHEN raise_exception THEN
        ASSERT SQLERRM LIKE 'Estás a %', SQLERRM;
    END;

    BEGIN
        CALL sp_create_plan(v_ana, v_place.place_id, ARRAY[v_valen, v_dani], 'prueba', 24, v_id);
        RAISE EXCEPTION 'se aceptó un plan con un invitado que no es amigo';
    EXCEPTION WHEN raise_exception THEN
        ASSERT SQLERRM LIKE '%no es tu amigo%', SQLERRM;
    END;

    UPDATE places SET geofence_meters = 160 WHERE place_id = v_place.place_id;
    ASSERT EXISTS (
        SELECT 1 FROM audit_log
        WHERE table_name = 'places' AND operation = 'UPDATE' AND record_id = v_place.place_id::TEXT
          AND (old_data ->> 'geofence_meters')::INT = 150 AND (new_data ->> 'geofence_meters')::INT = 160
    ), 'la auditoría no registró el UPDATE';

    DELETE FROM check_ins WHERE checkin_id = v_checkin;
    ASSERT (SELECT points_total FROM users WHERE user_id = v_ana) = v_before, 'borrar el check-in no revirtió los puntos';

    RAISE NOTICE 'OK: funciones, procedimientos, vistas y triggers verificados';
END;
$$;

ROLLBACK;
