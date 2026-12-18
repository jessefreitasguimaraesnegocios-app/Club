import React,{useState} from 'react'
import {Link} from 'react-router-dom'
import {ArrowUpRight,CalendarDays} from 'lucide-react'
import {useApp} from '../App'
import {localDay,shiftDay,brDate,money,summarize} from '../finance.mjs'
import {ClubSelect,BookingList} from './AdminBookings'

export default function AdminDashboard(){
  const {bookings,currentUser,lastSync,loading}=useApp()
  const [club,setClub]=useState(currentUser?.managedClubId || '')
  const [period,setPeriod]=useState(30)
  const [hover,inspect]=useState('')
  const today=localDay()
  const end=today, start=shiftDay(today,1-period)
  const rows=bookings.filter(b=>!club||b.clubId===club)
  const stats=summarize(rows,start,end)
  const paid=rows.filter(b=>b.status==='paid' && localDay(b.paidAt)>=start && localDay(b.paidAt)<=end)
    .sort((a,b)=>Number(b.paidAt)-Number(a.paidAt))
  const visits=rows.filter(b=>b.date===today && b.status==='paid' && !b.review)
  const pending=rows.filter(b=>b.status==='pending')
  const scale=Math.max(1,...stats.days.map(d=>d.amount))
  const point=stats.days.find(d=>d.day===hover) || stats.days.find(d=>d.amount===scale) || stats.days.at(-1)!
  const link='/admin/bookings?club='+club
  if(!lastSync) return <p className="admin-width p-8">{loading?'Carregando painel…':'Sem dados atualizados.'}</p>
  return <div className="admin-width management">
    <header className="admin-heading">
      <h1>Visão geral</h1>
      <div className="flex gap-3 flex-wrap">
        <ClubSelect value={club} change={setClub}/>
        <select aria-label="Período financeiro" value={period} onChange={e=>{setPeriod(Number(e.target.value));inspect('')}}>
          {[7,30,90].map(n=><option key={n} value={n}>Últimos {n} dias</option>)}
        </select>
      </div>
    </header>
    <section className="summary-strip">
      <div><span>Receita bruta</span><strong>{money(stats.total)}</strong></div>
      <div><span>Reservas pagas</span><strong>{stats.count}</strong></div>
      <div><span>Ticket médio</span><strong>{money(stats.average)}</strong></div>
      <div><span>Ingressos vendidos</span><strong>{stats.adults}</strong></div>
    </section>
    <p className="explanation">Pagamentos de {brDate(start)} a {brDate(end)} no horário de Brasília. Valores antes de taxas e estornos.</p>
    <div className="chart-grid">
      <section className="sheet">
        <h2>Receita diária</h2>
        <div className="flex items-center justify-between mt-3 text-sm" aria-live="polite">
          <span>{brDate(point.day)}</span><strong>{money(point.amount)}</strong>
        </div>
        <div className="daily-bars" role="group" aria-label="Receita por dia">
          {stats.days.map(({day,amount})=><button key={day}
            onPointerEnter={()=>inspect(day)} onFocus={()=>inspect(day)} onClick={()=>inspect(day)}
            aria-label={brDate(day)+' • '+money(amount)} aria-pressed={point.day===day}>
            <span style={{height:amount?Math.max(2,amount/scale*100)+'%':'2px',background:!amount?'#a4bbc0':point.day===day?'#eb701f':'#0c8179'}}/>
          </button>)}
        </div>
        <div className="flex justify-between text-xs mt-2 text-slate-500">
          {[0,.25,.5,.75,1].map(x=><span key={x}>{brDate(stats.days[Math.round(x*(period-1))].day).slice(0,5)}</span>)}
        </div>
      </section>
      <section className="sheet">
        <h2>Receita por clube</h2>
        {!stats.total && <p className="explanation">Nenhum pagamento no período selecionado.</p>}
        {stats.clubs.map(c=><div className="mt-5" key={c.id}>
          <div className="flex gap-2 justify-between text-sm"><span>{c.name}</span><b className="whitespace-nowrap">{money(c.amount)}</b></div>
          <div className="bg-slate-100 rounded-full h-2 mt-2"><div className="rounded-full bg-teal-600 h-full" style={{width:c.amount/stats.total*100+'%'}}/></div>
          <small>{(100*c.amount/stats.total).toLocaleString('pt-BR',{maximumFractionDigits:1})}% da receita</small>
        </div>)}
      </section>
    </div>
    {rows.some(b=>b.review) && <Link className="block my-4 p-4 bg-orange-50 text-orange-900 rounded-xl" to={link+'&status=review'}>Há pagamentos sem vaga confirmada. Conferir reservas →</Link>}
    <div className="action-band">
      <Link to={link+'&status=paid&date='+today}><CalendarDays size={19}/>Hoje · {visits.reduce((s,b)=>s+b.quantities.adult,0)} visitantes em {visits.length} reservas <ArrowUpRight size={16}/></Link>
      <Link to={link+'&status=pending'}>{pending.length} aguardando pagamento <ArrowUpRight size={16}/></Link>
    </div>
    <section className="sheet">
      <div className="flex items-center justify-between gap-3 mb-4"><h2>Últimos pagamentos</h2>
        <Link className="text-sm font-semibold text-teal-800" to={link}>Ver reservas →</Link></div>
      <BookingList rows={paid.slice(0,5)} empty="Nenhum pagamento neste período."/>
    </section>
  </div>
}
