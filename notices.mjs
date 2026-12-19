import {brDate,money} from './finance.mjs'

export function channels(env){
  return {
    email:!!(env.RESEND_API_KEY && env.BILLING_EMAIL_FROM),
    whatsapp:!!(env.WHATSAPP_TOKEN && /^\d+$/.test(env.WHATSAPP_PHONE_ID||'') &&
      /^v\d+\.0$/.test(env.WHATSAPP_GRAPH_VERSION||'') && /^[a-z0-9_]+$/.test(env.WHATSAPP_TEMPLATE||''))
  }
}

export function contacts(body){
  if(typeof body.email!=='string'||typeof body.whatsapp!=='string')return null
  const email=body.email.trim()||null
  const whatsapp=body.whatsapp.replace(/[\s().-]/g,'').replace(/^\+/,'')||null
  if(email && (email.length>254||!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)))return null
  if(whatsapp && !/^[1-9]\d{9,14}$/.test(whatsapp))return null
  if((email||whatsapp)&&body.authorized!==true)return null
  return {email,whatsapp}
}

const phrases={'-3':'vence em 3 dias',0:'vence hoje',1:'venceu há 1 dia',7:'venceu há 7 dias'}
const clean=s=>s.replace(/\s+/g,' ').trim()
export async function deliver(row,id,env,request){
  const club=clean(row.club_name), plan=clean(row.plan_name)
  const when=phrases[row.offset_days],due=brDate(row.due),amount=money(row.cents).replace(/\s/g,' ')
  const email=row.channel==='email'
  const endpoint=email?'https://api.resend.com/emails':
    'https://graph.facebook.com/'+env.WHATSAPP_GRAPH_VERSION+'/'+env.WHATSAPP_PHONE_ID+'/messages'
  const body=email?{
    from:env.BILLING_EMAIL_FROM,to:[row.destination],subject:'Clube Reserve · Mensalidade '+when,
    text:['Olá, '+club+'!','A mensalidade do plano '+plan+' '+when+'.',
      'Vencimento em '+due+' · Valor do plano '+amount+'.',
      'Confira sua cobrança na InfinitePay. Se já pagou, aguarde a baixa manual e não pague novamente.',
      'Pendências vencidas suspendem novas reservas até a confirmação do pagamento.',
      'Consulte as mensalidades em https://club-pi.vercel.app/#/admin/billing'].join('\n\n')
  }:{
    messaging_product:'whatsapp',to:row.destination,type:'template',
    template:{name:env.WHATSAPP_TEMPLATE,language:{code:'pt_BR'},components:[
      {type:'body',parameters:[club,plan,when,due,amount].map(text=>({type:'text',text}))}
    ]}
  }
  const response=await request(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+(email?env.RESEND_API_KEY:env.WHATSAPP_TOKEN),
      ...(email?{'Idempotency-Key':'billing/'+id}:{})},body:JSON.stringify(body)})
  if(!response.ok)return {state:response.status>=500?'uncertain':'failed'}
  const data=await response.json()
  const ref=email?data.id:data.messages?.[0]?.id
  return ref?{state:'accepted',provider_id:ref}:{state:'uncertain'}
}

export async function dispatch(store,env,request=fetch){
  const available=Object.entries(channels(env)).filter(([,ok])=>ok).map(([key])=>key)
  if(!available.length)return {configured:false}
  const jobs=await store.claimNotices(available)
  const counts={claimed:jobs.length}
  // Claim once. Ambiguous provider responses require reconciliation before resending.
  for(let i=0;i<jobs.length;i+=5){
    await Promise.all(jobs.slice(i,i+5).map(async job=>{
      let result
      try{
        const row=await store.noticePayload(job.id)
        result=row?await deliver(row,job.id,env,request):{state:'skipped'}
      }catch{result={state:'uncertain'}}
      try{await store.finishNotice(job.id,result)}
      catch{result={state:'unrecorded'}}
      counts[result.state]=(counts[result.state]||0)+1
    }))
  }
  return counts
}
