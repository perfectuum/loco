export async function getChats(signal) {
  const timeout = AbortSignal.timeout(5000)
  const response = await fetch('/api/chats', {
    signal: AbortSignal.any([signal, timeout]),
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('Не удалось получить диалоги. Проверьте, запущены ли сервер и база данных.')
  const result = await response.json()
  if (!result || !Array.isArray(result.data) || result.data.some(chat =>
    !chat || typeof chat.id !== 'string' || typeof chat.title !== 'string' ||
    !['direct', 'group'].includes(chat.kind) || typeof chat.avatarKey !== 'string' ||
    typeof chat.lastMessage !== 'string' || typeof chat.lastAuthor !== 'string' ||
    !Number.isInteger(chat.unreadCount) || chat.unreadCount < 0 ||
    !Number.isInteger(chat.memberCount) || chat.memberCount < 0 ||
    typeof chat.updatedAt !== 'string' ||
    Number.isNaN(Date.parse(chat.updatedAt))
  )) throw new Error('Сервер вернул данные в неожиданном формате.')
  return result.data
}
