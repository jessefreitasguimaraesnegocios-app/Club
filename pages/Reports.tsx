import React,{useState} from 'react'
import {Download} from 'lucide-react'
import {useApp} from '../App'
import {BookingList,ClubSelect,labels} from './AdminBookings'
import {localDay,shiftDay,money,reportRows,reportCsv} from '../finance.mjs'
import type {Booking} from '../types'

export default function Reports(){
  const {bookings,currentUser,lastSync,loading}=useApp()
  const [club,select]=useState('')
  const [basis,group]=useState('createdAt')
  const [start,from]=useState(shiftDay(localDay(),-29))
  const [end,to]=useState(localDay())
  const [status,filter]=useState('')
  const [limit,show]=useState(30)
  const valid=start && end && start<=end
  const rows:Booking[]=valid?reportRows(bookings,currentUser?.managedClubId||club,basis,start,end,status):[]
  const cancelled=rows.filter(b=>b.cancelledAt)
  const gross=(list:Booking[])=>money(list.reduce((sum,b)=>sum+(b.paidAt?b.amount:0),0))
  const tickets=rows.reduce((sum,b)=>sum+(b.status==='paid'&&!b.review?b.quantities.adult:0),0)
  function download(){
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([reportCsv(rows,labels)],{type:'text/csv;charset=utf-8'}))
    link.download='reservas-'+start+'-'+end+'.csv'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  }
  return <div className="admin-width management">
    <header className="admin-heading"><h1>Relatórios</h1><ClubSelect value={club} change={select}/></header>
    <section className="sheet">
      <div className="flex flex-wrap gap-3 items-end" onChange={()=>show(30)}>
        <label>Data de<select aria-label="Data de" className="block mt-1" value={basis} onChange={e=>group(e.target.value)}>
          <option value="createdAt">Criação</option><option value="visit">Visita</option>
          <option value="paidAt">Pagamento</option><option value="cancelledAt">Cancelamento</option>
        </select></label>
        <label>De<input className="block mt-1" type="date" value={start} onChange={e=>from(e.target.value)}/></label>
        <label>Até<input className="block mt-1" type="date" value={end} onChange={e=>to(e.target.value)}/></label>
        <label>Situação<select className="block mt-1" value={status} onChange={e=>filter(e.target.value)}>
          <option value="">Todas</option>{Object.entries(labels).map(([id,name])=><option value={id} key={id}>{name}</option>)}
        </select></label>
        <button disabled={!lastSync||!rows.length||loading} onClick={download} className="flex gap-2 items-center rounded-xl bg-teal-700 p-3 text-white disabled:opacity-50"><Download size={18}/>Exportar CSV</button>
      </div>
      {!valid ? <p role="alert" className="mt-4 text-red-700">Confira o início e o fim do período.</p> :
       !lastSync ? <p className="mt-4">{loading?'Consultando reservas…':'Sem dados atualizados.'}</p> : <>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-6">
          {[['Reservas',rows.length],['Ingressos válidos',tickets],['Recebido bruto',gross(rows)],['Recebido em canceladas',gross(cancelled)]].map(([title,value])=>
            <div className="rounded-xl p-4 bg-slate-50" key={title}><p className="text-sm text-slate-600">{title}</p><strong className="text-xl">{value}</strong></div>)}
        </div>
        <p className="text-sm text-slate-600 my-5">{cancelled.length} cancelada(s). O bruto inclui pagamentos de reservas canceladas. Confira os estornos na InfinitePay.</p>
        <BookingList rows={rows.slice(0,limit)} empty="Nenhum registro para esses filtros."/>
        {rows.length>limit && <button className="pt-5 text-teal-700" onClick={()=>show(limit+30)}>Mostrar mais reservas</button>}
      </>}
    </section>
  </div>
}
