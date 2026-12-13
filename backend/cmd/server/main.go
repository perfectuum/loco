package main

import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"log/slog"
	"mime"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"sort"
	"strings"
	"syscall"
	"time"

	"loco/backend/internal/auth"
	"loco/backend/internal/httpapi"
	"loco/backend/internal/store"
	"loco/backend/internal/ws"
)

func loadEnv(path string) error {
	f, err := os.Open(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer f.Close()
	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(strings.TrimPrefix(scanner.Text(), "\ufeff"))
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, value, found := strings.Cut(line, "=")
		key = strings.TrimSpace(key)
		if found && os.Getenv(key) == "" {
			os.Setenv(key, strings.Trim(strings.TrimSpace(value), `"'`))
		}
	}
	return scanner.Err()
}

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

func registerMediaTypes() {
	types := map[string]string{
		".webm": "video/webm",
		".mp4":  "video/mp4",
		".wav":  "audio/wav",
		".mp3":  "audio/mpeg",
		".ogg":  "audio/ogg",
		".m4a":  "audio/mp4",
		".webp": "image/webp",
		".jpg":  "image/jpeg",
		".jpeg": "image/jpeg",
		".png":  "image/png",
		".svg":  "image/svg+xml",
	}
	for ext, typ := range types {
		_ = mime.AddExtensionType(ext, typ)
	}
}

// migrate применяет новые миграции под блокировкой PostgreSQL. В ту же транзакцию входит seed.sql.
func migrate(ctx context.Context, db *store.Store) error {
	tx, err := db.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(101015)`); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`); err != nil {
		return err
	}

	entries, err := os.ReadDir(filepath.Join("database", "migrations"))
	if err != nil {
		return err
	}
	var files []string
	for _, entry := range entries {
		if !entry.IsDir() && strings.HasSuffix(entry.Name(), ".sql") {
			files = append(files, entry.Name())
		}
	}
	sort.Strings(files)

	for _, name := range files {
		version := strings.TrimSuffix(name, ".sql")
		var exists bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = $1)`, version).Scan(&exists); err != nil {
			return err
		}
		if exists {
			continue
		}
		body, err := os.ReadFile(filepath.Join("database", "migrations", name))
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, string(body)); err != nil {
			return err
		}
		if version == "001_initial" {
			seedPath := filepath.Join("database", "seed.sql")
			if seedBody, err := os.ReadFile(seedPath); err == nil {
				if _, err := tx.Exec(ctx, string(seedBody)); err != nil {
					return err
				}
			}
		}
		if _, err := tx.Exec(ctx, `INSERT INTO schema_migrations(version) VALUES ($1)`, version); err != nil {
			return err
		}
		slog.Info("applied migration", "version", version)
	}
	return tx.Commit(ctx)
}

// resolveJWTSecret берёт ключ из JWT_SECRET или создаёт временный ключ для текущего запуска.
func resolveJWTSecret() (string, error) {
	secret := strings.TrimSpace(os.Getenv("JWT_SECRET"))
	if len(secret) >= 16 {
		return secret, nil
	}
	var b [32]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	slog.Warn("JWT_SECRET is missing or short; using ephemeral runtime secret")
	return hex.EncodeToString(b[:]), nil
}

// run подключается к базе, применяет миграции и запускает HTTP-сервер, если не задана команда migrate.
func run() error {
	registerMediaTypes()
	if err := loadEnv(".env"); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return errors.New("DATABASE_URL is required")
	}
	db, err := store.Open(ctx, url)
	if err != nil {
		return err
	}
	defer db.Pool.Close()
	if len(os.Args) > 1 && os.Args[1] == "migrate" {
		if err := migrate(ctx, db); err != nil {
			return err
		}
		slog.Info("database schema and demo records ready")
		return nil
	}

	if err := migrate(ctx, db); err != nil {
		return err
	}
	secret, err := resolveJWTSecret()
	if err != nil {
		return err
	}
	jwtMgr, err := auth.NewManager(secret)
	if err != nil {
		return err
	}
	uploadsDir := env("UPLOADS_DIR", filepath.Join(".runtime", "uploads"))
	if err := os.MkdirAll(uploadsDir, 0755); err != nil {
		return err
	}
	hub := ws.NewHub()
	api := &httpapi.API{
		Store:      db,
		JWT:        jwtMgr,
		Hub:        hub,
		UploadsDir: uploadsDir,
		MediaDir:   env("MEDIA_DIR", "media"),
	}
	api.BindHubEvents()

	server := &http.Server{
		Addr:              env("HTTP_ADDR", "127.0.0.1:8080"),
		Handler:           api.Handler(env("FRONTEND_DIR", "frontend/dist")),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	shutdown, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go func() {
		<-shutdown.Done()
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = server.Shutdown(ctx)
	}()
	slog.Info("LOCO MultiApp listening", "address", server.Addr)
	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func main() {
	if err := run(); err != nil {
		slog.Error("startup failed", "error", err)
		os.Exit(1)
	}
}
