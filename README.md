# LOCO

Лента постов, чаты, музыка, видео, галерея и новости. React, Tailwind CSS, Go и PostgreSQL.

**Тестовые аккаунты.** `ilya_sushkov` и `daniil_korotaev`, пароль для обоих — `loco2026`.

## Запуск

**Windows.** Распакуйте [архив](https://github.com/perfectuum/loco/releases/latest/download/LOCO_Windows_x64.zip), запустите `START.cmd` и откройте [localhost:8080](http://127.0.0.1:8080). Для остановки есть `STOP.cmd`.

**Docker.** Из корня проекта запустите `docker compose up --build`. Адрес тот же.

**Вручную.** В PostgreSQL 17 создайте базу `loco` и роль `loco` с паролем и правами владельца. Скопируйте [`.env.example`](.env.example) в `.env`, укажите строку подключения в `DATABASE_URL` и задайте `JWT_SECRET`. Другие параметры — `HTTP_ADDR`, `FRONTEND_DIR`, `UPLOADS_DIR`, `MEDIA_DIR`.

Сервер запускается из корня проекта и сам применяет миграции.

```powershell
go -C backend build -o ../loco.exe ./cmd/server
.\loco.exe
```

Для клиента откройте второй терминал. После запуска откройте [localhost:5173](http://127.0.0.1:5173).

```sh
cd frontend
npm ci
npm run dev
```

[Клиент](frontend/) · [Сервер](backend/) · [Миграции](database/migrations/)

Проверки API, браузера и мобильной вёрстки описаны в [scripts/qa](scripts/qa/).

Фронтенд — [Илья Сушков](https://github.com/perfectuum). Бэкенд — [Даниил Коротаев](https://github.com/Taev1706).
