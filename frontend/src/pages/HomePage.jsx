import { useCallback, useEffect, useRef, useState } from 'react'
import { ExternalLink, Heart, Image as ImageIcon, Link2, MessageSquare, Send, Trash2, Video as VideoIcon, X } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { postsApi } from '../lib/api'
import { Avatar } from '../components/Avatar'
import { DropZone } from '../components/DropZone'
import { MediaImage } from '../components/MediaImage'
import { formatChatTime } from '../lib/formatChatTime'

export function HomePage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const openId = params.get('open')

  const [tab, setTab] = useState('all')
  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [error, setError] = useState('')

  const [body, setBody] = useState('')
  const [attachMode, setAttachMode] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [videoUrl, setVideoUrl] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [linkTitle, setLinkTitle] = useState('')
  const [publishing, setPublishing] = useState(false)
  const [formError, setFormError] = useState('')

  const [openComments, setOpenComments] = useState({})
  const [commentsByPost, setCommentsByPost] = useState({})
  const [commentInputs, setCommentInputs] = useState({})

  const sentinelRef = useRef(null)
  const reqIdRef = useRef(0)

  /** Loads a feed page and ignores responses superseded by a newer request. */
  const loadPosts = useCallback(async (offset = 0, append = false) => {
    const reqId = ++reqIdRef.current
    if (offset === 0) setLoading(true)
    else setLoadingMore(true)
    setError('')
    try {
      const data = openId
        ? [await postsApi.get(openId)]
        : await postsApi.list({ tab, limit: 10, offset })
      if (reqId !== reqIdRef.current) return
      const list = data || []
      setPosts(prev => (append ? [...prev, ...list] : list))
      setHasMore(!openId && list.length === 10)
    } catch (err) {
      if (reqId !== reqIdRef.current) return
      if (!append) setPosts([])
      setError(err.message || 'Не удалось загрузить ленту.')
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false)
        setLoadingMore(false)
      }
    }
  }, [tab, openId])

  useEffect(() => {
    loadPosts(0, false)
  }, [loadPosts])

  useEffect(() => {
    const el = sentinelRef.current
    if (openId || error || !el || !hasMore || loading || loadingMore) return
    const observer = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting) {
        loadPosts(posts.length, true)
      }
    }, { rootMargin: '180px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [openId, error, hasMore, loading, loadingMore, posts.length, loadPosts])

  /** Publishes the composed content and clears the form only after success. */
  async function publishPost(e) {
    e.preventDefault()
    if (!user) {
      navigate('/login')
      return
    }
    setFormError('')
    setPublishing(true)
    const trimmedLink = linkUrl.trim()
    const normalizedLink = trimmedLink && !/^https?:\/\//i.test(trimmedLink) ? `https://${trimmedLink}` : trimmedLink
    try {
      const created = await postsApi.create({ body, imageUrl, videoUrl, linkUrl: normalizedLink, linkTitle })
      setPosts(prev => [created, ...prev])
      setBody('')
      setImageUrl('')
      setVideoUrl('')
      setLinkUrl('')
      setLinkTitle('')
      setAttachMode('')
    } catch (err) {
      setFormError(err.message || 'Не удалось опубликовать запись.')
    } finally {
      setPublishing(false)
    }
  }

  async function deletePost(postId) {
    try {
      await postsApi.remove(postId)
      setPosts(prev => prev.filter(p => p.id !== postId))
      if (openId === postId) navigate('/home', { replace: true })
    } catch (err) {
      setError(err.message)
    }
  }

  async function toggleLike(post) {
    if (!user) {
      navigate('/login')
      return
    }
    const nextLiked = !post.isLiked
    setPosts(prev => prev.map(p => (p.id === post.id ? { ...p, isLiked: nextLiked, likesCount: p.likesCount + (nextLiked ? 1 : -1) } : p)))
    try {
      if (nextLiked) await postsApi.like(post.id)
      else await postsApi.unlike(post.id)
    } catch {
      setPosts(prev => prev.map(p => (p.id === post.id ? post : p)))
    }
  }

  async function toggleComments(postId) {
    const isOpen = !openComments[postId]
    setOpenComments(prev => ({ ...prev, [postId]: isOpen }))
    if (isOpen && !commentsByPost[postId]) {
      try {
        const list = await postsApi.comments(postId)
        setCommentsByPost(prev => ({ ...prev, [postId]: list || [] }))
      } catch {
        return
      }
    }
  }

  async function submitComment(e, postId) {
    e.preventDefault()
    if (!user) {
      navigate('/login')
      return
    }
    const text = (commentInputs[postId] || '').trim()
    if (!text) return
    try {
      const created = await postsApi.addComment(postId, text)
      setCommentsByPost(prev => ({ ...prev, [postId]: [...(prev[postId] || []), created] }))
      setPosts(prev => prev.map(p => (p.id === postId ? { ...p, commentsCount: p.commentsCount + 1 } : p)))
      setCommentInputs(prev => ({ ...prev, [postId]: '' }))
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="page-scroll">
      <div className="page-container narrow-feed">
        <div className="page-header-row">
          <div>
            <span className="eyebrow">СОЦИАЛЬНАЯ СЕТЬ</span>
            <h1>{openId ? 'Публикация' : 'Лента LOCO'}<span className="accent-point">.</span></h1>
          </div>
          {openId ? (
            <Link to="/home" className="secondary-button">Ко всей ленте</Link>
          ) : <div className="pill-tabs" role="tablist" aria-label="Фильтр ленты">
            <button type="button" role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>Все</button>
            <button type="button" role="tab" aria-selected={tab === 'following'} onClick={() => setTab('following')}>Подписки</button>
          </div>}
        </div>

        {!openId && <section className="card composer-card">
          {user ? (
            <form onSubmit={publishPost}>
              <div className="composer-top">
                <Avatar avatarKey={user.avatarKey} avatarUrl={user.avatarUrl} name={user.displayName} size="small" online />
                <textarea
                  rows={3}
                  placeholder="Напишите пост или прикрепите фото, видео или ссылку..."
                  value={body}
                  onChange={e => setBody(e.target.value)}
                  maxLength={5000}
                />
              </div>

              {attachMode === 'image' && (
                <div className="attach-box">
                  <div className="attach-head">
                    <span>Изображение для публикации</span>
                    <button type="button" onClick={() => { setAttachMode(''); setImageUrl('') }}><X size={15} /></button>
                  </div>
                  <DropZone accept="image/*" label="Перетащите изображение или выберите файл" onUploaded={url => setImageUrl(url)} compact />
                  <input className="text-input" placeholder="Или вставьте ссылку на изображение" value={imageUrl} onChange={e => setImageUrl(e.target.value)} />
                  {imageUrl && <img src={imageUrl} alt="Предпросмотр" className="attach-preview-img" />}
                </div>
              )}

              {attachMode === 'video' && (
                <div className="attach-box">
                  <div className="attach-head">
                    <span>Видео для публикации</span>
                    <button type="button" onClick={() => { setAttachMode(''); setVideoUrl('') }}><X size={15} /></button>
                  </div>
                  <DropZone accept="video/mp4,video/webm" label="Перетащите MP4/WebM видеофайл" onUploaded={url => setVideoUrl(url)} compact />
                  <input className="text-input" placeholder="Или вставьте URL видео (/media/demo/video/video-1.webm)" value={videoUrl} onChange={e => setVideoUrl(e.target.value)} />
                </div>
              )}

              {attachMode === 'link' && (
                <div className="attach-box">
                  <div className="attach-head">
                    <span>Внешняя ссылка</span>
                    <button type="button" onClick={() => { setAttachMode(''); setLinkUrl(''); setLinkTitle('') }}><X size={15} /></button>
                  </div>
                  <input className="text-input" placeholder="https://example.com" value={linkUrl} onChange={e => setLinkUrl(e.target.value)} />
                  <input className="text-input" placeholder="Заголовок ссылки (необязательно)" value={linkTitle} onChange={e => setLinkTitle(e.target.value)} />
                </div>
              )}

              {formError && <p className="field-error">{formError}</p>}

              <div className="composer-actions">
                <div className="composer-tools">
                  <button type="button" className={attachMode === 'image' ? 'is-selected' : ''} onClick={() => setAttachMode(m => (m === 'image' ? '' : 'image'))}>
                    <ImageIcon size={16} /> Фото
                  </button>
                  <button type="button" className={attachMode === 'video' ? 'is-selected' : ''} onClick={() => setAttachMode(m => (m === 'video' ? '' : 'video'))}>
                    <VideoIcon size={16} /> Видео
                  </button>
                  <button type="button" className={attachMode === 'link' ? 'is-selected' : ''} onClick={() => setAttachMode(m => (m === 'link' ? '' : 'link'))}>
                    <Link2 size={16} /> Ссылка
                  </button>
                </div>
                <button type="submit" className="primary-button compact-btn" disabled={publishing}>
                  <Send size={15} /> {publishing ? 'Публикация...' : 'Опубликовать'}
                </button>
              </div>
            </form>
          ) : (
            <div className="guest-cta">
              <span>Войдите в аккаунт, чтобы создавать публикации, ставить лайки и оставлять комментарии.</span>
              <Link to="/login" className="primary-button compact-btn">Войти</Link>
            </div>
          )}
        </section>}

        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button type="button" className="text-button" onClick={() => loadPosts(0, false)}>Повторить</button>
          </div>
        )}

        {loading ? (
          <div className="skeleton-stack">
            {[1, 2, 3].map(i => (
              <div key={i} className="card skeleton-card">
                <div className="skeleton-line short" />
                <div className="skeleton-line" />
                <div className="skeleton-box" />
              </div>
            ))}
          </div>
        ) : error && !posts.length ? null : posts.length === 0 ? (
          <div className="card empty-card">
            <strong>Здесь пока нет публикаций</strong>
            <p>{tab === 'following' ? 'Подпишитесь на авторов, чтобы видеть их посты здесь.' : 'Создайте первую публикацию выше!'}</p>
          </div>
        ) : (
          <div className="feed-list">
            {posts.map(post => (
              <article key={post.id} className="card post-card">
                <header className="post-head">
                  <Link to={`/profile/${post.author.username}`} className="post-author">
                    <Avatar avatarKey={post.author.avatarKey} avatarUrl={post.author.avatarUrl} name={post.author.displayName} size="small" />
                    <div>
                      <strong>{post.author.displayName}</strong>
                      <small>@{post.author.username} · {formatChatTime(post.createdAt)}</small>
                    </div>
                  </Link>
                  {user?.id === post.author.id && (
                    <button type="button" className="icon-danger-btn" onClick={() => deletePost(post.id)} aria-label="Удалить публикацию" title="Удалить">
                      <Trash2 size={16} />
                    </button>
                  )}
                </header>

                {post.body && <p className="post-body">{post.body}</p>}

                {post.imageUrl && (
                  <div className="post-media">
                    <MediaImage src={post.imageUrl} alt="Изображение публикации" />
                  </div>
                )}

                {post.videoUrl && (
                  <div className="post-media">
                    <video src={post.videoUrl} controls preload="metadata" playsInline />
                  </div>
                )}

                {post.linkUrl && (
                  <a href={post.linkUrl} target="_blank" rel="noreferrer" className="post-link-card">
                    <div>
                      <small>ССЫЛКА</small>
                      <strong>{post.linkTitle || post.linkUrl}</strong>
                      <span>{post.linkUrl}</span>
                    </div>
                    <ExternalLink size={17} />
                  </a>
                )}

                <footer className="post-actions">
                  <button type="button" className={`action-pill ${post.isLiked ? 'is-liked' : ''}`} onClick={() => toggleLike(post)}>
                    <Heart size={16} fill={post.isLiked ? 'currentColor' : 'none'} />
                    <span>{post.likesCount}</span>
                  </button>
                  <button type="button" className="action-pill" onClick={() => toggleComments(post.id)}>
                    <MessageSquare size={16} />
                    <span>{post.commentsCount}</span>
                  </button>
                </footer>

                {openComments[post.id] && (
                  <div className="comments-drawer">
                    {(commentsByPost[post.id] || []).map(c => (
                      <div key={c.id} className="comment-row">
                        <Avatar avatarKey={c.author.avatarKey} avatarUrl={c.author.avatarUrl} name={c.author.displayName} size="tiny" />
                        <div className="comment-bubble">
                          <div className="comment-meta">
                            <Link to={`/profile/${c.author.username}`}><strong>{c.author.displayName}</strong></Link>
                            <time>{formatChatTime(c.createdAt)}</time>
                          </div>
                          <p>{c.body}</p>
                        </div>
                      </div>
                    ))}
                    <form className="comment-form" onSubmit={e => submitComment(e, post.id)}>
                      <input
                        placeholder={user ? 'Написать комментарий...' : 'Войдите, чтобы комментировать'}
                        value={commentInputs[post.id] || ''}
                        onChange={e => setCommentInputs(p => ({ ...p, [post.id]: e.target.value }))}
                        disabled={!user}
                      />
                      <button type="submit" disabled={!user || !(commentInputs[post.id] || '').trim()} aria-label="Отправить комментарий">
                        <Send size={15} />
                      </button>
                    </form>
                  </div>
                )}
              </article>
            ))}

            <div ref={sentinelRef} className="feed-sentinel">
              {loadingMore && <span>Загружаем ещё...</span>}
              {!loadingMore && hasMore && (
                <button type="button" className="secondary-button" onClick={() => loadPosts(posts.length, true)}>
                  Загрузить ещё
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
