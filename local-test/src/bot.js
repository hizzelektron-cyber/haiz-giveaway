import makeWASocket, { useMultiFileAuthState, DisconnectReason } from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
let sock;
export async function startBot(onMessage){
  const {state,saveCreds}=await useMultiFileAuthState(new URL('../auth_info/',import.meta.url).pathname);
  async function connect(){
    sock=makeWASocket({auth:state,logger:pino({level:'silent'}),printQRInTerminal:false,browser:['HAIZ GIVEAWAY','Chrome','1.0.0']});
    sock.ev.on('creds.update',saveCreds);
    sock.ev.on('connection.update',({connection,lastDisconnect,qr})=>{
      if(qr){console.log('\nScan QR ini lewat WhatsApp > Perangkat tertaut:\n');qrcode.generate(qr,{small:true});}
      if(connection==='open'){global.botConnected=true;global.botNumber=sock.user?.id?.split(':')[0]||null;console.log('Bot WhatsApp terhubung:',global.botNumber);}
      if(connection==='close'){global.botConnected=false;if(lastDisconnect?.error?.output?.statusCode!==DisconnectReason.loggedOut)setTimeout(connect,3000);}
    });
    sock.ev.on('messages.upsert',async({messages,type})=>{if(type!=='notify')return;for(const m of messages){if(!m.message||m.key.fromMe||m.key.remoteJid?.endsWith('@g.us'))continue;const text=m.message.conversation||m.message.extendedTextMessage?.text;if(!text)continue;try{const reply=await onMessage(m.key.remoteJid,text);if(reply)await sock.sendMessage(m.key.remoteJid,{text:reply},{quoted:m});}catch(e){console.error('Bot handler:',e.message);}}});
  }
  connect();
}
export async function sendWhatsApp(phone,message){if(!sock||!global.botConnected)throw new Error('Bot belum terhubung');const jid=phone.replace(/\D/g,'')+'@s.whatsapp.net';await sock.sendMessage(jid,{text:message});}
