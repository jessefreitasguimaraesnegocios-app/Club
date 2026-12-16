import React, {useState} from 'react';

export default function ClubReceiver({clubId, name}: {clubId: string, name: string}) {
  const [tag, setTag] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const password = React.useRef<HTMLInputElement>(null);

  async function submit(save: boolean) {
    const handle = tag.trim().replace(/^\$/, '');
    if (!password.current?.value) return setNotice('Informe a senha de recebimento deste clube.');
    if (save && !handle) return setNotice('Preencha a InfiniteTag.');
    if (save && !window.confirm('Confirmar $' + handle + ' como destino dos novos pagamentos de ' + name + '? Confira a titularidade antes de continuar.')) return;
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch('/api/infinitepay/receiver', {
        method:'POST',
        headers:{'Content-Type':'application/json', Authorization:'Bearer ' + password.current.value},
        body:JSON.stringify({clubId, handle:save ? handle : undefined})
      });
      if (response.status === 403) return setNotice('Senha de recebimento incorreta ou ainda não configurada.');
      if (response.status === 400) return setNotice('Confira a InfiniteTag e se o clube está publicado no catálogo.');
      if (!response.ok) throw Error();
      const data = await response.json();
      setTag(data.handle);
      if (password.current && save) password.current.value = '';
      setNotice((data.handle ? 'InfiniteTag cadastrada em ' + name + ' • $' + data.handle : 'Nenhuma InfiniteTag cadastrada.') +
        (data.publicUrlReady ? '' : ' Falta configurar o endereço HTTPS do site.'));
    } catch {
      setNotice('Não foi possível acessar a configuração. Consulte novamente.');
    } finally { setBusy(false); }
  }

  return <fieldset disabled={busy} className="rounded-2xl border p-5 space-y-3">
    <legend className="font-bold text-teal-700">Recebimento pela InfinitePay</legend>
    <p className="text-sm">Informe a InfiniteTag da conta de {name}. A alteração vale para novos links.</p>
    <label className="block text-sm font-medium">InfiniteTag
      <input className="block w-full border rounded-xl p-3 mt-1" placeholder="$seuclube" autoCapitalize="none" autoComplete="off" value={tag} onChange={e=>{setTag(e.target.value);setNotice('')}}/>
    </label>
    <label className="block text-sm font-medium">Senha de recebimento do clube
      <input className="block w-full border rounded-xl p-3 mt-1" ref={password} type="password" autoComplete="off" placeholder="Senha fornecida pela plataforma"/>
    </label>
    <p className="text-xs text-slate-600">Nunca digite a senha ou a chave da InfinitePay aqui.</p>
    <div className="flex flex-wrap gap-3">
      <button type="button" className="border rounded-xl px-4 py-3" onClick={()=>submit(false)}>Consultar tag</button>
      <button type="button" className="bg-teal-700 text-white rounded-xl px-4 py-3 font-bold" onClick={()=>submit(true)}>Salvar InfiniteTag</button>
    </div>
    <p role="status" className="text-sm font-medium">{busy ? 'Aguarde…' : notice}</p>
  </fieldset>;
}
