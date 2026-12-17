const C = window.DEMO;
const PXL_WA = "905441428043";
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const G = C.dialect === "gulf";
const T = {
  food:  {cta:"شوف المنيو واطلب", list:"المنيو", sub:"اختار اللي نفسك فيه وابعت الطلب على واتساب في ثانية.", go:"اطلب على واتساب", unit:"صنف", sheet:"طلبك", proof:"الناس بتقول"},
  dental:{cta:"احجز ميعادك", list:"خدماتنا", sub:"اختار الخدمة واليوم والساعة، والحجز يوصل العيادة على واتساب.", go:"احجز على واتساب", unit:"خدمة", sheet:"حجزك", proof:"تجارب المرضى"},
  salon: {cta:"احجزي ميعادك", list:"الخدمات", sub:"اختاري الخدمة والميعاد، والحجز يوصل الصالون على واتساب.", go:"احجزي على واتساب", unit:"خدمة", sheet:"حجزك", proof:"العميلات بيقولوا"}
}[C.trade];
if (G) { T.sub = T.sub.replace("اللي نفسك فيه","اللي تبغاه").replace("اختار ","اختر ").replace("في ثانية","بثواني"); }
Object.assign(T, C.copy||{});
document.body.insertAdjacentHTML("afterbegin", `<div class="ribbon"><span>${G?"نموذج تجريبي سوّته":"نموذج تجريبي عملته"} <span class="px">pxl<i></i></span> مخصوص لـ<b>${esc(C.name)}</b> · ${G?"مو الموقع الرسمي":"مش الموقع الرسمي"}</span></div><header class="hero"><div class="wrap" style="display:flex;flex-direction:column;flex:1"><div class="ghost-glyph" aria-hidden="true" id="glyph"></div><div class="mono" aria-hidden="true" id="mono"></div><div style="margin-top:40px"><div class="kicker" id="kicker"></div><h1 id="title"></h1><span class="latin" id="latin"></span><p class="tag" id="tagline"></p><div class="hero-ctas"><a class="btn main" href="#list" id="heroCta"></a><a class="btn ghost" id="igBtn" target="_blank" rel="noopener">انستجرام</a></div></div></div></header><div class="marquee" aria-hidden="true"><div class="track" id="mq"></div></div><main class="wrap"><section id="list"><h2 id="listTitle"></h2><p class="sub" id="listSub"></p><div id="cats"></div><p class="foot-note" id="priceNote"></p></section><section id="proof" hidden><h2 id="proofTitle"></h2><div class="quote"><p id="qText"></p><cite id="qSrc"></cite></div></section><section><h2 id="visitTitle"></h2><div class="info" id="info"></div></section></main><footer>نموذج لـ${esc(C.name)} · الأسعار والصور للتوضيح · من <span class="px">pxl</span></footer><div class="bar" id="bar"><div class="sum"><b id="barCount"></b><span id="barHint"></span></div><button class="go" id="barGo"><svg class="wa-ico" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-3.9-4.7-4.1-.1-.2-1.1-1.5-1.1-2.8s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.2z"/></svg><span id="barGoTxt"></span></button></div><div class="scrim" id="scrim"></div><div class="sheet" id="sheet" role="dialog" aria-modal="true"><div class="grab"></div><div id="sheetBody"></div></div>`);
const isFood = C.trade === "food";

/* hero */
$("#mono").textContent = C.monogram || C.name.trim()[0]; $("#glyph").textContent = $("#mono").textContent;
$("#kicker").textContent = [C.kind, C.district, C.city].filter(Boolean).join(" · ");
$("#title").innerHTML = C.name.split(" ").map((w,i)=>`<span class="w" style="animation-delay:${.15+i*.12}s">${esc(w)}</span>`).join(" ");
if (/^[\x00-\x7F]+$/.test(C.name)) { $("#title").dir = "ltr"; $("#title").style.textAlign = "right"; }
$("#latin").textContent = C.nameLatin || "";
$("#tagline").textContent = C.tagline;
$("#heroCta").textContent = T.cta;
if (C.instagram) $("#igBtn").href = "https://instagram.com/" + C.instagram.replace("@",""); else $("#igBtn").remove();
const allItems = C.sections.flatMap(s => s.items);
const mqTxt = allItems.slice(0,8).map(i=>`<span>${esc(i.name)}</span>`).join("");
$("#mq").innerHTML = mqTxt + mqTxt;

