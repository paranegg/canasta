// Visual effects and themes. Reads the DOM only; game.js just dispatches 'canasta:render' and 'canasta:result'.
(()=>{
'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const reduce=()=>!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
const rand=(a,b)=>a+Math.random()*(b-a);
const layer=document.createElement('div');layer.id='fx';layer.setAttribute('aria-hidden','true');document.body.appendChild(layer);
const center=el=>{const r=el.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,r}};

/* ---------- particles ---------- */
function burst(x,y,o={}){
 if(reduce())return;
 const {count=16,colors=['#f2c94c','#fff3c4','#ffffff'],spread=90,life=900,size=[4,8],gravity=60}=o;
 for(let i=0;i<count;i++){
  const p=document.createElement('i'),s=rand(size[0],size[1]);
  p.className='fx-p';
  Object.assign(p.style,{width:s+'px',height:s+'px',background:colors[i%colors.length],borderRadius:i%3?'50%':'1px',left:x-s/2+'px',top:y-s/2+'px'});
  layer.appendChild(p);
  const a=rand(0,Math.PI*2),d=rand(spread*.4,spread),dx=Math.cos(a)*d,dy=Math.sin(a)*d;
  const an=p.animate([{transform:'translate(0,0) scale(1)',opacity:1},{transform:'translate('+dx+'px,'+(dy+gravity)+'px) scale(.2) rotate('+rand(-180,180)+'deg)',opacity:0}],
   {duration:life*rand(.7,1.15),easing:'cubic-bezier(.12,.7,.3,1)'});
  an.onfinish=()=>p.remove();
 }
}
function floatText(x,y,text,cls=''){
 const t=document.createElement('div');
 t.className='fx-text '+cls;t.textContent=text;t.style.left=x+'px';t.style.top=y+'px';
 layer.appendChild(t);
 if(reduce()||!t.animate){setTimeout(()=>t.remove(),1400);return}
 t.animate([{transform:'translate(-50%,-30%) scale(.7)',opacity:0},{transform:'translate(-50%,-70%) scale(1.08)',opacity:1,offset:.2},{transform:'translate(-50%,-190%) scale(1)',opacity:0}],
  {duration:1500,easing:'cubic-bezier(.2,.7,.3,1)'}).onfinish=()=>t.remove();
}
function confetti(n=100){
 if(reduce())return;
 const colors=['#f2c94c','#fff3c4','#e6c681','#ef6f6f','#7fd0f7','#9be5b5','#ffffff'];
 for(let i=0;i<n;i++){
  const p=document.createElement('i'),w=rand(6,10),h=rand(10,16);
  p.className='fx-p';
  Object.assign(p.style,{width:w+'px',height:h+'px',background:colors[i%colors.length],left:rand(0,innerWidth)+'px',top:'-24px',borderRadius:'2px'});
  layer.appendChild(p);
  const dx=rand(-120,120),dur=rand(2200,3800);
  p.animate([{transform:'translate(0,0) rotate(0deg)',opacity:1},{transform:'translate('+dx+'px,'+(innerHeight+60)+'px) rotate('+rand(360,1080)+'deg)',opacity:.85}],
   {duration:dur,delay:rand(0,700),easing:'cubic-bezier(.3,.2,.5,1)',fill:'backwards'}).onfinish=()=>p.remove();
 }
}

/* ---------- reactions to game state (diffs between renders) ---------- */
let prevCan=new Set(),prevR3=[0,0],prevFrozen=false,prevHand=new Set();
const pulseUntil=new Map();
const countR3=sel=>{const el=$(sel);const m=el&&el.textContent.match(/×(\d+)/);return m?+m[1]:0};

function celebrate(el){
 const mine=el.dataset.t==='0',red=el.classList.contains('can-red'),pts=red?500:300,c=center(el);
 burst(c.x,c.y,{count:mine?24:12,spread:mine?110:70,colors:red?['#f2c94c','#ffd9d9','#ffffff','#ef6f6f']:['#f2c94c','#e8eef0','#ffffff','#9fb3b8']});
 floatText(c.x,c.y-6,(red?'★ 레드 카나스타 +':'★ 블랙 카나스타 +')+pts,mine?'':'opp');
}
function dealAnim(){
 const stock=$('#stock .back')||$('#stock');if(!stock||reduce())return;
 const s=center(stock);
 $$('#hand .card').forEach((el,i)=>{
  el.style.animation='none';
  const c=center(el);
  if(!el.animate)return;
  el.animate([{translate:(s.x-c.x)+'px '+(s.y-c.y)+'px',opacity:0,scale:'.55'},{translate:'0px 0px',opacity:1,scale:'1'}],
   {duration:520,delay:i*55,easing:'cubic-bezier(.2,.8,.25,1)',fill:'backwards'});
 });
}
function onRender(){
 // canasta completed
 const cur=new Set(),now=Date.now();
 $$('#myMelds .mg.can-red,#myMelds .mg.can-blk,#oppMelds .mg.can-red,#oppMelds .mg.can-blk').forEach(el=>{
  const key=el.dataset.t+'-'+el.dataset.rank+(el.classList.contains('can-red')?'r':'b');
  cur.add(key);
  if(!prevCan.has(key)){celebrate(el);pulseUntil.set(key,now+1800)}
  if((pulseUntil.get(key)||0)>now)el.classList.add('fx-pulse');
 });
 prevCan=cur;
 // red 3 bonus
 const r3=[countR3('#myRed'),countR3('#oppRed')];
 [['#myRed',0,''],['#oppRed',1,'opp']].forEach(([sel,i,cls])=>{
  if(r3[i]>prevR3[i]){
   const chip=$(sel+' .chip');
   if(chip){const c=center(chip);floatText(c.x,c.y,r3[i]===4?'+800 빨간 3 전부!':'+100','red '+cls);burst(c.x,c.y,{count:8,spread:46,colors:['#ef6f6f','#ffd0d0'],size:[3,6],life:700})}
  }
 });
 prevR3=r3;
 // pile freezes
 const pile=$('#pile'),fz=!!(pile&&pile.classList.contains('frozen'));
 if(fz&&!prevFrozen){
  const st=$('#pileStack');
  if(st){const c=center(st);burst(c.x,c.y,{count:14,spread:70,colors:['#d6f2ff','#9ad8f7','#ffffff'],gravity:20});floatText(c.x,c.y+10,'❄ 얼어붙음','ice')}
 }
 prevFrozen=fz;
 // fresh deal
 const ids=$$('#hand .card').map(e=>e.dataset.id);
 const fresh=ids.filter(id=>!prevHand.has(id));
 if(ids.length>=10&&fresh.length>=ids.length-1)dealAnim();
 prevHand=new Set(ids);
}
document.addEventListener('canasta:render',()=>{try{onRender()}catch(e){console.error('fx',e)}});

/* ---------- result screen: count-up + celebration ---------- */
function animateNumber(td,start,end,signed,delay,dur){
 const fmt=v=>(signed&&v>0?'+':'')+Math.round(v);
 td.textContent=fmt(start);
 const t0=performance.now()+delay;
 const tick=now=>{
  const k=Math.max(0,Math.min(1,(now-t0)/dur)),e=1-Math.pow(1-k,3);
  td.textContent=fmt(start+(end-start)*e);
  if(k<1)requestAnimationFrame(tick);
 };
 requestAnimationFrame(tick);
}
function countUp(){
 if(reduce())return;
 const rows=$$('#resultBox .breakdown tr');let totals=null;
 rows.forEach(tr=>{if((tr.children[0]&&tr.children[0].textContent||'').includes('이번 판 합계'))totals=[...tr.children].slice(1).map(td=>parseInt(td.textContent.replace(/[+,]/g,''),10))});
 rows.forEach((tr,ri)=>{
  const label=(tr.children[0]&&tr.children[0].textContent)||'';
  [...tr.children].slice(1).forEach((td,ci)=>{
   if(td.tagName!=='TD'||td.children.length)return;
   const txt=td.textContent.trim();
   if(!/^[+-]?[\d,]+$/.test(txt))return;
   const end=parseInt(txt.replace(/[+,]/g,''),10);
   let start=0;if(label.includes('누적')&&totals&&!isNaN(totals[ci]))start=end-totals[ci];
   animateNumber(td,start,end,/^[+-]/.test(txt),350+ri*120,650);
  });
 });
}
document.addEventListener('canasta:result',e=>{
 try{
  const d=e.detail||{};
  countUp();
  if(d.ended&&d.won)setTimeout(()=>confetti(110),250);
  else if(d.handWon)setTimeout(()=>{const r=$('#resultBox').getBoundingClientRect();burst(r.left+r.width/2,r.top+28,{count:26,spread:150})},300);
 }catch(err){console.error('fx',err)}
});

/* ---------- themes (saved on this device) ---------- */
const KEY='canasta-theme';
const load=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'{}')}catch(e){return{}}};
const save=t=>{try{localStorage.setItem(KEY,JSON.stringify(t))}catch(e){}};
function apply(t){
 const h=document.documentElement;
 if(t.table&&t.table!=='green')h.dataset.table=t.table;else delete h.dataset.table;
 if(t.back&&t.back!=='teal')h.dataset.back=t.back;else delete h.dataset.back;
}
const theme=load();apply(theme);
const ts=$('#tableSel'),bs=$('#backSel');
if(ts){ts.value=theme.table||'green';ts.addEventListener('change',()=>{theme.table=ts.value;apply(theme);save(theme)})}
if(bs){bs.value=theme.back||'teal';bs.addEventListener('change',()=>{theme.back=bs.value;apply(theme);save(theme)})}

window.CanastaFX={burst,floatText,confetti,countUp};
})();
