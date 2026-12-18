import { createClient } from '@supabase/supabase-js';
import type { User } from './types';

const env = (import.meta as any).env;
const params = new URLSearchParams(location.hash.slice(1));
export const settingPassword = ['invite','recovery'].includes(params.get('type') || '') && params.has('access_token');
export const supabase = env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLISHABLE_KEY
  ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY)
  : null;

export async function profile(id:string, email:string): Promise<User | null> {
  if (!supabase) return null;
  const {data,error} = await supabase.from('staff').select('role,club_id').eq('user_id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {id,email,name:email,role:data.role,managedClubId:data.club_id ?? undefined};
}

export async function adminPost(route:string, body:unknown) {
  const session = await supabase?.auth.getSession();
  const token = session?.data.session?.access_token;
  if (!token) throw Error('Entre novamente na sua conta.');
  const res = await fetch('/api/infinitepay/'+route,{
    method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify(body)
  });
  const result = await res.json().catch(()=>null);
  if (!res.ok) throw Error(result?.error || 'Acesso negado ou serviço indisponível.');
  return result;
}
