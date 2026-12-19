import { createClient } from '@supabase/supabase-js'

async function result(query) {
  const {data,error} = await query
  if (error) throw error
  return data
}

export function supabaseStore(env, legacy) {
  const db = createClient(env.VITE_SUPABASE_URL,env.SUPABASE_SECRET_KEY,{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
  })
  const one = (table,field,id) => result(db.from(table).select('*').eq(field,id).maybeSingle())
  const encode = row => ({...row,details:JSON.parse(row.details)})
  const decode = row => row && ({...row,details:JSON.stringify(row.details)})
  return {
    calendar:(club,start,end)=>result(db.rpc('club_calendar',{p_club:club,p_start:start,p_end:end})),
    configure:(club,slots,start,end)=>result(db.rpc('configure_capacity',{p_club:club,p_slots:slots,p_start:start,p_end:end})),
    cancel:(id,club,user,revision,reason)=>result(db.rpc('cancel_booking',{
      p_id:id,p_club:club,p_actor:user,p_revision:revision,p_reason:reason
    })),
    admit:(club,code,user)=>result(db.rpc('admit_ticket',{p_club:club,p_code:code,p_actor:user})),
    gate:club=>result(db.rpc('gate_summary',{p_club:club})),
    async tickets(row) {
      const [club,tickets]=await Promise.all([
        one('clubs','id',row.club),
        result(db.from('admission_tickets').select('ordinal,code,checked_at').eq('booking_id',row.id).order('ordinal'))
      ])
      return {clubName:club?.name,tickets}
    },
    async identity(token) {
      const {data:{user},error} = await db.auth.getUser(token)
      if (error || !user?.email_confirmed_at) return null
      return one('staff','user_id',user.id)
    },
    async saveClub(id,data) {
      const query = id ? db.from('clubs').update(data).eq('id',id).eq('active',true)
        : db.from('clubs').insert(data)
      return result(query.select().single())
    },
    async catalog(id) {
      const row = await one('clubs','id',id)
      return row?.active ? row.prices : null
    },
    setPrices:(id,prices)=>result(db.from('clubs').update({prices}).eq('id',id).select('id').single()),
    receiver:async club=>(await one('receivers','club',club))?.handle,
    setReceiver:(club,handle)=>result(db.from('receivers').upsert({club,handle})),
    insert:row=>result(db.from('bookings').insert(encode(row))),
    link:(id,url)=>result(db.from('bookings').update({url}).eq('id',id).select('id').single()),
    async find(id) {
      if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) return null
      const row = await one('bookings','id',id)
      if (row || !legacy) return decode(row)
      // A webhook can arrive for a link issued before the cutover.
      const old = await legacy.find(id)
      if (!old) return null
      await result(db.from('bookings').upsert(encode(old),{onConflict:'id',ignoreDuplicates:true}))
      return decode(await one('bookings','id',id))
    },
    async confirm(row,txn) {
      await result(db.from('bookings').update({txn,paid_at:Date.now()}).eq('id',row.id).is('txn',null))
    },
    async bookings(club) {
      const rows = await result(db.from('bookings').select('id,details,amount').eq('club',club)
        .is('cancelled_at',null).not('txn','is',null).order('paid_at',{ascending:false}))
      return rows.map(decode)
    }
  }
}

export function configuredStore(env,legacy) {
  if (!env.VITE_SUPABASE_URL && !env.SUPABASE_SECRET_KEY && !env.VITE_SUPABASE_PUBLISHABLE_KEY) return legacy
  if (!env.SUPABASE_SECRET_KEY || !env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_PUBLISHABLE_KEY)
    throw Error('Configuração incompleta do Supabase')
  return supabaseStore(env,legacy)
}
