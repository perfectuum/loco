package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestAPIRejectsUnsupportedRequests(t *testing.T) {
	handler := (&API{}).Handler(t.TempDir())
	cases := []struct {
		method string
		path   string
		status int
		code   string
	}{
		{http.MethodPost, "/api/chats", 405, "method_not_allowed"},
		{http.MethodDelete, "/api/users", 405, "method_not_allowed"},
		{http.MethodGet, "/api/chats?user_id=invalid", 400, "invalid_query"},
		{http.MethodGet, "/api/unknown", 404, "not_found"},
		{http.MethodPost, "/api/health", 405, "method_not_allowed"},
	}
	for _, item := range cases {
		t.Run(item.method+item.path, func(t *testing.T) {
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, httptest.NewRequest(item.method, item.path, nil))
			if response.Code != item.status {
				t.Fatalf("status = %d, want %d", response.Code, item.status)
			}
			var result struct {
				Error struct {
					Code string `json:"code"`
				} `json:"error"`
			}
			if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil || result.Error.Code != item.code {
				t.Fatalf("unexpected error response: %s", response.Body.String())
			}
			if item.status == 405 && response.Header().Get("Allow") != "GET" {
				t.Fatal("Allow header is missing")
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
	for _, path := range []string{"/login", "/messages/10000000-0000-4000-8000-000000000001", "/music"} {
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
