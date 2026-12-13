package store

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"loco/backend/internal/auth"

	"github.com/jackc/pgx/v5"
)

type CreateUserInput struct {
	Phone        string
	Email        string
	Username     string
	DisplayName  string
	BirthDate    time.Time
	PasswordHash string
}

type UpdateProfileInput struct {
	DisplayName *string
	Bio         *string
	AvatarURL   *string
	AvatarKey   *string
	Phone       *string
}

type AuthRecord struct {
	User         UserPrivate
	PasswordHash string
}

// CreateUser в одной транзакции создаёт учётную запись и добавляет пользователя в демочат.
func (s *Store) CreateUser(ctx context.Context, in CreateUserInput) (UserPrivate, error) {
	id, err := auth.NewUUID()
	if err != nil {
		return UserPrivate{}, err
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return UserPrivate{}, err
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, `
		INSERT INTO users (id, username, email, phone, birth_date, password_hash, display_name, avatar_key, avatar_url, bio)
		VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, 'person', '', '')`,
		id, in.Username, in.Email, in.Phone, in.BirthDate, in.PasswordHash, strings.TrimSpace(in.DisplayName))
	if err != nil {
		constraint := isDuplicateField(err)
		switch {
		case strings.Contains(constraint, "username"):
			return UserPrivate{}, fmt.Errorf("%w: этот никнейм уже занят", ErrConflict)
		case strings.Contains(constraint, "email"):
			return UserPrivate{}, fmt.Errorf("%w: эта почта уже зарегистрирована", ErrConflict)
		case strings.Contains(constraint, "phone"):
			return UserPrivate{}, fmt.Errorf("%w: этот номер телефона уже используется", ErrConflict)
		}
		return UserPrivate{}, mapDBError(err)
	}

	_, _ = tx.Exec(ctx, `
		INSERT INTO chat_members (chat_id, user_id, last_read_at)
		SELECT id, $1::uuid, now() FROM chats WHERE id = '10000000-0000-4000-8000-000000000001'
		ON CONFLICT DO NOTHING`, id)

	if err := tx.Commit(ctx); err != nil {
		return UserPrivate{}, err
	}
	return s.GetUserPrivate(ctx, id)
}

func (s *Store) FindUserForLogin(ctx context.Context, login string) (AuthRecord, error) {
	trimmed := strings.TrimSpace(login)
	phoneNorm, phoneErr := auth.NormalizePhone(trimmed)
	queryPhone := ""
	if phoneErr == nil {
		queryPhone = phoneNorm
	}
	var rec AuthRecord
	var phone *string
	var birthDate *time.Time
	err := s.Pool.QueryRow(ctx, `
		SELECT u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url, u.bio,
			u.email, u.phone, u.birth_date, u.password_hash,
			(SELECT count(*) FROM follows WHERE following_id = u.id),
			(SELECT count(*) FROM follows WHERE follower_id = u.id),
			(SELECT count(*) FROM posts WHERE author_id = u.id)
		FROM users u
		WHERE lower(u.email) = lower($1)
		   OR lower(u.username) = lower($1)
		   OR ($2 <> '' AND u.phone = $2)
		LIMIT 1`, trimmed, queryPhone).
		Scan(&rec.User.ID, &rec.User.Username, &rec.User.DisplayName, &rec.User.AvatarKey, &rec.User.AvatarURL, &rec.User.Bio,
			&rec.User.Email, &phone, &birthDate, &rec.PasswordHash,
			&rec.User.FollowersCount, &rec.User.FollowingCount, &rec.User.PostsCount)
	if err != nil {
		return AuthRecord{}, mapDBError(err)
	}
	if phone != nil {
		rec.User.Phone = *phone
	}
	if birthDate != nil {
		rec.User.BirthDate = birthDate.Format("2006-01-02")
	}
	return rec, nil
}

func (s *Store) GetUserPrivate(ctx context.Context, userID string) (UserPrivate, error) {
	var u UserPrivate
	var phone *string
	var birthDate *time.Time
	err := s.Pool.QueryRow(ctx, `
		SELECT u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url, u.bio,
			u.email, u.phone, u.birth_date,
			(SELECT count(*) FROM follows WHERE following_id = u.id),
			(SELECT count(*) FROM follows WHERE follower_id = u.id),
			(SELECT count(*) FROM posts WHERE author_id = u.id)
		FROM users u
		WHERE u.id = $1::uuid`, userID).
		Scan(&u.ID, &u.Username, &u.DisplayName, &u.AvatarKey, &u.AvatarURL, &u.Bio,
			&u.Email, &phone, &birthDate,
			&u.FollowersCount, &u.FollowingCount, &u.PostsCount)
	if err != nil {
		return UserPrivate{}, mapDBError(err)
	}
	if phone != nil {
		u.Phone = *phone
	}
	if birthDate != nil {
		u.BirthDate = birthDate.Format("2006-01-02")
	}
	return u, nil
}

