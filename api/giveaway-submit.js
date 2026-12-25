const {Readable}=require('node:stream');
const {randomUUID,createHash,createHmac}=require('node:crypto');
const err=(status,message)=>Object.assign(new Error(message),{status});
const sha=x=>createHash('sha256').update(x).digest('hex');
const hmac=(k,x)=>createHmac('sha256',k).update(x).digest();
const esc=x=>encodeURIComponent(x).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
function checkEnv(){for(const k of ['R2_ACCOUNT_ID','R2_ACCESS_KEY_ID','R2_SECRET_ACCESS_KEY','R2_BUCKET','SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','SUPABASE_ANON_KEY'])if(!process.env[k])throw err(503,'Konfigurasi belum lengkap: '+k)}
async function r2(method,key,body=Buffer.alloc(0)){
 const {R2_ACCOUNT_ID:a,R2_ACCESS_KEY_ID:id,R2_SECRET_ACCESS_KEY:secret,R2_BUCKET:b}=process.env;
 const host=a+'.r2.cloudflarestorage.com',path='/'+esc(b)+'/'+key.split('/').map(esc).join('/');
 const date=new Date().toISOString().replace(/[:-]|\.\d{3}/g,''),day=date.slice(0,8),scope=day+'/auto/s3/aws4_request',payload=sha(body);
 const headers={host,'x-amz-content-sha256':payload,'x-amz-date':date};if(method==='PUT')headers['content-type']='image/webp';
 const names=Object.keys(headers).sort(),canonical=names.map(k=>k+':'+headers[k]+'\n').join('');
 const request=[method,path,'',canonical,names.join(';'),payload].join('\n');
 const signing=hmac(hmac(hmac(hmac('AWS4'+secret,day),'auto'),'s3'),'aws4_request');
 const sig=createHmac('sha256',signing).update('AWS4-HMAC-SHA256\n'+date+'\n'+scope+'\n'+sha(request)).digest('hex');
 headers.authorization='AWS4-HMAC-SHA256 Credential='+id+'/'+scope+', SignedHeaders='+names.join(';')+', Signature='+sig;
 const r=await fetch('https://'+host+path,{method,headers,body:method==='PUT'?body:undefined});
 if(!r.ok)throw err(r.status===404?404:502,'R2 gagal: '+r.status);return r;
}
async function db(path,method='GET',body){const r=await fetch(process.env.SUPABASE_URL+'/rest/v1/'+path,{method,headers:{apikey:process.env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+process.env.SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json',Prefer:'return=representation'},body:body?JSON.stringify(body):undefined});if(!r.ok)throw err(r.status,'Database gagal: '+r.status);return r.status===204?null:r.json()}
async function admin(req){const t=(req.headers.authorization||'').replace(/^Bearer /,'');if(!t)throw err(401,'Login dulu');const r=await fetch(process.env.SUPABASE_URL+'/auth/v1/user',{headers:{apikey:process.env.SUPABASE_ANON_KEY,Authorization:'Bearer '+t}});if(!r.ok)throw err(401,'Sesi tidak valid');const u=await r.json();if(u.app_metadata?.giveaway_admin!==true)throw err(403,'Bukan admin')}
async function run(req,res){checkEnv();const action=new URL(req.url,'https://local').searchParams.get('action')||'submit';
 if(action==='list'){await admin(req);return res.status(200).json(await db('giveaway_form_entries?select=*&order=created_at.desc'))}
 if(action==='proof'){await admin(req);const id=new URL(req.url,'https://local').searchParams.get('id')||'';if(!/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.webp$/i.test(id))throw err(400,'ID bukti tidak valid');const r=await r2('GET',id);res.setHeader('Content-Type','image/webp');res.setHeader('Cache-Control','private, no-store');return res.status(200).send(Buffer.from(await r.arrayBuffer()))}
 if(action!=='submit'||req.method!=='POST')throw err(405,'Metode tidak didukung');
 if(Number(req.headers['content-length']||0)>4*1024*1024)throw err(413,'Ukuran total terlalu besar');
 const ip=String(req.headers['x-forwarded-for']||req.headers['x-real-ip']||'unknown').split(',')[0].trim();
 const allowed=await db('rpc/giveaway_rate_limit','POST',{p_key:sha((process.env.RATE_LIMIT_SALT||process.env.SUPABASE_SERVICE_ROLE_KEY)+ip),p_limit:3,p_seconds:3600});if(allowed!==true)throw err(429,'Terlalu banyak percobaan. Coba lagi nanti.');
 const request=new Request('https://local',{method:'POST',headers:req.headers,body:Readable.toWeb(req),duplex:'half'});const f=await request.formData();
 const id=String(f.get('roblox_id')||''),name=String(f.get('roblox_username')||'');let phone=String(f.get('phone')||'').replace(/\D/g,'');if(phone.startsWith('0'))phone='62'+phone.slice(1);
 if(!/^\d{1,20}$/.test(id)||!/^\w{3,20}$/.test(name)||!/^62\d{8,13}$/.test(phone))throw err(400,'Data Roblox atau WhatsApp tidak valid');
 const [rr,ms]=await Promise.all([fetch('https://users.roblox.com/v1/users/'+id,{signal:AbortSignal.timeout(5000)}),db('giveaway_site_missions?select=id,title,required,proof_required')]);if(!rr.ok)throw err(400,'Akun Roblox tidak dapat diverifikasi');const u=await rr.json();if(String(u.id)!==id||u.name.toLowerCase()!==name.toLowerCase())throw err(400,'Username Roblox tidak cocok');
 const entry=randomUUID(),answers=[],files=[];let total=0;if(ms.length>30)throw err(400,'Terlalu banyak syarat');
 for(const m of ms){const answer=String(f.get('answer:'+m.id)||'').slice(0,500),file=f.get('proof:'+m.id);if(m.required&&!answer&&!file&&!m.proof_required)throw err(400,'Syarat belum lengkap: '+m.title);if(m.proof_required&&(!file||typeof file==='string'))throw err(400,'Screenshot wajib: '+m.title);let proof=null;if(file&&typeof file!=='string'){if(file.size>512000||file.size<12)throw err(400,'Screenshot maksimal 500 KB');total+=file.size;if(total>3*1024*1024)throw err(413,'Total bukti terlalu besar');const b=Buffer.from(await file.arrayBuffer());if(b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WEBP')throw err(400,'Bukti harus WebP');proof=entry+'/'+randomUUID()+'.webp';files.push({key:proof,body:b})}answers.push({title:m.title,answer,proof})}
 const uploaded=[];try{for(const x of files){await r2('PUT',x.key,x.body);uploaded.push(x.key)}await db('giveaway_form_entries','POST',{id:entry,roblox_id:id,roblox_username:u.name,display_name:u.displayName||u.name,phone,answers});return res.status(200).json({message:'Pendaftaran berhasil!',id:entry})}catch(e){await Promise.allSettled(uploaded.map(k=>r2('DELETE',k)));if(e.status===409)throw err(409,'Roblox atau WhatsApp sudah terdaftar');throw e}
}
module.exports=async(req,res)=>{try{return await run(req,res)}catch(e){return res.status(e.status||500).json({message:e.status?e.message:'Terjadi kesalahan server'})}};
module.exports.config={api:{bodyParser:false}};
