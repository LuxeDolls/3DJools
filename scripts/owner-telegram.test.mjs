import test from 'node:test'
import assert from 'node:assert/strict'
import { ownerMessage, reply } from '../lib/ai/owner.ts'

const message = { chat: { type: 'private', id: 123 }, from: { id: 123, is_bot: false }, text: '/start' }
const read = (changes) => ownerMessage(JSON.stringify({ update_id: 1, message: { ...message, ...changes } }), '123')

test('private owner receives pilot instructions without model access', async () => {
  assert.equal(read({}), '/start')
  assert.match(await reply(read({}), ''), /3DEureka/)
  assert.equal(read({ text: 'Вопрос' }), 'Вопрос')
})

test('ignore other senders, groups, forwards, bots and malformed updates', () => {
  for (const patch of [{ from: { id: 456, is_bot: false } }, { chat: { type: 'private', id: 456 } }, { chat: { type: 'group', id: 123 } }, { forward_origin: {} }, { from: { id: 123, is_bot: true } }, { text: '' }]) assert.equal(read(patch), undefined)
  assert.equal(ownerMessage('bad', '123'), undefined)
})
