# Vite собирает клиент в /app/frontend/dist.
FROM node:24-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Сборка сервера без CGO для Alpine Linux.
FROM golang:1.27-alpine AS backend-builder
WORKDIR /app/backend
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 GOOS=linux go build -o /loco-server ./cmd/server

# В итоговый образ попадают готовый сервер, клиент, миграции и медиафайлы.
FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app
COPY --from=backend-builder /loco-server /app/loco-server
COPY --from=frontend-builder /app/frontend/dist /app/frontend/dist
COPY database /app/database
COPY media /app/media
RUN mkdir -p /app/uploads

ENV HTTP_ADDR=0.0.0.0:8080
ENV FRONTEND_DIR=/app/frontend/dist
ENV MEDIA_DIR=/app/media
ENV UPLOADS_DIR=/app/uploads

EXPOSE 8080
CMD ["/app/loco-server"]
