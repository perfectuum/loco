import { House, MessageCircle, Music2, Clapperboard, Image, Newspaper, UserRound, LogIn, LogOut, ChevronRight, ArrowUpRight } from 'lucide-react'
import { NavLink, Link, useNavigate } from 'react-router-dom'
import { Brand } from './Brand'
import { Avatar } from './Avatar'
import { useAuth } from '../context/AuthContext'

export const navigation = [
  { path: '/home', label: 'Главная', icon: House },
  { path: '/messages', label: 'Сообщения', icon: MessageCircle },
  { path: '/music', label: 'Музыка', icon: Music2 },
  { path: '/video', label: 'Видео', icon: Clapperboard },
  { path: '/images', label: 'Изображения', icon: Image },
  { path: '/news', label: 'Новости', icon: Newspaper },
  { path: '/profile', label: 'Профиль', icon: UserRound, mobileHide: true },
]

export function Sidebar({ selectedChatId, unreadChats = 0 }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  async function handleLogout() {
    await logout()
    navigate('/login')
  }

  return (
    <aside className="sidebar">
      <Link to="/home" className="brand-link" aria-label="LOCO — на главную"><Brand /></Link>
      <div className="sidebar-caption">ТВОЁ ПРОСТРАНСТВО</div>
      <nav className="main-nav" aria-label="Основная навигация">
        {navigation.map(({ path, label, icon: Icon, mobileHide }) => (
          <NavLink
            key={path}
            to={path === '/messages' && selectedChatId ? `${path}/${selectedChatId}` : path}
            title={label}
            className={({ isActive }) => `nav-item ${mobileHide ? 'desktop-only-nav' : ''} ${isActive ? 'is-active' : ''}`}
          >
            <Icon size={20} strokeWidth={1.7} />
            <span>{label}</span>
            {path === '/messages' && unreadChats > 0 && (
              <span className="nav-badge">{unreadChats > 99 ? '99+' : unreadChats}</span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <div className="practice-note">
          <span className="tiny-label"><span className="status-dot" />MULTIAPP ЭКОСИСТЕМА</span>
          <strong>Всё в одном<br />пространстве.</strong>
          <span>Версия 1.2 · LOCO</span>
          <ArrowUpRight size={22} />
        </div>

        {user ? (
          <>
            <button type="button" className="login-link" onClick={handleLogout} title="Выйти из аккаунта">
              <LogOut size={18} />
              <span>Выйти</span>
              <ArrowUpRight size={15} />
            </button>
            <Link to="/profile" className="sidebar-profile" title="Открыть профиль">
              <Avatar avatarKey={user.avatarKey} avatarUrl={user.avatarUrl} name={user.displayName} size="small" online />
              <span>
                <strong>{user.displayName}</strong>
                <small>@{user.username}</small>
              </span>
              <ChevronRight size={16} />
            </Link>
          </>
        ) : (
          <Link to="/login" className="login-link" title="Войти или зарегистрироваться">
            <LogIn size={18} />
            <span>Войти / Регистрация</span>
            <ArrowUpRight size={15} />
          </Link>
        )}
      </div>
    </aside>
  )
}
