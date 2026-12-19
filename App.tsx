import Billing from './pages/Billing';
import Reports from './pages/Reports';
import Gate from './pages/Gate';
import {bookingModel} from './finance.mjs';
import Capacity from './pages/Capacity';
import AdminNav from './components/AdminNav';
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
  refresh: () => void;
  lastSync: number;
  loading: boolean;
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
  const [loadedFor,setLoadedFor] = useState('');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authReady,setAuthReady] = useState(!supabase);
  const [authError,setAuthError] = useState('');
  const [catalogReady,setCatalogReady] = useState(!supabase);
  const [lastSync,setLastSync] = useState(0);
  const [loading,setLoading] = useState(true);
  const [version,refresh] = React.useReducer(n=>n+1,0);
  const [dataError,setDataError] = useState('');
  const [recovering,setRecovering] = useState(settingPassword);

  useEffect(() => {
    if (!supabase) return;
    let generation = 0;
    const {data} = supabase.auth.onAuthStateChange((event,session)=>{
      const version = ++generation;
      if (event==='PASSWORD_RECOVERY') setRecovering(true);
      if (!session) {
        setCurrentUser(null); setBookings([]); setLastSync(0); setAuthReady(true); setRecovering(false);
        setAuthError('');
        return;
      }
      // Complete the auth event before issuing database requests.
      setTimeout(async ()=>{
        if (generation!==version) return;
        try {
          const user = await profile(session.user.id,session.user.email || '');
          if (generation!==version) return;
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
    let pending=false;
    async function reload() {
      if(pending) return;
      pending=true;
      if(currentUser) setLoading(true);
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
              .select('id,club,amount,details,paid_at,expires,created_at,needs_review,revision,visit_date,internal_note,changes,cancelled_at,cancelled_by,cancellation_reason')
              .order('created_at').order('id').range(offset,offset+499);
            if(page.error) throw page.error;
            rows.push(...page.data);
            if(page.data.length<500) break;
          }
          if(!active) return;
          setBookings(rows.map(row=>bookingModel(row,catalog.data)));
          setLoadedFor(currentUser.id);
          setLastSync(Date.now());
        }
        setDataError('');
      } catch {if(active) setDataError('Falha ao atualizar os dados. Recarregue a página.')}
      finally {pending=false;if(active)setLoading(false);}
    }
    reload();
    const timer=currentUser ? window.setInterval(()=>{if(!document.hidden)reload()},60000) : undefined;
    window.addEventListener('focus',reload);
    return ()=>{active=false;window.clearInterval(timer);window.removeEventListener('focus',reload)};
  },[currentUser,version]);

  return (
    <AppContext.Provider value={{
      clubs, bookings:currentUser && currentUser.id===loadedFor ? bookings.filter(b=>currentUser.role==='admin'||currentUser.managedClubId===b.clubId) : [],
      currentUser, setClubs, authReady, authError, lastSync:currentUser?.id===loadedFor ? lastSync : 0, loading, refresh
    }}>
      <div className="flex flex-col min-h-screen">
        <Navbar />
        {currentUser && !recovering && <AdminNav/>}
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
                  <Route path="billing" element={<Billing />} />
                  <Route path="reports" element={<Reports />} />
                  <Route path="gate" element={<Gate />} />
                  <Route path="capacity" element={<Capacity />} />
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
