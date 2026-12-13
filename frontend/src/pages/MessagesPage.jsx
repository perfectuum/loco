import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  Edit3,
  Image as ImageIcon,
  MessageCircle,
  Paperclip,
  Plus,
  Reply,
  Search,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useWS } from '../context/WebSocketContext'
import { chatsApi, uploadFile, usersApi } from '../lib/api'
import { Avatar } from '../components/Avatar'
import { formatChatTime } from '../lib/formatChatTime'
import { acceptsFile } from '../lib/mediaFile'
import { ErrorNotice } from '../components/ErrorNotice'

export function MessagesPage({ selectedId, setSelectedId, onUnreadTotal }) {
  const { chatId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { onlineUsers, typingByChat, subscribe, sendTyping } = useWS()

  const [chats, setChats] = useState([])
  const [loadingChats, setLoadingChats] = useState(true)
  const [chatsError, setChatsError] = useState('')
  const [actionError, setActionError] = useState('')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')

  const [messages, setMessages] = useState([])
  const [loadingMsgs, setLoadingMsgs] = useState(false)
  const [msgText, setMsgText] = useState('')
  const [attachImg, setAttachImg] = useState('')
  const [uploadingImg, setUploadingImg] = useState(false)
  const [replyTo, setReplyTo] = useState(null)
  const [editingMsg, setEditingMsg] = useState(null)
  const [sending, setSending] = useState(false)

  const [newChatOpen, setNewChatOpen] = useState(false)
  const [allUsers, setAllUsers] = useState([])
  const [groupMode, setGroupMode] = useState(false)
  const [groupTitle, setGroupTitle] = useState('')
  const [groupMembers, setGroupMembers] = useState([])

  const bottomRef = useRef(null)
  const fileInputRef = useRef(null)
  const composerInputRef = useRef(null)
  const lastTypingSentRef = useRef(0)
  const msgCacheRef = useRef(new Map())

  const activeChatId = chatId || selectedId || chats[0]?.id || ''
  const activeChat = useMemo(() => chats.find(c => c.id === activeChatId) || null, [chats, activeChatId])

  /** Обновляет список чатов и общий счётчик непрочитанных сообщений. */
  const loadChats = useCallback(async ({ silent = false } = {}) => {
    if (!user) {
      setChats([])
      setLoadingChats(false)
      return
    }
    if (!silent) setLoadingChats(true)
    setChatsError('')
    try {
      const list = await chatsApi.list()
      setChats(list || [])
      if (onUnreadTotal) {
        onUnreadTotal((list || []).reduce((sum, c) => sum + (c.unreadCount || 0), 0))
      }
    } catch (err) {
      if (!silent) setChatsError(err.message || 'Не удалось загрузить диалоги.')
    } finally {
      if (!silent) setLoadingChats(false)
    }
  }, [user, onUnreadTotal])

  useEffect(() => {
    loadChats()
  }, [loadChats])

  useEffect(() => {
    if (activeChat && activeChat.id !== selectedId) {
      setSelectedId(activeChat.id)
    }
  }, [activeChat, selectedId, setSelectedId])

  useEffect(() => {
    if (!user || !activeChatId) {
      setMessages([])
      return
    }
    let active = true
    setActionError('')
    const cached = msgCacheRef.current.get(activeChatId)
    if (cached) {
      setMessages(cached)
      setLoadingMsgs(false)
    } else {
      setLoadingMsgs(true)
    }
    chatsApi.messages(activeChatId)
      .then(list => {
        if (!active) return
        const next = list || []
        msgCacheRef.current.set(activeChatId, next)
        setMessages(next)
        chatsApi.markRead(activeChatId).catch(() => {})
        setChats(prev => {
          const updated = prev.map(c => (c.id === activeChatId ? { ...c, unreadCount: 0 } : c))
          if (onUnreadTotal) onUnreadTotal(updated.reduce((s, c) => s + (c.unreadCount || 0), 0))
          return updated
        })
      })
      .catch(err => { if (active) setActionError(err.message || 'Не удалось загрузить сообщения.') })
      .finally(() => { if (active) setLoadingMsgs(false) })
    return () => { active = false }
  }, [user, activeChatId, onUnreadTotal])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, activeChatId])

  useEffect(() => {
    return subscribe(event => {
      if (event.type === 'message:new' && event.data) {
        const msg = event.data
        const cached = msgCacheRef.current.get(msg.chatId)
        if (cached && !cached.some(m => m.id === msg.id)) {
          msgCacheRef.current.set(msg.chatId, [...cached, msg])
        }
        if (msg.chatId === activeChatId) {
          setMessages(prev => (prev.some(m => m.id === msg.id) ? prev : [...prev, msg]))
          if (msg.senderId !== user?.id) {
            chatsApi.markRead(activeChatId).catch(() => {})
          }
        }
        setChats(prev => {
          const found = prev.some(c => c.id === msg.chatId)
          if (!found) {
            loadChats({ silent: true })
            return prev
          }
          const next = prev.map(c => {
            if (c.id !== msg.chatId) return c
            const incUnread = msg.chatId !== activeChatId && msg.senderId !== user?.id ? 1 : 0
            return {
              ...c,
              lastMessage: msg.body || (msg.imageUrl ? 'Фотография' : ''),
              lastAuthor: msg.sender?.displayName || '',
              updatedAt: msg.createdAt,
              unreadCount: msg.chatId === activeChatId ? 0 : c.unreadCount + incUnread,
            }
          }).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
          if (onUnreadTotal) onUnreadTotal(next.reduce((s, c) => s + (c.unreadCount || 0), 0))
          return next
        })
      } else if ((event.type === 'message:edit' || event.type === 'message:delete') && event.data) {
        const msg = event.data
        const cached = msgCacheRef.current.get(msg.chatId)
        if (cached) {
          msgCacheRef.current.set(msg.chatId, cached.map(m => (m.id === msg.id ? msg : m)))
        }
        setMessages(prev => prev.map(m => (m.id === msg.id ? msg : m)))
        loadChats({ silent: true })
      }
    })
  }, [subscribe, activeChatId, user?.id, loadChats, onUnreadTotal])

  const visibleChats = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('ru')
    return chats.filter(c => (filter === 'all' || c.kind === filter) && c.title.toLocaleLowerCase('ru').includes(q))
  }, [chats, filter, search])

  function handleTyping(text) {
    setMsgText(text)
    if (!activeChatId) return
    const now = Date.now()
    if (text.trim() && now - lastTypingSentRef.current > 1800) {
      lastTypingSentRef.current = now
      sendTyping(activeChatId, true)
    } else if (!text.trim()) {
      sendTyping(activeChatId, false)
    }
  }

  async function handleImageUpload(file) {
    if (!file) return
    setActionError('')
    setUploadingImg(true)
    try {
      if (!acceptsFile(file, 'image/*')) throw new Error('Выберите изображение для сообщения.')
      const up = await uploadFile(file)
      setAttachImg(up.url)
    } catch (err) {
      setActionError(err.message || 'Не удалось загрузить изображение.')
    } finally {
      setUploadingImg(false)
    }
  }

  /** Отправляет или редактирует сообщение. При ошибке текст остаётся в поле ввода. */
  async function submitMessage(e) {
    e.preventDefault()
    if (!activeChatId || sending) return
    const trimmed = msgText.trim()
    if (!trimmed && !attachImg) return
    setSending(true)
    setActionError('')
    sendTyping(activeChatId, false)
    try {
      if (editingMsg) {
        const updated = await chatsApi.editMessage(editingMsg.id, trimmed)
        setMessages(prev => prev.map(m => (m.id === updated.id ? updated : m)))
        setEditingMsg(null)
        setMsgText('')
      } else {
        const created = await chatsApi.sendMessage(activeChatId, {
          body: trimmed,
          imageUrl: attachImg,
          replyToId: replyTo?.id || '',
        })
        setMessages(prev => (prev.some(m => m.id === created.id) ? prev : [...prev, created]))
        setMsgText('')
        setAttachImg('')
        setReplyTo(null)
      }
    } catch (err) {
      setActionError(err.message || 'Не удалось отправить сообщение.')
    } finally {
      setSending(false)
    }
  }

  async function handleDeleteMessage(msg) {
    setActionError('')
    try {
      const deleted = await chatsApi.deleteMessage(msg.id)
      setMessages(prev => prev.map(m => (m.id === deleted.id ? deleted : m)))
    } catch (err) {
      setActionError(err.message)
    }
  }

  async function openNewChatModal() {
    setNewChatOpen(true)
    setActionError('')
    try {
      const list = await usersApi.list('')
      setAllUsers((list || []).filter(u => u.id !== user?.id))
    } catch (err) {
      setAllUsers([])
      setActionError(err.message)
    }
  }

  async function startDM(targetId) {
    setActionError('')
    try {
      const chat = await chatsApi.startDirect(targetId)
      setNewChatOpen(false)
      await loadChats()
      navigate(`/messages/${chat.id}`)
    } catch (err) {
      setActionError(err.message)
    }
  }

  async function createGroup(e) {
    e.preventDefault()
    if (!groupTitle.trim()) return
    setActionError('')
    try {
      const chat = await chatsApi.createGroup(groupTitle.trim(), groupMembers)
      setNewChatOpen(false)
      setGroupTitle('')
      setGroupMembers([])
      setGroupMode(false)
      await loadChats()
      navigate(`/messages/${chat.id}`)
    } catch (err) {
      setActionError(err.message)
    }
  }

  if (!user) {
    return (
      <section className="chat-detail no-chat">
        <MessageCircle size={44} strokeWidth={1.2} />
        <h2>Мессенджер LOCO</h2>
        <p>Войдите в свой аккаунт, чтобы переписываться в реальном времени, отправлять фото и создавать группы.</p>
        <Link to="/login" className="primary-button">Войти или зарегистрироваться</Link>
      </section>
    )
  }

  const typingNames = Object.values(typingByChat[activeChatId] || {})

  return (
    <div className={`messages-layout ${chatId ? 'has-mobile-detail' : ''}`}>
      <section className="chat-list-panel" aria-label="Список диалогов">
        <div className="chat-list-heading">
          <div>
            <span className="eyebrow">REAL-TIME МЕССЕНДЖЕР</span>
            <h1>Сообщения<span className="accent-point">.</span></h1>
          </div>
          <button type="button" className="heading-icon" onClick={openNewChatModal} title="Новый диалог или группа" aria-label="Новый диалог">
            <Plus size={20} />
          </button>
        </div>

        <label className="search-field">
          <Search size={17} />
          <input aria-label="Поиск диалога" placeholder="Найти диалог" value={search} onChange={e => setSearch(e.target.value)} />
          {search && <button type="button" onClick={() => setSearch('')} aria-label="Очистить"><X size={15} /></button>}
        </label>

        <div className="chat-tabs" role="tablist">
          {[['all', 'Все'], ['direct', 'Личные'], ['group', 'Группы']].map(([key, title]) => (
            <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}>
              {title}{key === 'all' && <span>{chats.length}</span>}
            </button>
          ))}
        </div>

        <div className="chat-scroll">
          {loadingChats ? (
            <div className="skeleton-list">
              {[1, 2, 3, 4, 5].map(i => <div className="skeleton-row" key={i}><i /><span><b /><b /></span></div>)}
            </div>
          ) : chatsError ? (
            <div className="list-state" role="alert">
              <strong>Ошибка загрузки</strong>
              <p>{chatsError}</p>
              <button type="button" className="text-button" onClick={loadChats}>Повторить</button>
            </div>
          ) : visibleChats.length === 0 ? (
            <div className="list-state">
              <strong>Диалоги не найдены</strong>
              <p>Нажмите «+» сверху, чтобы начать новый чат.</p>
            </div>
          ) : visibleChats.map(c => {
            const chatTypers = Object.values(typingByChat[c.id] || {})
            const isOnline = c.kind === 'direct' && c.otherUserId && onlineUsers.has(c.otherUserId)
            return (
              <Link to={`/messages/${c.id}`} key={c.id} className={`chat-row ${activeChat?.id === c.id ? 'selected' : ''}`}>
                <Avatar avatarKey={c.avatarKey} avatarUrl={c.avatarUrl} name={c.title} online={isOnline} />
                <span className="chat-copy">
                  <span className="chat-name">{c.title}</span>
                  <span className={`chat-preview ${chatTypers.length ? 'is-typing' : ''}`}>
                    {chatTypers.length > 0
                      ? `${chatTypers[0]} печатает...`
                      : `${c.kind === 'group' && c.lastAuthor ? `${c.lastAuthor}: ` : ''}${c.lastMessage || 'Начните общение'}`}
                  </span>
                </span>
                <span className="chat-meta">
                  <time>{formatChatTime(c.updatedAt)}</time>
                  {c.unreadCount > 0 && <span className="unread-count">{c.unreadCount}</span>}
                </span>
              </Link>
            )
          })}
        </div>
      </section>

      {!activeChat ? (
        <section className="chat-detail no-chat">
          <MessageCircle size={42} strokeWidth={1.1} />
          <h2>Выберите диалог</h2>
          <p>Откройте переписку слева или создайте новый чат.</p>
        </section>
      ) : (
        <section className={`chat-detail ${chatId ? 'mobile-detail' : ''}`} aria-label="Чат">
          <header className="conversation-header">
            <button type="button" className="icon-button mobile-back" onClick={() => navigate('/messages')} aria-label="Назад к списку">
              <ArrowLeft size={21} />
            </button>
            <Avatar
              avatarKey={activeChat.avatarKey}
              avatarUrl={activeChat.avatarUrl}
              name={activeChat.title}
              size="small"
              online={activeChat.kind === 'direct' && onlineUsers.has(activeChat.otherUserId)}
            />
            <div>
              <h2>{activeChat.title}</h2>
              <span>
                {typingNames.length > 0
                  ? <em className="typing-live">{typingNames.join(', ')} печатает...</em>
                  : activeChat.kind === 'group'
                    ? `${activeChat.memberCount} участника · группа`
                    : onlineUsers.has(activeChat.otherUserId) ? 'В сети' : 'Не в сети'}
              </span>
            </div>
            <span className="conversation-type">{activeChat.kind === 'group' ? <Users size={19} /> : <MessageCircle size={19} />}</span>
          </header>

          {!newChatOpen && <ErrorNotice message={actionError} />}

          <div
            className="messages-stream"
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault()
              const file = e.dataTransfer.files?.[0]
              if (file && file.type.startsWith('image/')) handleImageUpload(file)
            }}
          >
            {loadingMsgs ? (
              <div className="messages-loading">Загрузка сообщений...</div>
            ) : messages.length === 0 ? (
              <div className="messages-empty">Сообщений пока нет. Напишите первым!</div>
            ) : messages.map(msg => {
              const mine = msg.senderId === user.id
              return (
                <div key={msg.id} className={`msg-row ${mine ? 'is-mine' : ''}`}>
                  {!mine && (
                    <Link to={`/profile/${msg.sender.username}`}>
                      <Avatar avatarKey={msg.sender.avatarKey} avatarUrl={msg.sender.avatarUrl} name={msg.sender.displayName} size="tiny" />
                    </Link>
                  )}
                  <div className={`msg-bubble ${mine ? 'is-mine' : ''} ${msg.isDeleted ? 'is-deleted' : ''}`}>
                    {!mine && activeChat.kind === 'group' && (
                      <Link to={`/profile/${msg.sender.username}`} className="msg-sender-name">{msg.sender.displayName}</Link>
                    )}
                    {msg.replyTo && !msg.isDeleted && (
                      <div className="msg-reply-quote">
                        <strong>{msg.replyTo.senderName}</strong>
                        <span>{msg.replyTo.body || 'Фотография'}</span>
                      </div>
                    )}
                    {msg.isDeleted ? (
                      <p className="msg-deleted-text">Сообщение удалено</p>
                    ) : (
                      <>
                        {msg.imageUrl && <img src={msg.imageUrl} alt="Вложение" className="msg-image" loading="lazy" />}
                        {msg.body && <p>{msg.body}</p>}
                      </>
                    )}
                    <div className="msg-footer">
                      {msg.editedAt && !msg.isDeleted && <span className="msg-edited">ред.</span>}
                      <time>{formatChatTime(msg.createdAt)}</time>
                    </div>
                  </div>
                  {!msg.isDeleted && (
                    <div className="msg-hover-actions">
                      <button type="button" onClick={() => { setEditingMsg(null); setReplyTo(msg); composerInputRef.current?.focus() }} title="Ответить" aria-label="Ответить"><Reply size={14} /></button>
                      {mine && (
                        <>
                          <button type="button" onClick={() => { setReplyTo(null); setEditingMsg(msg); setMsgText(msg.body); composerInputRef.current?.focus() }} title="Редактировать" aria-label="Редактировать"><Edit3 size={14} /></button>
                          <button type="button" onClick={() => handleDeleteMessage(msg)} title="Удалить" aria-label="Удалить"><Trash2 size={14} /></button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
            <div ref={bottomRef} />
          </div>

          {(replyTo || editingMsg || attachImg) && (
            <div className="composer-banner">
              {replyTo && (
                <div className="banner-info">
                  <Reply size={14} />
                  <span>Ответ <strong>{replyTo.sender.displayName}</strong>: {replyTo.body || 'Фотография'}</span>
                  <button type="button" onClick={() => setReplyTo(null)}><X size={14} /></button>
                </div>
              )}
              {editingMsg && (
                <div className="banner-info">
                  <Edit3 size={14} />
                  <span>Редактирование сообщения</span>
                  <button type="button" onClick={() => { setEditingMsg(null); setMsgText('') }}><X size={14} /></button>
                </div>
              )}
              {attachImg && (
                <div className="banner-img">
                  <img src={attachImg} alt="Превью" />
                  <button type="button" onClick={() => setAttachImg('')}><X size={14} /></button>
                </div>
              )}
            </div>
          )}

          <form className="composer is-active" onSubmit={submitMessage}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={e => {
                const f = e.target.files?.[0]
                if (f) handleImageUpload(f)
                e.target.value = ''
              }}
            />
            <button type="button" className="composer-attach" onClick={() => fileInputRef.current?.click()} title="Прикрепить изображение" disabled={uploadingImg || Boolean(editingMsg)}>
              {uploadingImg ? <ImageIcon size={19} className="spin" /> : <Paperclip size={19} />}
            </button>
            <input
              ref={composerInputRef}
              className="composer-input"
              placeholder="Написать сообщение..."
              value={msgText}
              onChange={e => handleTyping(e.target.value)}
              maxLength={4000}
            />
            <button type="submit" className="composer-send" disabled={sending || (!msgText.trim() && !attachImg)} aria-label="Отправить сообщение">
              {editingMsg ? <Check size={18} /> : <Send size={18} />}
            </button>
          </form>
        </section>
      )}

      {newChatOpen && (
        <div className="modal-backdrop" onClick={() => setNewChatOpen(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{groupMode ? 'Новая группа' : 'Начать диалог'}</h3>
              <button type="button" onClick={() => setNewChatOpen(false)}><X size={18} /></button>
            </div>
            <ErrorNotice message={actionError} />
            <div className="pill-tabs mb-12">
              <button type="button" aria-selected={!groupMode} onClick={() => setGroupMode(false)}>Личный чат</button>
              <button type="button" aria-selected={groupMode} onClick={() => setGroupMode(true)}>Создать группу</button>
            </div>

            {groupMode ? (
              <form onSubmit={createGroup} className="modal-form">
                <input className="text-input" placeholder="Название группы" value={groupTitle} onChange={e => setGroupTitle(e.target.value)} required />
                <div className="user-pick-list">
                  {allUsers.map(u => {
                    const checked = groupMembers.includes(u.id)
                    return (
                      <label key={u.id} className="user-pick-row">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={e => setGroupMembers(prev => (e.target.checked ? [...prev, u.id] : prev.filter(x => x !== u.id)))}
                        />
                        <Avatar avatarKey={u.avatarKey} avatarUrl={u.avatarUrl} name={u.displayName} size="tiny" />
                        <span>{u.displayName} <small>@{u.username}</small></span>
                      </label>
                    )
                  })}
                </div>
                <button type="submit" className="primary-button">Создать группу</button>
              </form>
            ) : (
              <div className="user-pick-list">
                {allUsers.map(u => (
                  <button type="button" key={u.id} className="user-pick-btn" onClick={() => startDM(u.id)}>
                    <Avatar avatarKey={u.avatarKey} avatarUrl={u.avatarUrl} name={u.displayName} size="small" online={onlineUsers.has(u.id)} />
                    <div>
                      <strong>{u.displayName}</strong>
                      <small>@{u.username}</small>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
