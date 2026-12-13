package store

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"loco/backend/internal/auth"
)

type Chat struct {
	ID          string    `json:"id"`
	Title       string    `json:"title"`
	Kind        string    `json:"kind"`
	AvatarKey   string    `json:"avatarKey"`
	AvatarURL   string    `json:"avatarUrl"`
	OtherUserID string    `json:"otherUserId,omitempty"`
	LastMessage string    `json:"lastMessage"`
	LastAuthor  string    `json:"lastAuthor"`
	UpdatedAt   time.Time `json:"updatedAt"`
	UnreadCount int       `json:"unreadCount"`
	MemberCount int       `json:"memberCount"`
}

type ReplySnippet struct {
	ID         string `json:"id"`
	SenderName string `json:"senderName"`
	Body       string `json:"body"`
	ImageURL   string `json:"imageUrl,omitempty"`
	IsDeleted  bool   `json:"isDeleted"`
}

type ChatMessage struct {
	ID        string        `json:"id"`
	ChatID    string        `json:"chatId"`
	SenderID  string        `json:"senderId"`
	Body      string        `json:"body"`
	ImageURL  string        `json:"imageUrl"`
	ReplyToID string        `json:"replyToId,omitempty"`
	ReplyTo   *ReplySnippet `json:"replyTo,omitempty"`
	EditedAt  *time.Time    `json:"editedAt,omitempty"`
	IsDeleted bool          `json:"isDeleted"`
	CreatedAt time.Time     `json:"createdAt"`
	Sender    User          `json:"sender"`
}

func (s *Store) Chats(ctx context.Context) ([]Chat, error) {
	return s.ChatsForUser(ctx, DemoUserID)
}

// ChatsForUser возвращает чаты участника с последним сообщением и счётчиком непрочитанных.
func (s *Store) ChatsForUser(ctx context.Context, userID string) ([]Chat, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT c.id::text,
			CASE WHEN c.kind = 'direct' AND other.display_name IS NOT NULL THEN other.display_name ELSE c.title END,
			c.kind,
			CASE WHEN c.kind = 'direct' AND other.avatar_key IS NOT NULL THEN other.avatar_key ELSE c.avatar_key END,
			CASE WHEN c.kind = 'direct' AND other.avatar_url IS NOT NULL THEN other.avatar_url ELSE '' END,
			COALESCE(other.id::text, ''),
			CASE
				WHEN last.id IS NULL THEN ''
				WHEN last.is_deleted THEN 'Сообщение удалено'
				WHEN length(trim(last.body)) = 0 AND last.image_url <> '' THEN 'Фотография'
				ELSE last.body
			END,
			COALESCE(last.display_name, ''),
			COALESCE(last.created_at, c.created_at),
			(SELECT count(*) FROM messages m WHERE m.chat_id = c.id AND m.sender_id <> $1::uuid AND m.created_at > cm.last_read_at AND m.is_deleted = false),
			(SELECT count(*) FROM chat_members members WHERE members.chat_id = c.id)
		FROM chats c
		JOIN chat_members cm ON cm.chat_id = c.id AND cm.user_id = $1::uuid
		LEFT JOIN LATERAL (
			SELECT u.id, u.display_name, u.avatar_key, u.avatar_url
			FROM chat_members om JOIN users u ON u.id = om.user_id
			WHERE om.chat_id = c.id AND om.user_id <> $1::uuid
			LIMIT 1
		) other ON c.kind = 'direct'
		LEFT JOIN LATERAL (
			SELECT m.id, m.body, m.image_url, m.is_deleted, m.created_at, u.display_name
			FROM messages m JOIN users u ON u.id = m.sender_id
			WHERE m.chat_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1
		) last ON true
		ORDER BY COALESCE(last.created_at, c.created_at) DESC, c.id LIMIT 100`, userID)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	chats := make([]Chat, 0)
	for rows.Next() {
		var c Chat
		if err := rows.Scan(&c.ID, &c.Title, &c.Kind, &c.AvatarKey, &c.AvatarURL, &c.OtherUserID, &c.LastMessage, &c.LastAuthor, &c.UpdatedAt, &c.UnreadCount, &c.MemberCount); err != nil {
			return nil, err
		}
		chats = append(chats, c)
	}
	return chats, rows.Err()
}

func (s *Store) IsChatMember(ctx context.Context, chatID, userID string) (bool, error) {
	var ok bool
	err := s.Pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM chat_members WHERE chat_id = $1::uuid AND user_id = $2::uuid)`, chatID, userID).Scan(&ok)
	return ok, mapDBError(err)
}

