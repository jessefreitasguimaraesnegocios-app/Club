import {createClient} from '@supabase/supabase-js'
import {writeFileSync,existsSync} from 'node:fs'
const env=process.env
const email=env.CLUB_ADMIN_EMAIL
if(!email || !env.CLUB_PROJECT_REF || env.VITE_SUPABASE_URL!=='https://'+env.CLUB_PROJECT_REF+'.supabase.co') throw Error('Configure o e-mail e o projeto.')
const db=createClient(env.VITE_SUPABASE_URL,env.SUPABASE_SECRET_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
const path='.env.admin.local'
if(existsSync(path)) throw Error('Já existe um convite local.')
const {data,error}=await db.auth.admin.generateLink({type:'invite',email,options:{redirectTo:'https://club-pi.vercel.app/'}})
if(error) throw Error(error.code || 'Falha ao gerar convite')
const grant=await db.from('staff').insert({user_id:data.user.id,role:'admin'})
if(grant.error) throw Error(grant.error.code)
const link=new URL(data.properties.action_link)
link.searchParams.set('redirect_to','https://club-pi.vercel.app/')
writeFileSync(path,'# Link privado de primeiro acesso. Copie a URL para o navegador.\n'+link.href+'\n',{flag:'wx',mode:0o600})
console.log('Convite gerado localmente.')
