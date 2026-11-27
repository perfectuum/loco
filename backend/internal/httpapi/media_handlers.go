package httpapi

import (
	"fmt"
	"net/http"
	"strings"
)

func (a *API) handleTracks(w http.ResponseWriter, r *http.Request) {
	uid := userIDFromCtx(r.Context())
	switch r.Method {
	case http.MethodGet:
		q := r.URL.Query().Get("q")
		liked := r.URL.Query().Get("liked") == "1" || r.URL.Query().Get("liked") == "true"
		history := r.URL.Query().Get("history") == "1" || r.URL.Query().Get("history") == "true"
		limit := queryInt(r, "limit", 50)
		offset := queryInt(r, "offset", 0)
		tracks, err := a.Store.ListTracks(r.Context(), uid, q, liked, history, limit, offset)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusOK, map[string]any{"data": tracks})
	case http.MethodPost:
		if uid == "" {
			errorJSON(w, http.StatusUnauthorized, "unauthorized", "Требуется авторизация")
			return
		}
		var req struct {
			Title           string `json:"title"`
			Artist          string `json:"artist"`
			CoverURL        string `json:"coverUrl"`
			AudioURL        string `json:"audioUrl"`
			DurationSeconds int    `json:"durationSeconds"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		tr, err := a.Store.CreateTrack(r.Context(), uid, req.Title, req.Artist, req.CoverURL, req.AudioURL, req.DurationSeconds)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusCreated, map[string]any{"data": tr})
	default:
		methodNotAllowed(w, "GET, POST")
	}
}

func (a *API) handleTracksSubpath(w http.ResponseWriter, r *http.Request) {
	uid := userIDFromCtx(r.Context())
	rest := strings.TrimPrefix(r.URL.Path, "/api/tracks/")
	parts := strings.Split(strings.Trim(rest, "/"), "/")
	if len(parts) != 2 {
		errorJSON(w, http.StatusNotFound, "not_found", "Маршрут не найден")
		return
	}
	trackID, action := parts[0], parts[1]
	switch action {
	case "like":
		if r.Method == http.MethodPost {
			if err := a.Store.LikeTrack(r.Context(), trackID, uid); err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]bool{"liked": true})
		} else if r.Method == http.MethodDelete {
			if err := a.Store.UnlikeTrack(r.Context(), trackID, uid); err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]bool{"liked": false})
		} else {
			methodNotAllowed(w, "POST, DELETE")
		}
	case "play":
		if r.Method != http.MethodPost {
			methodNotAllowed(w, http.MethodPost)
			return
		}
		if err := a.Store.RecordTrackPlay(r.Context(), trackID, uid); err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusOK, map[string]bool{"ok": true})
	default:
		errorJSON(w, http.StatusNotFound, "not_found", "Маршрут не найден")
	}
}

func (a *API) handlePlaylists(w http.ResponseWriter, r *http.Request) {
	uid := userIDFromCtx(r.Context())
	switch r.Method {
	case http.MethodGet:
		list, err := a.Store.ListPlaylists(r.Context(), uid)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusOK, map[string]any{"data": list})
	case http.MethodPost:
		var req struct {
			Title       string `json:"title"`
			Description string `json:"description"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		pl, err := a.Store.CreatePlaylist(r.Context(), uid, req.Title, req.Description)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusCreated, map[string]any{"data": pl})
	default:
		methodNotAllowed(w, "GET, POST")
	}
}

