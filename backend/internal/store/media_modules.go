package store

import (
	"context"
	"fmt"
	"strings"
	"time"

	"loco/backend/internal/auth"
)

type Track struct {
	ID              string    `json:"id"`
	Title           string    `json:"title"`
	Artist          string    `json:"artist"`
	CoverURL        string    `json:"coverUrl"`
	AudioURL        string    `json:"audioUrl"`
	DurationSeconds int       `json:"durationSeconds"`
	LikesCount      int       `json:"likesCount"`
	IsLiked         bool      `json:"isLiked"`
	CreatedAt       time.Time `json:"createdAt"`
}

type Playlist struct {
	ID          string    `json:"id"`
	OwnerID     string    `json:"ownerId"`
	Title       string    `json:"title"`
	Description string    `json:"description"`
	TrackCount  int       `json:"trackCount"`
	Tracks      []Track   `json:"tracks,omitempty"`
	CreatedAt   time.Time `json:"createdAt"`
}

type Video struct {
	ID              string    `json:"id"`
	Title           string    `json:"title"`
	Description     string    `json:"description"`
	VideoURL        string    `json:"videoUrl"`
	ThumbnailURL    string    `json:"thumbnailUrl"`
	Category        string    `json:"category"`
	DurationSeconds int       `json:"durationSeconds"`
	ViewsCount      int       `json:"viewsCount"`
	LikesCount      int       `json:"likesCount"`
	CommentsCount   int       `json:"commentsCount"`
	IsLiked         bool      `json:"isLiked"`
	CreatedAt       time.Time `json:"createdAt"`
	Author          User      `json:"author"`
}

type VideoComment struct {
	ID        string    `json:"id"`
	VideoID   string    `json:"videoId"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"createdAt"`
	Author    User      `json:"author"`
}

type ImagePin struct {
	ID          string    `json:"id"`
	Title       string    `json:"title"`
	Description string    `json:"description"`
	ImageURL    string    `json:"imageUrl"`
	Category    string    `json:"category"`
	Width       int       `json:"width"`
	Height      int       `json:"height"`
	LikesCount  int       `json:"likesCount"`
	IsLiked     bool      `json:"isLiked"`
	SavedBoards []string  `json:"savedBoards"`
	CreatedAt   time.Time `json:"createdAt"`
	Author      User      `json:"author"`
}

type Board struct {
	ID         string    `json:"id"`
	OwnerID    string    `json:"ownerId"`
	Title      string    `json:"title"`
	Description string   `json:"description"`
	ImageCount int       `json:"imageCount"`
	CoverURL   string    `json:"coverUrl"`
	CreatedAt  time.Time `json:"createdAt"`
}

func (s *Store) ListTracks(ctx context.Context, viewerID, query string, likedOnly, historyOnly bool, limit, offset int) ([]Track, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}
	q := "%" + strings.TrimSpace(query) + "%"
	if historyOnly && viewerID != "" {
		rows, err := s.Pool.Query(ctx, `
			SELECT DISTINCT ON (lh.played_at, t.id)
				t.id::text, t.title, t.artist, t.cover_url, t.audio_url, t.duration_seconds,
				(SELECT count(*) FROM track_likes tl WHERE tl.track_id = t.id),
				EXISTS (SELECT 1 FROM track_likes tl WHERE tl.track_id = t.id AND tl.user_id = $1::uuid),
				lh.played_at
			FROM listening_history lh
			JOIN tracks t ON t.id = lh.track_id
			WHERE lh.user_id = $1::uuid
			  AND ($2 = '%%' OR t.title ILIKE $2 OR t.artist ILIKE $2)
			ORDER BY lh.played_at DESC, t.id
			LIMIT $3 OFFSET $4`, viewerID, q, limit, offset)
		if err != nil {
			return nil, mapDBError(err)
		}
		defer rows.Close()
		tracks := make([]Track, 0)
		for rows.Next() {
			var tr Track
			if err := rows.Scan(&tr.ID, &tr.Title, &tr.Artist, &tr.CoverURL, &tr.AudioURL, &tr.DurationSeconds, &tr.LikesCount, &tr.IsLiked, &tr.CreatedAt); err != nil {
				return nil, err
			}
			tracks = append(tracks, tr)
		}
		return tracks, rows.Err()
	}

	rows, err := s.Pool.Query(ctx, `
		SELECT t.id::text, t.title, t.artist, t.cover_url, t.audio_url, t.duration_seconds,
			(SELECT count(*) FROM track_likes tl WHERE tl.track_id = t.id),
			EXISTS (SELECT 1 FROM track_likes tl WHERE tl.track_id = t.id AND tl.user_id = NULLIF($1, '')::uuid),
			t.created_at
		FROM tracks t
		WHERE ($2 = '%%' OR t.title ILIKE $2 OR t.artist ILIKE $2)
		  AND ($3 = false OR EXISTS (SELECT 1 FROM track_likes tl WHERE tl.track_id = t.id AND tl.user_id = NULLIF($1, '')::uuid))
		ORDER BY t.created_at DESC, t.title
		LIMIT $4 OFFSET $5`, viewerID, q, likedOnly, limit, offset)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	tracks := make([]Track, 0)
	for rows.Next() {
		var tr Track
		if err := rows.Scan(&tr.ID, &tr.Title, &tr.Artist, &tr.CoverURL, &tr.AudioURL, &tr.DurationSeconds, &tr.LikesCount, &tr.IsLiked, &tr.CreatedAt); err != nil {
			return nil, err
		}
		tracks = append(tracks, tr)
	}
	return tracks, rows.Err()
}

