CREATE OR REPLACE FUNCTION trg_fn_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_users_updated_at  BEFORE UPDATE ON users  FOR EACH ROW EXECUTE FUNCTION trg_fn_set_updated_at();
CREATE TRIGGER trg_places_updated_at BEFORE UPDATE ON places FOR EACH ROW EXECUTE FUNCTION trg_fn_set_updated_at();
CREATE TRIGGER trg_plans_updated_at  BEFORE UPDATE ON plans  FOR EACH ROW EXECUTE FUNCTION trg_fn_set_updated_at();


CREATE OR REPLACE FUNCTION trg_fn_apply_points()
RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE users SET points_total = points_total + NEW.points WHERE user_id = NEW.user_id;
    ELSE
        UPDATE users SET points_total = GREATEST(points_total - OLD.points, 0) WHERE user_id = OLD.user_id;
    END IF;
    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_point_transactions_apply
    AFTER INSERT OR DELETE ON point_transactions
    FOR EACH ROW EXECUTE FUNCTION trg_fn_apply_points();


CREATE OR REPLACE FUNCTION trg_fn_sync_plan_status()
RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
    v_status VARCHAR;
BEGIN
    SELECT CASE
             WHEN COUNT(*) FILTER (WHERE role = 'GUEST') > 0
              AND COUNT(*) FILTER (WHERE role = 'GUEST' AND status <> 'DECLINED') = 0 THEN 'DECLINED'
             WHEN COUNT(*) FILTER (WHERE status IN ('INVITED', 'JOINED')) = 0 THEN 'COMPLETED'
             WHEN COUNT(*) FILTER (WHERE role = 'GUEST' AND status IN ('JOINED', 'COMPLETED')) > 0 THEN 'ACCEPTED'
             ELSE 'PENDING'
           END
    INTO v_status
    FROM plan_participants
    WHERE plan_id = NEW.plan_id;

    UPDATE plans SET status = v_status
    WHERE plan_id = NEW.plan_id AND status IS DISTINCT FROM v_status;
    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_plan_participants_sync
    AFTER INSERT OR UPDATE OF status ON plan_participants
    FOR EACH ROW EXECUTE FUNCTION trg_fn_sync_plan_status();


CREATE OR REPLACE FUNCTION trg_fn_audit()
RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
    v_old JSONB := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) - 'password_hash' END;
    v_new JSONB := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) - 'password_hash' END;
BEGIN
    INSERT INTO audit_log (table_name, operation, record_id, old_data, new_data)
    VALUES (TG_TABLE_NAME, TG_OP, COALESCE(v_new, v_old) ->> TG_ARGV[0], v_old, v_new);
    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_users_audit
    AFTER INSERT OR UPDATE OR DELETE ON users
    FOR EACH ROW EXECUTE FUNCTION trg_fn_audit('user_id');

CREATE TRIGGER trg_places_audit
    AFTER INSERT OR UPDATE OR DELETE ON places
    FOR EACH ROW EXECUTE FUNCTION trg_fn_audit('place_id');


COMMENT ON FUNCTION trg_fn_set_updated_at()   IS 'Actualiza updated_at automáticamente en cada UPDATE.';
COMMENT ON FUNCTION trg_fn_apply_points()     IS 'Mantiene users.points_total sincronizado con point_transactions (suma al insertar, resta al borrar).';
COMMENT ON FUNCTION trg_fn_sync_plan_status() IS 'Recalcula el estado del plan cada vez que un participante acepta, rechaza o completa.';
COMMENT ON FUNCTION trg_fn_audit()            IS 'Guarda en audit_log el antes/después (JSONB) de cada cambio, sin exponer el hash de la contraseña.';

COMMENT ON TRIGGER trg_point_transactions_apply ON point_transactions IS 'Actualización automática del acumulado de puntos.';
COMMENT ON TRIGGER trg_plan_participants_sync   ON plan_participants  IS 'Actualización automática del estado del plan.';
COMMENT ON TRIGGER trg_users_audit              ON users              IS 'Auditoría de cambios en usuarios.';
COMMENT ON TRIGGER trg_places_audit             ON places             IS 'Auditoría de cambios en lugares.';
COMMENT ON TRIGGER trg_users_updated_at         ON users              IS 'Marca de tiempo de última modificación.';
COMMENT ON TRIGGER trg_places_updated_at        ON places             IS 'Marca de tiempo de última modificación.';
COMMENT ON TRIGGER trg_plans_updated_at         ON plans              IS 'Marca de tiempo de última modificación.';