func (s *Store) GetProfile(ctx context.Context, identifier, viewerID string) (User, error) {
	var u User
	err := s.Pool.QueryRow(ctx, `
		SELECT u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url, u.bio,
			(SELECT count(*) FROM follows WHERE following_id = u.id),
			(SELECT count(*) FROM follows WHERE follower_id = u.id),
			(SELECT count(*) FROM posts WHERE author_id = u.id),
			EXISTS (SELECT 1 FROM follows WHERE follower_id = NULLIF($2, '')::uuid AND following_id = u.id)
		FROM users u
		WHERE lower(u.username) = lower($1) OR u.id::text = $1
		LIMIT 1`, strings.TrimSpace(identifier), viewerID).
		Scan(&u.ID, &u.Username, &u.DisplayName, &u.AvatarKey, &u.AvatarURL, &u.Bio,
			&u.FollowersCount, &u.FollowingCount, &u.PostsCount, &u.IsFollowing)
	if err != nil {
		return User{}, mapDBError(err)
	}
	return u, nil
}

// UpdateProfile проверяет поля и обновляет профиль только указанного пользователя.
func (s *Store) UpdateProfile(ctx context.Context, userID string, in UpdateProfileInput) (UserPrivate, error) {
	if in.DisplayName != nil {
		trimmed := strings.TrimSpace(*in.DisplayName)
		if trimmed == "" || len([]rune(trimmed)) > 80 {
			return UserPrivate{}, fmt.Errorf("%w: имя должно содержать от 1 до 80 символов", ErrInvalid)
		}
		in.DisplayName = &trimmed
	}
	if in.Phone != nil && strings.TrimSpace(*in.Phone) != "" {
		norm, err := auth.NormalizePhone(*in.Phone)
		if err != nil {
			return UserPrivate{}, fmt.Errorf("%w: %s", ErrInvalid, err.Error())
		}
		in.Phone = &norm
	}
	_, err := s.Pool.Exec(ctx, `
		UPDATE users SET
			display_name = COALESCE($2, display_name),
			bio = COALESCE($3, bio),
			avatar_url = COALESCE($4, avatar_url),
			avatar_key = COALESCE($5, avatar_key),
			phone = COALESCE($6, phone),
			updated_at = now()
		WHERE id = $1::uuid`,
		userID, in.DisplayName, in.Bio, in.AvatarURL, in.AvatarKey, in.Phone)
	if err != nil {
		if strings.Contains(isDuplicateField(err), "phone") {
			return UserPrivate{}, fmt.Errorf("%w: этот номер телефона уже используется", ErrConflict)
		}
		return UserPrivate{}, mapDBError(err)
	}
	return s.GetUserPrivate(ctx, userID)
}

func (s *Store) Users(ctx context.Context) ([]User, error) {
	return s.ListUsers(ctx, "", "", 100, 0)
}

