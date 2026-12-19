import React, { useEffect, useState } from 'react';
import {Tickets, type TicketData} from '../components/Tickets';

export default function Receipt() {
  const [round, retry] = useState(0);
  const [message, setMessage] = useState('Consultando pagamento…');
  const [receipt, setReceipt] = useState<TicketData & {amount:number}>();
  const params = new URLSearchParams(location.search);
  const order = params.get('order_nsu');
  useEffect(() => {
    let active = true;
    let timer: number;
    async function check(n: number) {
      try {
        const response = await fetch('/api/infinitepay/status', {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({order_nsu: order, slug: params.get('slug') || params.get('invoice_slug'),
            transaction_nsu: params.get('transaction_nsu')})
        });
        if (response.status === 403 && active) {
          setMessage('Abra o recibo no navegador usado na compra ou consulte o clube com o código da reserva.');
          return;
        }
        if (!response.ok) throw Error();
        const result = await response.json();
        if (!active) return;
        if (result.status === 'paid') {
          setReceipt(result);
          return;
        }
        if (result.status === 'cancelled') return setMessage('Reserva cancelada. Não pague este link. Se já pagou, consulte o clube sobre o estorno.')
        if (result.status === 'review') return setMessage('Pagamento recebido após o vencimento. A vaga precisa de confirmação pelo clube. Guarde o código e não pague novamente.');
        if (result.status === 'expired') return setMessage('Link expirado. Se houve débito, consulte o clube antes de pagar novamente.');
        setMessage('Aguardando confirmação da InfinitePay. Não repita o pagamento.');
        if (n < 6) timer = window.setTimeout(() => check(n+1), 5000);
      } catch {
        if (active) setMessage('Não foi possível confirmar. Consulte novamente antes de refazer o pagamento.');
      }
    }
    check(0);
    return () => { active = false; clearTimeout(timer); };
  }, [round,order]);
  return <main className="min-h-screen grid place-items-center bg-teal-950 p-5">
    <section className="w-full max-w-md rounded-3xl bg-white p-8 text-center space-y-5">
      <p className="font-bold text-teal-700">Clube Reserve • InfinitePay</p>
      <h1 aria-live="polite" className="text-2xl font-bold">{receipt ? 'Reserva confirmada!' : message}</h1>
      {receipt ? <p>{receipt.clubName} • {receipt.date.split('-').reverse().join('/')} • {(receipt.amount/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</p>
        : <button className="bg-teal-700 text-white px-5 py-3 rounded-xl" onClick={()=>retry(round+1)}>Consultar novamente</button>}
      {receipt?.tickets?.length ? <Tickets data={receipt}/> : receipt && <p>Consulte o clube com o código abaixo para obter seus ingressos.</p>}
      <p className="break-all text-sm">Guarde o código da reserva<br/>{order}</p>
      <a className="block underline" href="/">Voltar ao início</a>
    </section>
  </main>;
}
