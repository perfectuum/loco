import test from 'node:test'
import assert from 'node:assert/strict'
import { formatChatTime } from './formatChatTime.js'

test('uses Moscow day boundaries and the supplied current date', () => {
  assert.equal(formatChatTime('2026-10-16T21:42:00Z', new Date('2026-10-17T08:00:00Z')), '00:42')
  assert.match(formatChatTime('2026-10-13T09:00:00Z', new Date('2026-10-17T08:00:00Z')), /^13 окт/)
  assert.match(formatChatTime('2025-12-31T09:00:00Z', new Date('2026-10-17T08:00:00Z')), /2025/)
  assert.equal(formatChatTime('invalid'), '—')
})
