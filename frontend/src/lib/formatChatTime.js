const timeZone = 'Europe/Moscow'
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })

/** Показывает время сегодняшних сообщений и дату остальных по московскому времени. */
export function formatChatTime(value, now = new Date()) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  if (dayFormat.format(date) === dayFormat.format(now)) {
    return new Intl.DateTimeFormat('ru-RU', { timeZone, hour: '2-digit', minute: '2-digit' }).format(date)
  }
  const sameYear = dayFormat.format(date).slice(0, 4) === dayFormat.format(now).slice(0, 4)
  return new Intl.DateTimeFormat('ru-RU', { timeZone, day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }).format(date)
}
