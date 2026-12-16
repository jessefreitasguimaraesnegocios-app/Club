import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { payments } from './payments.mjs'
import { randomUUID } from 'node:crypto'
import { blobStore } from './blob-store.mjs'

function memoryBlobs() {
  const files = new Map()
  return blobStore({
    async get(path) { return files.has(path) ? {stream:files.get(path)} : null },
    async put(path,data,options) {
      assert.equal(options.access,'private')
      if (files.has(path) && !options.allowOverwrite) throw Error('already exists')
      files.set(path,data)
    },
    async list({prefix}) {
      return {blobs:[...files.keys()].filter(p=>p.startsWith(prefix)).map(pathname=>({pathname}))}
    }
  })
}

for (const backend of ['sqlite','blob']) test(backend+' checkout, retorno, webhook e repetição', async t => {
  const env = {BOOKINGS_DB:':memory:', PUBLIC_URL:'https://example.org', INFINITEPAY_KEY_1:'test'}
  const calls = []
  let check = {paid:false}
  let link = 'https://checkout.infinitepay.io/test'
  const api = payments(env, async (url,options) => {
    assert.equal(options.headers['X-Api-Key'],JSON.parse(options.body).handle==='clube2' ? undefined : 'test')
    calls.push(JSON.parse(options.body))
    return Response.json(url.endsWith('/links') ? {url:link} : check)
  }, backend==='blob' ? memoryBlobs() : undefined)
  const server = express().use(api).listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await new Promise(resolve=>server.once('listening',resolve))
  const cookies = new Map()
  const post = async (path,data,token='')=>{
    const headers = {'Content-Type':'application/json',Authorization:'Bearer '+token}
    const id = data.attempt || data.order_nsu
    if (path !== 'webhook' && cookies.has(id)) headers.Cookie = cookies.get(id)
    const r = await fetch('http://127.0.0.1:'+server.address().port+'/'+path,{
      method:'POST', headers, body:JSON.stringify(data)})
    const cookie = r.headers.get('set-cookie')
    if (cookie) cookies.set(id,cookie.split(';')[0])
    return r
  }
  const order = {attempt:randomUUID(),clubId:'1',amount:5990,date:'2099-12-01',
    quantities:{adult:1,car:0,moto:0,childLarge:0,childSmall:0}}
  env.RECEIVER_TOKEN_1 = randomUUID()
  env.RECEIVER_TOKEN_2 = randomUUID()
  const receiver = {clubId:'1',handle:'$clube1'}
  assert.equal((await post('receiver',receiver,env.RECEIVER_TOKEN_2)).status,403)
  assert.equal((await post('receiver',receiver)).status,403)
  assert.equal((await (await post('receiver',receiver,env.RECEIVER_TOKEN_1)).json()).handle,'clube1')
  assert.equal((await post('checkout',{...order,amount:1})).status,400)
  assert.equal((await post('checkout',{...order,clubId:'2',amount:4990})).status,503)
  assert.equal((await (await post('checkout',order)).json()).url,link)
  assert.equal((await post('checkout',order)).status,200)
  assert.equal(calls.length,1)
  assert.equal(calls[0].items[0].price,5990)
  assert.equal(calls[0].handle,'clube1')
  assert.equal(calls[0].options.single_payment,true)
  assert.equal(calls[0].redirect_url,'https://example.org/')
  assert.equal(calls[0].webhook_url,'https://example.org/api/infinitepay/webhook')
  const event = {order_nsu:order.attempt,invoice_slug:'invoice',transaction_nsu:'txn',paid:true}
  assert.equal((await (await post('status',event)).json()).status,'pending')
  const cookie = cookies.get(order.attempt)
  cookies.delete(order.attempt)
  assert.equal((await post('status',event)).status,403)
  assert.equal((await post('checkout',order)).status,409)
  cookies.set(order.attempt,cookie)
  check = {paid:true,amount:5990}
  assert.equal((await post('webhook',event)).status,503)
  check = {paid:true,success:true,amount:1}
  assert.equal((await post('webhook',event)).status,409)
  check.amount = 5990
  const concurrent = await Promise.all([post('webhook',event),post('status',event)])
  assert.deepEqual(concurrent.map(r=>r.status),[200,200])
  assert.deepEqual(await concurrent[0].json(),{success:true})
  const count = calls.length
  assert.equal((await post('webhook',event)).status,200)
  const receipt = await (await post('status',event)).json()
  assert.equal(receipt.status,'paid')
  assert.equal(receipt.email,undefined)
  assert.equal(calls.length,count)
  env.BOOKINGS_TOKEN_1 = randomUUID()
  env.BOOKINGS_TOKEN_2 = randomUUID()
  assert.equal((await post('bookings',{clubId:'1'})).status,403)
  assert.equal((await post('bookings',{clubId:'1'},env.BOOKINGS_TOKEN_2)).status,403)
  const rows = await (await post('bookings',{clubId:'1'},env.BOOKINGS_TOKEN_1)).json()
  assert.equal(rows.length,1)
  assert.deepEqual(rows[0].details,{date:order.date,quantities:order.quantities})
  assert.equal(calls[0].options.require_delivery_address,false)
  assert.equal(calls[0].customer,undefined)
  assert.deepEqual(await (await post('bookings',{clubId:'2'},env.BOOKINGS_TOKEN_2)).json(),[])
  const second = {...order,attempt:randomUUID()}
  await post('checkout',second)
  assert.equal((await post('webhook',{...event,order_nsu:second.attempt})).status,502)
  assert.equal((await (await post('status',{order_nsu:second.attempt})).json()).status,'pending')
  await post('receiver',{clubId:'2',handle:'$clube2'},env.RECEIVER_TOKEN_2)
  const third = {...order,clubId:'2',attempt:randomUUID(),amount:4990,handle:'wrong'}
  assert.equal((await post('checkout',third)).status,200)
  assert.equal(calls.at(-1).handle,'clube2')
  assert.equal(calls.at(-1).options,undefined)
  await post('receiver',{clubId:'2',handle:'nova'},env.RECEIVER_TOKEN_2)
  check.amount = 4990
  assert.equal((await post('webhook',{...event,order_nsu:third.attempt,transaction_nsu:'txn2'})).status,200)
  assert.equal(calls.at(-1).handle,'clube2')
  const change = {clubId:'2',prices:{adult:0.10,childSmall:0,childLarge:24.9,car:5,moto:2}}
  assert.equal((await post('prices',change,env.BOOKINGS_TOKEN_1)).status,403)
  assert.equal((await post('prices',change,env.BOOKINGS_TOKEN_2)).status,200)
  assert.equal((await post('checkout',{...third,attempt:randomUUID()})).status,400)
  await post('receiver',{clubId:'2',handle:'clube2'},env.RECEIVER_TOKEN_2)
  assert.equal((await post('checkout',{...third,attempt:randomUUID(),amount:10})).status,400)
  assert.equal((await post('checkout',{...third,attempt:randomUUID(),amount:100,quantities:{...third.quantities,adult:10}})).status,200)
  assert.equal(calls.at(-1).items[0].price,100)
  const expiring = {...order,attempt:randomUUID()}
  assert.equal((await post('checkout',expiring)).status,200)
  const now = Date.now()
  const clock = t.mock.method(Date,'now',()=>now+601000)
  assert.equal((await post('checkout',expiring)).status,409)
  assert.equal((await (await post('status',{order_nsu:expiring.attempt})).json()).status,'expired')
  clock.mock.restore()
  link='https://infinitepay.io.example.org'
  assert.equal((await post('checkout',{...order,attempt:randomUUID()})).status,502)
})
