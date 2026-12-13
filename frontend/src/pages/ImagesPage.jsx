import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Bookmark,
  Edit3,
  FolderPlus,
  Heart,
  ImagePlus,
  LayoutGrid,
  Search,
  Trash2,
  X,
  ArrowLeft,
} from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { imagesApi } from '../lib/api'
import { Avatar } from '../components/Avatar'
import { DropZone } from '../components/DropZone'
import { MediaImage } from '../components/MediaImage'
import { ErrorNotice } from '../components/ErrorNotice'

const PIN_CATEGORIES = ['Все', 'Архитектура', 'Автомобили', 'Игры', 'Дизайн', 'Природа']

export function ImagesPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const openId = params.get('open')

  const [tab, setTab] = useState('feed')
  const [category, setCategory] = useState('Все')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [pins, setPins] = useState([])
  const [boards, setBoards] = useState([])
  const [selectedBoard, setSelectedBoard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [activePin, setActivePin] = useState(null)
  const [pinError, setPinError] = useState('')
  const [pinRetry, setPinRetry] = useState(0)
  const [loadedBoardId, setLoadedBoardId] = useState('')
  const boardId = selectedBoard?.id || ''
  const [uploadModal, setUploadModal] = useState(false)
  const [pinForm, setPinForm] = useState({ title: '', description: '', category: 'Дизайн', imageUrl: '' })

  const [boardModal, setBoardModal] = useState(false)
  const [boardTitle, setBoardTitle] = useState('')
  const [boardDesc, setBoardDesc] = useState('')
  const [editingBoard, setEditingBoard] = useState(null)
  const hasLoadedRef = useRef(false)
  const reqIdRef = useRef(0)

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search), 180)
    return () => clearTimeout(t)
  }, [search])

  const loadImages = useCallback(async ({ silent = false } = {}) => {
    const reqId = ++reqIdRef.current
    setError('')
    if (!silent) setLoading(true)
    try {
      const [imgList, boardList] = await Promise.all([
        imagesApi.list(boardId ? { boardId } : { q: debouncedSearch, category }),
        user ? imagesApi.boards() : Promise.resolve([]),
      ])
      if (reqId !== reqIdRef.current) return
      hasLoadedRef.current = true
      setLoadedBoardId(boardId)
      setPins(imgList || [])
      setBoards(boardList || [])
    } catch (err) {
      if (reqId === reqIdRef.current) setError(err.message || 'Не удалось загрузить изображения.')
    } finally {
      if (reqId === reqIdRef.current) setLoading(false)
    }
  }, [debouncedSearch, category, boardId, user])

  useEffect(() => {
    loadImages({ silent: hasLoadedRef.current })
  }, [loadImages])

  // Search and notifications may refer to a pin outside the first gallery page.
  useEffect(() => {
    setActivePin(null)
    setPinError('')
    if (!openId) return
    let current = true
    imagesApi.get(openId)
      .then(pin => { if (current) setActivePin(pin) })
      .catch(err => { if (current) setPinError(err.message || 'Не удалось открыть изображение.') })
    return () => { current = false }
  }, [openId, pinRetry])

  function closePin() {
    setActivePin(null)
    setError('')
    if (openId) {
      const next = new URLSearchParams(params)
      next.delete('open')
      setParams(next, { replace: true })
    }
  }

  function showPin(pin) {
    if (!openId) return setActivePin(pin)
    // A previous deep link may still be loading or waiting for a retry.
    const next = new URLSearchParams(params)
    next.set('open', pin.id)
    setParams(next, { replace: true })
    if (openId === pin.id) setPinRetry(n => n + 1)
  }

  function patchPin(id, update) {
    const apply = p => p?.id === id ? update(p) : p
    setPins(prev => prev.map(apply))
    setActivePin(apply)
  }

  async function toggleLike(pin) {
    if (!user) {
      navigate('/login')
      return
    }
    setError('')
    try {
      if (pin.isLiked) await imagesApi.unlike(pin.id)
      else await imagesApi.like(pin.id)
      patchPin(pin.id, p => ({
        ...p, isLiked: !pin.isLiked, likesCount: Math.max(0, pin.likesCount + (pin.isLiked ? -1 : 1)),
      }))
    } catch (err) {
      setError(err.message || 'Не удалось изменить отметку.')
    }
  }

  /** Updates board membership and synchronizes the saved-image indicators. */
  async function toggleSaveBoard(pin, targetId) {
    if (!user) {
      navigate('/login')
      return
    }
    const already = (pin.savedBoards || []).includes(targetId)
    const listVersion = reqIdRef.current
    setError('')
    try {
      if (already) await imagesApi.removeFromBoard(targetId, pin.id)
      else await imagesApi.saveToBoard(targetId, pin.id)

      const update = p => {
        const ids = new Set(p.savedBoards)
        if (already) ids.delete(targetId)
        else ids.add(targetId)
        return { ...p, savedBoards: [...ids] }
      }
      patchPin(pin.id, update)
      if (boardId === targetId && listVersion === reqIdRef.current) {
        // Refresh the selected board only after the write succeeds, including
        // changes made from the open preview. Never remove a tile on failure.
        if (already) setPins(prev => prev.filter(p => p.id !== pin.id))
        await loadImages({ silent: true })
      } else {
        const freshBoards = await imagesApi.boards()
        setBoards(freshBoards || [])
      }
    } catch (err) {
      setError(err.message || 'Не удалось изменить подборку.')
    }
  }

  /** Creates or updates a board and refreshes its local display state. */
  async function createOrRenameBoard(e) {
    e.preventDefault()
    if (!boardTitle.trim()) return
    setError('')
    try {
      if (editingBoard) {
        const updated = await imagesApi.renameBoard(editingBoard.id, { title: boardTitle.trim(), description: boardDesc.trim() })
        setBoards(prev => prev.map(b => (b.id === updated.id ? updated : b)))
        if (selectedBoard?.id === updated.id) setSelectedBoard(updated)
      } else {
        const created = await imagesApi.createBoard({ title: boardTitle.trim(), description: boardDesc.trim() })
        setBoards(prev => [created, ...prev])
      }
      setBoardTitle('')
      setBoardDesc('')
      setEditingBoard(null)
      setBoardModal(false)
    } catch (err) {
      setError(err.message)
    }
  }

  async function deleteBoard(boardId) {
    setError('')
    try {
      await imagesApi.deleteBoard(boardId)
      setBoards(prev => prev.filter(b => b.id !== boardId))
      if (selectedBoard?.id === boardId) setSelectedBoard(null)
    } catch (err) {
      setError(err.message)
    }
  }

  /** Publishes the uploaded image and refreshes the gallery after success. */
  async function submitPin(e) {
    e.preventDefault()
    if (!pinForm.title.trim() || !pinForm.imageUrl.trim()) return
    setError('')
    try {
      await imagesApi.create(pinForm)
      setPinForm({ title: '', description: '', category: 'Дизайн', imageUrl: '' })
      setUploadModal(false)
      loadImages()
    } catch (err) {
      setError(err.message)
    }
  }

  async function deletePin(pinId) {
    setError('')
    try {
      await imagesApi.remove(pinId)
      closePin()
      setPins(prev => prev.filter(p => p.id !== pinId))
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="page-scroll">
      <div className="page-container">
        <ErrorNotice message={pinError} onRetry={() => setPinRetry(n => n + 1)} />
        {!activePin && !uploadModal && !boardModal && <ErrorNotice message={error} onRetry={() => loadImages()} />}
        <div className="page-header-row">
          <div>
            <span className="eyebrow">ПОДБОРКИ И ДОСКИ</span>
            <h1>Изображения<span className="accent-point">.</span></h1>
          </div>
          <div className="header-actions-row">
            {user && (
              <>
                <button type="button" className="secondary-button" onClick={() => { setEditingBoard(null); setBoardTitle(''); setBoardDesc(''); setBoardModal(true) }}>
                  <FolderPlus size={16} /> Новая доска
                </button>
                <button type="button" className="primary-button compact-btn" onClick={() => setUploadModal(true)}>
                  <ImagePlus size={16} /> Загрузить фото
                </button>
              </>
            )}
          </div>
        </div>

        <div className="toolbar-row">
          <div className="pill-tabs">
            <button type="button" aria-selected={tab === 'feed' && !selectedBoard} onClick={() => { setTab('feed'); setSelectedBoard(null) }}>
              <LayoutGrid size={15} /> Лента
            </button>
            <button type="button" aria-selected={tab === 'boards' || Boolean(selectedBoard)} onClick={() => { setTab('boards'); setSelectedBoard(null) }}>
              <Bookmark size={15} /> Мои доски ({boards.length})
            </button>
          </div>

          {tab === 'feed' && !selectedBoard && (
            <label className="search-field inline-search">
              <Search size={16} />
              <input placeholder="Поиск по идеям и темам" value={search} onChange={e => setSearch(e.target.value)} />
            </label>
          )}
        </div>

        {tab === 'feed' && !selectedBoard && (
          <div className="pill-tabs wrap-tabs mb-16">
            {PIN_CATEGORIES.map(cat => (
              <button key={cat} type="button" aria-selected={category === cat} onClick={() => setCategory(cat)}>{cat}</button>
            ))}
          </div>
        )}

        {tab === 'boards' && !selectedBoard ? (
          !user ? (
            <div className="card empty-card">
              <strong>Войдите, чтобы создавать тематические доски</strong>
              <button type="button" className="primary-button compact-btn" onClick={() => navigate('/login')}>Войти</button>
            </div>
          ) : boards.length === 0 ? (
            <div className="card empty-card">
              <strong>Досок пока нет</strong>
              <p>Создайте доску (например, «Архитектура» или «Дизайн») и сохраняйте туда картинки.</p>
            </div>
          ) : (
            <div className="boards-grid">
              {boards.map(b => (
                <div key={b.id} className="card board-card">
                  <button type="button" className="board-cover-btn" onClick={() => setSelectedBoard(b)}>
                    {b.coverUrl ? <MediaImage src={b.coverUrl} alt={b.title} /> : <div className="board-empty-cover"><Bookmark size={28} /></div>}
                  </button>
                  <div className="board-card-foot">
                    <div onClick={() => setSelectedBoard(b)} style={{ cursor: 'pointer' }}>
                      <strong>{b.title}</strong>
                      <small>{b.imageCount} сохр.</small>
                    </div>
                    <div className="board-card-actions">
                      <button type="button" onClick={() => { setEditingBoard(b); setBoardTitle(b.title); setBoardDesc(b.description || ''); setBoardModal(true) }} title="Переименовать" aria-label="Переименовать доску">
                        <Edit3 size={15} />
                      </button>
                      <button type="button" className="icon-danger-btn" onClick={() => deleteBoard(b.id)} title="Удалить" aria-label="Удалить доску">
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          <>
            {selectedBoard && (
              <div className="board-active-header card mb-16">
                <button type="button" className="secondary-button" onClick={() => setSelectedBoard(null)}><ArrowLeft size={15} /> Все доски</button>
                <div>
                  <h2>{selectedBoard.title}</h2>
                  {selectedBoard.description && <small>{selectedBoard.description}</small>}
                </div>
              </div>
            )}

            {loadedBoardId !== boardId && error ? null : loading || loadedBoardId !== boardId ? (
              <div className="masonry-grid">
                {[280, 340, 240, 310, 260, 330].map((h, i) => <div key={i} className="card skeleton-box" style={{ height: h, marginBottom: 16 }} />)}
              </div>
            ) : pins.length === 0 ? (
              <div className="card empty-card">
                <strong>Изображения не найдены</strong>
                <p>{selectedBoard ? 'Сохраните понравившиеся изображения в эту доску из ленты.' : 'Загрузите первое изображение или измените фильтр.'}</p>
              </div>
            ) : (
              <div className="masonry-grid">
                {pins.map(pin => (
                  <article key={pin.id} className="masonry-item card">
                    <div className="pin-media" onClick={() => showPin(pin)}>
                      <MediaImage src={pin.imageUrl} alt={pin.title} />
                      <div className="pin-overlay">
                        <span className="pin-cat">{pin.category}</span>
                        <div className="pin-overlay-btns" onClick={e => e.stopPropagation()}>
                          <button type="button" className={`pin-btn ${pin.isLiked ? 'is-liked' : ''}`} onClick={() => toggleLike(pin)} aria-label="Лайк">
                            <Heart size={15} fill={pin.isLiked ? 'currentColor' : 'none'} />
                          </button>
                          {selectedBoard ? (
                            <button
                              type="button"
                              className="pin-btn save"
                              onClick={() => toggleSaveBoard(pin, selectedBoard.id)}
                            >
                              <Trash2 size={14} /> Убрать
                            </button>
                          ) : (
                            <button type="button" className="pin-btn save" onClick={() => showPin(pin)}>
                              <Bookmark size={14} /> Сохранить
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="pin-footer" onClick={() => showPin(pin)}>
                      <strong>{pin.title}</strong>
                      <div className="pin-author">
                        <Avatar avatarKey={pin.author.avatarKey} avatarUrl={pin.author.avatarUrl} name={pin.author.displayName} size="tiny" />
                        <span>{pin.author.displayName}</span>
                        <small><Heart size={12} /> {pin.likesCount}</small>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {activePin && (
        <div className="modal-backdrop" onClick={closePin}>
          <div className="modal-card modal-wide pin-modal" onClick={e => e.stopPropagation()}>
            <div className="pin-modal-img">
              <img src={activePin.imageUrl} alt={activePin.title} />
            </div>
            <div className="pin-modal-body">
              <ErrorNotice message={error} />
              <div className="modal-head">
                <span className="pin-cat">{activePin.category}</span>
                <button type="button" aria-label="Закрыть изображение" onClick={closePin}><X size={18} /></button>
              </div>
              <h2>{activePin.title}</h2>
              {activePin.description && <p className="muted-copy">{activePin.description}</p>}

              <Link to={`/profile/${activePin.author.username}`} className="pin-modal-author" onClick={() => setActivePin(null)}>
                <Avatar avatarKey={activePin.author.avatarKey} avatarUrl={activePin.author.avatarUrl} name={activePin.author.displayName} size="small" />
                <div>
                  <strong>{activePin.author.displayName}</strong>
                  <small>@{activePin.author.username}</small>
                </div>
              </Link>

              <div className="pin-modal-actions">
                <button type="button" className={`action-pill ${activePin.isLiked ? 'is-liked' : ''}`} onClick={() => toggleLike(activePin)}>
                  <Heart size={16} fill={activePin.isLiked ? 'currentColor' : 'none'} /> {activePin.likesCount}
                </button>
                {user?.id === activePin.author.id && (
                  <button type="button" className="icon-danger-btn" onClick={() => deletePin(activePin.id)} title="Удалить публикацию">
                    <Trash2 size={16} />
                  </button>
                )}
              </div>

              <div className="pin-boards-box">
                <div className="section-subhead">
                  <strong>Сохранить в доску</strong>
                  {user && <button type="button" className="text-button" onClick={() => { setEditingBoard(null); setBoardModal(true) }}>+ Новая</button>}
                </div>
                {!user ? (
                  <p className="muted-copy">Войдите в аккаунт, чтобы сохранять изображения в доски.</p>
                ) : boards.length === 0 ? (
                  <p className="muted-copy">Создайте первую доску, чтобы сохранить изображение.</p>
                ) : (
                  <div className="board-save-list">
                    {boards.map(b => {
                      const saved = (activePin.savedBoards || []).includes(b.id)
                      return (
                        <button key={b.id} type="button" className={`board-save-row ${saved ? 'is-saved' : ''}`} onClick={() => toggleSaveBoard(activePin, b.id)}>
                          <span>{b.title}</span>
                          <span>{saved ? 'Сохранено ✓' : 'Сохранить'}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {uploadModal && (
        <div className="modal-backdrop" onClick={() => setUploadModal(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Загрузить изображение</h3>
              <button type="button" onClick={() => setUploadModal(false)}><X size={18} /></button>
            </div>
            <form onSubmit={submitPin} className="modal-form">
              <ErrorNotice message={error} />
              <input className="text-input" placeholder="Название" value={pinForm.title} onChange={e => setPinForm(p => ({ ...p, title: e.target.value }))} required />
              <textarea className="text-input" rows={2} placeholder="Описание (необязательно)" value={pinForm.description} onChange={e => setPinForm(p => ({ ...p, description: e.target.value }))} />
              <select className="text-input" value={pinForm.category} onChange={e => setPinForm(p => ({ ...p, category: e.target.value }))}>
                {PIN_CATEGORIES.filter(c => c !== 'Все').map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              <DropZone accept="image/*" label="Перетащите изображение или нажмите" onUploaded={url => setPinForm(p => ({ ...p, imageUrl: url }))} compact />
              <button type="submit" className="primary-button" disabled={!pinForm.imageUrl}>Опубликовать</button>
            </form>
          </div>
        </div>
      )}

      {boardModal && (
        <div className="modal-backdrop" onClick={() => setBoardModal(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{editingBoard ? 'Переименовать доску' : 'Новая доска'}</h3>
              <button type="button" onClick={() => setBoardModal(false)}><X size={18} /></button>
            </div>
            <form onSubmit={createOrRenameBoard} className="modal-form">
              <ErrorNotice message={error} />
              <input className="text-input" placeholder="Название доски (например, Дизайн)" value={boardTitle} onChange={e => setBoardTitle(e.target.value)} required />
              <textarea className="text-input" rows={2} placeholder="Описание" value={boardDesc} onChange={e => setBoardDesc(e.target.value)} />
              <button type="submit" className="primary-button">{editingBoard ? 'Сохранить' : 'Создать доску'}</button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
