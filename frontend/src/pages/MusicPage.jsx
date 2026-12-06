import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Disc3,
  Heart,
  History,
  ListMusic,
  ListPlus,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { usePlayer } from '../context/PlayerContext'
import { musicApi } from '../lib/api'
import { formatDuration } from '../lib/validation'
import { DropZone } from '../components/DropZone'
import { ErrorNotice } from '../components/ErrorNotice'

export function MusicPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const {
    currentTrack,
    isPlaying,
    playTrack,
    togglePlay,
    addToQueue,
    updateTrackInQueue,
  } = usePlayer()

  const [tab, setTab] = useState('catalog')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [tracks, setTracks] = useState([])
  const [playlists, setPlaylists] = useState([])
  const [selectedPlaylistId, setSelectedPlaylistId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [playlistModal, setPlaylistModal] = useState(false)
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('')
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('')

  const [uploadModal, setUploadModal] = useState(false)
  const [trackForm, setTrackForm] = useState({ title: '', artist: '', coverUrl: '', audioUrl: '', durationSeconds: 180 })
  const [addMenuTrackId, setAddMenuTrackId] = useState('')
  const hasLoadedRef = useRef(false)
  const reqIdRef = useRef(0)

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search), 180)
    return () => clearTimeout(t)
  }, [search])

  const loadData = useCallback(async ({ silent = false } = {}) => {
    const reqId = ++reqIdRef.current
    setError('')
    if (!silent) setLoading(true)
    try {
      const [list, pls] = await Promise.all([
        musicApi.tracks({
          q: debouncedSearch,
          liked: tab === 'liked',
          history: tab === 'history',
        }),
        user ? musicApi.playlists() : Promise.resolve([]),
      ])
      if (reqId !== reqIdRef.current) return
      hasLoadedRef.current = true
      setTracks(list || [])
      setPlaylists(pls || [])
      if ((pls || []).length > 0) {
        setSelectedPlaylistId(prev => prev || pls[0].id)
      }
    } catch (err) {
      if (reqId === reqIdRef.current) setError(err.message || 'Не удалось загрузить музыку.')
    } finally {
      if (reqId === reqIdRef.current) setLoading(false)
    }
  }, [debouncedSearch, tab, user])

  useEffect(() => {
    loadData({ silent: hasLoadedRef.current })
  }, [loadData])

  function handlePlayTrack(track, queueSource) {
    if (currentTrack?.id === track.id) {
      togglePlay()
    } else {
      playTrack(track, queueSource)
    }
  }

  async function toggleLike(track) {
    if (!user) {
      navigate('/login')
      return
    }
    const nextLiked = !track.isLiked
    const patch = { isLiked: nextLiked, likesCount: Math.max(0, track.likesCount + (nextLiked ? 1 : -1)) }
    setTracks(prev => prev.map(t => (t.id === track.id ? { ...t, ...patch } : t)))
    updateTrackInQueue(track.id, patch)
    try {
      if (nextLiked) await musicApi.likeTrack(track.id)
      else await musicApi.unlikeTrack(track.id)
    } catch {
      loadData()
    }
  }

  /** Adds a playlist to the local view after the server confirms creation. */
  async function createPlaylist(e) {
    e.preventDefault()
    if (!newPlaylistTitle.trim()) return
    setError('')
    try {
      const created = await musicApi.createPlaylist({ title: newPlaylistTitle.trim(), description: newPlaylistDesc.trim() })
      setPlaylists(prev => [created, ...prev])
      setSelectedPlaylistId(created.id)
      setNewPlaylistTitle('')
      setNewPlaylistDesc('')
      setPlaylistModal(false)
    } catch (err) {
      setError(err.message)
    }
  }

  async function deletePlaylist(plId) {
    setError('')
    try {
      await musicApi.deletePlaylist(plId)
      setPlaylists(prev => prev.filter(p => p.id !== plId))
      if (selectedPlaylistId === plId) setSelectedPlaylistId('')
    } catch (err) {
      setError(err.message)
    }
  }

  async function addTrackToPl(plId, trackId) {
    setError('')
    try {
      await musicApi.addTrackToPlaylist(plId, trackId)
      setAddMenuTrackId('')
      const pls = await musicApi.playlists()
      setPlaylists(pls || [])
    } catch (err) {
      setError(err.message)
    }
  }

  async function removeTrackFromPl(plId, trackId) {
    setError('')
    try {
      await musicApi.removeTrackFromPlaylist(plId, trackId)
      const pls = await musicApi.playlists()
      setPlaylists(pls || [])
    } catch (err) {
      setError(err.message)
    }
  }

  /** Publishes the uploaded audio and refreshes the catalog after success. */
  async function submitNewTrack(e) {
    e.preventDefault()
    if (!trackForm.title.trim() || !trackForm.artist.trim() || !trackForm.audioUrl.trim()) return
    setError('')
    try {
      await musicApi.createTrack(trackForm)
      setTrackForm({ title: '', artist: '', coverUrl: '', audioUrl: '', durationSeconds: 180 })
      setUploadModal(false)
      loadData()
    } catch (err) {
      setError(err.message)
    }
  }

  const activePlaylist = playlists.find(p => p.id === selectedPlaylistId) || playlists[0] || null

  return (
    <div className="page-scroll">
      <div className="page-container">
        {!playlistModal && !uploadModal && <ErrorNotice message={error} onRetry={() => loadData()} />}
        <div className="page-header-row">
          <div>
            <span className="eyebrow">АУДИОСЕРВИС LOCO</span>
            <h1>Музыка<span className="accent-point">.</span></h1>
          </div>
          <div className="header-actions-row">
            {user && (
              <>
                <button type="button" className="secondary-button" onClick={() => setPlaylistModal(true)}>
                  <Plus size={16} /> Новый плейлист
                </button>
                <button type="button" className="primary-button compact-btn" onClick={() => setUploadModal(true)}>
                  <Upload size={16} /> Загрузить трек
                </button>
              </>
            )}
          </div>
        </div>

        <div className="toolbar-row">
          <div className="pill-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'catalog'} onClick={() => setTab('catalog')}>
              <Disc3 size={15} /> Каталог
            </button>
            <button type="button" role="tab" aria-selected={tab === 'playlists'} onClick={() => setTab('playlists')}>
              <ListMusic size={15} /> Плейлисты ({playlists.length})
            </button>
            <button type="button" role="tab" aria-selected={tab === 'liked'} onClick={() => setTab('liked')}>
              <Heart size={15} /> Мне нравится
            </button>
            <button type="button" role="tab" aria-selected={tab === 'history'} onClick={() => setTab('history')}>
              <History size={15} /> История
            </button>
          </div>

          {tab !== 'playlists' && (
            <label className="search-field inline-search">
              <Search size={16} />
              <input placeholder="Поиск трека или исполнителя" value={search} onChange={e => setSearch(e.target.value)} />
            </label>
          )}
        </div>

        {tab === 'playlists' ? (
          !user ? (
            <div className="card empty-card">
              <strong>Войдите, чтобы создавать и сохранять плейлисты</strong>
              <button type="button" className="primary-button compact-btn" onClick={() => navigate('/login')}>Войти</button>
            </div>
          ) : (
            <div className="playlists-grid">
              <div className="card playlists-sidebar">
                <div className="section-subhead">
                  <strong>Мои плейлисты</strong>
                  <button type="button" className="text-button" onClick={() => setPlaylistModal(true)}><Plus size={14} /> Создать</button>
                </div>
                {playlists.length === 0 ? (
                  <p className="muted-copy">Плейлистов пока нет.</p>
                ) : playlists.map(pl => (
                  <div key={pl.id} className={`playlist-item ${activePlaylist?.id === pl.id ? 'is-selected' : ''}`}>
                    <button type="button" onClick={() => setSelectedPlaylistId(pl.id)}>
                      <strong>{pl.title}</strong>
                      <small>{pl.tracks?.length || pl.trackCount || 0} треков</small>
                    </button>
                    <button type="button" className="icon-danger-btn" onClick={() => deletePlaylist(pl.id)} aria-label="Удалить плейлист">
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="card playlist-detail">
                {!activePlaylist ? (
                  <div className="empty-card">Выберите или создайте плейлист</div>
                ) : (
                  <>
                    <div className="playlist-hero">
                      <div>
                        <span className="eyebrow">ПЛЕЙЛИСТ</span>
                        <h2>{activePlaylist.title}</h2>
                        {activePlaylist.description && <p>{activePlaylist.description}</p>}
                      </div>
                      {(activePlaylist.tracks || []).length > 0 && (
                        <button type="button" className="primary-button compact-btn" onClick={() => playTrack(activePlaylist.tracks[0], activePlaylist.tracks)}>
                          <Play size={16} /> Слушать всё
                        </button>
                      )}
                    </div>
                    <div className="track-list">
                      {(activePlaylist.tracks || []).length === 0 ? (
                        <p className="muted-copy">В плейлисте пока нет треков. Добавьте их из каталога кнопкой «+».</p>
                      ) : activePlaylist.tracks.map((tr, idx) => {
                        const active = currentTrack?.id === tr.id
                        return (
                          <div key={tr.id} className={`track-row ${active ? 'is-playing-row' : ''}`}>
                            <span className="track-idx">{idx + 1}</span>
                            <button type="button" className="track-cover-btn" onClick={() => handlePlayTrack(tr, activePlaylist.tracks)}>
                              <img src={tr.coverUrl || '/media/demo/covers/track-1.jpg'} alt={tr.title} loading="lazy" />
                              <span className="track-play-overlay">{active && isPlaying ? <Pause size={16} /> : <Play size={16} />}</span>
                            </button>
                            <div className="track-info">
                              <strong>{tr.title}</strong>
                              <span>{tr.artist}</span>
                            </div>
                            <time className="track-dur">{formatDuration(tr.durationSeconds)}</time>
                            <button type="button" className="icon-danger-btn" onClick={() => removeTrackFromPl(activePlaylist.id, tr.id)} title="Удалить из плейлиста">
                              <Trash2 size={15} />
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>
          )
        ) : loading ? (
          <div className="card skeleton-stack">
            {[1, 2, 3, 4].map(i => <div key={i} className="skeleton-line" />)}
          </div>
        ) : tracks.length === 0 ? (
          <div className="card empty-card">
            <strong>Треки не найдены</strong>
            <p>{tab === 'liked' ? 'Отметьте треки сердечком, чтобы они появились здесь.' : tab === 'history' ? 'История прослушиваний появится после запуска треков.' : 'Попробуйте другой поисковый запрос.'}</p>
          </div>
        ) : (
          <div className="card track-list">
            {tracks.map((tr, idx) => {
              const active = currentTrack?.id === tr.id
              const liked = active ? Boolean(currentTrack.isLiked) : Boolean(tr.isLiked)
              return (
                <div key={`${tr.id}-${idx}`} className={`track-row ${active ? 'is-playing-row' : ''}`}>
                  <span className="track-idx">{idx + 1}</span>
                  <button type="button" className="track-cover-btn" onClick={() => handlePlayTrack(tr, tracks)} aria-label={`Воспроизвести ${tr.title}`}>
                    <img src={tr.coverUrl || '/media/demo/covers/track-1.jpg'} alt={tr.title} loading="lazy" />
                    <span className="track-play-overlay">{active && isPlaying ? <Pause size={16} /> : <Play size={16} />}</span>
                  </button>
                  <div className="track-info" onClick={() => handlePlayTrack(tr, tracks)}>
                    <strong>{tr.title}</strong>
                    <span>{tr.artist}</span>
                  </div>
                  <div className="track-actions">
                    <button type="button" className={`icon-action ${liked ? 'is-liked' : ''}`} onClick={() => toggleLike({ ...tr, isLiked: liked })} title="Мне нравится">
                      <Heart size={16} fill={liked ? 'currentColor' : 'none'} />
                    </button>
                    <button type="button" className="icon-action" onClick={() => addToQueue(tr)} title="Добавить в очередь">
                      <ListPlus size={16} />
                    </button>
                    {user && playlists.length > 0 && (
                      <div className="pl-dropdown-wrap">
                        <button type="button" className="icon-action" onClick={() => setAddMenuTrackId(id => (id === tr.id ? '' : tr.id))} title="Добавить в плейлист">
                          <Plus size={16} />
                        </button>
                        {addMenuTrackId === tr.id && (
                          <div className="pl-dropdown">
                            <small>Добавить в плейлист:</small>
                            {playlists.map(pl => (
                              <button key={pl.id} type="button" onClick={() => addTrackToPl(pl.id, tr.id)}>{pl.title}</button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    <time className="track-dur">{formatDuration(tr.durationSeconds)}</time>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {playlistModal && (
        <div className="modal-backdrop" onClick={() => setPlaylistModal(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Новый плейлист</h3>
              <button type="button" onClick={() => setPlaylistModal(false)}><X size={18} /></button>
            </div>
            <form onSubmit={createPlaylist} className="modal-form">
              <ErrorNotice message={error} />
              <input className="text-input" placeholder="Название плейлиста" value={newPlaylistTitle} onChange={e => setNewPlaylistTitle(e.target.value)} required />
              <textarea className="text-input" rows={3} placeholder="Описание (необязательно)" value={newPlaylistDesc} onChange={e => setNewPlaylistDesc(e.target.value)} />
              <button type="submit" className="primary-button">Создать плейлист</button>
            </form>
          </div>
        </div>
      )}

      {uploadModal && (
        <div className="modal-backdrop" onClick={() => setUploadModal(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Загрузить трек</h3>
              <button type="button" onClick={() => setUploadModal(false)}><X size={18} /></button>
            </div>
            <form onSubmit={submitNewTrack} className="modal-form">
              <ErrorNotice message={error} />
              <input className="text-input" placeholder="Название трека" value={trackForm.title} onChange={e => setTrackForm(p => ({ ...p, title: e.target.value }))} required />
              <input className="text-input" placeholder="Исполнитель" value={trackForm.artist} onChange={e => setTrackForm(p => ({ ...p, artist: e.target.value }))} required />
              <DropZone accept="audio/*" label="Перетащите аудиофайл (MP3, WAV, OGG)" onUploaded={(url, media) => setTrackForm(p => ({ ...p, audioUrl: url, durationSeconds: media.durationSeconds }))} compact />
              <DropZone accept="image/*" label="Обложка трека (необязательно)" onUploaded={url => setTrackForm(p => ({ ...p, coverUrl: url }))} compact />
              <button type="submit" className="primary-button" disabled={!trackForm.audioUrl}>Опубликовать трек</button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
