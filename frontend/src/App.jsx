import { useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { Sidebar } from './components/Sidebar'
import { ChatList } from './components/ChatList'
import { ChatPreview } from './components/ChatPreview'
import { ContextPanel } from './components/ContextPanel'
import { LoginPage } from './pages/LoginPage'
import { PlaceholderPage } from './pages/PlaceholderPage'
import { useChats } from './hooks/useChats'

function Messages({ source, setSource, selectedId, setSelectedId }) {
  const { chatId } = useParams()
  const { chats, loading, error, retry } = useChats(source)
  const current = chats.find(chat => chat.id === (chatId || selectedId)) || (!chatId ? chats[0] : null)
  useEffect(() => {
    if (current && current.id !== selectedId) setSelectedId(current.id)
  }, [current, selectedId, setSelectedId])
  return <div className={`messages-layout ${chatId ? 'has-mobile-detail' : ''}`}><ChatList chats={chats} selectedId={current?.id} loading={loading} error={error} retry={retry} source={source} setSource={setSource} /><ChatPreview chat={current} loading={loading} error={error} mobileDetail={Boolean(chatId)} /><ContextPanel /></div>
}

export default function App() {
  const [source, setSource] = useState('mock')
  const [selectedId, setSelectedId] = useState('')
  const { pathname } = useLocation()
  if (pathname === '/login') return <LoginPage />
  return <div className="app-shell"><Sidebar selectedId={selectedId} /><main className="workspace"><Routes><Route path="/" element={<Navigate to="/messages" replace />} /><Route path="/messages/:chatId?" element={<Messages source={source} setSource={setSource} selectedId={selectedId} setSelectedId={setSelectedId} />} /><Route path="*" element={<PlaceholderPage />} /></Routes></main></div>
}
