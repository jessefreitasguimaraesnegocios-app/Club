const zone = 'America/Sao_Paulo'
const calendar = new Intl.DateTimeFormat('sv-SE',{timeZone:zone})
export const localDay = (value=Date.now()) => calendar.format(new Date(value))
export const shiftDay = (iso,days) => new Date(Date.parse(iso+'T12:00:00Z')+days*86400000).toISOString().slice(0,10)
export const brDate = iso => iso.split('-').reverse().join('/')
export const money = cents => (cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
export const timestamp = value => new Date(value).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:zone})

export function bookingModel(row,clubs,now=Date.now()) {
  const date=row.visit_date || row.details.date
  const expired = row.expires<=now || date<localDay(now)
  return {
    id:row.id,clubId:row.club,clubName:clubs.find(c=>c.id===row.club)?.name || 'Clube arquivado',
    date, originalDate:row.details.date, quantities:row.details.quantities,
    paidAt:row.paid_at, createdAt:row.created_at, amount:row.amount,
    cancelledAt:row.cancelled_at,cancelledBy:row.cancelled_by,reason:row.cancellation_reason,
    status:row.cancelled_at ? 'cancelled' : row.paid_at ? 'paid' : expired ? 'expired' : 'pending',
    review:!row.cancelled_at && !!row.needs_review,revision:row.revision, note:row.internal_note, changes:row.changes
  }
}

export function summarize(rows,start,end) {
  const daily=new Map()
  for(let day=start;day<=end;day=shiftDay(day,1)) daily.set(day,0)
  const byClub=new Map()
  let total=0,count=0,adults=0
  for(const row of rows) {
    if(row.status!=='paid' && !(row.status==='cancelled' && row.paidAt)) continue
    const day=localDay(row.paidAt)
    if(!daily.has(day)) continue
    total+=row.amount
    count++
    if(row.status==='paid' && !row.review) adults+=row.quantities.adult
    daily.set(day,daily.get(day)+row.amount)
    const club=byClub.get(row.clubId) || {name:row.clubName,amount:0,id:row.clubId}
    club.amount+=row.amount
    byClub.set(row.clubId,club)
  }
  return {total,count,adults,average:count?Math.round(total/count):0,
    days:Array.from(daily,([day,amount])=>({day,amount})),
    clubs:[...byClub.values()].sort((a,b)=>b.amount-a.amount)}
}

export function reportRows(bookings,club,basis,start,end,status){
  const day=b=>basis==='visit'?b.date:b[basis]?localDay(b[basis]):''
  return bookings.filter(b=>(!club||b.clubId===club) && (!status||status===(b.review?'review':b.status))
    && day(b)>=start && day(b)<=end).sort((a,b)=>day(b).localeCompare(day(a)))
}

export function reportCsv(rows,labels){
  const cell=value=>{
    const str=String(value??'')
    return '"'+(/^[\s]*[=+@-]/.test(str)?"'":'')+str.replaceAll('"','""')+'"'
  }
  const header=['Reserva','Clube','Situação','Criação','Visita','Adultos','Motos','Valor (R$)','Pagamento','Recebido bruto (R$)','Cancelamento','Motivo','Responsável']
  return '\uFEFF'+[header,...rows.map(b=>[b.id,b.clubName,labels[b.review?'review':b.status],timestamp(b.createdAt),
    brDate(b.date),b.quantities.adult,b.quantities.moto||0,(b.amount/100).toFixed(2).replace('.',','),
    b.paidAt?timestamp(b.paidAt):'',((b.paidAt?b.amount:0)/100).toFixed(2).replace('.',','),
    b.cancelledAt?timestamp(b.cancelledAt):'',b.reason,b.cancelledBy])]
    .map(row=>row.map(cell).join(';')).join('\r\n')
}
