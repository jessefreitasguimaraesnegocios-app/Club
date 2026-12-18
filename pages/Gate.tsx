import React,{useState,useRef,useEffect} from 'react'
import {Camera,CheckCircle2,ScanLine,XCircle} from 'lucide-react'
import {useApp} from '../App'
import {adminPost} from '../auth'
import {brDate,localDay,timestamp} from '../finance.mjs'

interface Summary {entered:number,total:number,recent:{id:string,ordinal:number,checked_at:string}[]}
interface Result {status:string,at?:string,date?:string,ordinal?:number,total?:number,booking?:string}

export default function Gate(){
  const {clubs,currentUser}=useApp()
  const allowed=clubs.filter(c=>currentUser?.role==='admin'||currentUser?.managedClubId===c.id)
  const [choice,choose]=useState('')
  const club=allowed.find(c=>c.id===choice) || (allowed.length===1?allowed[0]:undefined)
  const [busy,lock]=useState(false)
  return <div className="admin-width management">
    <header className="admin-heading"><h1>Portaria</h1>
      <select disabled={busy} aria-label="Clube da portaria" value={club?.id||''} onChange={e=>choose(e.target.value)}>
        <option value="">Selecione o clube</option>
        {allowed.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}
      </select>
    </header>
    {club ? <div key={club.id}><Reader clubId={club.id} lock={lock}/></div> :
      <p className="sheet">Escolha o clube para começar a conferir ingressos.</p>}
  </div>
}

