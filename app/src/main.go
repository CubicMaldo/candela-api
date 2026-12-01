package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var db *pgxpool.Pool

func main() {
	pool, err := pgxpool.New(context.Background(), env("DATABASE_URL", "postgres://candela:candela@localhost:5432/candela?sslmode=disable"))
	if err != nil {
		log.Fatal(err)
	}
	db = pool
	defer db.Close()

	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", health)
	mux.HandleFunc("POST /api/login", login)

	mux.HandleFunc("GET /api/categories", listCategories)

	mux.HandleFunc("GET /api/users", listUsers)
	mux.HandleFunc("GET /api/users/{id}", getUser)
	mux.HandleFunc("POST /api/users", createUser)
	mux.HandleFunc("PUT /api/users/{id}", updateUser)
	mux.HandleFunc("DELETE /api/users/{id}", deleteUser)
	mux.HandleFunc("GET /api/users/{id}/friends", listFriends)

	mux.HandleFunc("POST /api/friendships", requestFriendship)
	mux.HandleFunc("PUT /api/friendships", acceptFriendship)
	mux.HandleFunc("DELETE /api/friendships/{a}/{b}", deleteFriendship)

	mux.HandleFunc("GET /api/places", listPlaces)
	mux.HandleFunc("GET /api/places/nearby", nearbyPlaces)
	mux.HandleFunc("GET /api/places/{id}", getPlace)
	mux.HandleFunc("POST /api/places", createPlace)
	mux.HandleFunc("PUT /api/places/{id}", updatePlace)
	mux.HandleFunc("DELETE /api/places/{id}", deletePlace)

	mux.HandleFunc("GET /api/checkins", listCheckins)
	mux.HandleFunc("POST /api/checkins", createCheckin)
	mux.HandleFunc("DELETE /api/checkins/{id}", deleteCheckin)

	mux.HandleFunc("GET /api/plans", listPlans)
	mux.HandleFunc("POST /api/plans", createPlan)
	mux.HandleFunc("POST /api/plans/{id}/respond", respondPlan)
	mux.HandleFunc("DELETE /api/plans/{id}", deletePlan)

	mux.HandleFunc("GET /api/audit", listAudit)
	mux.HandleFunc("GET /api/db/objects", listDBObjects)

	mux.Handle("/", staticFiles(env("STATIC_DIR", "static")))

	addr := ":" + env("PORT", "8000")
	log.Printf("Candela API escuchando en %s", addr)
	log.Fatal(http.ListenAndServe(addr, logRequests(mux)))
}

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			log.Printf("%s %s", r.Method, r.URL.RequestURI())
		}
		next.ServeHTTP(w, r)
	})
}

func staticFiles(dir string) http.Handler {
	files := http.FileServer(http.Dir(dir))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "Ruta de la API no encontrada"})
			return
		}
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			files.ServeHTTP(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-cache")
		if info, err := os.Stat(filepath.Join(dir, filepath.FromSlash(path.Clean(r.URL.Path)))); err == nil && !info.IsDir() {
			files.ServeHTTP(w, r)
			return
		}
		http.ServeFile(w, r, filepath.Join(dir, "index.html"))
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func respond(w http.ResponseWriter, r *http.Request, status int, query string, args ...any) {
	var body []byte
	if err := db.QueryRow(r.Context(), query, args...).Scan(&body); err != nil {
		fail(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(body)
}

func list(w http.ResponseWriter, r *http.Request, query string, args ...any) {
	respond(w, r, http.StatusOK, "SELECT COALESCE(json_agg(t), '[]'::json) FROM ("+query+") t", args...)
}

func one(w http.ResponseWriter, r *http.Request, status int, query string, args ...any) {
	respond(w, r, status, "SELECT row_to_json(t) FROM ("+query+") t", args...)
}

func execOne(w http.ResponseWriter, r *http.Request, query string, args ...any) {
	tag, err := db.Exec(r.Context(), query, args...)
	if err != nil {
		fail(w, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "No encontrado"})
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func fail(w http.ResponseWriter, err error) {
	var pgErr *pgconn.PgError
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "No encontrado"})
	case errors.As(err, &pgErr) && isClientError(pgErr.Code):
		status := http.StatusBadRequest
		switch pgErr.Code {
		case "23505":
			status = http.StatusConflict
		case "P0002":
			status = http.StatusNotFound
		}
		writeJSON(w, status, map[string]string{"error": pgErr.Message, "detail": pgErr.Detail, "code": pgErr.Code})
	default:
		log.Printf("error: %v", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Error interno del servidor"})
	}
}

func isClientError(code string) bool {
	return strings.HasPrefix(code, "22") || strings.HasPrefix(code, "23") || strings.HasPrefix(code, "P0")
}

func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(v); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "JSON inválido: " + err.Error()})
		return false
	}
	return true
}

func pathInt(w http.ResponseWriter, r *http.Request, name string) (int, bool) {
	n, err := strconv.Atoi(r.PathValue(name))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "El parámetro " + name + " debe ser un número"})
		return 0, false
	}
	return n, true
}

func queryInt(r *http.Request, name string) *int {
	n, err := strconv.Atoi(r.URL.Query().Get(name))
	if err != nil {
		return nil
	}
	return &n
}
