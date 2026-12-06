package httpapi

import (
	"context"
	"net/http"
	"strings"
	"time"

	"loco/backend/internal/ws"

	"github.com/gorilla/websocket"
)

var wsUpgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 4096,
	CheckOrigin: func(r *http.Request) bool {
		return true
	},
}

func (a *API) handleChats(w http.ResponseWriter, r *http.Request) {
	uid := userIDFromCtx(r.Context())
	switch r.Method {
	case http.MethodGet:
		if r.URL.RawQuery != "" {
			errorJSON(w, http.StatusBadRequest, "invalid_query", "Параметры запроса не поддерживаются")
			return
		}
		chats, err := a.Store.ChatsForUser(r.Context(), uid)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusOK, map[string]any{"data": chats, "meta": map[string]string{"userId": uid}})
	case http.MethodPost:
		var req struct {
			Kind         string   `json:"kind"`
			TargetUserID string   `json:"targetUserId"`
			Title        string   `json:"title"`
			MemberIDs    []string `json:"memberIds"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		if req.Kind == "group" {
			chat, err := a.Store.CreateGroupChat(r.Context(), uid, req.Title, req.MemberIDs)
			if err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusCreated, map[string]any{"data": chat})
			return
		}
		chat, err := a.Store.CreateOrGetDirectChat(r.Context(), uid, req.TargetUserID)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusOK, map[string]any{"data": chat})
	default:
		methodNotAllowed(w, "GET, POST")
	}
}

func (a *API) handleChatsSubpath(w http.ResponseWriter, r *http.Request) {
	uid := userIDFromCtx(r.Context())
	rest := strings.TrimPrefix(r.URL.Path, "/api/chats/")
	parts := strings.Split(strings.Trim(rest, "/"), "/")
	if len(parts) != 2 {
		errorJSON(w, http.StatusNotFound, "not_found", "Чат не найден")
		return
	}
	chatID, action := parts[0], parts[1]

	switch action {
	case "messages":
		switch r.Method {
		case http.MethodGet:
			limit := queryInt(r, "limit", 100)
			msgs, err := a.Store.ListMessages(r.Context(), chatID, uid, limit)
			if err != nil {
				a.failed(w, err)
				return
			}
			JSON(w, http.StatusOK, map[string]any{"data": msgs})
		case http.MethodPost:
			var req struct {
				Body      string `json:"body"`
				ImageURL  string `json:"imageUrl"`
				ReplyToID string `json:"replyToId"`
			}
			if !decodeJSON(w, r, &req) {
				return
			}
			msg, err := a.Store.CreateMessage(r.Context(), chatID, uid, req.Body, req.ImageURL, req.ReplyToID)
			if err != nil {
				a.failed(w, err)
				return
			}
			if a.Hub != nil {
				if memberIDs, err := a.Store.ChatMemberIDs(r.Context(), chatID); err == nil {
					a.Hub.SendToUsers(memberIDs, ws.Event{Type: "message:new", Data: msg})
				}
			}
			JSON(w, http.StatusCreated, map[string]any{"data": msg})
		default:
			methodNotAllowed(w, "GET, POST")
		}
	case "read":
		if r.Method != http.MethodPost {
			methodNotAllowed(w, http.MethodPost)
			return
		}
		if err := a.Store.MarkChatRead(r.Context(), chatID, uid); err != nil {
			a.failed(w, err)
			return
		}
		if a.Hub != nil {
			if memberIDs, err := a.Store.ChatMemberIDs(r.Context(), chatID); err == nil {
				a.Hub.SendToUsers(memberIDs, ws.Event{
					Type: "chat:read",
					Data: map[string]string{"chatId": chatID, "userId": uid},
				})
			}
		}
		JSON(w, http.StatusOK, map[string]bool{"ok": true})
	case "members":
		if r.Method != http.MethodGet {
			methodNotAllowed(w, http.MethodGet)
			return
		}
		members, err := a.Store.ListChatMembers(r.Context(), chatID, uid)
		if err != nil {
			a.failed(w, err)
			return
		}
		JSON(w, http.StatusOK, map[string]any{"data": members})
	default:
		errorJSON(w, http.StatusNotFound, "not_found", "Маршрут не найден")
	}
}

func (a *API) handleMessageSubpath(w http.ResponseWriter, r *http.Request) {
	uid := userIDFromCtx(r.Context())
	messageID := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/messages/"), "/")
	if messageID == "" || strings.Contains(messageID, "/") {
		errorJSON(w, http.StatusNotFound, "not_found", "Сообщение не найдено")
		return
	}
	switch r.Method {
	case http.MethodPatch, http.MethodPut:
		var req struct {
			Body string `json:"body"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		msg, err := a.Store.EditMessage(r.Context(), messageID, uid, req.Body)
		if err != nil {
			a.failed(w, err)
			return
		}
		if a.Hub != nil {
			if memberIDs, err := a.Store.ChatMemberIDs(r.Context(), msg.ChatID); err == nil {
				a.Hub.SendToUsers(memberIDs, ws.Event{Type: "message:edit", Data: msg})
			}
		}
		JSON(w, http.StatusOK, map[string]any{"data": msg})
	case http.MethodDelete:
		msg, err := a.Store.DeleteMessage(r.Context(), messageID, uid)
		if err != nil {
			a.failed(w, err)
			return
		}
		if a.Hub != nil {
			if memberIDs, err := a.Store.ChatMemberIDs(r.Context(), msg.ChatID); err == nil {
				a.Hub.SendToUsers(memberIDs, ws.Event{Type: "message:delete", Data: msg})
			}
		}
		JSON(w, http.StatusOK, map[string]any{"data": msg})
	default:
		methodNotAllowed(w, "PATCH, PUT, DELETE")
	}
}

// handleWS authenticates the access token before registering a WebSocket connection.
func (a *API) handleWS(w http.ResponseWriter, r *http.Request) {
	if a.Hub == nil {
		errorJSON(w, http.StatusServiceUnavailable, "ws_unavailable", "WebSocket недоступен")
		return
	}
	claims, ok := a.extractClaims(r)
	if !ok {
		errorJSON(w, http.StatusUnauthorized, "unauthorized", "Требуется авторизация")
		return
	}
	conn, err := wsUpgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	client := &ws.Client{
		UserID: claims.UserID,
		Hub:    a.Hub,
		Conn:   conn,
		Send:   make(chan []byte, 64),
	}
	a.Hub.Register(client)
	go client.WritePump()
	client.ReadPump()
}

// BindHubEvents forwards typing events only to other members of the selected chat.
func (a *API) BindHubEvents() {
	if a.Hub == nil || a.Store == nil {
		return
	}
	a.Hub.OnEvent = func(userID string, msg ws.IncomingMessage) {
		if (msg.Type != "typing:start" && msg.Type != "typing:stop") || msg.ChatID == "" {
			return
		}
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		ok, err := a.Store.IsChatMember(ctx, msg.ChatID, userID)
		if err != nil || !ok {
			return
		}
		memberIDs, err := a.Store.ChatMemberIDs(ctx, msg.ChatID)
		if err != nil {
			return
		}
		var targets []string
		for _, id := range memberIDs {
			if id != userID {
				targets = append(targets, id)
			}
		}
		user, err := a.Store.GetUserPrivate(ctx, userID)
		displayName := ""
		if err == nil {
			displayName = user.DisplayName
		}
		a.Hub.SendToUsers(targets, ws.Event{
			Type: msg.Type,
			Data: map[string]string{
				"chatId":      msg.ChatID,
				"userId":      userID,
				"displayName": displayName,
			},
		})
	}
}
