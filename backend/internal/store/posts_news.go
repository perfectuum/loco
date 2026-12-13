package store

import (
	"context"
	"fmt"
	"strings"
	"time"

	"loco/backend/internal/auth"
)

type Post struct {
	ID            string    `json:"id"`
	Body          string    `json:"body"`
	ImageURL      string    `json:"imageUrl"`
	VideoURL      string    `json:"videoUrl"`
	LinkURL       string    `json:"linkUrl"`
	LinkTitle     string    `json:"linkTitle"`
	CreatedAt     time.Time `json:"createdAt"`
	LikesCount    int       `json:"likesCount"`
	CommentsCount int       `json:"commentsCount"`
	IsLiked       bool      `json:"isLiked"`
	Author        User      `json:"author"`
}

type PostComment struct {
	ID        string    `json:"id"`
	PostID    string    `json:"postId"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"createdAt"`
	Author    User      `json:"author"`
}

type NewsItem struct {
	ID          string    `json:"id"`
	Title       string    `json:"title"`
	Summary     string    `json:"summary"`
	Content     string    `json:"content"`
	ImageURL    string    `json:"imageUrl"`
	Category    string    `json:"category"`
	Source      string    `json:"source"`
	ViewsCount  int       `json:"viewsCount"`
	PublishedAt time.Time `json:"publishedAt"`
}

type Notification struct {
	ID         string    `json:"id"`
	Type       string    `json:"type"`
	EntityType string    `json:"entityType"`
	EntityID   string    `json:"entityId"`
	Message    string    `json:"message"`
	IsRead     bool      `json:"isRead"`
	CreatedAt  time.Time `json:"createdAt"`
	Actor      *User     `json:"actor,omitempty"`
}

type SearchResults struct {
	Users  []User     `json:"users"`
	Posts  []Post     `json:"posts"`
	Videos []Video    `json:"videos"`
	Tracks []Track    `json:"tracks"`
	Images []ImagePin `json:"images"`
	News   []NewsItem `json:"news"`
}

func (s *Store) Posts(ctx context.Context) ([]Post, error) {
	return s.ListPosts(ctx, "", "all", "", 50, 0)
}

