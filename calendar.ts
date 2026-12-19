import {useEffect,useState} from 'react'
import {adminPost} from './auth'

export interface Availability {
  day:string
  left:number|null
  blocked:boolean
  limit:number|null
  custom:boolean
  paid:number
  held:number
}

export function iso(date:Date) {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
}

export function useCalendar(clubId:string,month:Date,admin=false){
  const start=iso(new Date(month.getFullYear(),month.getMonth(),1))
  const end=iso(new Date(month.getFullYear(),month.getMonth()+1,0))
  const [version,reload]=useState(0)
  const [failed,fail]=useState(false)
  const [result,set]=useState<{key:string,days:Availability[],base:number|null,paused?:boolean,unlimited?:boolean}>()
  const key=clubId+':'+start
  useEffect(()=>{
    if(!clubId)return
    let active=true, pending=false
    async function update(){
      if(pending)return
      pending=true
      try {
        const body={clubId,start,end,admin}
        const data=admin ? await adminPost('calendar',body) :
          await fetch('/api/infinitepay/calendar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
            .then(response=>response.json())
        if(!data.paused && !data.unlimited && !data.days?.length) throw Error()
        if(active){set({...data,key});fail(false)}
      }catch{if(active)fail(true)}finally{pending=false}
    }
    update()
    const timer=setInterval(()=>{if(!document.hidden)update()},30000)
    window.addEventListener('focus',update)
    return ()=>{active=false;clearInterval(timer);window.removeEventListener('focus',update)}
  },[clubId,start,end,version,admin,key])
  const current=result?.key===key && !failed ? result : undefined
  return {paused:current?.paused,days:current?.days||[],base:current?.base,unlimited:current?.unlimited,failed,ready:!!current,refresh:()=>reload(v=>v+1)}
}
