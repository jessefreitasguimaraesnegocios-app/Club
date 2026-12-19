import NoticeSettings from '../components/NoticeSettings'
import React,{useEffect,useState} from 'react'
import {useApp} from '../App'
import {adminPost} from '../auth'
import {localDay,brDate,money,timestamp} from '../finance.mjs'
import {ClubSelect} from './AdminBookings'

type Plan={id:string,name:string,cents:number,signup_url?:string}
type Sub={id:string,club:string,starts:string,monthly_plans:Plan}
type Invoice=Plan & {club:string,due:string,covered_until:string,paid_at:string|null,received_cents?:number,txn?:string,confirmed_at?:string,confirmed_by?:string}
type Data={plans:Plan[],subscriptions:Sub[],invoices:Invoice[]}
const primary='rounded-xl bg-teal-700 text-white font-semibold px-4 py-3 disabled:opacity-50'
const describe=(p:Plan)=>p.name+' · '+money(p.cents)+' / mês'

export default function Billing(){
  const {clubs,currentUser,lastSync,refresh:syncPanel}=useApp()
  const admin=currentUser?.role==='admin'
  const [choice,choose]=useState('')
  const club=admin?choice:currentUser?.managedClubId
  const [data,set]=useState<Data>()
  const [busy,lock]=useState(false)
  const [message,say]=useState('')
  const [version,refresh]=useState(0)
  const today=localDay()
  const name=(id:string)=>clubs.find(c=>c.id===id)?.name||'Clube '+id
  useEffect(()=>{
    let active=true
    async function load(){
      try{
        const result=await adminPost('billing',{action:'list'})
        if(active)set(result)
      }catch{if(active){set(undefined);say('Falha ao consultar mensalidades. Atualize o painel.')}}
    }
    load()
    return ()=>{active=false}
  },[lastSync,version,currentUser?.id])
  async function run(action:string,body:object,success:string,form?:HTMLFormElement){
    if(busy)return
    lock(true);say('')
    try{
      const result=await adminPost('billing',{action,...body})
      form?.reset()
      say(success)
      if(action==='confirm')syncPanel()
      refresh(v=>v+1)
    }catch(e){say((e as Error).message)}
    finally{lock(false)}
  }
  const ready=data?.plans.filter(p=>p.signup_url)||[]
  const invoices=data?.invoices.filter(i=>!club||i.club===club)||[]
  const subscriptions=data?.subscriptions.filter(s=>!club||s.club===club)||[]
  const total=(list:Invoice[])=>money(list.reduce((n,i)=>n+(i.received_cents??i.cents),0))
  const late=(i:Invoice)=>!i.paid_at && i.due<today
  return <div className="admin-width management">
    <header className="admin-heading"><h1>Mensalidades</h1>
      <ClubSelect value={club||''} change={choose}/>
    </header>
    {message && <p role="status" className="p-4 mb-4 rounded-xl bg-orange-50 text-orange-950">{message}</p>}
    {!data ? !message && <p>Buscando mensalidades…</p> : <>
      <div className="summary-strip">
        <div><span>Total recebido</span><strong>{total(invoices.filter(i=>i.paid_at))}</strong></div>
        <div><span>Vence hoje</span><strong>{total(invoices.filter(i=>!i.paid_at&&i.due===today))}</strong></div>
        <div><span>Em atraso</span><strong>{total(invoices.filter(late))}</strong></div>
        <div><span>Planos vinculados</span><strong>{subscriptions.length}</strong></div>
      </div>
      <p className="explanation">Valores acumulados da plataforma. Os ingressos são contabilizados separadamente.</p>
      {admin && (club?<div key={club}><NoticeSettings club={club} name={name(club)} lastSync={lastSync}/></div>:
        <p className="sheet mb-5">Selecione um clube para configurar os avisos de cobrança por WhatsApp e e-mail.</p>)}
      {admin && <section className="sheet mb-5">
        <h2>Planos da plataforma</h2>
        <p className="explanation">Crie o plano mensal na conta da plataforma em Planos e Recorrências da InfinitePay. Confira o valor e cole o link de adesão. Para trocar o link, crie um novo plano.</p>
        {data.plans.map(p=><div key={p.id} className="flex flex-wrap justify-between gap-3 border-b py-3 break-all">
          <div className="min-w-0"><strong>{describe(p)}</strong>
            {p.signup_url?<a className="block text-teal-800 underline" target="_blank" rel="noopener noreferrer" href={p.signup_url}>Conferir plano na InfinitePay ↗</a>:
              <form className="flex flex-wrap items-end gap-2 mt-2" onSubmit={e=>{
                e.preventDefault()
                const url=String(new FormData(e.currentTarget).get('url')).trim()
                if(window.confirm('Conferiu a conta recebedora, o valor e a recorrência mensal de '+describe(p)+'?'))run('link',{plan:p.id,url},'Link do plano salvo.')
              }}>
                <label>Link de adesão da InfinitePay<input className="block mt-1 w-80" type="url" required name="url" placeholder="https://…"/></label>
                <button className={primary} disabled={busy}>Salvar link</button>
              </form>}
          </div>
          <button disabled={busy} className="text-red-800" onClick={()=>window.confirm('Arquivar este plano? Os vínculos existentes continuam sendo faturados.')&&run('archive',{plan:p.id},'Plano arquivado.')}>Arquivar</button>
        </div>)}
        <form className="flex flex-wrap items-end gap-3 mt-4" onSubmit={e=>{
          e.preventDefault()
          const f=new FormData(e.currentTarget)
          const cents=Math.round(Number(f.get('price'))*100)
          if(window.confirm('Criar plano de '+money(cents)+' por mês?'))
            run('create',{name:f.get('name'),cents},'Plano criado. Configure o link de adesão.',e.currentTarget)
        }}>
          <label>Nome do plano<input className="block mt-1" name="name" required minLength={2} maxLength={80}/></label>
          <label>Mensalidade (R$)<input className="block mt-1 w-36" name="price" type="number" min="0.01" max="1000000" step="0.01" required/></label>
          <button className={primary} disabled={busy}>Criar plano</button>
        </form>
      </section>}
      <section className="sheet mb-5">
        <h2>{admin?'Assinaturas dos clubes':'Meu plano'}</h2>
        {subscriptions.map(s=>{
          const bills=invoices.filter(i=>i.subscription===s.id)
          const paid=bills.find(i=>i.paid_at)
          const state=invoices.some(i=>i.club===s.club && late(i))?'Reservas suspensas':bills.some(i=>!i.paid_at)?'Aguardando pagamento':s.starts>today?'Agendada':'Em dia'
          return <div key={s.id} className="flex items-center flex-wrap gap-3 justify-between border-b py-4">
            <div className="break-words min-w-0"><b>{name(s.club)} · {state}</b>
              <p>{describe(s.monthly_plans)}</p><small>Início em {brDate(s.starts)}{paid?' · Último ciclo pago até '+brDate(paid.covered_until):''}</small>
            </div>
            {!paid && s.monthly_plans.signup_url && <div className="max-w-xs">
              <a className="text-teal-800 underline font-bold" href={s.monthly_plans.signup_url} target="_blank" rel="noopener noreferrer">Aderir na InfinitePay ↗</a>
              <p className="text-sm">Já assinou? Aguarde a baixa. Não faça uma segunda adesão.</p>
            </div>}
            {admin && <button disabled={busy} className="text-red-800" onClick={()=>window.confirm('Já cancelou a recorrência na InfinitePay? Encerrar o controle interno de '+name(s.club)+'? Esta ação não cancela a cobrança na InfinitePay.')&&run('stop',{clubId:s.club,id:s.id},'Controle interno encerrado. Confira o cancelamento na InfinitePay.')}>Encerrar vínculo local</button>}
          </div>
        })}
        {!subscriptions.length && <p className="mt-3">Nenhum plano vinculado.</p>}
        {admin && !club && <p className="mt-3">Selecione um clube no topo para vincular um plano.</p>}
        {admin && club && !subscriptions.length && !!ready.length && <form key={club} className="mt-4" onSubmit={e=>{
          e.preventDefault()
          const f=new FormData(e.currentTarget)
          const p=data.plans.find(x=>x.id===f.get('plan'))!
          if(window.confirm('Ativar para '+name(club)+' a partir de '+brDate(String(f.get('start')))+'? '+describe(p)))
            run('start',{clubId:club,plan:p.id,start:f.get('start')},'Plano vinculado.')
        }}>
          <div className="flex flex-wrap gap-3 items-end">
            <label>Plano<select name="plan" className="block mt-1" required>
              {ready.map(p=><option key={p.id} value={p.id}>{describe(p)}</option>)}
            </select></label>
            <label>Primeiro vencimento na InfinitePay<input className="block mt-1" name="start" type="date" defaultValue={today} min={today} required/></label>
            <button className={primary} disabled={busy}>Vincular plano</button>
          </div>
          <p className="mt-3">Use o vencimento combinado na InfinitePay. O vínculo cria apenas o controle interno. O clube precisa aderir pelo link uma única vez.</p>
        </form>}
      </section>
      <section className="sheet">
        <h2>Faturas</h2>
        <p className="explanation">Após o dia do vencimento, novas reservas ficam suspensas até a baixa de todas as mensalidades vencidas. O administrador confirma cada recebimento após conferir o extrato da InfinitePay.</p>
        {!invoices.length && <p>Nenhuma fatura emitida.</p>}
        {invoices.map(i=><div key={i.id} className="flex flex-wrap gap-4 justify-between items-center border-b py-4">
          <div className="min-w-0 break-words"><b>{name(i.club)} · {i.name}</b>
            <p>Vencimento em {brDate(i.due)} · Ciclo até {brDate(i.covered_until)}</p>
          </div>
          <strong>{money(i.received_cents??i.cents)}</strong>
          {i.paid_at?<div className="min-w-0 break-all text-teal-800">Paga em {brDate(localDay(i.paid_at))}
            {admin && i.confirmed_at && <small className="block">Ref. {i.txn} · Baixa em {timestamp(i.confirmed_at)} · {i.confirmed_by}</small>}
          </div>:<>
            <span className="text-orange-800">{late(i)?'Em atraso':'Aguardando pagamento'}</span>
            {admin && <details className="w-full">
              <summary className="cursor-pointer font-semibold text-teal-800">Dar baixa manual</summary>
              <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={e=>{
                e.preventDefault()
                const form=new FormData(e.currentTarget)
                const cents=Math.round(Number(form.get('amount'))*100)
                if(window.confirm('Confirma que recebeu '+money(cents)+' de '+name(i.club)+' pelo ciclo de '+brDate(i.due)+' na InfinitePay?'))
                  run('confirm',{id:i.id,clubId:i.club,cents,reference:form.get('ref'),day:form.get('day')},'Recebimento registrado.',e.currentTarget)
              }}>
                <label>Pagamento em<input className="block mt-1" name="day" type="date" required max={today} defaultValue={today}/></label>
                <label>Recebido (R$)<input className="block w-36 mt-1" type="number" min="0.01" max={i.cents/100} step="0.01" defaultValue={i.cents/100} required name="amount"/></label>
                <label>Referência da transação<input className="block mt-1" name="ref" minLength={4} maxLength={120} required/></label>
                <button className={primary} disabled={busy}>Confirmar recebimento</button>
              </form>
            </details>}
          </>}
        </div>)}
      </section>
    </>}
  </div>
}