func (s *Store) ListPosts(ctx context.Context, viewerID, tab, authorID string, limit, offset int) ([]Post, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT p.id::text, p.body, p.image_url, p.video_url, p.link_url, p.link_title, p.created_at,
			(SELECT count(*) FROM post_likes pl WHERE pl.post_id = p.id),
			(SELECT count(*) FROM post_comments pc WHERE pc.post_id = p.id),
			EXISTS (SELECT 1 FROM post_likes pl WHERE pl.post_id = p.id AND pl.user_id = NULLIF($1, '')::uuid),
			u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url, u.bio
		FROM posts p
		JOIN users u ON u.id = p.author_id
		WHERE (NULLIF($2, '')::uuid IS NULL OR p.author_id = NULLIF($2, '')::uuid)
		  AND ($3 <> 'following' OR p.author_id = NULLIF($1, '')::uuid OR EXISTS (
				SELECT 1 FROM follows f WHERE f.follower_id = NULLIF($1, '')::uuid AND f.following_id = p.author_id
		  ))
		ORDER BY p.created_at DESC, p.id DESC
		LIMIT $4 OFFSET $5`, viewerID, authorID, tab, limit, offset)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	posts := make([]Post, 0)
	for rows.Next() {
		var post Post
		if err := rows.Scan(
			&post.ID, &post.Body, &post.ImageURL, &post.VideoURL, &post.LinkURL, &post.LinkTitle, &post.CreatedAt,
			&post.LikesCount, &post.CommentsCount, &post.IsLiked,
			&post.Author.ID, &post.Author.Username, &post.Author.DisplayName, &post.Author.AvatarKey, &post.Author.AvatarURL, &post.Author.Bio,
		); err != nil {
			return nil, err
		}
		posts = append(posts, post)
	}
	return posts, rows.Err()
}

func (s *Store) CreatePost(ctx context.Context, authorID, body, imageURL, videoURL, linkURL, linkTitle string) (Post, error) {
	body = strings.TrimSpace(body)
	imageURL = strings.TrimSpace(imageURL)
	videoURL = strings.TrimSpace(videoURL)
	linkURL = strings.TrimSpace(linkURL)
	linkTitle = strings.TrimSpace(linkTitle)
	if body == "" && imageURL == "" && videoURL == "" && linkURL == "" {
		return Post{}, fmt.Errorf("%w: публикация не может быть пустой", ErrInvalid)
	}
	if linkURL != "" && !strings.HasPrefix(linkURL, "http://") && !strings.HasPrefix(linkURL, "https://") {
		return Post{}, fmt.Errorf("%w: ссылка должна начинаться с http:// или https://", ErrInvalid)
	}
	id, err := auth.NewUUID()
	if err != nil {
		return Post{}, err
	}
	_, err = s.Pool.Exec(ctx, `
		INSERT INTO posts (id, author_id, body, image_url, video_url, link_url, link_title)
		VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7)`,
		id, authorID, body, imageURL, videoURL, linkURL, linkTitle)
	if err != nil {
		return Post{}, mapDBError(err)
	}
	return s.GetPost(ctx, id, authorID)
}

func (s *Store) GetPost(ctx context.Context, postID, viewerID string) (Post, error) {
	var post Post
	err := s.Pool.QueryRow(ctx, `
		SELECT p.id::text, p.body, p.image_url, p.video_url, p.link_url, p.link_title, p.created_at,
			(SELECT count(*) FROM post_likes pl WHERE pl.post_id = p.id),
			(SELECT count(*) FROM post_comments pc WHERE pc.post_id = p.id),
			EXISTS (SELECT 1 FROM post_likes pl WHERE pl.post_id = p.id AND pl.user_id = NULLIF($2, '')::uuid),
			u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url, u.bio
		FROM posts p
		JOIN users u ON u.id = p.author_id
		WHERE p.id = $1::uuid`, postID, viewerID).
		Scan(&post.ID, &post.Body, &post.ImageURL, &post.VideoURL, &post.LinkURL, &post.LinkTitle, &post.CreatedAt,
			&post.LikesCount, &post.CommentsCount, &post.IsLiked,
			&post.Author.ID, &post.Author.Username, &post.Author.DisplayName, &post.Author.AvatarKey, &post.Author.AvatarURL, &post.Author.Bio)
	if err != nil {
		return Post{}, mapDBError(err)
	}
	return post, nil
}

func (s *Store) DeletePost(ctx context.Context, postID, userID string) error {
	var authorID string
	if err := s.Pool.QueryRow(ctx, `SELECT author_id::text FROM posts WHERE id = $1::uuid`, postID).Scan(&authorID); err != nil {
		return mapDBError(err)
	}
	if authorID != userID {
		return ErrForbidden
	}
	_, err := s.Pool.Exec(ctx, `DELETE FROM posts WHERE id = $1::uuid`, postID)
	return mapDBError(err)
}

func (s *Store) LikePost(ctx context.Context, postID, userID string) (authorID string, created bool, err error) {
	if err = s.Pool.QueryRow(ctx, `SELECT author_id::text FROM posts WHERE id = $1::uuid`, postID).Scan(&authorID); err != nil {
		return "", false, mapDBError(err)
	}
	tag, err := s.Pool.Exec(ctx, `
		INSERT INTO post_likes (post_id, user_id) VALUES ($1::uuid, $2::uuid)
		ON CONFLICT DO NOTHING`, postID, userID)
	if err != nil {
		return "", false, mapDBError(err)
	}
	return authorID, tag.RowsAffected() > 0, nil
}

func (s *Store) UnlikePost(ctx context.Context, postID, userID string) error {
	_, err := s.Pool.Exec(ctx, `DELETE FROM post_likes WHERE post_id = $1::uuid AND user_id = $2::uuid`, postID, userID)
	return mapDBError(err)
}

func (s *Store) ListPostComments(ctx context.Context, postID string) ([]PostComment, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT pc.id::text, pc.post_id::text, pc.body, pc.created_at,
			u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url, u.bio
		FROM post_comments pc
		JOIN users u ON u.id = pc.author_id
		WHERE pc.post_id = $1::uuid
		ORDER BY pc.created_at ASC`, postID)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	comments := make([]PostComment, 0)
	for rows.Next() {
		var c PostComment
		if err := rows.Scan(&c.ID, &c.PostID, &c.Body, &c.CreatedAt,
			&c.Author.ID, &c.Author.Username, &c.Author.DisplayName, &c.Author.AvatarKey, &c.Author.AvatarURL, &c.Author.Bio); err != nil {
			return nil, err
		}
		comments = append(comments, c)
	}
	return comments, rows.Err()
}

