import { useEffect, useRef, useState } from 'react'
import { Clapperboard, FileText, Image as ImageIcon, Music2, Newspaper, Play, Search, UserRound } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { searchApi } from '../lib/api'
import { usePlayer } from '../context/PlayerContext'
import { Avatar } from '../components/Avatar'
import { MediaImage } from '../components/MediaImage'
import { formatDuration, formatViews } from '../lib/validation'
import { ErrorNotice } from '../components/ErrorNotice'

const SEARCH_TABS = [
  ['all', 'Все'],
  ['users', 'Люди'],
  ['posts', 'Посты'],
  ['videos', 'Видео'],
  ['tracks', 'Музыка'],
  ['images', 'Изображения'],
  ['news', 'Новости'],
]

/** Ищет по выбранному типу данных и показывает результат только последнего запроса. */
export function SearchPage() {
  const [params, setParams] = useSearchParams()
  const { playTrack } = usePlayer()
  const initialQ = params.get('q') || ''
  const [query, setQuery] = useState(initialQ)
  const [tab, setTab] = useState('all')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [results, setResults] = useState({ users: [], posts: [], videos: [], tracks: [], images: [], news: [] })
  const reqIdRef = useRef(0)

  useEffect(() => {
    setQuery(params.get('q') || '')
  }, [params])

  useEffect(() => {
    const q = (params.get('q') || '').trim()
    const reqId = ++reqIdRef.current
    setError('')
    if (!q) {
      setLoading(false)
      setResults({ users: [], posts: [], videos: [], tracks: [], images: [], news: [] })
      return
    }
    setLoading(true)
    searchApi.query(q, tab)
      .then(data => { if (reqId === reqIdRef.current && data) setResults(data) })
      .catch(err => { if (reqId === reqIdRef.current) setError(err.message || 'Не удалось выполнить поиск.') })
      .finally(() => { if (reqId === reqIdRef.current) setLoading(false) })
  }, [params, tab])

  function submit(e) {
    e.preventDefault()
    setParams(query.trim() ? { q: query.trim() } : {})
  }

  const totalCount =
    results.users.length +
    results.posts.length +
    results.videos.length +
    results.tracks.length +
    results.images.length +
    results.news.length

  return (
    <div className="page-scroll">
      <div className="page-container">
        <ErrorNotice message={error} />
        <div className="page-header-row">
          <div>
            <span className="eyebrow">ЕДИНЫЙ ПОИСК</span>
            <h1>Поиск по LOCO<span className="accent-point">.</span></h1>
          </div>
        </div>

        <form onSubmit={submit} className="search-field large-search mb-16">
          <Search size={18} />
          <input placeholder="Введите запрос..." value={query} onChange={e => setQuery(e.target.value)} />
          <button type="submit" className="primary-button compact-btn">Найти</button>
        </form>

        <div className="pill-tabs wrap-tabs mb-16">
          {SEARCH_TABS.map(([key, label]) => (
            <button key={key} type="button" aria-selected={tab === key} onClick={() => setTab(key)}>{label}</button>
          ))}
        </div>

        {loading ? (
          <div className="card skeleton-box" style={{ height: 220 }} />
        ) : error ? null : !(params.get('q') || '').trim() ? (
          <div className="card empty-card">
            <Search size={30} />
            <strong>Введите слово для поиска</strong>
            <p>Найдутся пользователи, публикации, видео, треки, картинки и новости.</p>
          </div>
        ) : totalCount === 0 ? (
          <div className="card empty-card">
            <strong>По запросу «{params.get('q')}» ничего не найдено</strong>
            <p>Попробуйте другое ключевое слово.</p>
          </div>
        ) : (
          <div className="search-sections">
            {(tab === 'all' || tab === 'users') && results.users.length > 0 && (
              <section className="card search-block">
                <h3><UserRound size={16} /> Люди ({results.users.length})</h3>
                <div className="search-users-grid">
                  {results.users.map(u => (
                    <Link key={u.id} to={`/profile/${u.username}`} className="user-pick-btn">
                      <Avatar avatarKey={u.avatarKey} avatarUrl={u.avatarUrl} name={u.displayName} size="small" />
                      <div><strong>{u.displayName}</strong><small>@{u.username}</small></div>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {(tab === 'all' || tab === 'posts') && results.posts.length > 0 && (
              <section className="card search-block">
                <h3><FileText size={16} /> Посты ({results.posts.length})</h3>
                {results.posts.map(p => (
                  <Link key={p.id} to={`/home?open=${p.id}`} className="search-list-row search-post-row">
                    <strong>{p.author.displayName}:</strong>
                    <span>{p.body || 'Медиапубликация'}</span>
                  </Link>
                ))}
              </section>
            )}

            {(tab === 'all' || tab === 'videos') && results.videos.length > 0 && (
              <section className="card search-block">
                <h3><Clapperboard size={16} /> Видео ({results.videos.length})</h3>
                <div className="video-grid">
                  {results.videos.map(v => (
                    <Link key={v.id} to={`/video/${v.id}`} className="card video-card">
                      <div className="video-thumb"><MediaImage src={v.thumbnailUrl} alt={v.title} /></div>
                      <div className="video-card-meta" style={{ padding: 12 }}>
                        <h3>{v.title}</h3>
                        <small>{v.author.displayName} · {formatViews(v.viewsCount)} просм.</small>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {(tab === 'all' || tab === 'tracks') && results.tracks.length > 0 && (
              <section className="card search-block">
                <h3><Music2 size={16} /> Музыка ({results.tracks.length})</h3>
                {results.tracks.map(t => (
                  <div key={t.id} className="track-row">
                    <button type="button" className="track-cover-btn" onClick={() => playTrack(t, results.tracks)}>
                      <img src={t.coverUrl} alt={t.title} />
                      <span className="track-play-overlay"><Play size={15} /></span>
                    </button>
                    <div className="track-info"><strong>{t.title}</strong><span>{t.artist}</span></div>
                    <time className="track-dur">{formatDuration(t.durationSeconds)}</time>
                  </div>
                ))}
              </section>
            )}

            {(tab === 'all' || tab === 'images') && results.images.length > 0 && (
              <section className="card search-block">
                <h3><ImageIcon size={16} /> Изображения ({results.images.length})</h3>
                <div className="search-images-row">
                  {results.images.map(img => (
                    <Link key={img.id} to={`/images?open=${img.id}`} className="search-img-tile">
                      <MediaImage src={img.imageUrl} alt={img.title} />
                      <span>{img.title}</span>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {(tab === 'all' || tab === 'news') && results.news.length > 0 && (
              <section className="card search-block">
                <h3><Newspaper size={16} /> Новости ({results.news.length})</h3>
                {results.news.map(n => (
                  <Link key={n.id} to={`/news?open=${n.id}`} className="search-list-row">
                    <strong>[{n.category}] {n.title}</strong>
                    <span>{n.source}</span>
                  </Link>
                ))}
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
