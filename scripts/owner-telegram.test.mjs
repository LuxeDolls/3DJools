import test from 'node:test'
import assert from 'node:assert/strict'
import { ownerUpdate, interpret } from '../lib/ai/owner.ts'
import { command, allowedTransition, htmlBody } from '../lib/ai/commands.ts'
import { z } from 'zod'
import { NextRequest } from 'next/server'
import { middleware } from '../middleware.ts'

test('Telegram trigger reaches the verified handler without a locale redirect', () => {
  const response = middleware(new NextRequest('https://3deureka.com/triggers/telegram', {
    method: 'POST', headers: { 'accept-language': 'es' }, body: '{}',
  }))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('location'), null)
  assert.equal(response.headers.get('x-middleware-rewrite'), 'https://3deureka.com/eve/v1/telegram')
  assert.equal(middleware(new NextRequest('https://3deureka.com/catalog')).status, 307)
})
const message = { chat: { type: 'private', id: 123 }, from: { id: 123, is_bot: false }, text: '/start' }
const read = (changes) => ownerUpdate(JSON.stringify({ update_id: 1, message: { ...message, ...changes } }), '123')

test('owner gets instructions and search without model access', async () => {
  assert.match((await interpret(read({}).message.text, '')).text, /3DEureka/)
  assert.deepEqual(await interpret('/orders A-1',''),{op:'list',section:'orders',query:'A-1'})
  assert.doesNotThrow(()=>z.toJSONSchema(command))
})
test('ignore other senders, groups, forwards, bots and malformed updates', () => {
  for (const patch of [{ from: { id: 456, is_bot: false } }, { chat: { type: 'private', id: 456 } }, { chat: { type: 'group', id: 123 } }, { forward_origin: {} }, { from: { id: 123, is_bot: true } }, { text: '' }]) assert.equal(read(patch), undefined)
  assert.equal(ownerUpdate('bad', '123'), undefined)
})
test('buttons require private owner',()=>{
 const click=(id,chat)=>ownerUpdate(JSON.stringify({update_id:2,callback_query:{id:'a',from:{id,is_bot:false},message:{chat:{id:chat,type:'private'},message_id:9,from:{is_bot:true}},data:`yes:${'a'.repeat(36)}`}}),'123')
 assert.ok(click(123,123));assert.equal(click(12,123),undefined);assert.equal(click(123,12),undefined)
})
test('no payment override, arbitrary recipients, HTML or extra fields',()=>{
 assert.equal(allowedTransition('pending','shipped'),false)
 assert.equal(allowedTransition('paid','processing'),true)
 for(const req of [{op:'status',status:'paid',id:'1'},{op:'email',id:'1',source:'order',to:'a@b.com',subject:'a',text:'b'},{op:'edit',id:'1',patch:{stock:-1}},{op:'edit',id:'1',patch:{rating:5}}])assert.equal(command.safeParse(req).success,false)
 assert.equal(htmlBody('<b>\n&'),'&lt;b&gt;<br>&amp;')
})
