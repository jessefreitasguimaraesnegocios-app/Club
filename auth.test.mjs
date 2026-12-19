import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
import express from 'express'
import {payments} from './payments.mjs'

test('RLS: visitante, gestor, administrador e revogação',async t=>{
  const pg = new PGlite()
  t.after(()=>pg.close())
  await pg.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select current_setting('test.uid',true)::uuid
    $$;
    grant usage on schema auth to authenticated;
  `)
  await pg.exec(await readFile('supabase/migrations/20261218174238_club_auth.sql','utf8'))
  await pg.exec(await readFile('supabase/migrations/20261218183117_reservation_management.sql','utf8'))
  const manager='00000000-0000-4000-8000-000000000001'
  const admin='00000000-0000-4000-8000-000000000002'
  await pg.exec(`
    insert into auth.users values('${manager}'),('${admin}');
    insert into clubs(id,name,prices) select n::text, 'Teste '||n,
      '{"adult":1,"moto":1,"car":2,"childSmall":0,"childLarge":1}' from generate_series(1,3) n;
    update clubs set active=false where id='3';
    insert into staff values ('${manager}','club_admin','1'),('${admin}','admin',null);
    insert into bookings(id,club,details,amount,expires,handle)
      select gen_random_uuid(),id,'{"date":"2026-01-01","quantities":{"adult":1}}',100,100000,'lojista' from clubs;
    update bookings set paid_at=100,txn='sale-'||club where club in ('1','2');
    set role anon;
  `)
  await pg.exec('reset role')
  await pg.exec(await readFile('supabase/migrations/20261218230301_club_capacity.sql','utf8'))
  await pg.exec('set role anon')
  const count=async table=>(await pg.query('select count(id)::int as n from '+table)).rows[0].n
  assert.equal(await count('clubs'),2)
  await assert.rejects(pg.query('select id from bookings'),/permission denied/)
  await pg.exec(`set role authenticated; set test.uid='${manager}'`)
  assert.equal(await count('bookings'),1)
  assert.equal((await pg.query('select club from bookings')).rows[0].club,'1')
  const update = await pg.query("update bookings set visit_date='2099-01-02',internal_note='teste' where revision=0 returning revision,changes")
  assert.equal(update.rows.length,1)
  assert.equal(update.rows[0].changes[0].from,'2026-01-01')
  assert.equal(update.rows[0].changes[0].to,'2099-01-02')
  assert.equal((await pg.query("update bookings set internal_note='old' where revision=0 returning id")).rows.length,0)
  await assert.rejects(pg.query("update bookings set visit_date='2000-01-01'"),/nova visita/)
  for(const query of ['select receipt_hash from bookings','select handle from receivers',
    "update staff set role='admin'",'delete from clubs','update bookings set amount=1']){
    await assert.rejects(pg.query(query),/permission denied/)
  }
  await pg.exec(`set test.uid='${admin}'`)
  assert.equal(await count('bookings'),3)
  assert.equal((await pg.query("update bookings set internal_note='admin' returning id")).rows.length,2)
  await pg.exec(`reset role;delete from staff where user_id='${manager}';set role authenticated;set test.uid='${manager}'`)
  assert.equal(await count('bookings'),0)
})

test('lotação, bloqueios, vencimento, confirmação tardia e reagendamento',async t=>{
  const pg=new PGlite()
  t.after(()=>pg.close())
  await pg.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to service_role; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  `)
  for(const file of ['20261218174238_club_auth','20261218183117_reservation_management','20261218230301_club_capacity']){
    await pg.exec(await readFile('supabase/migrations/'+file+'.sql','utf8'))
  }
  await pg.exec(`insert into clubs(id,name,prices) select n::text,'Teste',
    '{"adult":1,"moto":1,"car":2,"childSmall":0,"childLarge":1}' from generate_series(1,2) n;
    set role anon;`)
  await assert.rejects(pg.query("select public.configure_capacity('1',1,null,null)"),/permission denied/)
  await pg.exec('set role service_role')
  const day='2099-09-10',next='2099-09-11'
  const set=(slots,start=null,end=start)=>pg.query("select public.configure_capacity('1',$1,$2,$3)",[slots,start,end])
  const calendar=async()=> (await pg.query("select * from public.club_calendar('1',$1,$2)",[day,next])).rows
  const book=async(qty,club='1',date=day)=> (await pg.query(`
    insert into bookings(id,club,details,amount,expires,handle)
    values(gen_random_uuid(),$1,$2,100,9007199254740991,'teste') returning id
  `,[club,JSON.stringify({date,quantities:{adult:qty,moto:3}})])).rows[0].id
  assert.equal((await calendar())[0].base,null)
  await set(2)
  const first=await book(2)
  assert.equal(Number((await calendar())[0].held),2)
  await assert.rejects(book(1),/DAY_FULL/)
  await assert.rejects(set(1),/CAPACITY_IN_USE/)
  await book(3,'2')
  await pg.query('update bookings set expires=1 where id=$1',[first])
  const other=await book(2)
  await pg.query("update bookings set paid_at=1,txn='late' where id=$1",[first])
  assert.equal((await pg.query('select needs_review from bookings where id=$1',[first])).rows[0].needs_review,true)
  await set(0,day,next)
  await assert.rejects(book(1,'1',next),/DAY_BLOCKED/)
  await pg.query("update bookings set paid_at=2,txn='paid' where id=$1",[other])
  assert.equal(Number((await calendar())[0].paid),2)
  await assert.rejects(pg.query('update bookings set visit_date=$1 where id=$2',[next,first]),/DAY_BLOCKED/)
  await set(3,next)
  await pg.query('update bookings set visit_date=$1 where id=$2',[next,first])
  assert.equal(Number((await calendar())[1].paid),2)
  const race=await Promise.allSettled([book(1,'1',next),book(1,'1',next)])
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1)
  await assert.rejects(set(null,next),/CAPACITY_IN_USE/)
  await set(null)
  await set(null,day,next)
  assert.equal((await calendar())[1].override_slots,null)
  await pg.exec('reset role')
  await pg.exec(await readFile('supabase/migrations/20261218231307_admission_tickets.sql','utf8'))
  const actor='11111111-1111-4111-8111-111111111111'
  await pg.exec(`insert into auth.users values('${actor}');
    insert into staff values('${actor}','club_admin','1');set role authenticated;`)
  await assert.rejects(pg.query('select * from admission_tickets'),/permission denied/)
  await assert.rejects(pg.query("select admit_ticket('1','x',null)"),/permission denied/)
  await pg.exec('set role service_role')
  const tickets=async id=>(await pg.query('select code from admission_tickets where booking_id=$1',[id])).rows
  assert.equal((await tickets(first)).length,2)
  const admit=async(code,club='1')=>(await pg.query('select admit_ticket($1,$2,$3) as r',[club,code,actor])).rows[0].r.status
  assert.equal(await admit((await tickets(other))[0].code),'date')
  const today=(await pg.query("select (now() at time zone 'America/Sao_Paulo')::date::text d")).rows[0].d
  const id=await book(2,'1',today)
  assert.equal((await tickets(id)).length,0)
  await pg.query("update bookings set paid_at=3,txn='gate' where id=$1",[id])
  const issued=await tickets(id)
  assert.equal(issued.length,2)
  const code=issued[0].code
  assert.equal(await admit(code,'2'),'denied')
  assert.equal(await admit('invalid'),'invalid')
  assert.deepEqual((await Promise.all([admit(code),admit(code)])).sort(),['accepted','used'])
  await assert.rejects(pg.query('update bookings set visit_date=$1 where id=$2',[next,id]),/ALREADY_ADMITTED/)
  assert.equal((await pg.query("select gate_summary('1') s")).rows[0].s.entered,1)
  await pg.exec('reset role')
  await pg.exec(await readFile('supabase/migrations/20261218235000_booking_cancellation.sql','utf8'))
  await pg.exec('set role authenticated')
  await assert.rejects(pg.query("select cancel_booking(null,'1',null,0,'teste')"),/permission denied/)
  await pg.exec('set role service_role')
  const cancel=async(id,club='1',revision=0)=>(await pg.query(
    "select cancel_booking($1,$2,$3,$4,'teste') s",[id,club,actor,revision])).rows[0].s
  assert.equal(await cancel(id),'admitted')
  const paid=await book(1,'1',today)
  await pg.query("update bookings set paid_at=4,txn='cancel' where id=$1",[paid])
  const qr=(await tickets(paid))[0].code
  assert.equal(await cancel(paid,'2'),'denied')
  assert.equal(await cancel(paid,'1',9),'changed')
  assert.equal(await cancel(paid),'cancelled')
  assert.equal(await cancel(paid),'changed')
  assert.equal(await admit(qr),'invalid')
  assert.equal((await pg.query("select gate_summary('1') s")).rows[0].s.total,2)
  await set(3,today)
  const pending=await book(1,'1',today)
  await assert.rejects(book(1,'1',today),/DAY_FULL/)
  assert.equal(await cancel(pending),'cancelled')
  await book(1,'1',today)
  await pg.query("update bookings set paid_at=5,txn='after_cancel' where id=$1",[pending])
  assert.equal((await tickets(pending)).length,0)

})

