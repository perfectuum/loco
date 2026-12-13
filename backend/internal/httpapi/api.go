package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"loco/backend/internal/auth"
	"loco/backend/internal/store"
	"loco/backend/internal/ws"
)

type API struct {
	Store      *store.Store
	JWT        *auth.Manager
	Hub        *ws.Hub
	UploadsDir string
	MediaDir   string
}

type ctxKey string

const (
	ctxUserID   ctxKey = "uid"
	ctxUsername ctxKey = "username"
)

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

func methodNotAllowed(w http.ResponseWriter, allowed string) {
	w.Header().Set("Allow", allowed)
	errorJSON(w, http.StatusMethodNotAllowed, "method_not_allowed", "Метод не поддерживается")
}

// decodeJSON читает одно значение JSON и ограничивает размер тела запроса.
func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	dec := json.NewDecoder(r.Body)
	if err := dec.Decode(dst); err != nil {
		errorJSON(w, http.StatusBadRequest, "invalid_json", "Некорректный формат JSON")
		return false
	}
	// Пробелы в конце тоже учитываются при проверке размера запроса.
	if err := dec.Decode(new(any)); err != io.EOF {
		errorJSON(w, http.StatusBadRequest, "invalid_json", "Некорректный формат JSON")
		return false
	}
	return true
}

func userIDFromCtx(ctx context.Context) string {
	v, _ := ctx.Value(ctxUserID).(string)
	return v
}

func queryInt(r *http.Request, name string, def int) int {
	raw := strings.TrimSpace(r.URL.Query().Get(name))
	if raw == "" {
		return def
	}
	n, err := strconv.Atoi(raw)
	if err != nil {
		return def
	}
	return n
}

// Handler настраивает маршруты REST и WebSocket, раздачу медиафайлов и загрузку SPA.
func (a *API) Handler(frontend string) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("/api/health", a.onlyGet(a.health))
	mux.HandleFunc("/api/auth/register", a.onlyPost(a.register))
	mux.HandleFunc("/api/auth/login", a.onlyPost(a.login))
	mux.HandleFunc("/api/auth/refresh", a.onlyPost(a.refresh))
	mux.HandleFunc("/api/auth/logout", a.onlyPost(a.logout))
	mux.HandleFunc("/api/auth/me", a.onlyGet(a.requireAuth(a.me)))

	mux.HandleFunc("/api/users", a.onlyGet(a.optionalAuth(a.users)))
	mux.HandleFunc("/api/users/", a.optionalAuth(a.handleUsersSubpath))
	mux.HandleFunc("/api/profile", a.requireAuth(a.handleMyProfile))
	mux.HandleFunc("/api/profile/", a.onlyGet(a.optionalAuth(a.getProfileByUsername)))
	mux.HandleFunc("/api/upload", a.onlyPost(a.requireAuth(a.uploadFile)))

	mux.HandleFunc("/api/posts", a.optionalAuth(a.handlePosts))
	mux.HandleFunc("/api/posts/", a.optionalAuth(a.handlePostsSubpath))
	mux.HandleFunc("/api/news", a.onlyGet(a.listNews))
	mux.HandleFunc("/api/news/popular", a.onlyGet(a.popularNews))
	mux.HandleFunc("/api/news/", a.onlyGet(a.getNews))
	mux.HandleFunc("/api/search", a.onlyGet(a.optionalAuth(a.search)))
	mux.HandleFunc("/api/notifications", a.onlyGet(a.requireAuth(a.listNotifications)))
	mux.HandleFunc("/api/notifications/read-all", a.onlyPost(a.requireAuth(a.readAllNotifications)))
	mux.HandleFunc("/api/notifications/", a.onlyPost(a.requireAuth(a.readNotification)))

	mux.HandleFunc("/api/chats", a.requireAuth(a.handleChats))
	mux.HandleFunc("/api/chats/", a.requireAuth(a.handleChatsSubpath))
	mux.HandleFunc("/api/messages/", a.requireAuth(a.handleMessageSubpath))
	mux.HandleFunc("/ws", a.handleWS)

	mux.HandleFunc("/api/tracks", a.optionalAuth(a.handleTracks))
	mux.HandleFunc("/api/tracks/", a.requireAuth(a.handleTracksSubpath))
	mux.HandleFunc("/api/playlists", a.requireAuth(a.handlePlaylists))
	mux.HandleFunc("/api/playlists/", a.requireAuth(a.handlePlaylistsSubpath))

	mux.HandleFunc("/api/videos", a.optionalAuth(a.handleVideos))
	mux.HandleFunc("/api/videos/", a.optionalAuth(a.handleVideosSubpath))

	mux.HandleFunc("/api/images", a.optionalAuth(a.handleImages))
	mux.HandleFunc("/api/images/", a.optionalAuth(a.handleImagesSubpath))
	mux.HandleFunc("/api/boards", a.requireAuth(a.handleBoards))
	mux.HandleFunc("/api/boards/", a.requireAuth(a.handleBoardsSubpath))

	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		errorJSON(w, http.StatusNotFound, "not_found", "Маршрут не найден")
	})

	mediaDir := a.MediaDir
	if mediaDir == "" {
		mediaDir = "media"
	}
	uploadsDir := a.UploadsDir
	if uploadsDir == "" {
		uploadsDir = filepath.Join(".runtime", "uploads")
	}
	mux.Handle("/media/", http.StripPrefix("/media/", http.FileServer(filesOnly{http.Dir(mediaDir)})))
	mux.Handle("/uploads/", http.StripPrefix("/uploads/", http.FileServer(filesOnly{http.Dir(uploadsDir)})))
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