func (s *Store) CreatePostComment(ctx context.Context, postID, authorID, body string) (PostComment, string, error) {
	body = strings.TrimSpace(body)
	if body == "" {
		return PostComment{}, "", fmt.Errorf("%w: комментарий не может быть пустым", ErrInvalid)
	}
	var postAuthorID string
	if err := s.Pool.QueryRow(ctx, `SELECT author_id::text FROM posts WHERE id = $1::uuid`, postID).Scan(&postAuthorID); err != nil {
		return PostComment{}, "", mapDBError(err)
	}
	id, err := auth.NewUUID()
	if err != nil {
		return PostComment{}, "", err
	}
	_, err = s.Pool.Exec(ctx, `
		INSERT INTO post_comments (id, post_id, author_id, body)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4)`, id, postID, authorID, body)
	if err != nil {
		return PostComment{}, "", mapDBError(err)
	}
	var c PostComment
	err = s.Pool.QueryRow(ctx, `
		SELECT pc.id::text, pc.post_id::text, pc.body, pc.created_at,
			u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url, u.bio
		FROM post_comments pc
		JOIN users u ON u.id = pc.author_id
		WHERE pc.id = $1::uuid`, id).
		Scan(&c.ID, &c.PostID, &c.Body, &c.CreatedAt,
			&c.Author.ID, &c.Author.Username, &c.Author.DisplayName, &c.Author.AvatarKey, &c.Author.AvatarURL, &c.Author.Bio)
	return c, postAuthorID, mapDBError(err)
}

func (s *Store) ListNews(ctx context.Context, category, query string, limit, offset int) ([]NewsItem, error) {
	if limit <= 0 || limit > 50 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}
	q := "%" + strings.TrimSpace(query) + "%"
	cat := strings.TrimSpace(category)
	rows, err := s.Pool.Query(ctx, `
		SELECT id::text, title, summary, content, image_url, category, source, views_count, published_at
		FROM news
		WHERE ($1 = '' OR $1 = 'Все' OR category = $1)
		  AND ($2 = '%%' OR title ILIKE $2 OR summary ILIKE $2 OR source ILIKE $2)
		ORDER BY published_at DESC
		LIMIT $3 OFFSET $4`, cat, q, limit, offset)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	list := make([]NewsItem, 0)
	for rows.Next() {
		var n NewsItem
		if err := rows.Scan(&n.ID, &n.Title, &n.Summary, &n.Content, &n.ImageURL, &n.Category, &n.Source, &n.ViewsCount, &n.PublishedAt); err != nil {
			return nil, err
		}
		list = append(list, n)
	}
	return list, rows.Err()
}

func (s *Store) GetNewsItem(ctx context.Context, id string) (NewsItem, error) {
	var n NewsItem
	err := s.Pool.QueryRow(ctx, `
		UPDATE news SET views_count = views_count + 1
		WHERE id = $1::uuid
		RETURNING id::text, title, summary, content, image_url, category, source, views_count, published_at`, id).
		Scan(&n.ID, &n.Title, &n.Summary, &n.Content, &n.ImageURL, &n.Category, &n.Source, &n.ViewsCount, &n.PublishedAt)
	return n, mapDBError(err)
}

