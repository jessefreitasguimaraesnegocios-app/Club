import {billingRoutes} from './billing.mjs'
import express from 'express'
import { DatabaseSync } from 'node:sqlite'
import { timingSafeEqual, createHash, randomBytes } from 'node:crypto'

import { configuredStore } from './supabase-store.mjs'
import { prices } from './prices.mjs'

const validText = x => typeof x === 'string' && x.trim() && x.length <= 200
const digest = token => createHash('sha256').update(token).digest('hex')
function ownsOrder(req,row) {
  const prefix = 'receipt_' + row.id + '='
  const cookie = req.headers.cookie?.split(/;\s*/).find(c=>c.startsWith(prefix))
  return cookie && row.receipt_hash === digest(cookie.slice(prefix.length))
}
const nowBR = () => new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Sao_Paulo'}).format(new Date())

async function quote({clubId, quantities, date}, catalog) {
  if (typeof clubId !== 'string' || !/^[a-z0-9-]{1,64}$/.test(clubId) ||
      !validText(date) || !/^\d{4}-\d\d-\d\d$/.test(date) || date < nowBR() ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date ||
      !quantities || !quantities.adult || quantities.car || quantities.childLarge || quantities.childSmall ||
      Object.keys(quantities).length !== 5) return 0
  const rates = await catalog(clubId)
  if (!rates) return 0
  let cents = 0
  for (const [item, value] of Object.entries(rates)) {
    const n = quantities[item]
    if (!Number.isInteger(n) || n < 0 || n > 99) return 0
    cents += n * Math.round(value * 100)
  }
  return cents
}

function localStore(env) {
  const db = new DatabaseSync(env.BOOKINGS_DB || 'bookings.sqlite')
  db.exec(`CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY, club TEXT NOT NULL, details TEXT NOT NULL, amount INTEGER NOT NULL,
    expires INTEGER NOT NULL, url TEXT, txn TEXT UNIQUE, paid_at INTEGER
  )`)
  db.exec('CREATE TABLE IF NOT EXISTS receivers (club TEXT PRIMARY KEY, handle TEXT NOT NULL)')
  if (!db.prepare('PRAGMA table_info(bookings)').all().some(c=>c.name==='handle'))
    db.exec('ALTER TABLE bookings ADD COLUMN handle TEXT')
  const receiver = club => db.prepare('SELECT handle FROM receivers WHERE club=?').get(club)?.handle
  if (!db.prepare('PRAGMA table_info(bookings)').all().some(c=>c.name==='receipt_hash'))
    db.exec('ALTER TABLE bookings ADD COLUMN receipt_hash TEXT')
  const find = db.prepare('SELECT * FROM bookings WHERE id=?')
  db.exec('CREATE TABLE IF NOT EXISTS club_prices (club TEXT PRIMARY KEY, data TEXT NOT NULL)')
  const catalog = club => {
    const row = db.prepare('SELECT data FROM club_prices WHERE club=?').get(club)
    return row ? JSON.parse(row.data) : prices[club]
  }
  return {
    receiver, catalog,
    find: id => find.get(id),
    setPrices: (club,data) => db.prepare('INSERT OR REPLACE INTO club_prices VALUES(?,?)').run(club,JSON.stringify(data)),
    setReceiver: (club,tag) => db.prepare('INSERT OR REPLACE INTO receivers VALUES(?,?)').run(club,tag),
    bookings: club => db.prepare('SELECT id,details,amount FROM bookings WHERE club=? AND txn IS NOT NULL ORDER BY paid_at DESC').all(club),
    insert: row => db.prepare('INSERT INTO bookings(id,club,details,amount,expires,handle,receipt_hash) VALUES(?,?,?,?,?,?,?)')
      .run(row.id,row.club,row.details,row.amount,row.expires,row.handle,row.receipt_hash),
    link: (id,url) => db.prepare('UPDATE bookings SET url=? WHERE id=?').run(url,id),
    confirm: (row,txn) => db.prepare('UPDATE bookings SET txn=?, paid_at=? WHERE id=? AND txn IS NULL').run(txn,Date.now(),row.id)
  }
}

