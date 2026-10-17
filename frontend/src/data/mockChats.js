export const demoUser = {
  id: '00000000-0000-4000-8000-000000000001',
  displayName: 'Demyan',
  username: 'demyan_lox',
  avatarKey: 'demyan',
}

const samples = [
  ['LOCO Комьюнити', 'group', 'loco', 'Кто играет сегодня? Собираемся вечером', 'Алексей', '2026-10-15T09:42:00+03:00', 1, 3],
  ['Аниме | Обсуждения', 'group', 'anime', 'Новый тред: какой жанр лучше?', 'Саша', '2026-10-15T09:31:00+03:00', 1, 3],
  ['Алексей', 'direct', 'alexey', 'Го в доту? Я уже в лобби', 'Алексей', '2026-10-15T09:17:00+03:00', 1, 2],
  ['Игровые новости', 'group', 'games', 'Вышел новый трейлер Elden Ring', 'Алексей', '2026-10-15T08:53:00+03:00', 1, 3],
  ['Музыка', 'group', 'music', 'Скинул новый трек. Послушайте!', 'Саша', '2026-10-15T08:22:00+03:00', 1, 3],
  ['Разговоры', 'group', 'talk', 'Просто: как проходит ваш день?', 'Саша', '2026-10-15T07:50:00+03:00', 0, 3],
  ['Саша', 'direct', 'sasha', 'Привет! Как продвигается проект?', 'Саша', '2026-10-14T19:24:00+03:00', 0, 2],
  ['Дизайн и вдохновение', 'group', 'design', 'Собрал референсы для тёмной темы', 'Алексей', '2026-10-14T18:30:00+03:00', 0, 3],
]

export const mockChats = samples.map((chat, index) => ({
  id: `10000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
  title: chat[0],
  kind: chat[1],
  avatarKey: chat[2],
  lastMessage: chat[3],
  lastAuthor: chat[4],
  updatedAt: chat[5],
  unreadCount: chat[6],
  memberCount: chat[7],
}))

export function formatChatTime(value) {
  const date = new Date(value)
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
  if (day !== '2026-10-15') return '14 окт.'
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' }).format(date)
}
