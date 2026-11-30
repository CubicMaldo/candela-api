CREATE OR REPLACE PROCEDURE sp_register_checkin(
    p_user_id INT,
    p_place_id INT,
    p_lat DOUBLE PRECISION,
    p_lng DOUBLE PRECISION,
    INOUT p_checkin_id INT DEFAULT NULL,
    INOUT p_points INT DEFAULT NULL
)
LANGUAGE plpgsql AS $$
DECLARE
    v_place     places%ROWTYPE;
    v_base      INT;
    v_distance  DOUBLE PRECISION;
    v_first     BOOLEAN;
    v_plan_id   INT;
BEGIN
    SELECT * INTO v_place FROM places WHERE place_id = p_place_id AND is_active;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'El lugar % no existe o está inactivo', p_place_id USING ERRCODE = 'P0002';
    END IF;

    v_distance := fn_distance_meters(p_lat, p_lng, v_place.latitude, v_place.longitude);
    IF v_distance > v_place.geofence_meters THEN
        RAISE EXCEPTION 'Estás a % m de %; el radio permitido es % m',
            round(v_distance), v_place.name, v_place.geofence_meters;
    END IF;

    v_first := NOT EXISTS (
        SELECT 1 FROM check_ins
        WHERE user_id = p_user_id
          AND (checked_in_at AT TIME ZONE 'America/Bogota')::date = (NOW() AT TIME ZONE 'America/Bogota')::date
    );

    BEGIN
        INSERT INTO check_ins (user_id, place_id, latitude, longitude)
        VALUES (p_user_id, p_place_id, p_lat, p_lng)
        RETURNING checkin_id INTO p_checkin_id;

        SELECT base_points INTO v_base FROM categories WHERE category_id = v_place.category_id;
        INSERT INTO point_transactions (user_id, points, reason, checkin_id)
        VALUES (p_user_id, v_base, 'CHECKIN', p_checkin_id);
        p_points := v_base;

        IF v_first THEN
            INSERT INTO point_transactions (user_id, points, reason, checkin_id)
            VALUES (p_user_id, 10, 'FIRST_OF_DAY', p_checkin_id);
            p_points := p_points + 10;
        END IF;

        FOR v_plan_id IN
            SELECT pp.plan_id
            FROM plan_participants pp
            JOIN plans pl ON pl.plan_id = pp.plan_id
            WHERE pp.user_id = p_user_id
              AND pp.status = 'JOINED'
              AND pl.place_id = p_place_id
              AND pl.status IN ('PENDING', 'ACCEPTED')
              AND pl.deadline_at > NOW()
        LOOP
            UPDATE plan_participants
            SET status = 'COMPLETED', responded_at = NOW()
            WHERE plan_id = v_plan_id AND user_id = p_user_id;

            INSERT INTO point_transactions (user_id, points, reason, checkin_id, plan_id)
            VALUES (p_user_id, 50, 'PLAN_COMPLETED', p_checkin_id, v_plan_id);
            p_points := p_points + 50;
        END LOOP;
    EXCEPTION
        WHEN unique_violation THEN
            RAISE EXCEPTION 'Ya hiciste check-in en % hoy', v_place.name USING ERRCODE = 'unique_violation';
        WHEN foreign_key_violation THEN
            RAISE EXCEPTION 'El usuario % no existe', p_user_id USING ERRCODE = 'P0002';
    END;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_create_plan(
    p_creator_id INT,
    p_place_id INT,
    p_guest_ids INT[],
    p_message VARCHAR,
    p_deadline_hours INT,
    INOUT p_plan_id INT DEFAULT NULL
)
LANGUAGE plpgsql AS $$
DECLARE
    v_guest INT;
BEGIN
    IF p_deadline_hours NOT IN (24, 48, 72) THEN
        RAISE EXCEPTION 'El plazo debe ser de 24, 48 o 72 horas';
    END IF;
    IF COALESCE(array_length(p_guest_ids, 1), 0) = 0 THEN
        RAISE EXCEPTION 'Invita al menos a un amigo';
    END IF;

    BEGIN
        INSERT INTO plans (creator_id, place_id, message, deadline_at)
        VALUES (p_creator_id, p_place_id, p_message, NOW() + make_interval(hours => p_deadline_hours))
        RETURNING plan_id INTO p_plan_id;

        INSERT INTO plan_participants (plan_id, user_id, role, status, responded_at)
        VALUES (p_plan_id, p_creator_id, 'CREATOR', 'JOINED', NOW());

        FOREACH v_guest IN ARRAY p_guest_ids LOOP
            IF NOT EXISTS (
                SELECT 1 FROM friendships
                WHERE status = 'ACCEPTED'
                  AND LEAST(requester_id, addressee_id) = LEAST(p_creator_id, v_guest)
                  AND GREATEST(requester_id, addressee_id) = GREATEST(p_creator_id, v_guest)
            ) THEN
                RAISE EXCEPTION 'El usuario % no es tu amigo: se revirtió la creación del plan', v_guest;
            END IF;

            INSERT INTO plan_participants (plan_id, user_id, role, status)
            VALUES (p_plan_id, v_guest, 'GUEST', 'INVITED');
        END LOOP;
    EXCEPTION
        WHEN foreign_key_violation THEN
            RAISE EXCEPTION 'El lugar o el usuario no existe: se revirtió la creación del plan' USING ERRCODE = 'P0002';
        WHEN unique_violation THEN
            RAISE EXCEPTION 'Un invitado aparece repetido: se revirtió la creación del plan' USING ERRCODE = 'unique_violation';
    END;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_respond_plan(p_plan_id INT, p_user_id INT, p_accept BOOLEAN)
LANGUAGE plpgsql AS $$
DECLARE
    v_status    VARCHAR;
    v_deadline  TIMESTAMPTZ;
BEGIN
    SELECT pp.status, pl.deadline_at INTO v_status, v_deadline
    FROM plan_participants pp
    JOIN plans pl ON pl.plan_id = pp.plan_id
    WHERE pp.plan_id = p_plan_id AND pp.user_id = p_user_id
    FOR UPDATE OF pp;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No estás invitado al plan %', p_plan_id USING ERRCODE = 'P0002';
    END IF;
    IF v_status <> 'INVITED' THEN
        RAISE EXCEPTION 'Ya respondiste este plan (estado actual: %)', v_status;
    END IF;
    IF v_deadline < NOW() THEN
        RAISE EXCEPTION 'El plan % ya venció', p_plan_id;
    END IF;

    UPDATE plan_participants
    SET status = CASE WHEN p_accept THEN 'JOINED' ELSE 'DECLINED' END,
        responded_at = NOW()
    WHERE plan_id = p_plan_id AND user_id = p_user_id;
END;
$$;

COMMENT ON PROCEDURE sp_register_checkin(INT, INT, DOUBLE PRECISION, DOUBLE PRECISION, INT, INT)
    IS 'Valida la geocerca, registra el check-in, otorga puntos (base + primer check-in del día) y completa planes. Todo en un bloque atómico: si algo falla se revierte completo.';
COMMENT ON PROCEDURE sp_create_plan(INT, INT, INT[], VARCHAR, INT, INT)
    IS 'Crea un plan con su creador e invitados en una sola transacción. Si un invitado no es amigo del creador, se revierte todo.';
COMMENT ON PROCEDURE sp_respond_plan(INT, INT, BOOLEAN)
    IS 'Acepta o rechaza una invitación validando estado y plazo. Bloquea la fila (FOR UPDATE) para evitar respuestas concurrentes.';
