import {supabase, profile, settingPassword} from './auth';

import React, { useState, createContext, useContext, useEffect } from 'react';
import { Routes, Route, Navigate, Link } from 'react-router-dom';
import { Club, Booking, User } from './types';
import { INITIAL_CLUBS } from './mockData';

// Pages
import Home from './pages/Home';
import ClubDetail from './pages/ClubDetail';
import BookingPage from './pages/BookingPage';
import AdminLogin from './pages/AdminLogin';
import AdminDashboard from './pages/AdminDashboard';
import AdminClubs from './pages/AdminClubs';
import AdminBookings from './pages/AdminBookings';

// Components
import Navbar from './components/Navbar';
import Footer from './components/Footer';

interface AppContextType {
  clubs: Club[];
  bookings: Booking[];
  currentUser: User | null;
  setClubs: React.Dispatch<React.SetStateAction<Club[]>>;
  authReady: boolean;
  authError: string;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider');
  return context;
};

const App: React.FC = () => {
  const [clubs, setClubs] = useState<Club[]>(supabase ? [] : INITIAL_CLUBS);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authReady,setAuthReady] = useState(!supabase);
  const [authError,setAuthError] = useState('');
  const [catalogReady,setCatalogReady] = useState(!supabase);
  const [dataError,setDataError] = useState('');
  const [recovering,setRecovering] = useState(settingPassword);

  useEffect(() => {
    if (!supabase) return;
    let generation = 0;
    const {data} = supabase.auth.onAuthStateChange((event,session)=>{
      const version = ++generation;
      if (event==='PASSWORD_RECOVERY') setRecovering(true);
      if (!session) {
        setCurrentUser(null); setBookings([]); setAuthReady(true); setRecovering(false);
        setAuthError('');
        return;
      }
      // Complete the auth event before issuing database requests.
      setTimeout(async ()=>{
        if (generation!==version) return;
        try {
          const user = await profile(session.user.id,session.user.email || '');
          if (generation!==version) return;
          setBookings([]);
          setCurrentUser(user);
          setAuthError(user ? '' : 'Esta conta ainda não tem acesso a um clube.');
        } catch {
          if (generation!==version) return;
          setCurrentUser(null);
          setAuthError('Não foi possível verificar suas permissões.');
        } finally { if (generation===version) setAuthReady(true); }
      },0);
    });
    return ()=>{generation++;data.subscription.unsubscribe()};
  },[]);

  useEffect(()=>{
    let active=true;
    async function refresh() {
      try {
        if (!supabase) {
          const res=await fetch('/api/infinitepay/prices');
          const prices=await res.json();
          if(active) setClubs(INITIAL_CLUBS.map(c=>({...c,prices:prices[c.id] || c.prices})));
          return;
        }
        const catalog=await supabase.from('clubs').select('*').order('id');
        if(catalog.error) throw catalog.error;
        if(!active) return;
        setClubs(catalog.data);setCatalogReady(true);
        if(currentUser) {
          const rows:any[]=[];
          for(let offset=0;;offset+=500){
            const page=await supabase.from('bookings')
              .select('id,club,amount,details,paid_at,expires,created_at')
              .order('created_at').order('id').range(offset,offset+499);
            if(page.error) throw page.error;
            rows.push(...page.data);
            if(page.data.length<500) break;
          }
          if(!active) return;
          setBookings(rows.filter(b=>b.paid_at || b.expires>Date.now()).map(b=>({
            id:b.id,clubId:b.club,clubName:catalog.data.find(c=>c.id===b.club)?.name || 'Clube arquivado',
            date:b.details.date,userName:b.id.slice(0,8),userEmail:'',
            timeSlot:b.details.quantities.adult+' adulto(s) • '+b.details.quantities.moto+' moto(s)',
            totalPrice:b.amount/100,status:b.paid_at?'paid':'pending'
          })));
        }
        setDataError('');
      } catch {if(active) setDataError('Falha ao atualizar os dados. Recarregue a página.')}
    }
    refresh();
    window.addEventListener('focus',refresh);
    return ()=>{active=false;window.removeEventListener('focus',refresh)};
  },[currentUser]);

  return (
    <AppContext.Provider value={{
      clubs, bookings, currentUser, setClubs, authReady, authError
    }}>
      <div className="flex flex-col min-h-screen">
        <Navbar />
        {dataError && <p role="alert" className="p-4 text-center text-red-700">{dataError}</p>}
        <main className="flex-grow">
          {recovering ? <AdminLogin recovery onDone={()=>{setRecovering(false);location.hash='/admin/login'}}/> : <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/club/:id" element={catalogReady?<ClubDetail/>:<p className="p-8">Carregando clube…</p>} />
            <Route path="/club/:id/book" element={catalogReady?<BookingPage/>:<p className="p-8">Carregando clube…</p>} />
            <Route path="/admin/login" element={<AdminLogin />} />
            
            {/* Protected Admin Routes */}
            <Route 
              path="/admin/*" 
              element={!authReady ? <p className="p-8">Verificando acesso…</p> : currentUser ? (
                <Routes>
                  <Route path="dashboard" element={<AdminDashboard />} />
                  <Route path="clubs" element={<AdminClubs />} />
                  <Route path="bookings" element={<AdminBookings />} />
                  <Route path="*" element={<Navigate to="dashboard" replace />} />
                </Routes>
              ) : <Navigate to="/admin/login" replace />} 
            />
          </Routes>}
        </main>
        <Footer />
      </div>
    </AppContext.Provider>
  );
};

export default App;