func (s *Store) CreateTrack(ctx context.Context, uploaderID, title, artist, coverURL, audioURL string, duration int) (Track, error) {
	title = strings.TrimSpace(title)
	artist = strings.TrimSpace(artist)
	audioURL = strings.TrimSpace(audioURL)
	if title == "" || artist == "" || audioURL == "" {
		return Track{}, fmt.Errorf("%w: укажите название, исполнителя и аудиофайл", ErrInvalid)
	}
	if duration <= 0 {
		duration = 180
	}
	id, err := auth.NewUUID()
	if err != nil {
		return Track{}, err
	}
	var tr Track
	err = s.Pool.QueryRow(ctx, `
		INSERT INTO tracks (id, title, artist, cover_url, audio_url, duration_seconds, uploader_id)
		VALUES ($1::uuid, $2, $3, $4, $5, $6, $7::uuid)
		RETURNING id::text, title, artist, cover_url, audio_url, duration_seconds, 0, false, created_at`,
		id, title, artist, strings.TrimSpace(coverURL), audioURL, duration, uploaderID).
		Scan(&tr.ID, &tr.Title, &tr.Artist, &tr.CoverURL, &tr.AudioURL, &tr.DurationSeconds, &tr.LikesCount, &tr.IsLiked, &tr.CreatedAt)
	return tr, mapDBError(err)
}

func (s *Store) LikeTrack(ctx context.Context, trackID, userID string) error {
	_, err := s.Pool.Exec(ctx, `INSERT INTO track_likes (track_id, user_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`, trackID, userID)
	return mapDBError(err)
}

func (s *Store) UnlikeTrack(ctx context.Context, trackID, userID string) error {
	_, err := s.Pool.Exec(ctx, `DELETE FROM track_likes WHERE track_id = $1::uuid AND user_id = $2::uuid`, trackID, userID)
	return mapDBError(err)
}

func (s *Store) RecordTrackPlay(ctx context.Context, trackID, userID string) error {
	id, err := auth.NewUUID()
	if err != nil {
		return err
	}
	_, err = s.Pool.Exec(ctx, `INSERT INTO listening_history (id, user_id, track_id) VALUES ($1::uuid, $2::uuid, $3::uuid)`, id, userID, trackID)
	return mapDBError(err)
}

func (s *Store) ListPlaylists(ctx context.Context, ownerID string) ([]Playlist, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT p.id::text, p.owner_id::text, p.title, p.description,
			(SELECT count(*) FROM playlist_tracks pt WHERE pt.playlist_id = p.id),
			p.created_at
		FROM playlists p
		WHERE p.owner_id = $1::uuid
		ORDER BY p.created_at DESC`, ownerID)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	list := make([]Playlist, 0)
	for rows.Next() {
		var pl Playlist
		if err := rows.Scan(&pl.ID, &pl.OwnerID, &pl.Title, &pl.Description, &pl.TrackCount, &pl.CreatedAt); err != nil {
			return nil, err
		}
		list = append(list, pl)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for i := range list {
		tracks, err := s.playlistTracks(ctx, list[i].ID, ownerID)
		if err != nil {
			return nil, err
		}
		list[i].Tracks = tracks
	}
	return list, nil
}

func (s *Store) playlistTracks(ctx context.Context, playlistID, viewerID string) ([]Track, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT t.id::text, t.title, t.artist, t.cover_url, t.audio_url, t.duration_seconds,
			(SELECT count(*) FROM track_likes tl WHERE tl.track_id = t.id),
			EXISTS (SELECT 1 FROM track_likes tl WHERE tl.track_id = t.id AND tl.user_id = NULLIF($2, '')::uuid),
			t.created_at
		FROM playlist_tracks pt
		JOIN tracks t ON t.id = pt.track_id
		WHERE pt.playlist_id = $1::uuid
		ORDER BY pt.position ASC, pt.added_at ASC`, playlistID, viewerID)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	list := make([]Track, 0)
	for rows.Next() {
		var tr Track
		if err := rows.Scan(&tr.ID, &tr.Title, &tr.Artist, &tr.CoverURL, &tr.AudioURL, &tr.DurationSeconds, &tr.LikesCount, &tr.IsLiked, &tr.CreatedAt); err != nil {
			return nil, err
		}
		list = append(list, tr)
	}
	return list, rows.Err()
}

