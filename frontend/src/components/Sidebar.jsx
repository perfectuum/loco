import { House, MessageCircle, Music2, Clapperboard, Image, Newspaper, ArrowUpRight, LogIn, ChevronRight } from 'lucide-react'
import { NavLink, Link } from 'react-router-dom'
import { Brand } from './Brand'
import { Avatar } from './Avatar'
import { demoUser } from '../data/mockChats'

export const navigation = [
  { path: '/home', label: 'Главная', icon: House },
  { path: '/messages', label: 'Сообщения', icon: MessageCircle },
  { path: '/music', label: 'Музыка', icon: Music2 },
  { path: '/video', label: 'Видео', icon: Clapperboard },
  { path: '/images', label: 'Изображения', icon: Image },
  { path: '/news', label: 'Новости', icon: Newspaper },
]

export function Sidebar({ selectedId }) {
  return (
    <aside className="sidebar">
      <Link to="/messages" className="brand-link" aria-label="LOCO — сообщения"><Brand /></Link>
      <div className="sidebar-caption">ТВОЁ ПРОСТРАНСТВО</div>
      <nav className="main-nav" aria-label="Основная навигация">
        {navigation.map(({ path, label, icon: Icon }) => (
          <NavLink key={path} to={path === '/messages' && selectedId ? `${path}/${selectedId}` : path} title={label} className={({ isActive }) => `nav-item ${isActive ? 'is-active' : ''}`}>
            <Icon size={21} strokeWidth={1.65} />
            <span>{label}</span>
            {path === '/messages' && <i className="nav-dot" />}
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <div className="practice-note">
          <span className="tiny-label"><span className="status-dot" />В РАЗРАБОТКЕ</span>
          <strong>Всё начинается<br />с общения.</strong>
          <span>Прототип · 15 октября 2026</span>
          <ArrowUpRight size={24} />
        </div>
        <Link to="/login" className="login-link" title="Форма входа"><LogIn size={19} /><span>Форма входа</span><ArrowUpRight size={15} /></Link>
        <Link to="/profile" className="sidebar-profile" title="Профиль">
          <Avatar avatarKey={demoUser.avatarKey} size="small" />
          <span><strong>{demoUser.displayName}</strong><small>@{demoUser.username}</small></span>
          <ChevronRight size={16} />
        </Link>
      </div>
    </aside>
  )
}
