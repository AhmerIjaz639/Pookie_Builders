import { useEffect, useRef, useState } from 'react';
import { Activity, Bot, CalendarDays, ChevronRight, CircleUserRound, Clock3, LayoutDashboard, LogOut, Menu, MessageSquareText, RefreshCw, RotateCcw, Search, Send, ShieldCheck, Stethoscope, UserRound, X, Eye, EyeOff, AlertTriangle, CheckCircle2, UsersRound } from 'lucide-react';
import { api } from './api';

type User={id:string;name:string;email:string;role:'PATIENT'|'RECEPTION'|'DOCTOR'};
type Appointment={id:string;doctor:string;specialty:string;start:string;status:string;reason?:string;patientName:string};
type Chat={role:'PATIENT'|'ASSISTANT';content:string;createdAt:string};
type Proposal={id:string;action:string;oldSlot?:string;newSlot?:string;oldDoctor?:string;newDoctor?:string;expiresAt:number};

const icons={Dashboard:LayoutDashboard,Assistant:MessageSquareText,Appointments:CalendarDays,Profile:CircleUserRound};

function formatAppointment(a:string) {
  const d=new Date(a);
  return d.toLocaleString('en-GB',{weekday:'short',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Karachi'});
}
function timeOnly(a:string){return a.match(/T(\d{2}:\d{2})/)?.[1]||'';}

function Login({onLogin}:{onLogin:(u:User)=>void}) {
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [show,setShow]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  async function submit(e:any){
    e.preventDefault();setLoading(true);setError('');
    const data=await api('/api/auth/login',{method:'POST',body:JSON.stringify({email,password})});
    setLoading(false);
    if(!data.success)return setError(data.error||'Login failed.');
    onLogin(data.user);
  }
  return <main className="login-page">
    <section className="login-visual">
      <div className="brand brand-light"><div className="brand-mark"><Activity/></div><div><strong>ShifaCare</strong><span>Family Clinic</span></div></div>
      <div className="visual-copy"><span className="eyebrow">Care, coordinated</span><h1>Healthcare that feels<br/><em>personal.</em></h1><p>Book, manage, and discuss appointments with an AI assistant that keeps every detail accurate and secure.</p></div>
      <div className="doctor-illustration" aria-hidden="true"><div className="portrait"><Stethoscope/><span className="pulse-dot"/></div></div>
      <div className="visual-note"><ShieldCheck/><div><strong>Private & secure</strong><span>Session-protected patient access</span></div></div>
    </section>
    <section className="login-panel">
      <form className="login-card" onSubmit={submit}>
        <div className="mobile-brand brand"><div className="brand-mark"><Activity/></div><div><strong>ShifaCare</strong><span>Family Clinic</span></div></div>
        <span className="eyebrow">Welcome back</span>
        <h2>Sign in to your account</h2>
        <p className="muted">Manage appointments and speak with the clinic assistant.</p>
        {error&&<div className="alert error" role="alert"><AlertTriangle/><span>{error}</span></div>}
        <label>Email address<input value={email} onChange={e=>setEmail(e.target.value)} type="email" placeholder="name@example.com" required autoComplete="username"/></label>
        <label>Password<div className="password-field"><input value={password} onChange={e=>setPassword(e.target.value)} type={show?'text':'password'} placeholder="Enter your password" required autoComplete="current-password"/><button type="button" aria-label={show?'Hide password':'Show password'} onClick={()=>setShow(!show)}>{show?<EyeOff/>:<Eye/>}</button></div></label>
        <button className="primary-btn login-btn" disabled={loading}>{loading?<><span className="spinner"/>Signing in…</>:<>Sign in <ChevronRight/></>}</button>
        <div className="demo-helper"><strong>Demo access</strong><div><button type="button" onClick={()=>{setEmail('bilal@shifacare.example');setPassword('Demo123!')}}>Patient: Bilal</button><button type="button" onClick={()=>{setEmail('reception@shifacare.example');setPassword('Demo123!')}}>Reception</button></div></div>
      </form>
    </section>
  </main>;
}

function Sidebar({user,onLogout,active,setActive}:{user:User,onLogout:()=>void,active:string,setActive:(v:string)=>void}) {
  const [open,setOpen]=useState(false);
  const items=user.role==='RECEPTION'?[]:['Dashboard','AI Assistant','My Appointments','Profile'];
  return <>
    <header className="mobile-header"><button onClick={()=>setOpen(true)} aria-label="Open menu"><Menu/></button><div className="brand"><div className="brand-mark"><Activity/></div><div><strong>ShifaCare</strong></div></div></header>
    {open&&<div className="backdrop" onClick={()=>setOpen(false)}/>}
    <aside className={`sidebar ${open?'open':''}`}>
      <button className="close-menu" onClick={()=>setOpen(false)} aria-label="Close menu"><X/></button>
      <div className="brand"><div className="brand-mark"><Activity/></div><div><strong>ShifaCare</strong><span>Family Clinic</span></div></div>
      <nav>{items.map(label=>{
        const Icon=(icons as any)[label.replace('AI ','')==='Assistant'?'Assistant':label==='My Appointments'?'Appointments':label]||LayoutDashboard;
        return <button key={label} className={active===label?'active':''} onClick={()=>{setActive(label);setOpen(false)}}><Icon/><span>{label}</span></button>;
      })}{user.role==='RECEPTION'&&<button className="active"><LayoutDashboard/><span>Reception</span></button>}</nav>
      <div className="sidebar-user"><div className="avatar">{user.name.split(' ').map(x=>x[0]).slice(0,2).join('')}</div><div><strong>{user.name}</strong><span>{user.role==='RECEPTION'?'Reception team':user.role==='DOCTOR'?'Doctor':'Patient'}</span></div></div>
      <button className="logout" onClick={onLogout}><LogOut/><span>Log out</span></button>
    </aside>
  </>;
}

function AppointmentCard({a,compact=false}:{a:Appointment,compact?:boolean}) {
  const d=new Date(a.start);
  return <article className={`appointment-card ${compact?'compact':''}`}>
    <div className="date-tile"><strong>{d.toLocaleDateString('en-GB',{day:'2-digit',timeZone:'Asia/Karachi'})}</strong><span>{d.toLocaleDateString('en-GB',{month:'short',timeZone:'Asia/Karachi'}).toUpperCase()}</span></div>
    <div className="appointment-info"><span className="status"><span/> {a.status}</span><h3>{a.doctor}</h3><p>{a.specialty}</p><div><Clock3/> {formatAppointment(a.start)}{a.reason&&<span className="reason"> · {a.reason}</span>}</div></div>
  </article>;
}

function ProposalCard({proposal,onConfirm,onCancel,loading}:{proposal:Proposal,onConfirm:()=>void,onCancel:()=>void,loading:boolean}) {
  return <div className="proposal-card">
    {proposal.action==='CANCEL'?<>
      <div className="proposal-head"><AlertTriangle/><div><strong>Cancel appointment</strong><span>Please confirm cancellation</span></div></div>
      <div className="proposal-route"><div><span>Current appointment</span><strong>{proposal.oldDoctor||'Doctor'}</strong><p>{proposal.oldSlot}</p></div></div>
    </>:<>
      <div className="proposal-head"><CalendarDays/><div><strong>{proposal.action==='RESCHEDULE'?'Reschedule appointment':'Book appointment'}</strong><span>Ready for confirmation</span></div></div>
      {proposal.oldSlot&&<div className="proposal-route"><div><span>Old appointment</span><strong>{proposal.oldDoctor||'Doctor'}</strong><p>{proposal.oldSlot}</p></div><ChevronRight/><div><span>New appointment</span><strong>{proposal.newDoctor||'Doctor'}</strong><p>{proposal.newSlot}</p></div></div>}
      {!proposal.oldSlot&&<div className="proposal-simple"><strong>{proposal.newDoctor}</strong><p>{proposal.newSlot}</p></div>}
    </>}
    <div className="proposal-actions"><button className="secondary-btn" onClick={onCancel} disabled={loading}>Cancel</button><button className="primary-btn" onClick={onConfirm} disabled={loading}>{loading?<><span className="spinner"/>Confirming…</>:<><CheckCircle2/> Confirm</>}</button></div>
  </div>;
}

function PatientApp({user,onLogout}:{user:User,onLogout:()=>void}) {
  const [active,setActive]=useState('Dashboard');
  const [appointments,setAppointments]=useState<Appointment[]>([]);
  const [messages,setMessages]=useState<Chat[]>([]);
  const [input,setInput]=useState('');
  const [proposal,setProposal]=useState<Proposal|null>(null);
  const [alternatives,setAlternatives]=useState<any[]>([]);
  const [typing,setTyping]=useState(false);
  const [actionLoading,setActionLoading]=useState(false);
  const [error,setError]=useState('');
  const chatEnd=useRef<HTMLDivElement>(null);

  async function refresh(){
    const data=await api('/api/appointments/me');
    if(data.success)setAppointments(data.appointments);
  }
  async function loadHistory(){
    const data=await api('/api/chat/history');
    if(data.success){
      setMessages(data.messages.map((m:any)=>({...m,role:m.role==='PATIENT'?'PATIENT':'ASSISTANT'})));
      if(data.proposal)setProposal(data.proposal);
    }
  }
  useEffect(()=>{refresh();loadHistory();},[]);
  useEffect(()=>{chatEnd.current?.scrollIntoView({behavior:'smooth'})},[messages,typing,proposal]);

  async function send(text=input){
    if(!text.trim())return;
    setInput('');setError('');setAlternatives([]);setTyping(true);
    setMessages(m=>[...m,{role:'PATIENT',content:text,createdAt:new Date().toISOString()}]);
    const data=await api('/api/chat/message',{method:'POST',body:JSON.stringify({message:text})});
    setTyping(false);
    if(!data.success&&data.error)setError(data.error);
    if(data.message)setMessages(m=>[...m,{role:'ASSISTANT',content:data.message,createdAt:new Date().toISOString()}]);
    if(data.proposal)setProposal(data.proposal);else setProposal(null);
    if(data.alternatives)setAlternatives(data.alternatives);
    if(data.appointments)setAppointments(data.appointments);else await refresh();
  }
  async function confirm(){
    if(!proposal)return;
    setActionLoading(true);setError('');
    const data=await api('/api/appointments/confirm',{method:'POST',body:JSON.stringify({proposalId:proposal.id})});
    setActionLoading(false);
    if(!data.success)return setError(data.error||'Confirmation failed.');
    setProposal(null);setAlternatives([]);await refresh();
    if(data.message)setMessages(m=>[...m,{role:'ASSISTANT',content:data.message,createdAt:new Date().toISOString()}]);
  }
  async function cancelProposal(){
    if(proposal)await api('/api/appointments/cancel',{method:'POST',body:JSON.stringify({proposalId:proposal.id})});
    setProposal(null);setAlternatives([]);
    setMessages(m=>[...m,{role:'ASSISTANT',content:'Cancelled. No appointment changes were saved.',createdAt:new Date().toISOString()}]);
  }
  async function selectSlot(slot:any){
    await send(`Please book the offered slot ${slot.start.slice(0,10)} at ${timeOnly(slot.start)}.`);
  }

  const prompts=['Book an appointment','Reschedule my appointment','Cancel my appointment','Show my appointments','Find available doctors'];
  return <div className="app-shell">
    <Sidebar user={user} onLogout={onLogout} active={active} setActive={setActive}/>
    <main className="main-content">
      <header className="topbar"><div><span className="eyebrow">Tuesday, 15 December 2026</span><h1>{active==='Dashboard'?`Good morning, ${user.name.split(' ')[0]}`:active}</h1></div><div className="clinic-date"><CalendarDays/><div><span>Clinic date</span><strong>Tue 15 Dec 2026</strong></div></div></header>
      {active==='Profile'?<section className="profile-card"><div className="large-avatar">{user.name.split(' ').map(x=>x[0]).join('')}</div><h2>{user.name}</h2><p>{user.email}</p><span className="status"><span/> Patient account</span></section>:
      active==='My Appointments'?<section className="appointments-page"><div className="section-head"><div><span className="eyebrow">Your schedule</span><h2>My appointments</h2></div><button className="secondary-btn" onClick={refresh}><RefreshCw/> Refresh</button></div>{appointments.length?appointments.map(a=><AppointmentCard key={a.id} a={a}/>):<div className="empty-state"><CalendarDays/><h3>No appointments yet</h3><p>Ask ShifaCare’s assistant to book your first visit.</p></div>}</section>:
      <div className="dashboard-grid">
        <section className="chat-card">
          <div className="chat-header"><div className="ai-avatar"><Bot/></div><div><strong>ShifaCare Assistant</strong><span><i/> Available online</span></div><button aria-label="Refresh chat" onClick={loadHistory}><RefreshCw/></button></div>
          <div className="messages">
            {messages.length===0&&<div className="chat-welcome"><div className="welcome-icon"><Stethoscope/></div><h3>How can I help you today?</h3><p>I can book, reschedule, or cancel an appointment.</p><div className="prompt-grid">{prompts.slice(0,4).map(p=><button key={p} onClick={()=>send(p)}>{p}<ChevronRight/></button>)}</div></div>}
            {messages.map((m,i)=><div key={i} className={`message-row ${m.role==='PATIENT'?'patient':''}`}>{m.role==='ASSISTANT'&&<div className="message-avatar"><Bot/></div>}<div className="bubble"><p>{m.content}</p><time>{new Date(m.createdAt).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}</time></div></div>)}
            {typing&&<div className="message-row"><div className="message-avatar"><Bot/></div><div className="bubble typing"><span/><span/><span/></div></div>}
            {proposal&&<ProposalCard proposal={proposal} onConfirm={confirm} onCancel={cancelProposal} loading={actionLoading}/>}
            {alternatives.length>0&&<div className="slot-options"><span>Available alternatives</span>{alternatives.map((s,i)=><button key={i} onClick={()=>selectSlot(s)}><CalendarDays/><div><strong>{formatAppointment(s.start)}</strong><small>Choose this slot</small></div><ChevronRight/></button>)}</div>}
            {error&&<div className="alert error" role="alert"><AlertTriangle/><span>{error}</span></div>}
            <div ref={chatEnd}/>
          </div>
          <form className="chat-input" onSubmit={e=>{e.preventDefault();send()}}><input value={input} onChange={e=>setInput(e.target.value)} placeholder="Ask about an appointment…" aria-label="Message"/><button disabled={!input.trim()} aria-label="Send message"><Send/></button></form>
        </section>
        <aside className="right-panel">
          <div className="summary-card"><div className="section-head"><div><span className="eyebrow">Today</span><h2>Your appointments</h2></div><button onClick={()=>setActive('My Appointments')}>View all</button></div>{appointments.filter(a=>a.status==='BOOKED').length?appointments.filter(a=>a.status==='BOOKED').slice(0,2).map(a=><AppointmentCard key={a.id} a={a} compact/>):<div className="mini-empty"><CalendarDays/><div><strong>No upcoming visits</strong><span>Talk to the assistant to book.</span></div></div>}</div>
          <div className="quick-card"><div className="quick-icon"><Stethoscope/></div><div><strong>Need care today?</strong><p>Use the assistant to find the next available slot.</p><button onClick={()=>send('Find available doctors')}>Find a doctor <ChevronRight/></button></div></div>
        </aside>
      </div>}
    </main>
  </div>;
}

function ReceptionApp({user,onLogout}:{user:User,onLogout:()=>void}) {
  const [appointments,setAppointments]=useState<Appointment[]>([]);
  const [history,setHistory]=useState<any[]>([]);
  const [doctor,setDoctor]=useState('');
  const [date,setDate]=useState('');
  const [resetOpen,setResetOpen]=useState(false);
  const [loading,setLoading]=useState(false);
  const [notice,setNotice]=useState('');

  async function load(){
    const qs=new URLSearchParams();
    if(doctor)qs.set('doctorId',doctor);
    if(date)qs.set('date',date);
    const [a,h]=await Promise.all([api('/api/reception/appointments?'+qs),api('/api/reception/history')]);
    if(a.success)setAppointments(a.appointments);
    if(h.success)setHistory(h.history);
  }
  useEffect(()=>{load()},[doctor,date]);
  async function reset(){
    setLoading(true);
    const data=await api('/api/reception/reset',{method:'POST',body:'{}'});
    setLoading(false);setResetOpen(false);
    if(data.success){setNotice(data.message);await load();}
  }
  const booked=appointments.filter(a=>a.status==='BOOKED').length;
  const cancelled=appointments.filter(a=>a.status==='CANCELLED').length;
  return <div className="app-shell reception-shell">
    <Sidebar user={user} onLogout={onLogout} active="Reception" setActive={()=>{}}/>
    <main className="main-content reception-main">
      <header className="topbar"><div><span className="eyebrow">Reception desk</span><h1>Clinic overview</h1></div><div className="clinic-date"><CalendarDays/><div><span>Clinic date</span><strong>Tue 15 Dec 2026</strong></div></div></header>
      {notice&&<div className="alert success" role="status"><CheckCircle2/><span>{notice}</span><button onClick={()=>setNotice('')}><X/></button></div>}
      <section className="stats-grid">
        <div className="stat-card"><div className="stat-icon navy"><UsersRound/></div><div><span>Total appointments</span><strong>{appointments.length}</strong></div></div>
        <div className="stat-card"><div className="stat-icon mint"><CalendarDays/></div><div><span>Booked</span><strong>{booked}</strong></div></div>
        <div className="stat-card"><div className="stat-icon red"><X/></div><div><span>Cancelled</span><strong>{cancelled}</strong></div></div>
      </section>
      <section className="table-card">
        <div className="table-toolbar"><div><span className="eyebrow">Schedule</span><h2>Appointments</h2></div><div className="filters"><label><Search/><select value={doctor} onChange={e=>setDoctor(e.target.value)} aria-label="Filter by doctor"><option value="">All doctors</option><option value="nadia">Dr. Nadia Rehman</option><option value="kashif">Dr. Kashif Mir</option><option value="amna">Dr. Amna Farooq</option></select></label><label><CalendarDays/><input type="date" value={date} onChange={e=>setDate(e.target.value)} aria-label="Filter by date"/></label><button className="reset-btn" onClick={()=>setResetOpen(true)}><RotateCcw/> Reset demo data</button></div></div>
        {appointments.length?<div className="table-wrap"><table><thead><tr><th>Patient</th><th>Doctor</th><th>Specialty</th><th>Date & time</th><th>Status</th></tr></thead><tbody>{appointments.map(a=><tr key={a.id}><td><div className="table-person"><div className="small-avatar">{a.patientName.split(' ').map(x=>x[0]).join('')}</div><strong>{a.patientName}</strong></div></td><td>{a.doctor}</td><td>{a.specialty}</td><td>{formatAppointment(a.start)}</td><td><span className={`table-status ${a.status.toLowerCase()}`}>{a.status}</span></td></tr>)}</tbody></table></div>:<div className="empty-state"><CalendarDays/><h3>No appointments found</h3><p>Try changing the filters or reset demo data.</p></div>}
      </section>
      <section className="history-card"><div className="section-head"><div><span className="eyebrow">Audit trail</span><h2>Change history</h2></div></div>{history.length?<div className="history-list">{history.slice(0,8).map(h=><div className="history-row" key={h.id}><div className="history-dot"/><div><strong>{h.action}</strong><p>{h.oldStart?`From ${formatAppointment(h.oldStart)} `:''}{h.newStart?`to ${formatAppointment(h.newStart)}`:''}</p></div><time>{h.byName}</time></div>)}</div>:<p className="muted">No appointment changes yet.</p>}</section>
    </main>
    {resetOpen&&<div className="modal-backdrop" role="presentation" onMouseDown={e=>e.target===e.currentTarget&&setResetOpen(false)}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="reset-title"><div className="modal-icon"><RotateCcw/></div><h2 id="reset-title">Reset demo data?</h2><p>This removes all appointments and chats, then restores the exact initial seed appointments.</p><div className="proposal-actions"><button className="secondary-btn" onClick={()=>setResetOpen(false)}>Keep current data</button><button className="danger-btn" onClick={reset} disabled={loading}>{loading?'Resetting…':'Reset demo data'}</button></div></div></div>}
  </div>;
}

export default function App(){
  const [user,setUser]=useState<User|null>(null);
  const [loading,setLoading]=useState(true);
  useEffect(()=>{api('/api/auth/me').then(d=>{if(d.success)setUser(d.user);setLoading(false)}).catch(()=>setLoading(false));},[]);
  async function logout(){await api('/api/auth/logout',{method:'POST',body:'{}'});setUser(null);}
  if(loading)return <main className="loading-screen"><div className="brand"><div className="brand-mark"><Activity/></div><div><strong>ShifaCare</strong></div></div><span className="spinner"/> </main>;
  if(!user)return <Login onLogin={setUser}/>;
  return user.role==='RECEPTION'?<ReceptionApp user={user} onLogout={logout}/>:<PatientApp user={user} onLogout={logout}/>;
}
