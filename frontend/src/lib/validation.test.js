import test from 'node:test'
import assert from 'node:assert/strict'
import { validateLogin, validateRegister, formatDuration, formatViews } from './validation.js'

test('validates all 7 registration fields and password confirmation', () => {
  const invalid = validateRegister({
    phone: '123',
    email: 'not-email',
    username: 'x!',
    displayName: '  ',
    birthDate: '2099-05-01',
    password: '123',
    confirmPassword: '456',
  }, new Date('2026-10-17T00:00:00Z'))

  assert.equal(Object.keys(invalid).length, 7)

  const valid = validateRegister({
    phone: '+7 900 111-22-33',
    email: 'student@mpt.ru',
    username: 'student_01',
    displayName: 'Илья',
    birthDate: '2005-03-10',
    password: 'secret123',
    confirmPassword: 'secret123',
  }, new Date('2026-10-17T00:00:00Z'))

  assert.deepEqual(valid, {})
})

test('validates login and formats media counters', () => {
  assert.ok(validateLogin({ login: '', password: '' }).login)
  assert.deepEqual(validateLogin({ login: 'ilya_sushkov', password: 'loco2026' }), {})
  assert.equal(formatDuration(125), '2:05')
  assert.equal(formatViews(1540), '1.5K')
})