func (s *Store) CreatePlaylist(ctx context.Context, ownerID, title, description string) (Playlist, error) {
	title = strings.TrimSpace(title)
	if title == "" {
		return Playlist{}, fmt.Errorf("%w: укажите название плейлиста", ErrInvalid)
	}
	id, err := auth.NewUUID()
	if err != nil {
		return Playlist{}, err
	}
	var pl Playlist
	err = s.Pool.QueryRow(ctx, `
		INSERT INTO playlists (id, owner_id, title, description)
		VALUES ($1::uuid, $2::uuid, $3, $4)
		RETURNING id::text, owner_id::text, title, description, 0, created_at`,
		id, ownerID, title, strings.TrimSpace(description)).
		Scan(&pl.ID, &pl.OwnerID, &pl.Title, &pl.Description, &pl.TrackCount, &pl.CreatedAt)
	pl.Tracks = []Track{}
	return pl, mapDBError(err)
}

func (s *Store) UpdatePlaylist(ctx context.Context, playlistID, ownerID, title, description string) (Playlist, error) {
	title = strings.TrimSpace(title)
	if title == "" {
		return Playlist{}, fmt.Errorf("%w: укажите название плейлиста", ErrInvalid)
	}
	tag, err := s.Pool.Exec(ctx, `
		UPDATE playlists SET title = $3, description = $4, updated_at = now()
		WHERE id = $1::uuid AND owner_id = $2::uuid`, playlistID, ownerID, title, strings.TrimSpace(description))
	if err != nil {
		return Playlist{}, mapDBError(err)
	}
	if tag.RowsAffected() == 0 {
		return Playlist{}, ErrForbidden
	}
	var pl Playlist
	err = s.Pool.QueryRow(ctx, `
		SELECT p.id::text, p.owner_id::text, p.title, p.description,
			(SELECT count(*) FROM playlist_tracks pt WHERE pt.playlist_id = p.id), p.created_at
		FROM playlists p WHERE p.id = $1::uuid`, playlistID).
		Scan(&pl.ID, &pl.OwnerID, &pl.Title, &pl.Description, &pl.TrackCount, &pl.CreatedAt)
	if err != nil {
		return Playlist{}, mapDBError(err)
	}
	pl.Tracks, err = s.playlistTracks(ctx, playlistID, ownerID)
	return pl, err
}

func (s *Store) DeletePlaylist(ctx context.Context, playlistID, ownerID string) error {
	tag, err := s.Pool.Exec(ctx, `DELETE FROM playlists WHERE id = $1::uuid AND owner_id = $2::uuid`, playlistID, ownerID)
	if err != nil {
		return mapDBError(err)
	}
	if tag.RowsAffected() == 0 {
		return ErrForbidden
	}
	return nil
}

// AddTrackToPlaylist проверяет владельца и добавляет трек в конец плейлиста без дубликатов.
func (s *Store) AddTrackToPlaylist(ctx context.Context, playlistID, ownerID, trackID string) error {
	var ok bool
	if err := s.Pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM playlists WHERE id = $1::uuid AND owner_id = $2::uuid)`, playlistID, ownerID).Scan(&ok); err != nil {
		return mapDBError(err)
	}
	if !ok {
		return ErrForbidden
	}
	_, err := s.Pool.Exec(ctx, `
		INSERT INTO playlist_tracks (playlist_id, track_id, position)
		VALUES ($1::uuid, $2::uuid, COALESCE((SELECT max(position) + 1 FROM playlist_tracks WHERE playlist_id = $1::uuid), 1))
		ON CONFLICT DO NOTHING`, playlistID, trackID)
	return mapDBError(err)
}

func (s *Store) RemoveTrackFromPlaylist(ctx context.Context, playlistID, ownerID, trackID string) error {
	var ok bool
	if err := s.Pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM playlists WHERE id = $1::uuid AND owner_id = $2::uuid)`, playlistID, ownerID).Scan(&ok); err != nil {
		return mapDBError(err)
	}
	if !ok {
		return ErrForbidden
	}
	_, err := s.Pool.Exec(ctx, `DELETE FROM playlist_tracks WHERE playlist_id = $1::uuid AND track_id = $2::uuid`, playlistID, trackID)
	return mapDBError(err)
}

