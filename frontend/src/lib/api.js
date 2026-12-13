const REFRESH_KEY = 'loco_refresh_token'

let accessToken = ''
let refreshPromise = null
let authListener = null

export function setAuthToken(token) {
  accessToken = token || ''
}

export function getAuthToken() {
  return accessToken
}

export function getStoredRefreshToken() {
  try {
    return localStorage.getItem(REFRESH_KEY) || ''
  } catch {
    return ''
  }
}

export function setStoredRefreshToken(token) {
  try {
    if (token) localStorage.setItem(REFRESH_KEY, token)
    else localStorage.removeItem(REFRESH_KEY)
  } catch {
    return
  }
}

export function setAuthListener(fn) {
  authListener = fn
}

export class ApiError extends Error {
  constructor(message, status, code, fields) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields || {}
  }
}

async function rawFetch(url, options = {}) {
  const headers = new Headers(options.headers || {})
  headers.set('Accept', 'application/json')
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${accessToken}`)
  }
  return fetch(url, { ...options, headers, credentials: 'same-origin' })
}

/** Параллельные вызовы API ждут результата одного запроса на обновление сессии. */
export async function refreshSession() {
  if (refreshPromise) return refreshPromise
  refreshPromise = (async () => {
    const stored = getStoredRefreshToken()
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(stored ? { refreshToken: stored } : {}),
    })
    if (!res.ok) {
      setAuthToken('')
      setStoredRefreshToken('')
      if (authListener) authListener(null)
      return null
    }
    const data = await res.json()
    setAuthToken(data.accessToken)
    setStoredRefreshToken(data.refreshToken)
    if (authListener) authListener(data)
    return data
  })().finally(() => {
    refreshPromise = null
  })
  return refreshPromise
}

/** Задаёт тайм-аут. После ответа 401 вне /api/auth/ повторяет запрос один раз, если сессия обновилась. */
export async function apiRequest(url, options = {}) {
  const timeout = AbortSignal.timeout(options.timeoutMs || 12000)
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout

  let response = await rawFetch(url, { ...options, signal })
  if (response.status === 401 && !options._retried && !url.startsWith('/api/auth/')) {
    const refreshed = await refreshSession()
    if (refreshed?.accessToken) {
      response = await rawFetch(url, { ...options, signal, _retried: true })
    }
  }

  let payload = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (!response.ok) {
    const msg = payload?.error?.message || `Ошибка запроса (${response.status})`
    throw new ApiError(msg, response.status, payload?.error?.code || 'request_failed', payload?.error?.fields)
  }
  return payload
}

/** Отправляет файл через FormData и возвращает данные о загруженном файле. */
export async function uploadFile(file) {
  const form = new FormData()
  form.append('file', file)
  const res = await apiRequest('/api/upload', { method: 'POST', body: form, timeoutMs: 60000 })
  return res.data
}

/** Проверяет структуру списка чатов перед передачей в интерфейс. */
export async function getChats(signal) {
  const result = await apiRequest('/api/chats', { signal })
  if (!result || !Array.isArray(result.data) || result.data.some(chat =>
    !chat || typeof chat.id !== 'string' || typeof chat.title !== 'string' ||
    !['direct', 'group'].includes(chat.kind) || typeof chat.avatarKey !== 'string' ||
    typeof chat.lastMessage !== 'string' || typeof chat.lastAuthor !== 'string' ||
    !Number.isInteger(chat.unreadCount) || chat.unreadCount < 0 ||
    !Number.isInteger(chat.memberCount) || chat.memberCount < 0 ||
    typeof chat.updatedAt !== 'string' ||
    Number.isNaN(Date.parse(chat.updatedAt))
  )) {
    throw new Error('Сервер вернул данные в неожиданном формате.')
  }
  return result.data
}

export const authApi = {
  register: body => apiRequest('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: body => apiRequest('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  logout: refreshToken => apiRequest('/api/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) }),
  me: () => apiRequest('/api/auth/me').then(r => r.data),
}

export const usersApi = {
  list: (q = '') => apiRequest(`/api/users?q=${encodeURIComponent(q)}`).then(r => r.data),
  profile: identifier => apiRequest(`/api/profile/${encodeURIComponent(identifier)}`).then(r => r.data),
  updateProfile: body => apiRequest('/api/profile', { method: 'PATCH', body: JSON.stringify(body) }).then(r => r.data),
  follow: id => apiRequest(`/api/users/${id}/follow`, { method: 'POST' }),
  unfollow: id => apiRequest(`/api/users/${id}/follow`, { method: 'DELETE' }),
  followers: id => apiRequest(`/api/users/${id}/followers`).then(r => r.data),
  following: id => apiRequest(`/api/users/${id}/following`).then(r => r.data),
}

export const postsApi = {
  get: id => apiRequest(`/api/posts/${encodeURIComponent(id)}`).then(r => r.data),
  list: ({ tab = 'all', authorId = '', limit = 15, offset = 0 } = {}) =>
    apiRequest(`/api/posts?tab=${encodeURIComponent(tab)}&authorId=${encodeURIComponent(authorId)}&limit=${limit}&offset=${offset}`).then(r => r.data),
  create: body => apiRequest('/api/posts', { method: 'POST', body: JSON.stringify(body) }).then(r => r.data),
  remove: id => apiRequest(`/api/posts/${id}`, { method: 'DELETE' }),
  like: id => apiRequest(`/api/posts/${id}/like`, { method: 'POST' }),
  unlike: id => apiRequest(`/api/posts/${id}/like`, { method: 'DELETE' }),
  comments: id => apiRequest(`/api/posts/${id}/comments`).then(r => r.data),
  addComment: (id, body) => apiRequest(`/api/posts/${id}/comments`, { method: 'POST', body: JSON.stringify({ body }) }).then(r => r.data),
}

export const chatsApi = {
  list: getChats,
  startDirect: targetUserId => apiRequest('/api/chats', { method: 'POST', body: JSON.stringify({ kind: 'direct', targetUserId }) }).then(r => r.data),
  createGroup: (title, memberIds) => apiRequest('/api/chats', { method: 'POST', body: JSON.stringify({ kind: 'group', title, memberIds }) }).then(r => r.data),
  messages: chatId => apiRequest(`/api/chats/${chatId}/messages`).then(r => r.data),
  members: chatId => apiRequest(`/api/chats/${chatId}/members`).then(r => r.data),
  sendMessage: (chatId, body) => apiRequest(`/api/chats/${chatId}/messages`, { method: 'POST', body: JSON.stringify(body) }).then(r => r.data),
  editMessage: (messageId, body) => apiRequest(`/api/messages/${messageId}`, { method: 'PATCH', body: JSON.stringify({ body }) }).then(r => r.data),
  deleteMessage: messageId => apiRequest(`/api/messages/${messageId}`, { method: 'DELETE' }).then(r => r.data),
  markRead: chatId => apiRequest(`/api/chats/${chatId}/read`, { method: 'POST' }),
}

export const musicApi = {
  tracks: ({ q = '', liked = false, history = false } = {}) =>
    apiRequest(`/api/tracks?q=${encodeURIComponent(q)}&liked=${liked ? 1 : 0}&history=${history ? 1 : 0}`).then(r => r.data),
  createTrack: body => apiRequest('/api/tracks', { method: 'POST', body: JSON.stringify(body) }).then(r => r.data),
  likeTrack: id => apiRequest(`/api/tracks/${id}/like`, { method: 'POST' }),
  unlikeTrack: id => apiRequest(`/api/tracks/${id}/like`, { method: 'DELETE' }),
  recordPlay: id => apiRequest(`/api/tracks/${id}/play`, { method: 'POST' }),
  playlists: () => apiRequest('/api/playlists').then(r => r.data),
  createPlaylist: body => apiRequest('/api/playlists', { method: 'POST', body: JSON.stringify(body) }).then(r => r.data),
  updatePlaylist: (id, body) => apiRequest(`/api/playlists/${id}`, { method: 'PATCH', body: JSON.stringify(body) }).then(r => r.data),
  deletePlaylist: id => apiRequest(`/api/playlists/${id}`, { method: 'DELETE' }),
  addTrackToPlaylist: (playlistId, trackId) => apiRequest(`/api/playlists/${playlistId}/tracks`, { method: 'POST', body: JSON.stringify({ trackId }) }),
  removeTrackFromPlaylist: (playlistId, trackId) => apiRequest(`/api/playlists/${playlistId}/tracks/${trackId}`, { method: 'DELETE' }),
}

export const videosApi = {
  list: ({ q = '', category = '', history = false, limit = 24, offset = 0 } = {}) =>
    apiRequest(`/api/videos?q=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}&history=${history ? 1 : 0}&limit=${limit}&offset=${offset}`).then(r => r.data),
  get: id => apiRequest(`/api/videos/${id}`).then(r => r.data),
  create: body => apiRequest('/api/videos', { method: 'POST', body: JSON.stringify(body) }).then(r => r.data),
  remove: id => apiRequest(`/api/videos/${id}`, { method: 'DELETE' }),
  recordView: id => apiRequest(`/api/videos/${id}/view`, { method: 'POST' }),
  like: id => apiRequest(`/api/videos/${id}/like`, { method: 'POST' }),
  unlike: id => apiRequest(`/api/videos/${id}/like`, { method: 'DELETE' }),
  addComment: (id, body) => apiRequest(`/api/videos/${id}/comments`, { method: 'POST', body: JSON.stringify({ body }) }).then(r => r.data),
}

export const imagesApi = {
  list: ({ q = '', category = '', boardId = '', limit = 30, offset = 0 } = {}) =>
    apiRequest(`/api/images?q=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}&boardId=${encodeURIComponent(boardId)}&limit=${limit}&offset=${offset}`).then(r => r.data),
  get: id => apiRequest(`/api/images/${encodeURIComponent(id)}`).then(r => r.data),
  create: body => apiRequest('/api/images', { method: 'POST', body: JSON.stringify(body) }).then(r => r.data),
  remove: id => apiRequest(`/api/images/${id}`, { method: 'DELETE' }),
  like: id => apiRequest(`/api/images/${id}/like`, { method: 'POST' }),
  unlike: id => apiRequest(`/api/images/${id}/like`, { method: 'DELETE' }),
  boards: () => apiRequest('/api/boards').then(r => r.data),
  createBoard: body => apiRequest('/api/boards', { method: 'POST', body: JSON.stringify(body) }).then(r => r.data),
  renameBoard: (id, body) => apiRequest(`/api/boards/${id}`, { method: 'PATCH', body: JSON.stringify(body) }).then(r => r.data),
  deleteBoard: id => apiRequest(`/api/boards/${id}`, { method: 'DELETE' }),
  saveToBoard: (boardId, imageId) => apiRequest(`/api/boards/${boardId}/images`, { method: 'POST', body: JSON.stringify({ imageId }) }),
  removeFromBoard: (boardId, imageId) => apiRequest(`/api/boards/${boardId}/images/${imageId}`, { method: 'DELETE' }),
}

export const newsApi = {
  list: ({ category = '', q = '', limit = 20, offset = 0 } = {}) =>
    apiRequest(`/api/news?category=${encodeURIComponent(category)}&q=${encodeURIComponent(q)}&limit=${limit}&offset=${offset}`).then(r => r.data),
  popular: () => apiRequest('/api/news/popular').then(r => r.data),
  get: id => apiRequest(`/api/news/${id}`).then(r => r.data),
}

export const notificationsApi = {
  list: () => apiRequest('/api/notifications'),
  readOne: id => apiRequest(`/api/notifications/${id}/read`, { method: 'POST' }),
  readAll: () => apiRequest('/api/notifications/read-all', { method: 'POST' }),
}

export const searchApi = {
  query: (q, type = 'all') => apiRequest(`/api/search?q=${encodeURIComponent(q)}&type=${encodeURIComponent(type)}`).then(r => r.data),
}
