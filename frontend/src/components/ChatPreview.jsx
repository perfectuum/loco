import { ArrowLeft, LockKeyhole, MessageCircle, Paperclip, Send, Smile, Users, Hash, ArrowUpRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Avatar } from './Avatar'
import { formatChatTime } from '../data/mockChats'

export function ChatPreview({ chat, mobileDetail, loading, error }) {
  const navigate = useNavigate()
  if (!chat) return <section className="chat-detail no-chat"><MessageCircle size={42} strokeWidth={1} /><h2>{loading ? 'Загружаем диалоги' : error ? 'Диалоги недоступны' : mobileDetail ? 'Диалог не найден' : 'Выберите диалог'}</h2><p>{error ? 'Повторите загрузку или выберите тестовые данные.' : 'Откройте любой диалог в списке.'}</p>{mobileDetail && <button onClick={() => navigate('/messages')} className="secondary-button">К списку диалогов</button>}</section>
  return (
    <section className={`chat-detail ${mobileDetail ? 'mobile-detail' : ''}`} aria-label="Предпросмотр диалога">
      <header className="conversation-header"><button className="icon-button mobile-back" onClick={() => navigate('/messages')} aria-label="Назад к диалогам"><ArrowLeft size={22} /></button><Avatar avatarKey={chat.avatarKey} size="small" /><div><h2>{chat.title}</h2><span>{chat.kind === 'group' ? `${chat.memberCount} участника · группа` : 'Личный диалог'}<i />Предпросмотр</span></div><span className="conversation-type">{chat.kind === 'group' ? <Users size={19} /> : <MessageCircle size={19} />}</span></header>
      <div className="preview-banner"><span><Hash size={17} />Место для своих</span><span>Общайся. Создавай. Будь в движении.<ArrowUpRight size={15} /></span></div>
      <div className="conversation-body">
        <div className="ambient-mark" aria-hidden="true"><img src="/assets/mark.svg" alt="" /></div>
        <div className="conversation-intro"><div className="intro-symbol"><MessageCircle size={30} strokeWidth={1.25} /><span className="spark spark-one" /><span className="spark spark-two" /></div><span className="eyebrow">НОВОЕ ПРОСТРАНСТВО ДЛЯ ОБЩЕНИЯ</span><h2>Здесь начнётся<br /><span>ваш разговор.</span></h2><p>Диалог выбран. История и отправка сообщений<br className="desktop-break" /> появятся на следующем этапе разработки.</p></div>
        <div className="last-message-card"><div className="last-message-label"><span>ПОСЛЕДНЕЕ СООБЩЕНИЕ</span><span>ПРИМЕР</span></div><div className="last-message-content"><Avatar avatarKey={chat.kind === 'direct' ? chat.avatarKey : 'alexey'} size="tiny" /><div><strong>{chat.lastAuthor || chat.title}</strong><p>{chat.lastMessage || 'В этом диалоге пока нет сообщений.'}</p></div><time dateTime={chat.updatedAt}>{formatChatTime(chat.updatedAt)}</time></div></div>
        <span className="preview-footnote"><LockKeyhole size={12} />Демонстрационные данные. Сообщения не отправляются.</span>
      </div>
      <div className="composer"><Paperclip size={21} /><span>Отправка сообщений — следующий этап</span><Smile size={20} /><button disabled aria-label="Отправка пока недоступна"><Send size={18} /></button></div>
    </section>
  )
}
