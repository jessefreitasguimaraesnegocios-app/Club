
import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useApp } from '../App';
import {supabase} from '../auth';
import { ShieldCheck, Mail, Lock, AlertCircle } from 'lucide-react';

const AdminLogin = ({recovery=false,onDone}:{recovery?:boolean,onDone?:()=>void}) => {
  const context=useApp();
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [forgot,setForgot]=useState(false);
  if(!recovery && context.currentUser) return <Navigate replace to="/admin/dashboard"/>;
  const handleLogin=async(e:React.FormEvent)=>{
    e.preventDefault();
    if(!supabase || busy) return;
    setBusy(true);setError('');setNotice('');
    try {
      if(recovery){
        const result=await supabase.auth.updateUser({password});
        if(result.error) throw result.error;
        onDone?.();
      } else if(forgot){
        const result=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:location.origin+'/'});
        if(result.error) throw result.error;
        setNotice('Se a conta estiver cadastrada, confira o link enviado por e-mail.');
      } else {
        const result=await supabase.auth.signInWithPassword({email:email.trim(),password});
        if(result.error) throw result.error;
      }
    } catch {
      setError(recovery?'Link inválido ou senha recusada. Solicite outro link e use pelo menos 12 caracteres.':forgot?'Não foi possível solicitar o link. Tente novamente mais tarde.':'Confira o e-mail e a senha e tente novamente.');
    } finally { setBusy(false); }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-10">
           <div className="inline-flex items-center justify-center w-16 h-16 bg-teal-100 text-teal-600 rounded-2xl mb-4">
             <ShieldCheck className="w-8 h-8" />
           </div>
           <h1 className="text-3xl font-serif font-bold text-slate-900">{recovery?'Crie uma nova senha':forgot?'Recuperar senha':'Acesso administrativo'}</h1>
           <p className="text-slate-500 mt-2">{recovery?'Escolha uma senha com pelo menos 12 caracteres.':'Gerencie as configurações e reservas do seu clube.'}</p>
        </div>

        <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200">
          {!supabase && <p role="alert">Acesso aguardando configuração do Supabase.</p>}
          {notice && <p role="status" className="mb-4 text-teal-700">{notice}</p>}
          {!recovery && context.authError && <p role="alert">{context.authError} <button className="underline" onClick={()=>supabase?.auth.signOut()}>Sair</button></p>}
          {error && (
            <div className="mb-6 p-4 bg-red-50 text-red-600 rounded-xl flex items-center text-sm font-medium">
              <AlertCircle className="w-4 h-4 mr-2" />
              {error}
            </div>
          )}
          
          <form onSubmit={handleLogin} className="space-y-6">
            <div hidden={recovery}>
              <label className="block text-sm font-medium text-slate-700 mb-2">E-mail</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input 
                  type="email" 
                  required={!recovery}
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500 outline-none"
                  placeholder="seu@email.com"
                />
              </div>
            </div>
            <div hidden={forgot}>
              <label className="block text-sm font-medium text-slate-700 mb-2">Senha</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input 
                  type="password" 
                  required={!forgot} minLength={recovery?12:1}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500 outline-none"
                  placeholder="••••••••"
                />
              </div>
            </div>
            <button 
              type="submit" disabled={busy || !supabase}
              className="w-full bg-teal-600 text-white py-3 rounded-xl font-bold hover:bg-teal-700 transition-colors shadow-lg shadow-teal-100"
            >
              {busy?'Aguarde…':recovery?'Salvar nova senha':forgot?'Enviar link':'Entrar no painel'}
            </button>
          </form>
          
          {!recovery && <button className="mt-5 text-teal-700" onClick={()=>{setForgot(!forgot);setError('');setNotice('');setPassword('')}}>{forgot?'Voltar ao login':'Esqueci minha senha'}</button>}
        </div>
      </div>
    </div>
  );
};

export default AdminLogin;