func (a *API) handlePlaylistsSubpath(w http.ResponseWriter, r *http.Request) {
	uid := userIDFromCtx(r.Context())
	rest := strings.TrimPrefix(r.URL.Path, "/api/playlists/")
	parts := strings.Split(strings.Trim(rest, "/"), "/")
	if len(parts) == 0 || parts[0] == "" {
		errorJSON(w, http.StatusNotFound, "not_found", "Плейлист не найден")
		return
	}
	playlistID := parts[0]

	if len(parts) == 1 {
		switch r.Method {
		case http.MethodPatch, http.MethodPut:
			var req struct {
				Title       string `json:"title"`
				Description string `json:"description"`
			}
			if !decodeJSON(w, r, &req) {
				return
			}
			pl, err := a.Store.UpdatePlaylist(r.Context(), playlistID, uid, req.Title, req.Description)
			if err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]any{"data": pl})
		case http.MethodDelete:
			if err := a.Store.DeletePlaylist(r.Context(), playlistID, uid); err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]bool{"ok": true})
		default:
			methodNotAllowed(w, "PATCH, PUT, DELETE")
		}
		return
	}

	if len(parts) == 2 && parts[1] == "tracks" {
		if r.Method != http.MethodPost {
			methodNotAllowed(w, http.MethodPost)
			return
		}
		var req struct {
			TrackID string `json:"trackId"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		if err := a.Store.AddTrackToPlaylist(r.Context(), playlistID, uid, req.TrackID); err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}

	if len(parts) == 3 && parts[1] == "tracks" {
		if r.Method != http.MethodDelete {
			methodNotAllowed(w, http.MethodDelete)
			return
		}
		if err := a.Store.RemoveTrackFromPlaylist(r.Context(), playlistID, uid, parts[2]); err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}

	errorJSON(w, http.StatusNotFound, "not_found", "Маршрут не найден")
}

func (a *API) handleVideos(w http.ResponseWriter, r *http.Request) {
	uid := userIDFromCtx(r.Context())
	switch r.Method {
	case http.MethodGet:
		q := r.URL.Query().Get("q")
		cat := r.URL.Query().Get("category")
		history := r.URL.Query().Get("history") == "1" || r.URL.Query().Get("history") == "true"
		limit := queryInt(r, "limit", 24)
		offset := queryInt(r, "offset", 0)
		videos, err := a.Store.ListVideos(r.Context(), uid, q, cat, history, limit, offset)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusOK, map[string]any{"data": videos})
	case http.MethodPost:
		if uid == "" {
			errorJSON(w, http.StatusUnauthorized, "unauthorized", "Требуется авторизация")
			return
		}
		var req struct {
			Title           string `json:"title"`
			Description     string `json:"description"`
			VideoURL        string `json:"videoUrl"`
			ThumbnailURL    string `json:"thumbnailUrl"`
			Category        string `json:"category"`
			DurationSeconds int    `json:"durationSeconds"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		v, err := a.Store.CreateVideo(r.Context(), uid, req.Title, req.Description, req.VideoURL, req.ThumbnailURL, req.Category, req.DurationSeconds)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusCreated, map[string]any{"data": v})
	default:
		methodNotAllowed(w, "GET, POST")
	}
}

