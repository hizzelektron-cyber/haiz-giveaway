import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startBot, sendWhatsApp } from './src/bot.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
fs.mkdirSync(DATA_DIR, { recursive: true });
const initial = { settings: { title: 'HAIZ GIVEAWAY', adminPin: '246810', quizPoints: 10, missions: ['Follow akun TikTok penyelenggara', 'Join grup WhatsApp giveaway', 'Bagikan link giveaway'] }, players: [], logs: [] };
function load(){ try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { save(initial); return structuredClone(initial); } }
let db = load();
function save(){ fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); }
const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));
const sessions = new Map();
const questions = [
  { q: 'Roblox dibuat oleh perusahaan apa?', a: ['Roblox Corporation', 'Mojang', 'Epic Games'], correct: 0 },
  { q: 'Apa nama mata uang virtual Roblox?', a: ['V-Bucks', 'Robux', 'Minecoin'], correct: 1 },
  { q: 'Apa kepanjangan dari WA?', a: ['Web App', 'WhatsApp', 'Wide Area'], correct: 1 }
];
function player(phone, name='Peserta'){ let p=db.players.find(x=>x.phone===phone); if(!p){p={id:crypto.randomUUID(),phone,name,points:0,answers:0,proofs:[],status:'Belum memenuhi syarat',createdAt:new Date().toISOString()};db.players.push(p);save();} return p; }
import crypto from 'node:crypto';
function admin(req,res,next){ const token=req.headers['x-admin-pin']; if(token!==db.settings.adminPin) return res.status(401).json({error:'PIN admin salah'}); next(); }
app.get('/api/public',(_,res)=>res.json({settings:{title:db.settings.title,missions:db.settings.missions,quizPoints:db.settings.quizPoints},players:db.players.map(({phone,...p})=>p).sort((a,b)=>b.points-a.points)}));
app.post('/api/register',(req,res)=>{const {phone,name,roblox}=req.body||{}; if(!/^\d{8,16}$/.test(String(phone||'')))return res.status(400).json({error:'Nomor WA harus angka 8–16 digit, tanpa +'}); if(!String(name||'').trim())return res.status(400).json({error:'Nama wajib diisi'}); const p=player(String(phone),String(name).trim()); p.roblox=String(roblox||'').trim(); save();res.json({ok:true,player:{id:p.id,name:p.name,points:p.points,status:p.status}});});
app.post('/api/answer',(req,res)=>{const {phone,question,answer}=req.body||{};const p=db.players.find(x=>x.phone===String(phone));if(!p)return res.status(404).json({error:'Daftar dulu'});const q=questions[Number(question)];if(!q)return res.status(400).json({error:'Soal tidak ditemukan'});p.answers++;const correct=Number(answer)===q.correct;if(correct)p.points+=db.settings.quizPoints;db.logs.unshift({at:new Date().toISOString(),phone:p.phone,event:correct?'Jawaban benar':'Jawaban salah',points:correct?db.settings.quizPoints:0});save();res.json({correct,points:p.points,added:correct?db.settings.quizPoints:0});});
app.get('/api/questions',(_,res)=>res.json(questions.map(({q,a},i)=>({id:i,q,a}))));
app.get('/api/admin/players',admin,(_,res)=>res.json(db.players.slice().sort((a,b)=>b.points-a.points)));
app.post('/api/admin/player/:id/status',admin,(req,res)=>{const p=db.players.find(x=>x.id===req.params.id);if(!p)return res.status(404).json({error:'Peserta tidak ditemukan'});const allowed=['Belum memenuhi syarat','Memenuhi syarat','Sedang diverifikasi','Pemenang sah','Gugur'];if(!allowed.includes(req.body.status))return res.status(400).json({error:'Status tidak valid'});p.status=req.body.status;save();res.json({ok:true});});
app.post('/api/admin/settings',admin,(req,res)=>{const {missions,quizPoints}=req.body;if(Array.isArray(missions))db.settings.missions=missions.map(String).filter(Boolean).slice(0,20);if(Number.isInteger(quizPoints)&&quizPoints>0&&quizPoints<=1000)db.settings.quizPoints=quizPoints;save();res.json({ok:true,settings:db.settings});});
app.post('/api/admin/send',admin,async(req,res)=>{try{await sendWhatsApp(String(req.body.phone),String(req.body.message));res.json({ok:true});}catch(e){res.status(500).json({error:e.message});}});
app.get('/api/bot-status',(_,res)=>res.json({connected:global.botConnected||false,number:global.botNumber||null}));
const PORT=Number(process.env.PORT||3000);
app.listen(PORT,'0.0.0.0',()=>console.log('HAIZ GIVEAWAY local test: http://localhost:'+PORT));
startBot(async(from,text)=>{const phone=from.split('@')[0];const p=db.players.find(x=>x.phone===phone);const msg=text.trim().toLowerCase();if(msg==='.daftar')return p?'Kamu sudah terdaftar. Poin: '+p.points:'Daftar di website dulu: http://localhost:'+PORT;if(!p)return 'Kamu belum terdaftar. Buka http://localhost:'+PORT+' lalu daftar.';if(msg==='.poin')return p.name+' • '+p.points+' poin';if(msg==='.quiz'){const q=questions[Math.floor(Math.random()*questions.length)];const index=questions.indexOf(q);sessions.set(phone,{index,expires:Date.now()+60000});return '🎯 QUIZ HAIZ GIVEAWAY\n'+q.q+'\n'+q.a.map((a,i)=>(i+1)+'. '+a).join('\n')+'\nBalas 1/2/3 dalam 60 detik. Hadiah '+db.settings.quizPoints+' poin.';}if(['1','2','3'].includes(msg)){const s=sessions.get(phone);if(!s||s.expires<Date.now())return 'Sesi quiz habis. Ketik .quiz lagi.';sessions.delete(phone);const q=questions[s.index];const ok=Number(msg)-1===q.correct;if(ok){p.points+=db.settings.quizPoints;save();return '✅ Benar! +'+db.settings.quizPoints+' poin. Total: '+p.points;}return '❌ Belum tepat. Jawaban: '+q.a[q.correct]+'. Total poin: '+p.points;}return 'Perintah: .poin / .quiz / .daftar';});
