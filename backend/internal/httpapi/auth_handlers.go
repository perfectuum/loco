package httpapi

import (
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"loco/backend/internal/auth"
	"loco/backend/internal/store"
)

type registerRequest struct {
	Phone           string `json:"phone"`
	Email           string `json:"email"`
	Username        string `json:"username"`
	DisplayName     string `json:"displayName"`
	BirthDate       string `json:"birthDate"`
	Password        string `json:"password"`
	ConfirmPassword string `json:"confirmPassword"`
}

type loginRequest struct {
	Login    string `json:"login"`
	Password string `json:"password"`
}

type refreshRequest struct {
	RefreshToken string `json:"refreshToken"`
}

// issueSession returns an access JWT and persists the hash of a new refresh token.
func (a *API) issueSession(w http.ResponseWriter, r *http.Request, user store.UserPrivate) {
	accessToken, accessExp, err := a.JWT.IssueAccessToken(user.ID, user.Username)
	if err != nil {
		errorJSON(w, http.StatusInternalServerError, "token_error", "Не удалось создать токен")
		return
	}
	rawRefresh, refreshHash, err := auth.GenerateRefreshToken()
	if err != nil {
		errorJSON(w, http.StatusInternalServerError, "token_error", "Не удалось создать токен обновления")
		return
	}
	if err := a.Store.SaveRefreshToken(r.Context(), user.ID, refreshHash, time.Now().UTC().Add(a.JWT.RefreshTTL())); err != nil {
		a.failed(w, err)
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name:     "loco_refresh",
		Value:    rawRefresh,
		Path:     "/api/auth",
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		Expires:  time.Now().UTC().Add(a.JWT.RefreshTTL()),
	})
	JSON(w, http.StatusOK, map[string]any{
		"accessToken":  accessToken,
		"refreshToken": rawRefresh,
		"expiresAt":    accessExp,
		"user":         user,
	})
}

// register validates all registration fields before creating the account and session.
func (a *API) register(w http.ResponseWriter, r *http.Request) {
	var req registerRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	fieldErrors := make(map[string]string)

	phone, err := auth.NormalizePhone(req.Phone)
	if err != nil {
		fieldErrors["phone"] = err.Error()
	}
	email, err := auth.NormalizeEmail(req.Email)
	if err != nil {
		fieldErrors["email"] = err.Error()
	}
	username, err := auth.NormalizeUsername(req.Username)
	if err != nil {
		fieldErrors["username"] = err.Error()
	}
	displayName := strings.TrimSpace(req.DisplayName)
	if displayName == "" || len([]rune(displayName)) > 80 {
		fieldErrors["displayName"] = "Укажите имя (от 1 до 80 символов)"
	}
	birthDate, err := auth.ValidateBirthDate(req.BirthDate)
	if err != nil {
		fieldErrors["birthDate"] = err.Error()
	}
	if len(req.Password) < 6 || len(req.Password) > 128 {
		fieldErrors["password"] = "Пароль должен содержать от 6 до 128 символов"
	}
	if req.ConfirmPassword == "" || req.Password != req.ConfirmPassword {
		fieldErrors["confirmPassword"] = "Пароли не совпадают"
	}

	if len(fieldErrors) > 0 {
		JSON(w, http.StatusBadRequest, map[string]any{
			"error": map[string]any{
				"code":    "validation_error",
				"message": "Проверьте правильность заполнения полей",
				"fields":  fieldErrors,
			},
		})
		return
	}

	passwordHash, err := auth.HashPassword(req.Password)
	if err != nil {
		errorJSON(w, http.StatusBadRequest, "validation_error", err.Error())
		return
	}
	user, err := a.Store.CreateUser(r.Context(), store.CreateUserInput{
		Phone:        phone,
		Email:        email,
		Username:     username,
		DisplayName:  displayName,
		BirthDate:    birthDate,
		PasswordHash: passwordHash,
	})
	if err != nil {
		a.failed(w, err)
		return
	}
	a.issueSession(w, r, user)
}

func (a *API) login(w http.ResponseWriter, r *http.Request) {
	var req loginRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	if strings.TrimSpace(req.Login) == "" || req.Password == "" {
		errorJSON(w, http.StatusBadRequest, "validation_error", "Введите логин и пароль")
		return
	}
	rec, err := a.Store.FindUserForLogin(r.Context(), req.Login)
	if err != nil {
		errorJSON(w, http.StatusUnauthorized, "invalid_credentials", "Неверный логин или пароль")
		return
	}
	if !auth.VerifyPassword(rec.PasswordHash, req.Password) {
		errorJSON(w, http.StatusUnauthorized, "invalid_credentials", "Неверный логин или пароль")
		return
	}
	a.issueSession(w, r, rec.User)
}

