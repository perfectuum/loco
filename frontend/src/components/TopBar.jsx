import { useEffect, useRef, useState } from 'react'
import { Bell, CheckCheck, Moon, Search, Sun, LogIn, X } from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { useWS } from '../context/WebSocketContext'
import { Avatar } from './Avatar'
import { formatChatTime } from '../lib/formatChatTime'

export function TopBar() {
  const { user } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const { notifications, unreadNotifications, markNotificationRead, markAllNotificationsRead, connected } = useWS()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const [query, setQuery] = useState(params.get('q') || '')
  const [notifOpen, setNotifOpen] = useState(false)
  const popoverRef = useRef(null)

  useEffect(() => {
    if (pathname === '/search') {
      setQuery(params.get('q') || '')
    }
  }, [pathname, params])

  useEffect(() => {
    function handleOutside(e) {
      if (popoverRef.current && !popoverRef.current.contains(e.target)) {
        setNotifOpen(false)
      }
    }
    if (notifOpen) document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [notifOpen])

  function submitSearch(e) {
    e.preventDefault()
    const trimmed = query.trim()
    if (!trimmed) {
      navigate('/search')
      return
    }
    navigate(`/search?q=${encodeURIComponent(trimmed)}`)
  }

  function handleNotificationClick(n) {
    if (!n.isRead) markNotificationRead(n.id).catch(() => {})
    setNotifOpen(false)
    if (n.entityType === 'user' && n.actor?.username) navigate(`/profile/${n.actor.username}`)
    else if (n.entityType === 'post') navigate(n.entityId ? `/home?open=${n.entityId}` : '/home')
    else if (n.entityType === 'video' && n.entityId) navigate(`/video/${n.entityId}`)
    else if (n.entityType === 'image') navigate(n.entityId ? `/images?open=${n.entityId}` : '/images')
  }

  return (
    <header className="topbar">
      <form className="global-search" onSubmit={submitSearch} role="search">
        <Search size={17} />
        <input
          type="search"
          aria-label="Глобальный поиск по LOCO"
          placeholder="Поиск людей, постов, видео, музыки, картинок..."
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
        {query && (
          <button type="button" className="icon-clear" onClick={() => setQuery('')} aria-label="Очистить поиск">
            <X size={15} />
          </button>
        )}
        <button type="submit" className="search-go">Найти</button>
      </form>

      <div className="topbar-actions">
        {user && (
          <span className={`ws-pill ${connected ? 'is-online' : ''}`} title={connected ? 'Real-time соединение активно' : 'Подключение...'}>
            <i /><span>{connected ? 'Live' : 'Ожидание'}</span>
          </span>
        )}

        <button
          type="button"
          className="topbar-icon-btn"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
          title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        {user ? (
          <div className="notif-wrap" ref={popoverRef}>
            <button
              type="button"
              className="topbar-icon-btn"
              onClick={() => setNotifOpen(o => !o)}
              aria-label="Уведомления"
              aria-expanded={notifOpen}
            >
              <Bell size={18} />
              {unreadNotifications > 0 && (
                <span className="notif-badge">{unreadNotifications > 9 ? '9+' : unreadNotifications}</span>
              )}
            </button>

            {notifOpen && (
              <div className="notif-popover" role="dialog" aria-label="Уведомления">
                <div className="notif-popover-head">
                  <strong>Уведомления</strong>
                  {unreadNotifications > 0 && (
                    <button type="button" className="text-button" onClick={() => markAllNotificationsRead().catch(() => {})}>
                      <CheckCheck size={14} /> Прочитать все
                    </button>
                  )}
                </div>
                <div className="notif-list">
                  {notifications.length === 0 ? (
                    <div className="notif-empty">Новых уведомлений пока нет</div>
                  ) : (
                    notifications.slice(0, 20).map(n => (
                      <button
                        type="button"
                        key={n.id}
                        className={`notif-item ${n.isRead ? '' : 'is-unread'}`}
                        onClick={() => handleNotificationClick(n)}
                      >
                        <Avatar
                          avatarKey={n.actor?.avatarKey || 'person'}
                          avatarUrl={n.actor?.avatarUrl}
                          name={n.actor?.displayName || 'LOCO'}
                          size="tiny"
                        />
                        <div className="notif-copy">
                          <span>{n.message}</span>
                          <time>{formatChatTime(n.createdAt)}</time>
                        </div>
                        {!n.isRead && <i className="notif-unread-dot" />}
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        ) : null}

        {user ? (
          <Link to="/profile" className="topbar-user" title="Профиль">
            <Avatar avatarKey={user.avatarKey} avatarUrl={user.avatarUrl} name={user.displayName} size="tiny" online />
            <span className="topbar-user-name">{user.displayName}</span>
          </Link>
        ) : (
          <Link to="/login" className="primary-button topbar-login">
            <LogIn size={16} /> <span>Войти</span>
          </Link>
        )}
      </div>
    </header>
  )
}
