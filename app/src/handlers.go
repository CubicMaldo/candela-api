package main

import (
	"net/http"
	"strconv"
)

func health(w http.ResponseWriter, r *http.Request) {
	if err := db.Ping(r.Context()); err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "error", "db": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "db": "ok"})
}

func login(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if !decode(w, r, &in) {
		return
	}
	var id *int
	if err := db.QueryRow(r.Context(), "SELECT fn_authenticate($1, $2)", in.Username, in.Password).Scan(&id); err != nil {
		fail(w, err)
		return
	}
	if id == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Usuario o contraseña incorrectos"})
		return
	}
	one(w, r, http.StatusOK, "SELECT * FROM vw_user_ranking WHERE user_id = $1", *id)
}

func listCategories(w http.ResponseWriter, r *http.Request) {
	list(w, r, "SELECT * FROM categories ORDER BY name")
}

func listUsers(w http.ResponseWriter, r *http.Request) {
	list(w, r, "SELECT * FROM vw_user_ranking WHERE NOT is_admin ORDER BY position, username")
}

func getUser(w http.ResponseWriter, r *http.Request) {
	if id, ok := pathInt(w, r, "id"); ok {
		one(w, r, http.StatusOK, "SELECT * FROM vw_user_ranking WHERE user_id = $1", id)
	}
}

func createUser(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Username  string `json:"username"`
		FullName  string `json:"full_name"`
		Email     string `json:"email"`
		Password  string `json:"password"`
		BirthDate string `json:"birth_date"`
	}
	if !decode(w, r, &in) {
		return
	}
	if len(in.Password) < 6 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "La contraseña debe tener al menos 6 caracteres"})
		return
	}
	var id int
	err := db.QueryRow(r.Context(), `
		INSERT INTO users (username, full_name, email, password_hash, birth_date)
		VALUES (lower($1), NULLIF($2, ''), lower($3), crypt($4, gen_salt('bf', 8)), $5::date)
		RETURNING user_id`,
		in.Username, in.FullName, in.Email, in.Password, in.BirthDate).Scan(&id)
	if err != nil {
		fail(w, err)
		return
	}
	one(w, r, http.StatusCreated, "SELECT * FROM vw_user_ranking WHERE user_id = $1", id)
}

func updateUser(w http.ResponseWriter, r *http.Request) {
	id, ok := pathInt(w, r, "id")
	if !ok {
		return
	}
	var in struct {
		FullName string `json:"full_name"`
		Email    string `json:"email"`
	}
	if !decode(w, r, &in) {
		return
	}
	if err := db.QueryRow(r.Context(),
		"UPDATE users SET full_name = NULLIF($2, ''), email = lower($3) WHERE user_id = $1 RETURNING user_id",
		id, in.FullName, in.Email).Scan(&id); err != nil {
		fail(w, err)
		return
	}
	one(w, r, http.StatusOK, "SELECT * FROM vw_user_ranking WHERE user_id = $1", id)
}

func deleteUser(w http.ResponseWriter, r *http.Request) {
	if id, ok := pathInt(w, r, "id"); ok {
		execOne(w, r, "DELETE FROM users WHERE user_id = $1", id)
	}
}

func listFriends(w http.ResponseWriter, r *http.Request) {
	id, ok := pathInt(w, r, "id")
	if !ok {
		return
	}
	list(w, r, `
		SELECT u.user_id, u.username, u.full_name, u.points_total,
		       fn_badge_level(u.points_total) AS badge_level, f.status,
		       CASE WHEN f.requester_id = $1 THEN 'OUTGOING' ELSE 'INCOMING' END AS direction
		FROM friendships f
		JOIN users u ON u.user_id = CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
		WHERE $1 IN (f.requester_id, f.addressee_id)
		ORDER BY f.status, u.username`, id)
}

type friendshipInput struct {
	RequesterID int `json:"requester_id"`
	AddresseeID int `json:"addressee_id"`
}

func requestFriendship(w http.ResponseWriter, r *http.Request) {
	var in friendshipInput
	if !decode(w, r, &in) {
		return
	}
	respond(w, r, http.StatusCreated, `
		WITH t AS (INSERT INTO friendships (requester_id, addressee_id) VALUES ($1, $2) RETURNING *)
		SELECT row_to_json(t) FROM t`, in.RequesterID, in.AddresseeID)
}

func acceptFriendship(w http.ResponseWriter, r *http.Request) {
	var in friendshipInput
	if !decode(w, r, &in) {
		return
	}
	respond(w, r, http.StatusOK, `
		WITH t AS (
			UPDATE friendships SET status = 'ACCEPTED'
			WHERE requester_id = $1 AND addressee_id = $2 AND status = 'PENDING'
			RETURNING *
		)
		SELECT row_to_json(t) FROM t`, in.RequesterID, in.AddresseeID)
}