// refresh rotates a valid refresh token and issues a replacement access JWT.
func (a *API) refresh(w http.ResponseWriter, r *http.Request) {
	var req refreshRequest
	if r.ContentLength != 0 && !decodeJSON(w, r, &req) {
		return
	}
	raw := strings.TrimSpace(req.RefreshToken)
	if raw == "" {
		if c, err := r.Cookie("loco_refresh"); err == nil {
			raw = strings.TrimSpace(c.Value)
		}
	}
	if raw == "" {
		errorJSON(w, http.StatusUnauthorized, "unauthorized", "Отсутствует refresh-токен")
		return
	}
	newRaw, newHash, err := auth.GenerateRefreshToken()
	if err != nil {
		errorJSON(w, http.StatusInternalServerError, "token_error", "Ошибка генерации токена")
		return
	}
	user, err := a.Store.RotateRefreshToken(r.Context(), auth.HashToken(raw), newHash, time.Now().UTC().Add(a.JWT.RefreshTTL()))
	if err != nil {
		errorJSON(w, http.StatusUnauthorized, "invalid_refresh", "Сессия истекла, войдите заново")
		return
	}
	accessToken, accessExp, err := a.JWT.IssueAccessToken(user.ID, user.Username)
	if err != nil {
		errorJSON(w, http.StatusInternalServerError, "token_error", "Ошибка создания токена")
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name:     "loco_refresh",
		Value:    newRaw,
		Path:     "/api/auth",
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		Expires:  time.Now().UTC().Add(a.JWT.RefreshTTL()),
	})
	JSON(w, http.StatusOK, map[string]any{
		"accessToken":  accessToken,
		"refreshToken": newRaw,
		"expiresAt":    accessExp,
		"user":         user,
	})
}

// logout revokes the supplied refresh token and expires its browser cookie.
func (a *API) logout(w http.ResponseWriter, r *http.Request) {
	var req refreshRequest
	if r.ContentLength != 0 && !decodeJSON(w, r, &req) {
		return
	}
	raw := strings.TrimSpace(req.RefreshToken)
	if raw == "" {
		if c, err := r.Cookie("loco_refresh"); err == nil {
			raw = strings.TrimSpace(c.Value)
		}
	}
	if raw != "" && a.Store != nil {
		_ = a.Store.RevokeRefreshToken(r.Context(), auth.HashToken(raw))
	}
	http.SetCookie(w, &http.Cookie{
		Name:     "loco_refresh",
		Value:    "",
		Path:     "/api/auth",
		HttpOnly: true,
		MaxAge:   -1,
	})
	JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (a *API) me(w http.ResponseWriter, r *http.Request) {
	user, err := a.Store.GetUserPrivate(r.Context(), userIDFromCtx(r.Context()))
	if err != nil {
		a.failed(w, err)
		return
	}
	JSON(w, http.StatusOK, map[string]any{"data": user})
}

func (a *API) users(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query().Get("q")
	limit := queryInt(r, "limit", 30)
	offset := queryInt(r, "offset", 0)
	users, err := a.Store.ListUsers(r.Context(), userIDFromCtx(r.Context()), q, limit, offset)
	if err != nil {
		a.failed(w, err)
		return
	}
	JSON(w, http.StatusOK, map[string]any{"data": users})
}

func (a *API) handleUsersSubpath(w http.ResponseWriter, r *http.Request) {
	rest := strings.TrimPrefix(r.URL.Path, "/api/users/")
	parts := strings.Split(strings.Trim(rest, "/"), "/")
	if len(parts) != 2 {
		errorJSON(w, http.StatusNotFound, "not_found", "Маршрут не найден")
		return
	}
	targetID, action := parts[0], parts[1]
	viewerID := userIDFromCtx(r.Context())

	switch action {
	case "follow":
		if viewerID == "" {
			errorJSON(w, http.StatusUnauthorized, "unauthorized", "Требуется авторизация")
			return
		}
		if r.Method == http.MethodPost {
			created, err := a.Store.FollowUser(r.Context(), viewerID, targetID)
			if err != nil {
				a.failed(w, err)
				return
			}
			if created {
				me, err := a.Store.GetUserPrivate(r.Context(), viewerID)
				if err == nil {
					a.notifyUser(r.Context(), targetID, viewerID, "follow", "user", viewerID, fmt.Sprintf("%s подписался(ась) на вас", me.DisplayName))
				}
			}
			JSON(w, http.StatusOK, map[string]any{"following": true})
		} else if r.Method == http.MethodDelete {
			if err := a.Store.UnfollowUser(r.Context(), viewerID, targetID); err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]any{"following": false})
		} else {
			methodNotAllowed(w, "POST, DELETE")
		}
	case "followers", "following":
		if r.Method != http.MethodGet {
			methodNotAllowed(w, http.MethodGet)
			return
		}
		users, err := a.Store.ListFollows(r.Context(), targetID, viewerID, action)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusOK, map[string]any{"data": users})
	default:
		errorJSON(w, http.StatusNotFound, "not_found", "Маршрут не найден")
	}
}

