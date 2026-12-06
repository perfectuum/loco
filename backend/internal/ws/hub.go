package ws

import (
	"encoding/json"
	"log/slog"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

type Event struct {
	Type string `json:"type"`
	Data any    `json:"data,omitempty"`
}

type IncomingMessage struct {
	Type   string `json:"type"`
	ChatID string `json:"chatId"`
}

type Client struct {
	UserID string
	Hub    *Hub
	Conn   *websocket.Conn
	Send   chan []byte
}

type Hub struct {
	mu      sync.RWMutex
	clients map[string]map[*Client]struct{}
	OnEvent func(userID string, msg IncomingMessage)
}

func NewHub() *Hub {
	return &Hub{
		clients: make(map[string]map[*Client]struct{}),
	}
}

// Register tracks a client connection and broadcasts presence when a user comes online.
func (h *Hub) Register(client *Client) {
	h.mu.Lock()
	set, ok := h.clients[client.UserID]
	if !ok {
		set = make(map[*Client]struct{})
		h.clients[client.UserID] = set
	}
	wasOffline := len(set) == 0
	set[client] = struct{}{}
	onlineList := h.onlineIDsLocked()
	h.mu.Unlock()

	h.sendToClient(client, Event{
		Type: "presence:init",
		Data: map[string]any{"onlineUsers": onlineList},
	})
	if wasOffline {
		h.BroadcastAll(Event{
			Type: "presence",
			Data: map[string]any{"userId": client.UserID, "online": true},
		})
	}
}

// Unregister removes a connection and announces offline status after the last one closes.
func (h *Hub) Unregister(client *Client) {
	h.mu.Lock()
	set, ok := h.clients[client.UserID]
	wentOffline := false
	if ok {
		if _, exists := set[client]; exists {
			delete(set, client)
			close(client.Send)
			if len(set) == 0 {
				delete(h.clients, client.UserID)
				wentOffline = true
			}
		}
	}
	h.mu.Unlock()

	if wentOffline {
		h.BroadcastAll(Event{
			Type: "presence",
			Data: map[string]any{"userId": client.UserID, "online": false},
		})
	}
}

func (h *Hub) IsOnline(userID string) bool {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.clients[userID]) > 0
}

func (h *Hub) OnlineUserIDs() []string {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return h.onlineIDsLocked()
}

func (h *Hub) onlineIDsLocked() []string {
	ids := make([]string, 0, len(h.clients))
	for uid, set := range h.clients {
		if len(set) > 0 {
			ids = append(ids, uid)
		}
	}
	return ids
}

// SendToUsers delivers an event to the active connections of the specified users.
func (h *Hub) SendToUsers(userIDs []string, event Event) {
	payload, err := json.Marshal(event)
	if err != nil {
		return
	}
	h.mu.RLock()
	var targets []*Client
	seen := make(map[string]struct{}, len(userIDs))
	for _, uid := range userIDs {
		if _, dup := seen[uid]; dup {
			continue
		}
		seen[uid] = struct{}{}
		for c := range h.clients[uid] {
			targets = append(targets, c)
		}
	}
	h.mu.RUnlock()

	for _, c := range targets {
		select {
		case c.Send <- payload:
		default:
			slog.Warn("dropping ws message for slow client", "userId", c.UserID)
		}
	}
}

func (h *Hub) BroadcastAll(event Event) {
	payload, err := json.Marshal(event)
	if err != nil {
		return
	}
	h.mu.RLock()
	var targets []*Client
	for _, set := range h.clients {
		for c := range set {
			targets = append(targets, c)
		}
	}
	h.mu.RUnlock()

	for _, c := range targets {
		select {
		case c.Send <- payload:
		default:
		}
	}
}

func (h *Hub) sendToClient(c *Client, event Event) {
	payload, err := json.Marshal(event)
	if err != nil {
		return
	}
	select {
	case c.Send <- payload:
	default:
	}
}

// WritePump serializes outgoing events and periodic WebSocket pings.
func (c *Client) WritePump() {
	ticker := time.NewTicker(25 * time.Second)
	defer func() {
		ticker.Stop()
		_ = c.Conn.Close()
	}()
	for {
		select {
		case msg, ok := <-c.Send:
			_ = c.Conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if !ok {
				_ = c.Conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.Conn.WriteMessage(websocket.TextMessage, msg); err != nil {
				return
			}
		case <-ticker.C:
			_ = c.Conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := c.Conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

// ReadPump receives client events and forwards them to the hub callback.
func (c *Client) ReadPump() {
	defer func() {
		c.Hub.Unregister(c)
		_ = c.Conn.Close()
	}()
	c.Conn.SetReadLimit(16 * 1024)
	_ = c.Conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	c.Conn.SetPongHandler(func(string) error {
		return c.Conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	})
	for {
		_, data, err := c.Conn.ReadMessage()
		if err != nil {
			break
		}
		var incoming IncomingMessage
		if err := json.Unmarshal(data, &incoming); err != nil {
			continue
		}
		if c.Hub.OnEvent != nil && incoming.Type != "" {
			c.Hub.OnEvent(c.UserID, incoming)
		}
	}
}
