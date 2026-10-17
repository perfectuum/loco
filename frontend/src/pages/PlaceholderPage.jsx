import { ArrowRight, UserRound, Construction } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { navigation } from '../components/Sidebar'

const descriptions = {
  '/home': 'Персональная лента, публикации и всё, что интересно тебе.',
  '/music': 'Любимые треки и плейлисты в одном пространстве.',
  '/video': 'Видео, к которым хочется возвращаться.',
  '/images': 'Собирай вдохновение в собственные доски.',
  '/news': 'Главное из мира технологий, игр и культуры.',
  '/profile': 'Твой профиль, публикации и люди рядом.',
}

export function PlaceholderPage() {
  const { pathname } = useLocation()
  const item = navigation.find(item => item.path === pathname) || (pathname === '/profile' ? { label: 'Профиль', icon: UserRound } : null)
  const Icon = item?.icon || Construction
  return <section className="placeholder-page"><div className="placeholder-top"><span className="eyebrow">LOCO / MULTIAPP</span><span className="outline-badge">ПРОТОТИП 0.1</span></div><div className="placeholder-content"><div className="placeholder-icon"><Icon size={42} strokeWidth={1.2} /></div><span className="eyebrow">{item ? 'СЛЕДУЮЩИЕ ЭТАПЫ' : 'СТРАНИЦА НЕ НАЙДЕНА'}</span><h1>{item?.label || 'Здесь пока пусто'}<span>.</span></h1><p>{descriptions[pathname] || 'Эта страница не существует.'}</p><div className="placeholder-note">{item ? 'Сейчас готов каркас раздела. Его функции ещё не реализованы.' : 'Проверьте адрес или вернитесь к диалогам.'}</div><Link to="/messages" className="primary-button">Перейти к диалогам<ArrowRight size={18} /></Link></div><div className="placeholder-bottom">ОБЩАЙСЯ. СОЗДАВАЙ. БУДЬ В ДВИЖЕНИИ.</div></section>
}
