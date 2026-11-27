import { Gamepad2, Headphones, MessagesSquare, Palette, Sparkles, UserRound } from 'lucide-react'

const icons = { anime: Sparkles, games: Gamepad2, music: Headphones, talk: MessagesSquare, design: Palette }
const letters = { demyan: 'D', alexey: 'А', sasha: 'С' }

export function Avatar({ avatarKey = 'person', avatarUrl = '', name = '', size = '', online = false, className = '' }) {
  const Icon = icons[avatarKey] || UserRound
  const letter = letters[avatarKey] || (name ? name.trim().charAt(0).toUpperCase() : '')

  return (
    <span className={`avatar avatar-${avatarKey || 'person'} ${size ? `avatar-${size}` : ''} ${className}`} aria-hidden={!name}>
      {avatarUrl ? (
        <img src={avatarUrl} alt={name || ''} className="avatar-photo" loading="lazy" />
      ) : avatarKey === 'loco' ? (
        <img src="/assets/mark.svg" alt="" />
      ) : letter && !icons[avatarKey] ? (
        <span>{letter}</span>
      ) : (
        <Icon strokeWidth={1.5} />
      )}
      {online && <i className="online-dot" title="В сети" />}
    </span>
  )
}
