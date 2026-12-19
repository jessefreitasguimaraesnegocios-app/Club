import React from 'react'
import {NavLink,useLocation} from 'react-router-dom'
import {RefreshCw} from 'lucide-react'
import {useApp} from '../App'
import '../admin.css'

export default function AdminNav(){
  const {refresh,lastSync,loading}=useApp()
  const location=useLocation()
  if(!location.pathname.startsWith('/admin/')) return null
  return <div className="admin-strip"><div className="admin-width flex items-center justify-between gap-2">
    <nav aria-label="Administração" className="flex flex-wrap gap-x-3 lg:gap-x-7 whitespace-nowrap">
      <NavLink to="/admin/dashboard">Visão geral</NavLink>
      <NavLink to="/admin/bookings">Reservas</NavLink>
      <NavLink to="/admin/capacity">Lotação</NavLink>
      <NavLink to="/admin/gate">Portaria</NavLink>
      <NavLink to="/admin/reports">Relatórios</NavLink>
      <NavLink to="/admin/billing">Mensalidades</NavLink>
      <NavLink to="/admin/clubs">Clubes</NavLink>
    </nav>
    <button aria-label="Atualizar dados" disabled={loading} onClick={()=>refresh()} className="flex shrink-0 gap-2 items-center text-sm">
      <RefreshCw size={16} className={loading?'animate-spin':''}/>
      <span className="hidden sm:inline">{lastSync?'Atualizado às '+new Date(lastSync).toLocaleTimeString('pt-BR'):'Atualizar'}</span>
    </button>
  </div></div>
}