func (s *Store) ListPopularNews(ctx context.Context, limit int) ([]NewsItem, error) {
	if limit <= 0 || limit > 20 {
		limit = 4
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT id::text, title, summary, content, image_url, category, source, views_count, published_at
		FROM news
		ORDER BY views_count DESC, published_at DESC
		LIMIT $1`, limit)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	list := make([]NewsItem, 0)
	for rows.Next() {
		var n NewsItem
		if err := rows.Scan(&n.ID, &n.Title, &n.Summary, &n.Content, &n.ImageURL, &n.Category, &n.Source, &n.ViewsCount, &n.PublishedAt); err != nil {
			return nil, err
		}
		list = append(list, n)
	}
	return list, rows.Err()
}

// CreateNotification сохраняет уведомление, идентификатор инициатора и данные об объекте события.
func (s *Store) CreateNotification(ctx context.Context, userID, actorID, nType, entityType, entityID, message string) (Notification, error) {
	if userID == "" || userID == actorID {
		return Notification{}, nil
	}
	id, err := auth.NewUUID()
	if err != nil {
		return Notification{}, err
	}
	_, err = s.Pool.Exec(ctx, `
		INSERT INTO notifications (id, user_id, actor_id, type, entity_type, entity_id, message)
		VALUES ($1::uuid, $2::uuid, NULLIF($3, '')::uuid, $4, $5, NULLIF($6, '')::uuid, $7)`,
		id, userID, actorID, nType, entityType, entityID, message)
	if err != nil {
		return Notification{}, mapDBError(err)
	}
	var n Notification
	var eid *string
	var actor User
	var actorIDCol *string
	err = s.Pool.QueryRow(ctx, `
		SELECT n.id::text, n.type, n.entity_type, n.entity_id::text, n.message, n.is_read, n.created_at,
			u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url
		FROM notifications n
		LEFT JOIN users u ON u.id = n.actor_id
		WHERE n.id = $1::uuid`, id).
		Scan(&n.ID, &n.Type, &n.EntityType, &eid, &n.Message, &n.IsRead, &n.CreatedAt,
			&actorIDCol, &actor.Username, &actor.DisplayName, &actor.AvatarKey, &actor.AvatarURL)
	if err != nil {
		return Notification{}, mapDBError(err)
	}
	if eid != nil {
		n.EntityID = *eid
	}
	if actorIDCol != nil {
		actor.ID = *actorIDCol
		n.Actor = &actor
	}
	return n, nil
}

func (s *Store) ListNotifications(ctx context.Context, userID string, limit, offset int) ([]Notification, int, error) {
	if limit <= 0 || limit > 50 {
		limit = 30
	}
	if offset < 0 {
		offset = 0
	}
	var unread int
	if err := s.Pool.QueryRow(ctx, `SELECT count(*) FROM notifications WHERE user_id = $1::uuid AND is_read = false`, userID).Scan(&unread); err != nil {
		return nil, 0, mapDBError(err)
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT n.id::text, n.type, n.entity_type, n.entity_id::text, n.message, n.is_read, n.created_at,
			u.id::text, COALESCE(u.username, ''), COALESCE(u.display_name, ''), COALESCE(u.avatar_key, 'person'), COALESCE(u.avatar_url, '')
		FROM notifications n
		LEFT JOIN users u ON u.id = n.actor_id
		WHERE n.user_id = $1::uuid
		ORDER BY n.created_at DESC
		LIMIT $2 OFFSET $3`, userID, limit, offset)
	if err != nil {
		return nil, 0, mapDBError(err)
	}
	defer rows.Close()
	list := make([]Notification, 0)
	for rows.Next() {
		var n Notification
		var eid, actorIDCol *string
		var actor User
		if err := rows.Scan(&n.ID, &n.Type, &n.EntityType, &eid, &n.Message, &n.IsRead, &n.CreatedAt,
			&actorIDCol, &actor.Username, &actor.DisplayName, &actor.AvatarKey, &actor.AvatarURL); err != nil {
			return nil, 0, err
		}
		if eid != nil {
			n.EntityID = *eid
		}
		if actorIDCol != nil {
			actor.ID = *actorIDCol
			n.Actor = &actor
		}
		list = append(list, n)
	}
	return list, unread, rows.Err()
}

