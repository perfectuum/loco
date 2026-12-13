package httpapi

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRegistrationPasswordFieldErrors(t *testing.T) {
	handler := (&API{}).Handler(t.TempDir())
	// Остальные поля пусты: обработчик возвращает ошибки полей без записи в базу.
	for _, tc := range []struct {
		password string
		invalid  bool
	}{
		{strings.Repeat("я", 5), true},
		{strings.Repeat("🙂", 6), false},
		{strings.Repeat("я", 36), false},
		{strings.Repeat("я", 37), true},
		{strings.Repeat("a", 73), true},
	} {
		body, err := json.Marshal(registerRequest{Password: tc.password, ConfirmPassword: tc.password})
		if err != nil {
			t.Fatal(err)
		}
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, httptest.NewRequest(http.MethodPost, "/api/auth/register", bytes.NewReader(body)))
		var result struct {
			Error struct {
				Fields map[string]string `json:"fields"`
			} `json:"error"`
		}
		if err := json.Unmarshal(res.Body.Bytes(), &result); err != nil || res.Code != http.StatusBadRequest || result.Error.Fields == nil {
			t.Fatalf("expected field errors, got %d: %s", res.Code, res.Body.String())
		}
		if (result.Error.Fields["password"] != "") != tc.invalid {
			t.Errorf("unexpected validation for %d bytes: %v", len(tc.password), result.Error.Fields)
		}
	}
}
