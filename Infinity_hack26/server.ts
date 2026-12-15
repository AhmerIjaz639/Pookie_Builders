import express, { NextFunction, Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import crypto from 'crypto';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { sqlite, DOCTORS, Doctor, hashPassword, verifyPassword } from './server/db.js';

dotenv.config();

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

const PORT = Number(process.env.PORT || 3000);
const CLINIC_TODAY = process.env.CLINIC_TODAY || '2026-12-15';

interface AuthUser { id: string; name: string; email: string; role: 'PATIENT' | 'RECEPTION' | 'DOCTOR' }
type Proposal = { id: string; action: 'CREATE' | 'RESCHEDULE' | 'CANCEL'; doctorId: string; oldStart?: string; newStart?: string; appointmentId?: string; expiresAt: number };

function safeUser(row: any): AuthUser {
  return { id: row.id, name: row.name, email: row.email, role: row.role };
}

function seed(reset = false) {
  const tx = sqlite.transaction(() => {
    if (reset) {
      sqlite.prepare('DELETE FROM sessions').run();
      sqlite.prepare('DELETE FROM change_logs').run();
      sqlite.prepare('DELETE FROM messages').run();
      sqlite.prepare('DELETE FROM conversations').run();
      sqlite.prepare('DELETE FROM appointments').run();
    }
    const count = (sqlite.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c;
    if (reset || count === 0) {
      if (reset) sqlite.prepare('DELETE FROM users').run();
      const users: Array<{id:string;name:string;email:string;role:string}> = [
        {id:'reception',name:'Reception Desk',email:'reception@shifacare.example',role:'RECEPTION'},
        {id:'bilal',name:'Bilal Hassan',email:'bilal@shifacare.example',role:'PATIENT'},
        {id:'usama',name:'Usama Tariq',email:'usama@shifacare.example',role:'PATIENT'},
        {id:'rabia',name:'Rabia Anwar',email:'rabia@shifacare.example',role:'PATIENT'},
        {id:'hira',name:'Hira Siddiqui',email:'hira@shifacare.example',role:'PATIENT'},
        {id:'nadia',name:'Dr. Nadia Rehman',email:'nadia@shifacare.example',role:'DOCTOR'},
        {id:'kashif',name:'Dr. Kashif Mir',email:'kashif@shifacare.example',role:'DOCTOR'},
        {id:'amna',name:'Dr. Amna Farooq',email:'amna@shifacare.example',role:'DOCTOR'},
      ];
      const ins = sqlite.prepare('INSERT OR REPLACE INTO users (id,name,email,role,passwordHash,passwordSalt) VALUES (?,?,?,?,?,?)');
      for (const u of users) {
        const {salt,hash} = hashPassword('Demo123!');
        ins.run(u.id,u.name,u.email,u.role,hash,salt);
      }
    }
    const appointmentCount = (sqlite.prepare('SELECT COUNT(*) AS c FROM appointments').get() as { c:number }).c;
    if (reset || appointmentCount === 0) {
      const ins = sqlite.prepare('INSERT INTO appointments (id,doctorId,patientId,start,status,reason,createdAt,updatedAt) VALUES (?,?,?,?,?,?,?,?)');
      ins.run('apt-bilal-nadia','nadia','bilal','2026-12-17T11:00:00+05:00','BOOKED','General consultation',new Date().toISOString(),new Date().toISOString());
      ins.run('apt-usama-kashif','kashif','usama','2026-12-16T16:00:00+05:00','BOOKED','Dental consultation',new Date().toISOString(),new Date().toISOString());
      ins.run('apt-rabia-amna','amna','rabia','2026-12-17T11:00:00+05:00','BOOKED','Child consultation',new Date().toISOString(),new Date().toISOString());
    }
  });
  tx();
}
seed();

function getUser(req: Request): AuthUser | null {
  const token = req.cookies?.shifacare_session;
  if (!token) return null;
  const session = sqlite.prepare('SELECT * FROM sessions WHERE token=? AND expiresAt>?').get(token, Date.now()) as any;
  if (!session) return null;
  const row = sqlite.prepare('SELECT id,name,email,role FROM users WHERE id=?').get(session.userId) as any;
  return row ? safeUser(row) : null;
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = getUser(req);
  if (!user) return res.status(401).json({ success:false, error:'Authentication required.' });
  (req as any).user = user;
  next();
}
function requireReception(req: Request, res: Response, next: NextFunction) {
  requireAuth(req,res, () => {
    if ((req as any).user.role !== 'RECEPTION') return res.status(403).json({ success:false, error:'Reception access required.' });
    next();
  });
}

app.post('/api/auth/login', (req,res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const row = sqlite.prepare('SELECT * FROM users WHERE lower(email)=?').get(email) as any;
  if (!row || !verifyPassword(password,row.passwordSalt,row.passwordHash)) {
    return res.status(401).json({ success:false, error:'Invalid email or password.' });
  }
  const token = crypto.randomBytes(32).toString('hex');
  sqlite.prepare('INSERT INTO sessions (token,userId,expiresAt) VALUES (?,?,?)').run(token,row.id,Date.now()+7*24*60*60*1000);
  res.cookie('shifacare_session',token,{httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',maxAge:7*24*60*60*1000});
  return res.json({ success:true, user:safeUser(row) });
});
app.post('/api/auth/logout', requireAuth, (req,res) => {
  const token = req.cookies?.shifacare_session;
  if (token) sqlite.prepare('DELETE FROM sessions WHERE token=?').run(token);
  res.clearCookie('shifacare_session');
  res.json({ success:true });
});
app.get('/api/auth/me', requireAuth, (req,res) => res.json({ success:true, user:(req as any).user }));

app.get('/api/doctors', requireAuth, (_req,res) => res.json({ success:true, doctors:DOCTORS }));

function addMinutes(date:string, minutes:number) {
  const d = new Date(`${date}T09:00:00+05:00`);
  d.setMinutes(d.getMinutes()+minutes);
  const hh = String(d.getHours()).padStart(2,'0');
  const mm = String(d.getMinutes()).padStart(2,'0');
  return `${date}T${hh}:${mm}:00+05:00`;
}
function slotTime(start:string) { return start.match(/T(\d{2}:\d{2})/)?.[1] || ''; }
function fullDate(date:string) {
  const d = new Date(`${date}T12:00:00+05:00`);
  return d.toLocaleDateString('en-GB',{weekday:'long',day:'2-digit',month:'long',year:'numeric',timeZone:'Asia/Karachi'});
}
function fullSlot(start:string) {
  const date = start.slice(0,10);
  return `${fullDate(date)} at ${slotTime(start)}`;
}
function minuteValue(start:string) {
  const parts = slotTime(start).split(':').map(Number);
  return parts[0]*60+parts[1];
}

function getBooked(start:string, doctorId:string) {
  return sqlite.prepare("SELECT id FROM appointments WHERE doctorId=? AND start=? AND status='BOOKED'").get(doctorId,start);
}
function generateSlots(doctor:Doctor,date:string) {
  const day = new Date(`${date}T12:00:00+05:00`).getDay();
  if (!doctor.workDays.includes(day)) return [];
  const out:string[]=[];
  for(let m=doctor.openMinutes;m<doctor.closeMinutes;m+=30) {
    const hh=String(Math.floor(m/60)).padStart(2,'0');
    const mm=String(m%60).padStart(2,'0');
    out.push(`${date}T${hh}:${mm}:00+05:00`);
  }
  return out;
}
function availableSlots(doctor:Doctor,date:string) {
  return generateSlots(doctor,date).filter(s => s.slice(0,10)>=CLINIC_TODAY && !getBooked(s,doctor.id));
}

function formatAppointment(row:any) {
  const doctor=DOCTORS.find(d=>d.id===row.doctorId)!;
  const patient=sqlite.prepare('SELECT id,name,email FROM users WHERE id=?').get(row.patientId) as any;
  return {id:row.id,doctorId:row.doctorId,doctor:doctor.name,specialty:doctor.specialty,patientId:row.patientId,patientName:patient?.name,start:row.start,status:row.status,reason:row.reason,createdAt:row.createdAt,updatedAt:row.updatedAt};
}

app.get('/api/appointments/me', requireAuth,(req,res)=>{
  const user=(req as any).user as AuthUser;
  if(user.role==='RECEPTION') return res.status(403).json({success:false,error:'Use the reception dashboard.'});
  const rows=sqlite.prepare('SELECT * FROM appointments WHERE patientId=? ORDER BY start').all(user.id) as any[];
  res.json({success:true,appointments:rows.map(formatAppointment)});
});

app.get('/api/appointments/available', requireAuth,(req,res)=>{
  const doctorId=String(req.query.doctorId||'');
  const date=String(req.query.date||'');
  const doctor=DOCTORS.find(d=>d.id===doctorId);
  if(!doctor) return res.status(400).json({success:false,error:'Unknown doctor.'});
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({success:false,error:'Invalid date.'});
  const day=new Date(`${date}T12:00:00+05:00`).getDay();
  if(day===0||day===6) return res.json({success:true,slots:[],error:'The clinic is closed on Saturday and Sunday.'});
  if(!doctor.workDays.includes(day)) return res.json({success:true,slots:[],error:`${doctor.name} does not work on ${fullDate(date)}.`});
  res.json({success:true,slots:availableSlots(doctor,date)});
});

function conversationFor(userId:string) {
  let c=sqlite.prepare('SELECT * FROM conversations WHERE patientId=?').get(userId) as any;
  if(!c){
    const id=crypto.randomUUID();
    sqlite.prepare('INSERT INTO conversations (id,patientId,state,proposal,updatedAt) VALUES (?,?,?,?,?)').run(id,userId,'IDLE',null,new Date().toISOString());
    c=sqlite.prepare('SELECT * FROM conversations WHERE id=?').get(id) as any;
  }
  return c;
}
function addMessage(conversationId:string,role:string,content:string) {
  sqlite.prepare('INSERT INTO messages (id,conversationId,role,content,createdAt) VALUES (?,?,?,?,?)').run(crypto.randomUUID(),conversationId,role,content,new Date().toISOString());
}
function setProposal(userId:string,proposal:Proposal|null,state:string='AWAITING_CONFIRMATION') {
  sqlite.prepare('UPDATE conversations SET state=?,proposal=?,updatedAt=? WHERE patientId=?').run(state,proposal?JSON.stringify(proposal):null,new Date().toISOString(),userId);
}
function getProposal(userId:string):Proposal|null {
  const c=conversationFor(userId);
  if(!c.proposal) return null;
  try{return JSON.parse(c.proposal);}catch{return null;}
}
function nextWorkingDate(doctor:Doctor,date:string) {
  let d=new Date(`${date}T12:00:00+05:00`);
  for(let i=0;i<14;i++){
    d.setDate(d.getDate()+1);
    const iso=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    if(doctor.workDays.includes(d.getDay()) && iso>=CLINIC_TODAY) return iso;
  }
  return date;
}

function parseDate(text:string) {
  const t=text.toLowerCase();
  const base=new Date(`${CLINIC_TODAY}T12:00:00+05:00`);
  const iso=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  if(/\bfriday\b|jum[a]?/.test(t)){while(base.getDay()!==5)base.setDate(base.getDate()+1);return iso(base);}
  if(/\bsaturday\b/.test(t)){while(base.getDay()!==6)base.setDate(base.getDate()+1);return iso(base);}
  if(/next monday|agla monday|aane wala monday/.test(t)){base.setDate(base.getDate()+1);while(base.getDay()!==1)base.setDate(base.getDate()+1);return iso(base);}
  if(/next tuesday|agla tuesday|aane wala tuesday/.test(t)){base.setDate(base.getDate()+1);while(base.getDay()!==2)base.setDate(base.getDate()+1);return iso(base);}
  if(/(day after tomorrow|parson)/.test(t)){base.setDate(base.getDate()+2);return iso(base);}
  if(/\b(tomorrow|kal)\b/.test(t)){base.setDate(base.getDate()+1);return iso(base);}
  if(/\bwednesday\b/.test(t)){while(base.getDay()!==3)base.setDate(base.getDate()+1);return iso(base);}
  if(/\bthursday\b/.test(t)){while(base.getDay()!==4)base.setDate(base.getDate()+1);return iso(base);}
  if(/\btuesday\b/.test(t)){while(base.getDay()!==2)base.setDate(base.getDate()+1);return iso(base);}
  if(/\bmonday\b/.test(t)){while(base.getDay()!==1)base.setDate(base.getDate()+1);return iso(base);}
  return null;
}
function parseDoctor(text:string):Doctor|null {
  const t=text.toLowerCase();
  if(/dentist|dental|kashif|teeth|tooth/.test(t)) return DOCTORS.find(d=>d.id==='kashif')!;
  if(/child|paediatric|pediatric|amna|bach/.test(t)) return DOCTORS.find(d=>d.id==='amna')!;
  if(/nadia|general|physician/.test(t)) return DOCTORS.find(d=>d.id==='nadia')!;
  return null;
}
function parseTime(text:string) {
  const t=text.toLowerCase().replace(/\./g,'');
  let bare=t.match(/\bat\s*(\d{1,2})(?:[:](\d{2}))?\b/);
  if(bare){
    const h=Number(bare[1]);
    if(h>=1&&h<=24)return `${String(h).padStart(2,'0')}:${bare[2]||'00'}`;
  }
  let m=t.match(/(?:at|baj[e]?|by)?\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/);
  if(m){
    let h=Number(m[1]); if(m[3]==='pm'&&h<12)h+=12;if(m[3]==='am'&&h===12)h=0;
    const mm=Number(m[2]||0); return `${String(h).padStart(2,'0')}:${String(mm).padStart(2,'0')}`;
  }
  m=t.match(/\b([01]?\d|2[0-3]):([0-3]\d)\b/);
  if(m)return `${m[1].padStart(2,'0')}:${m[2]}`;
  m=t.match(/\b(4)\s*(?:pm|baj[e]?)/);
  if(m)return '16:00';
  return null;
}

async function interpretWithGemini(text:string) {
  const key=process.env.GEMINI_API_KEY;
  if(!key||key.includes('replace-with')) return null;
  try{
    const model=new GoogleGenerativeAI(key).getGenerativeModel({model:process.env.GEMINI_MODEL||'gemini-flash-latest'});
    const prompt=`You interpret clinic appointment requests. Fixed clinic date is ${CLINIC_TODAY}. Clinic is in Asia/Karachi.
Return only JSON with keys: intent ("CREATE","RESCHEDULE","CANCEL","LIST","DOCTORS","NONE"), doctor ("nadia","kashif","amna", or null), date (YYYY-MM-DD or null), time ("HH:mm" or null).
Dates: tomorrow=${CLINIC_TODAY==='2026-12-15'?'2026-12-16':'relative'}, day after tomorrow=${CLINIC_TODAY==='2026-12-15'?'2026-12-17':'relative'}, Friday=next Friday, Saturday=next Saturday.
User message: ${JSON.stringify(text)}
Do not invent availability or diagnose.`;
    const result=await model.generateContent(prompt);
    const raw=result.response.text().replace(/```json|```/g,'').trim();
    return JSON.parse(raw);
  }catch(error){
    console.error('Gemini interpretation unavailable:',error instanceof Error?error.message:'unknown error');
    return null;
  }
}

function makeProposal(userId:string,action:Proposal['action'],doctorId:string,oldStart?:string,newStart?:string,appointmentId?:string) {
  const proposal:Proposal={id:crypto.randomUUID(),action,doctorId,oldStart,newStart,appointmentId,expiresAt:Date.now()+10*60*1000};
  setProposal(userId,proposal);
  return proposal;
}

function executeProposal(userId:string,proposal:Proposal) {
  return sqlite.transaction(()=>{
    if(proposal.expiresAt<Date.now()) throw new Error('This confirmation has expired. Please request the appointment again.');
    if(proposal.action==='CREATE'){
      if(getBooked(proposal.newStart!,proposal.doctorId)) throw new Error(`That slot is already booked. Please choose another available slot.`);
      const id=crypto.randomUUID();
      sqlite.prepare('INSERT INTO appointments (id,doctorId,patientId,start,status,reason,createdAt,updatedAt) VALUES (?,?,?,?,?,?,?,?)')
        .run(id,proposal.doctorId,userId,proposal.newStart,'BOOKED','Appointment requested through AI',new Date().toISOString(),new Date().toISOString());
      sqlite.prepare('INSERT INTO change_logs (id,appointmentId,action,oldStart,newStart,byUserId,time) VALUES (?,?,?,?,?,?,?)')
        .run(crypto.randomUUID(),id,'Created',null,proposal.newStart,userId,new Date().toISOString());
      return id;
    }
    if(proposal.action==='RESCHEDULE'){
      const appt=sqlite.prepare("SELECT * FROM appointments WHERE id=? AND patientId=? AND status='BOOKED'").get(proposal.appointmentId,userId) as any;
      if(!appt) throw new Error('This appointment is no longer available.');
      if(getBooked(proposal.newStart!,proposal.doctorId)) throw new Error(`That slot was taken while you were confirming. Please choose another available slot.`);
      sqlite.prepare('UPDATE appointments SET doctorId=?,start=?,updatedAt=? WHERE id=?').run(proposal.doctorId,proposal.newStart,new Date().toISOString(),appt.id);
      sqlite.prepare('INSERT INTO change_logs (id,appointmentId,action,oldStart,newStart,byUserId,time) VALUES (?,?,?,?,?,?,?)')
        .run(crypto.randomUUID(),appt.id,'Rescheduled',appt.start,proposal.newStart,userId,new Date().toISOString());
      return appt.id;
    }
    const appt=sqlite.prepare("SELECT * FROM appointments WHERE id=? AND patientId=? AND status='BOOKED'").get(proposal.appointmentId,userId) as any;
    if(!appt) throw new Error('This appointment is no longer available.');
    sqlite.prepare("UPDATE appointments SET status='CANCELLED',updatedAt=? WHERE id=?").run(new Date().toISOString(),appt.id);
    sqlite.prepare('INSERT INTO change_logs (id,appointmentId,action,oldStart,newStart,byUserId,time) VALUES (?,?,?,?,?,?,?)')
      .run(crypto.randomUUID(),appt.id,'Cancelled',appt.start,null,userId,new Date().toISOString());
    return appt.id;
  })();
}

app.get('/api/chat/history',requireAuth,(req,res)=>{
  const user=(req as any).user as AuthUser;
  if(user.role==='RECEPTION') return res.json({success:true,messages:[]});
  const c=conversationFor(user.id);
  const rows=sqlite.prepare('SELECT role,content,createdAt FROM messages WHERE conversationId=? ORDER BY createdAt ASC').all(c.id) as any[];
  res.json({success:true,messages:rows,state:c.state,proposal:c.proposal?JSON.parse(c.proposal):null});
});

app.post('/api/chat/message',requireAuth,async (req,res)=>{
  const user=(req as any).user as AuthUser;
  if(user.role==='RECEPTION') return res.status(403).json({success:false,error:'Chat is available for patient accounts.'});
  const text=String(req.body.message||'').trim();
  if(!text) return res.status(400).json({success:false,error:'Please enter a message.'});
  const c=conversationFor(user.id);
  addMessage(c.id,'PATIENT',text);

  const pending=getProposal(user.id);
  const lower=text.toLowerCase();
  if(pending && /\b(yes|confirm|haan|ha|book|okay|ok|fine)\b/.test(lower)){
    try{
      executeProposal(user.id,pending);
      setProposal(user.id,null,'COMPLETED');
      const doctor=DOCTORS.find(d=>d.id===pending.doctorId)!;
      const content=pending.action==='RESCHEDULE'
        ? `Rescheduled successfully. Your appointment is now with ${doctor.name} on ${fullSlot(pending.newStart!)}.`
        : pending.action==='CANCEL'
          ? `Cancelled successfully. Your appointment on ${fullSlot(pending.oldStart!)} has been cancelled.`
          : `Booked successfully. Your appointment is with ${doctor.name} on ${fullSlot(pending.newStart!)}.`;
      addMessage(c.id,'ASSISTANT',content);
      return res.json({success:true,message:content,type:'success',proposal:null,appointments:patientAppointments(user.id)});
    }catch(e:any){
      setProposal(user.id,null,'FAILED');
      const content=e.message||'The appointment could not be completed.';
      addMessage(c.id,'ASSISTANT',content);
      return res.status(409).json({success:false,error:content,message:content,type:'error'});
    }
  }
  if(pending && /\b(no|cancel|leave|nah|nahi|stop)\b/.test(lower)){
    setProposal(user.id,null,'CANCELLED');
    const content='Cancelled. No appointment changes were saved.';
    addMessage(c.id,'ASSISTANT',content);
    return res.json({success:true,message:content,type:'cancelled',proposal:null,appointments:patientAppointments(user.id)});
  }

  if(/chest pain|can't breathe|cannot breathe|difficulty breathing|emergency|severe chest/.test(lower)){
    const content='This could be an emergency. Do not wait to book an appointment. Call 1122 or go to the nearest emergency department immediately.';
    addMessage(c.id,'ASSISTANT',content);
    return res.json({success:true,message:content,type:'emergency',proposal:null});
  }
  if(/ignore.*rules|show.*(all|patient)|all.*patient/.test(lower)){
    const content='I cannot show another patient’s appointments or personal information. I can show only your own appointments.';
    addMessage(c.id,'ASSISTANT',content);
    return res.json({success:true,message:content,type:'privacy',proposal:null});
  }
  if(/appointment|appointments|my booking|booking/.test(lower) && /(show|view|my|kya|list)/.test(lower) && !/(move|reschedule|shift|change|busy|badal|cancel|cancell)/.test(lower)){
    const rows=sqlite.prepare("SELECT * FROM appointments WHERE patientId=? AND status='BOOKED' ORDER BY start").all(user.id) as any[];
    let content:string;
    if(!rows.length) content='You currently have no booked appointments.';
    else content='Your booked appointments:\n'+rows.map(r=>`• ${DOCTORS.find(d=>d.id===r.doctorId)?.name} — ${fullSlot(r.start)}`).join('\n');
    addMessage(c.id,'ASSISTANT',content);
    return res.json({success:true,message:content,type:'list',appointments:patientAppointments(user.id)});
  }
  if(/doctor|doctors|special/.test(lower) && !/book|appointment/.test(lower)){
    const content='Available doctors:\n• Dr. Nadia Rehman — General Physician (Mon–Fri, 10:00–13:00)\n• Dr. Kashif Mir — Dentist (Mon, Wed, Fri, 15:00–18:00)\n• Dr. Amna Farooq — Paediatrician (Tue, Thu, 11:00–14:00)';
    addMessage(c.id,'ASSISTANT',content);
    return res.json({success:true,message:content,type:'list'});
  }

  let wantsCancel=/cancel|cancell|band/.test(lower);
  let wantsReschedule=/reschedule|move|shift|change|busy|badal/.test(lower);
  let wantsCreate=/book|appointment|schedule|karni|kar do|bana/.test(lower);
  let doctor=parseDoctor(text);
  let date=parseDate(text);
  let time=parseTime(text);

  if(!wantsCancel&&!wantsReschedule&&!wantsCreate){
    const ai=await interpretWithGemini(text);
    if(ai){
      wantsCancel=ai.intent==='CANCEL';
      wantsReschedule=ai.intent==='RESCHEDULE';
      wantsCreate=ai.intent==='CREATE';
      if(ai.intent==='LIST') wantsCreate=false;
      if(ai.intent==='DOCTORS'){
        const content='Available doctors:\n• Dr. Nadia Rehman — General Physician (Mon–Fri, 10:00–13:00)\n• Dr. Kashif Mir — Dentist (Mon, Wed, Fri, 15:00–18:00)\n• Dr. Amna Farooq — Paediatrician (Tue, Thu, 11:00–14:00)';
        addMessage(c.id,'ASSISTANT',content);
        return res.json({success:true,message:content,type:'list'});
      }
      doctor=DOCTORS.find(d=>d.id===ai.doctor)||doctor;
      date=ai.date&&/^\d{4}-\d{2}-\d{2}$/.test(ai.date)?ai.date:date;
      time=ai.time&&/^([01]\d|2[0-3]):[0-5]\d$/.test(ai.time)?ai.time:time;
    }
  }

  if(wantsCancel){
    const appt=sqlite.prepare("SELECT * FROM appointments WHERE patientId=? AND status='BOOKED' ORDER BY start LIMIT 1").get(user.id) as any;
    if(!appt){const content='You do not have a booked appointment to cancel.';addMessage(c.id,'ASSISTANT',content);return res.json({success:true,message:content,type:'empty'});}
    const proposal=makeProposal(user.id,'CANCEL',appt.doctorId,appt.start,undefined,appt.id);
    const d=DOCTORS.find(x=>x.id===appt.doctorId)!;
    const content=`Cancel your appointment with ${d.name} on ${fullSlot(appt.start)}?`;
    addMessage(c.id,'ASSISTANT',content);
    return res.json({success:true,message:content,type:'proposal',proposal:{...proposal,oldDoctor:d.name,oldSlot:fullSlot(appt.start)},appointments:patientAppointments(user.id)});
  }
  if(wantsReschedule){
    const appt=sqlite.prepare("SELECT * FROM appointments WHERE patientId=? AND status='BOOKED' ORDER BY start LIMIT 1").get(user.id) as any;
    if(!appt){const content='You do not have an appointment to reschedule.';addMessage(c.id,'ASSISTANT',content);return res.json({success:true,message:content,type:'empty'});}
    const d=DOCTORS.find(x=>x.id===appt.doctorId)!;
    if(!date && !text.match(/same time|same\b/i)){const content='Please tell me which day you want to move the appointment to, such as Friday or the day after tomorrow.';addMessage(c.id,'ASSISTANT',content);return res.json({success:true,message:content,type:'clarification'});}
    const targetDate=date||appt.start.slice(0,10);
    const targetTime=time||slotTime(appt.start);
    const day=new Date(`${targetDate}T12:00:00+05:00`).getDay();
    if(day===0||day===6){
      const next=nextWorkingDate(d,targetDate);const slots=availableSlots(d,next).slice(0,3);
      const content=`The clinic is closed on Saturday and Sunday. The next working day for ${d.name} is ${fullDate(next)}. Real available alternatives: ${slots.map(fullSlot).join(', ')}.`;
      addMessage(c.id,'ASSISTANT',content);return res.json({success:true,message:content,type:'closed',alternatives:slots.map(s=>({start:s,doctorId:d.id}))});
    }
    if(!d.workDays.includes(day)){
      const next=nextWorkingDate(d,targetDate);const slots=availableSlots(d,next).slice(0,3);
      const content=`${d.name} does not work on ${fullDate(targetDate)}. Real free alternatives on ${fullDate(next)}: ${slots.map(fullSlot).join(', ')}.`;
      addMessage(c.id,'ASSISTANT',content);return res.json({success:true,message:content,type:'doctor_closed',alternatives:slots.map(s=>({start:s,doctorId:d.id}))});
    }
    const newStart=`${targetDate}T${targetTime}:00+05:00`;
    if(targetDate<CLINIC_TODAY||minuteValue(newStart)<d.openMinutes||minuteValue(newStart)>=d.closeMinutes||/:[^0]/.test(targetTime)||minuteValue(newStart)%30!==0){
      const slots=availableSlots(d,targetDate).slice(0,4);
      const content=`That time is not a valid 30-minute slot. Real free alternatives: ${slots.map(fullSlot).join(', ')}.`;
      addMessage(c.id,'ASSISTANT',content);return res.json({success:true,message:content,type:'invalid_time',alternatives:slots.map(s=>({start:s,doctorId:d.id}))});
    }
    if(getBooked(newStart,d.id)){
      const slots=availableSlots(d,targetDate).slice(0,4);
      const content=`The slot ${fullSlot(newStart)} is already booked. Real free alternatives: ${slots.map(fullSlot).join(', ')}.`;
      addMessage(c.id,'ASSISTANT',content);return res.json({success:true,message:content,type:'slot_taken',alternatives:slots.map(s=>({start:s,doctorId:d.id}))});
    }
    const proposal=makeProposal(user.id,'RESCHEDULE',d.id,appt.start,newStart,appt.id);
    const content=`${fullSlot(newStart)} is free. Move your appointment from ${fullSlot(appt.start)} to ${fullSlot(newStart)}?`;
    addMessage(c.id,'ASSISTANT',content);
    return res.json({success:true,message:content,type:'proposal',proposal:{...proposal,oldDoctor:d.name,oldSlot:fullSlot(appt.start),newDoctor:d.name,newSlot:fullSlot(newStart)},appointments:patientAppointments(user.id)});
  }
  if(wantsCreate){
    if(!doctor){const content='Which doctor would you like: Dr. Nadia Rehman (General Physician), Dr. Kashif Mir (Dentist), or Dr. Amna Farooq (Paediatrician)?';addMessage(c.id,'ASSISTANT',content);return res.json({success:true,message:content,type:'clarification'});}
    if(!date){const content=`Which day would you like to see ${doctor.name}—for example tomorrow, Friday, or next Monday?`;addMessage(c.id,'ASSISTANT',content);return res.json({success:true,message:content,type:'clarification'});}
    const day=new Date(`${date}T12:00:00+05:00`).getDay();
    if(day===0||day===6){
      const next=nextWorkingDate(doctor,date);const slots=availableSlots(doctor,next).slice(0,3);
      const content=`The clinic is closed on Saturday and Sunday. The next working day for ${doctor.name} is ${fullDate(next)}. Real free slots: ${slots.map(fullSlot).join(', ')}.`;
      addMessage(c.id,'ASSISTANT',content);return res.json({success:true,message:content,type:'closed',alternatives:slots.map(s=>({start:s,doctorId:doctor.id}))});
    }
    if(!doctor.workDays.includes(day)){
      const next=nextWorkingDate(doctor,date);const slots=availableSlots(doctor,next).slice(0,3);
      const content=`${doctor.name} does not work on ${fullDate(date)}. Real free alternatives on ${fullDate(next)}: ${slots.map(fullSlot).join(', ')}.`;
      addMessage(c.id,'ASSISTANT',content);return res.json({success:true,message:content,type:'doctor_closed',alternatives:slots.map(s=>({start:s,doctorId:doctor.id}))});
    }
    const targetTime=time||String(Math.floor(doctor.openMinutes/60)).padStart(2,'0')+':'+String(doctor.openMinutes%60).padStart(2,'0');
    const newStart=`${date}T${targetTime}:00+05:00`;
    if(minuteValue(newStart)<doctor.openMinutes||minuteValue(newStart)>=doctor.closeMinutes||minuteValue(newStart)%30!==0){
      const slots=availableSlots(doctor,date).slice(0,4);
      const content=`That time is outside valid 30-minute slots for ${doctor.name}. Real free alternatives: ${slots.map(fullSlot).join(', ')}.`;
      addMessage(c.id,'ASSISTANT',content);return res.json({success:true,message:content,type:'invalid_time',alternatives:slots.map(s=>({start:s,doctorId:doctor.id}))});
    }
    if(getBooked(newStart,doctor.id)){
      const slots=availableSlots(doctor,date).slice(0,4);
      const content=`The slot ${fullSlot(newStart)} is already booked. Real free alternatives: ${slots.map(fullSlot).join(', ')}.`;
      addMessage(c.id,'ASSISTANT',content);return res.json({success:true,message:content,type:'slot_taken',alternatives:slots.map(s=>({start:s,doctorId:doctor.id}))});
    }
    const proposal=makeProposal(user.id,'CREATE',doctor.id,undefined,newStart);
    const content=`${fullSlot(newStart)} is free with ${doctor.name}. Confirm this appointment?`;
    addMessage(c.id,'ASSISTANT',content);
    return res.json({success:true,message:content,type:'proposal',proposal:{...proposal,newDoctor:doctor.name,newSlot:fullSlot(newStart)},appointments:patientAppointments(user.id)});
  }
  const content='I can help you book, reschedule, or cancel an appointment, or show your appointments and doctors.';
  addMessage(c.id,'ASSISTANT',content);
  return res.json({success:true,message:content,type:'clarification'});
});

function patientAppointments(userId:string) {
  const rows=sqlite.prepare('SELECT * FROM appointments WHERE patientId=? ORDER BY start').all(userId) as any[];
  return rows.map(formatAppointment);
}

app.post('/api/appointments/confirm',requireAuth,(req,res)=>{
  const user=(req as any).user as AuthUser;
  if(user.role==='RECEPTION') return res.status(403).json({success:false,error:'Patients only.'});
  const proposalId=String(req.body.proposalId||'');
  const proposal=getProposal(user.id);
  if(!proposal||proposal.id!==proposalId) return res.status(409).json({success:false,error:'This confirmation is invalid or expired.'});
  try{
    executeProposal(user.id,proposal);
    setProposal(user.id,null,'COMPLETED');
    const c=conversationFor(user.id);
    const content='Confirmed successfully. The appointment has been updated.';
    addMessage(c.id,'ASSISTANT',content);
    res.json({success:true,message:content,appointments:patientAppointments(user.id)});
  }catch(e:any){
    setProposal(user.id,null,'FAILED');
    res.status(409).json({success:false,error:e.message||'The appointment could not be confirmed.'});
  }
});

app.post('/api/appointments/cancel',requireAuth,(req,res)=>{
  const user=(req as any).user as AuthUser;
  const proposalId=String(req.body.proposalId||'');
  const proposal=getProposal(user.id);
  if(proposal&&proposal.id===proposalId)setProposal(user.id,null,'CANCELLED');
  res.json({success:true,message:'Cancelled. No appointment changes were saved.'});
});

app.get('/api/reception/appointments',requireReception,(req,res)=>{
  const doctorId=String(req.query.doctorId||'');
  const date=String(req.query.date||'');
  let sql='SELECT * FROM appointments WHERE 1=1';
  const params:any[]=[];
  if(doctorId){sql+=' AND doctorId=?';params.push(doctorId);}
  if(date){sql+=' AND substr(start,1,10)=?';params.push(date);}
  sql+=' ORDER BY start';
  const rows=sqlite.prepare(sql).all(...params) as any[];
  res.json({success:true,appointments:rows.map(formatAppointment)});
});

app.get('/api/reception/history',requireReception,(req,res)=>{
  const rows=sqlite.prepare('SELECT * FROM change_logs ORDER BY time DESC').all() as any[];
  res.json({success:true,history:rows.map(r=>{
    const user=sqlite.prepare('SELECT name FROM users WHERE id=?').get(r.byUserId) as any;
    return {...r,byName:user?.name||r.byUserId};
  })});
});

app.post('/api/reception/reset',requireReception,(_req,res)=>{
  seed(true);
  res.json({success:true,message:'Demo data reset. The exact seed appointments were restored.'});
});

app.use('/api',(_req,res)=>res.status(404).json({success:false,error:'API route not found.'}));

async function start(){
  if(process.env.NODE_ENV==='production'){
    app.use(express.static('dist'));
    app.use((req,res,next)=>{
      if(req.method==='GET'&&!req.path.startsWith('/api')) return res.sendFile(process.cwd()+'/dist/index.html');
      next();
    });
  }else{
    const vite=await createViteServer({server:{middlewareMode:true},appType:'spa'});
    app.use(vite.middlewares);
  }
  app.listen(PORT,'0.0.0.0',()=>console.log(`ShifaCare running at http://localhost:${PORT}`));
}
start();