func (s *Store) ListVideos(ctx context.Context, viewerID, query, category string, historyOnly bool, limit, offset int) ([]Video, error) {
	if limit <= 0 || limit > 60 {
		limit = 24
	}
	if offset < 0 {
		offset = 0
	}
	q := "%" + strings.TrimSpace(query) + "%"
	cat := strings.TrimSpace(category)
	if historyOnly && viewerID != "" {
		rows, err := s.Pool.Query(ctx, `
			SELECT v.id::text, v.title, v.description, v.video_url, v.thumbnail_url, v.category, v.duration_seconds, v.views_count,
				(SELECT count(*) FROM video_likes vl WHERE vl.video_id = v.id),
				(SELECT count(*) FROM video_comments vc WHERE vc.video_id = v.id),
				EXISTS (SELECT 1 FROM video_likes vl WHERE vl.video_id = v.id AND vl.user_id = $1::uuid),
				v.created_at,
				u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url,
				(SELECT count(*) FROM follows WHERE following_id = u.id),
				EXISTS (SELECT 1 FROM follows WHERE follower_id = $1::uuid AND following_id = u.id)
			FROM video_history vh
			JOIN videos v ON v.id = vh.video_id
			JOIN users u ON u.id = v.author_id
			WHERE vh.user_id = $1::uuid
			ORDER BY vh.watched_at DESC
			LIMIT $2 OFFSET $3`, viewerID, limit, offset)
		if err != nil {
			return nil, mapDBError(err)
		}
		defer rows.Close()
		return scanVideos(rows)
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT v.id::text, v.title, v.description, v.video_url, v.thumbnail_url, v.category, v.duration_seconds, v.views_count,
			(SELECT count(*) FROM video_likes vl WHERE vl.video_id = v.id),
			(SELECT count(*) FROM video_comments vc WHERE vc.video_id = v.id),
			EXISTS (SELECT 1 FROM video_likes vl WHERE vl.video_id = v.id AND vl.user_id = NULLIF($1, '')::uuid),
			v.created_at,
			u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url,
			(SELECT count(*) FROM follows WHERE following_id = u.id),
			EXISTS (SELECT 1 FROM follows WHERE follower_id = NULLIF($1, '')::uuid AND following_id = u.id)
		FROM videos v
		JOIN users u ON u.id = v.author_id
		WHERE ($2 = '%%' OR v.title ILIKE $2 OR v.description ILIKE $2 OR u.display_name ILIKE $2)
		  AND ($3 = '' OR $3 = 'Все' OR v.category = $3)
		ORDER BY v.created_at DESC
		LIMIT $4 OFFSET $5`, viewerID, q, cat, limit, offset)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	return scanVideos(rows)
}

type videoScanner interface {
	Next() bool
	Scan(dest ...any) error
	Err() error
}

func scanVideos(rows videoScanner) ([]Video, error) {
	list := make([]Video, 0)
	for rows.Next() {
		var v Video
		if err := rows.Scan(
			&v.ID, &v.Title, &v.Description, &v.VideoURL, &v.ThumbnailURL, &v.Category, &v.DurationSeconds, &v.ViewsCount,
			&v.LikesCount, &v.CommentsCount, &v.IsLiked, &v.CreatedAt,
			&v.Author.ID, &v.Author.Username, &v.Author.DisplayName, &v.Author.AvatarKey, &v.Author.AvatarURL,
			&v.Author.FollowersCount, &v.Author.IsFollowing,
		); err != nil {
			return nil, err
		}
		list = append(list, v)
	}
	return list, rows.Err()
}

func (s *Store) GetVideo(ctx context.Context, videoID, viewerID string) (Video, error) {
	var v Video
	err := s.Pool.QueryRow(ctx, `
		SELECT v.id::text, v.title, v.description, v.video_url, v.thumbnail_url, v.category, v.duration_seconds, v.views_count,
			(SELECT count(*) FROM video_likes vl WHERE vl.video_id = v.id),
			(SELECT count(*) FROM video_comments vc WHERE vc.video_id = v.id),
			EXISTS (SELECT 1 FROM video_likes vl WHERE vl.video_id = v.id AND vl.user_id = NULLIF($2, '')::uuid),
			v.created_at,
			u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url,
			(SELECT count(*) FROM follows WHERE following_id = u.id),
			EXISTS (SELECT 1 FROM follows WHERE follower_id = NULLIF($2, '')::uuid AND following_id = u.id)
		FROM videos v
		JOIN users u ON u.id = v.author_id
		WHERE v.id = $1::uuid`, videoID, viewerID).
		Scan(&v.ID, &v.Title, &v.Description, &v.VideoURL, &v.ThumbnailURL, &v.Category, &v.DurationSeconds, &v.ViewsCount,
			&v.LikesCount, &v.CommentsCount, &v.IsLiked, &v.CreatedAt,
			&v.Author.ID, &v.Author.Username, &v.Author.DisplayName, &v.Author.AvatarKey, &v.Author.AvatarURL,
			&v.Author.FollowersCount, &v.Author.IsFollowing)
	return v, mapDBError(err)
}

func (s *Store) RecommendedVideos(ctx context.Context, excludeID, category, viewerID string, limit int) ([]Video, error) {
	if limit <= 0 || limit > 20 {
		limit = 6
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT v.id::text, v.title, v.description, v.video_url, v.thumbnail_url, v.category, v.duration_seconds, v.views_count,
			(SELECT count(*) FROM video_likes vl WHERE vl.video_id = v.id),
			(SELECT count(*) FROM video_comments vc WHERE vc.video_id = v.id),
			EXISTS (SELECT 1 FROM video_likes vl WHERE vl.video_id = v.id AND vl.user_id = NULLIF($3, '')::uuid),
			v.created_at,
			u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url,
			(SELECT count(*) FROM follows WHERE following_id = u.id),
			EXISTS (SELECT 1 FROM follows WHERE follower_id = NULLIF($3, '')::uuid AND following_id = u.id)
		FROM videos v
		JOIN users u ON u.id = v.author_id
		WHERE v.id <> NULLIF($1, '')::uuid
		ORDER BY (CASE WHEN v.category = $2 THEN 0 ELSE 1 END), v.views_count DESC, v.created_at DESC
		LIMIT $4`, excludeID, category, viewerID, limit)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	return scanVideos(rows)
}

