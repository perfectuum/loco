SELECT id, username, display_name, avatar_key, bio FROM users ORDER BY username;

SELECT p.id, p.body, p.created_at, u.username, u.display_name
FROM posts p JOIN users u ON u.id = p.author_id
ORDER BY p.created_at DESC;

SELECT m.id, m.body, m.created_at, u.display_name
FROM messages m JOIN users u ON u.id = m.sender_id
WHERE m.chat_id = '10000000-0000-4000-8000-000000000001'
ORDER BY m.created_at;

BEGIN;
INSERT INTO users (id, username, email, display_name)
VALUES ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'sql_check', 'sql_check@example.test', 'Проверка SQL');
SELECT id, username FROM users WHERE username = 'sql_check';
ROLLBACK;