func (s *Store) MarkNotificationRead(ctx context.Context, id, userID string) error {
	_, err := s.Pool.Exec(ctx, `UPDATE notifications SET is_read = true WHERE id = $1::uuid AND user_id = $2::uuid`, id, userID)
	return mapDBError(err)
}

func (s *Store) MarkAllNotificationsRead(ctx context.Context, userID string) error {
	_, err := s.Pool.Exec(ctx, `UPDATE notifications SET is_read = true WHERE user_id = $1::uuid AND is_read = false`, userID)
	return mapDBError(err)
}

// SearchAll ищет в выбранных разделах и объединяет результаты в одной структуре.
func (s *Store) SearchAll(ctx context.Context, viewerID, query, kind string, limit int) (SearchResults, error) {
	if limit <= 0 || limit > 30 {
		limit = 12
	}
	res := SearchResults{
		Users:  make([]User, 0),
		Posts:  make([]Post, 0),
		Videos: make([]Video, 0),
		Tracks: make([]Track, 0),
		Images: make([]ImagePin, 0),
		News:   make([]NewsItem, 0),
	}
	q := strings.TrimSpace(query)
	if q == "" {
		return res, nil
	}
	like := "%" + q + "%"
	var err error
	if kind == "" || kind == "all" || kind == "users" {
		if res.Users, err = s.ListUsers(ctx, viewerID, q, limit, 0); err != nil {
			return res, err
		}
	}
	if kind == "" || kind == "all" || kind == "posts" {
		rows, err := s.Pool.Query(ctx, `
			SELECT p.id::text, p.body, p.image_url, p.video_url, p.link_url, p.link_title, p.created_at,
				(SELECT count(*) FROM post_likes pl WHERE pl.post_id = p.id),
				(SELECT count(*) FROM post_comments pc WHERE pc.post_id = p.id),
				EXISTS (SELECT 1 FROM post_likes pl WHERE pl.post_id = p.id AND pl.user_id = NULLIF($1, '')::uuid),
				u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url, u.bio
			FROM posts p JOIN users u ON u.id = p.author_id
			WHERE p.body ILIKE $2 OR p.link_title ILIKE $2 OR u.display_name ILIKE $2 OR u.username ILIKE $2
			ORDER BY p.created_at DESC LIMIT $3`, viewerID, like, limit)
		if err != nil {
			return res, err
		}
		for rows.Next() {
			var p Post
			if err := rows.Scan(&p.ID, &p.Body, &p.ImageURL, &p.VideoURL, &p.LinkURL, &p.LinkTitle, &p.CreatedAt,
				&p.LikesCount, &p.CommentsCount, &p.IsLiked,
				&p.Author.ID, &p.Author.Username, &p.Author.DisplayName, &p.Author.AvatarKey, &p.Author.AvatarURL, &p.Author.Bio); err != nil {
				rows.Close()
				return res, err
			}
			res.Posts = append(res.Posts, p)
		}
		rows.Close()
	}
	if kind == "" || kind == "all" || kind == "videos" {
		if res.Videos, err = s.ListVideos(ctx, viewerID, q, "", false, limit, 0); err != nil {
			return res, err
		}
	}
	if kind == "" || kind == "all" || kind == "tracks" || kind == "music" {
		if res.Tracks, err = s.ListTracks(ctx, viewerID, q, false, false, limit, 0); err != nil {
			return res, err
		}
	}
	if kind == "" || kind == "all" || kind == "images" {
		if res.Images, err = s.ListImages(ctx, viewerID, q, "", "", limit, 0); err != nil {
			return res, err
		}
	}
	if kind == "" || kind == "all" || kind == "news" {
		if res.News, err = s.ListNews(ctx, "", q, limit, 0); err != nil {
			return res, err
		}
	}
	return res, nil
}
