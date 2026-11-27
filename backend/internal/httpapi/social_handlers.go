package httpapi

import (
	"fmt"
	"net/http"
	"strings"
)

func (a *API) handlePosts(w http.ResponseWriter, r *http.Request) {
	viewerID := userIDFromCtx(r.Context())
	switch r.Method {
	case http.MethodGet:
		tab := r.URL.Query().Get("tab")
		authorID := r.URL.Query().Get("authorId")
		limit := queryInt(r, "limit", 20)
		offset := queryInt(r, "offset", 0)
		posts, err := a.Store.ListPosts(r.Context(), viewerID, tab, authorID, limit, offset)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusOK, map[string]any{"data": posts})
	case http.MethodPost:
		if viewerID == "" {
			errorJSON(w, http.StatusUnauthorized, "unauthorized", "Требуется авторизация")
			return
		}
		var req struct {
			Body      string `json:"body"`
			ImageURL  string `json:"imageUrl"`
			VideoURL  string `json:"videoUrl"`
			LinkURL   string `json:"linkUrl"`
			LinkTitle string `json:"linkTitle"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		post, err := a.Store.CreatePost(r.Context(), viewerID, req.Body, req.ImageURL, req.VideoURL, req.LinkURL, req.LinkTitle)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusCreated, map[string]any{"data": post})
	default:
		methodNotAllowed(w, "GET, POST")
	}
}

func (a *API) handlePostsSubpath(w http.ResponseWriter, r *http.Request) {
	rest := strings.TrimPrefix(r.URL.Path, "/api/posts/")
	parts := strings.Split(strings.Trim(rest, "/"), "/")
	if len(parts) == 0 || parts[0] == "" {
		errorJSON(w, http.StatusNotFound, "not_found", "Публикация не найдена")
		return
	}
	postID := parts[0]
	viewerID := userIDFromCtx(r.Context())

	if len(parts) == 1 {
		switch r.Method {
		case http.MethodGet:
			post, err := a.Store.GetPost(r.Context(), postID, viewerID)
			if err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]any{"data": post})
		case http.MethodDelete:
			if viewerID == "" {
				errorJSON(w, http.StatusUnauthorized, "unauthorized", "Требуется авторизация")
				return
			}
			if err := a.Store.DeletePost(r.Context(), postID, viewerID); err != nil {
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
		if viewerID == "" {
			errorJSON(w, http.StatusUnauthorized, "unauthorized", "Требуется авторизация")
			return
		}
		switch r.Method {
		case http.MethodPost:
			authorID, created, err := a.Store.LikePost(r.Context(), postID, viewerID)
			if err != nil {
				a.failed(w, err)
				return
			}
			if created {
				if me, err := a.Store.GetUserPrivate(r.Context(), viewerID); err == nil {
					a.notifyUser(r.Context(), authorID, viewerID, "post_like", "post", postID, fmt.Sprintf("%s оценил(а) вашу публикацию", me.DisplayName))
				}
			}
			JSON(w, http.StatusOK, map[string]bool{"liked": true})
		case http.MethodDelete:
			if err := a.Store.UnlikePost(r.Context(), postID, viewerID); err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]bool{"liked": false})
		default:
			methodNotAllowed(w, "POST, DELETE")
		}
		return
	}

	if len(parts) == 2 && parts[1] == "comments" {
		switch r.Method {
		case http.MethodGet:
			comments, err := a.Store.ListPostComments(r.Context(), postID)
			if err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]any{"data": comments})
		case http.MethodPost:
			if viewerID == "" {
				errorJSON(w, http.StatusUnauthorized, "unauthorized", "Требуется авторизация")
				return
			}
			var req struct {
				Body string `json:"body"`
			}
			if !decodeJSON(w, r, &req) {
				return
			}
			comment, authorID, err := a.Store.CreatePostComment(r.Context(), postID, viewerID, req.Body)
			if err != nil {
				a.failed(w, err)
				return
			}
			a.notifyUser(r.Context(), authorID, viewerID, "post_comment", "post", postID, fmt.Sprintf("%s прокомментировал(а) публикацию", comment.Author.DisplayName))
			JSON(w, http.StatusCreated, map[string]any{"data": comment})
		default:
			methodNotAllowed(w, "GET, POST")
		}
		return
	}

	errorJSON(w, http.StatusNotFound, "not_found", "Маршрут не найден")
}

func (a *API) listNews(w http.ResponseWriter, r *http.Request) {
	cat := r.URL.Query().Get("category")
	q := r.URL.Query().Get("q")
	limit := queryInt(r, "limit", 20)
	offset := queryInt(r, "offset", 0)
	items, err := a.Store.ListNews(r.Context(), cat, q, limit, offset)
	if err != nil {
		a.failed(w, err)
		return
	}
	JSON(w, http.StatusOK, map[string]any{"data": items})
}

func (a *API) popularNews(w http.ResponseWriter, r *http.Request) {
	items, err := a.Store.ListPopularNews(r.Context(), 5)
	if err != nil {
		a.failed(w, err)
		return
	}
	JSON(w, http.StatusOK, map[string]any{"data": items})
}

func (a *API) getNews(w http.ResponseWriter, r *http.Request) {
	id := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/news/"), "/")
	if id == "" || strings.Contains(id, "/") {
		errorJSON(w, http.StatusNotFound, "not_found", "Новость не найдена")
		return
	}
	item, err := a.Store.GetNewsItem(r.Context(), id)
	if err != nil {
		a.failed(w, err)
		return
	}
	JSON(w, http.StatusOK, map[string]any{"data": item})
}

func (a *API) search(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query().Get("q")
	kind := r.URL.Query().Get("type")
	limit := queryInt(r, "limit", 12)
	res, err := a.Store.SearchAll(r.Context(), userIDFromCtx(r.Context()), q, kind, limit)
	if err != nil {
		a.failed(w, err)
		return
	}
	JSON(w, http.StatusOK, map[string]any{"data": res})
}

func (a *API) listNotifications(w http.ResponseWriter, r *http.Request) {
	limit := queryInt(r, "limit", 30)
	offset := queryInt(r, "offset", 0)
	list, unread, err := a.Store.ListNotifications(r.Context(), userIDFromCtx(r.Context()), limit, offset)
	if err != nil {
		a.failed(w, err)
		return
	}
	JSON(w, http.StatusOK, map[string]any{"data": list, "meta": map[string]int{"unreadCount": unread}})
}

func (a *API) readAllNotifications(w http.ResponseWriter, r *http.Request) {
	if err := a.Store.MarkAllNotificationsRead(r.Context(), userIDFromCtx(r.Context())); err != nil {
		a.failed(w, err)
		return
	}
	JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (a *API) readNotification(w http.ResponseWriter, r *http.Request) {
	rest := strings.TrimPrefix(r.URL.Path, "/api/notifications/")
	parts := strings.Split(strings.Trim(rest, "/"), "/")
	if len(parts) != 2 || parts[1] != "read" {
		errorJSON(w, http.StatusNotFound, "not_found", "Уведомление не найдено")
		return
	}
	if err := a.Store.MarkNotificationRead(r.Context(), parts[0], userIDFromCtx(r.Context())); err != nil {
		a.failed(w, err)
		return
	}
	JSON(w, http.StatusOK, map[string]bool{"ok": true})
}
