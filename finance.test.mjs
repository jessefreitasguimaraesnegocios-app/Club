import test from 'node:test'
import assert from 'node:assert/strict'
import {summarize,localDay,bookingModel} from './finance.mjs'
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
