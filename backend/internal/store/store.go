package store

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

const DemoUserID = "00000000-0000-4000-8000-000000000001"

type Store struct {
	Pool *pgxpool.Pool
}

type User struct {
	ID          string `json:"id"`
	Username    string `json:"username"`
	DisplayName string `json:"displayName"`
	AvatarKey   string `json:"avatarKey"`
	Bio         string `json:"bio"`
}

type Chat struct {
	ID          string    `json:"id"`
	Title       string    `json:"title"`
	Kind        string    `json:"kind"`
	AvatarKey   string    `json:"avatarKey"`
	LastMessage string    `json:"lastMessage"`
	LastAuthor  string    `json:"lastAuthor"`
	UpdatedAt   time.Time `json:"updatedAt"`
	UnreadCount int       `json:"unreadCount"`
	MemberCount int       `json:"memberCount"`
}

type Post struct {
	ID        string    `json:"id"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"createdAt"`
	Author    User      `json:"author"`
}

func Open(ctx context.Context, url string) (*Store, error) {
	config, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	config.MaxConns = 5
	config.ConnConfig.ConnectTimeout = 3 * time.Second
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	return &Store{Pool: pool}, nil
}

func (s *Store) Users(ctx context.Context) ([]User, error) {
	rows, err := s.Pool.Query(ctx, `SELECT id::text, username, display_name, avatar_key, bio FROM users ORDER BY username LIMIT 100`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	users := make([]User, 0)
	for rows.Next() {
		var user User
		if err := rows.Scan(&user.ID, &user.Username, &user.DisplayName, &user.AvatarKey, &user.Bio); err != nil {
			return nil, err
		}
		users = append(users, user)
	}
	return users, rows.Err()
}

func (s *Store) Chats(ctx context.Context) ([]Chat, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT c.id::text, c.title, c.kind, c.avatar_key,
		COALESCE(last.body, ''), COALESCE(last.display_name, ''), COALESCE(last.created_at, c.created_at),
		(SELECT count(*) FROM messages m WHERE m.chat_id = c.id AND m.sender_id <> $1::uuid AND m.created_at > cm.last_read_at),
		(SELECT count(*) FROM chat_members members WHERE members.chat_id = c.id)
		FROM chats c
		JOIN chat_members cm ON cm.chat_id = c.id AND cm.user_id = $1::uuid
		LEFT JOIN LATERAL (
			SELECT m.body, m.created_at, u.display_name
			FROM messages m JOIN users u ON u.id = m.sender_id
			WHERE m.chat_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1
		) last ON true
		ORDER BY COALESCE(last.created_at, c.created_at) DESC, c.id LIMIT 100`, DemoUserID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	chats := make([]Chat, 0)
	for rows.Next() {
		var chat Chat
		if err := rows.Scan(&chat.ID, &chat.Title, &chat.Kind, &chat.AvatarKey, &chat.LastMessage, &chat.LastAuthor, &chat.UpdatedAt, &chat.UnreadCount, &chat.MemberCount); err != nil {
			return nil, err
		}
		chats = append(chats, chat)
	}
	return chats, rows.Err()
}

func (s *Store) Posts(ctx context.Context) ([]Post, error) {
	rows, err := s.Pool.Query(ctx, `SELECT p.id::text, p.body, p.created_at, u.id::text, u.username, u.display_name, u.avatar_key, u.bio FROM posts p JOIN users u ON u.id = p.author_id ORDER BY p.created_at DESC LIMIT 50`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	posts := make([]Post, 0)
	for rows.Next() {
		var post Post
		if err := rows.Scan(&post.ID, &post.Body, &post.CreatedAt, &post.Author.ID, &post.Author.Username, &post.Author.DisplayName, &post.Author.AvatarKey, &post.Author.Bio); err != nil {
			return nil, err
		}
		posts = append(posts, post)
	}
	return posts, rows.Err()
}