func deleteFriendship(w http.ResponseWriter, r *http.Request) {
	a, okA := pathInt(w, r, "a")
	if !okA {
		return
	}
	b, okB := pathInt(w, r, "b")
	if !okB {
		return
	}
	execOne(w, r, `
		DELETE FROM friendships
		WHERE LEAST(requester_id, addressee_id) = LEAST($1::int, $2::int)
		  AND GREATEST(requester_id, addressee_id) = GREATEST($1::int, $2::int)`, a, b)
}

func listPlaces(w http.ResponseWriter, r *http.Request) {
	list(w, r, `
		SELECT v.*, EXISTS (
			SELECT 1 FROM check_ins c
			WHERE c.place_id = v.place_id AND c.user_id = $1
			  AND (c.checked_in_at AT TIME ZONE 'America/Bogota')::date = (NOW() AT TIME ZONE 'America/Bogota')::date
		) AS checked_in_today
		FROM vw_place_stats v
		ORDER BY v.name`, queryInt(r, "user_id"))
}

func nearbyPlaces(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	lat, errLat := strconv.ParseFloat(q.Get("lat"), 64)
	lng, errLng := strconv.ParseFloat(q.Get("lng"), 64)
	if errLat != nil || errLng != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "lat y lng son obligatorios"})
		return
	}
	radius := 3000
	if v := queryInt(r, "radius"); v != nil {
		radius = *v
	}
	list(w, r, "SELECT * FROM fn_nearby_places($1, $2, $3)", lat, lng, radius)
}

func getPlace(w http.ResponseWriter, r *http.Request) {
	if id, ok := pathInt(w, r, "id"); ok {
		one(w, r, http.StatusOK, "SELECT * FROM vw_place_stats WHERE place_id = $1", id)
	}
}

type placeInput struct {
	CategoryID     int     `json:"category_id"`
	Name           string  `json:"name"`
	Description    string  `json:"description"`
	Latitude       float64 `json:"latitude"`
	Longitude      float64 `json:"longitude"`
	GeofenceMeters int     `json:"geofence_meters"`
	IsActive       *bool   `json:"is_active"`
}

func createPlace(w http.ResponseWriter, r *http.Request) {
	var in placeInput
	if !decode(w, r, &in) {
		return
	}
	var id int
	err := db.QueryRow(r.Context(), `
		INSERT INTO places (category_id, name, description, latitude, longitude, geofence_meters, is_active)
		VALUES ($1, NULLIF($2, ''), NULLIF($3, ''), $4, $5, COALESCE(NULLIF($6, 0), 100), COALESCE($7, TRUE))
		RETURNING place_id`,
		in.CategoryID, in.Name, in.Description, in.Latitude, in.Longitude, in.GeofenceMeters, in.IsActive).Scan(&id)
	if err != nil {
		fail(w, err)
		return
	}
	one(w, r, http.StatusCreated, "SELECT * FROM vw_place_stats WHERE place_id = $1", id)
}

func updatePlace(w http.ResponseWriter, r *http.Request) {
	id, ok := pathInt(w, r, "id")
	if !ok {
		return
	}
	var in placeInput
	if !decode(w, r, &in) {
		return
	}
	err := db.QueryRow(r.Context(), `
		UPDATE places
		SET category_id = $2, name = NULLIF($3, ''), description = NULLIF($4, ''),
		    latitude = $5, longitude = $6, geofence_meters = COALESCE(NULLIF($7, 0), 100),
		    is_active = COALESCE($8, TRUE)
		WHERE place_id = $1
		RETURNING place_id`,
		id, in.CategoryID, in.Name, in.Description, in.Latitude, in.Longitude, in.GeofenceMeters, in.IsActive).Scan(&id)
	if err != nil {
		fail(w, err)
		return
	}
	one(w, r, http.StatusOK, "SELECT * FROM vw_place_stats WHERE place_id = $1", id)
}

func deletePlace(w http.ResponseWriter, r *http.Request) {
	if id, ok := pathInt(w, r, "id"); ok {
		execOne(w, r, "DELETE FROM places WHERE place_id = $1", id)
	}
}

func listCheckins(w http.ResponseWriter, r *http.Request) {
	list(w, r, `
		SELECT * FROM vw_checkin_feed
		WHERE $1::int IS NULL OR user_id = $1
		ORDER BY checked_in_at DESC
		LIMIT 50`, queryInt(r, "user_id"))
}