func (s *Store) CreateVideo(ctx context.Context, authorID, title, description, videoURL, thumbnailURL, category string, duration int) (Video, error) {
	title = strings.TrimSpace(title)
	videoURL = strings.TrimSpace(videoURL)
	if title == "" || videoURL == "" {
		return Video{}, fmt.Errorf("%w: укажите название и видеофайл", ErrInvalid)
	}
	if strings.TrimSpace(category) == "" {
		category = "Разное"
	}
	id, err := auth.NewUUID()
	if err != nil {
		return Video{}, err
	}
	_, err = s.Pool.Exec(ctx, `
		INSERT INTO videos (id, author_id, title, description, video_url, thumbnail_url, category, duration_seconds)
		VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8)`,
		id, authorID, title, strings.TrimSpace(description), videoURL, strings.TrimSpace(thumbnailURL), strings.TrimSpace(category), duration)
	if err != nil {
		return Video{}, mapDBError(err)
	}
	return s.GetVideo(ctx, id, authorID)
}

func (s *Store) DeleteVideo(ctx context.Context, videoID, userID string) error {
	tag, err := s.Pool.Exec(ctx, `DELETE FROM videos WHERE id = $1::uuid AND author_id = $2::uuid`, videoID, userID)
	if err != nil {
		return mapDBError(err)
	}
	if tag.RowsAffected() == 0 {
		return ErrForbidden
	}
	return nil
}

func (s *Store) RecordVideoView(ctx context.Context, videoID, viewerID string) (int, error) {
	var views int
	err := s.Pool.QueryRow(ctx, `UPDATE videos SET views_count = views_count + 1 WHERE id = $1::uuid RETURNING views_count`, videoID).Scan(&views)
	if err != nil {
		return 0, mapDBError(err)
	}
	if viewerID != "" {
		_, _ = s.Pool.Exec(ctx, `
			INSERT INTO video_history (user_id, video_id, watched_at)
			VALUES ($1::uuid, $2::uuid, now())
			ON CONFLICT (user_id, video_id) DO UPDATE SET watched_at = now()`, viewerID, videoID)
	}
	return views, nil
}

