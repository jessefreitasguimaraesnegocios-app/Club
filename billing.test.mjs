import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
import express from 'express'
import {payments} from './payments.mjs'

const id='22222222-2222-4222-8222-222222222222'
const actor='11111111-1111-4111-8111-111111111111'
test('mensalidades: escopo, vencimentos, renovação sem duplicidade, encerramento e histórico',async t=>{
  const pg=new PGlite()
  t.after(()=>pg.close())
  await pg.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;`)
  await pg.exec(await readFile('supabase/migrations/20261218174238_club_auth.sql','utf8'))
  for(const file of ['20261218183117_reservation_management','20261218230301_club_capacity','20261218231307_admission_tickets','20261218235000_booking_cancellation'])
    await pg.exec(await readFile('supabase/migrations/'+file+'.sql','utf8'))
  const sql=await readFile('supabase/migrations/20261219045952_club_billing.sql','utf8')
  await pg.exec(sql.split('-- Daily at')[0])
  await pg.exec(`insert into auth.users values('${actor}'),('${id}');
    insert into clubs(id,name,prices) select n::text,'Teste',
    '{"adult":1,"moto":1,"car":2,"childSmall":0,"childLarge":1}' from generate_series(1,2) n;
    insert into staff values ('${actor}','admin',null),('${id}','club_admin','1');
    set role authenticated;`)
  await pg.exec('reset role')
  await pg.exec(await readFile('supabase/migrations/20261219050518_recurring_memberships.sql','utf8'))
  await pg.exec(await readFile('supabase/migrations/20261219051056_billing_holds.sql','utf8'))
  const notices=await readFile('supabase/migrations/20261219051603_billing_reminders.sql','utf8')
  await pg.exec(notices.split('-- The scheduler')[0])
  assert.equal((await pg.query("select cents from monthly_plans where name='Reserve Prime'")).rows[0].cents,59999)
  await pg.exec('set role authenticated')
  await assert.rejects(pg.query('select billing_holds(null)'),/permission denied/)
  await assert.rejects(pg.query('select * from monthly_invoices'),/permission denied/)
  await assert.rejects(pg.query('select issue_monthly_invoices()'),/permission denied/)
  await pg.exec(`set role service_role;
    insert into monthly_plans(id,name,cents,handle,created_by) values('${id}','Teste',9900,'plataforma','${actor}')`)
  const start=async(user,club)=>(await pg.query("select manage_subscription($1,$2,$3,(now() at time zone 'America/Sao_Paulo')::date,null) s",[user,club,id])).rows[0].s
  assert.equal(await start(id,'1'),'denied')
  assert.equal(await start(actor,'1'),'changed')
  await pg.exec("update monthly_plans set signup_url='https://app.infinitepay.io/teste'")
  assert.equal(await start(actor,'1'),'ok')
  assert.equal(await start(actor,'1'),'changed')
  const holds=async()=> (await pg.query('select billing_holds(null) h')).rows[0].h
  const book=async club=>(await pg.query(`insert into bookings(id,club,details,amount,expires,handle)
    values(gen_random_uuid(),$1,jsonb_build_object('date',(now() at time zone 'America/Sao_Paulo')::date,
    'quantities',jsonb_build_object('adult',1)),100,9007199254740991,'teste') returning id`,[club])).rows[0].id
  const before=await book('1')
  await pg.exec('select issue_monthly_invoices()')
  assert.deepEqual(await holds(),[])
  const claim=async()=> (await pg.query("select * from claim_reminders(array['email','whatsapp'])")).rows
  assert.equal((await claim()).length,0)
  await pg.query("insert into billing_contacts(club,email,whatsapp,updated_by) values('1','teste@example.com','5531999999999',$1)",[actor])
  const pending=await claim()
  assert.equal(pending.length,2)
  assert.equal((await claim()).length,0)
  const payload=async id=>(await pg.query('select notice_payload($1) p',[id])).rows[0].p
  assert.equal((await payload(pending[0].id)).offset_days,0)
  await pg.query("select confirm_membership($1,club,id,'payment0',due,cents) from monthly_invoices",[actor])
  assert.equal(await payload(pending[0].id),null)
  await pg.exec('reset role;delete from monthly_invoices;set role service_role')
  await pg.exec("update club_subscriptions set starts='2024-01-31';select issue_monthly_invoices();select issue_monthly_invoices()")
  assert.deepEqual(await holds(),['1'])
  await assert.rejects(book('1'),/RESERVATIONS_PAUSED/)
  await book('2')
  await pg.query("update bookings set paid_at=1,txn='existing' where id=$1",[before])
  const scan=await pg.query("select admit_ticket('1',code,$1) r from admission_tickets where booking_id=$2",[actor,before])
  assert.equal(scan.rows[0].r.status,'accepted')
  const rows=async()=> (await pg.query('select due::text d,covered_until::text e,cents from monthly_invoices order by due')).rows
  const candidates=async day=>(await pg.query("select offset_days from reminder_candidates($1) where channel='email'",[day])).rows.map(x=>x.offset_days)
  assert.deepEqual(await candidates('2024-02-26'),[-3])
  assert.deepEqual(await candidates('2024-02-29'),[0])
  assert.deepEqual(await candidates('2024-03-01'),[1])
  assert.deepEqual(await candidates('2024-03-07'),[7])
  assert.deepEqual(await candidates('2024-03-08'),[])
  const bills=await rows()
  assert.deepEqual(bills.slice(0,3).map(b=>b.d),['2024-01-31','2024-02-29','2024-03-31'])
  assert.equal(bills[0].e,'2024-02-28')
  assert.equal(bills[0].cents,9900)
  const confirm=async(who,club,date,ref,cents)=>(await pg.query(
    'select confirm_membership($1,$2,id,$4,due,$5) s from monthly_invoices where due=$3',[who,club,date,ref,cents])).rows[0].s
  assert.equal(await confirm(id,'1',bills[0].d,'paid1',9900),'denied')
  assert.equal(await confirm(actor,'2',bills[0].d,'paid1',9900),'changed')
  assert.equal(await confirm(actor,'1',bills[0].d,'paid1',5000),'ok')
  assert.deepEqual(await holds(),['1'])
  assert.equal(await confirm(actor,'1',bills[0].d,'paid2',9900),'changed')
  assert.equal(await confirm(actor,'1',bills[1].d,'PAID1',9900),'duplicate')
  assert.equal(await confirm(actor,'1',bills[1].d,'paid2',5000),'invalid')
  assert.equal(await confirm(actor,'1',bills[1].d,'paid2',9900),'ok')
  assert.equal((await pg.query("select manage_subscription($1,'1',null,null,id) s from club_subscriptions",[actor])).rows[0].s,'ok')
  await pg.exec('select issue_monthly_invoices()')
  assert.deepEqual(await rows(),bills)
  assert.deepEqual(await holds(),['1'])
  for(const bill of bills.slice(2))assert.equal(await confirm(actor,'1',bill.d,'ref-'+bill.d,9900),'ok')
  assert.deepEqual(await holds(),[])
  await book('1')
  assert.equal(await start(actor,'1'),'overlap')
})
test('API de mensalidades isola gestor, valida o link e exige baixa pelo administrador',async t=>{
  const store={
    identity:async token=>token==='gestor'?{user_id:id,role:'club_admin',club_id:'1'}:token==='admin'?{user_id:actor,role:'admin'}:null,
    holds:async club=>[club],billingList:async club=>({club}),linkPlan:async()=>true,
    confirmMembership:async args=>args.p_actor===actor?'ok':'denied'
  }
  const server=express().use(payments({},()=>{throw Error('sem checkout avulso')},store)).listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await new Promise(resolve=>server.once('listening',resolve))
  const call=(body,token='gestor')=>fetch('http://127.0.0.1:'+server.address().port+'/billing',{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)})
  assert.equal((await call({action:'list'},'x')).status,403)
  assert.equal((await (await call({action:'list',clubId:'2'})).json()).club,'1')
  assert.deepEqual(await (await call({action:'holds',clubId:'2'})).json(),{clubs:['1']})
  for(const action of ['contacts','saveContacts','create','start','stop','archive','link','confirm'])assert.equal((await call({action})).status,403)
  for(const url of ['http://infinitepay.io/test','https://infinitepay.io.example.com/test','javascript:alert(1)'])
    assert.equal((await call({action:'link',plan:id,url},'admin')).status,400)
  assert.equal((await call({action:'link',plan:id,url:'https://app.infinitepay.io/test'},'admin')).status,200)
  assert.equal((await call({action:'confirm',id,clubId:'1',day:'2026-01-01',cents:59999,reference:'teste',p_actor:id},'admin')).status,200)
})

test('indisponibilidade pública não expõe inadimplência e impede reutilizar checkout',async t=>{
  let blocked=true
  const store={
    holds:async club=>blocked?[club]:[],
    calendar:async()=>[{day:'2099-11-01',base:5,override_slots:null,paid:0,held:0}],
    identity:async()=>null,catalog:async()=>({adult:1,moto:1,childLarge:0,childSmall:0,car:1}),
    receiver:async()=> 'teste',find:async()=>({url:'https://checkout.infinitepay.io/test'})
  }
  const server=express().use(payments({PUBLIC_URL:'https://site.test'},fetch,store)).listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await new Promise(resolve=>server.once('listening',resolve))
  const call=(path,body)=>fetch('http://127.0.0.1:'+server.address().port+'/'+path,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clubId:'1',...body})})
  const calendar=async()=> (await call('calendar',{start:'2099-11-01',end:'2099-11-01'})).json()
  assert.deepEqual(await calendar(),{paused:true,days:[]})
  const checkout=await call('checkout',{amount:100,attempt:id,date:'2099-11-01',quantities:{adult:1,moto:0,car:0,childLarge:0,childSmall:0}})
  assert.equal(checkout.status,409)
  assert.match((await checkout.json()).error,/temporariamente/)
  blocked=false
  assert.equal((await calendar()).days[0].left,5)
})