func createCheckin(w http.ResponseWriter, r *http.Request) {
	var in struct {
		UserID    int     `json:"user_id"`
		PlaceID   int     `json:"place_id"`
		Latitude  float64 `json:"latitude"`
		Longitude float64 `json:"longitude"`
	}
	if !decode(w, r, &in) {
		return
	}
	var id, points int
	if err := db.QueryRow(r.Context(), "CALL sp_register_checkin($1, $2, $3, $4, NULL, NULL)",
		in.UserID, in.PlaceID, in.Latitude, in.Longitude).Scan(&id, &points); err != nil {
		fail(w, err)
		return
	}
	one(w, r, http.StatusCreated, "SELECT * FROM vw_checkin_feed WHERE checkin_id = $1", id)
}

func deleteCheckin(w http.ResponseWriter, r *http.Request) {
	if id, ok := pathInt(w, r, "id"); ok {
		execOne(w, r, "DELETE FROM check_ins WHERE checkin_id = $1", id)
	}
}

func listPlans(w http.ResponseWriter, r *http.Request) {
	list(w, r, `
		SELECT * FROM vw_plan_details
		WHERE $1::int IS NULL OR plan_id IN (SELECT plan_id FROM plan_participants WHERE user_id = $1)
		ORDER BY created_at DESC`, queryInt(r, "user_id"))
}

func createPlan(w http.ResponseWriter, r *http.Request) {
	var in struct {
		CreatorID     int    `json:"creator_id"`
		PlaceID       int    `json:"place_id"`
		GuestIDs      []int  `json:"guest_ids"`
		Message       string `json:"message"`
		DeadlineHours int    `json:"deadline_hours"`
	}
	if !decode(w, r, &in) {
		return
	}
	var id int
	if err := db.QueryRow(r.Context(), "CALL sp_create_plan($1, $2, $3, NULLIF($4, ''), $5, NULL)",
		in.CreatorID, in.PlaceID, in.GuestIDs, in.Message, in.DeadlineHours).Scan(&id); err != nil {
		fail(w, err)
		return
	}
	one(w, r, http.StatusCreated, "SELECT * FROM vw_plan_details WHERE plan_id = $1", id)
}

func respondPlan(w http.ResponseWriter, r *http.Request) {
	id, ok := pathInt(w, r, "id")
	if !ok {
		return
	}
	var in struct {
		UserID int  `json:"user_id"`
		Accept bool `json:"accept"`
	}
	if !decode(w, r, &in) {
		return
	}
	if _, err := db.Exec(r.Context(), "CALL sp_respond_plan($1, $2, $3)", id, in.UserID, in.Accept); err != nil {
		fail(w, err)
		return
	}
	one(w, r, http.StatusOK, "SELECT * FROM vw_plan_details WHERE plan_id = $1", id)
}

func deletePlan(w http.ResponseWriter, r *http.Request) {
	if id, ok := pathInt(w, r, "id"); ok {
		execOne(w, r, "DELETE FROM plans WHERE plan_id = $1", id)
	}
}

func listAudit(w http.ResponseWriter, r *http.Request) {
	var isAdmin bool
	if err := db.QueryRow(r.Context(), "SELECT COALESCE((SELECT is_admin FROM users WHERE user_id = $1), FALSE)",
		queryInt(r, "user_id")).Scan(&isAdmin); err != nil {
		fail(w, err)
		return
	}
	if !isAdmin {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "Solo un administrador puede ver la auditoría"})
		return
	}
	q := r.URL.Query()
	list(w, r, `
		SELECT * FROM vw_audit_trail
		WHERE (NULLIF($1, '') IS NULL OR table_name = $1)
		  AND (NULLIF($2, '') IS NULL OR operation = $2)
		ORDER BY audit_id DESC
		LIMIT 200`, q.Get("table"), q.Get("operation"))
}

func listDBObjects(w http.ResponseWriter, r *http.Request) {
	list(w, r, `
		SELECT CASE
		         WHEN p.prokind = 'p' THEN 'PROCEDURE'
		         WHEN p.prorettype = 'trigger'::regtype THEN 'TRIGGER_FUNCTION'
		         ELSE 'FUNCTION'
		       END AS kind,
		       p.proname AS name,
		       obj_description(p.oid, 'pg_proc') AS description,
		       pg_get_functiondef(p.oid) AS definition
		FROM pg_proc p
		JOIN pg_namespace n ON n.oid = p.pronamespace
		WHERE n.nspname = 'public' AND p.proname ~ '^(fn|sp|trg_fn)_'
		UNION ALL
		SELECT 'VIEW', c.relname, obj_description(c.oid, 'pg_class'),
		       'CREATE VIEW ' || c.relname || ' AS' || chr(10) || pg_get_viewdef(c.oid, true)
		FROM pg_class c
		JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE c.relkind = 'v' AND n.nspname = 'public'
		UNION ALL
		SELECT 'TRIGGER', t.tgname, obj_description(t.oid, 'pg_trigger'), pg_get_triggerdef(t.oid, true)
		FROM pg_trigger t
		WHERE NOT t.tgisinternal
		ORDER BY 1, 2`)
}