func (s *Store) LikeVideo(ctx context.Context, videoID, userID string) (string, bool, error) {
	var authorID string
	if err := s.Pool.QueryRow(ctx, `SELECT author_id::text FROM videos WHERE id = $1::uuid`, videoID).Scan(&authorID); err != nil {
		return "", false, mapDBError(err)
	}
	tag, err := s.Pool.Exec(ctx, `INSERT INTO video_likes (video_id, user_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`, videoID, userID)
	return authorID, tag.RowsAffected() > 0, mapDBError(err)
}

func (s *Store) UnlikeVideo(ctx context.Context, videoID, userID string) error {
	_, err := s.Pool.Exec(ctx, `DELETE FROM video_likes WHERE video_id = $1::uuid AND user_id = $2::uuid`, videoID, userID)
	return mapDBError(err)
}

func (s *Store) ListVideoComments(ctx context.Context, videoID string) ([]VideoComment, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT vc.id::text, vc.video_id::text, vc.body, vc.created_at,
			u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url
		FROM video_comments vc
		JOIN users u ON u.id = vc.author_id
		WHERE vc.video_id = $1::uuid
		ORDER BY vc.created_at ASC`, videoID)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	list := make([]VideoComment, 0)
	for rows.Next() {
		var c VideoComment
		if err := rows.Scan(&c.ID, &c.VideoID, &c.Body, &c.CreatedAt,
			&c.Author.ID, &c.Author.Username, &c.Author.DisplayName, &c.Author.AvatarKey, &c.Author.AvatarURL); err != nil {
			return nil, err
		}
		list = append(list, c)
	}
	return list, rows.Err()
}

func (s *Store) CreateVideoComment(ctx context.Context, videoID, authorID, body string) (VideoComment, string, error) {
	body = strings.TrimSpace(body)
	if body == "" {
		return VideoComment{}, "", fmt.Errorf("%w: комментарий не может быть пустым", ErrInvalid)
	}
	var videoAuthorID string
	if err := s.Pool.QueryRow(ctx, `SELECT author_id::text FROM videos WHERE id = $1::uuid`, videoID).Scan(&videoAuthorID); err != nil {
		return VideoComment{}, "", mapDBError(err)
	}
	id, err := auth.NewUUID()
	if err != nil {
		return VideoComment{}, "", err
	}
	_, err = s.Pool.Exec(ctx, `INSERT INTO video_comments (id, video_id, author_id, body) VALUES ($1::uuid, $2::uuid, $3::uuid, $4)`, id, videoID, authorID, body)
	if err != nil {
		return VideoComment{}, "", mapDBError(err)
	}
	var c VideoComment
	err = s.Pool.QueryRow(ctx, `
		SELECT vc.id::text, vc.video_id::text, vc.body, vc.created_at,
			u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url
		FROM video_comments vc
		JOIN users u ON u.id = vc.author_id
		WHERE vc.id = $1::uuid`, id).
		Scan(&c.ID, &c.VideoID, &c.Body, &c.CreatedAt,
			&c.Author.ID, &c.Author.Username, &c.Author.DisplayName, &c.Author.AvatarKey, &c.Author.AvatarURL)
	return c, videoAuthorID, mapDBError(err)
}

func (s *Store) ListImages(ctx context.Context, viewerID, query, category, boardID string, limit, offset int) ([]ImagePin, error) {
	if limit <= 0 || limit > 80 {
		limit = 30
	}
	if offset < 0 {
		offset = 0
	}
	q := "%" + strings.TrimSpace(query) + "%"
	cat := strings.TrimSpace(category)
	rows, err := s.Pool.Query(ctx, `
		SELECT i.id::text, i.title, i.description, i.image_url, i.category, i.width, i.height,
			(SELECT count(*) FROM image_likes il WHERE il.image_id = i.id),
			EXISTS (SELECT 1 FROM image_likes il WHERE il.image_id = i.id AND il.user_id = NULLIF($1, '')::uuid),
			COALESCE((
				SELECT array_agg(bi.board_id::text)
				FROM board_images bi JOIN boards b ON b.id = bi.board_id
				WHERE bi.image_id = i.id AND b.owner_id = NULLIF($1, '')::uuid
			), ARRAY[]::text[]),
			i.created_at,
			u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url
		FROM images i
		JOIN users u ON u.id = i.author_id
		WHERE ($2 = '%%' OR i.title ILIKE $2 OR i.description ILIKE $2 OR i.category ILIKE $2)
		  AND ($3 = '' OR $3 = 'Все' OR i.category = $3)
		  AND (NULLIF($4, '')::uuid IS NULL OR EXISTS (SELECT 1 FROM board_images bi WHERE bi.board_id = NULLIF($4, '')::uuid AND bi.image_id = i.id))
		ORDER BY i.created_at DESC
		LIMIT $5 OFFSET $6`, viewerID, q, cat, boardID, limit, offset)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	list := make([]ImagePin, 0)
	for rows.Next() {
		var pin ImagePin
		if err := rows.Scan(
			&pin.ID, &pin.Title, &pin.Description, &pin.ImageURL, &pin.Category, &pin.Width, &pin.Height,
			&pin.LikesCount, &pin.IsLiked, &pin.SavedBoards, &pin.CreatedAt,
			&pin.Author.ID, &pin.Author.Username, &pin.Author.DisplayName, &pin.Author.AvatarKey, &pin.Author.AvatarURL,
		); err != nil {
			return nil, err
		}
		if pin.SavedBoards == nil {
			pin.SavedBoards = []string{}
		}
		list = append(list, pin)
	}
	return list, rows.Err()
}

func (s *Store) GetImage(ctx context.Context, imageID, viewerID string) (ImagePin, error) {
	var pin ImagePin
	err := s.Pool.QueryRow(ctx, `
		SELECT i.id::text, i.title, i.description, i.image_url, i.category, i.width, i.height,
			(SELECT count(*) FROM image_likes il WHERE il.image_id = i.id),
			EXISTS (SELECT 1 FROM image_likes il WHERE il.image_id = i.id AND il.user_id = NULLIF($2, '')::uuid),
			COALESCE((
				SELECT array_agg(bi.board_id::text)
				FROM board_images bi JOIN boards b ON b.id = bi.board_id
				WHERE bi.image_id = i.id AND b.owner_id = NULLIF($2, '')::uuid
			), ARRAY[]::text[]),
			i.created_at,
			u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url
		FROM images i
		JOIN users u ON u.id = i.author_id
		WHERE i.id = $1::uuid`, imageID, viewerID).
		Scan(&pin.ID, &pin.Title, &pin.Description, &pin.ImageURL, &pin.Category, &pin.Width, &pin.Height,
			&pin.LikesCount, &pin.IsLiked, &pin.SavedBoards, &pin.CreatedAt,
			&pin.Author.ID, &pin.Author.Username, &pin.Author.DisplayName, &pin.Author.AvatarKey, &pin.Author.AvatarURL)
	if pin.SavedBoards == nil {
		pin.SavedBoards = []string{}
	}
	return pin, mapDBError(err)
}

func (s *Store) CreateImage(ctx context.Context, authorID, title, description, imageURL, category string, width, height int) (ImagePin, error) {
	title = strings.TrimSpace(title)
	imageURL = strings.TrimSpace(imageURL)
	if title == "" || imageURL == "" {
		return ImagePin{}, fmt.Errorf("%w: укажите название и изображение", ErrInvalid)
	}
	if strings.TrimSpace(category) == "" {
		category = "Дизайн"
	}
	if width <= 0 {
		width = 480
	}
	if height <= 0 {
		height = 600
	}
	id, err := auth.NewUUID()
	if err != nil {
		return ImagePin{}, err
	}
	_, err = s.Pool.Exec(ctx, `
		INSERT INTO images (id, author_id, title, description, image_url, category, width, height)
		VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8)`,
		id, authorID, title, strings.TrimSpace(description), imageURL, strings.TrimSpace(category), width, height)
	if err != nil {
		return ImagePin{}, mapDBError(err)
	}
	return s.GetImage(ctx, id, authorID)
}

func (s *Store) DeleteImage(ctx context.Context, imageID, userID string) error {
	tag, err := s.Pool.Exec(ctx, `DELETE FROM images WHERE id = $1::uuid AND author_id = $2::uuid`, imageID, userID)
	if err != nil {
		return mapDBError(err)
	}
	if tag.RowsAffected() == 0 {
		return ErrForbidden
	}
	return nil
}

func (s *Store) LikeImage(ctx context.Context, imageID, userID string) (string, bool, error) {
	var authorID string
	if err := s.Pool.QueryRow(ctx, `SELECT author_id::text FROM images WHERE id = $1::uuid`, imageID).Scan(&authorID); err != nil {
		return "", false, mapDBError(err)
	}
	tag, err := s.Pool.Exec(ctx, `INSERT INTO image_likes (image_id, user_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`, imageID, userID)
	return authorID, tag.RowsAffected() > 0, mapDBError(err)
}

func (s *Store) UnlikeImage(ctx context.Context, imageID, userID string) error {
	_, err := s.Pool.Exec(ctx, `DELETE FROM image_likes WHERE image_id = $1::uuid AND user_id = $2::uuid`, imageID, userID)
	return mapDBError(err)
}

func (s *Store) ListBoards(ctx context.Context, ownerID string) ([]Board, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT b.id::text, b.owner_id::text, b.title, b.description,
			(SELECT count(*) FROM board_images bi WHERE bi.board_id = b.id),
			COALESCE((
				SELECT i.image_url FROM board_images bi
				JOIN images i ON i.id = bi.image_id
				WHERE bi.board_id = b.id ORDER BY bi.saved_at DESC LIMIT 1
			), ''),
			b.created_at
		FROM boards b
		WHERE b.owner_id = $1::uuid
		ORDER BY b.created_at DESC`, ownerID)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	list := make([]Board, 0)
	for rows.Next() {
		var b Board
		if err := rows.Scan(&b.ID, &b.OwnerID, &b.Title, &b.Description, &b.ImageCount, &b.CoverURL, &b.CreatedAt); err != nil {
			return nil, err
		}
		list = append(list, b)
	}
	return list, rows.Err()
}

