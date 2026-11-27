import { useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import { WebSocketProvider } from './context/WebSocketContext'
import { PlayerProvider } from './context/PlayerContext'
import { Sidebar } from './components/Sidebar'
import { TopBar } from './components/TopBar'
import { ContextPanel } from './components/ContextPanel'
import { GlobalPlayer, MiniVideoPlayer } from './components/GlobalPlayer'
import { LoginPage } from './pages/LoginPage'
import { HomePage } from './pages/HomePage'
import { MessagesPage } from './pages/MessagesPage'
import { MusicPage } from './pages/MusicPage'
import { VideoPage } from './pages/VideoPage'
import { ImagesPage } from './pages/ImagesPage'
import { NewsPage } from './pages/NewsPage'
import { ProfilePage } from './pages/ProfilePage'
import { SearchPage } from './pages/SearchPage'

function Shell() {
  const { pathname } = useLocation()
  const { ready } = useAuth()
  const [selectedChatId, setSelectedChatId] = useState('')
  const [unreadChats, setUnreadChats] = useState(0)

  if (pathname === '/login') {
    return <LoginPage />
  }

  if (!ready) {
    return <div className="app-boot" aria-busy="true">Загрузка LOCO...</div>
  }

  const isMessages = pathname.startsWith('/messages')
  const isVideoWatch = /^\/video\/.+/.test(pathname)

  return (
    <div className="app-frame">
      <div className="app-shell">
        <Sidebar selectedChatId={selectedChatId} unreadChats={unreadChats} />
        <div className="app-center">
          <TopBar />
          <div className="workspace-row">
            <main className="workspace">
              <Routes>
                <Route path="/" element={<Navigate to="/home" replace />} />
                <Route path="/home" element={<HomePage />} />
                <Route
                  path="/messages/:chatId?"
                  element={
                    <MessagesPage
                      selectedId={selectedChatId}
                      setSelectedId={setSelectedChatId}
                      onUnreadTotal={setUnreadChats}
                    />
                  }
                />
                <Route path="/music" element={<MusicPage />} />
                <Route path="/video/:videoId?" element={<VideoPage />} />
                <Route path="/images" element={<ImagesPage />} />
                <Route path="/news" element={<NewsPage />} />
                <Route path="/profile/:username?" element={<ProfilePage />} />
                <Route path="/search" element={<SearchPage />} />
                <Route path="*" element={<Navigate to="/home" replace />} />
              </Routes>
            </main>
            {!isMessages && !isVideoWatch && <ContextPanel />}
            {isMessages && <ContextPanel />}
          </div>
        </div>
      </div>
      <GlobalPlayer />
      <MiniVideoPlayer />
    </div>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <WebSocketProvider>
          <PlayerProvider>
            <Shell />
          </PlayerProvider>
        </WebSocketProvider>
      </AuthProvider>
    </ThemeProvider>
  )
}
