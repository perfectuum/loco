import { useCallback, useEffect, useRef, useState } from 'react'
import { Calendar, Eye, Newspaper, Search, X } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { newsApi } from '../lib/api'
import { MediaImage } from '../components/MediaImage'
import { formatChatTime } from '../lib/formatChatTime'
import { formatViews } from '../lib/validation'
import { ErrorNotice } from '../components/ErrorNotice'

const NEWS_CATEGORIES = ['Все', 'Главное', 'Технологии', 'Игры', 'Бизнес', 'Наука', 'Культура']

export function NewsPage() {
  const [params, setParams] = useSearchParams()
  const [category, setCategory] = useState('Все')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [article, setArticle] = useState(null)
  const [articleError, setArticleError] = useState(null)
  const articleReq = useRef(0)
  const hasLoadedRef = useRef(false)
  const reqIdRef = useRef(0)

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search), 180)
    return () => clearTimeout(t)
  }, [search])

  /** Загружает новости выбранной категории и пропускает ответы на прошлые запросы. */
  const loadNews = useCallback(async ({ silent = false } = {}) => {
    const reqId = ++reqIdRef.current
    setError('')
    if (!silent) setLoading(true)
    try {
      const list = await newsApi.list({ category, q: debouncedSearch })
      if (reqId !== reqIdRef.current) return
      hasLoadedRef.current = true
      setItems(list || [])
    } catch (err) {
      if (reqId === reqIdRef.current) setError(err.message || 'Не удалось загрузить новости.')
    } finally {
      if (reqId === reqIdRef.current) setLoading(false)
    }
  }, [category, debouncedSearch])

  useEffect(() => {
    loadNews({ silent: hasLoadedRef.current })
  }, [loadNews])

  const openId = params.get('open')
  const openArticle = useCallback(async (id, preview = null) => {
    const request = ++articleReq.current
    setArticleError(null)
    setArticle(preview)
    try {
      const full = await newsApi.get(id)
      if (request !== articleReq.current) return
      setArticle(full)
      setItems(prev => prev.map(x => (x.id === id ? full : x)))
    } catch (err) {
      if (request === articleReq.current) {
        setArticleError({ id, message: err.message || 'Не удалось открыть статью.' })
      }
    }
  }, [])

  useEffect(() => {
    if (openId) openArticle(openId)
    else {
      setArticle(null)
      setArticleError(null)
    }
    return () => { articleReq.current++ }
  }, [openId, openArticle])

  function selectArticle(item) {
    // При выборе другой статьи ссылка на предыдущую больше не нужна, даже если запрос ещё идёт.
    if (openId && openId !== item.id) {
      const next = new URLSearchParams(params)
      next.set('open', item.id)
      setParams(next, { replace: true })
      return
    }
    openArticle(item.id, item)
  }

  function closeArticle() {
    articleReq.current++
    setArticle(null)
    setArticleError(null)
    if (openId) {
      const next = new URLSearchParams(params)
      next.delete('open')
      setParams(next, { replace: true })
    }
  }

  const articleNotice = articleError && (
    <ErrorNotice message={articleError.message} onRetry={() => openArticle(articleError.id, article)} />
  )
  const featured = items[0] || null
  const rest = items.slice(1)

  return (
    <div className="page-scroll">
      <div className="page-container news-editorial">
        {!article && articleNotice}
        <ErrorNotice message={error} onRetry={() => loadNews()} />
        <div className="news-masthead">
          <div>
            <span className="eyebrow">ЛЕНТА НОВОСТЕЙ</span>
            <h1>Новости LOCO<span className="accent-point">.</span></h1>
          </div>
          <label className="search-field inline-search">
            <Search size={16} />
            <input placeholder="Поиск по новостям и источникам" value={search} onChange={e => setSearch(e.target.value)} />
          </label>
        </div>

        <div className="pill-tabs wrap-tabs mb-16">
          {NEWS_CATEGORIES.map(cat => (
            <button key={cat} type="button" aria-selected={category === cat} onClick={() => setCategory(cat)}>{cat}</button>
          ))}
        </div>

        {loading ? (
          <div className="card skeleton-box" style={{ height: 320 }} />
        ) : items.length === 0 ? (
          <div className="card empty-card">
            <Newspaper size={32} />
            <strong>Новости не найдены</strong>
            <p>Выберите другую категорию или очистите поиск.</p>
          </div>
        ) : (
          <>
            {featured && (
              <article className="card news-hero" onClick={() => selectArticle(featured)}>
                <div className="news-hero-img">
                  <MediaImage src={featured.imageUrl} alt={featured.title} />
                </div>
                <div className="news-hero-copy">
                  <div className="news-badges">
                    <span className="news-cat">{featured.category}</span>
                    <span className="news-source">{featured.source}</span>
                  </div>
                  <h2>{featured.title}</h2>
                  <p>{featured.summary}</p>
                  <div className="news-meta">
                    <span><Calendar size={14} /> {formatChatTime(featured.publishedAt)}</span>
                    <span><Eye size={14} /> {formatViews(featured.viewsCount)} просм.</span>
                  </div>
                </div>
              </article>
            )}

            <div className="news-grid">
              {rest.map(item => (
                <article key={item.id} className="card news-card" onClick={() => selectArticle(item)}>
                  <div className="news-card-img">
                    <MediaImage src={item.imageUrl} alt={item.title} />
                    <span className="news-cat floating">{item.category}</span>
                  </div>
                  <div className="news-card-body">
                    <small className="news-source">{item.source}</small>
                    <h3>{item.title}</h3>
                    <p>{item.summary}</p>
                    <div className="news-meta">
                      <span>{formatChatTime(item.publishedAt)}</span>
                      <span><Eye size={13} /> {formatViews(item.viewsCount)}</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </div>

      {article && (
        <div className="modal-backdrop" onClick={closeArticle}>
          <article className="modal-card modal-wide news-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <div className="news-badges">
                <span className="news-cat">{article.category}</span>
                <span className="news-source">{article.source}</span>
              </div>
              <button type="button" onClick={closeArticle} aria-label="Закрыть статью"><X size={18} /></button>
            </div>
            {articleNotice}
            {article.imageUrl && <img src={article.imageUrl} alt={article.title} className="news-modal-cover" />}
            <h2>{article.title}</h2>
            <div className="news-meta mb-12">
              <span><Calendar size={14} /> {formatChatTime(article.publishedAt)}</span>
              <span><Eye size={14} /> {formatViews(article.viewsCount)} просм.</span>
            </div>
            <p className="news-lead">{article.summary}</p>
            <div className="news-content">
              {article.content.split('\n\n').map((para, i) => <p key={i}>{para}</p>)}
            </div>
          </article>
        </div>
      )}
    </div>
  )
}
