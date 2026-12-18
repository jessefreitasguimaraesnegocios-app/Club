import React,{useState} from 'react'
import {ChevronLeft,ChevronRight} from 'lucide-react'
import {useApp} from '../App'
import {localDay,brDate} from '../finance.mjs'
import {adminPost} from '../auth'
import {useCalendar} from '../calendar'

export default function Capacity(){
  const {clubs,currentUser}=useApp()
  const [choice,choose]=useState('')
  const available=clubs.filter(c=>currentUser?.role==='admin'||c.id===currentUser?.managedClubId)
  const id=available.find(c=>c.id===choice)?.id || available[0]?.id
  return <div className="admin-width management">
    <header className="admin-heading"><h1>Lotação diária</h1>
      <select aria-label="Clube" value={id||''} onChange={e=>choose(e.target.value)}>
        {available.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </header>
    {id ? <div key={id}><Schedule club={id}/></div> : <p>Nenhum clube ativo.</p>}
  </div>
}

function Schedule({club}:{club:string}){
  const today=localDay()
  const [month,show]=useState(new Date(today.slice(0,7)+'-01T12:00:00'))
  const [start,select]=useState(today)
  const [end,until]=useState(today)
  const [mode,change]=useState('limit')
  const [base,setBase]=useState<string|null>(null)
  const [slots,setSlots]=useState('')
  const [notice,say]=useState('')
  const [saving,busy]=useState(false)
  const {lastSync}=useApp()
  const cal=useCalendar(club,month,true)
  React.useEffect(()=>{cal.refresh()},[lastSync])
  const picked=cal.days.find(d=>d.day===start)
  function pick(day:string){
    select(day);until(day);say('');setSlots('')
    change(cal.days.find(d=>d.day===day)?.blocked?'reset':'limit')
    if(day)show(new Date(day.slice(0,7)+'-01T12:00:00'))
  }
  function turn(by:number){
    const next=new Date(month.getFullYear(),month.getMonth()+by,1)
    const prefix=[next.getFullYear(),String(next.getMonth()+1).padStart(2,'0')].join('-')
    pick(prefix===today.slice(0,7)?today:prefix+'-01')
  }
  async function save(action:'base'|'range'){
    const value=action==='base' ? (base ?? cal.base?.toString() ?? '') : slots
    const limit=action==='range' && mode==='close'?0:action==='range'&&mode==='reset'?null:value?Number(value):null
    if(!cal.ready || saving) return
    if(action==='range'){
      const operation=mode==='close'?'Bloquear':mode==='reset'?'Restaurar o padrão para':'Aplicar o limite de '+limit+' pessoas a'
      if(!confirm(operation+' '+brDate(start)+(start===end?'':' até '+brDate(end))+'? As exceções anteriores desse período serão substituídas.'))return
    }
    busy(true);say('')
    try{
      await adminPost('calendar',{clubId:club,action,slots:limit,start,end})
      cal.refresh()
      if(action==='base')setBase(null)
      say(action==='base'?'Lotação padrão salva.':'Calendário atualizado.')
    }catch(e){say(e instanceof Error?e.message:'Erro ao atualizar o calendário.')}
    finally{busy(false)}
  }
  return <>
    <form className="sheet flex gap-4 flex-wrap items-end mb-5" onSubmit={e=>{e.preventDefault();save('base')}}>
      <div className="grow"><h2>Capacidade padrão por dia</h2>
        <p className="text-sm text-slate-600 mt-1">Em branco, as vendas ficam sem limite. Datas personalizadas mantêm sua regra.</p></div>
      <input type="number" min="1" max="1000000" aria-label="Capacidade padrão" placeholder="Sem limite" value={base??cal.base??''} onChange={e=>setBase(e.target.value)} className="w-40"/>
      <button className="bg-teal-700 text-white rounded-xl px-5 py-3 disabled:opacity-50" disabled={saving||!cal.ready}>Salvar padrão</button>
    </form>
    <p role="status" className="text-teal-900 font-semibold mb-3">{notice}</p>
    <div className="chart-grid">
      <section className="sheet">
        <div className="flex justify-between items-center mb-4">
          <button disabled={month.toISOString().slice(0,7)<=today.slice(0,7)} className="disabled:opacity-25" onClick={()=>turn(-1)} aria-label="Mês anterior"><ChevronLeft/></button>
          <h2 className="capitalize">{month.toLocaleDateString('pt-BR',{month:'long',year:'numeric'})}</h2>
          <button onClick={()=>turn(1)} aria-label="Próximo mês"><ChevronRight/></button>
        </div>
        {cal.failed?<button onClick={cal.refresh}>Erro ao consultar. Tentar novamente</button>:!cal.ready?<p>Consultando vagas…</p>:
        <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center">
          {['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map(d=><small key={d}>{d}</small>)}
          {cal.days.map((d,i)=><button type="button" key={d.day} style={i===0?{gridColumnStart:month.getDay()+1}:undefined}
            onClick={()=>pick(d.day)} disabled={d.day<today} aria-pressed={d.day>=start&&d.day<=end}
            title={d.blocked?'Bloqueado':d.left===null?'Sem limite':d.left+' vagas disponíveis'}
            className={'py-3 rounded-lg text-sm font-semibold disabled:opacity-30 aria-pressed:ring-2 aria-pressed:ring-orange-500 '+(d.blocked?'bg-red-50 text-red-800':d.left===0?'bg-amber-100 text-amber-900':'bg-teal-50 text-teal-900')}>
            {Number(d.day.slice(-2))}{d.custom?'*':''}<span className="block text-xs mt-1">{d.blocked?'×':d.left??'∞'}</span>
          </button>)}
        </div>}
        <p className="explanation">Vagas livres por dia · ∞ sem limite · × bloqueado · * regra especial</p>
        {picked && <p className="text-sm">{brDate(start)} · {picked.paid} confirmados · {picked.held} em pagamento · {picked.blocked?'Bloqueado':picked.limit===null?'Sem limite':'Limite de '+picked.limit}</p>}
      </section>
      <form className="sheet space-y-4" onSubmit={e=>{e.preventDefault();save('range')}}>
        <h2>Ajustar datas</h2>
        <label className="block">De<input required type="date" min={today} value={start} className="block w-full mt-1" onChange={e=>pick(e.target.value)}/></label>
        <label className="block">Até<input required type="date" min={start} value={end} className="block w-full mt-1" onChange={e=>until(e.target.value)}/></label>
        <select aria-label="Regra do período" className="w-full" value={mode} onChange={e=>change(e.target.value)}>
          <option value="limit">Definir limite específico</option><option value="close">Bloquear novas reservas</option><option value="reset">Restaurar padrão</option>
        </select>
        {mode==='limit'&&<input type="number" min="1" max="1000000" required aria-label="Limite específico" placeholder="Pessoas por dia" className="w-full" value={slots} onChange={e=>setSlots(e.target.value)}/>}
        <p className="text-sm text-slate-600">As reservas já pagas e os pagamentos em andamento serão respeitados.</p>
        <button className="w-full bg-teal-700 text-white rounded-xl py-3 font-semibold disabled:opacity-50" disabled={saving||!cal.ready}>Aplicar às datas</button>
      </form>
    </div>
  </>
}
