import assert from 'node:assert/strict'
import test from 'node:test'
import { acceptsFile } from './mediaFile.js'

test('file selection respects the upload field type, including drag and drop', () => {
  assert.equal(acceptsFile({ name: 'video.webm', type: 'video/webm' }, 'image/*'), false)
  assert.equal(acceptsFile({ name: 'avatar.jpg', type: 'image/jpeg' }, 'video/mp4,video/webm'), false)
  assert.equal(acceptsFile({ name: 'track.wav', type: 'audio/wav' }, 'audio/*'), true)
  assert.equal(acceptsFile({ name: 'cover.JPG', type: '' }, 'image/*'), true)
  assert.equal(acceptsFile({ name: 'clip.webm', type: '' }, 'video/mp4, video/webm'), true)
  assert.equal(acceptsFile({ name: 'notes.txt', type: 'text/plain' }, 'audio/*'), false)
})