export function payments(env, request = fetch, fallback) {
  const store = configuredStore(env,fallback) ?? localStore(env)
  const api = express.Router()
  const site = URL.canParse(env.PUBLIC_URL) ? new URL(env.PUBLIC_URL) : null
  const origin = site?.protocol === 'https:' && site.href === site.origin+'/' &&
    !['localhost','127.0.0.1','[::1]'].includes(site.hostname) ? site.origin : null
  const key = club => env['INFINITEPAY_KEY_' + club]
  async function provider(club, path, body) {
    if (!body.handle && !key(club)) throw Error('Missing account')
    const headers = {'Content-Type':'application/json'}
    if (key(club)) headers['X-Api-Key'] = key(club)
    const response = await request('https://api.checkout.infinitepay.io/' + path, {
      method:'POST', signal:AbortSignal.timeout(10000), redirect:'error',
      headers,
      body:JSON.stringify(body)
    })
    if (!response.ok) throw Error('Gateway error')
    return response.json()
  }
  api.use(express.json({limit:'16kb'}))
  const catalog = async id => store.identity ? store.catalog(id) : Object.hasOwn(prices,id) ? (await store.catalog(id) ?? prices[id]) : null
  const validRates = values => values && values.adult > 0 && Object.keys(values).length === 5 &&
    Object.keys(prices['1']).every(k => Number.isFinite(values[k]) && values[k]>=0 && values[k]<=1000000 && Math.round(values[k]*100)/100===values[k])
  const bearer = req => req.get('Authorization')?.match(/^Bearer (.+)$/)?.[1]
  billingRoutes(api,store,bearer,env)
  api.post(['/cancel','/admit','/tickets','/gate'],async(req,res)=>{
    res.set('Cache-Control','private, no-store')
    const {clubId,code,order}=req.body || {}
    const token=bearer(req)
    const actor=token && store.identity && await store.identity(token)
    if(!actor || !actor.user_id || typeof clubId!=='string' || !/^[a-z0-9-]{1,64}$/.test(clubId) ||
       (actor.role!=='admin' && actor.club_id!==clubId)) return res.sendStatus(403)
    if(req.path==='/gate') return res.json(await store.gate(clubId))
    if(req.path==='/admit'){
      if(typeof code!=='string' || !/^[0-9A-F]{24}$/.test(code)) return res.json({status:'invalid'})
      return res.json(await store.admit(clubId,code,actor.user_id))
    }
    if(typeof order!=='string' || !/^[a-f0-9-]{36}$/.test(order))return res.sendStatus(400)
    if(req.path==='/cancel'){
      const {revision,reason}=req.body
      if(!Number.isInteger(revision)||typeof reason!=='string'||reason.trim().length<3||reason.length>500)return res.sendStatus(400)
      const status=await store.cancel(order,clubId,actor.user_id,revision,reason.trim())
      return res.json({status})
    }
    const row=await store.find(order)
    if(!row?.txn || row.cancelled_at || row.club!==clubId || row.needs_review)return res.sendStatus(404)
    return res.json({...await store.tickets(row),date:row.visit_date||JSON.parse(row.details).date})
  })
  async function paused(club){
    if(!store.holds)return false
    return (await store.holds(club)).includes(club)
  }
  const pauseMessage='Novas reservas temporariamente indisponíveis para este clube.'
  api.post('/calendar',async(req,res)=>{
    const {clubId,start,end,admin,slots,action}=req.body || {}
    const validDay=d=>typeof d==='string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
      Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d
    const validRange=validDay(start)&&validDay(end)&&end>=start&&Date.parse(end)-Date.parse(start)<=365*86400000
    if(typeof clubId!=='string'|| !/^[a-z0-9-]{1,64}$/.test(clubId) || (!validRange && action!=='base'))
      return res.status(400).json({error:'Selecione um período de até 366 dias.'})
    if(admin || action) {
      const token=bearer(req)
      const actor=token && store.identity && await store.identity(token)
      if(!actor || (actor.role!=='admin' && actor.club_id!==clubId)) return res.sendStatus(403)
    }
    if(action){
      if(!['base','range'].includes(action) || (slots!==null && (!Number.isInteger(slots)||slots<0||slots>1000000)) ||
        (action==='base' ? slots===0 : start<nowBR())) return res.status(400).json({error:'Confira as datas e a lotação.'})
      await store.configure(clubId,slots,action==='base'?null:start,action==='base'?null:end)
      return res.json({ok:true})
    }
    if(!admin && await paused(clubId))return res.json({paused:true,days:[]})
    if(!store.calendar) return res.json({unlimited:true,days:[]})
    const rows=await store.calendar(clubId,start,end)
    const days=rows.map(row=>{
      const limit=row.override_slots ?? row.base
      const left=limit===null?null:Math.max(0,limit-row.paid-row.held)
      const info={day:row.day,blocked:limit===0,left}
      return admin?{...info,limit,custom:row.override_slots!==null,paid:row.paid,held:row.held}:info
    })
    return res.json({days,base:admin?rows[0]?.base:undefined})
  })
  api.post('/clubs', async (req,res)=>{
    const token = bearer(req)
    const actor = token && store.identity && await store.identity(token)
    const {id,club,archive} = req.body || {}
    if (!actor || (actor.role!=='admin' && (!id || actor.club_id!==id || archive))) return res.sendStatus(403)
    if (archive && id) return res.json(await store.saveClub(id,{active:false}))
    if (!club?.name?.trim() || !validRates(club.prices))
      return res.status(400).json({error:'Informe o nome e preços válidos com até duas casas decimais.'})
    const fields = ['name','location','imageUrl','contact','description','hours','prices']
    const data = Object.fromEntries(fields.filter(k=>club[k]!==undefined).map(k=>[k,club[k]]))
    return res.json(await store.saveClub(id,data))
  })
  api.get('/prices', async (req,res) => {
    const entries = await Promise.all(Object.keys(prices).map(async id=>[id,await catalog(id)]))
    res.set('Cache-Control','no-store').json(Object.fromEntries(entries))
  })
  api.use((req,res,next) => {
    res.set('Cache-Control','no-store')
    if (!req.body || !req.is('application/json')) return res.sendStatus(400)
    next()
  })
  api.post(['/bookings','/receiver','/prices'], async (req,res) => {
    const club = req.body.clubId
    if (typeof club !== 'string' || !/^[a-z0-9-]{1,64}$/.test(club)) return res.sendStatus(400)
    const token = bearer(req)
    if (!token) return res.sendStatus(403)
    if (store.identity) {
      const actor = await store.identity(token)
      if (!actor || (actor.role!=='admin' && actor.club_id!==club)) return res.sendStatus(403)
    } else {
      const name = (req.path === '/receiver' ? 'RECEIVER_TOKEN_' : 'BOOKINGS_TOKEN_')+club
      const expected = env[name+'_HASH'] || (env[name]?.length >= 32 && digest(env[name]))
      if (!expected || expected.length !== 64 || !timingSafeEqual(Buffer.from(digest(token)),Buffer.from(expected)))
        return res.sendStatus(403)
    }
    if (!await catalog(club)) return res.sendStatus(404)
    if (req.path === '/prices') {
      const values = req.body.prices
      const fields = Object.keys(prices['1'])
      if (!values || values.adult <= 0 || fields.some(k => !Number.isFinite(values[k]) ||
          values[k] < 0 || values[k] > 1000000 || Math.round(values[k]*100)/100 !== values[k]))
        return res.status(400).json({error:'Use um preço adulto positivo e valores com até duas casas decimais.'})
      const data = Object.fromEntries(fields.map(k=>[k,values[k]]))
      await store.setPrices(club,data)
      return res.json(data)
    }
    if (req.path === '/receiver') {
      if (req.body.handle !== undefined) {
        const handle = typeof req.body.handle === 'string' ? req.body.handle.trim().replace(/^\$/, '') : ''
        if (!/^[a-zA-Z0-9_-]{1,100}$/.test(handle)) return res.status(400).json({error:'Confira a InfiniteTag, sem espaços.'})
        await store.setReceiver(club,handle)
      }
      return res.json({handle:await store.receiver(club) || '', publicUrlReady:Boolean(origin)})
    }
    const rows = await store.bookings(club)
    res.json(rows.map(({id,details,amount}) => ({id, details:JSON.parse(details),amount})))
  })
  api.post('/checkout', async (req,res) => {
    const {body} = req
    const {clubId, date, quantities, attempt} = body
    const amount = await quote(body, catalog)
    if (!amount || amount !== body.amount || typeof attempt !== 'string' ||
        !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(attempt)) return res.status(400).json({error:'Confira os dados, os ingressos e os preços da reserva.'})
    if (amount < 100) return res.status(400).json({error:'O pagamento mínimo da InfinitePay é R$ 1,00, inclusive no Pix.'})
    if(await paused(clubId))return res.status(409).json({error:pauseMessage,capacity:true})
    const handle = await store.receiver(clubId)
    if (!handle)
      return res.status(503).json({error:'Pagamento online ainda não habilitado para este clube.'})
    if (!origin) return res.status(503).json({error:'O site ainda precisa de um endereço HTTPS para confirmar a reserva automaticamente.'})
    const details = JSON.stringify({date, quantities})
    const existing = await store.find(attempt)
    if (existing) {
      if (ownsOrder(req,existing) && existing.club === clubId && existing.handle === handle && existing.details === details && existing.amount === amount &&
          existing.url && !existing.cancelled_at && !existing.txn && existing.expires > Date.now()) return res.json({url:existing.url})
      return res.status(409).json({error:'Pedido em processamento ou encerrado. Confira sua reserva antes de tentar novamente.'})
    }
    const expires = (store.calendar || key(clubId)) ? Date.now()+600000 : Number.MAX_SAFE_INTEGER
    const token = randomBytes(32).toString('hex')
    await store.insert({id:attempt,club:clubId,details,amount,expires,handle,receipt_hash:digest(token)})
    res.cookie('receipt_'+attempt,token,{httpOnly:true,secure:true,sameSite:'lax',path:'/api/infinitepay',maxAge:Math.min(365*86400000,Date.parse(date+'T23:59:59-03:00')-Date.now()+86400000)})
    const link = await provider(clubId,'links',{
      handle,
      order_nsu:attempt, items:[{description:'Day Use • Clube '+clubId+' • '+date,quantity:1,price:amount}],
      redirect_url:origin+'/', webhook_url:origin+'/api/infinitepay/webhook',
      options:key(clubId) ? {require_delivery_address:false,payment_methods_enabled:["credit_card","pix"],single_payment:true,valid_until:new Date(expires).toISOString()} : undefined
    })
    const url = new URL(link.url)
    if (url.protocol !== 'https:' || url.username || url.password ||
        !/(^|\.)infinitepay\.(io|com\.br)$/.test(url.hostname)) throw Error('Invalid link')
    await store.link(attempt,url.href)
    res.json({url:url.href})
  })
  api.post(['/webhook','/status'], async (req,res) => {
    const webhook = req.path === '/webhook'
    const {order_nsu:id, transaction_nsu:txn, invoice_slug, slug = invoice_slug} = req.body
    const row = validText(id) && await store.find(id)
    if (!row) return res.sendStatus(404)
    if (!webhook && !ownsOrder(req,row)) return res.sendStatus(403)
    if (!row.txn && validText(txn) && validText(slug)) {
      const check = await provider(row.club,'payment_check',{handle:row.handle || undefined,order_nsu:id,transaction_nsu:txn,slug})
      if (check.paid === true && check.success === true) {
        if (check.amount !== row.amount || (check.order_nsu && check.order_nsu !== id) ||
            (check.transaction_nsu && check.transaction_nsu !== txn) ||
            (check.slug && check.slug !== slug) || (check.invoice_slug && check.invoice_slug !== slug) ||
            (check.handle && check.handle !== row.handle)) return res.sendStatus(409)
        await store.confirm(row,txn)
      }
    }
    const saved = await store.find(id)
    if (webhook && saved.txn) return res.json({success:true})
    if (!webhook && saved.cancelled_at) return res.json({status:'cancelled'})
    if (saved.txn && saved.needs_review) return res.json({status:'review'})
    if (saved.txn) return res.json({...(store.tickets ? await store.tickets(saved) : {}),status:'paid',id,clubId:saved.club,date:saved.visit_date || JSON.parse(saved.details).date,amount:saved.amount})
    res.status(webhook ? 503 : 200).json({status:Date.now()>saved.expires?'expired':'pending'})
  })
  api.use((err,req,res,next) => {
    if(['/admit','/gate','/tickets'].includes(req.path)) return res.status(503).json({error:'Não foi possível consultar os ingressos.'})
    const message={RESERVATIONS_PAUSED:pauseMessage,DAY_BLOCKED:'Data bloqueada pelo clube.',DAY_FULL:'Não há vagas suficientes para esta data.',
      CAPACITY_IN_USE:'O limite é menor que o número de vagas já ocupadas ou em pagamento.',
      INVALID_RANGE:'Confira as datas escolhidas.',INVALID_CAPACITY:'Limite inválido.'}[err.message]
    if(typeof message==='string') return res.status(409).json({error:message,capacity:true})
    res.status(err.status === 400 ? 400 : 502).json({error:'Não foi possível consultar a InfinitePay. Verifique o pagamento antes de tentar novamente.'})
  })
  return api
}
