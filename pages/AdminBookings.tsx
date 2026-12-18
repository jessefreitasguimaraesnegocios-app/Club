import React from 'react';
import { useApp } from '../App';

export default function AdminBookings() {
  const {bookings} = useApp();
  return <section className="max-w-5xl mx-auto p-6">
    <h1 className="text-3xl font-bold mb-6">Reservas</h1>
    {!bookings.length && <p>Nenhuma reserva encontrada.</p>}
    {bookings.slice().reverse().map(b=><article key={b.id} className="bg-white border rounded-xl mb-3 p-5">
      <strong>{b.clubName} • {b.date.split('-').reverse().join('/')} • {b.status==='paid'?'Pago':'Pendente'}</strong>
      <p>{b.totalPrice.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})} • {b.timeSlot}</p>
      <p className="text-sm break-all text-slate-600">Código {b.id}</p>
    </article>)}
  </section>;
}
