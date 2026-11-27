# Архитектура платформы LOCO (MultiApp)

## Основные модули

- **Frontend (`frontend/src`)**: SPA на React 19 + React Router 7 + Tailwind CSS v4.
  - `context/AuthContext`: управление JWT Access + Refresh сессией с автоматической ротацией при HTTP 401.
  - `context/WebSocketContext`: постоянное WebSocket-соединение (`/ws`), учёт `online/offline` статусов, индикатор `печатает...` и доставка уведомлений в реальном времени.
  - `context/PlayerContext`: глобальный `<audio>`-плеер и очередь воспроизведения вне `<Routes>`, а также состояние плавающего мини-видеоплеера.
  - `context/ThemeContext`: тёмная и светлая темы (`data-theme`).
- **Backend (`backend/`)**: модульный Go 1.27 сервер.
  - `internal/auth`: bcrypt-хеширование, выпуск и проверка HS256 JWT, генерация и SHA-256 хеширование refresh-токенов, валидация полей регистрации.
  - `internal/ws`: потокобезопасный WebSocket Hub для адресной доставки событий участникам чатов и уведомлений.
  - `internal/store`: слой запросов PostgreSQL на `pgx/v5` с транзакциями и проверками прав доступа.
  - `internal/httpapi`: REST API с проверками авторизации, безопасной загрузкой медиа (`/api/upload`) и раздачей SPA + статики.
- **Database (`database/migrations/`)**:
  - `001_initial.sql`: базовые таблицы (`users`, `posts`, `chats`, `chat_members`, `messages`).
  - `002_full_platform.sql`: расширение всех таблиц (`follows`, `refresh_tokens`, `post_likes`, `post_comments`, `tracks`, `track_likes`, `listening_history`, `playlists`, `playlist_tracks`, `videos`, `video_likes`, `video_comments`, `video_history`, `images`, `image_likes`, `boards`, `board_images`, `news`, `notifications`).
  - `003_demo_seed.sql`: демонстрационные данные и локальные медиафайлы.