func (s *Store) CreateBoard(ctx context.Context, ownerID, title, description string) (Board, error) {
	title = strings.TrimSpace(title)
	if title == "" {
		return Board{}, fmt.Errorf("%w: укажите название доски", ErrInvalid)
	}
	id, err := auth.NewUUID()
	if err != nil {
		return Board{}, err
	}
	var b Board
	err = s.Pool.QueryRow(ctx, `
		INSERT INTO boards (id, owner_id, title, description)
		VALUES ($1::uuid, $2::uuid, $3, $4)
		RETURNING id::text, owner_id::text, title, description, 0, '', created_at`,
		id, ownerID, title, strings.TrimSpace(description)).
		Scan(&b.ID, &b.OwnerID, &b.Title, &b.Description, &b.ImageCount, &b.CoverURL, &b.CreatedAt)
	return b, mapDBError(err)
}

func (s *Store) RenameBoard(ctx context.Context, boardID, ownerID, title, description string) (Board, error) {
	title = strings.TrimSpace(title)
	if title == "" {
		return Board{}, fmt.Errorf("%w: укажите название доски", ErrInvalid)
	}
	var b Board
	err := s.Pool.QueryRow(ctx, `
		UPDATE boards SET title = $3, description = COALESCE(NULLIF($4, ''), description), updated_at = now()
		WHERE id = $1::uuid AND owner_id = $2::uuid
		RETURNING id::text, owner_id::text, title, description,
			(SELECT count(*) FROM board_images bi WHERE bi.board_id = boards.id),
			COALESCE((SELECT i.image_url FROM board_images bi JOIN images i ON i.id = bi.image_id WHERE bi.board_id = boards.id ORDER BY bi.saved_at DESC LIMIT 1), ''),
			created_at`, boardID, ownerID, title, strings.TrimSpace(description)).
		Scan(&b.ID, &b.OwnerID, &b.Title, &b.Description, &b.ImageCount, &b.CoverURL, &b.CreatedAt)
	if err != nil {
		return Board{}, mapDBError(err)
	}
	return b, nil
}