func (a *API) getProfileByUsername(w http.ResponseWriter, r *http.Request) {
	identifier := strings.TrimPrefix(r.URL.Path, "/api/profile/")
	if identifier == "" || strings.Contains(identifier, "/") {
		errorJSON(w, http.StatusNotFound, "not_found", "Профиль не найден")
		return
	}
	viewerID := userIDFromCtx(r.Context())
	user, err := a.Store.GetProfile(r.Context(), identifier, viewerID)
	if err != nil {
		a.failed(w, err)
		return
	}
	posts, err := a.Store.ListPosts(r.Context(), viewerID, "all", user.ID, 30, 0)
	if err != nil {
		a.failed(w, err)
		return
	}
	JSON(w, http.StatusOK, map[string]any{"data": map[string]any{"user": user, "posts": posts}})
}

func (a *API) handleMyProfile(w http.ResponseWriter, r *http.Request) {
	uid := userIDFromCtx(r.Context())
	if r.Method == http.MethodGet {
		a.me(w, r)
		return
	}
	if r.Method != http.MethodPatch && r.Method != http.MethodPut {
		methodNotAllowed(w, "GET, PATCH, PUT")
		return
	}
	var req struct {
		DisplayName *string `json:"displayName"`
		Bio         *string `json:"bio"`
		AvatarURL   *string `json:"avatarUrl"`
		AvatarKey   *string `json:"avatarKey"`
		Phone       *string `json:"phone"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	updated, err := a.Store.UpdateProfile(r.Context(), uid, store.UpdateProfileInput{
		DisplayName: req.DisplayName,
		Bio:         req.Bio,
		AvatarURL:   req.AvatarURL,
		AvatarKey:   req.AvatarKey,
		Phone:       req.Phone,
	})
	if err != nil {
		a.failed(w, err)
		return
	}
	JSON(w, http.StatusOK, map[string]any{"data": updated})
}

var allowedUploadExt = map[string]string{
	".jpg":  "image",
	".jpeg": "image",
	".png":  "image",
	".webp": "image",
	".gif":  "image",
	".mp3":  "audio",
	".wav":  "audio",
	".ogg":  "audio",
	".m4a":  "audio",
	".mp4":  "video",
	".webm": "video",
}

// uploadFile checks the extension and detected media category before storing a random filename.
func (a *API) uploadFile(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 64<<20)
	if err := r.ParseMultipartForm(16 << 20); err != nil {
		errorJSON(w, http.StatusBadRequest, "upload_too_large", "Файл слишком большой или повреждён (максимум 64 МБ)")
		return
	}
	defer r.MultipartForm.RemoveAll()
	file, header, err := r.FormFile("file")
	if err != nil {
		errorJSON(w, http.StatusBadRequest, "missing_file", "Выберите файл для загрузки")
		return
	}
	defer file.Close()

	ext := strings.ToLower(filepath.Ext(header.Filename))
	kind, ok := allowedUploadExt[ext]
	if !ok {
		errorJSON(w, http.StatusBadRequest, "unsupported_file", "Неподдерживаемый формат файла")
		return
	}
	head := make([]byte, 512)
	n, _ := io.ReadFull(file, head)
	head = head[:n]
	detected := http.DetectContentType(head)
	validContent := strings.HasPrefix(detected, kind+"/")
	if kind == "audio" && detected == "application/ogg" {
		validContent = true
	}
	// M4A uses the MP4 container; its audio-specific brand is not detected by http.
	if ext == ".m4a" && len(head) >= 12 && string(head[4:8]) == "ftyp" {
		validContent = detected == "video/mp4" || string(head[8:12]) == "M4A " || string(head[8:12]) == "M4B "
	}
	if !validContent {
		errorJSON(w, http.StatusBadRequest, "invalid_file_content", "Содержимое файла не соответствует выбранному формату")
		return
	}

	uploadsDir := a.UploadsDir
	if uploadsDir == "" {
		uploadsDir = filepath.Join(".runtime", "uploads")
	}
	if err := os.MkdirAll(uploadsDir, 0755); err != nil {
		errorJSON(w, http.StatusInternalServerError, "storage_error", "Не удалось сохранить файл")
		return
	}
	id, err := auth.NewUUID()
	if err != nil {
		errorJSON(w, http.StatusInternalServerError, "storage_error", "Ошибка генерации имени файла")
		return
	}
	name := id + ext
	dstPath := filepath.Join(uploadsDir, name)
	dst, err := os.OpenFile(dstPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0644)
	if err != nil {
		errorJSON(w, http.StatusInternalServerError, "storage_error", "Не удалось записать файл")
		return
	}
	defer dst.Close()
	if _, err := dst.Write(head); err != nil {
		errorJSON(w, http.StatusInternalServerError, "storage_error", "Ошибка записи файла")
		return
	}
	written, err := io.Copy(dst, file)
	if err != nil {
		errorJSON(w, http.StatusInternalServerError, "storage_error", "Ошибка сохранения файла")
		return
	}
	JSON(w, http.StatusOK, map[string]any{
		"data": map[string]any{
			"url":  "/uploads/" + name,
			"kind": kind,
			"size": int64(len(head)) + written,
		},
	})
}