function Reader({clubId,lock}:{clubId:string,lock:(value:boolean)=>void}){
  const {lastSync}=useApp()
  const [summary,setSummary]=useState<Summary>()
  const [round,update]=useState(0)
  const [camera,start]=useState(false)
  const [code,type]=useState('')
  const [busy,wait]=useState(false)
  const [result,setResult]=useState<Result>()
  const [error,warn]=useState('')
  useEffect(()=>{
    if(result?.status!=='accepted')return
    const timer=setTimeout(()=>setResult(undefined),8000)
    return ()=>clearTimeout(timer)
  },[result])
  const sending=useRef(false)
  const video=useRef<HTMLVideoElement>(null)
  useEffect(()=>{
    let active=true
    const sync=()=>adminPost('gate',{clubId}).then(s=>{if(active)setSummary(s)}).catch(()=>{if(active)setSummary(undefined)})
    sync()
    const timer=setInterval(()=>{if(!document.hidden)sync()},20000)
    return ()=>{active=false;clearInterval(timer)}
  },[clubId,lastSync,round])

  async function admit(input:string){
    if(sending.current)return
    sending.current=true
    start(false);warn('');setResult(undefined);type('')
    const code=input.trim().toUpperCase().replace(/^CR1:/,'').replace(/[\s-]/g,'')
    if(!/^[A-F0-9]{24}$/.test(code)){setResult({status:'invalid'});sending.current=false;return}
    lock(true);wait(true)
    try{
      const checked=await adminPost('admit',{clubId,code})
      setResult(checked)
    }catch{setResult({status:'offline'})}
    finally{wait(false);lock(false);sending.current=false;update(n=>n+1)}
  }
  useEffect(()=>{
    if(!camera)return
    let active=true,stream:MediaStream|undefined,timer:number
    const stop=()=>{stream?.getTracks().forEach(t=>t.stop());window.clearTimeout(timer)}
    function failed(){stop();if(active){start(false);warn('Não foi possível abrir a câmera. Permita o acesso no navegador ou digite o código do ingresso.')}}
    async function open(){
      try{
        const el=video.current!
        stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280}}})
        if(!active){stop();return}
        el.srcObject=stream
        await el.play()
        const {default:decode}=await import('jsqr')
        const canvas=document.createElement('canvas')
        const ctx=canvas.getContext('2d',{willReadFrequently:true})!
        function scan(){
          if(!active)return
          try{
            if(el.readyState>=2 && el.videoWidth){
              const size=Math.min(el.videoWidth,el.videoHeight)
              canvas.width=canvas.height=Math.min(size,720)
              ctx.drawImage(el,(el.videoWidth-size)/2,(el.videoHeight-size)/2,size,size,0,0,canvas.width,canvas.height)
              const pixels=ctx.getImageData(0,0,canvas.width,canvas.height)
              const qr=decode(pixels.data,pixels.width,pixels.height,{inversionAttempts:'dontInvert'})
              if(qr){stop();void admit(qr.data);return}
            }
            timer=window.setTimeout(scan,160)
          }catch{failed()}
        }
        scan()
      }catch{failed()}
    }
    const hidden=()=>{if(document.hidden){stop();start(false)}}
    document.addEventListener('visibilitychange',hidden)
    open()
    return ()=>{active=false;stop();document.removeEventListener('visibilitychange',hidden)}
  },[camera,clubId])

  const ok=result?.status==='accepted'
  const time=result?.at ? timestamp(result.at):''
  const info:Record<string,string>={
    accepted:'Ingresso '+result?.ordinal+' de '+result?.total+' • '+time,
    used:'Ingresso já utilizado. '+time,
    date:'Válido somente em '+(result?.date?brDate(result.date):'outra data')+'.',
    invalid:'Ingresso inválido ou de outro clube.',
    denied:'Sem permissão para este clube.',
    offline:'Sem confirmação. Consulte as últimas entradas e verifique a conexão antes de tentar novamente.'
  }
  return <div className="chart-grid">
    <section className="sheet">
      <h2>Validar ingresso</h2>
      <p className="explanation">A leitura registra uma entrada imediatamente. Confira o clube selecionado.</p>
      {busy && <p role="status">Conferindo ingresso…</p>}
      {result && <div role="alert" className={'mb-5 rounded-2xl p-6 text-center '+(ok?'bg-teal-800 text-white':'bg-red-50 text-red-900')}>
        {ok?<CheckCircle2 size={52} className="mx-auto"/>:<XCircle size={52} className="mx-auto"/>}
        <p className="font-bold text-2xl my-2">{ok?'Entrada liberada':'Não liberar entrada'}</p>
        <p>{info[result.status]||info.offline}</p>
      </div>}
      {camera && <div className="relative mx-auto max-w-sm rounded-2xl overflow-hidden bg-slate-900 mb-4">
        <video muted autoPlay playsInline ref={video} className="aspect-square object-cover w-full"/>
        <div className="absolute inset-[13%] border-2 border-white/90 rounded-xl"/>
      </div>}
      {error && <p role="alert" className="text-red-800 mb-4">{error}</p>}
      <button disabled={busy} className="rounded-xl bg-teal-700 text-white w-full font-semibold p-4 flex gap-2 justify-center disabled:opacity-50"
        onClick={()=>{warn('');setResult(undefined);type('');start(!camera)}}>
        <Camera/>{camera?'Parar câmera':result?'Ler próximo ingresso':'Abrir câmera'}
      </button>
      {!camera && <form className="mt-6" onSubmit={e=>{e.preventDefault();admit(code)}}>
        <label>Código do ingresso<input className="block w-full mt-2 font-mono" placeholder="Digite ou cole o código" autoComplete="off" value={code} onChange={e=>{type(e.target.value);setResult(undefined)}}/></label>
        <button disabled={busy||!code.trim()} className="mt-3 flex gap-2 justify-center w-full rounded-xl border p-3 disabled:opacity-40"><ScanLine/>Validar e registrar entrada</button>
      </form>}
    </section>
    <section className="sheet">
      <h2>Entradas de hoje</h2>
      <p className="explanation">{brDate(localDay())} • Horário de Brasília</p>
      {summary ? <>
        <p className="text-4xl font-semibold text-teal-800">{summary.entered} <span className="text-base text-slate-500">de {summary.total} pessoas</span></p>
        <p className="mb-6 mt-2">{summary.total-summary.entered} aguardando entrada</p>
        <h3 className="font-semibold mb-2">Últimas entradas</h3>
        {!summary.recent.length && <small>Nenhuma entrada registrada.</small>}
        {summary.recent.map(r=><div key={r.id+r.ordinal} className="py-3 border-t border-slate-100 flex justify-between gap-2 flex-wrap">
          <span>#{r.id.slice(0,8)} · Ingresso {r.ordinal}</span><small>{timestamp(r.checked_at).slice(-8)}</small>
        </div>)}
      </> : <button onClick={()=>update(n=>n+1)}>Atualizar contagem</button>}
    </section>
  </div>
}
