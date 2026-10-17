import { Gamepad2, Headphones, MessagesSquare, Palette, Sparkles, UserRound } from 'lucide-react'

const icons = { anime: Sparkles, games: Gamepad2, music: Headphones, talk: MessagesSquare, design: Palette }
const letters = { demyan: 'D', alexey: 'А', sasha: 'С' }

export function Avatar({ avatarKey, size = '', className = '' }) {
  const Icon = icons[avatarKey] || UserRound
  return (
    <span className={`avatar avatar-${avatarKey} ${size ? `avatar-${size}` : ''} ${className}`} aria-hidden="true">
      {avatarKey === 'loco' ? <img src="/assets/mark.svg" alt="" /> : letters[avatarKey] ? <span>{letters[avatarKey]}</span> : <Icon strokeWidth={1.5} />}
    </span>
  )
}
