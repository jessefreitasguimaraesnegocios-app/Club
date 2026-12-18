// Run only with trusted production credentials. No secrets or customer data in output.
import {createClient} from '@supabase/supabase-js'
import {list} from '@vercel/blob'
import {blobStore} from '../blob-store.mjs'
import {INITIAL_CLUBS} from '../mockData.ts'

const env=process.env
for(const key of ['VITE_SUPABASE_URL','SUPABASE_SECRET_KEY','BLOB_READ_WRITE_TOKEN','CLUB_PROJECT_REF']){
  if(!env[key]) throw Error('Variável ausente: '+key)
}
if (env.VITE_SUPABASE_URL!=='https://'+env.CLUB_PROJECT_REF+'.supabase.co') throw Error('Destino divergente')
const db=createClient(env.VITE_SUPABASE_URL,env.SUPABASE_SECRET_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
const old=blobStore()
async function checked(query){
  const {data,error}=await query
  if(error) throw Error('Falha no Supabase: '+error.code)
  return data
}
for(const club of INITIAL_CLUBS){
  const handle=await old.receiver(club.id)
  if(!handle) throw Error('Recebedor ausente para clube '+club.id)
  const prices=await old.catalog(club.id) ?? club.prices
  await checked(db.from('clubs').upsert({...club,prices},{ignoreDuplicates:true}))
  await checked(db.from('receivers').upsert({club:club.id,handle},{onConflict:'club',ignoreDuplicates:true}))
  const stored=await checked(db.from('receivers').select('handle').eq('club',club.id).single())
  if(stored.handle!==handle) throw Error('Confira o recebedor do clube '+club.id)
}
let cursor, orders=0, confirmed=0
do {
  const page=await list({prefix:'orders/',cursor,limit:100})
  for(const {pathname} of page.blobs){
    const id=pathname.slice('orders/'.length,-5)
    const row=await old.find(id)
    if(!row || row.id!==id) throw Error('Pedido de origem inconsistente')
    await checked(db.from('bookings').upsert({...row,details:JSON.parse(row.details)},{ignoreDuplicates:true}))
    if(row.txn){
      await checked(db.from('bookings').update({txn:row.txn,paid_at:row.paid_at}).eq('id',id).is('txn',null))
      confirmed++
    }
    const saved=await checked(db.from('bookings').select('club,amount,txn').eq('id',id).single())
    if(saved.club!==row.club || saved.amount!==row.amount || (row.txn && saved.txn!==row.txn))
      throw Error('Divergência na conferência de pedidos')
    orders++
  }
  cursor=page.cursor
}while(cursor)
console.log({orders,confirmed})
