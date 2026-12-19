import {channels,contacts} from './notices.mjs'
const uuid=value=>typeof value==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value)
const valid=value=>typeof value==='string' && value.length>0 && value.length<=200
const urlFor=value=>{
  if(typeof value!=='string'||!URL.canParse(value)||value.length>2048)return null
  const url=new URL(value)
  if(url.protocol!=='https:' || url.username || url.password || url.port || url.pathname==='/' ||
     !/(^|\.)infinitepay\.(io|com\.br)$/.test(url.hostname))return null
  return url.href
}

export function billingRoutes(api,store,bearer,env){
  api.post('/billing',async(req,res)=>{
    res.set('Cache-Control','private, no-store')
    const {action,clubId,plan,start,name,cents,url,id,reference,day}=req.body||{}
    const bad=message=>res.status(400).json({error:message})
    const denied=()=>res.sendStatus(403)
    try{
      const token=bearer(req)
      const actor=token && store.identity && await store.identity(token)
      const admin=actor?.role==='admin'
      if(!actor?.user_id || (!admin && (actor.role!=='club_admin'||!actor.club_id)))return denied()
      if(action==='holds')return res.json({clubs:await store.holds(admin?null:actor.club_id)})
      if(action==='list')return res.json(await store.billingList(admin?null:actor.club_id))
      if(!admin)return denied()
      if(['contacts','saveContacts'].includes(action) && valid(clubId) && /^[a-z0-9-]{1,64}$/.test(clubId)){
        if(action==='saveContacts'){
          const fields=contacts(req.body)
          if(!fields)return bad('Confira e-mail, WhatsApp com DDI e autorização.')
          await store.saveContacts({...fields,club:clubId,updated_by:actor.user_id,updated_at:new Date().toISOString()})
        }
        return res.json({...await store.noticeSettings(clubId),channels:channels(env)})
      }
      if(action==='confirm' && uuid(id) && valid(clubId)){
        if(!valid(reference)||!Number.isInteger(cents)||!valid(day)||!/^\d{4}-\d\d-\d\d$/.test(day))return bad('Confira os dados do pagamento.')
        const status=await store.confirmMembership({p_actor:actor.user_id,p_id:id,p_club:clubId,
          p_ref:reference.trim(),p_day:day,p_amount:cents})
        if(status!=='ok')return bad(status==='duplicate'?'Essa referência já foi utilizada.':
          status==='invalid'?'Confira a data, o valor e a referência. Só o primeiro ciclo aceita valor proporcional.':'Atualize o painel para conferir esta mensalidade.')
      }else if(action==='link' && uuid(plan)){
        const link=urlFor(url)
        if(!link)return bad('Use um link HTTPS do plano da InfinitePay.')
        if(!await store.linkPlan(plan,link,actor.user_id))return bad('Plano indisponível ou já configurado.')
      }else if(action==='create'){
        if(!valid(name)||name.trim().length<2||name.length>80||!Number.isInteger(cents)||cents<1||cents>100000000)
          return bad('Confira nome e valor.')
        await store.newPlan({name:name.trim(),cents,created_by:actor.user_id})
      }else if(action==='archive' && uuid(plan)){
        await store.archivePlan(plan)
      }else if(valid(clubId) && ((action==='stop'&&uuid(id)) ||
        (action==='start' && uuid(plan) && typeof start==='string' && /^\d{4}-\d\d-\d\d$/.test(start)))){
        const result=await store.subscription({p_actor:actor.user_id,p_club:clubId,
          p_plan:action==='start'?plan:null,p_start:action==='start'?start:null,p_stop:action==='stop'?id:null})
        if(result!=='ok')return bad(result==='overlap'?'Escolha hoje ou uma data futura após o último ciclo faturado.':'Clube ou plano indisponível. Atualize a página.')
      }else return bad('Operação inválida.')
      return res.json({success:true})
    }catch{
      return res.status(503).json({error:'Não foi possível concluir. Atualize as mensalidades para conferir.'})
    }
  })
}
