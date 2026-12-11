const $ = (id) => document.getElementById(id);
let markets = [];
let currentLang = "ar";
const words = {
  ar:{subtitle:"ذكاء سوق العملات الرقمية — Spot",eyebrow:"لوحة مراقبة السوق",title:"اكتشف الفرص قبل الحركة",intro:"فحص وتحليل تجريبي لأسواق Spot، دون تنفيذ تداول حقيقي.",refresh:"تحديث الأسواق",markets:"أعلى أسواق USDT الفورية",pair:"الزوج",price:"السعر",change:"التغير 24س",volume:"حجم USDT",analysis:"نتيجة التحليل",creator:"استوديو المحتوى",creatorText:"بعد مراجعة التحليل، جهّز مسودة قصيرة وهاشتاغات. النشر يتم يدوياً من حسابك.",caption:"إنشاء مسودة",copy:"نسخ النص",footer:"تحليل فقط — لا تداول حقيقي ولا ضمان للأرباح."},
  en:{subtitle:"Crypto market intelligence — Spot",eyebrow:"Market monitor",title:"Find opportunities before the move",intro:"Experimental Spot-market screening. No live trading is performed.",refresh:"Refresh markets",markets:"Top USDT Spot markets",pair:"Pair",price:"Price",change:"24h change",volume:"USDT volume",analysis:"Analysis result",creator:"Content studio",creatorText:"Review the analysis, then prepare a short draft and hashtags. You publish manually.",caption:"Create draft",copy:"Copy text",footer:"Analysis only — no live trading and no profit guarantee."}
};
function setStatus(message){$("status").textContent=message}
function fmt(n){return Number(n).toLocaleString(undefined,{maximumSignificantDigits:8})}
function renderMarkets(rows){
  $("markets").innerHTML=rows.map(m=>`<tr><td><b>${m.symbol}</b></td><td>${fmt(m.last_price)}</td><td class="${m.change_percent>=0?"positive":"negative"}">${m.change_percent.toFixed(2)}%</td><td>${fmt(m.quote_volume)}</td><td><button class="secondary analyze" data-symbol="${m.symbol}">تحليل</button></td></tr>`).join("");
  document.querySelectorAll(".analyze").forEach(btn=>btn.addEventListener("click",()=>analyze(btn.dataset.symbol)));
}
async function refreshMarkets(){
  setStatus("جارٍ جلب بيانات Spot العامة...");
  $("refresh").disabled=true;
  try{
    const res=await fetch("/api/markets?limit=40");
    const data=await res.json();
    if(!res.ok) throw new Error(data.detail||"Provider error");
    markets=data.markets||[];
    renderMarkets(markets);
    $("updated").textContent=new Date(data.updated_at).toLocaleString();
    setStatus(`تم تحميل ${markets.length} زوجاً من ${data.provider}`);
  }catch(err){setStatus("تعذر جلب البيانات: "+err.message);$("markets").innerHTML='<tr><td colspan="5">لا توجد بيانات مؤكدة حالياً. حاول لاحقاً.</td></tr>'}
  finally{$("refresh").disabled=false}
}
async function analyze(symbol){
  $("analysis").textContent="جارٍ التحليل...";
  $("contentSymbol").value=symbol;
  try{
    const interval=$("interval").value;
    const res=await fetch(`/api/analyze/${encodeURIComponent(symbol)}?interval=${interval}`);
    const d=await res.json();
    if(!res.ok) throw new Error(d.detail||"Analysis failed");
    $("analysis").innerHTML=`<div class="signal">
      <div class="metric"><small>Score / 100</small><b>${d.score}</b></div>
      <div class="metric"><small>Last price</small><b>${fmt(d.last_price)}</b></div>
      <div class="metric"><small>RSI 14</small><b>${d.rsi_14??"—"}</b></div>
      <div class="metric"><small>Volume ratio</small><b>${d.volume_ratio}x</b></div>
      <div class="metric"><small>EMA 9</small><b>${fmt(d.ema_9)}</b></div>
      <div class="metric"><small>EMA 21</small><b>${fmt(d.ema_21)}</b></div>
    </div><p><b>Status:</b> ${d.status}</p><p class="reasons">${d.reasons.length?d.reasons.join(" · "):"لا توجد أسباب كافية لإشارة إيجابية."}</p><small>${d.disclaimer} · ${new Date(d.analyzed_at).toLocaleString()}</small>`;
    setStatus("اكتمل التحليل — راجع النتيجة قبل إعداد أي محتوى.");
  }catch(err){$("analysis").textContent="تعذر التحليل: "+err.message}
}
function makeCaption(){
  const symbol=$("contentSymbol").value.trim().toUpperCase()||"CRYPTO";
  const ar=`🔎 مراقبة السوق: ${symbol}\nتحليل فني تعليمي لسوق Spot، وليس توصية مضمونة. راجع السعر والسيولة وإدارة المخاطر قبل اتخاذ أي قرار.\n\n#Crypto #SpotTrading #تحليل_فني #عملات_رقمية #QUANTSIGNALS`;
  const en=`🔎 Market watch: ${symbol}\nEducational Spot-market analysis, not a guaranteed signal. Verify price, liquidity and risk before making decisions.\n\n#Crypto #SpotTrading #TechnicalAnalysis #QUANTSIGNALS`;
  $("caption").value=ar+"\n\n"+en;
}
$("refresh").addEventListener("click",refreshMarkets);
$("makeCaption").addEventListener("click",makeCaption);
$("copyCaption").addEventListener("click",async()=>{try{await navigator.clipboard.writeText($("caption").value);setStatus("تم نسخ المسودة")}catch{setStatus("تعذر النسخ؛ حدد النص وانسخه يدوياً")}});
$("language").addEventListener("click",()=>{
  currentLang=currentLang==="ar"?"en":"ar";
  document.documentElement.lang=currentLang;document.documentElement.dir=currentLang==="ar"?"rtl":"ltr";
  document.querySelectorAll("[data-i18n]").forEach(el=>{const key=el.dataset.i18n;if(words[currentLang][key])el.textContent=words[currentLang][key]});
  $("language").textContent=currentLang==="ar"?"EN":"عربي";
});
if("serviceWorker" in navigator) window.addEventListener("load",()=>navigator.serviceWorker.register("/static/sw.js").catch(()=>{}));
