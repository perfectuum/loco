package httpapi

import (
	"bytes"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"loco/backend/internal/auth"
)

func TestUploadRejectsDisguisedMedia(t *testing.T) {
	manager, err := auth.NewManager("upload-unit-test-secret")
	if err != nil {
		t.Fatal(err)
	}
	token, _, err := manager.IssueAccessToken("00000000-0000-4000-8000-000000000001", "review")
	if err != nil {
		t.Fatal(err)
	}
	handler := (&API{JWT: manager, UploadsDir: t.TempDir()}).Handler(t.TempDir())
	for _, name := range []string{"invalid.jpg", "invalid.mp3", "invalid.mp4", "invalid.webm", "invalid.m4a"} {
		t.Run(name, func(t *testing.T) {
			var body bytes.Buffer
			writer := multipart.NewWriter(&body)
			part, err := writer.CreateFormFile("file", name)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := part.Write([]byte("This text is not a media file.")); err != nil {
				t.Fatal(err)
			}
			if err := writer.Close(); err != nil {
				t.Fatal(err)
			}
			request := httptest.NewRequest(http.MethodPost, "/api/upload", &body)
			request.Header.Set("Content-Type", writer.FormDataContentType())
			request.Header.Set("Authorization", "Bearer "+token)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != http.StatusBadRequest {
				t.Fatalf("disguised media accepted: status=%d body=%s", response.Code, response.Body.String())
			}
		})
	}
}

func TestMalformedSessionJSONStopsBeforeSessionMutation(t *testing.T) {
	handler := (&API{}).Handler(t.TempDir())
	for _, route := range []string{"/api/auth/refresh", "/api/auth/logout"} {
		t.Run(route, func(t *testing.T) {
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, httptest.NewRequest(http.MethodPost, route, bytes.NewBufferString("{broken")))
			if response.Code != http.StatusBadRequest {
				t.Fatalf("status=%d", response.Code)
			}
			decoder := json.NewDecoder(response.Body)
			var result map[string]any
			if err := decoder.Decode(&result); err != nil {
				t.Fatal(err)
			}
			if err := decoder.Decode(&result); err != io.EOF {
				t.Fatalf("expected one JSON response, got trailing data: %v", err)
			}
			if len(response.Result().Cookies()) != 0 {
				t.Fatal("malformed input must not mutate session cookies")
			}
		})
	}
}
