import {AdminTickets} from '../components/Tickets';
import React,{useEffect,useRef,useState} from 'react'
import {useSearchParams} from 'react-router-dom'
import {ChevronRight,X,Copy,Search} from 'lucide-react'
import {useApp} from '../App'
import {supabase,adminPost} from '../auth'
import type {Booking} from '../types'
import {localDay,brDate,money,timestamp} from '../finance.mjs'

export const labels={cancelled:'Cancelada',paid:'Pago',pending:'Pendente',expired:'Vencido',review:'Revisar vaga'}

export function ClubSelect({value,change}:{value:string,change:(value:string)=>void}){
  const {clubs,currentUser,bookings}=useApp()
  const names=new Map<string,string>()
  clubs.forEach(c=>names.set(c.id,c.name))
  bookings.forEach(b=>names.set(b.clubId,b.clubName))
  if(currentUser?.role==='club_admin') return <strong className="self-center">{names.get(currentUser.managedClubId!)}</strong>
  return <select value={value} aria-label="Clube" onChange={e=>change(e.target.value)}>
    <option value="">Todos os clubes</option>
    {[...names].map(([id,name])=><option value={id} key={id}>{name}</option>)}
  </select>
}

function Details({item,close}:{item:Booking,close:()=>void}){
  const {refresh}=useApp()
  const dialog=useRef<HTMLDialogElement>(null)
  const [date,setDate]=useState(item.date)
  const [note,setNote]=useState(item.note)
  const [feedback,setFeedback]=useState('')
  const [saving,setSaving]=useState(false)
  const [confirming,confirm]=useState(false)
  const [reason,describe]=useState('')
  const [revision,setRevision]=useState(item.revision)
  const [saved,setSaved]=useState({date:item.date,note:item.note})
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close()},[])
  const changed=date!==saved.date || note!==saved.note
  async function cancel(e:React.FormEvent){
    e.preventDefault()
    if(saving || reason.trim().length<3)return
    setSaving(true)
    setFeedback('')
    try{
      const {status}=await adminPost('cancel',{clubId:item.clubId,order:item.id,revision,reason})
      if(status==='cancelled'){
        confirm(false)
        setFeedback('Reserva cancelada. Ingressos invalidados.')
      }else if(status==='admitted')setFeedback('Já houve entrada na portaria. O cancelamento foi bloqueado.')
      else setFeedback('A reserva mudou ou você perdeu o acesso. Reabra a reserva para conferir.')
      refresh()
    }catch{setFeedback('Não foi possível confirmar o cancelamento. Atualize as reservas para conferir.')}
    finally{setSaving(false)}
  }
  async function save(e:React.FormEvent){
    e.preventDefault()
    if(!supabase || !changed || saving) return
    if(date!==saved.date && !window.confirm('Reagendar a visita de '+brDate(saved.date)+' para '+brDate(date)+'? O pagamento será mantido.'))return
    setSaving(true)
    try{
      const {data,error}=await supabase.from('bookings')
        .update({visit_date:date===item.originalDate?null:date,internal_note:note})
        .eq('id',item.id).eq('revision',revision).select('revision').maybeSingle()
      if(error?.message==='ALREADY_ADMITTED'){setFeedback('A reserva já teve entrada registrada e não pode ser reagendada.');return}
      if(error?.message==='DAY_BLOCKED'||error?.message==='DAY_FULL') {setFeedback('Data bloqueada ou sem vagas suficientes. Escolha outra data.');return}
      if(error) throw error
      if(!data) {setFeedback('O registro mudou ou seu acesso foi revogado. Feche e abra a reserva novamente.');refresh();return}
      setRevision(data.revision)
      setSaved({date,note})
      setFeedback('Alterações salvas.')
      refresh()
    }catch{setFeedback('Não foi possível salvar. Confira a data e sua conexão.')}
    finally{setSaving(false)}
  }
  return <dialog aria-label="Detalhes da reserva" ref={dialog} className="booking-dialog" onCancel={e=>{e.preventDefault();if(!saving)close()}}>
    <div className="flex justify-between items-center"><h2>Detalhes da reserva</h2>
      <button aria-label="Fechar" onClick={close} disabled={saving}><X/></button></div>
    <p className="mt-4 font-semibold">{item.clubName}</p>
    <div className="flex gap-2 items-center text-xs mb-5 mt-1"><code className="break-all">{item.id}</code>
      <button aria-label="Copiar código" onClick={()=>navigator.clipboard.writeText(item.id).then(()=>setFeedback('Código copiado.')).catch(()=>setFeedback('Selecione o código para copiar.'))}><Copy size={15}/></button>
    </div>
    <div className="p-4 rounded-xl bg-slate-50 space-y-2">
      <div className="flex justify-between"><span className={'state '+item.status}>{labels[item.review?'review':item.status]}</span><b>{money(item.amount)}</b></div>
            {item.review && <p className="text-orange-800">Pagamento recebido sem vaga garantida. Reagende para uma data disponível.</p>}
      <div>Visita em {brDate(saved.date)}</div>
      <div>Adultos · {item.quantities.adult} &nbsp; Motos · {item.quantities.moto}</div>
      {item.paidAt && <p className="text-sm">Pagamento em {timestamp(item.paidAt)}</p>}
    </div>
    {item.status==='paid' && !item.review && <AdminTickets keyDate={item.date} order={item.id} clubId={item.clubId}/>}
    {item.status==='paid' && !confirming && <form className="grid gap-4 mt-5" onSubmit={save}>
      <label>Data da visita
        <input className="w-full mt-1" type="date" required min={date===saved.date?undefined:localDay()} value={date} onChange={e=>{setDate(e.target.value);setFeedback('')}}/>
      </label>
      <label>Observação interna
        <textarea maxLength={1000} rows={3} className="w-full mt-1" value={note} onChange={e=>{setNote(e.target.value);setFeedback('')}}/>
      </label>
      <button className="rounded-xl bg-teal-700 text-white font-semibold p-3 disabled:opacity-50" disabled={!changed||saving}>{saving?'Salvando…':'Salvar alterações'}</button>
    </form>}
    {item.cancelledAt ? <section className="mt-5 bg-red-50 text-red-950 p-4 rounded-xl">
      <strong>Cancelada em {timestamp(item.cancelledAt)}</strong>
      <p className="break-words my-2">{item.reason}</p>
      <small className="break-all">Responsável · {item.cancelledBy}</small>
      {item.paidAt && <p>Confira o estorno na InfinitePay.</p>}
    </section> : confirming ? <form onSubmit={cancel} className="mt-5 grid gap-3">
      <strong className="text-red-800">Cancelar a reserva inteira?</strong>
      <p>Esta ação é definitiva. As vagas serão liberadas e todos os ingressos perderão a validade. O estorno deve ser feito separadamente na InfinitePay.</p>
      {!item.paidAt && <p>Um link de pagamento já enviado ainda pode receber pagamentos. Confira o relatório de cancelamentos.</p>}
      <label>Motivo do cancelamento<textarea className="w-full mt-1" required minLength={3} maxLength={500} value={reason} onChange={e=>describe(e.target.value)}/></label>
      <button disabled={saving||reason.trim().length<3} className="rounded-xl bg-red-700 text-white p-3 disabled:opacity-50">Confirmar cancelamento</button>
      <button type="button" disabled={saving} onClick={()=>{confirm(false);setFeedback('')}}>Manter reserva</button>
    </form> : item.status!=='expired' && <button disabled={saving} className="mt-5 text-red-700 font-semibold" onClick={()=>{confirm(true);setFeedback('')}}>Cancelar reserva</button>}
    <p role="status" className="mt-3 text-sm">{feedback}</p>
    {!!item.changes.length && <div className="mt-4"><strong>Histórico</strong>
      {item.changes.slice().reverse().map((c,i)=><p key={i} className="py-2 border-b border-slate-100 text-sm">
        {timestamp(c.at)} · {c.from!==c.to && brDate(c.from)+' → '+brDate(c.to)} {c.noteChanged && 'Observação atualizada'}
      </p>)}
    </div>}
  </dialog>
}

