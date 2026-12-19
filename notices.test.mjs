import test from 'node:test'
import assert from 'node:assert/strict'
import {contacts,dispatch} from './notices.mjs'
import handler from './api/billing-notices.js'
const env={WHATSAPP_GRAPH_VERSION:'v24.0',WHATSAPP_PHONE_ID:'123',WHATSAPP_TOKEN:'example',WHATSAPP_TEMPLATE:'mensalidade',
  RESEND_API_KEY:'example',BILLING_EMAIL_FROM:'clube@example.com'}
test('contatos privados exigem autorização, formato e permitem desativação',()=>{
  const input={email:'clube@example.com',whatsapp:'+55 (31) 99999-9999'}
  assert.equal(contacts(input),null)
  assert.equal(contacts({...input,authorized:true}).whatsapp,'5531999999999')
  assert.equal(contacts({...input,authorized:true,email:'x\ny'}),null)
  assert.deepEqual(contacts({email:'',whatsapp:''}),{email:null,whatsapp:null})
})
test('processamento independente, baixa antes do envio, respostas incertas e rejeitadas',async()=>{
  const sent=[],events=[]
  const store={
    claimNotices:async channels=>{assert.deepEqual(channels,['email','whatsapp']);return [1,2,3,4,5].map(id=>({id}))},
    noticePayload:async id=>id===3?null:{channel:id===2?'whatsapp':'email',destination:id===2?'5531999999999':'a@example.com',club_name:'Clube',plan_name:'Reserve Prime',offset_days:-3,cents:59999,due:'2026-12-22'},
    finishNotice:async(id,event)=>events.push([id,event.state])
  }
  const result=await dispatch(store,env,async(url,init)=>{
    const body=JSON.parse(init.body)
    sent.push(body)
    if(url.includes('facebook.com'))return Response.json({messages:[{id:'wa'}]})
    if(init.headers['Idempotency-Key']==='billing/4')throw Error()
    if(init.headers['Idempotency-Key']==='billing/5')return new Response('',{status:400})
    return Response.json({id:'email-id'})
  })
  assert.equal(sent.length,4)
  assert.equal(sent[1].template.components[0].parameters[2].text,'vence em 3 dias')
  assert.match(sent[0].text,/599,99/)
  assert.deepEqual(result,{claimed:5,accepted:2,skipped:1,uncertain:1,failed:1})
  assert.equal(events.length,5)
  assert.deepEqual(await dispatch(store,{}),{configured:false})
})
test('o endpoint do agendamento não aceita requisições anônimas',async()=>{
  let code
  await handler({headers:{},method:'POST'},{setHeader(){},status(n){code=n;return {end(){}}}})
  assert.equal(code,403)
})
