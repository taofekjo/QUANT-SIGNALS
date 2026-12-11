const T={ar:{market:'السوق',signals:'الإشارات',stats:'الإحصائيات',studio:'الاستوديو',alerts:'التنبيهات',search:'بحث',vol:'حجم التداول',change:'التغير',trades:'الصفقات',online:'متصل',offline:'المزود منقطع',empty:'لا توجد بيانات بعد',entry:'الدخول',stop:'وقف الخسارة',score:'القوة',price:'السعر',analysis:'SHORT تحليل هبوطي فقط وليس أمر بيع على المكشوف. ليست نصيحة مالية.',scanned:'عملات مفحوصة',total:'فرص مكتشفة',active:'إشارات نشطة',targets:'وصلت TP1 فأكثر',stops:'أصابت الوقف',expired:'منتهية',successRate:'معدل النجاح %',sample:'حجم العينة',errors:'أخطاء المزود',scanMs:'مدة الفحص (ms)',notify:'تشغيل/إيقاف تنبيهات المتصفح',copy:'نسخ النص',png:'حفظ PNG',video:'تصدير فيديو',pick:'اختر إشارة',novideo:'متصفحك لا يدعم تسجيل الفيديو',ema_stack:'ترتيب المتوسطات',ema200:'موقع السعر من EMA200',macd:'MACD',rsi:'RSI',vwap:'VWAP',momentum:'الزخم',volume:'حجم غير معتاد',breakout:'اختراق',structure:'هيكل السوق',higher_tf:'تأكيد الإطار الأعلى'},
en:{market:'Market',signals:'Signals',stats:'Stats',studio:'Studio',alerts:'Alerts',search:'Search',vol:'Volume',change:'Change',trades:'Trades',online:'Online',offline:'Provider offline',empty:'No data yet',entry:'Entry',stop:'Stop loss',score:'Score',price:'Price',analysis:'SHORT is bearish analysis only, not a short-sell order. Not financial advice.',scanned:'Pairs scanned',total:'Signals found',active:'Active',targets:'Reached TP1+',stops:'Stopped',expired:'Expired',successRate:'Success rate %',sample:'Sample size',errors:'Provider errors',scanMs:'Last scan (ms)',notify:'Toggle browser alerts',copy:'Copy text',png:'Save PNG',video:'Export video',pick:'Pick a signal',novideo:'This browser cannot record video',ema_stack:'EMA alignment',ema200:'Side of EMA200',macd:'MACD',rsi:'RSI',vwap:'VWAP',momentum:'Momentum',volume:'Volume anomaly',breakout:'Breakout',structure:'Market structure',higher_tf:'Higher timeframe agrees'}};
const store={get:k=>{try{return localStorage[k]}catch{}},set:(k,v)=>{try{localStorage[k]=v}catch{}}};
let lang=store.get('lang')||'ar',tab='market',q='',sort='volume',D={},pick=null;
const $=s=>document.querySelector(s),t=k=>T[lang][k]||k,esc=s=>String(s).replace(/[&<>"]/g,c=>`&#${c.charCodeAt(0)};`);
const f=n=>Number(n).toLocaleString('en',{maximumSignificantDigits:6}),when=x=>x?new Date(x).toLocaleString(lang):'—';
const price=s=>D.market?.pairs.find(p=>p.symbol===s)?.price;
function card(s){const p=price(s.symbol);return `<div class="card ${s.tier}"><div class="row"><b><bdi>${esc(s.symbol.replace('USDT',' / USDT'))}</bdi></b><b class="${s.direction==='LONG'?'up':'dn'}">${s.direction}</b><span>${s.tier} · ${s.tf}</span><span>${s.status}</span></div>
<div class="grid">${[[t('price'),p?f(p):'—'],[t('entry'),f(s.entry)],[t('stop'),f(s.stop)],...[1,2,3].map(n=>['TP'+n+(s.tpHit>=n?' ✓':''),f(s['tp'+n])]),['R/R','1:'+s.rr],[t('score'),s.score+'/100']].map(([k,v])=>`<div><span class="mu">${k}</span><br><bdi>${v}</bdi></div>`).join('')}</div>
<div class="mu">${s.reasons.map(t).join('، ')}<br>${when(s.createdAt)}</div><button data-chart="${s.id}">${t('studio')}</button></div>`}
function rowsHtml(){const l=(D.market?.pairs||[]).filter(p=>p.symbol.includes(q.toUpperCase())).sort((a,b)=>b[sort]-a[sort]);return l.map(p=>`<div class="card row"><b><bdi>${esc(p.symbol)}</bdi></b><bdi>${f(p.price)}</bdi><bdi class="${p.change<0?'dn':'up'}">${p.change}%</bdi><span class="mu">${t('vol')} <bdi>${f(Math.round(p.volume))}</bdi></span></div>`).join('')||t('empty')}
function render(){
 document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';$('#lang').textContent=lang==='ar'?'EN':'ع';
 $('#status').textContent=(D.market?.online?t('online'):t('offline'))+' | '+when(D.market?.updatedAt);
 $('#nav').innerHTML=['market','signals','stats','studio','alerts'].map(k=>`<button data-tab="${k}" class="${k===tab?'on':''}">${t(k)}</button>`).join('');
 const v=$('#view'),sig=D.signals||[];
 if(tab==='market'){v.innerHTML=`<input id="q" placeholder="${t('search')}" value="${esc(q)}"> <select id="sort">${[['volume','vol'],['change','change'],['trades','trades']].map(([k,l])=>`<option value="${k}" ${k===sort?'selected':''}>${t(l)}</option>`).join('')}</select><div id="list">${rowsHtml()}</div>`;
  $('#q').oninput=e=>{q=e.target.value;$('#list').innerHTML=rowsHtml()};$('#sort').onchange=e=>{sort=e.target.value;render()}}
 if(tab==='signals')v.innerHTML=`<p class="mu">${t('analysis')}</p>`+(sig.map(card).join('')||t('empty'));
 if(tab==='stats')v.innerHTML='<div class="grid">'+Object.entries(D.stats||{}).map(([k,x])=>`<div class="card">${t(k)}<b class="big">${x??'—'}</b></div>`).join('')+'</div>';
 if(tab==='alerts')v.innerHTML=`<button id="notify">${t('notify')}: ${store.get('notify')==='1'?'✓':'✗'}</button>`+(D.events||[]).map(e=>`<div class="card"><bdi>${esc(e.symbol)} ${e.tf} ${e.type}</bdi><div class="mu">${when(e.at)}</div></div>`).join('');
 if(tab==='studio')studio(v,sig);
}
function studio(v,sig){
 const s=sig.find(x=>x.id==pick)||sig[0];if(!s){v.textContent=t('empty');return}
 const coin=s.symbol.replace('USDT',''),ar=lang==='ar',title=ar?`تحليل ${coin} على إطار ${s.tf}: سيناريو ${s.direction}`:`${coin} ${s.tf} analysis: ${s.direction} scenario`;
 const levels=`${t('entry')} ${f(s.entry)} | ${t('stop')} ${f(s.stop)} | TP ${[s.tp1,s.tp2,s.tp3].map(f).join(' / ')}`;
 const text=[title,'',(ar?'قراءة فنية مبنية على: ':'Technical read based on: ')+s.reasons.map(t).join(', '),levels,t('analysis'),'',`#${coin} #${coin}USDT #crypto #TechnicalAnalysis #Shorts`,'',(ar?'التعليق الصوتي: ':'Voiceover: ')+title+'. '+levels+'. '+t('analysis')].join('\n');
 v.innerHTML=`<select id="pick">${sig.map(x=>`<option value="${x.id}" ${x===s?'selected':''}>${esc(x.symbol)} ${x.tf} ${x.direction}</option>`).join('')}</select><textarea id="text">${esc(text)}</textarea><button id="copy">${t('copy')}</button> <button id="png">${t('png')}</button> <button id="vid">${t('video')}</button><p><canvas id="cv" width="1080" height="1920" style="width:270px"></canvas></p>`;
 const c=$('#cv'),x=c.getContext('2d');
 function draw(k=1){x.fillStyle='#101214';x.fillRect(0,0,1080,1920);x.textAlign='center';
  const w=(s,y,size,col='#eceae4')=>{x.fillStyle=col;x.font=`600 ${size}px system-ui`;x.fillText(s,540,y,980)};
  w('QUANT SIGNALS',180,64,'#d9b45a');w(coin+' / USDT',360,100);w(`${s.direction}  ${s.tf}  ${s.tier}`,480,60,s.direction==='LONG'?'#3fbf7f':'#e5605a');
  [['TP3',s.tp3],['TP2',s.tp2],['TP1',s.tp1],[t('entry'),s.entry],[t('stop'),s.stop]].slice(0,Math.ceil(5*k)).forEach(([l,n],i)=>w(`${l}   ${f(n)}`,720+i*160,66,i<3?'#3fbf7f':i<4?'#d9b45a':'#e5605a'));
  w(`${t('score')} ${s.score}/100 | ${s.status}`,1600,48);w(when(s.createdAt),1690,36,'#9a9da3');w(ar?'تحليل فقط، ليست نصيحة مالية':'Analysis only, not financial advice',1800,36,'#9a9da3')}
 draw();
 const dl=(url,name)=>Object.assign(document.createElement('a'),{href:url,download:name}).click();
 $('#pick').onchange=e=>{pick=e.target.value;render()};$('#copy').onclick=()=>navigator.clipboard.writeText($('#text').value);
 $('#png').onclick=()=>dl(c.toDataURL(),coin+'.png');
 $('#vid').onclick=()=>{const mime=['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp9','video/webm'].find(x=>window.MediaRecorder?.isTypeSupported?.(x));if(!mime)return alert(t('novideo'));
  const ext=mime.includes('mp4')?'mp4':'webm',rec=new MediaRecorder(c.captureStream(30),{mimeType:mime}),parts=[],start=performance.now();
  rec.ondataavailable=e=>parts.push(e.data);rec.onstop=()=>dl(URL.createObjectURL(new Blob(parts,{type:mime})),coin+'.'+ext);rec.start();
  (function frame(n){const k=(n-start)/6000;draw(Math.min(1,Math.max(.1,k*2)));k<1?requestAnimationFrame(frame):rec.stop()})(start)};
}
let lastEvent;
async function load(){
 try{const keys=['market','signals','stats','events'],r=await Promise.all(keys.map(async k=>{const x=await fetch('/api/'+k);if(!x.ok)throw 0;return x.json()}));keys.forEach((k,i)=>D[k]=r[i])}
 catch{if(D.market)D.market.online=false}
 const top=D.events?.[0];
 if(top){if(lastEvent&&store.get('notify')==='1'&&window.Notification?.permission==='granted')for(const e of D.events.filter(e=>e.id>lastEvent))try{const reg=await navigator.serviceWorker?.ready;if(reg?.showNotification)await reg.showNotification(`${e.symbol} ${e.type}`,{tag:e.key,body:`${e.tf} · ${when(e.at)}`,icon:'/icon.svg'});else console.warn('Service worker notifications are unavailable')}catch(err){console.warn('Notification failed',err)}lastEvent=top.id}
 if(tab!=='studio'&&document.activeElement?.id!=='q')render();else if(!$('#view').children.length)render();
}
document.onclick=async e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.tab){tab=b.dataset.tab;render()}
 if(b.dataset.chart){pick=b.dataset.chart;tab='studio';render()}
 if(b.id==='lang'){lang=lang==='ar'?'en':'ar';store.set('lang',lang);render()}
 if(b.id==='notify'){const on=store.get('notify')!=='1';if(on)await window.Notification?.requestPermission();store.set('notify',on?'1':'0');render()}};
render();load();setInterval(load,15000);navigator.serviceWorker?.register('sw.js');