func (s *Store) ListUsers(ctx context.Context, viewerID, query string, limit, offset int) ([]User, error) {
	if limit <= 0 || limit > 100 {
		limit = 30
	}
	if offset < 0 {
		offset = 0
	}
	q := "%" + strings.TrimSpace(query) + "%"
	rows, err := s.Pool.Query(ctx, `
		SELECT u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url, u.bio,
			(SELECT count(*) FROM follows WHERE following_id = u.id),
			(SELECT count(*) FROM follows WHERE follower_id = u.id),
			(SELECT count(*) FROM posts WHERE author_id = u.id),
			EXISTS (SELECT 1 FROM follows WHERE follower_id = NULLIF($1, '')::uuid AND following_id = u.id)
		FROM users u
		WHERE ($2 = '%%' OR u.username ILIKE $2 OR u.display_name ILIKE $2)
		ORDER BY u.username
		LIMIT $3 OFFSET $4`, viewerID, q, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	users := make([]User, 0)
	for rows.Next() {
		var u User
		if err := rows.Scan(&u.ID, &u.Username, &u.DisplayName, &u.AvatarKey, &u.AvatarURL, &u.Bio,
			&u.FollowersCount, &u.FollowingCount, &u.PostsCount, &u.IsFollowing); err != nil {
			return nil, err
		}
		users = append(users, u)
	}
	return users, rows.Err()
}

func (s *Store) FollowUser(ctx context.Context, followerID, followingID string) (bool, error) {
	if followerID == followingID {
		return false, fmt.Errorf("%w: нельзя подписаться на самого себя", ErrInvalid)
	}
	var exists bool
	if err := s.Pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE id = $1::uuid)`, followingID).Scan(&exists); err != nil {
		return false, mapDBError(err)
	}
	if !exists {
		return false, ErrNotFound
	}
	tag, err := s.Pool.Exec(ctx, `
		INSERT INTO follows (follower_id, following_id)
		VALUES ($1::uuid, $2::uuid)
		ON CONFLICT DO NOTHING`, followerID, followingID)
	if err != nil {
		return false, mapDBError(err)
	}
	return tag.RowsAffected() > 0, nil
}

func (s *Store) UnfollowUser(ctx context.Context, followerID, followingID string) error {
	_, err := s.Pool.Exec(ctx, `DELETE FROM follows WHERE follower_id = $1::uuid AND following_id = $2::uuid`, followerID, followingID)
	return mapDBError(err)
}

func (s *Store) ListFollows(ctx context.Context, userID, viewerID, kind string) ([]User, error) {
	joinCol := "f.follower_id"
	whereCol := "f.following_id"
	if kind == "following" {
		joinCol = "f.following_id"
		whereCol = "f.follower_id"
	}
	sql := fmt.Sprintf(`
		SELECT u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url, u.bio,
			(SELECT count(*) FROM follows WHERE following_id = u.id),
			(SELECT count(*) FROM follows WHERE follower_id = u.id),
			(SELECT count(*) FROM posts WHERE author_id = u.id),
			EXISTS (SELECT 1 FROM follows WHERE follower_id = NULLIF($2, '')::uuid AND following_id = u.id)
		FROM follows f
		JOIN users u ON u.id = %s
		WHERE %s = $1::uuid
		ORDER BY f.created_at DESC`, joinCol, whereCol)
	rows, err := s.Pool.Query(ctx, sql, userID, viewerID)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	list := make([]User, 0)
	for rows.Next() {
		var u User
		if err := rows.Scan(&u.ID, &u.Username, &u.DisplayName, &u.AvatarKey, &u.AvatarURL, &u.Bio,
			&u.FollowersCount, &u.FollowingCount, &u.PostsCount, &u.IsFollowing); err != nil {
			return nil, err
		}
		list = append(list, u)
	}
	return list, rows.Err()
}

func (s *Store) SaveRefreshToken(ctx context.Context, userID, tokenHash string, expiresAt time.Time) error {
	id, err := auth.NewUUID()
	if err != nil {
		return err
	}
	_, err = s.Pool.Exec(ctx, `
		INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
		VALUES ($1::uuid, $2::uuid, $3, $4)`, id, userID, tokenHash, expiresAt)
	return mapDBError(err)
}

// RotateRefreshToken блокирует запись, отзывает старый токен и сохраняет хеш нового.
func (s *Store) RotateRefreshToken(ctx context.Context, oldHash, newHash string, newExpires time.Time) (UserPrivate, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return UserPrivate{}, err
	}
	defer tx.Rollback(ctx)

	var userID string
	var revokedAt *time.Time
	var expiresAt time.Time
	err = tx.QueryRow(ctx, `
		SELECT user_id::text, revoked_at, expires_at
		FROM refresh_tokens
		WHERE token_hash = $1
		FOR UPDATE`, oldHash).Scan(&userID, &revokedAt, &expiresAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return UserPrivate{}, ErrNotFound
		}
		return UserPrivate{}, mapDBError(err)
	}
	if revokedAt != nil || expiresAt.Before(time.Now().UTC()) {
		return UserPrivate{}, ErrForbidden
	}
	if _, err := tx.Exec(ctx, `UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1`, oldHash); err != nil {
		return UserPrivate{}, err
	}
	newID, err := auth.NewUUID()
	if err != nil {
		return UserPrivate{}, err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
		VALUES ($1::uuid, $2::uuid, $3, $4)`, newID, userID, newHash, newExpires); err != nil {
		return UserPrivate{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return UserPrivate{}, err
	}
	return s.GetUserPrivate(ctx, userID)
}

func (s *Store) RevokeRefreshToken(ctx context.Context, tokenHash string) error {
	_, err := s.Pool.Exec(ctx, `UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL`, tokenHash)
	return err
}
