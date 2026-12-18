import React,{useEffect,useState} from 'react'
import {ChevronLeft,ChevronRight,Download,QrCode} from 'lucide-react'
import {brDate,timestamp} from '../finance.mjs'
import {adminPost} from '../auth'

export interface TicketData {
  clubName:string
  date:string
  tickets:{ordinal:number;code:string;checked_at:string|null}[]
}
async function drawTicket(data:TicketData,index:number){
  const qr=document.createElement('canvas')
  const ticket=data.tickets[index]
  const QR=await import('qrcode')
  await QR.toCanvas(qr,'CR1:'+ticket.code,{width:560,margin:4,errorCorrectionLevel:'M'})
  const canvas=document.createElement('canvas')
  canvas.width=720;canvas.height=990
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='#fff';ctx.fillRect(0,0,720,990)
  ctx.fillStyle='#103f3e';ctx.fillRect(0,0,720,154)
  ctx.fillStyle='#fff';ctx.textAlign='center'
  ctx.font='bold 30px Georgia';ctx.fillText('CLUBE RESERVE',360,56)
  ctx.font='bold 38px Arial';ctx.fillText(data.clubName,360,117,650)
  ctx.fillStyle='#103f3e';ctx.font='bold 32px Arial'
  ctx.fillText('Day Use  •  '+brDate(data.date),360,220)
  ctx.drawImage(qr,80,230)
  ctx.font='bold 29px monospace'
  ctx.fillText(ticket.code.match(/.{4}/g)!.join(' '),360,812,674)
  ctx.setLineDash([10,8]);ctx.strokeStyle='#9bb8b5';ctx.lineWidth=2
  ctx.beginPath();ctx.moveTo(30,850);ctx.lineTo(690,850);ctx.stroke()
  ctx.fillStyle='#08796f';ctx.font='bold 32px Arial'
  ctx.fillText('Adulto  •  '+ticket.ordinal+' de '+data.tickets.length,360,909)
  ctx.font='25px Arial';ctx.fillText('Pessoal • Uma única entrada',360,953)
  return canvas.toDataURL('image/png')
}

export function Tickets({data}:{data:TicketData}){
  const [index,select]=useState(0)
  const ticket=data.tickets[index]
  const [image,setImage]=useState({key:'',url:''})
  const key=ticket.code+data.date
  useEffect(()=>{
    let active=true
    if(!ticket.checked_at)drawTicket(data,index).then(url=>{if(active)setImage({key,url})})
      .catch(()=>{if(active)setImage({key,url:''})})
    return ()=>{active=false}
  },[data,index,key,ticket.checked_at])
  return <section className="my-4 text-center">
    {data.tickets.length>1 && <div className="flex justify-between items-center mb-3">
      <button className="p-2 disabled:opacity-25" disabled={!index} onClick={()=>select(index-1)} aria-label="Anterior"><ChevronLeft/></button>
      <strong>Ingresso {index+1} de {data.tickets.length}</strong>
      <button className="p-2 disabled:opacity-25" disabled={index===data.tickets.length-1} onClick={()=>select(index+1)} aria-label="Próximo"><ChevronRight/></button>
    </div>}
    {ticket.checked_at ? <p className="p-4 bg-amber-50 text-amber-900 rounded-xl">Entrada registrada em {timestamp(ticket.checked_at)}</p> :
      image.key!==key ? <p>Preparando ingresso…</p> : image.url ? <>
        <img src={image.url} alt={'Ingresso '+ticket.ordinal+' de '+data.tickets.length+' • '+data.clubName} className="rounded-2xl border border-slate-200 w-full max-w-sm mx-auto"/>
        <a download={'clube-reserve-'+data.date+'-'+ticket.ordinal+'.png'} href={image.url} className="flex justify-center gap-2 mt-3 rounded-xl bg-teal-700 text-white py-3 font-semibold"><Download size={20}/>Baixar ingresso {ticket.ordinal}</a>
        <p className="mt-3 text-sm text-slate-600">Salve cada ingresso. Apenas a primeira leitura libera a entrada.</p>
      </> : <p>Código para digitar na portaria <code className="break-all">{ticket.code}</code></p>}
  </section>
}

export function AdminTickets({clubId,order,keyDate}:{clubId:string,order:string,keyDate:string}){
  const [data,set]=useState<TicketData>()
  const [error,warn]=useState('')
  const [busy,wait]=useState(false)
  useEffect(()=>{set(undefined)},[keyDate])
  async function show(){
    if(data){set(undefined);return}
    wait(true);warn('')
    try{
      const result=await adminPost('tickets',{clubId,order})
      if(!result.tickets.length)throw Error()
      set(result)
    }catch{warn('Não foi possível carregar os ingressos.')}finally{wait(false)}
  }
  return <div className="my-4">
    <button disabled={busy} onClick={show} className="flex items-center gap-2 text-teal-800 font-semibold"><QrCode size={20}/>{data?'Ocultar ingressos':'Ver ingressos'}</button>
    {error && <p role="alert">{error}</p>}
    {data && <Tickets data={data}/>}
  </div>
}