func (s *Store) ChatMemberIDs(ctx context.Context, chatID string) ([]string, error) {
	rows, err := s.Pool.Query(ctx, `SELECT user_id::text FROM chat_members WHERE chat_id = $1::uuid`, chatID)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	ids := make([]string, 0)
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

func (s *Store) ListChatMembers(ctx context.Context, chatID, viewerID string) ([]User, error) {
	ok, err := s.IsChatMember(ctx, chatID, viewerID)
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, ErrForbidden
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url, u.bio,
			(SELECT count(*) FROM follows WHERE following_id = u.id),
			(SELECT count(*) FROM follows WHERE follower_id = u.id),
			(SELECT count(*) FROM posts WHERE author_id = u.id),
			EXISTS (SELECT 1 FROM follows WHERE follower_id = $2::uuid AND following_id = u.id)
		FROM chat_members cm
		JOIN users u ON u.id = cm.user_id
		WHERE cm.chat_id = $1::uuid
		ORDER BY u.display_name`, chatID, viewerID)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	members := make([]User, 0)
	for rows.Next() {
		var u User
		if err := rows.Scan(&u.ID, &u.Username, &u.DisplayName, &u.AvatarKey, &u.AvatarURL, &u.Bio,
			&u.FollowersCount, &u.FollowingCount, &u.PostsCount, &u.IsFollowing); err != nil {
			return nil, err
		}
		members = append(members, u)
	}
	return members, rows.Err()
}

// CreateOrGetDirectChat находит личный диалог или создаёт его для двух участников.
func (s *Store) CreateOrGetDirectChat(ctx context.Context, userID, targetUserID string) (Chat, error) {
	if userID == targetUserID {
		return Chat{}, fmt.Errorf("%w: выберите другого собеседника", ErrInvalid)
	}
	var targetName, targetAvatarKey string
	if err := s.Pool.QueryRow(ctx, `SELECT display_name, avatar_key FROM users WHERE id = $1::uuid`, targetUserID).Scan(&targetName, &targetAvatarKey); err != nil {
		return Chat{}, mapDBError(err)
	}

	var existingID string
	err := s.Pool.QueryRow(ctx, `
		SELECT c.id::text
		FROM chats c
		JOIN chat_members m1 ON m1.chat_id = c.id AND m1.user_id = $1::uuid
		JOIN chat_members m2 ON m2.chat_id = c.id AND m2.user_id = $2::uuid
		WHERE c.kind = 'direct'
		LIMIT 1`, userID, targetUserID).Scan(&existingID)
	if err == nil && existingID != "" {
		return s.getChatForUser(ctx, existingID, userID)
	}

	chatID, err := auth.NewUUID()
	if err != nil {
		return Chat{}, err
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return Chat{}, err
	}
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx, `
		INSERT INTO chats (id, title, kind, avatar_key)
		VALUES ($1::uuid, $2, 'direct', $3)`, chatID, targetName, targetAvatarKey); err != nil {
		return Chat{}, mapDBError(err)
	}
	for _, uid := range []string{userID, targetUserID} {
		if _, err := tx.Exec(ctx, `INSERT INTO chat_members (chat_id, user_id, last_read_at) VALUES ($1::uuid, $2::uuid, now())`, chatID, uid); err != nil {
			return Chat{}, mapDBError(err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return Chat{}, err
	}
	return s.getChatForUser(ctx, chatID, userID)
}

func (s *Store) CreateGroupChat(ctx context.Context, userID, title string, memberIDs []string) (Chat, error) {
	title = strings.TrimSpace(title)
	if title == "" {
		return Chat{}, fmt.Errorf("%w: укажите название группы", ErrInvalid)
	}
	chatID, err := auth.NewUUID()
	if err != nil {
		return Chat{}, err
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return Chat{}, err
	}
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx, `
		INSERT INTO chats (id, title, kind, avatar_key)
		VALUES ($1::uuid, $2, 'group', 'talk')`, chatID, title); err != nil {
		return Chat{}, mapDBError(err)
	}
	seen := map[string]bool{userID: true}
	allMembers := []string{userID}
	for _, m := range memberIDs {
		if m != "" && !seen[m] {
			seen[m] = true
			allMembers = append(allMembers, m)
		}
	}
	for _, uid := range allMembers {
		if _, err := tx.Exec(ctx, `INSERT INTO chat_members (chat_id, user_id, last_read_at) VALUES ($1::uuid, $2::uuid, now())`, chatID, uid); err != nil {
			return Chat{}, mapDBError(err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return Chat{}, err
	}
	return s.getChatForUser(ctx, chatID, userID)
}

func (s *Store) getChatForUser(ctx context.Context, chatID, userID string) (Chat, error) {
	chats, err := s.ChatsForUser(ctx, userID)
	if err != nil {
		return Chat{}, err
	}
	for _, c := range chats {
		if c.ID == chatID {
			return c, nil
		}
	}
	return Chat{}, ErrNotFound
}

// ListMessages проверяет, состоит ли пользователь в чате, прежде чем загрузить историю.
func (s *Store) ListMessages(ctx context.Context, chatID, userID string, limit int) ([]ChatMessage, error) {
	ok, err := s.IsChatMember(ctx, chatID, userID)
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, ErrForbidden
	}
	if limit <= 0 || limit > 200 {
		limit = 80
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT m.id::text, m.chat_id::text, m.sender_id::text, m.body, m.image_url,
			COALESCE(m.reply_to_id::text, ''), m.edited_at, m.is_deleted, m.created_at,
			u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url,
			COALESCE(rm.id::text, ''), COALESCE(ru.display_name, ''), COALESCE(rm.body, ''), COALESCE(rm.image_url, ''), COALESCE(rm.is_deleted, false)
		FROM messages m
		JOIN users u ON u.id = m.sender_id
		LEFT JOIN messages rm ON rm.id = m.reply_to_id
		LEFT JOIN users ru ON ru.id = rm.sender_id
		WHERE m.chat_id = $1::uuid
		ORDER BY m.created_at DESC, m.id DESC
		LIMIT $2`, chatID, limit)
	if err != nil {
		return nil, mapDBError(err)
	}
	defer rows.Close()
	list := make([]ChatMessage, 0)
	for rows.Next() {
		var msg ChatMessage
		var rID, rSender, rBody, rImg string
		var rDel bool
		if err := rows.Scan(
			&msg.ID, &msg.ChatID, &msg.SenderID, &msg.Body, &msg.ImageURL,
			&msg.ReplyToID, &msg.EditedAt, &msg.IsDeleted, &msg.CreatedAt,
			&msg.Sender.ID, &msg.Sender.Username, &msg.Sender.DisplayName, &msg.Sender.AvatarKey, &msg.Sender.AvatarURL,
			&rID, &rSender, &rBody, &rImg, &rDel,
		); err != nil {
			return nil, err
		}
		if rID != "" {
			if rDel {
				rBody = "Сообщение удалено"
				rImg = ""
			}
			msg.ReplyTo = &ReplySnippet{ID: rID, SenderName: rSender, Body: rBody, ImageURL: rImg, IsDeleted: rDel}
		}
		if msg.IsDeleted {
			msg.Body = ""
			msg.ImageURL = ""
		}
		list = append(list, msg)
	}
	slices.Reverse(list)
	return list, rows.Err()
}

