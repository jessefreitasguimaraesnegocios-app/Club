import {timingSafeEqual} from 'node:crypto'
import {configuredStore} from '../supabase-store.mjs'
import {dispatch} from '../notices.mjs'

export const config={maxDuration:60}
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store')
  const secret=process.env.CRON_SECRET
  const expected=Buffer.from('Bearer '+secret)
  const auth=Buffer.from(req.headers.authorization||'')
  if(req.method!=='POST'||!secret||auth.length!==expected.length||!timingSafeEqual(auth,expected))
    return res.status(403).end()
  try{
    const result=await dispatch(configuredStore(process.env),process.env)
    return res.status(200).json(result)
  }catch{return res.status(503).end()}
}