func (a *API) handleVideosSubpath(w http.ResponseWriter, r *http.Request) {
	uid := userIDFromCtx(r.Context())
	rest := strings.TrimPrefix(r.URL.Path, "/api/videos/")
	parts := strings.Split(strings.Trim(rest, "/"), "/")
	if len(parts) == 0 || parts[0] == "" {
		errorJSON(w, http.StatusNotFound, "not_found", "Видео не найдено")
		return
	}
	videoID := parts[0]

	if len(parts) == 1 {
		switch r.Method {
		case http.MethodGet:
			video, err := a.Store.GetVideo(r.Context(), videoID, uid)
			if err != nil {
				a.failed(w, err)
				return
			}
			recs, err := a.Store.RecommendedVideos(r.Context(), video.ID, video.Category, uid, 6)
			if err != nil {
				a.failed(w, err)
				return
			}
			comments, err := a.Store.ListVideoComments(r.Context(), video.ID)
			if err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]any{
				"data": map[string]any{
					"video":       video,
					"recommended": recs,
					"comments":    comments,
				},
			})
		case http.MethodDelete:
			if uid == "" {
				errorJSON(w, http.StatusUnauthorized, "unauthorized", "Требуется авторизация")
				return
			}
			if err := a.Store.DeleteVideo(r.Context(), videoID, uid); err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]bool{"ok": true})
		default:
			methodNotAllowed(w, "GET, DELETE")
		}
		return
	}

	if len(parts) == 2 && parts[1] == "view" {
		if r.Method != http.MethodPost {
			methodNotAllowed(w, http.MethodPost)
			return
		}
		views, err := a.Store.RecordVideoView(r.Context(), videoID, uid)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusOK, map[string]int{"viewsCount": views})
		return
	}

	if len(parts) == 2 && parts[1] == "like" {
		if uid == "" {
			errorJSON(w, http.StatusUnauthorized, "unauthorized", "Требуется авторизация")
			return
		}
		if r.Method == http.MethodPost {
			authorID, created, err := a.Store.LikeVideo(r.Context(), videoID, uid)
			if err != nil {
				a.failed(w, err)
				return
			}
			if created {
				if me, err := a.Store.GetUserPrivate(r.Context(), uid); err == nil {
					a.notifyUser(r.Context(), authorID, uid, "video_like", "video", videoID, fmt.Sprintf("%s оценил(а) ваше видео", me.DisplayName))
				}
			}
			JSON(w, http.StatusOK, map[string]bool{"liked": true})
		} else if r.Method == http.MethodDelete {
			if err := a.Store.UnlikeVideo(r.Context(), videoID, uid); err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]bool{"liked": false})
		} else {
			methodNotAllowed(w, "POST, DELETE")
		}
		return
	}

	if len(parts) == 2 && parts[1] == "comments" {
		switch r.Method {
		case http.MethodGet:
			list, err := a.Store.ListVideoComments(r.Context(), videoID)
			if err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]any{"data": list})
		case http.MethodPost:
			if uid == "" {
				errorJSON(w, http.StatusUnauthorized, "unauthorized", "Требуется авторизация")
				return
			}
			var req struct {
				Body string `json:"body"`
			}
			if !decodeJSON(w, r, &req) {
				return
			}
			c, authorID, err := a.Store.CreateVideoComment(r.Context(), videoID, uid, req.Body)
			if err != nil {
				a.failed(w, err)
				return
			}
			a.notifyUser(r.Context(), authorID, uid, "video_comment", "video", videoID, fmt.Sprintf("%s прокомментировал(а) видео", c.Author.DisplayName))
			JSON(w, http.StatusCreated, map[string]any{"data": c})
		default:
			methodNotAllowed(w, "GET, POST")
		}
		return
	}

	errorJSON(w, http.StatusNotFound, "not_found", "Маршрут не найден")
}

