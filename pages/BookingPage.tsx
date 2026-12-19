import {iso,useCalendar} from '../calendar';
import {localDay} from '../finance.mjs';

import React, { useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useApp } from '../App';
import { 
  Calendar as CalendarIcon, 
  Clock, 
  CreditCard, 
  ChevronRight, 
  CheckCircle, 
  ArrowLeft, 
  ChevronLeft, 
  HelpCircle,
  Plus,
  Minus,
  Info,
  Car,
  Bike,
  User as UserIcon
} from 'lucide-react';

const BookingPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();

  const { clubs } = useApp();
  const club = clubs.find(c => c.id === id);

  if (!club) return <p className="p-8">Clube indisponível.</p>;
  return <div key={club.id}><BookingForm club={club}/></div>;
};

const BookingForm = ({club}:{club:import('../types').Club}) => {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({
    date: '',
  });

  const [quantities, setQuantities] = useState({
    adult: 0,
    moto: 0,
    childSmall: 0,
    childLarge: 0,
    car: 0
  });



  // Use prices from the club admin configuration
  const prices = club.prices;

  const totalPrice = useMemo(() => {
    return (quantities.adult * prices.adult) + 
           (quantities.moto * prices.moto) + 
           (quantities.childLarge * prices.childLarge) + 
           (quantities.childSmall * prices.childSmall) + 
           (quantities.car * prices.car);
  }, [quantities, prices]);

  const [currentMonth, setCurrentMonth] = useState(new Date(localDay()+'T12:00:00'));
  const calendar=useCalendar(club.id,currentMonth);
  const selected=calendar.days.find(d=>d.day===formData.date);
  const available=calendar.unlimited?99:!selected || selected.blocked?0:Math.min(99,selected.left??99);
  const enough=quantities.adult<=available && available>0;


  const handleNext = () => setStep(step + 1);
  const handleBack = () => setStep(step - 1);

  const handleQuantity = (key: keyof typeof quantities, delta: number) => {
    setQuantities(prev => ({
      ...prev,
      [key]: Math.min(key==='adult'?available:99, Math.max(0, prev[key] + delta))
    }));
  };

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const attempt = React.useRef({ key: '', id: '' });

  const handleCompletePayment = async () => {
    if (busy || !enough) return;
    setBusy(true);
    setError('');
    try {
      const payload = { ...formData, quantities, clubId: club.id, amount: Math.round(totalPrice * 100) };
      const key = JSON.stringify(payload);
      if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
      const response = await fetch('/api/infinitepay/checkout', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, attempt: attempt.current.id })
      });
      if (!response.headers.get('content-type')?.includes('application/json')) {
        setError('Serviço de pagamentos indisponível. Confira sua reserva antes de tentar novamente.');
        return;
      }
      const result = await response.json();
      if (!response.ok || !result.url) {
        if (result.capacity) calendar.refresh();
        setError(result.error || 'Pagamento indisponível.');
        if (response.status === 502) attempt.current.key = '';
        return;
      }
      window.location.assign(result.url);
    } catch {
      setError('Falha de conexão. Confira sua internet e tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  // Calendar Logic
  const monthName = currentMonth.toLocaleString('pt-BR', { month: 'long', year: 'numeric' });
  const capitalizedMonth = monthName.charAt(0).toUpperCase() + monthName.slice(1);

  const daysInMonth = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const date = new Date(year, month, 1);
    const days = [];
    const firstDay = date.getDay();
    for (let i = 0; i < firstDay; i++) days.push(null);
    const lastDay = new Date(year, month + 1, 0).getDate();
    for (let i = 1; i <= lastDay; i++) days.push(new Date(year, month, i));
    return days;
  }, [currentMonth]);

  const isToday = (date: Date) => iso(date)===localDay();
  const isSelected = (date: Date) => iso(date)===formData.date;
  const isPast = (date: Date) => iso(date)<localDay();

  const handleDateSelect = (date: Date) => {
    setFormData({date:iso(date)});
    setError('');
  };

  const changeMonth = (offset: number) => {
    const newDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + offset, 1);
    setCurrentMonth(newDate);
    setFormData({date:''});
  };

  if(calendar.paused)return <section className="max-w-xl mx-auto my-12 p-6 bg-white rounded-2xl text-center">
    <h1 className="text-xl font-bold">{club.name}</h1>
    <p role="status" className="my-4">Novas reservas temporariamente indisponíveis. Os ingressos já confirmados continuam válidos.</p>
    <button className="text-teal-800 font-bold p-3" onClick={calendar.refresh}>Verificar novamente</button>
    <button className="p-3" onClick={()=>navigate('/')}>Ver outros clubes</button>
  </section>
  return (
    <div className="min-h-screen bg-slate-100/50 py-12 px-4">
      <div className="max-w-2xl mx-auto">
        <div className="bg-white rounded-[2rem] shadow-2xl border border-slate-200 overflow-hidden">
          {/* Custom Header with Stepper */}
          <div className="bg-teal-400 p-8 text-white relative">
            <button onClick={() => navigate(-1)} className="absolute right-6 top-6 text-white/80 hover:text-white">
              <ArrowLeft className="w-6 h-6" />
            </button>
            <h2 className="text-2xl font-bold mb-6">Day Use {club.name}</h2>
            <div className="flex items-center space-x-3">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold ${step === 1 ? 'bg-white text-teal-500' : 'bg-teal-300 text-white'}`}>1</div>
              <span className="text-xs sm:text-sm font-medium">Data</span>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold ${step === 2 ? 'bg-white text-teal-500' : 'bg-teal-300 text-white'}`}>2</div>
              <span className="text-xs sm:text-sm font-medium">Ingressos</span>
            </div>
          </div>

          {step === 1 && (
            <div className="p-8">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-8 text-[10px] sm:text-xs font-bold uppercase text-slate-400">
                <div className="flex items-center"><span className="w-6 h-4 bg-teal-500 rounded-sm mr-2"></span>Disponível</div>
                <div className="flex items-center"><span className="w-6 h-4 border-2 border-blue-400 rounded-sm mr-2"></span>Hoje</div>
                <div className="flex items-center"><span className="w-6 h-4 bg-slate-200 rounded-sm mr-2"></span>Indisponível</div>
                <span className="text-red-800">× Bloqueado</span><span className="text-amber-800">0 Lotado</span>
              </div>

              <div className="flex items-center justify-between mb-8">
                <button onClick={() => changeMonth(-1)} className="p-2 text-slate-400"><ChevronLeft className="w-6 h-6" /></button>
                <h3 className="text-xl font-bold text-slate-700">{capitalizedMonth}</h3>
                <button onClick={() => changeMonth(1)} className="p-2 text-slate-400"><ChevronRight className="w-6 h-6" /></button>
              </div>

              <div className="grid grid-cols-7 gap-1 mb-2 text-center text-xs font-bold text-slate-900">
                {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(d => <div key={d}>{d}</div>)}
              </div>

              <div className="grid grid-cols-7 gap-2">
                {daysInMonth.map((date, idx) => {
                  if (!date) return <div key={idx} className="h-12" />;
                  const day=calendar.days.find(d=>d.day===iso(date));
                  const blocked=day?.blocked;
                  const full=day?.left===0&&!blocked;
                  const isDatePast = isPast(date)||blocked||full||!calendar.ready;
                  const label=isPast(date)?'Indisponível':blocked?'Bloqueado':full?'Lotado':day?.left===1?'1 vaga livre':day?.left!=null?day.left+' vagas livres':'Disponível';
                  const isDateSelected = isSelected(date);
                  const isDateToday = isToday(date);
                  return (
                    <button
                      key={idx}
                      disabled={isDatePast}
                      title={label}
                      aria-label={date.toLocaleDateString('pt-BR')+' '+label}
                      aria-pressed={isDateSelected}
                      onClick={() => handleDateSelect(date)}
                      className={`h-12 sm:h-14 rounded-md flex items-center justify-center text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${blocked ? 'bg-red-50 text-red-800' : full ? 'bg-amber-100 text-amber-900' : isDatePast ? 'bg-slate-50 text-slate-300' : isDateSelected ? 'bg-teal-700 text-white border-4 border-orange-500' : 'bg-teal-500/80 text-white hover:bg-teal-600 hover:ring-2 hover:ring-orange-500'} ${isDateToday && !isDateSelected ? 'border-2 border-blue-400' : ''}`}
                    >
                      <span>{date.getDate()}
                        {!isPast(date) && day?.left!=null && <span className="block text-[10px] leading-3">{blocked?'×':full?'0':day.left}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-12">
                {calendar.failed ? <button className="mb-4 text-red-700" onClick={calendar.refresh}>Erro ao consultar vagas. Tentar novamente</button> :
                  <p className="text-sm mb-3 text-slate-600">{!calendar.ready?'Consultando disponibilidade…':selected?.left!=null?selected.blocked?'Data bloqueada':selected.left===1?'1 vaga disponível':selected.left+' vagas disponíveis':calendar.days.some(d=>d.left!==null)?'O número abaixo do dia indica as vagas restantes.':'Escolha a data da sua visita.'}</p>}
                <button disabled={!formData.date || !available} onClick={handleNext} className="w-full bg-orange-500 text-white py-4 rounded-xl font-bold uppercase tracking-widest hover:bg-orange-600 shadow-lg disabled:opacity-50 transition-all">
                  Prosseguir
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="p-8">
              <div className="mb-6 pb-4 border-b">
                <h3 className="text-slate-400 text-xs font-bold uppercase mb-1">Data Selecionada</h3>
                <p className="text-xl font-bold text-slate-800">{formData.date.split('-').reverse().join('/')}</p>
              </div>

              {selected?.left!=null && <p className="mb-4 text-teal-800 font-semibold">{selected.blocked?'Data bloqueada':selected.left===1?'1 vaga disponível':selected.left+' vagas disponíveis'}</p>}
              {!enough && <p role="alert" className="text-red-700 mb-4">{calendar.failed?'Falha ao consultar vagas. Volte e tente novamente.':'Reduza os ingressos ou escolha outra data.'}</p>}
              <div className="space-y-10">
                {/* Ingresso Adulto */}
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <h4 className="font-bold text-slate-800">Ingresso Adulto</h4>
                    <p className="text-sm text-teal-600 font-bold">R$ {prices.adult.toFixed(2).replace('.', ',')}</p>
                    <p className="text-xs text-slate-400 mt-1">Day Use adulto sem churrasqueira</p>
                  </div>
                  <div className="flex items-center space-x-4 bg-slate-50 p-2 rounded-xl">
                    <button onClick={() => handleQuantity('adult', -1)} className="p-1 rounded-full bg-white border border-slate-200 text-slate-400 hover:text-teal-500"><Minus className="w-4 h-4" /></button>
                    <span className="font-bold w-4 text-center">{quantities.adult}</span>
                    <button disabled={quantities.adult>=available} aria-label="Adicionar adulto" onClick={() => handleQuantity('adult', 1)} className="p-1 rounded-full bg-white border border-slate-200 text-slate-400 hover:text-teal-500"><Plus className="w-4 h-4" /></button>
                  </div>
                </div>

                {/* Moto */}
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <h4 className="font-bold text-slate-800">Estacionamento moto</h4>
                    <p className="text-sm text-teal-600 font-bold">R$ {prices.moto.toFixed(2)}</p>
                  </div>
                  <div className="flex items-center space-x-4 bg-slate-50 p-2 rounded-xl">
                    <button onClick={() => handleQuantity('moto', -1)} className="p-1 rounded-full bg-white border border-slate-200 text-slate-400 hover:text-teal-500"><Minus className="w-4 h-4" /></button>
                    <span className="font-bold w-4 text-center">{quantities.moto}</span>
                    <button onClick={() => handleQuantity('moto', 1)} className="p-1 rounded-full bg-white border border-slate-200 text-slate-400 hover:text-teal-500"><Plus className="w-4 h-4" /></button>
                  </div>
                </div>

                <p className="text-sm text-slate-500">Ingressos infantis e vagas para carros esgotados.</p>
              </div>

              <div className="mt-6 pt-6 border-t">
                <div className="flex justify-between items-center mb-6">
                  <span className="text-slate-500 font-medium">Total:</span>
                  <span className="text-3xl font-bold text-teal-600">{totalPrice.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</span>
                </div>
                <p className="mb-4 text-sm text-slate-600">Na InfinitePay, confirme o contato e escolha Pix para ver o QR Code ou pague com cartão.</p>
                {totalPrice > 0 && Math.round(totalPrice * 100) < 100 ?
                  <p role="status" className="mb-4 font-medium text-orange-800">O pagamento mínimo da InfinitePay é R$ 1,00, inclusive no Pix.</p>
                  : error && <p role="alert" className="mb-4 text-red-700">{error}</p>}
                <div className="flex gap-4">
                  <button disabled={busy} onClick={handleBack} className="flex-1 border border-slate-200 py-4 rounded-xl font-bold uppercase text-slate-400 hover:bg-slate-50">Voltar</button>
                  <button disabled={busy || !enough || !quantities.adult || Math.round(totalPrice * 100) < 100} onClick={handleCompletePayment} className="flex-[2] bg-orange-500 text-white py-4 rounded-xl font-bold uppercase tracking-widest hover:bg-orange-600 shadow-lg disabled:opacity-50">
                    {busy ? 'Abrindo…' : 'Pagar agora'}
                  </button>
                </div>
              </div>
            </div>
          )}


        </div>
      </div>
    </div>
  );
};

export default BookingPage;
