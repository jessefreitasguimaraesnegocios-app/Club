import React,{useEffect,useState} from 'react'
import {adminPost} from '../auth'
import {brDate,timestamp} from '../finance.mjs'

const states={processing:'Em processamento',accepted:'Aceito pelo provedor',failed:'Recusado',uncertain:'Conferir no provedor',skipped:'Aviso dispensado'}
type Settings={email:string,whatsapp:string,channels:{email:boolean,whatsapp:boolean},
  history:{id:string,due:string,offset_days:number,created_at:string,state:keyof typeof states,channel:string}[]}

export default function NoticeSettings({club,name,lastSync}:{club:string,name:string,lastSync:number}){
  const [data,set]=useState<Settings>()
  const [message,say]=useState('')
  const [busy,lock]=useState(false)
  useEffect(()=>{
    if(busy)return
    let active=true
    adminPost('billing',{action:'contacts',clubId:club}).then(result=>{
      if(active)set(result)
    }).catch(()=>{if(active)say('Falha ao consultar os avisos. Atualize o painel.')})
    return ()=>{active=false}
  },[club,lastSync,busy])

  async function save(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault()
    const form=new FormData(e.currentTarget)
    lock(true);say('')
    try{
      const result=await adminPost('billing',{action:'saveContacts',clubId:club,
        email:form.get('email'),whatsapp:form.get('whatsapp'),authorized:form.has('authorized')})
      set(result);say('Contatos de cobrança salvos.')
    }catch(e){say((e as Error).message)}
    finally{lock(false)}
  }
  return <section className="sheet mb-5">
    <h2>Avisos de mensalidade · {name}</h2>
    <p className="explanation">Às 9h de Brasília, 3 dias antes, no vencimento e 1 e 7 dias após o vencimento. A baixa interrompe os avisos daquele ciclo.</p>
    {data && <>
      <div className="flex flex-wrap gap-3 mb-4">
        {(['whatsapp','email'] as const).map(c=><span key={c} className={'text-sm rounded-lg px-3 py-2 '+(data.channels[c]&&data[c]?'bg-teal-50 text-teal-900':'bg-orange-50 text-orange-950')}>
          {c==='email'?'E-mail':'WhatsApp'} · {!data.channels[c]?'Provedor não configurado':data[c]?'Ativo':'Sem contato'}
        </span>)}
      </div>
      <form onSubmit={save} key={data.email+'|'+data.whatsapp}>
        <div className="flex flex-wrap gap-3">
          <label className="grow">WhatsApp com DDI<input name="whatsapp" type="tel" className="block mt-1 w-full" defaultValue={data.whatsapp} placeholder="+55 31 99999-9999" maxLength={25}/></label>
          <label className="grow">E-mail financeiro<input name="email" className="block mt-1 w-full" type="email" maxLength={254} defaultValue={data.email}/></label>
        </div>
        <p className="my-2 text-sm">Para desativar um canal, apague o contato e salve.</p>
        <label className="flex gap-2 items-center mb-2"><input type="checkbox" name="authorized" className="accent-teal-700"/> Tenho autorização para enviar avisos de cobrança aos contatos informados.</label>
        <button className="rounded-xl bg-teal-700 text-white font-semibold px-4 py-3 disabled:opacity-50" disabled={busy}>Salvar avisos</button>
      </form>
      <details className="mt-4"><summary className="cursor-pointer font-semibold">Histórico de avisos</summary>
        {!data.history.length && <p className="mt-2">Nenhum envio registrado.</p>}
        {data.history.map(h=><div className="py-3 border-b text-sm" key={h.id}>
          <b>{h.channel==='email'?'E-mail':'WhatsApp'} · {states[h.state]}</b>
          <p>{timestamp(h.created_at)} · Vencimento em {brDate(h.due)}</p>
        </div>)}
      </details>
    </>}
    {message && <p className="mt-3" role="status">{message}</p>}
  </section>
}
