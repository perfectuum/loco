import { useCallback, useEffect, useState } from 'react'
import { Edit3, LogOut, MessageCircle, Trash2, UserCheck, UserPlus, Users, X } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useWS } from '../context/WebSocketContext'
import { chatsApi, postsApi, usersApi } from '../lib/api'
import { Avatar } from '../components/Avatar'
import { DropZone } from '../components/DropZone'
import { MediaImage } from '../components/MediaImage'
import { formatChatTime } from '../lib/formatChatTime'
import { countLabel } from '../lib/validation'
import { ErrorNotice } from '../components/ErrorNotice'

export function ProfilePage() {
  const { username } = useParams()
  const navigate = useNavigate()
  const { user: currentUser, setUser, logout } = useAuth()
  const { onlineUsers } = useWS()

  const targetIdentifier = username || currentUser?.username || ''
  const [profile, setProfile] = useState(null)
  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')

  const [editOpen, setEditOpen] = useState(false)
  const [editForm, setEditForm] = useState({ displayName: '', bio: '', avatarUrl: '', phone: '' })
  const [saving, setSaving] = useState(false)
  const [editError, setEditError] = useState('')

  const [followsModal, setFollowsModal] = useState(null)

  const loadProfile = useCallback(async () => {
    if (!targetIdentifier) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const data = await usersApi.profile(targetIdentifier)
      setProfile(data.user)
      setPosts(data.posts || [])
    } catch (err) {
      setError(err.message || 'Не удалось загрузить профиль.')
    } finally {
      setLoading(false)
    }
  }, [targetIdentifier])

  useEffect(() => {
    loadProfile()
  }, [loadProfile])

  const isOwn = Boolean(currentUser && profile && currentUser.id === profile.id)

  function openEditModal() {
    if (!profile) return
    setEditForm({
      displayName: profile.displayName || '',
      bio: profile.bio || '',
      avatarUrl: profile.avatarUrl || '',
      phone: currentUser?.phone || '',
    })
    setEditError('')
    setEditOpen(true)
  }

  /** После сохранения обновляет страницу профиля и общие данные учётной записи. */
  async function saveProfile(e) {
    e.preventDefault()
    setSaving(true)
    setEditError('')
    try {
      const updated = await usersApi.updateProfile({
        displayName: editForm.displayName,
        bio: editForm.bio,
        avatarUrl: editForm.avatarUrl,
        phone: editForm.phone || undefined,
      })
      setUser(updated)
      setProfile(prev => (prev ? { ...prev, ...updated } : updated))
      setEditOpen(false)
    } catch (err) {
      setEditError(err.message || 'Не удалось обновить профиль')
    } finally {
      setSaving(false)
    }
  }

  async function toggleFollow() {
    if (!currentUser) {
      navigate('/login')
      return
    }
    if (!profile || isOwn) return
    const next = !profile.isFollowing
    setProfile(prev => ({
      ...prev,
      isFollowing: next,
      followersCount: Math.max(0, prev.followersCount + (next ? 1 : -1)),
    }))
    try {
      if (next) await usersApi.follow(profile.id)
      else await usersApi.unfollow(profile.id)
    } catch {
      loadProfile()
    }
  }

  async function startMessage() {
    if (!currentUser) {
      navigate('/login')
      return
    }
    setActionError('')
    try {
      const chat = await chatsApi.startDirect(profile.id)
      navigate(`/messages/${chat.id}`)
    } catch (err) {
      setActionError(err.message)
    }
  }

  async function openFollowsList(kind) {
    if (!profile) return
    setActionError('')
    try {
      const list = kind === 'followers' ? await usersApi.followers(profile.id) : await usersApi.following(profile.id)
      setFollowsModal({
        title: kind === 'followers' ? 'Подписчики' : 'Подписки',
        users: list || [],
      })
    } catch (err) {
      setActionError(err.message)
    }
  }

  async function deletePost(postId) {
    setActionError('')
    try {
      await postsApi.remove(postId)
      setPosts(prev => prev.filter(p => p.id !== postId))
      setProfile(prev => (prev ? { ...prev, postsCount: Math.max(0, prev.postsCount - 1) } : prev))
    } catch (err) {
      setActionError(err.message)
    }
  }

  if (!targetIdentifier) {
    return (
      <div className="page-scroll">
        <div className="page-container narrow-feed">
          <div className="card empty-card">
            <h2>Профиль LOCO</h2>
            <p>Войдите или зарегистрируйтесь, чтобы настроить свой профиль и публиковать записи.</p>
            <Link to="/login" className="primary-button">Войти</Link>
          </div>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="page-scroll">
        <div className="page-container narrow-feed">
          <div className="card skeleton-box" style={{ height: 220 }} />
        </div>
      </div>
    )
  }

  if (error || !profile) {
    return (
      <div className="page-scroll">
        <div className="page-container narrow-feed">
          <div className="card empty-card">
            <strong>Профиль не найден</strong>
            <p>{error || 'Пользователь не существует.'}</p>
            <Link to="/home" className="secondary-button">На главную</Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="page-scroll">
      <div className="page-container narrow-feed">
        <section className="card profile-hero-card">
          <div className="profile-banner" />
          <div className="profile-hero-inner">
            <Avatar
              avatarKey={profile.avatarKey}
              avatarUrl={profile.avatarUrl}
              name={profile.displayName}
              size="large"
              online={isOwn || onlineUsers.has(profile.id)}
              className="profile-hero-avatar"
            />
            <div className="profile-hero-meta">
              <div>
                <h1>{profile.displayName}</h1>
                <span className="profile-handle">@{profile.username}</span>
              </div>
              <div className="profile-hero-actions">
                {isOwn ? (
                  <>
                    <button type="button" className="secondary-button" onClick={openEditModal}>
                      <Edit3 size={15} /> Редактировать
                    </button>
                    <button type="button" className="secondary-button" onClick={async () => { await logout(); navigate('/login') }}>
                      <LogOut size={15} /> Выйти
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className={profile.isFollowing ? 'secondary-button' : 'primary-button compact-btn'} onClick={toggleFollow}>
                      {profile.isFollowing ? <><UserCheck size={15} /> Вы подписаны</> : <><UserPlus size={15} /> Подписаться</>}
                    </button>
                    <button type="button" className="secondary-button" onClick={startMessage}>
                      <MessageCircle size={15} /> Написать
                    </button>
                  </>
                )}
              </div>
            </div>

            {profile.bio && <p className="profile-bio">{profile.bio}</p>}

            <div className="profile-stats-row">
              <button type="button" onClick={() => openFollowsList('followers')}>
                <strong>{profile.followersCount}</strong>
                <span>{countLabel(profile.followersCount, 'подписчик', 'подписчика', 'подписчиков')}</span>
              </button>
              <button type="button" onClick={() => openFollowsList('following')}>
                <strong>{profile.followingCount}</strong>
                <span>{countLabel(profile.followingCount, 'подписка', 'подписки', 'подписок')}</span>
              </button>
              <div>
                <strong>{posts.length}</strong>
                <span>{countLabel(posts.length, 'публикация', 'публикации', 'публикаций')}</span>
              </div>
            </div>
          </div>
        </section>
        <ErrorNotice message={actionError} />

        <h2 className="section-heading">Публикации пользователя</h2>
        {posts.length === 0 ? (
          <div className="card empty-card">
            <strong>Публикаций пока нет</strong>
            <p>{isOwn ? 'Создайте свою первую публикацию на главной странице.' : 'Этот пользователь ещё не добавил записи.'}</p>
          </div>
        ) : (
          <div className="feed-list">
            {posts.map(post => (
              <article key={post.id} className="card post-card">
                <header className="post-head">
                  <div className="post-author">
                    <Avatar avatarKey={profile.avatarKey} avatarUrl={profile.avatarUrl} name={profile.displayName} size="small" />
                    <div>
                      <strong>{profile.displayName}</strong>
                      <small>@{profile.username} · {formatChatTime(post.createdAt)}</small>
                    </div>
                  </div>
                  {isOwn && (
                    <button type="button" className="icon-danger-btn" onClick={() => deletePost(post.id)} aria-label="Удалить публикацию">
                      <Trash2 size={16} />
                    </button>
                  )}
                </header>
                {post.body && <p className="post-body">{post.body}</p>}
                {post.imageUrl && <div className="post-media"><MediaImage src={post.imageUrl} alt="Фото" /></div>}
                {post.videoUrl && <div className="post-media"><video src={post.videoUrl} controls preload="metadata" /></div>}
              </article>
            ))}
          </div>
        )}
      </div>

      {editOpen && (
        <div className="modal-backdrop" onClick={() => setEditOpen(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Редактировать профиль</h3>
              <button type="button" onClick={() => setEditOpen(false)}><X size={18} /></button>
            </div>
            <form onSubmit={saveProfile} className="modal-form">
              <label className="field-label">Имя</label>
              <input className="text-input" value={editForm.displayName} onChange={e => setEditForm(p => ({ ...p, displayName: e.target.value }))} required />
              <label className="field-label">О себе</label>
              <textarea className="text-input" rows={3} value={editForm.bio} onChange={e => setEditForm(p => ({ ...p, bio: e.target.value }))} />
              <label className="field-label">Телефон</label>
              <input className="text-input" value={editForm.phone} onChange={e => setEditForm(p => ({ ...p, phone: e.target.value }))} />
              <label className="field-label">Аватар</label>
              <DropZone accept="image/*" label="Перетащите новый аватар" onUploaded={url => setEditForm(p => ({ ...p, avatarUrl: url }))} compact />
              {editError && <p className="field-error">{editError}</p>}
              <button type="submit" className="primary-button" disabled={saving}>{saving ? 'Сохранение...' : 'Сохранить изменения'}</button>
            </form>
          </div>
        </div>
      )}

      {followsModal && (
        <div className="modal-backdrop" onClick={() => setFollowsModal(null)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3><Users size={17} /> {followsModal.title}</h3>
              <button type="button" onClick={() => setFollowsModal(null)}><X size={18} /></button>
            </div>
            {followsModal.users.length === 0 ? (
              <p className="muted-copy">Список пока пуст.</p>
            ) : (
              <div className="user-pick-list">
                {followsModal.users.map(u => (
                  <Link key={u.id} to={`/profile/${u.username}`} className="user-pick-btn" onClick={() => setFollowsModal(null)}>
                    <Avatar avatarKey={u.avatarKey} avatarUrl={u.avatarUrl} name={u.displayName} size="small" />
                    <div>
                      <strong>{u.displayName}</strong>
                      <small>@{u.username}</small>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