export function BookingList({rows,empty}:{rows:Booking[],empty:string}){
  const {bookings}=useApp()
  const [id,select]=useState('')
  const current=bookings.find(b=>b.id===id)
  return <>
    {!rows.length && <p className="py-8 text-center text-slate-500">{empty}</p>}
    {rows.map(row=><button key={row.id} className="booking-row" onClick={()=>select(row.id)}>
      <span><b>{row.clubName}</b><small className="block">#{row.id.slice(0,8)} · {row.quantities.adult} adulto(s)</small></span>
      <span>Visita · {brDate(row.date)}<small className="block">{row.paidAt ? 'Pago em '+brDate(localDay(row.paidAt)) : 'Sem confirmação'}</small></span>
      <span className={'state '+row.status}>{labels[row.review?'review':row.status]}</span>
      <b>{money(row.amount)}</b><ChevronRight size={16}/>
    </button>)}
    {current && <Details item={current} close={()=>select('')}/>}
  </>
}

export default function AdminBookings(){
  const {bookings,currentUser,lastSync,loading}=useApp()
  const [params,setParams]=useSearchParams()
  const club=currentUser?.managedClubId || params.get('club') || ''
  const status=params.get('status') || ''
  const date=params.get('date') || ''
  const [search,setSearch]=useState('')
  const [limit,setLimit]=useState(30)
  function filter(key:string,value:string){
    const next=new URLSearchParams(params)
    if(value)next.set(key,value);else next.delete(key)
    setParams(next,{replace:true});setLimit(30)
  }
  const term=search.toLowerCase().replace(/^#/,'').trim()
  const rows=bookings.filter(b=>(!club||b.clubId===club)&&(!status||b.status===status||(status==='review'&&b.review))&&(!date||b.date===date)
    &&(b.id.includes(term)||b.clubName.toLowerCase().includes(term))).reverse()
  return <div className="admin-width management">
    <header className="admin-heading"><h1>Reservas</h1>
      <ClubSelect value={club} change={v=>filter('club',v)}/>
    </header>
    <section className="sheet">
      <div className="flex flex-wrap gap-3 items-end">
        <label className="grow">Código ou clube<div className="relative"><Search className="absolute left-3 top-4" size={16}/>
          <input className="w-full mt-1" style={{paddingLeft:36}} type="search" value={search} placeholder="Buscar reserva" onChange={e=>setSearch(e.target.value)}/></div></label>
        <label>Data da visita<input className="block mt-1" type="date" value={date} onChange={e=>filter('date',e.target.value)}/></label>
        <label>Situação<select className="block mt-1" value={status} onChange={e=>filter('status',e.target.value)}>
          <option value="">Todos</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}
        </select></label>
        <button className="text-sm text-teal-700 py-3" onClick={()=>{setSearch('');setParams({});setLimit(30)}}>Limpar filtros</button>
      </div>
      {!lastSync ? <p className="mt-6">{loading?'Buscando reservas…':'Sem dados atualizados.'}</p> : <>
        <p className="my-5 text-sm text-slate-500">{rows.length} registro(s) · {money(rows.reduce((n,b)=>n+(b.paidAt?b.amount:0),0))} em pagamentos confirmados</p>
        <BookingList rows={rows.slice(0,limit)} empty="Nenhuma reserva encontrada. Confira os filtros."/>
        {rows.length>limit && <button className="pt-5 text-teal-700" onClick={()=>setLimit(limit+30)}>Mostrar mais reservas</button>}
      </>}
    </section>
  </div>
}