test('API confere o vínculo antes de autorizar qualquer gravação',async t=>{
  const store={
    calendar:async()=>[{day:'2099-09-09',base:5,override_slots:null,paid:2,held:1}],
    identity:async token=>token==='gestor'?{user_id:'manager',role:'club_admin',club_id:'1'}:null,
    saveClub:async(id,data)=>({id,...data}),
    catalog:async()=>({adult:1}), receiver:async()=> 'teste'
  }
  const server=express().use(payments({},fetch,store)).listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await new Promise(resolve=>server.once('listening',resolve))
  const call=(path,body,token='gestor')=>fetch('http://127.0.0.1:'+server.address().port+'/'+path,
    {method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)})
  for(const path of ['prices','bookings','receiver','cancel','gate','admit','tickets']){
    assert.equal((await call(path,{clubId:'2'})).status,403)
    assert.equal((await call(path,{clubId:'1'},'desconhecido')).status,403)
  }
  assert.equal((await call('receiver',{clubId:'1'})).status,200)
  assert.equal((await call('clubs',{id:'1',archive:true})).status,403)
  assert.equal((await call('clubs',{id:'2'})).status,403)
  assert.equal((await call('clubs',{})).status,403)
  const period={clubId:'2',start:'2099-09-09',end:'2099-09-09'}
  assert.equal((await call('calendar',{...period,admin:true})).status,403)
  assert.equal((await call('calendar',{...period,action:'range',slots:0})).status,403)
  const data=await (await call('calendar',period)).json()
  assert.deepEqual(data.days,[{day:period.start,left:2,blocked:false}])
  const saved=await call('clubs',{id:'1',club:{name:'Clube',role:'admin',prices:{adult:1,car:1,moto:1,childSmall:0,childLarge:1}}})
  assert.equal(saved.status,200)
  assert.equal((await saved.json()).role,undefined)
})
