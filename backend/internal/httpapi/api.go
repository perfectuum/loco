package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"loco/backend/internal/store"
)

type API struct {
	Store *store.Store
}

func JSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.Error("response encoding failed", "error", err)
	}
}

func errorJSON(w http.ResponseWriter, status int, code, message string) {
	JSON(w, status, map[string]any{"error": map[string]string{"code": code, "message": message}})
}

func (a *API) Handler(frontend string) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/health", a.readOnly(a.health))
	mux.HandleFunc("/api/users", a.readOnly(a.users))
	mux.HandleFunc("/api/posts", a.readOnly(a.posts))
	mux.HandleFunc("/api/chats", a.readOnly(a.chats))
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		errorJSON(w, http.StatusNotFound, "not_found", "Маршрут не найден")
	})
	mux.Handle("/", spa(frontend))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "same-origin")
		defer func() {
			if value := recover(); value != nil {
				slog.Error("request panic", "value", value)
				errorJSON(w, http.StatusInternalServerError, "internal_error", "Внутренняя ошибка сервера")
			}
		}()
		mux.ServeHTTP(w, r)
	})
}

func (a *API) readOnly(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", "GET")
			errorJSON(w, http.StatusMethodNotAllowed, "method_not_allowed", "Доступен только GET")
			return
		}
		if r.URL.RawQuery != "" {
			errorJSON(w, http.StatusBadRequest, "invalid_query", "Параметры запроса не поддерживаются")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		defer cancel()
		next(w, r.WithContext(ctx))
	}
}

func (a *API) failed(w http.ResponseWriter, err error) {
	slog.Error("database request failed", "error", err)
	if errors.Is(err, context.DeadlineExceeded) {
		errorJSON(w, http.StatusGatewayTimeout, "timeout", "Превышено время ожидания данных")
		return
	}
	errorJSON(w, http.StatusServiceUnavailable, "database_unavailable", "База данных временно недоступна")
}

func (a *API) health(w http.ResponseWriter, r *http.Request) {
	if err := a.Store.Pool.Ping(r.Context()); err != nil {
		a.failed(w, err)
		return
	}
	JSON(w, http.StatusOK, map[string]string{"status": "ok", "database": "connected", "stage": "2026-10-15", "mode": "prototype"})
}

func (a *API) users(w http.ResponseWriter, r *http.Request) {
	users, err := a.Store.Users(r.Context())
	if err != nil {
		a.failed(w, err)
		return
	}
	JSON(w, http.StatusOK, map[string]any{"data": users})
}

func (a *API) posts(w http.ResponseWriter, r *http.Request) {
	posts, err := a.Store.Posts(r.Context())
	if err != nil {
		a.failed(w, err)
		return
	}
	JSON(w, http.StatusOK, map[string]any{"data": posts})
}

func (a *API) chats(w http.ResponseWriter, r *http.Request) {
	chats, err := a.Store.Chats(r.Context())
	if err != nil {
		a.failed(w, err)
		return
	}
	JSON(w, http.StatusOK, map[string]any{"data": chats, "meta": map[string]string{"mode": "demo", "userId": store.DemoUserID}})
}

func spa(root string) http.Handler {
	files := http.FileServer(http.Dir(root))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			errorJSON(w, http.StatusMethodNotAllowed, "method_not_allowed", "Метод не поддерживается")
			return
		}
		clean := filepath.Clean(filepath.FromSlash("/" + r.URL.Path))
		path := filepath.Join(root, strings.TrimLeft(clean, `\/`))
		info, err := os.Stat(path)
		if err == nil && !info.IsDir() {
			files.ServeHTTP(w, r)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/assets/") || filepath.Ext(r.URL.Path) != "" {
			http.NotFound(w, r)
			return
		}
		http.ServeFile(w, r, filepath.Join(root, "index.html"))
	})
}