func (a *API) onlyGet(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			methodNotAllowed(w, http.MethodGet)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
		defer cancel()
		next(w, r.WithContext(ctx))
	}
}

func (a *API) onlyPost(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			methodNotAllowed(w, http.MethodPost)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
		defer cancel()
		next(w, r.WithContext(ctx))
	}
}

func (a *API) extractClaims(r *http.Request) (*auth.Claims, bool) {
	if a.JWT == nil {
		return nil, false
	}
	token := ""
	if hdr := r.Header.Get("Authorization"); strings.HasPrefix(hdr, "Bearer ") {
		token = strings.TrimSpace(strings.TrimPrefix(hdr, "Bearer "))
	}
	if token == "" {
		if c, err := r.Cookie("loco_access"); err == nil && c.Value != "" {
			token = c.Value
		}
	}
	if token == "" {
		token = strings.TrimSpace(r.URL.Query().Get("token"))
	}
	if token == "" {
		return nil, false
	}
	claims, err := a.JWT.ParseAccessToken(token)
	if err != nil {
		return nil, false
	}
	return claims, true
}

func (a *API) optionalAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if claims, ok := a.extractClaims(r); ok {
			ctx := context.WithValue(r.Context(), ctxUserID, claims.UserID)
			ctx = context.WithValue(ctx, ctxUsername, claims.Username)
			r = r.WithContext(ctx)
		}
		next(w, r)
	}
}

// requireAuth проверяет токен доступа и записывает данные пользователя в контекст запроса.
func (a *API) requireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		claims, ok := a.extractClaims(r)
		if !ok {
			errorJSON(w, http.StatusUnauthorized, "unauthorized", "Требуется авторизация")
			return
		}
		ctx := context.WithValue(r.Context(), ctxUserID, claims.UserID)
		ctx = context.WithValue(ctx, ctxUsername, claims.Username)
		next(w, r.WithContext(ctx))
	}
}

func (a *API) failed(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, store.ErrNotFound):
		errorJSON(w, http.StatusNotFound, "not_found", "Запись не найдена")
	case errors.Is(err, store.ErrForbidden):
		errorJSON(w, http.StatusForbidden, "forbidden", "Недостаточно прав для этого действия")
	case errors.Is(err, store.ErrConflict):
		errorJSON(w, http.StatusConflict, "conflict", err.Error())
	case errors.Is(err, store.ErrInvalid):
		errorJSON(w, http.StatusBadRequest, "validation_error", err.Error())
	case errors.Is(err, context.DeadlineExceeded):
		errorJSON(w, http.StatusGatewayTimeout, "timeout", "Превышено время ожидания данных")
	default:
		slog.Error("database request failed", "error", err)
		errorJSON(w, http.StatusServiceUnavailable, "database_unavailable", "База данных временно недоступна")
	}
}

func (a *API) health(w http.ResponseWriter, r *http.Request) {
	if r.URL.RawQuery != "" {
		errorJSON(w, http.StatusBadRequest, "invalid_query", "Параметры запроса не поддерживаются")
		return
	}
	if a.Store == nil || a.Store.Pool == nil {
		errorJSON(w, http.StatusServiceUnavailable, "database_unavailable", "База данных не инициализирована")
		return
	}
	if err := a.Store.Pool.Ping(r.Context()); err != nil {
		a.failed(w, err)
		return
	}
	JSON(w, http.StatusOK, map[string]string{"status": "ok", "database": "connected", "version": "1.2", "mode": "multiapp"})
}

func (a *API) notifyUser(ctx context.Context, targetUserID, actorID, nType, entityType, entityID, message string) {
	if a.Store == nil || targetUserID == "" || targetUserID == actorID {
		return
	}
	notif, err := a.Store.CreateNotification(ctx, targetUserID, actorID, nType, entityType, entityID, message)
	if err != nil || notif.ID == "" {
		return
	}
	if a.Hub != nil {
		a.Hub.SendToUsers([]string{targetUserID}, ws.Event{Type: "notification:new", Data: notif})
	}
}

type filesOnly struct {
	http.FileSystem
}

func (f filesOnly) Open(name string) (http.File, error) {
	file, err := f.FileSystem.Open(name)
	if err != nil {
		return nil, err
	}
	info, err := file.Stat()
	if err != nil {
		_ = file.Close()
		return nil, err
	}
	if info.IsDir() {
		_ = file.Close()
		return nil, fs.ErrNotExist
	}
	return file, nil
}

func spa(root string) http.Handler {
	files := http.FileServer(http.Dir(root))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			methodNotAllowed(w, "GET, HEAD")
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