func (s *Store) DeleteBoard(ctx context.Context, boardID, ownerID string) error {
	tag, err := s.Pool.Exec(ctx, `DELETE FROM boards WHERE id = $1::uuid AND owner_id = $2::uuid`, boardID, ownerID)
	if err != nil {
		return mapDBError(err)
	}
	if tag.RowsAffected() == 0 {
		return ErrForbidden
	}
	return nil
}

// SaveImageToBoard проверяет владельца доски перед сохранением ссылки на изображение.
func (s *Store) SaveImageToBoard(ctx context.Context, boardID, ownerID, imageID string) error {
	var ok bool
	if err := s.Pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM boards WHERE id = $1::uuid AND owner_id = $2::uuid)`, boardID, ownerID).Scan(&ok); err != nil {
		return mapDBError(err)
	}
	if !ok {
		return ErrForbidden
	}
	_, err := s.Pool.Exec(ctx, `INSERT INTO board_images (board_id, image_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`, boardID, imageID)
	return mapDBError(err)
}

func (s *Store) RemoveImageFromBoard(ctx context.Context, boardID, ownerID, imageID string) error {
	var ok bool
	if err := s.Pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM boards WHERE id = $1::uuid AND owner_id = $2::uuid)`, boardID, ownerID).Scan(&ok); err != nil {
		return mapDBError(err)
	}
	if !ok {
		return ErrForbidden
	}
	_, err := s.Pool.Exec(ctx, `DELETE FROM board_images WHERE board_id = $1::uuid AND image_id = $2::uuid`, boardID, imageID)
	return mapDBError(err)
}
