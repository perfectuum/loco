package httpapi

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"loco/backend/internal/auth"
)

func TestAPIErrorHandlingAndAuthGuards(t *testing.T) {
	mgr, err := auth.NewManager("unit-test-secret-at-least-16")
	if err != nil {
		t.Fatal(err)
	}
	handler := (&API{JWT: mgr}).Handler(t.TempDir())
	cases := []struct {
		method string
		path   string
		body   string
		status int
		code   string
	}{
		{http.MethodDelete, "/api/chats", "", 401, "unauthorized"},
		{http.MethodGet, "/api/chats", "", 401, "unauthorized"},
		{http.MethodGet, "/api/auth/me", "", 401, "unauthorized"},
		{http.MethodDelete, "/api/users", "", 405, "method_not_allowed"},
		{http.MethodPost, "/api/health", "", 405, "method_not_allowed"},
		{http.MethodGet, "/api/health?unexpected=1", "", 400, "invalid_query"},
		{http.MethodGet, "/api/unknown", "", 404, "not_found"},
		{http.MethodPost, "/api/auth/register", `{"phone":"123","email":"bad","username":"a!","displayName":"","birthDate":"2099-01-01","password":"123","confirmPassword":"456"}`, 400, "validation_error"},
	}
	for _, item := range cases {
		t.Run(item.method+item.path, func(t *testing.T) {
			response := httptest.NewRecorder()
			req := httptest.NewRequest(item.method, item.path, bytes.NewBufferString(item.body))
			handler.ServeHTTP(response, req)
			if response.Code != item.status {
				t.Fatalf("status = %d, want %d (body: %s)", response.Code, item.status, response.Body.String())
			}
			var result struct {
				Error struct {
					Code   string            `json:"code"`
					Fields map[string]string `json:"fields"`
				} `json:"error"`
			}
			if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil || result.Error.Code != item.code {
				t.Fatalf("unexpected error response: %s", response.Body.String())
			}
			if item.code == "validation_error" && len(result.Error.Fields) != 7 {
				t.Fatalf("expected 7 validated fields, got %+v", result.Error.Fields)
			}
		})
	}
}

func TestSPAAndMissingAssets(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "index.html"), []byte("LOCO test page"), 0600); err != nil {
		t.Fatal(err)
	}
	handler := (&API{}).Handler(root)
	for _, path := range []string{"/login", "/messages/10000000-0000-4000-8000-000000000001", "/music", "/video", "/images", "/news", "/profile"} {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, path, nil))
		if response.Code != 200 || response.Body.String() != "LOCO test page" {
			t.Fatalf("SPA fallback failed for %s: %d", path, response.Code)
		}
	}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/assets/missing.js", nil))
	if response.Code != 404 {
		t.Fatalf("missing asset returned %d", response.Code)
	}
}

func TestMediaOnlyServesFiles(t *testing.T) {
	root := t.TempDir()
	if err := os.Mkdir(filepath.Join(root, "demo"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "demo", "track.mp3"), []byte("0123456789"), 0600); err != nil {
		t.Fatal(err)
	}
	handler := (&API{MediaDir: root, UploadsDir: root}).Handler(t.TempDir())
	for _, path := range []string{"/media/", "/media/demo/", "/uploads/", "/uploads/demo/"} {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, path, nil))
		if response.Code != http.StatusNotFound {
			t.Errorf("%s returned %d, want 404", path, response.Code)
		}
	}
	for _, path := range []string{"/media/demo/track.mp3", "/uploads/demo/track.mp3"} {
		response := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, path, nil)
		req.Header.Set("Range", "bytes=2-4")
		handler.ServeHTTP(response, req)
		if response.Code != http.StatusPartialContent || response.Body.String() != "234" {
			t.Errorf("%s: status = %d, body = %q", path, response.Code, response.Body)
		}
	}
}
