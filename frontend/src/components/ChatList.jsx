import { Search, X, SlidersHorizontal, LogIn, UserRound, RefreshCw, CircleAlert, Database, ChevronDown } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from './Avatar'
import { formatChatTime } from '../lib/formatChatTime'

export function ChatList({ chats, selectedId, loading, error, retry, source, setSource }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const visible = useMemo(() => chats.filter(chat =>
    (filter === 'all' || chat.kind === filter) && chat.title.toLocaleLowerCase('ru').includes(search.trim().toLocaleLowerCase('ru'))
  ), [chats, filter, search])

  return (
    <section className="chat-list-panel" aria-label="Список диалогов">
      <div className="chat-list-heading"><div><span className="eyebrow">ОСТАВАЙСЯ НА СВЯЗИ</span><h1>Сообщения<span className="accent-point">.</span></h1></div><div className="heading-actions"><Link to="/profile" className="heading-icon profile-shortcut" aria-label="Открыть профиль" title="Профиль"><UserRound size={18} strokeWidth={1.5} /></Link><Link to="/login" className="heading-icon" aria-label="Открыть форму входа" title="Форма входа"><LogIn size={21} strokeWidth={1.5} /></Link></div></div>
      <label className="search-field"><Search size={19} /><input aria-label="Поиск диалога" placeholder="Найти диалог" value={search} onChange={e => setSearch(e.target.value)} maxLength={100} />{search ? <button onClick={() => setSearch('')} aria-label="Очистить поиск"><X size={16} /></button> : <SlidersHorizontal size={17} />}</label>
      <div className="chat-tabs" role="tablist" aria-label="Тип диалогов">
        {[['all', 'Все'], ['direct', 'Личные'], ['group', 'Группы']].map(([key, title]) => <button key={key} role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}>{title}{key === 'all' && <span>{chats.length}</span>}</button>)}
      </div>
      <div className="chat-scroll" aria-busy={loading}>
        {loading ? <div className="skeleton-list" role="status" aria-label="Загрузка диалогов">{Array.from({ length: 6 }, (_, i) => <div className="skeleton-row" key={i}><i /><span><b /><b /></span></div>)}</div> : error ? <div className="list-state" role="alert"><CircleAlert /><strong>Не удалось загрузить</strong><p>{error}</p><button onClick={retry} className="text-button"><RefreshCw size={15} />Повторить</button></div> : visible.length === 0 ? <div className="list-state" role="status"><Search /><strong>{chats.length ? 'Ничего не найдено' : 'Здесь пока тихо'}</strong><p>{chats.length ? 'Попробуйте другое название или измените фильтр.' : 'Диалоги появятся после добавления тестовых данных.'}</p>{(search || filter !== 'all') && <button className="text-button" onClick={() => { setSearch(''); setFilter('all') }}>Сбросить фильтры</button>}</div> : visible.map(chat => (
          <Link to={`/messages/${chat.id}`} key={chat.id} className={`chat-row ${selectedId === chat.id ? 'selected' : ''}`} aria-current={selectedId === chat.id ? 'true' : undefined}>
            <Avatar avatarKey={chat.avatarKey} />
            <span className="chat-copy"><span className="chat-name">{chat.title}</span><span className="chat-preview">{chat.kind === 'group' && `${chat.lastAuthor}: `}{chat.lastMessage || 'Пока нет сообщений'}</span></span>
            <span className="chat-meta"><time dateTime={chat.updatedAt}>{formatChatTime(chat.updatedAt)}</time>{chat.unreadCount > 0 && <span className="unread-count" aria-label={`${chat.unreadCount} непрочитанных`}>{chat.unreadCount}</span>}</span>
          </Link>
        ))}
        {!loading && !error && visible.length > 0 && <div className="list-end"><span />НАЧАЛО ХОРОШИХ РАЗГОВОРОВ<span /></div>}
      </div>
      <label className="data-source"><Database size={14} /><span>Данные</span><select aria-label="Источник данных" value={source} onChange={e => setSource(e.target.value)}><option value="mock">Тестовые</option><option value="server">Из PostgreSQL</option></select><ChevronDown size={13} /></label>
    </section>
  )
}
