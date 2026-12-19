import test from 'node:test'
import assert from 'node:assert/strict'
import {reportCsv,reportRows,summarize,localDay,bookingModel} from './finance.mjs'
test('faturamento por data de pagamento em Brasília, sem pendências e sem somar motos aos visitantes',()=>{
  const paidAt=Date.parse('2026-12-17T01:00:00Z')
  assert.equal(localDay(paidAt),'2026-12-16')
  const first={status:'paid',paidAt,amount:100,clubId:'1',date:'2027-01-03',quantities:{adult:1,moto:1}}
  const rows=[first,{...first,clubId:'2',amount:399},{...first,status:'pending'},{...first,status:'expired'},
    {...first,paidAt:paidAt+86400000}]
  const stats=summarize(rows,'2026-12-10','2026-12-16')
  assert.deepEqual([stats.total,stats.average,stats.adults,stats.count],[499,250,2,2])
  assert.equal(stats.days.length,7)
  assert.equal(stats.days.at(-1).amount,499)
  assert.deepEqual(stats.clubs.map(c=>c.amount),[399,100])
  assert.equal(summarize([],'2026-12-16','2026-12-16').average,0)
})
test('reagendamento preserva data original e pagamento',()=>{
  const row={details:{date:'2026-01-01'},visit_date:'2026-02-01',expires:1}
  assert.equal(bookingModel(row,[]).status,'expired')
  const b=bookingModel({...row,paid_at:2},[])
  assert.equal(b.status,'paid')
  assert.equal(b.originalDate,'2026-01-01')
  assert.equal(b.date,'2026-02-01')
})

test('cancelamento mantém o bruto, sai da lotação e aparece no CSV por período',()=>{
  const day='2026-12-18'
  const row=bookingModel({club:'1',details:{date:'2027-01-01',quantities:{adult:2}},amount:1200,
    paid_at:Date.parse(day+'T14:00Z'),created_at:day+'T13:00Z',cancelled_at:day+'T15:00Z',
    cancellation_reason:'=teste',needs_review:true},[])
  assert.equal(row.status,'cancelled')
  assert.equal(row.review,false)
  const stats=summarize([row],day,day)
  assert.equal(stats.total,1200)
  assert.equal(stats.adults,0)
  assert.equal(reportRows([row],'1','visit',day,day,'').length,0)
  assert.equal(reportRows([row],'1','cancelledAt',day,day,'cancelled').length,1)
  assert.equal(reportRows([row],'2','paidAt',day,day,'').length,0)
  assert.match(reportCsv([row],{cancelled:'Cancelada'}),/"'=teste"/)
})
