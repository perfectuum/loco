import test from 'node:test'
import assert from 'node:assert/strict'
import { getChats } from './api.js'
import { mockChats } from '../data/mockChats.js'

test('rejects malformed responses and accepts the shared dialog contract', async t => {
  const signal = new AbortController().signal
  for (const payload of [null, {}, { data: [null] }, { data: [{ ...mockChats[0], unreadCount: -1 }] }, { data: [{ ...mockChats[0], memberCount: 1.5 }] }, { data: [{ ...mockChats[0], updatedAt: 'invalid' }] }]) {
    t.mock.method(globalThis, 'fetch', async () => ({ ok: true, status: 200, json: async () => payload }))
    await assert.rejects(getChats(signal), /неожиданном формате/)
    t.mock.restoreAll()
  }
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, status: 200, json: async () => ({ data: mockChats }) }))
  assert.deepEqual(await getChats(signal), mockChats)
})
