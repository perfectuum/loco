package ws

import (
	"encoding/json"
	"testing"
	"time"
)

func TestHubPresenceAndTargetedDelivery(t *testing.T) {
	hub := NewHub()
	c1 := &Client{UserID: "u1", Hub: hub, Send: make(chan []byte, 8)}
	c2 := &Client{UserID: "u2", Hub: hub, Send: make(chan []byte, 8)}

	hub.Register(c1)
	if !hub.IsOnline("u1") {
		t.Fatal("expected u1 to be online")
	}
	// Drain init and presence
	<-c1.Send
	<-c1.Send

	hub.Register(c2)
	<-c2.Send // init
	<-c2.Send // presence u2
	<-c1.Send // presence u2

	hub.SendToUsers([]string{"u2"}, Event{Type: "message:new", Data: map[string]string{"body": "hello"}})
	select {
	case msg := <-c2.Send:
		var ev Event
		if err := json.Unmarshal(msg, &ev); err != nil || ev.Type != "message:new" {
			t.Fatalf("unexpected event: %s", string(msg))
		}
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for message")
	}
	select {
	case unexpected := <-c1.Send:
		t.Fatalf("did not expect message on u1: %s", string(unexpected))
	default:
	}

	hub.Unregister(c1)
	if hub.IsOnline("u1") {
		t.Fatal("expected u1 offline after unregister")
	}
}
