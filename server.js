import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {mkdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {TFS,HIGHER,MS,analyze,evaluate,indicators} from './engine.js';
const BASE=process.env.BINANCE_URL||'https://data-api.binance.vision'; // public market data, no keys
const STABLE=new Set(['USDC','FDUSD','TUSD','USDP','DAI','EUR','AEUR','EURI','USD1','USDE']);
const num=k=>({t:k[0],o:+k[1],h:+k[2],l:+k[3],c:+k[4],v:+k[5],end:k[6]});

export function createApp({fetcher=fetch,dbPath='data/signals.db',now=Date.now}={}){
 if(dbPath!==':memory:')mkdirSync(dbPath.replace(/[^/]*$/,'')||'.',{recursive:true});
 const db=new DatabaseSync(dbPath);
 db.exec(`CREATE TABLE IF NOT EXISTS signals(id INTEGER PRIMARY KEY,symbol TEXT,tf TEXT,direction TEXT,candle INTEGER,status TEXT,tp INTEGER,data TEXT,UNIQUE(symbol,tf,direction,candle));
 CREATE UNIQUE INDEX IF NOT EXISTS one_active ON signals(symbol,tf,direction) WHERE status='ACTIVE';
 CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,key TEXT UNIQUE,type TEXT,symbol TEXT,tf TEXT,at INTEGER)`);
 const state={market:[],updatedAt:null,online:false,errors:0,lastError:null,scanned:new Set(),scanMs:null,cursor:0,blockedUntil:0};
 let allowed,allowedAt=0;
 async function get(path){
  try{
   if(now()<state.blockedUntil)throw Error('rate limited, backing off');
   const r=await fetcher(BASE+path,{signal:AbortSignal.timeout(10000)});
   if(r.status===429||r.status===418)state.blockedUntil=now()+1000*(+r.headers?.get('retry-after')||60);
   if(!r.ok)throw Error('Binance HTTP '+r.status);
   const j=await r.json();state.online=true;return j;
  }catch(e){state.online=false;state.errors++;state.lastError=e.message;throw e}
 }
 async function market(){
  if(!allowed||now()-allowedAt>36e5){
   const info=await get('/api/v3/exchangeInfo?permissions=SPOT');
   allowed=new Set(info.symbols.filter(s=>s.status==='TRADING'&&s.isSpotTradingAllowed!==false&&s.quoteAsset==='USDT'&&!STABLE.has(s.baseAsset)).map(s=>s.symbol));allowedAt=now()}
  const t=await get('/api/v3/ticker/24hr');
  state.market=t.filter(x=>allowed.has(x.symbol)&&+x.lastPrice>0).map(x=>({symbol:x.symbol,price:+x.lastPrice,change:+x.priceChangePercent,volume:+x.quoteVolume,trades:x.count})).sort((a,b)=>b.volume-a.volume);
  state.updatedAt=now();
 }
 const candles=async(s,tf,q='limit=260')=>(await get(`/api/v3/klines?symbol=${encodeURIComponent(s)}&interval=${tf}&${q}`)).map(num);
 const closed=async(s,tf)=>(await candles(s,tf)).filter(c=>c.end<now());
 const rows=sql=>db.prepare(sql).all().map(r=>({...JSON.parse(r.data),id:r.id,status:r.status,tpHit:r.tp}));
 const event=(s,type)=>db.prepare('INSERT OR IGNORE INTO events(key,type,symbol,tf,at) VALUES(?,?,?,?,?)').run(`${s.id}:${type}`,type,s.symbol,s.tf,now());
 function save(symbol,a){
  const t=now(),s={...a,symbol,createdAt:t,expiresAt:t+48*MS[a.tf],checkedAt:Math.ceil(t/6e4)*6e4};
  const r=db.prepare("INSERT OR IGNORE INTO signals(symbol,tf,direction,candle,status,tp,data) VALUES(?,?,?,?,'ACTIVE',0,?)").run(symbol,a.tf,a.direction,a.candleTime,JSON.stringify(s));
  if(r.changes)event({...s,id:Number(r.lastInsertRowid)},'NEW');
  return !!r.changes;
 }
 async function monitor(){
  for(const s of rows("SELECT * FROM signals WHERE status='ACTIVE'"))try{
   const c=await candles(s.symbol,'1m',`startTime=${s.checkedAt}&limit=1000`);
   // Never score the still-forming 1m candle: it can reverse before close.
   const done=c.filter(x=>x.end<now()),r=evaluate(s,done);
   if(done.length)s.checkedAt=done.at(-1).end+1;
   // Expiry is wall-clock based, even when Binance returns no candles.
   if(r.status==='ACTIVE'&&now()>=s.expiresAt)r.status='EXPIRED';
   db.prepare('UPDATE signals SET status=?,tp=?,data=? WHERE id=?').run(r.status,r.tpHit,JSON.stringify(s),s.id);
   for(let n=s.tpHit+1;n<=r.tpHit;n++)event(s,'TP'+n);
   if(r.status!=='ACTIVE'&&r.status!=='TARGET HIT')event(s,r.status);
  }catch(e){state.lastError=e.message}
 }
 // rotates through every allowed pair, SCAN_BATCH per cycle, to stay inside Binance weight limits
 async function scan(batch=+process.env.SCAN_BATCH||40,tfs=(process.env.SIGNAL_TFS||'15m,1h,4h').split(',')){
  const start=now(),list=state.market;
  for(let n=0;n<Math.min(batch,list.length);n++){
   const {symbol}=list[state.cursor++%list.length];
   try{
    const cache={},load=async tf=>cache[tf]??=await closed(symbol,tf);
    for(const tf of tfs){const a=analyze(await load(tf),HIGHER[tf]?await load(HIGHER[tf]):null,tf);if(a)save(symbol,a)}
    state.scanned.add(symbol);
   }catch(e){state.lastError=e.message}
  }
  state.scanMs=now()-start;
 }
 let busy=false;
 async function cycle(){if(busy)return;busy=true;try{await market();await monitor();await scan()}catch(e){console.error(e.message)}finally{busy=false}}
 function stats(){
  const all=rows('SELECT * FROM signals'),won=all.filter(s=>s.tpHit>0).length,lost=all.filter(s=>!s.tpHit&&s.status==='STOP HIT').length;
  return{scanned:state.scanned.size,total:all.length,active:all.filter(s=>s.status==='ACTIVE').length,targets:won,stops:all.filter(s=>s.status==='STOP HIT').length,
   expired:all.filter(s=>s.status==='EXPIRED').length,successRate:won+lost?+(100*won/(won+lost)).toFixed(1):null,sample:won+lost,errors:state.errors,scanMs:state.scanMs}
 }
 const types={html:'text/html',js:'text/javascript',json:'application/json',svg:'image/svg+xml',webmanifest:'application/manifest+json'};
 const server=http.createServer(async(req,res)=>{
  const send=(code,body,type='application/json')=>{res.writeHead(code,{'content-type':type+'; charset=utf-8','x-content-type-options':'nosniff'});res.end(type==='application/json'?JSON.stringify(body):body)};
  try{
   if(req.method!=='GET')return send(405,{error:'read-only platform'});
   const u=new URL(req.url,'http://x'),p=u.pathname,q=u.searchParams;
   if(p==='/api/health')return send(200,{ok:true,provider:state.online,updatedAt:state.updatedAt,lastError:state.lastError});
   if(p==='/api/market')return send(200,{online:state.online,updatedAt:state.updatedAt,pairs:state.market});
   if(p==='/api/signals')return send(200,rows('SELECT * FROM signals ORDER BY id DESC LIMIT 200'));
   if(p==='/api/stats')return send(200,stats());
   if(p==='/api/events')return send(200,db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT 50').all());
   if(p==='/api/analyze'){
    const s=q.get('symbol'),tf=q.get('tf');
    if(!TFS.includes(tf)||!state.market.some(m=>m.symbol===s))return send(400,{error:'unknown symbol or timeframe'});
    const c=await closed(s,tf),h=HIGHER[tf]?await closed(s,HIGHER[tf]):null;
    return send(200,{candles:c.slice(-80),indicators:c.length>=210?indicators(c):null,signal:analyze(c,h,tf)});
   }
   const file=p==='/'?'index.html':p.slice(1);
   if(!/^[\w-]+\.(html|js|json|svg|webmanifest)$/.test(file))return send(404,{error:'not found'});
   send(200,await readFile(new URL('./public/'+file,import.meta.url)),types[file.split('.').pop()]);
  }catch(e){send(e.code==='ENOENT'?404:502,{error:e.message})}
 });
 return{server,db,state,market,scan,monitor,save,cycle,stats};
}
if(process.argv[1]===new URL(import.meta.url).pathname){
 const app=createApp({dbPath:process.env.DB_PATH});
 app.server.listen(process.env.PORT||3000,()=>console.log('QUANT SIGNALS running'));
 app.cycle();setInterval(app.cycle,60000);
}
