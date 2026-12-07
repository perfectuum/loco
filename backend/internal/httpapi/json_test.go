package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSessionRejectsTrailingJSONBeforeMutation(t *testing.T) {
	handler := (&API{}).Handler(t.TempDir())
	for _, route := range []string{"/api/auth/register", "/api/auth/login", "/api/auth/refresh", "/api/auth/logout"} {
		for _, suffix := range []string{` {}`, ` null`, ` trailing`, ` {`} {
			t.Run(route+suffix, func(t *testing.T) {
				response := httptest.NewRecorder()
				request := httptest.NewRequest(http.MethodPost, route, strings.NewReader(`{}`+suffix))
				handler.ServeHTTP(response, request)
				if response.Code != http.StatusBadRequest {
					t.Fatalf("status = %d, body = %s", response.Code, response.Body.String())
				}
				var result struct {
					Error struct {
						Code string `json:"code"`
					} `json:"error"`
				}
				if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil || result.Error.Code != "invalid_json" {
					t.Fatalf("expected a single invalid_json response, got %s", response.Body.String())
				}
				if len(response.Result().Cookies()) != 0 {
					t.Fatal("invalid JSON must not mutate session cookies")
				}
			})
		}
	}
}

func TestDecodeJSONSizeAndWhitespace(t *testing.T) {
	for _, item := range []struct {
		name string
		body string
		ok   bool
	}{
		{"object", `{}`, true},
		{"whitespace", " \r\n{}\t\n ", true},
		{"at limit", `{}` + strings.Repeat(" ", (1<<20)-2), true},
		{"whitespace over limit", `{}` + strings.Repeat(" ", (1<<20)-1), false},
		{"value over limit", `{"value":"` + strings.Repeat("x", 1<<20) + `"}`, false},
		{"empty", "", false},
	} {
		t.Run(item.name, func(t *testing.T) {
			response := httptest.NewRecorder()
			request := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(item.body))
			var result map[string]any
			if ok := decodeJSON(response, request, &result); ok != item.ok {
				t.Fatalf("decodeJSON = %v, want %v", ok, item.ok)
			}
			if item.ok {
				if response.Body.Len() != 0 {
					t.Fatalf("unexpected response: %s", response.Body.String())
				}
			} else if response.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400", response.Code)
			}
		})
	}
}