// CreateMessage проверяет, состоит ли автор в чате, и игнорирует ссылки на сообщения из других чатов.
func (s *Store) CreateMessage(ctx context.Context, chatID, senderID, body, imageURL, replyToID string) (ChatMessage, error) {
	ok, err := s.IsChatMember(ctx, chatID, senderID)
	if err != nil {
		return ChatMessage{}, err
	}
	if !ok {
		return ChatMessage{}, ErrForbidden
	}
	body = strings.TrimSpace(body)
	imageURL = strings.TrimSpace(imageURL)
	replyToID = strings.TrimSpace(replyToID)
	if body == "" && imageURL == "" {
		return ChatMessage{}, fmt.Errorf("%w: сообщение не может быть пустым", ErrInvalid)
	}
	if replyToID != "" {
		var sameChat bool
		if err := s.Pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM messages WHERE id = $1::uuid AND chat_id = $2::uuid)`, replyToID, chatID).Scan(&sameChat); err != nil {
			return ChatMessage{}, mapDBError(err)
		}
		if !sameChat {
			replyToID = ""
		}
	}
	id, err := auth.NewUUID()
	if err != nil {
		return ChatMessage{}, err
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return ChatMessage{}, err
	}
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx, `
		INSERT INTO messages (id, chat_id, sender_id, body, image_url, reply_to_id)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, NULLIF($6, '')::uuid)`,
		id, chatID, senderID, body, imageURL, replyToID); err != nil {
		return ChatMessage{}, mapDBError(err)
	}
	if _, err := tx.Exec(ctx, `
		UPDATE chat_members SET last_read_at = now()
		WHERE chat_id = $1::uuid AND user_id = $2::uuid`, chatID, senderID); err != nil {
		return ChatMessage{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return ChatMessage{}, err
	}
	return s.getMessageByID(ctx, id)
}

func (s *Store) getMessageByID(ctx context.Context, messageID string) (ChatMessage, error) {
	var msg ChatMessage
	var rID, rSender, rBody, rImg string
	var rDel bool
	err := s.Pool.QueryRow(ctx, `
		SELECT m.id::text, m.chat_id::text, m.sender_id::text, m.body, m.image_url,
			COALESCE(m.reply_to_id::text, ''), m.edited_at, m.is_deleted, m.created_at,
			u.id::text, u.username, u.display_name, u.avatar_key, u.avatar_url,
			COALESCE(rm.id::text, ''), COALESCE(ru.display_name, ''), COALESCE(rm.body, ''), COALESCE(rm.image_url, ''), COALESCE(rm.is_deleted, false)
		FROM messages m
		JOIN users u ON u.id = m.sender_id
		LEFT JOIN messages rm ON rm.id = m.reply_to_id
		LEFT JOIN users ru ON ru.id = rm.sender_id
		WHERE m.id = $1::uuid`, messageID).
		Scan(&msg.ID, &msg.ChatID, &msg.SenderID, &msg.Body, &msg.ImageURL,
			&msg.ReplyToID, &msg.EditedAt, &msg.IsDeleted, &msg.CreatedAt,
			&msg.Sender.ID, &msg.Sender.Username, &msg.Sender.DisplayName, &msg.Sender.AvatarKey, &msg.Sender.AvatarURL,
			&rID, &rSender, &rBody, &rImg, &rDel)
	if err != nil {
		return ChatMessage{}, mapDBError(err)
	}
	if rID != "" {
		if rDel {
			rBody = "Сообщение удалено"
			rImg = ""
		}
		msg.ReplyTo = &ReplySnippet{ID: rID, SenderName: rSender, Body: rBody, ImageURL: rImg, IsDeleted: rDel}
	}
	if msg.IsDeleted {
		msg.Body = ""
		msg.ImageURL = ""
	}
	return msg, nil
}

// EditMessage разрешает автору изменять сообщение, пока оно не удалено.
func (s *Store) EditMessage(ctx context.Context, messageID, userID, body string) (ChatMessage, error) {
	body = strings.TrimSpace(body)
	if body == "" {
		return ChatMessage{}, fmt.Errorf("%w: текст сообщения не может быть пустым", ErrInvalid)
	}
	var senderID string
	var isDeleted bool
	if err := s.Pool.QueryRow(ctx, `SELECT sender_id::text, is_deleted FROM messages WHERE id = $1::uuid`, messageID).Scan(&senderID, &isDeleted); err != nil {
		return ChatMessage{}, mapDBError(err)
	}
	if senderID != userID {
		return ChatMessage{}, ErrForbidden
	}
	if isDeleted {
		return ChatMessage{}, fmt.Errorf("%w: удалённое сообщение нельзя редактировать", ErrInvalid)
	}
	if _, err := s.Pool.Exec(ctx, `
		UPDATE messages SET body = $2, edited_at = now(), updated_at = now()
		WHERE id = $1::uuid`, messageID, body); err != nil {
		return ChatMessage{}, mapDBError(err)
	}
	return s.getMessageByID(ctx, messageID)
}

// DeleteMessage по запросу автора очищает сообщение и помечает его как удалённое.
func (s *Store) DeleteMessage(ctx context.Context, messageID, userID string) (ChatMessage, error) {
	var senderID string
	if err := s.Pool.QueryRow(ctx, `SELECT sender_id::text FROM messages WHERE id = $1::uuid`, messageID).Scan(&senderID); err != nil {
		return ChatMessage{}, mapDBError(err)
	}
	if senderID != userID {
		return ChatMessage{}, ErrForbidden
	}
	if _, err := s.Pool.Exec(ctx, `
		UPDATE messages SET is_deleted = true, body = '', image_url = '', updated_at = now()
		WHERE id = $1::uuid`, messageID); err != nil {
		return ChatMessage{}, mapDBError(err)
	}
	return s.getMessageByID(ctx, messageID)
}

// MarkChatRead обновляет время чтения чата для подсчёта непрочитанных сообщений.
func (s *Store) MarkChatRead(ctx context.Context, chatID, userID string) error {
	tag, err := s.Pool.Exec(ctx, `
		UPDATE chat_members SET last_read_at = now()
		WHERE chat_id = $1::uuid AND user_id = $2::uuid`, chatID, userID)
	if err != nil {
		return mapDBError(err)
	}
	if tag.RowsAffected() == 0 {
		return ErrForbidden
	}
	return nil
}