/* list */
$("#listTitle").textContent = T.list; $("#listSub").textContent = T.sub;
$("#priceNote").textContent = C.priceNote || (allItems.some(i=>i.price) ? "الأسعار من المصادر المنشورة وممكن تتغير." : "");
const cart = new Map(); let uid = 0;
$("#cats").innerHTML = C.sections.map(s => `<div class="cat"><h3>${esc(s.title)}</h3>${s.items.map(it => { it.id = "i"+(uid++); return `
  <div class="item"><div class="t"><div class="n">${esc(it.name)}${it.tag?`<span class="badge">${esc(it.tag)}</span>`:""}</div>${it.desc?`<div class="d">${esc(it.desc)}</div>`:""}</div>
  ${it.price?`<div class="p">${esc(it.price)} ${esc(C.currency||"")}</div>`:""}
  <button class="add" data-id="${it.id}" aria-label="أضف ${esc(it.name)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg><span class="qty"></span></button></div>`}).join("")}</div>`).join("");
const byId = Object.fromEntries(allItems.map(i=>[i.id,i]));
const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target);} }), {threshold:.15});
document.querySelectorAll(".item").forEach((el,i)=>{ el.style.transitionDelay = (i%6)*60+"ms"; io.observe(el); });

function fly(from){
  const r = from.getBoundingClientRect(), b = $("#barGo").getBoundingClientRect();
  const d = document.createElement("div"); d.className="fly"; document.body.appendChild(d);
  const x0=r.left+r.width/2-7,y0=r.top+r.height/2-7,x1=(b.width?b.left+b.width/2:innerWidth/2)-7,y1=(b.height?b.top:innerHeight-40)-7;
  d.animate([{transform:`translate(${x0}px,${y0}px) scale(1)`},{transform:`translate(${(x0+x1)/2}px,${Math.min(y0,y1)-120}px) scale(1.3)`},{transform:`translate(${x1}px,${y1}px) scale(.4)`,opacity:.2}],{duration:650,easing:"cubic-bezier(.5,0,.3,1)"}).onfinish=()=>{d.remove();$("#bar").classList.remove("pulse");void $("#bar").offsetWidth;$("#bar").classList.add("pulse")};
}
document.addEventListener("click", e => {
  const b = e.target.closest(".add"); if (!b) return;
  const id = b.dataset.id, q = cart.get(id) || 0;
  if (isFood) { cart.set(id, q+1); fly(b); }
  else if (q) cart.delete(id); else { cart.set(id,1); fly(b); }
  if (navigator.vibrate) navigator.vibrate(12);
  render();
});
function render(){
  document.querySelectorAll(".add").forEach(b => { const q = cart.get(b.dataset.id)||0; b.classList.toggle("on", q>0); b.querySelector(".qty").textContent = q>1?q:""; });
  const n = [...cart.values()].reduce((a,b)=>a+b,0);
  $("#bar").classList.toggle("show", n>0);
  $("#barCount").textContent = n===1 ? `${T.unit} واحد` : `${n} ${isFood?"أصناف":"خدمات"}`;
  $("#barHint").textContent = isFood ? (G?"جاهز ينرسل":"جاهز يتبعت") : (G?"باقي تختار الموعد":"فاضل تختار الميعاد");
  $("#barGoTxt").textContent = isFood ? "كمّل الطلب" : "كمّل الحجز";
}

/* proof + info */
if (C.highlight && C.highlight.quote) { $("#proof").hidden=false; $("#proofTitle").textContent=T.proof; $("#qText").textContent = "«"+C.highlight.quote+"»"; $("#qSrc").textContent = C.highlight.source||""; }
$("#visitTitle").textContent = isFood ? (G?"حيّاكم عندنا":"تعالى زورنا") : (G?"موقعنا":"مكاننا");
$("#info").innerHTML = [["العنوان",C.address||C.district+"، "+C.city],["المواعيد",C.hours||"—"],["انستجرام",C.instagram||"—"],["واتساب","رقم "+(C.ownerLabel||"المحل")+" هنا"]].map(([k,v])=>`<div><b>${k}</b>${esc(v)}</div>`).join("");

