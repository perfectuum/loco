import test from 'node:test'
import assert from 'node:assert/strict'
import { getChats } from './api.js'

const sampleChats = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    title: 'Команда LOCO',
    kind: 'group',
    avatarKey: 'loco',
    lastMessage: 'Обновил схему базы данных, можно тестировать чаты и ленту.',
    lastAuthor: 'Даниил Коротаев',
    updatedAt: '2026-10-15T09:42:00+03:00',
    unreadCount: 1,
    memberCount: 2,
  },
]

test('rejects malformed responses and accepts the shared dialog contract', async t => {
  const signal = new AbortController().signal
  for (const payload of [null, {}, { data: [null] }, { data: [{ ...sampleChats[0], unreadCount: -1 }] }, { data: [{ ...sampleChats[0], memberCount: 1.5 }] }, { data: [{ ...sampleChats[0], updatedAt: 'invalid' }] }]) {
    t.mock.method(globalThis, 'fetch', async () => ({ ok: true, status: 200, json: async () => payload }))
    await assert.rejects(getChats(signal), /неожиданном формате/)
    t.mock.restoreAll()
  }
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, status: 200, json: async () => ({ data: sampleChats }) }))
  assert.deepEqual(await getChats(signal), sampleChats)
})
