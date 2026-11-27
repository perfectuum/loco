package store

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

func TestPostgresQueriesAndConstraints(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL is not set")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	db, err := Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Pool.Close()

	users, err := db.Users(ctx)
	if err != nil || len(users) < 2 {
		t.Fatalf("users: %v, count: %d", err, len(users))
	}
	posts, err := db.Posts(ctx)
	if err != nil || len(posts) < 2 {
		t.Fatalf("posts: %v, count: %d", err, len(posts))
	}
	chats, err := db.Chats(ctx)
	if err != nil || len(chats) < 8 || chats[0].MemberCount < 2 {
		t.Fatalf("unexpected chats: %v, %+v", err, chats)
	}

	tracks, err := db.ListTracks(ctx, DemoUserID, "", false, false, 20, 0)
	if err != nil || len(tracks) < 6 {
		t.Fatalf("tracks: %v, count: %d", err, len(tracks))
	}
	videos, err := db.ListVideos(ctx, DemoUserID, "", "", false, 20, 0)
	if err != nil || len(videos) < 6 {
		t.Fatalf("videos: %v, count: %d", err, len(videos))
	}
	images, err := db.ListImages(ctx, DemoUserID, "", "", "", 30, 0)
	if err != nil || len(images) < 12 {
		t.Fatalf("images: %v, count: %d", err, len(images))
	}
	news, err := db.ListNews(ctx, "", "", 20, 0)
	if err != nil || len(news) < 6 {
		t.Fatalf("news: %v, count: %d", err, len(news))
	}
	search, err := db.SearchAll(ctx, DemoUserID, "LOCO", "all", 10)
	if err != nil || (len(search.Users)+len(search.Posts)+len(search.Videos)+len(search.Tracks)+len(search.Images)) == 0 {
		t.Fatalf("expected non-empty search results: %v, %+v", err, search)
	}

	tx, err := db.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `INSERT INTO users(id, username, email, display_name) VALUES ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'constraint_check', 'constraint@example.test', 'Проверка')`); err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		name string
		sql  string
		code string
	}{
		{"unique_username", `INSERT INTO users(id, username, email, display_name) VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'constraint_check', 'other@example.test', 'Другой')`, "23505"},
		{"orphan_post", `INSERT INTO posts(id, author_id, body) VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Текст')`, "23503"},
		{"non_member_message", `INSERT INTO messages(id, chat_id, sender_id, body) VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '10000000-0000-4000-8000-000000000001', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'Текст')`, "23503"},
		{"empty_message", `INSERT INTO messages(id, chat_id, sender_id, body) VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', '  ')`, "23514"},
		{"self_follow", `INSERT INTO follows(follower_id, following_id) VALUES ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001')`, "23514"},
	}
	for _, item := range cases {
		t.Run(item.name, func(t *testing.T) {
			if _, err := tx.Exec(ctx, "SAVEPOINT constraint_case"); err != nil {
				t.Fatal(err)
			}
			_, err := tx.Exec(ctx, item.sql)
			var pgErr *pgconn.PgError
			if !errors.As(err, &pgErr) || pgErr.Code != item.code {
				t.Errorf("expected %s, got %v", item.code, err)
			}
			if _, err := tx.Exec(ctx, "ROLLBACK TO SAVEPOINT constraint_case"); err != nil {
				t.Fatal(err)
			}
		})
	}
	if err := tx.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
}
