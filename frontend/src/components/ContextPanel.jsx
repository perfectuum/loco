import { useEffect, useState } from 'react'
import { ArrowUpRight, Flame, ListMusic, Newspaper, Play, Trash2, Users } from 'lucide-react'
import { Link, useLocation, useMatch } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { usePlayer } from '../context/PlayerContext'
import { useWS } from '../context/WebSocketContext'
import { chatsApi, newsApi, usersApi } from '../lib/api'
import { Avatar } from './Avatar'
import { Brand } from './Brand'
import { formatDuration, formatViews } from '../lib/validation'

export function ContextPanel() {
  const { pathname } = useLocation()
  const chatMatch = useMatch('/messages/:chatId')
  const chatId = chatMatch?.params?.chatId || ''
  const { user } = useAuth()
  const { queue, currentIndex, isPlaying, playTrack, removeFromQueue } = usePlayer()
  const { onlineUsers } = useWS()

  const [people, setPeople] = useState([])
  const [popularNews, setPopularNews] = useState([])
  const [chatMembers, setChatMembers] = useState([])

  useEffect(() => {
    let active = true
    usersApi.list('').then(list => {
      if (active) setPeople((list || []).filter(u => u.id !== user?.id).slice(0, 4))
    }).catch(() => {})
    newsApi.popular().then(list => {
      if (active) setPopularNews(list || [])
    }).catch(() => {})
    return () => { active = false }
  }, [user?.id])

  useEffect(() => {
    if (!pathname.startsWith('/messages') || !chatId || !user) {
      setChatMembers([])
      return
    }
    let active = true
    chatsApi.members(chatId).then(list => {
      if (active) setChatMembers(list || [])
    }).catch(() => {})
    return () => { active = false }
  }, [pathname, chatId, user])

  async function toggleFollow(target) {
    if (!user) return
    try {
      if (target.isFollowing) {
        await usersApi.unfollow(target.id)
      } else {
        await usersApi.follow(target.id)
      }
      setPeople(prev => prev.map(p => (p.id === target.id ? { ...p, isFollowing: !target.isFollowing } : p)))
    } catch {
      // При ошибке статус подписки не меняется. Запрос можно повторить тем же действием.
    }
  }

  return (
    <aside className="context-panel" aria-label="Контекстная панель">
      <div className="brand-poster">
        <div className="poster-grid" />
        <span className="poster-kicker">LOCO</span>
        <Brand />
        <h2>Будь<br /><span>в движении.</span></h2>
        <div className="poster-footer">Общайся и создавай<ArrowUpRight size={18} /></div>
      </div>

      {pathname.startsWith('/music') && (
        <section className="ctx-card">
          <div className="ctx-head"><h3><ListMusic size={15} /> Очередь воспроизведения</h3><span>{queue.length}</span></div>
          {queue.length === 0 ? (
            <p className="ctx-empty">Нажмите Play на любом треке, чтобы заполнить очередь.</p>
          ) : (
            <div className="ctx-list">
              {queue.map((t, i) => (
                <div key={`${t.id}-${i}`} className={`ctx-queue-row ${i === currentIndex ? 'is-active' : ''}`}>
                  <button type="button" className="ctx-queue-play" onClick={() => playTrack(t, queue)}>
                    <Play size={12} />
                    <span>
                      <strong>{t.title}</strong>
                      <small>{t.artist} · {formatDuration(t.durationSeconds)}</small>
                    </span>
                  </button>
                  <button type="button" className="ctx-remove" onClick={() => removeFromQueue(i)} aria-label="Убрать из очереди">
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {pathname.startsWith('/messages') && chatMembers.length > 0 && (
        <section className="ctx-card">
          <div className="ctx-head"><h3><Users size={15} /> Участники диалога</h3><span>{chatMembers.length}</span></div>
          <div className="ctx-list">
            {chatMembers.map(m => (
              <Link key={m.id} to={`/profile/${m.username}`} className="ctx-person-row">
                <Avatar avatarKey={m.avatarKey} avatarUrl={m.avatarUrl} name={m.displayName} size="tiny" online={onlineUsers.has(m.id)} />
                <div className="ctx-person-copy">
                  <strong>{m.displayName}</strong>
                  <small>{onlineUsers.has(m.id) ? 'в сети' : `@${m.username}`}</small>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {pathname.startsWith('/news') && popularNews.length > 0 && (
        <section className="ctx-card">
          <div className="ctx-head"><h3><Newspaper size={15} /> Популярное в новостях</h3><span>ТОП</span></div>
          <div className="ctx-list">
            {popularNews.map(item => (
              <Link key={item.id} to={`/news?open=${item.id}`} className="ctx-news-row">
                <span className="ctx-news-cat">{item.category}</span>
                <strong>{item.title}</strong>
                <small>{item.source} · {formatViews(item.viewsCount)} просм.</small>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="ctx-card">
        <div className="ctx-head"><h3><Flame size={15} /> Кого почитать</h3><span>LOCO</span></div>
        <div className="ctx-list">
          {people.map(p => (
            <div key={p.id} className="ctx-person-row">
              <Link to={`/profile/${p.username}`} className="ctx-person-link">
                <Avatar avatarKey={p.avatarKey} avatarUrl={p.avatarUrl} name={p.displayName} size="tiny" online={onlineUsers.has(p.id)} />
                <div className="ctx-person-copy">
                  <strong>{p.displayName}</strong>
                  <small>@{p.username}</small>
                </div>
              </Link>
              {user && (
                <button
                  type="button"
                  className={`mini-follow-btn ${p.isFollowing ? 'is-following' : ''}`}
                  onClick={() => toggleFollow(p)}
                >
                  {p.isFollowing ? 'Подписаны' : 'Читать'}
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {isPlaying && (
        <div className="ctx-playing-note">Музыка играет в фоне · можно переключаться по разделам</div>
      )}

      <div className="context-bottom">ОБЩАЙСЯ. СОЗДАВАЙ.<br /><span>БУДЬ В ДВИЖЕНИИ.</span></div>
    </aside>
  )
}