func (a *API) handleImages(w http.ResponseWriter, r *http.Request) {
	uid := userIDFromCtx(r.Context())
	switch r.Method {
	case http.MethodGet:
		q := r.URL.Query().Get("q")
		cat := r.URL.Query().Get("category")
		boardID := r.URL.Query().Get("boardId")
		limit := queryInt(r, "limit", 30)
		offset := queryInt(r, "offset", 0)
		pins, err := a.Store.ListImages(r.Context(), uid, q, cat, boardID, limit, offset)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusOK, map[string]any{"data": pins})
	case http.MethodPost:
		if uid == "" {
			errorJSON(w, http.StatusUnauthorized, "unauthorized", "Требуется авторизация")
			return
		}
		var req struct {
			Title       string `json:"title"`
			Description string `json:"description"`
			ImageURL    string `json:"imageUrl"`
			Category    string `json:"category"`
			Width       int    `json:"width"`
			Height      int    `json:"height"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		pin, err := a.Store.CreateImage(r.Context(), uid, req.Title, req.Description, req.ImageURL, req.Category, req.Width, req.Height)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusCreated, map[string]any{"data": pin})
	default:
		methodNotAllowed(w, "GET, POST")
	}
}

func (a *API) handleImagesSubpath(w http.ResponseWriter, r *http.Request) {
	uid := userIDFromCtx(r.Context())
	rest := strings.TrimPrefix(r.URL.Path, "/api/images/")
	parts := strings.Split(strings.Trim(rest, "/"), "/")
	if len(parts) == 0 || parts[0] == "" {
		errorJSON(w, http.StatusNotFound, "not_found", "Изображение не найдено")
		return
	}
	imageID := parts[0]

	if len(parts) == 1 {
		switch r.Method {
		case http.MethodGet:
			pin, err := a.Store.GetImage(r.Context(), imageID, uid)
			if err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]any{"data": pin})
		case http.MethodDelete:
			if uid == "" {
				errorJSON(w, http.StatusUnauthorized, "unauthorized", "Требуется авторизация")
				return
			}
			if err := a.Store.DeleteImage(r.Context(), imageID, uid); err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]bool{"ok": true})
		default:
			methodNotAllowed(w, "GET, DELETE")
		}
		return
	}

	if len(parts) == 2 && parts[1] == "like" {
		if uid == "" {
			errorJSON(w, http.StatusUnauthorized, "unauthorized", "Требуется авторизация")
			return
		}
		if r.Method == http.MethodPost {
			authorID, created, err := a.Store.LikeImage(r.Context(), imageID, uid)
			if err != nil {
				a.failed(w, err)
				return
			}
			if created {
				if me, err := a.Store.GetUserPrivate(r.Context(), uid); err == nil {
					a.notifyUser(r.Context(), authorID, uid, "image_like", "image", imageID, fmt.Sprintf("%s оценил(а) ваше изображение", me.DisplayName))
				}
			}
			JSON(w, http.StatusOK, map[string]bool{"liked": true})
		} else if r.Method == http.MethodDelete {
			if err := a.Store.UnlikeImage(r.Context(), imageID, uid); err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]bool{"liked": false})
		} else {
			methodNotAllowed(w, "POST, DELETE")
		}
		return
	}

	errorJSON(w, http.StatusNotFound, "not_found", "Маршрут не найден")
}

func (a *API) handleBoards(w http.ResponseWriter, r *http.Request) {
	uid := userIDFromCtx(r.Context())
	switch r.Method {
	case http.MethodGet:
		boards, err := a.Store.ListBoards(r.Context(), uid)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusOK, map[string]any{"data": boards})
	case http.MethodPost:
		var req struct {
			Title       string `json:"title"`
			Description string `json:"description"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		board, err := a.Store.CreateBoard(r.Context(), uid, req.Title, req.Description)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusCreated, map[string]any{"data": board})
	default:
		methodNotAllowed(w, "GET, POST")
	}
}

func (a *API) handleBoardsSubpath(w http.ResponseWriter, r *http.Request) {
	uid := userIDFromCtx(r.Context())
	rest := strings.TrimPrefix(r.URL.Path, "/api/boards/")
	parts := strings.Split(strings.Trim(rest, "/"), "/")
	if len(parts) == 0 || parts[0] == "" {
		errorJSON(w, http.StatusNotFound, "not_found", "Доска не найдена")
		return
	}
	boardID := parts[0]

	if len(parts) == 1 {
		switch r.Method {
		case http.MethodPatch, http.MethodPut:
			var req struct {
				Title       string `json:"title"`
				Description string `json:"description"`
			}
			if !decodeJSON(w, r, &req) {
				return
			}
			board, err := a.Store.RenameBoard(r.Context(), boardID, uid, req.Title, req.Description)
			if err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]any{"data": board})
		case http.MethodDelete:
			if err := a.Store.DeleteBoard(r.Context(), boardID, uid); err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]bool{"ok": true})
		default:
			methodNotAllowed(w, "PATCH, PUT, DELETE")
		}
		return
	}

	if len(parts) == 2 && parts[1] == "images" {
		if r.Method != http.MethodPost {
			methodNotAllowed(w, http.MethodPost)
			return
		}
		var req struct {
			ImageID string `json:"imageId"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		if err := a.Store.SaveImageToBoard(r.Context(), boardID, uid, req.ImageID); err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusOK, map[string]bool{"saved": true})
		return
	}

	if len(parts) == 3 && parts[1] == "images" {
		if r.Method != http.MethodDelete {
			methodNotAllowed(w, http.MethodDelete)
			return
		}
		if err := a.Store.RemoveImageFromBoard(r.Context(), boardID, uid, parts[2]); err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusOK, map[string]bool{"saved": false})
		return
	}

	errorJSON(w, http.StatusNotFound, "not_found", "Маршрут не найден")
}