/* sheet */
const days = [...Array(7)].map((_,i)=>{const d=new Date();d.setDate(d.getDate()+i+1);return d});
const fmtDay = d => new Intl.DateTimeFormat("ar-EG",{weekday:"long"}).format(d);
const fmtDate = d => new Intl.DateTimeFormat("ar-EG",{day:"numeric",month:"short"}).format(d);
const slots = C.slots || ["11:00 ص","1:00 م","4:00 م","6:30 م","8:00 م"];
let pick = {day:0, slot:null, mode:"توصيل"};
function openSheet(){
  const lines = [...cart].map(([id,q])=>{const it=byId[id];return `<div><span>${q>1?q+" × ":""}${esc(it.name)}</span><span>${it.price?esc(it.price)+" "+esc(C.currency||""):""}</span></div>`}).join("");
  $("#sheetBody").innerHTML = `<h4>${T.sheet}</h4><div class="lines">${lines}</div>
   ${isFood ? `<div class="lbl">الاستلام</div><div class="chips" data-k="mode">${["توصيل","استلام من المحل"].map(m=>`<button class="chip ${pick.mode===m?"on":""}" data-v="${m}">${m}</button>`).join("")}</div>`
   : `<div class="lbl">اليوم</div><div class="chips" data-k="day">${days.map((d,i)=>`<button class="chip ${pick.day===i?"on":""}" data-v="${i}">${fmtDay(d)}<small>${fmtDate(d)}</small></button>`).join("")}</div>
      <div class="lbl">الساعة</div><div class="chips" data-k="slot">${slots.map(s=>`<button class="chip ${pick.slot===s?"on":""}" data-v="${s}">${s}</button>`).join("")}</div>`}
   <div class="lbl">الاسم</div><input class="f" id="nm" placeholder="${G?"اسمك الكريم":"اسمك"}" autocomplete="name">
   <button class="send" id="send">${$("#barGo").querySelector("svg").outerHTML} ${T.go}</button>
   <p class="small">${G?"هذا نموذج: الرسالة ما راح تنرسل لأحد، بس تشوف شكلها.":"ده نموذج: الرسالة مش هتتبعت لحد، هتشوف شكلها بس."}</p>`;
  $("#scrim").classList.add("open"); $("#sheet").classList.add("open");
}
function closeSheet(){ $("#scrim").classList.remove("open"); $("#sheet").classList.remove("open"); }
$("#barGo").onclick = openSheet; $("#scrim").onclick = closeSheet;
$("#sheet").addEventListener("click", e => {
  const c = e.target.closest(".chip");
  if (c) { const k=c.parentElement.dataset.k; pick[k] = k==="day"?+c.dataset.v:c.dataset.v; c.parentElement.querySelectorAll(".chip").forEach(x=>x.classList.toggle("on",x===c)); return; }
  if (e.target.closest("#send")) reveal();
  if (e.target.closest("#again")) { closeSheet(); }
});
function message(nm){
  const items = [...cart].map(([id,q])=>`• ${q>1?q+" × ":""}${byId[id].name}`).join("\n");
  const hi = G ? "السلام عليكم" : "أهلاً";
  if (isFood) return `${hi} ${C.name} 👋\n${G?"أبغى":"عايز"} أطلب:\n${items}\n\n${pick.mode}\nالاسم: ${nm}`;
  return `${hi} ${C.name} 👋\n${G?"أبغى":"عايز"} أحجز:\n${items}\n\nيوم ${fmtDay(days[pick.day])} ${fmtDate(days[pick.day])}${pick.slot?" الساعة "+pick.slot:""}\nالاسم: ${nm}`;
}
function reveal(){
  const nm = ($("#nm").value||"").trim() || (G?"عبدالله":"أحمد");
  const msg = message(nm);
  const now = new Date().toLocaleTimeString("ar-EG",{hour:"numeric",minute:"2-digit"});
  const pxlText = encodeURIComponent(G?`مرحبا PXL، شفت النموذج اللي سويتوه لـ${C.name} وأبغى أعرف أكثر.`:`أهلاً PXL، شفت النموذج اللي عملتوه لـ${C.name} وعايز أعرف أكتر.`);
  $("#sheetBody").innerHTML = `<h4>${G?"كذا بالضبط توصلك":"كده بالظبط بتوصلك"}</h4>
   <div class="wa"><div class="wa-top"><div class="av">${esc(C.monogram||C.name[0])}</div><div>${esc(C.name)}<small>واتساب ${esc(C.ownerLabel||"المحل")}</small></div></div>
   <div class="wa-body"><div class="bub"><span id="typed"></span><span class="caret"></span><span class="tm">${now} ✓✓</span></div></div></div>
   <div class="explain"><b>${G?"في الموقع الحقيقي، هالرسالة توصل واتساب "+esc(C.name)+" مباشرة.":"في الموقع الحقيقي، الرسالة دي بتوصل على واتساب "+esc(C.name)+" على طول."}</b>${G?"بدون تطبيق، ولا عمولة على كل "+(isFood?"طلب":"حجز")+"، ولا رسائل تضيع في الخاص.":"من غير تطبيق، ولا عمولة على كل "+(isFood?"طلب":"حجز")+"، ولا رسايل ضايعة في الخاص."}</div>
   <a class="btn pxl-cta" href="https://wa.me/${PXL_WA}?text=${pxlText}" target="_blank" rel="noopener">${G?"تبي هذا لـ":"عايز ده لـ"}${esc(C.name)}؟ كلّم PXL</a>
   <button class="btn ghost" id="again" style="width:100%;justify-content:center;margin-top:10px">رجوع للصفحة</button>`;
  const el = $("#typed"); let i = 0; const chars = [...msg];
  (function step(){ if (i<chars.length){ el.textContent += chars[i++]; setTimeout(step, chars[i-1]==="\n"?90:14);} else document.querySelector(".caret")?.remove(); })();
}
