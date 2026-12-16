window.addEventListener('error',e=>{let b=document.getElementById('errBar');if(!b){b=document.createElement('div');b.id='errBar';b.style.cssText='position:fixed;left:0;right:0;bottom:0;z-index:99;background:#b71c1c;color:#fff;padding:8px 14px;font:13px monospace;white-space:pre-wrap';document.body.appendChild(b)}b.textContent='오류: '+e.message+' (줄 '+e.lineno+')'});
(()=>{
'use strict';
const $=s=>document.querySelector(s);
const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const FAST={on:false};
const TEMPOS={slow:{think:950,move:620,settle:420},normal:{think:720,move:460,settle:300},quick:{think:350,move:260,settle:160}};
let tempo=TEMPOS.normal;
const wait=ms=>FAST.on?Promise.resolve():new Promise(r=>setTimeout(r,ms));
const RANKS=['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
const SUITS=['S','H','D','C'];
const SYM={S:'♠',H:'♥',D:'♦',C:'♣'};
const RORD={'3':0,'4':1,'5':2,'6':3,'7':4,'8':5,'9':6,'10':7,'J':8,'Q':9,'K':10,'A':11,'2':12,'JK':13};
const LV=['쉬움','보통','어려움','전문가'];
let uid=0;
const isWild=c=>c.r==='2'||c.r==='JK';
const isRed3=c=>c.r==='3'&&(c.s==='H'||c.s==='D');
const pts=c=>c.r==='JK'?50:(c.r==='2'||c.r==='A')?20:c.r==='3'?(isRed3(c)?100:5):['K','Q','J','10','9','8'].includes(c.r)?10:5;
const sum=a=>a.reduce((t,c)=>t+pts(c),0);
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
function makeDeck(){const d=[];for(let k=0;k<2;k++){for(const s of SUITS)for(const r of RANKS)d.push({id:uid++,r,s});d.push({id:uid++,r:'JK',s:'R'});d.push({id:uid++,r:'JK',s:'B'});}return shuffle(d)}
const sortHand=h=>[...h].sort((a,b)=>RORD[a.r]-RORD[b.r]||a.s.localeCompare(b.s)||a.id-b.id);
const cname=c=>c.r==='JK'?'조커':c.r+SYM[c.s];
const T=p=>p%2;

/* ---------- sound ---------- */
let AC=null,MUTE=false;
function ac(){if(!AC){try{AC=new (window.AudioContext||window.webkitAudioContext)()}catch(e){}}if(AC&&AC.state==='suspended')AC.resume();return AC}
// Kenney Casino Audio (CC0): cardSlide1/2, cardPlace1/2, cardShuffle.
let audioClips=null;
function playCardSound(name,volume,delay=0){
 if(MUTE||FAST.on)return;
 const audio=ac();if(!audio)return;
 if(!audioClips){
  audioClips=Object.fromEntries(Object.entries(CARD_AUDIO).map(([key,clips])=>[
   key,clips.map(clip=>audio.decodeAudioData(Uint8Array.from(atob(clip),char=>char.charCodeAt(0)).buffer).catch(()=>null))
  ]));
 }
 const variants=audioClips[name];
 const start=audio.currentTime+delay;
 variants[Math.floor(Math.random()*variants.length)].then(buffer=>{
  if(!buffer||MUTE||FAST.on)return;
  const source=audio.createBufferSource(),gain=audio.createGain();
  const when=Math.max(start,audio.currentTime);
  const duration=Math.min(buffer.duration,name==='shuffle'?.85:buffer.duration);
  source.buffer=buffer;
  gain.gain.setValueAtTime(volume,when);
  gain.gain.setValueAtTime(volume,when+Math.max(0,duration-.07));
  gain.gain.linearRampToValueAtTime(0,when+duration);
  source.connect(gain);gain.connect(audio.destination);
  source.start(when,0,duration);
 }).catch(()=>{});
}
const land=volume=>playCardSound('place',volume,tempo.move/1000*.84);
const SFX={
 deal(){playCardSound('shuffle',.38)},
 draw(){playCardSound('slide',.46)},
 meld(){playCardSound('slide',.29);land(.45)},
 canasta(){playCardSound('slide',.35);land(.56)},
 discard(){land(.57)},
 take(){playCardSound('slide',.52);land(.31)},
 red3(){playCardSound('place',.20,.18)}
};
const sfx=n=>{try{SFX[n]&&SFX[n]()}catch(e){}};

/* ---------- state ---------- */
// Online play state (net section below). role: null (single player) | 'host' | 'client'.
const NET={role:null};
let S={N:4,score:[0,0],target:5000,handNo:0,log:[],sel:new Set(),phase:'none',turn:0,level:[],drag:null};
const SEEN=new Set();
function log(m,k='sys'){S.log.push({m,k});if(S.log.length>120)S.log.shift();}
const who=p=>S.names?S.names[p]:p===0?'나':S.N===2?'AI':p===2?'파트너':p===1?'상대 A':'상대 B';
// Seats played by a person: seat 0 always, others only in online games.
// Name + subject particle: 샤오란이, 레오가, AI 1이.
const ga=n=>{n=String(n);if(n==='나')return '내가';const c=n.charCodeAt(n.length-1);
 const batchim=c>=0xAC00&&c<=0xD7A3?(c-0xAC00)%28!==0:/[013678]$/.test(n)?true:/[A-Za-z]$/.test(n)?/[LMNlmn]$/.test(n):false;
 return n+(batchim?'이':'가')};
const isHuman=p=>p===0||!!(S.humans&&S.humans[p]);
const kind=p=>p===0?'me':(S.N===4&&p===2)?'pt':'ai';
function newGame(cfg){
 const N=cfg.N||4;
 S={N,score:[0,0],target:cfg.target||5000,handNo:0,log:[],sel:new Set(),phase:'none',turn:0,drag:null,sim:!!cfg.sim,hist:[],tempoKey:cfg.tempoKey||'normal',
  level:cfg.levels||(N===4?[cfg.lvSelf??1,cfg.lvOpp??1,cfg.lvPartner??1,cfg.lvOpp??1]:[cfg.lvSelf??1,cfg.lvOpp??1])};
 if(cfg.names)S.names=cfg.names;
 if(cfg.humans)S.humans=cfg.humans;
 SEEN.clear();newHand();
}
function newHand(){
 flight=null;
 const N=S.N;
 S.stock=makeDeck();S.pile=[];S.frozen=false;S.hands=Array.from({length:N},()=>[]);S.melds=[{},{}];S.red3=[[],[]];
 S.initialDone=[false,false];S.startScore=[...S.score];S.snap=null;S.result=null;S.sel=new Set();S.outPerm=null;
 S.known=Array.from({length:N},()=>({}));S.discards=[];S.lastPileTake=null;S.last=Array(N).fill('');
 const per=N===4?11:15;
 for(let i=0;i<per;i++)for(let p=0;p<N;p++)S.hands[p].push(S.stock.pop());
 for(let p=0;p<N;p++)layRed3(p,true);
 for(;;){const c=S.stock.pop();S.pile.push(c);if(isWild(c)||isRed3(c))S.frozen=true;if(!isWild(c)&&c.r!=='3')break;}
 S.turn=S.handNo%N;S.phase='draw';
 log(`── ${S.handNo+1}번째 판 시작 (${who(S.turn)} 먼저) ──`);
 if(S.frozen)log('시작 더미가 얼어붙어 있어요.');
}
function layRed3(p,replace){let i;while((i=S.hands[p].findIndex(isRed3))>=0){S.red3[T(p)].push(S.hands[p].splice(i,1)[0]);if(replace&&S.stock.length)S.hands[p].push(S.stock.pop());}}
const meldCount=t=>Object.keys(S.melds[t]).length;
const meldPts=t=>Object.values(S.melds[t]).reduce((s,a)=>s+sum(a),0);
const canastaCount=t=>Object.values(S.melds[t]).filter(a=>a.length>=7).length;
const hasCanasta=t=>canastaCount(t)>0;
const minInitial=t=>{const s=S.startScore[t];return s<0?15:s<1500?50:s<3000?90:120};
const frozenFor=t=>S.frozen||!S.initialDone[t];
const top=()=>S.pile[S.pile.length-1];
const fail=(r,ask)=>({ok:false,reason:r,ask:!!ask});
const cloneMelds=m=>Object.fromEntries(Object.entries(m).map(([k,v])=>[k,[...v]]));
let flight=null;
function seatSelector(p){
 return p===0?'#hand':S.N===2||p===2?'#topSeat .seat':p===1?'#leftSeat .seat':'#rightSeat .seat';
}
function queueFlight(from,to,card=null){
 if(FAST.on||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 const source=$(from);
 if(source)flight={start:source.getBoundingClientRect(),to,card};
}
function playFlight(){
 const move=flight;flight=null;
 if(!move)return;
 const target=$(move.to);
 if(!target||typeof target.animate!=='function')return;
 const end=target.getBoundingClientRect(),start=move.start;
 const isCard=target.matches('.card,.meld-face');
 // A meld tile shows its own face card, which is often not the card being added (another suit, or a wild).
 // So the flying card shrinks and fades into the tile instead of standing in for its face.
 const intoMeld=target.matches('.meld-face');
 const ghost=document.createElement('div');
 ghost.innerHTML=move.card?cardHTML(move.card):'<div class="back"></div>';
 const el=ghost.firstElementChild;
 el.classList.remove('enter');
 el.classList.add('flight-card');
 el.setAttribute('aria-hidden','true');
 const stockCard=$('#stock .back');
 const width=isCard?(intoMeld?Math.min(end.width,(target.querySelector('.card')||target).getBoundingClientRect().width||end.width):end.width):(stockCard?.offsetWidth||55);
 const height=isCard?(intoMeld?width*1.4:end.height):width*1.4;
 const cx=end.left+end.width/2,cy=intoMeld?end.bottom-height/2:end.top+end.height/2;
 Object.assign(el.style,{width:width+'px',height:height+'px',left:cx-width/2+'px',top:cy-height/2+'px'});
 const dx=start.left+start.width/2-cx;
 const dy=start.top+start.height/2-cy;
 document.body.append(el);
 if(isCard&&!intoMeld)target.classList.add('flight-arrival');
 const animation=el.animate(intoMeld?[
  {transform:`translate3d(${dx}px,${dy}px,0) scale(1.6)`,opacity:1},
  {transform:'translate3d(0,0,0) scale(1)',opacity:1,offset:.8},
  {transform:'translate3d(0,0,0) scale(.7)',opacity:0}
 ]:[
  {transform:`translate3d(${dx}px,${dy}px,0)`},
  {transform:'translate3d(0,0,0)'}
 ],{duration:tempo.move,easing:'cubic-bezier(.32,.12,.24,1)'});
 const finish=()=>{el.remove();target.classList.remove('flight-arrival')};
 animation.onfinish=finish;animation.oncancel=finish;
}
function snap(p){const t=T(p);return{phase:S.phase,hand:[...S.hands[p]],melds:cloneMelds(S.melds[t]),red3:[...S.red3[t]],pile:[...S.pile],frozen:S.frozen,lastPileTake:S.lastPileTake,p,t}}
function restore(){const s=S.snap;if(!s)return fail('되돌릴 게 없어요');flight=null;S.hands[s.p]=[...s.hand];S.melds[s.t]=cloneMelds(s.melds);S.red3[s.t]=[...s.red3];S.pile=[...s.pile];S.frozen=s.frozen;S.lastPileTake=s.lastPileTake;S.phase=s.phase;return{ok:true}}
function pick(p,ids){const out=[];for(const id of ids){const c=S.hands[p].find(x=>x.id===id);if(!c)return null;out.push(c)}return out}
function removeFromHand(p,cards){const ids=new Set(cards.map(c=>c.id));S.hands[p]=S.hands[p].filter(c=>!ids.has(c.id))}
function validateNew(cards){
 if(cards.length<3)return fail('멜드는 3장 이상이어야 해요');
 if(cards.some(c=>c.r==='3'))return fail('3은 멜드할 수 없어요');
 const nat=cards.filter(c=>!isWild(c)),wil=cards.filter(isWild);
 if(nat.length<2)return fail('내추럴(와일드가 아닌 카드)이 최소 2장 필요해요');
 if(new Set(nat.map(c=>c.r)).size>1)return fail('같은 숫자만 멜드할 수 있어요');
 if(wil.length>3)return fail('와일드는 최대 3장까지예요');
 if(wil.length>nat.length)return fail('와일드가 내추럴보다 많을 수 없어요');
 return{ok:true,rank:nat[0].r};
}
function validateAdd(meld,cards){
 const rank=meld.find(c=>!isWild(c)).r;
 if(rank==='3')return fail('검은 3 묶음에는 카드를 추가할 수 없어요');
 if(cards.some(c=>!isWild(c)&&c.r!==rank))return fail('그 멜드와 숫자가 달라요');
 const nw=cards.filter(isWild).length;
 if(nw&&meld.length>=7)return fail('카나스타에는 와일드를 추가할 수 없어요');
 const wTot=meld.filter(isWild).length+nw,nTot=meld.length+cards.length-wTot;
 if(wTot>3)return fail('한 멜드에 와일드는 최대 3장이에요');
 if(wTot>nTot)return fail('와일드가 내추럴보다 많을 수 없어요');
 return{ok:true,rank};
}
function guardAfter(p){
 const h=S.hands[p],t=T(p);
 if(h.length===0){
  if(!hasCanasta(t))return fail('카나스타가 있어야 손패를 모두 털 수 있어요');
  if(!S.initialDone[t]&&meldPts(t)<minInitial(t))return fail(`최초 멜드는 ${minInitial(t)}점 이상이어야 해요 (현재 ${meldPts(t)}점)`);
  if(S.N===4&&S.outPerm!==true)return fail('파트너의 허락이 필요해요',S.outPerm===null);
  return{ok:true,out:true};
 }
 if(!hasCanasta(t)&&h.length<2)return fail('카나스타가 없으면 손에 최소 1장은 남겨서 버려야 해요');
 if(S.N===4&&hasCanasta(t)&&h.length<=1&&S.outPerm!==true)return fail(S.outPerm===false?'파트너가 나가기를 거절했어요':'파트너의 허락이 필요해요',S.outPerm===null);
 return{ok:true};
}
function doMeld(p,fn){
 if(S.phase!=='play'||S.turn!==p)return fail('지금은 멜드할 수 없어요');
 const t=T(p),before={h:[...S.hands[p]],m:cloneMelds(S.melds[t])};
 const r=fn(t);if(!r.ok)return r;
 const g=guardAfter(p);
 if(!g.ok){S.hands[p]=before.h;S.melds[t]=before.m;return g}
 const moved=before.h.find(c=>c.r===r.rank&&!S.hands[p].includes(c))||before.h.find(c=>!S.hands[p].includes(c));
 if(moved)queueFlight(p===0?`#hand [data-id="${moved.id}"]`:seatSelector(p),`.mg[data-t="${t}"][data-rank="${r.rank}"] .meld-face`,moved);
 if(g.out)endHand(p,!S.initialDone[t]);
 return r;
}
function meldNew(p,ids){return doMeld(p,t=>{
 const cards=pick(p,ids);if(!cards)return fail('선택이 잘못됐어요');
 const v=validateNew(cards);if(!v.ok)return v;
 if(S.melds[t][v.rank])return fail('이미 그 숫자 멜드가 있어요. 멜드에 추가하세요');
 removeFromHand(p,cards);S.melds[t][v.rank]=cards;return{ok:true,rank:v.rank,n:cards.length};
})}
function meldSelection(p,ids){return doMeld(p,t=>{
 const cards=pick(p,ids);
 if(!cards||!cards.length||new Set(ids).size!==ids.length)return fail('선택이 잘못됐어요');
 const groups=new Map(),wild=cards.filter(isWild);
 for(const c of cards){
  if(isWild(c))continue;
  if(!groups.has(c.r))groups.set(c.r,[]);
  groups.get(c.r).push(c);
 }
 if(!groups.size)return fail('와일드만 붙이려면 대상 멜드를 선택하세요');
 const black=groups.get('3');
 if(black&&(black.length<3||black.some(isRed3)||S.hands[p].length-cards.length>1)){
  return fail('검은 3은 나가는 턴에만 3장 또는 4장을 묶어 낼 수 있어요');
 }
 const entries=[...groups].filter(([rank])=>rank!=='3');
 const options=entries.map(([rank,natural])=>{
  const existing=S.melds[t][rank];
  return Array.from({length:Math.min(3,wild.length)+1},(_,count)=>count).filter(count=>{
   const added=[...natural,...wild.slice(0,count)];
   return (existing?validateAdd(existing,added):validateNew(added)).ok;
  });
 });
 const allocation=[];
 function distribute(index,left){
  if(index===entries.length)return left===0;
  for(const count of options[index]){
   if(count>left)break;
   allocation[index]=count;
   if(distribute(index+1,left-count))return true;
  }
  return false;
 }
 if(!distribute(0,wild.length))return fail('선택한 카드를 유효한 멜드로 나눌 수 없어요');
 const first=cards.find(c=>!isWild(c));
 let offset=0;
 for(const [i,[rank,natural]] of entries.entries()){
  const added=[...natural,...wild.slice(offset,offset+allocation[i])];
  S.melds[t][rank]=[...(S.melds[t][rank]||[]),...added];
  offset+=allocation[i];
 }
 if(black)S.melds[t]['3']=black;
 removeFromHand(p,cards);
 return{ok:true,rank:first.r,ranks:[...groups.keys()],n:cards.length};
})}
function addTo(p,rank,ids){return doMeld(p,t=>{
 const cards=pick(p,ids);if(!cards||!cards.length)return fail('추가할 카드를 먼저 선택하세요');
 const m=S.melds[t][rank];if(!m)return fail('그 멜드가 없어요');
 const v=validateAdd(m,cards);if(!v.ok)return v;
 removeFromHand(p,cards);m.push(...cards);return{ok:true,rank,n:cards.length};
})}
function checkTake(p,ids){
 const t=top(),tm=T(p);if(!t)return fail('버림 더미가 비었어요');
 if(t.r==='3')return fail('검은 3은 가져갈 수 없어요');
 if(isWild(t))return fail('맨 위가 와일드면 가져갈 수 없어요');
 const sel=pick(p,ids);if(!sel||new Set(ids).size!==ids.length)return fail('선택이 잘못됐어요');
 const nat=sel.filter(c=>!isWild(c));
 if(nat.some(c=>c.r!==t.r))return fail(`맨 위 카드(${cname(t)})와 같은 숫자와 와일드만 고를 수 있어요`);
 const ex=S.melds[tm][t.r],fr=frozenFor(tm);
 if(ex){
  if(fr)return fail('얼어붙은 더미는 기존 멜드에 붙일 수 없어요');
  const v=validateAdd(ex,[t,...sel]);return v.ok?{ok:true,t,sel,add:true}:v;
 }
 if(fr&&nat.length<2)return fail(S.frozen?'얼어붙은 더미예요! 손의 내추럴 2장이 필요해요':'최초 멜드 전에는 더미가 얼어붙어 있어요. 내추럴 2장이 필요해요');
 const v=validateNew([t,...sel]);return v.ok?{ok:true,t,sel,add:false}:v;
}
function drawStock(p){
 if(S.phase!=='draw'||S.turn!==p)return fail('지금은 뽑을 수 없어요');
 if(!S.stock.length){endHand(null);return{ok:true,ended:true}}
 S.outPerm=null;
 let c=S.stock.pop(),reds=0;
 while(isRed3(c)){S.red3[T(p)].push(c);reds++;if(!S.stock.length){endHand(null);return{ok:true,ended:true,reds}}c=S.stock.pop()}
 queueFlight('#stock',p===0?`#hand [data-id="${c.id}"]`:seatSelector(p),p===0?c:null);
 S.hands[p].push(c);S.phase='play';S.snap=snap(p);S.lastDrawn=c.id;
 return{ok:true,card:c,reds};
}
function takePile(p,ids){
 if(S.phase!=='draw'||S.turn!==p)return fail('지금은 가져올 수 없어요');
 const r=checkTake(p,ids);if(!r.ok)return r;
 S.outPerm=null;S.snap=snap(p);
 const n=S.pile.length,t=T(p);
 removeFromHand(p,r.sel);
 const tc=r.t,rest=S.pile.slice(0,-1);
 S.lastPileTake={p,card:tc,n};
 queueFlight(`#pileStack [data-id="${tc.id}"]`,`.mg[data-t="${t}"][data-rank="${tc.r}"] .meld-face`,tc);
 if(r.add)S.melds[t][tc.r].push(tc,...r.sel);else S.melds[t][tc.r]=[tc,...r.sel];
 rest.forEach(c=>{if(!isWild(c)&&c.r!=='3')S.known[p][c.r]=(S.known[p][c.r]||0)+1});
 S.hands[p].push(...rest);S.pile=[];S.frozen=false;layRed3(p,false);S.phase='play';
 return{ok:true,n,rank:tc.r,card:tc};
}
function discard(p,id){
 if(S.phase!=='play'||S.turn!==p)return fail('지금은 버릴 수 없어요');
 const t=T(p),i=S.hands[p].findIndex(c=>c.id===id);if(i<0)return fail('버릴 카드를 한 장 선택하세요');
 if(!S.initialDone[t]&&meldCount(t)>0&&meldPts(t)<minInitial(t))return fail(`최초 멜드는 ${minInitial(t)}점 이상이어야 해요 (현재 ${meldPts(t)}점). 더 멜드하거나 '되돌리기'를 누르세요`);
 if(S.hands[p].length===1&&!hasCanasta(t))return fail('카나스타가 없으면 마지막 카드를 버리고 나갈 수 없어요');
 if(S.hands[p].length===1&&S.N===4&&S.outPerm!==true)return fail('파트너의 허락이 필요해요',S.outPerm===null);
 const wasInit=S.initialDone[t];
 const c=S.hands[p][i];
 queueFlight(p===0?`#hand [data-id="${id}"]`:seatSelector(p),`#pileStack [data-id="${id}"]`,c);
 S.hands[p].splice(i,1);S.pile.push(c);S.lastDiscard=c.id;
 if(S.known[p][c.r]>0)S.known[p][c.r]--;
 S.discards.push({p,r:c.r});if(S.discards.length>20)S.discards.shift();
 if(isWild(c))S.frozen=true;
 if(meldCount(t)>0)S.initialDone[t]=true;
 if(S.hands[p].length===0){endHand(p,!wasInit);return{ok:true,out:true,card:c}}
 S.turn=(p+1)%S.N;S.phase='draw';S.snap=null;S.outPerm=null;
 return{ok:true,card:c};
}
function endHand(outP,concealed){
 const res=[0,1].map(t=>{
  const mp=meldPts(t);let cb=0;
  for(const a of Object.values(S.melds[t]))if(a.length>=7)cb+=a.some(isWild)?300:500;
  const n=S.red3[t].length,base=n===4?800:n*100;
  const r3=meldCount(t)>0?base:-base;
  const ob=outP!==null&&T(outP)===t?(concealed?200:100):0;
  let hp=0;for(let p=0;p<S.N;p++)if(T(p)===t)hp+=sum(S.hands[p]);
  return{mp,cb,r3,n,ob,hp,total:mp+cb+r3+ob-hp};
 });
 res.forEach((r,t)=>S.score[t]+=r.total);
 (S.hist||(S.hist=[])).push([res[0].total,res[1].total]);
 S.result={res,out:outP,concealed};S.phase='over';S.snap=null;
 log(outP===null?'스톡이 바닥나 판이 끝났어요.':`${ga(who(outP))} 나갔어요!`,outP===null?'sys':kind(outP));
}

/* ---------- permission to go out ---------- */
function aiPermit(q){ // partner q decides whether asker may go out
 const lv=S.level[q],t=T(q),h=S.hands[q];
 if(lv===0)return Math.random()<.7;
 const g={};h.filter(c=>!isWild(c)&&c.r!=='3').forEach(c=>(g[c.r]=g[c.r]||[]).push(c));
 const meldable=Object.entries(g).filter(([r,a])=>a.length>=3||S.melds[t][r]).reduce((s,[r,a])=>s+sum(a),0);
 const hp=sum(h);
 if(lv===1)return !(meldable>=60&&h.length>5)||Math.random()<.3;
 // hard/expert: say no if I can lay off a lot (loss avoided) and my hand is heavy; say yes if hand is light
 if(hp<=40)return true;
 if(meldable>=50&&h.length>6)return false;
 return hp<=70;
}
function askPartner(p){
 return new Promise(res=>{
  const q=(p+2)%4;
  if(S.outPerm===false)return res(false);
  const done=ok=>{S.outPerm=ok;log(ok?`${ga(who(q))} 나가기를 허락했어요.`:`${ga(who(q))} 나가기를 거절했어요.`,kind(q));sfx(ok?'yes':'no');render();res(ok)};
  log(`${who(p)}: "나가도 될까요?"`,kind(p));sfx('ask');
  if(q!==0&&isHuman(q)&&NET.role==='host'){
   NET.ask(q,`${ga(who(p))} 카나스타를 완성하고 나가려고 해요. 허락할까요?`).then(ok=>done(ok===null?aiPermit(q):ok));
  }else if(q===0&&!S.sim){
   $('#askTxt').textContent=`${ga(who(p))} 카나스타를 완성하고 나가려고 해요. 허락할까요? (내 손패 ${S.hands[0].length}장, 남은 카드 ${sum(S.hands[0])}점)`;
   $('#askOv').classList.add('show');
   $('#askYes').onclick=()=>{$('#askOv').classList.remove('show');done(true)};
   $('#askNo').onclick=()=>{$('#askOv').classList.remove('show');done(false)};
  }else{wait(450).then(()=>done(aiPermit(q)))}
 });
}
async function tryAct(p,fn){let r=fn();if(!r.ok&&r.ask&&S.N===4){const ok=await askPartner(p);if(!ok)return fail('파트너가 나가기를 거절했어요');r=fn()}return r}

/* ---------- AI ---------- */
const oppTeamHandMin=p=>{let m=99;for(let q=0;q<S.N;q++)if(T(q)!==T(p))m=Math.min(m,S.hands[q].length);return m};
function aiFindTake(p,lv){
 const t=top(),tm=T(p);if(!t||t.r==='3'||isWild(t))return null;
 if(lv===0&&Math.random()<.45)return null;
 if(lv===1&&Math.random()<.3)return null;
 const h=S.hands[p],nat=h.filter(c=>c.r===t.r),wil=h.filter(isWild);
 const opts=[[]];if(nat.length>=2)opts.push(nat);if((lv>=2||(lv===1&&S.pile.length>=5))&&nat.length>=1&&wil.length)opts.push([nat[0],wil[0]]);
 for(const o of opts){
  const ids=o.map(c=>c.id),r=checkTake(p,ids);if(!r.ok)continue;
  if(lv>=2&&!r.add&&o.length===2&&o.some(isWild)&&S.pile.length<4)continue; // don't burn a wild for a tiny pile
  if(!S.initialDone[tm]){
   const g={};h.filter(c=>!isWild(c)&&c.r!=='3'&&c.r!==t.r).forEach(c=>(g[c.r]=g[c.r]||[]).push(c));
   const others=Object.values(g).filter(a=>a.length>=3).reduce((s,a)=>s+sum(a),0);
   if(pts(t)+sum(o)+others<minInitial(tm))continue;
  }
  return ids;
 }
 return null;
}
function aiPlanMelds(p,lv){
 const t=T(p),groups={};
 S.hands[p].filter(c=>!isWild(c)&&c.r!=='3').forEach(c=>(groups[c.r]=groups[c.r]||[]).push(c));
 const cands=[];
 for(const r in groups){
  if(S.melds[t][r])cands.push({r,add:true,cards:[...groups[r]]});
  else if(groups[r].length>=3)cands.push({r,add:false,cards:[...groups[r]]});
 }
 let spare=S.hands[p].filter(isWild);
 const need=!S.initialDone[t],endgame=lv>=3&&oppTeamHandMin(p)<=3;
 if(need){
  let total=meldPts(t)+cands.reduce((s,c)=>s+sum(c.cards),0);const min=minInitial(t);
  if(total<min){
   if(lv===0)return[];
   for(const r in groups){if(total>=min)break;
    if(!S.melds[t][r]&&groups[r].length===2&&spare.length){const w=spare.shift();cands.push({r,add:false,cards:[...groups[r],w]});total+=sum(groups[r])+pts(w)}}
   for(const c of cands){while(total<min&&spare.length&&!c.add&&c.cards.filter(isWild).length<Math.min(3,c.cards.filter(x=>!isWild(x)).length)){const w=spare.shift();c.cards.push(w);total+=pts(w)}}
   if(total<min)return[];
  }
 }else if(lv>=2&&(S.hands[p].length>6||endgame)){
  for(const r in groups){if(!S.melds[t][r]&&groups[r].length===2&&spare.length>=(endgame?1:2)){const w=spare.shift();cands.push({r,add:false,cards:[...groups[r],w]})}}
 }
 return cands;
}
function aiDiscardCost(p,c,lv){
 const t=T(p),o=1-t,h=S.hands[p];
 if(h.length===1)return 0;
 if(lv===0)return Math.random()*100+(isWild(c)?150:0)-(c.r==='3'?40:0);
 let k=0;
 if(c.r==='3'){
  if(lv<3)return -60;
  const urgent=S.pile.length>=5||hasCanasta(o)&&oppTeamHandMin(p)<=3;
  return urgent?-90:8;
 }
 if(isWild(c)){k+=120;}
 if(S.melds[t][c.r])k+=40;
 k+=(h.filter(x=>x.r===c.r).length-1)*14;
 if(S.melds[o][c.r]&&lv>=2&&!frozenFor(o)){
  const count=S.melds[o][c.r].length;
  k+=60+(lv>=3?(count===6?75:0)+Math.min(S.pile.length*4,40):0);
 }
 if(lv>=2){
  const nx=(p+1)%S.N,kn=(S.known[nx]||{})[c.r]||0;
  k+=kn>=2?40:kn===1?15:0;
  if(S.discards.slice(-8).some(d=>d.p===nx&&d.r===c.r))k-=10;
  if(S.N===4){const pt=(p+2)%4;if((S.known[pt]||{})[c.r]>=2)k+=12}
  if(S.frozen&&!S.melds[o][c.r])k-=8; // frozen pile is safer to feed
 }
 k-=pts(c)*0.3;
 if(lv>=3&&oppTeamHandMin(p)<=3)k-=pts(c)*0.5;
 return k;
}
async function aiTurn(p){
 const lv=S.level[p],t=T(p);
 const pause=tempo.move+tempo.settle;
 let took=false;
 const acts=[],note=m=>{acts.push(m);if(S.last)S.last[p]=acts.join(' · ')};
 if(S.last)S.last[p]='';
 await wait(tempo.think);
 const tk=aiFindTake(p,lv);
 if(tk){const r=takePile(p,tk);if(r.ok){took=true;log(`${who(p)} · 맨 위 ${cname(r.card)}로 ${r.rank} 멜드, 더미 ${r.n}장 가져감`,kind(p));note(`더미 ${r.n}장`);sfx('take')}}
 if(!took){const r=drawStock(p);if(S.phase==='over')return;log(`${ga(who(p))} 스톡에서 뽑았어요`,kind(p));note('스톡');sfx('draw');if(r.reds){log(`${ga(who(p))} 빨간 3을 ${r.reds}장 공개했어요`,kind(p));sfx('red3')}}
 render();await wait(pause);
 if(S.phase!=='play')return;
 const cands=aiPlanMelds(p,lv);
 for(const c of cands){
  if(S.phase!=='play')return;
  const ids=c.cards.map(x=>x.id),cc=canastaCount(t);
  const r=await tryAct(p,()=>c.add?addTo(p,c.r,ids):meldNew(p,ids));
  if(S.phase==='over')return;
  if(r.ok){log(`${ga(who(p))} ${c.r} ${c.add?'멜드에 추가':'멜드'} (${c.cards.length}장)`,kind(p));note(c.add?`${c.r}에 ${c.cards.length}장 붙임`:`${c.r} 멜드`);sfx(canastaCount(t)>cc?'canasta':'meld');render();await wait(pause)}
 }
 if(lv>=2||(lv===1&&Math.random()<.5))for(const r of Object.keys(S.melds[t])){
  if(S.phase!=='play')return;
  const m=S.melds[t][r];
  if(m.length>=5&&m.length<7){
   const w=S.hands[p].filter(isWild).slice(0,7-m.length);
   if(w.length&&m.length+w.length>=7){const rr=await tryAct(p,()=>addTo(p,r,w.map(x=>x.id)));if(S.phase==='over')return;if(rr.ok){log(`${ga(who(p))} ${r} 카나스타를 완성했어요!`,kind(p));note(`${r} 카나스타`);sfx('canasta');render();await wait(pause)}}
  }
 }
 if(S.phase!=='play')return;
 if(!S.initialDone[t]&&meldCount(t)>0&&meldPts(t)<minInitial(t)){
  restore();log(`${ga(who(p))} 되돌렸어요`,kind(p));
  if(S.phase==='draw'){drawStock(p);if(S.phase==='over')return}
 }
 if(S.phase!=='play')return;
 const sorted=[...S.hands[p]].sort((a,b)=>aiDiscardCost(p,a,lv)-aiDiscardCost(p,b,lv));
 let r=null;
 for(const c of sorted){r=await tryAct(p,()=>discard(p,c.id));if(r.ok)break}
 if(!r||!r.ok){
  restore();
  if(S.phase==='draw'){
   const d=drawStock(p);
   if(d.ok&&S.phase==='play')r=discard(p,S.hands[p][0].id);
  }
  if(!r||!r.ok)return;
 }
 log(`${ga(who(p))} ${cname(r.card)}을(를) 버렸어요`,kind(p));note(`${cname(r.card)} 버림`);sfx('discard');
}

/* ---------- rendering ---------- */
function cardHTML(c,cls='',attrs=''){
 const sc=c.r==='JK'?'':' '+(c.s==='H'||c.s==='D'?'red':'blk');
 const e=!SEEN.has(c.id)?' enter':'';
 const w=cls.includes('mini')&&isWild(c)?' wildc':'';
 if(c.r==='JK')return `<div class="card joker ${cls}${w}${e}" data-id="${c.id}" ${attrs}><div class="corner"><b>★</b></div><div class="ctr"><span>★</span><small>JOKER</small></div></div>`;
 const face=['J','Q','K'].includes(c.r);
 return `<div class="card${sc} ${cls}${w}${e}" data-id="${c.id}" ${attrs}><div class="corner"><b>${c.r}</b><i>${SYM[c.s]}</i></div><div class="ctr${face?' face':''}">${face?c.r:SYM[c.s]}</div><div class="corner br"><b>${c.r}</b><i>${SYM[c.s]}</i></div></div>`;
}
function meldsHTML(t){
 const ranks=Object.keys(S.melds[t]).sort((a,b)=>RORD[a]-RORD[b]);
 if(!ranks.length)return '<span class="empty-melds">아직 멜드가 없어요</span>';
 return ranks.map(rank=>{
  const cards=S.melds[t][rank];
  const wilds=cards.filter(isWild).length;
  const canasta=cards.length>=7;
  const type=canasta?(wilds?'혼합':'자연'):'';
  const badge=canasta?(wilds?' can-blk':' can-red'):'';
  const face=cards.find(c=>!isWild(c));
  const red=face.s==='H'||face.s==='D';
  const description=rank+' '+cards.length+'장'+(canasta?' · '+type+' 카나스타':'')+(wilds?' · 와일드 '+wilds+'장':'');
  const act=t===0?` role="button" tabindex="0"`:` role="group"`;
  // Real cards: naturals first, wilds last so they stay in full view. A finished canasta is squared up
  // into one pile showing a red card (natural) or a black card (mixed) on top, as at a real table.
  let shown;
  if(canasta){
   const pick=c=>!isWild(c)&&((c.s==='H'||c.s==='D')===!wilds);
   const topCard=cards.find(pick)||face;
   shown=`<span class="meld-cards meld-face squared" style="--n:1">${cardHTML(topCard,'mini',`aria-hidden="true"`).replace(' enter','')}</span>`;
  }else{
   const order=[...cards.filter(c=>!isWild(c)),...cards.filter(isWild)];
   shown=`<span class="meld-cards meld-face" style="--n:${order.length}">${order.map((c,i)=>cardHTML(c,'mini',`aria-hidden="true" style="--k:${i}"`)).join('')}</span>`;
  }
  return `<div class="mg${badge}${t===0?' mine':''}" data-rank="${rank}" data-t="${t}"${act} aria-label="${description}${t===0?', 선택한 카드 붙이기':''}" title="${description}">
   ${shown}
   <span class="meld-count" aria-hidden="true">${canasta?(wilds?'블랙 ':'레드 '):''}${cards.length}</span>
  </div>`;
 }).join('');
}
// Hand cards that can be used right now: they take the pile, join a team meld, or form a new one.
function fitIds(){
 const out=new Set();
 if(!S.hands||!S.hands[0]||S.turn!==0||(S.phase!=='draw'&&S.phase!=='play'))return out;
 if(S.phase==='draw'){(autoTakeIds(0)||[]).forEach(id=>out.add(id));return out}
 const h=S.hands[0],m=S.melds[0],count={};
 h.forEach(c=>{if(!isWild(c)&&c.r!=='3')count[c.r]=(count[c.r]||0)+1});
 const wildOk=Object.keys(m).some(r=>r!=='3'&&validateAdd(m[r],[{r:'2',s:'C'}]).ok);
 h.forEach(c=>{
  if(isWild(c)){if(wildOk)out.add(c.id);return}
  if(c.r==='3')return;
  if(m[c.r]||count[c.r]>=3)out.add(c.id);
 });
 return out;
}
const backs=(n,cls='')=>Array.from({length:n},()=>`<div class="back ${cls}"></div>`).join('');
function seatHTML(p,vertical){
 if(p>=S.N)return '';
 const act=S.turn===p&&S.phase!=='over'?' active':'';
 const head=`<div class="row-label"><b>${esc(who(p))}</b><span class="chip lv">${LV[S.level[p]]}</span><span class="chip">${S.hands[p].length}장</span></div>`;
 const last=S.last&&S.last[p]?`<div class="last-act" title="${esc(S.last[p])}">${esc(S.last[p])}</div>`:'<div class="last-act" aria-hidden="true"></div>';
 return `<div class="seat${act}">${head}<div class="${vertical?'vbacks':'backs'}">${backs(Math.min(S.hands[p].length,4),'mini')}</div>${last}</div>`;
}
function render(){
 if(FAST.on)return;
 S.sel=new Set([...S.sel].filter(id=>S.hands[0].some(c=>c.id===id)));
 const handBefore=new Map(Array.from(document.querySelectorAll('#hand .card'),el=>[el.dataset.id,el.getBoundingClientRect().left]));
 const N=S.N,hand=sortHand(S.hands[0]);
 const focused=document.activeElement&&document.activeElement.closest?document.activeElement.closest('#hand .card'):null;
 const focusId=focused?focused.dataset.id:null;
 const fit=fitIds();
 $('#handLabel').textContent='내 손패 · '+hand.length+'장';
 $('#hand').innerHTML=hand.map((c,i)=>{
  const on=S.sel.has(c.id),f=fit.has(c.id);
  return cardHTML(c,(on?'sel':'')+(f?' fits':''),`data-hand="1" role="button" tabindex="0" aria-pressed="${on}" aria-label="${cname(c)}${f?' (지금 쓸 수 있음)':''}" style="--i:${i};--fan:${Math.max(-4,Math.min(4,(i-(hand.length-1)/2)*.66))}deg"`);
 }).join('');
 if(focusId!==null){const again=$(`#hand .card[data-id="${focusId}"]`);if(again)again.focus({preventScroll:true})}
 const wrapW=$('#handWrap').clientWidth-40,cwR=($('#hand .card')&&$('#hand .card').offsetWidth)||74,n=hand.length;
 const m=n>1?Math.min(8,(wrapW-n*cwR)/(n-1)):0;
 const handCards=document.querySelectorAll('#hand .card');
 handCards.forEach((el,i)=>{if(i>0)el.style.marginLeft=m+'px'});
 if(handBefore)handCards.forEach(el=>{
  const previous=handBefore.get(el.dataset.id);
  if(previous===undefined||typeof el.animate!=='function')return;
  const delta=previous-el.getBoundingClientRect().left;
  if(Math.abs(delta)>1)el.animate([{translate:delta+'px 0'},{translate:'0px 0'}],
   {duration:Math.min(tempo.move,350),easing:'cubic-bezier(.25,.2,.25,1)'});
 });
 $('#topSeat').innerHTML=seatHTML(N===4?2:1,false);
 $('#leftSeat').innerHTML=N===4?seatHTML(1,true):'';
 $('#rightSeat').innerHTML=N===4?seatHTML(3,true):'';
 $('#leftSeat').style.display=$('#rightSeat').style.display=N===4?'flex':'none';
 $('#oppMelds').innerHTML=meldsHTML(1);$('#myMelds').innerHTML=meldsHTML(0);
 $('#myMeldLbl').textContent=N===4?'우리 팀 멜드 (나+파트너)':'내 멜드';
 const r3=t=>S.red3[t].length?`<span class="chip r3">빨간3 ×${S.red3[t].length}</span>`:'';
 $('#oppRed').innerHTML=r3(1);$('#myRed').innerHTML=r3(0);
 $('#stock').innerHTML=S.stock.length?backs(Math.min(4,Math.ceil(S.stock.length/14)||1)).split('</div>').filter(Boolean).map((x,i)=>x.replace('class="back ',`style="left:${i*2}px;top:${-i*2}px" class="back `)+'</div>').join(''):'<div style="width:var(--cw);height:var(--ch);border:2px dashed rgba(255,255,255,.3);border-radius:9px"></div>';
 $('#stockCap').textContent=`스톡 ${S.stock.length}장`;
 const pile=S.pile,shown=pile.slice(-4);
 $('#pileStack').innerHTML=pile.length?shown.map((c,i)=>i===shown.length-1?cardHTML(c,'',`style="left:${i*7}px" aria-label="맨 위 ${cname(c)}"`):`<div class="back" style="left:${i*7}px" aria-hidden="true"></div>`).join(''):'<div style="width:var(--cw);height:var(--ch);border:2px dashed rgba(255,255,255,.3);border-radius:9px"></div>';
 $('#pileStack').style.width=`calc(var(--cw) + ${Math.max(0,shown.length-1)*7}px)`;
 const takeIds=S.turn===0&&S.phase==='draw'?autoTakeIds(0):null,canTake=!!takeIds;
 const takeWild=canTake&&takeIds.some(id=>{const c=S.hands[0].find(x=>x.id===id);return c&&isWild(c)});
 $('#pile').className=(S.frozen?'frozen':'')+(canTake?' can-take':'');
 const tp=top();let badge='';
 if(S.frozen)badge='<span class="badge">❄ 얼어붙음</span>';else if(tp&&tp.r==='3')badge='<span class="badge stop">✖ 못 가져감</span>';
 $('#pile .badge')?.remove();$('#pile').insertAdjacentHTML('afterbegin',badge);
 $('#pileCap').innerHTML=`버림 더미 ${pile.length}장`+(canTake?`<b class="take-ok">가져가기 가능${takeWild?' (와일드 1장 사용)':''}</b>`:(!S.frozen&&!S.initialDone[0]&&pile.length?'<span class="cap-note">최초 멜드 전이라 내추럴 2장 필요</span>':''));
 const over=S.phase==='over',mine=S.turn===0&&!over;
 $('#turnTxt').textContent=over?'판 종료':mine?'내 차례':`${who(S.turn)} 차례...`;
 const pickup=S.lastPileTake;
 $('#lastPileTake').textContent=pickup?`최근 가져감 · ${who(pickup.p)} · 맨 위 ${cname(pickup.card)} (${pickup.n}장)`:'';
 $('#subTxt').textContent=`${S.handNo+1}번째 판 · 우리 팀 최초 멜드 기준 ${minInitial(0)}점`;
 const need=minInitial(0);
 $('#initInfo').textContent=S.initialDone[0]?'최초 멜드 완료':(meldCount(0)?`최초 멜드 ${meldPts(0)} / ${need}점`:`최초 멜드 ${need}점 필요`);
 $('#oppInitInfo').textContent=S.initialDone[1]?'':'첫 멜드 '+minInitial(1)+'점';
 let hint='';
 if(over)hint='';
 else if(!mine)hint=`${ga(who(S.turn))} 생각 중이에요...`;
 else if(S.phase==='draw')hint='스톡을 뽑거나 버림 더미를 가져가세요. (끌어서 손패 쪽에 놓아도 돼요)';
 else hint='카드를 끌어 내 멜드에 놓거나 [멜드] / 카드 1장을 버림 더미에 끌어놓거나 [버리기]로 턴 종료.';
 $('#hint').textContent=hint;
 $('#bDraw').disabled=!(mine&&S.phase==='draw');
 $('#bTake').disabled=!(mine&&S.phase==='draw'&&pile.length>0);
 $('#bMeld').disabled=!(mine&&S.phase==='play'&&S.sel.size>0);
 $('#bDiscard').disabled=!(mine&&S.phase==='play'&&S.sel.size===1);
 $('#bUndo').disabled=!(mine&&S.snap&&S.phase==='play');
 const playStep=mine&&S.phase==='play';
 $('#bDraw').hidden=$('#bTake').hidden=playStep;
 $('#bMeld').hidden=$('#bDiscard').hidden=$('#bUndo').hidden=!playStep;
 $('#stock').style.pointerEvents=mine&&S.phase==='draw'?'auto':'none';
 $('#pileStack').style.pointerEvents=mine&&S.phase==='draw'||(mine&&S.phase==='play')?'auto':'none';
 $('#sMe').textContent=S.score[0];$('#sAi').textContent=S.score[1];
 const live=t=>meldPts(t)+Object.values(S.melds[t]).reduce((s,a)=>s+(a.length>=7?(a.some(isWild)?300:500):0),0)+(meldCount(t)?(S.red3[t].length===4?800:S.red3[t].length*100):0);
 $('#lMe').textContent=live(0);$('#lAi').textContent=live(1);
 playFlight();
 $('#target').textContent=`${S.target}점 먼저 달성`;
 const fmtN=n=>n.toLocaleString('ko-KR'),pct=n=>Math.max(0,Math.min(100,n/S.target*100)).toFixed(1);
 const us=S.N===2?'나':'우리 팀',them=S.N===2?(S.names?S.names[1]:'AI'):'상대 팀';
 $('#tbScore').innerHTML=`<div class="sb"><span class="sb-name">${esc(us)}</span><b>${fmtN(S.score[0])}</b><span class="bar" aria-hidden="true"><i style="width:${pct(S.score[0])}%"></i></span></div>
  <div class="sb opp"><span class="sb-name">${esc(them)}</span><b>${fmtN(S.score[1])}</b><span class="bar" aria-hidden="true"><i style="width:${pct(S.score[1])}%"></i></span></div>
  <div class="sb-goal">목표 ${fmtN(S.target)}</div>`;
 $('#log').innerHTML=S.log.map(l=>`<div class="${esc(l.k)}">${esc(l.m)}</div>`).join('');$('#log').scrollTop=1e9;
 [...S.hands[0],...S.pile,...Object.values(S.melds[0]).flat(),...Object.values(S.melds[1]).flat()].forEach(c=>SEEN.add(c.id));
 document.dispatchEvent(new CustomEvent('canasta:render'));
 if(mine&&!wasMine&&S.phase==='draw')buzz(20);
 wasMine=mine;
 saveGame();
 if(NET.role==='host')NET.broadcast();
}
let wasMine=false;
const buzz=ms=>{try{if(!MUTE&&!FAST.on&&navigator.vibrate&&(!navigator.userActivation||navigator.userActivation.hasBeenActive))navigator.vibrate(ms)}catch(_){}};

/* ---------- save & resume (this device) ---------- */
const SAVE_KEY='canasta-save';
function saveGame(){
 if(FAST.on||S.sim||NET.role||!S.hands||!S.hands.length||S.phase==='none')return;
 // Only at stable points: the player's own turn, or the end of a hand.
 if(!(S.phase==='over'||S.turn===0)||AIRUN&&S.phase!=='over')return;
 if(S.phase==='over'&&S.score.some(v=>v>=S.target)){clearSave();return}
 try{const {sel,drag,...rest}=S;localStorage.setItem(SAVE_KEY,JSON.stringify({v:1,at:Date.now(),S:rest}))}catch(_){}
}
function clearSave(){try{localStorage.removeItem(SAVE_KEY)}catch(_){}}
function readSave(){
 try{const d=JSON.parse(localStorage.getItem(SAVE_KEY)||'null');if(d&&d.v===1&&d.S&&d.S.hands&&d.S.melds)return d}catch(_){}
 return null;
}
function resumeGame(){
 const d=readSave();if(!d)return false;
 S=Object.assign(d.S,{sel:new Set(),drag:null});
 if(!S.hist)S.hist=[];if(!S.last)S.last=Array(S.N).fill('');
 tempo=TEMPOS[S.tempoKey]||TEMPOS.normal;
 SEEN.clear();
 [...S.hands.flat(),...S.pile,...Object.values(S.melds[0]).flat(),...Object.values(S.melds[1]).flat()].forEach(c=>SEEN.add(c.id));
 flight=null;
 log('── 저장된 게임을 이어서 해요 ──');
 if(S.phase==='over'){render();setTimeout(showResult,200)}else afterHuman();
 return true;
}
let toastT;
function toast(m,quiet){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('show'),2600);if(!quiet){sfx('error');buzz(35)}}
const N4name=t=>S.N===2?(t===0?'나':S.names?S.names[1]:'AI'):(t===0?'우리 팀':'상대 팀');
function showResult(){
 const R=S.result,ended=S.score.some(s=>s>=S.target);
 const row=(l,f)=>`<tr><td>${l}</td><td>${f(R.res[0])}</td><td>${f(R.res[1])}</td></tr>`;
 const sg=n=>(n>0?'+':'')+n;
 let title=R.out===null?'스톡 소진':R.out===0?'내가 나갔어요!':`${ga(who(R.out))} 나갔어요!`,extra='';
 if(ended){const w=S.score[0]===S.score[1]?'무승부':S.score[0]>S.score[1]?'승리! 축하해요':'상대 팀 승리';title=`게임 종료 - ${w}`;extra=`<p style="text-align:center;font-size:18px;color:var(--gold)">최종 ${S.score[0]} : ${S.score[1]}</p>`;sfx(S.score[0]>=S.score[1]?'win':'lose')}
 const us=N4name(0),them=N4name(1),d0=R.res[0].total,d1=R.res[1].total;
 const fmt=n=>n.toLocaleString('ko-KR'),gap=S.target-Math.max(...S.score);
 const recap=`<div class="recap"><div class="recap-side"><span>${us}</span><b class="${d0>=0?'pos':'neg'}">${sg(d0)}</b></div><div class="recap-side"><span>${them}</span><b class="${d1>=0?'pos':'neg'}">${sg(d1)}</b></div>
  <p>누적 ${fmt(S.score[0])} : ${fmt(S.score[1])}${ended?'':` · 목표까지 ${fmt(Math.max(0,gap))}점`}</p></div>`;
 const hist=(S.hist||[]).length>1?`<details class="hist"><summary>판별 점수 (${S.hist.length}판)</summary><table><tr><th>판</th><th>${us}</th><th>${them}</th></tr>${S.hist.map((h,i)=>`<tr><td>${i+1}</td><td class="${h[0]>=0?'pos':'neg'}">${sg(h[0])}</td><td class="${h[1]>=0?'pos':'neg'}">${sg(h[1])}</td></tr>`).join('')}</table></details>`:'';
 $('#resultBox').innerHTML=`<h2>${esc(title)}</h2>${recap}<table class="breakdown"><tr><th></th><th>${us}</th><th>${them}</th></tr>
 ${row('멜드 카드 점수',r=>sg(r.mp))}${row('카나스타 보너스',r=>sg(r.cb))}${row('빨간 3',r=>`${sg(r.r3)} <small style="opacity:.6">(${r.n}장)</small>`)}
 ${row('나가기 보너스',r=>sg(r.ob))}${row('팀 손패 감점',r=>sg(-r.hp))}
 <tr><td><b>이번 판 합계</b></td><td><b>${sg(R.res[0].total)}</b></td><td><b>${sg(R.res[1].total)}</b></td></tr>
 <tr><td><b>누적 점수</b></td><td class="big">${S.score[0]}</td><td class="big">${S.score[1]}</td></tr></table>${extra}${hist}
 <div class="btns">${NET.role==='client'?`<p class="wait-note">방장이 ${ended?'새 게임을':'다음 판을'} 시작하길 기다리는 중이에요</p>`:ended?`<button id="bAgain">${NET.role==='host'?'대기실로':'새 게임'}</button>`:'<button id="bNext">다음 판</button>'}</div>`;
 $('#resultOv').classList.add('show');
 document.dispatchEvent(new CustomEvent('canasta:result',{detail:{ended,won:S.score[0]>S.score[1],handWon:R.res[0].total>R.res[1].total}}));
 $('#bNext')?.addEventListener('click',()=>{$('#resultOv').classList.remove('show');S.handNo++;newHand();sfx('deal');afterHuman()});
 $('#bAgain')?.addEventListener('click',()=>{$('#resultOv').classList.remove('show');if(NET.role==='host')NET.backToLobby();else openTitle()});
}
let AIRUN=false;
async function runAI(){
 if(AIRUN)return;AIRUN=true;
 try{
  while(S.phase!=='over'&&!isHuman(S.turn)){const p=S.turn;await aiTurn(p);render();await wait(tempo.move+tempo.settle);if(S.phase!=='over'&&S.turn===0){sfx('turn')}}
 }catch(e){console.error(e);toast('AI 오류: '+e.message,true)}
 AIRUN=false;render();if(S.phase==='over')setTimeout(showResult,600);
}
function afterHuman(){render();if(S.phase==='over'){setTimeout(showResult,500);return}if(!isHuman(S.turn))runAI()}

/* ---------- human actions ---------- */
function fail2(r){toast(r.reason);return false}
// With nothing selected, find the hand cards that let the player take the pile.
function autoTakeIds(p){
 const t=top();if(!t||t.r==='3'||isWild(t))return null;
 const h=S.hands[p],nat=h.filter(c=>c.r===t.r),wil=h.filter(isWild);
 const opts=[[]];
 if(nat.length>=2)opts.push(nat,nat.slice(0,2));
 if(nat.length>=1&&wil.length)opts.push([nat[0],wil[0]]);
 for(const o of opts){const ids=o.map(c=>c.id);if(checkTake(p,ids).ok)return ids}
 return null;
}
// One action by the person at seat p. Runs on the device that holds the game (single player, or the online host).
async function humanAct(p,a){
 if(S.phase==='over'||S.turn!==p)return fail('지금은 내 차례가 아니에요');
 const t=T(p),online=!!S.names,me=p===0&&!online;
 const note=(m,fresh)=>{if(S.last)S.last[p]=fresh||!S.last[p]?m:S.last[p]+' · '+m};
 const done=r=>{if(p===0)S.sel.clear();afterHuman();return r};
 if(a.k==='draw'){
  const r=drawStock(p);if(!r.ok)return r;
  if(!r.ended){
   log(me?`스톡에서 ${cname(r.card)} 뽑음`+(r.reds?` (빨간 3 ${r.reds}장 자동 공개)`:''):`${ga(who(p))} 스톡에서 뽑았어요`+(r.reds?` (빨간 3 ${r.reds}장 공개)`:''),kind(p));
   note('스톡',true);sfx('draw');if(r.reds)sfx('red3');
  }
  return done(r);
 }
 if(a.k==='take'){
  let ids=Array.isArray(a.ids)?a.ids.map(Number):[];
  if(!ids.length){const auto=autoTakeIds(p);if(auto)ids=auto}
  const r=takePile(p,ids);if(!r.ok)return r;
  log(me?`맨 위 ${cname(r.card)}로 ${r.rank} 멜드, 더미 ${r.n}장 가져옴`:`${who(p)} · 맨 위 ${cname(r.card)}로 ${r.rank} 멜드, 더미 ${r.n}장 가져감`,kind(p));
  note(`더미 ${r.n}장`,true);sfx('take');
  return done(r);
 }
 if(a.k==='meld'){
  const ids=Array.isArray(a.ids)?a.ids.map(Number):[];
  if(!ids.length)return fail('카드를 먼저 선택하세요');
  const cards=pick(p,ids);if(!cards)return fail('선택이 잘못됐어요');
  const nat=cards.filter(c=>!isWild(c)),rank=a.rank;
  let fn;
  if(rank)fn=()=>addTo(p,rank,ids);
  else if(nat.length&&S.melds[t][nat[0].r]&&new Set(nat.map(c=>c.r)).size===1)fn=()=>addTo(p,nat[0].r,ids);
  else fn=()=>meldSelection(p,ids);
  const cc=canastaCount(t);
  const r=await tryAct(p,fn);if(!r.ok)return r;
  const ranks=(r.ranks||[r.rank]).join(' · ');
  log(me?`${ranks} 멜드 (${r.n}장)`:`${ga(who(p))} ${ranks} 멜드 (${r.n}장)`,kind(p));
  note(`${ranks} 멜드`);sfx(canastaCount(t)>cc?'canasta':'meld');
  return done(r);
 }
 if(a.k==='discard'){
  const id=Number(a.id),c=S.hands[p].find(x=>x.id===id);
  if(!c)return fail('버릴 카드를 한 장 선택하세요');
  const r=await tryAct(p,()=>discard(p,id));if(!r.ok)return r;
  log(me?`${cname(c)} 버림`:`${ga(who(p))} ${cname(c)}을(를) 버렸어요`,kind(p));
  note(`${cname(c)} 버림`);sfx('discard');
  return done(r);
 }
 if(a.k==='undo'){
  if(!S.snap||S.snap.p!==p)return fail('되돌릴 게 없어요');
  const r=restore();if(!r.ok)return r;
  log(me?'이번 턴 멜드를 되돌렸어요':`${ga(who(p))} 이번 턴을 되돌렸어요`,kind(p));
  if(p===0)S.sel.clear();render();return r;
 }
 return fail('알 수 없는 동작이에요');
}
// The person on this device acts: locally, or by asking the online host.
async function act(a){
 if(NET.role==='client'){NET.send({type:'act',a});return}
 const r=await humanAct(0,a);
 if(!r.ok)fail2(r);
}
function hDraw(){return act({k:'draw'})}
function hTake(){return act({k:'take',ids:[...S.sel]})}
function hMeld(rank){
 if(!S.sel.size){toast('카드를 먼저 선택하세요');return}
 return act({k:'meld',ids:[...S.sel],rank:rank||null});
}
function hDiscard(id){
 id=id||[...S.sel][0];
 if(id===undefined||!S.hands[0].some(x=>x.id===id)){toast('버릴 카드를 한 장 선택하세요');return}
 return act({k:'discard',id});
}
$('#hand').addEventListener('click',e=>{
 if(recentDrag())return;const el=e.target.closest('.card');if(!el||S.turn!==0||S.phase==='over')return;
 const id=+el.dataset.id;S.sel.has(id)?S.sel.delete(id):S.sel.add(id);sfx('select');render();
});
$('#myMelds').addEventListener('click',e=>{
 const g=e.target.closest('.mg');if(!g||S.turn!==0)return;
 if(S.phase!=='play'){toast('먼저 카드를 뽑으세요');return}
 hMeld(g.dataset.rank);
});
// Keyboard: Enter or Space acts like a tap on cards, melds, the stock and the pile.
const keyTap=e=>(e.key==='Enter'||e.key===' ')&&!e.repeat;
$('#hand').addEventListener('keydown',e=>{
 const el=e.target.closest('.card');if(!el||!keyTap(e))return;e.preventDefault();
 if(S.turn!==0||S.phase==='over')return;
 const id=+el.dataset.id;S.sel.has(id)?S.sel.delete(id):S.sel.add(id);sfx('select');render();
});
$('#myMelds').addEventListener('keydown',e=>{const g=e.target.closest('.mg');if(!g||!keyTap(e))return;e.preventDefault();g.click()});
['#stock','#pileStack'].forEach(sel=>$(sel).addEventListener('keydown',e=>{if(!keyTap(e))return;e.preventDefault();$(sel).click()}));
$('#bDraw').onclick=()=>hDraw();
$('#stock').onclick=()=>{if(recentDrag())return;if(S.phase==='draw'&&S.turn===0)hDraw()};
$('#bTake').onclick=()=>hTake();
$('#pileStack').onclick=()=>{if(recentDrag())return;if(S.phase==='draw'&&S.turn===0)hTake()};
$('#bMeld').onclick=()=>hMeld();
$('#bDiscard').onclick=()=>hDiscard();
$('#bUndo').onclick=()=>act({k:'undo'});

/* ---------- drag and drop (pointer events: mouse / touch / pencil) ---------- */
function setSelClasses(){document.querySelectorAll('#hand .card').forEach(e=>e.classList.toggle('sel',S.sel.has(+e.dataset.id)))}
let PD=null,lastDrag=0;
function zoneOf(t,x,y){
 if(!t||!t.closest)return null;
 if(S.drag==='hand'){
  const pile=$('#pileBox');
  if(t.closest('#pileBox'))return{k:'discard',el:pile};
  const g=t.closest('#myMelds .mg');if(g)return{k:'add',el:g,rank:g.dataset.rank};
  const m=t.closest('#myMelds');if(m)return{k:'new',el:m};
  const rect=pile.getBoundingClientRect(),margin=22;
  if(x>=rect.left-margin&&x<=rect.right+margin&&y>=rect.top-margin&&y<=rect.bottom+margin){
   return{k:'discard',el:pile};
  }
 }else if(S.drag==='stock'||S.drag==='pile'){
  const h=t.closest('#handWrap');if(h)return{k:S.drag,el:h};
 }
 return null;
}
function clearOver(keep){document.querySelectorAll('.dz-over').forEach(x=>{if(x!==keep)x.classList.remove('dz-over')})}
document.addEventListener('pointerdown',e=>{
 if(e.button>0||S.turn!==0||S.phase==='over'||PD)return;
 const hc=e.target.closest('#hand .card'),st=e.target.closest('#stock'),pl=e.target.closest('#pileStack');
 let kind=null;
 if(hc)kind='hand';else if(st&&S.phase==='draw')kind='stock';else if(pl&&S.phase==='draw')kind='pile';
 if(!kind)return;
 PD={kind,el:hc||st||pl,id:hc?+hc.dataset.id:0,x0:e.clientX,y0:e.clientY,started:false,pid:e.pointerId};
});
function startDrag(e){
 PD.started=true;S.drag=PD.kind;
 const g=$('#ghost');
 if(PD.kind==='hand'){
  if(!S.sel.has(PD.id)){S.sel=new Set([PD.id]);setSelClasses()}
  const c=S.hands[0].find(x=>x.id===PD.id);
  g.innerHTML=cardHTML(c,'')+(S.sel.size>1?'<div class="gcount">'+S.sel.size+'</div>':'');
  PD.el.style.opacity='.35';document.body.classList.add('dragging','d-hand');
 }else if(PD.kind==='stock'){g.innerHTML='<div class="back"></div>';document.body.classList.add('dragging','d-stock')}
 else{const c=top();g.innerHTML=c?cardHTML(c,''):'<div class="back"></div>';document.body.classList.add('dragging','d-pile')}
 g.querySelectorAll('.enter').forEach(x=>x.classList.remove('enter'));
 g.style.display='block';
 try{PD.el.setPointerCapture&&PD.el.setPointerCapture(PD.pid)}catch(_){}
}
function endDrag(){
 const g=$('#ghost');g.style.display='none';g.innerHTML='';
 document.body.classList.remove('dragging','d-hand','d-stock','d-pile');clearOver();
 if(PD&&PD.el)PD.el.style.opacity='';
 S.drag=null;PD=null;
}
document.addEventListener('pointermove',e=>{
 if(!PD||e.pointerId!==PD.pid)return;
 if(!PD.started){if(Math.hypot(e.clientX-PD.x0,e.clientY-PD.y0)<8)return;startDrag(e)}
 e.preventDefault();
 const g=$('#ghost');g.style.left=e.clientX+'px';g.style.top=e.clientY+'px';
 const z=zoneOf(document.elementFromPoint(e.clientX,e.clientY),e.clientX,e.clientY);clearOver(z&&z.el);if(z)z.el.classList.add('dz-over');
},{passive:false});
document.addEventListener('pointerup',async e=>{
 if(!PD||e.pointerId!==PD.pid)return;
 if(!PD.started){PD=null;return}
 lastDrag=Date.now();
 const d=PD.kind,draggedId=PD.id,z=zoneOf(document.elementFromPoint(e.clientX,e.clientY),e.clientX,e.clientY);
 endDrag();
 if(!z){render();return}
 if(d==='hand'){
  if(S.phase!=='play'){toast('먼저 스톡을 뽑거나 더미를 가져가세요');render();return}
  if(z.k==='add')await hMeld(z.rank);
  else if(z.k==='new')await hMeld();
  else{await hDiscard(draggedId)}
 }else if(d==='stock')await hDraw();
 else if(d==='pile')await hTake();
});
document.addEventListener('pointercancel',()=>{if(PD){endDrag();render()}});
const recentDrag=()=>Date.now()-lastDrag<350;

/* ---------- online play with friends (PeerJS; the host's device holds the game) ---------- */
const ROOM_PREFIX='canasta-room-',NET_KEY='canasta-net',NAME_KEY='canasta-name';
// Network (ICE). An empty path means this static build has no TURN issuer.
// See TURN.md before enabling a same-origin HTTPS endpoint. Never embed keys.
const TURN_CREDENTIALS_PATH = '';
const RELAY_UNAVAILABLE = '중계 전용 연결을 사용할 수 없어요. 주소에서 relay=1을 지우고 다시 시도해 주세요.';
const STUN_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.relay.metered.ca:80' },
];

// Only accept plain TURN hostnames, optional ports and WebRTC transports.
function validTurnUrl(url) {
  if (typeof url !== 'string') return false;
  const match = /^turns?:[a-z0-9.-]+(?::([0-9]{1,5}))?(?:\?transport=(?:tcp|udp))?$/i.exec(url);
  return !!match && (!match[1] || (+match[1] > 0 && +match[1] <= 65535));
}

async function loadTurnServers() {
  if (!TURN_CREDENTIALS_PATH || location.protocol !== 'https:') return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const url = new URL(TURN_CREDENTIALS_PATH, location.origin);
    if (!TURN_CREDENTIALS_PATH.startsWith('/') || url.origin !== location.origin ||
        url.username || url.password || url.search || url.hash) return [];
    const response = await fetch(url, {
      method: 'POST', mode: 'same-origin', credentials: 'same-origin',
      redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) return [];
    const { iceServers, expiresAt } = await response.json();
    const ttl = expiresAt - Date.now();
    if (!Number.isSafeInteger(expiresAt) || ttl < 60000 || ttl > 48 * 3600000 ||
        !Array.isArray(iceServers)) return [];
    const servers = [];
    for (const server of iceServers) {
      if (!server || typeof server.username !== 'string' || !server.username.trim() ||
          typeof server.credential !== 'string' || !server.credential.trim()) continue;
      const urls = [server.urls].flat().filter(validTurnUrl);
      if (urls.length) servers.push({ urls, username: server.username, credential: server.credential });
    }
    return servers;
  } catch {
    return []; // Preserve direct connections without logging a sensitive response.
  } finally {
    clearTimeout(timer);
  }
}

async function peerOptions() {
  const q = new URLSearchParams(location.search);
  const relayOnly = q.get('relay') === '1';
  const turn = await loadTurnServers();
  if (relayOnly && !turn.length) return null;
  const opts = { config: {
    iceServers: [...STUN_SERVERS, ...turn],
    iceTransportPolicy: relayOnly ? 'relay' : 'all',
  } };
  // Keep support for a local PeerServer with ?peer=127.0.0.1:9000.
  const local = q.get('peer');
  if (local) {
    const [host, port] = local.split(':');
    Object.assign(opts, { host, port: Number(port) || 9000, path: '/myapp', secure: false });
  }
  return opts;
}
// End ICE configuration.
let peerAttempt = 0;
Object.assign(NET,{peer:null,code:'',players:[],conn:null,seat:0,token:'',pending:new Map(),askSeq:0,inGame:false,lobby:null,attempt:0,retryT:null,queued:false,shownResult:-1,leaving:false});
const seatLabel=(seat,you,N)=>{const r=(seat-you+N)%N;return N===4?['나','상대 A','파트너','상대 B'][r]:['나','상대'][r]};
const seatOrder=N=>N===4?[0,2,1,3]:[0,1];
const netMsg=m=>{const e=$('#netMsg');if(e)e.textContent=m||''};
const myName=()=>($('#netName').value||'').trim().slice(0,10);
const remember=d=>{try{d?sessionStorage.setItem(NET_KEY,JSON.stringify(d)):sessionStorage.removeItem(NET_KEY)}catch(_){}};
const newToken=()=>Array.from(crypto.getRandomValues(new Uint32Array(2)),x=>x.toString(36)).join('');
function readName(){
 const n=myName();
 if(!n){netMsg('이름을 입력하세요');$('#netName').focus();return null}
 try{localStorage.setItem(NAME_KEY,n)}catch(_){}
 return n;
}
const SERVER_ERRORS=['network','server-error','socket-error','socket-closed'];
const SERVER_FAIL='접속 서버에 닿지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요';
const P2P_FAIL='방장 기기에 연결하지 못했어요. 서로 다른 네트워크에서는 중계 서버가 필요할 수 있어요. 같은 와이파이에서 다시 시도해 보세요.';
function peerError(e,role){
 const t=e&&e.type;
 if(t==='peer-unavailable')return '해당 코드의 방을 찾을 수 없어요. 코드가 맞는지, 방장이 아직 방 화면에 있는지 확인해 주세요';
 if(SERVER_ERRORS.includes(t))return SERVER_FAIL;
 if(t==='browser-incompatible')return '이 브라우저는 온라인 대전을 지원하지 않아요. 최신 크롬이나 사파리로 열어 주세요';
 if(t==='webrtc'||t==='negotiation-failed')return P2P_FAIL;
 return (role==='host'?'방을 만들지 못했어요':'연결 오류')+' ('+(t||'알 수 없음')+')';
}

/* --- host --- */
async function netHost(saved){
 if(typeof Peer!=='function'){netMsg('온라인 기능을 불러오지 못했어요');return}
 clearTimeout(NET.retryT);
 const code=saved?saved.code:String(crypto.getRandomValues(new Uint32Array(1))[0]%100000000).padStart(8,'0');
 netMsg(saved?'이전 방을 다시 여는 중…':'방을 만드는 중…');
 const attemptId = ++peerAttempt;
 const opts = await peerOptions();
 if (attemptId !== peerAttempt) return;
 if (!opts) { netMsg(RELAY_UNAVAILABLE); return; }
 const peer=new Peer(ROOM_PREFIX+code,opts);
 NET.peer=peer;
 peer.on('error',e=>{
  if(e.type==='unavailable-id'){
   peer.destroy();
   if(!saved){netHost();return}
   if((saved.tries=(saved.tries||0)+1)>12){remember(null);netMsg('이전 방을 다시 열지 못했어요');return}
   NET.retryT=setTimeout(()=>netHost(saved),3000);return;
  }
  if(NET.role==='host'&&e.type==='peer-unavailable')return;
  if(NET.role!=='host'){netMsg(peerError(e,'host'));peer.destroy()}
 });
 peer.on('disconnected',()=>{if(!peer.destroyed)try{peer.reconnect()}catch(_){}});
 peer.on('open',()=>{
  NET.role='host';NET.code=code;NET.seat=0;netMsg('');
  if(saved){
   NET.players=saved.players.map(p=>Object.assign({},p,{conn:null,dropped:!p.host}));
   NET.inGame=!!saved.inGame;
   if(saved.settings)applySettings(saved.settings);
   if(NET.inGame&&saved.S){
    S=Object.assign(saved.S,{sel:new Set(),drag:null});
    NET.players.forEach(p=>{if(!p.host&&S.humans)S.humans[p.seat]=false});
    tempo=TEMPOS[S.tempoKey]||TEMPOS.normal;SEEN.clear();
    closeScreens();log('── 방을 다시 열었어요. 친구가 돌아올 때까지 AI가 대신해요 ──');
    if(S.phase==='over'){render();setTimeout(showResult,200)}else afterHuman();
    keepAwake();return;
   }
  }else{
   NET.players=[{name:readName()||'방장',token:'',seat:0,host:true,conn:null}];
   NET.inGame=false;
  }
  showLobby();
 });
 peer.on('connection',conn=>{
  conn.on('data',m=>hostRecv(conn,m));
  conn.on('close',()=>hostDrop(conn));
  conn.on('error',()=>hostDrop(conn));
 });
}
const freeSeat=N=>{const taken=new Set(NET.players.map(p=>p.seat));return (N===4?[2,1,3]:[1]).find(s=>!taken.has(s))};
async function hostRecv(conn,m){
 if(!m||typeof m!=='object')return;
 if(m.type==='join'){
  const name=String(m.name||'').replace(/[<>&"'`]/g,'').trim().slice(0,10)||'손님';
  const back=m.token?NET.players.find(p=>!p.host&&p.token===m.token):null;
  if(back){
   if(back.conn&&back.conn!==conn)try{back.conn.close()}catch(_){}
   back.conn=conn;back.dropped=false;conn.seat=back.seat;
   conn.send({type:'hello',seat:back.seat,token:back.token});
   if(NET.inGame&&S.humans){S.humans[back.seat]=true;log(`${back.name}가 다시 들어왔어요`);render()}
   else lobbyBroadcast();
   return;
  }
  if(NET.inGame){conn.send({type:'err',msg:'이미 게임이 시작된 방이에요'});setTimeout(()=>conn.close(),300);return}
  const seat=freeSeat(+$('#modeSel').value);
  if(seat===undefined){conn.send({type:'err',msg:'방이 가득 찼어요'});setTimeout(()=>conn.close(),300);return}
  const p={name,token:newToken(),seat,conn,host:false};
  NET.players.push(p);conn.seat=seat;
  conn.send({type:'hello',seat,token:p.token});
  lobbyBroadcast();
  return;
 }
 const pl=NET.players.find(p=>p.conn===conn);if(!pl)return;
 if(m.type==='act'&&NET.inGame&&m.a&&typeof m.a==='object'){
  const r=await humanAct(pl.seat,m.a);
  if(conn.open)conn.send({type:'res',ok:!!r.ok,reason:r.reason||''});
 }else if(m.type==='ans'){
  const f=NET.pending.get(m.id);if(f&&f.seat===pl.seat){NET.pending.delete(m.id);f.res(!!m.ok)}
 }
}
function hostDrop(conn){
 const pl=NET.players.find(p=>p.conn===conn);if(!pl||NET.role!=='host')return;
 pl.conn=null;
 for(const [id,f] of NET.pending)if(f.seat===pl.seat){NET.pending.delete(id);f.res(null)}
 if(!NET.inGame){NET.players=NET.players.filter(p=>p!==pl);lobbyBroadcast();return}
 pl.dropped=true;
 if(S.humans)S.humans[pl.seat]=false;
 log(`${pl.name}의 연결이 끊겼어요. 돌아올 때까지 AI가 대신해요`);
 render();
 if(S.phase!=='over'&&!isHuman(S.turn))runAI();
}
NET.ask=(seat,text)=>new Promise(res=>{
 const pl=NET.players.find(p=>p.seat===seat&&p.conn&&p.conn.open);
 if(!pl)return res(null);
 const id=++NET.askSeq;NET.pending.set(id,{seat,res});
 pl.conn.send({type:'ask',id,text});
});
// What the person at seat v may see, turned so that v sits at seat 0 (and their team is team 0).
function viewFor(v){
 const N=S.N,abs=r=>(r+v)%N,rel=a=>a==null?a:(a-v+N)%N,sw=v%2===1;
 const tm=a=>sw?[a[1],a[0]]:[a[0],a[1]],turn=a=>Array.from({length:N},(_,r)=>a[abs(r)]);
 const dummy=n=>Array.from({length:n},(_,i)=>({id:-1-i,r:'?',s:'S'}));
 return{
  N,score:tm(S.score),target:S.target,handNo:S.handNo,phase:S.phase,turn:rel(S.turn),tempoKey:S.tempoKey,
  level:turn(S.level),names:turn(S.names).map((n,r)=>r===0?'나':n),humans:turn(S.humans),
  stockN:S.stock.length,pile:S.pile,frozen:S.frozen,
  hands:Array.from({length:N},(_,r)=>r===0?S.hands[v]:dummy(S.hands[abs(r)].length)),
  melds:tm(S.melds),red3:tm(S.red3),initialDone:tm(S.initialDone),startScore:tm(S.startScore),
  snap:S.snap&&S.snap.p===v?{p:0}:null,outPerm:S.outPerm,
  result:S.result?{res:tm(S.result.res),out:rel(S.result.out),concealed:S.result.concealed}:null,
  lastPileTake:S.lastPileTake?Object.assign({},S.lastPileTake,{p:rel(S.lastPileTake.p)}):null,
  last:S.last?turn(S.last):[],hist:(S.hist||[]).map(h=>sw?[h[1],h[0]]:h),log:S.log.slice(-60)
 };
}
NET.broadcast=()=>{
 if(NET.queued||!NET.inGame)return;NET.queued=true;
 queueMicrotask(()=>{
  NET.queued=false;if(NET.role!=='host'||!NET.inGame)return;
  for(const p of NET.players)if(!p.host&&p.conn&&p.conn.open)try{p.conn.send({type:'view',v:viewFor(p.seat)})}catch(e){console.error(e)}
  saveHost();
 });
};
function saveHost(){
 const settings=Object.fromEntries(settingIds.map(id=>[id,$('#'+id).value]));
 let game=null;if(NET.inGame){const {sel,drag,...rest}=S;game=rest}
 remember({role:'host',code:NET.code,players:NET.players.map(({conn,...p})=>p),inGame:NET.inGame,S:game,settings});
}
function lobbyState(){
 const N=+$('#modeSel').value;
 const seats=Array.from({length:N},(_,s)=>{
  const p=NET.players.find(x=>x.seat===s);
  if(p)return{name:p.name,kind:p.host?'host':'friend',token:p.host?'':p.token};
  const lv=T(s)===0?+$('#lvPartner').value:+$('#lvOpp').value;
  return{name:'AI',kind:'ai',level:LV[lv]};
 });
 return{type:'lobby',code:NET.code,N,target:+$('#targetSel').value,seats};
}
function lobbyBroadcast(){
 if(NET.role!=='host')return;
 const st=lobbyState();
 for(const p of NET.players)if(!p.host&&p.conn&&p.conn.open)p.conn.send(Object.assign({},st,{you:p.seat,seats:st.seats.map(x=>Object.assign({},x,{token:''}))}));
 NET.lobby=Object.assign(st,{you:0});renderLobby();saveHost();
}
function moveSeat(token){
 const N=+$('#modeSel').value,p=NET.players.find(x=>x.token===token);if(!p)return;
 const order=N===4?[2,1,3]:[1],next=order[(order.indexOf(p.seat)+1)%order.length];
 const other=NET.players.find(x=>x.seat===next);
 if(other)other.seat=p.seat;
 p.seat=next;
 for(const x of NET.players)if(x.conn)x.conn.seat=x.seat;
 lobbyBroadcast();
}
function startOnline(){
 if(AIRUN){toast('AI 턴이 끝나면 시작할 수 있어요');return}
 const N=+$('#modeSel').value;
 if(NET.players.some(p=>p.seat>=N)){toast('2인 대전에는 친구 한 명만 들어올 수 있어요');return}
 try{localStorage.setItem('canasta-settings',JSON.stringify(Object.fromEntries(settingIds.map(id=>[id,$('#'+id).value]))))}catch(_){}
 tempo=TEMPOS[$('#tempoSel').value]||TEMPOS.normal;
 let ai=0;
 const names=[],humans=[],levels=[];
 for(let s=0;s<N;s++){
  const p=NET.players.find(x=>x.seat===s);
  names.push(p?p.name:'AI '+(++ai));
  humans.push(!!p&&(p.host||!!(p.conn&&p.conn.open)));
  levels.push(T(s)===0?+$('#lvPartner').value:+$('#lvOpp').value);
 }
 newGame({N,target:+$('#targetSel').value,levels,names,humans,tempoKey:$('#tempoSel').value});
 NET.inGame=true;NET.shownResult=-1;
 closeScreens();ac();sfx('deal');afterHuman();keepAwake();
}
NET.backToLobby=()=>{
 if(AIRUN){toast('AI 턴이 끝나면 대기실로 갈 수 있어요');return}
 NET.inGame=false;
 NET.players=NET.players.filter(p=>p.host||(p.conn&&p.conn.open));
 $('#resultOv').classList.remove('show');
 showLobby();
};

/* --- guest --- */
async function netJoin(code,token,attempt=0){
 if(typeof Peer!=='function'){netMsg('온라인 기능을 불러오지 못했어요');return}
 clearTimeout(NET.retryT);
 const name=readName();if(!name)return;
 const joined=NET.role==='client';   // false on the very first join from the title screen
 netMsg(joined?(attempt?'':'방에 들어가는 중…'):attempt?'연결이 안 돼서 한 번 더 시도하는 중…':'방에 들어가는 중…');
 if(NET.peer&&!NET.peer.destroyed&&NET.role!=='host')try{NET.peer.destroy()}catch(_){}
 const attemptId = ++peerAttempt;
 const opts = await peerOptions();
 if (attemptId !== peerAttempt) return;
 if (!opts) { leaveRoom(RELAY_UNAVAILABLE); return; }
 const peer=new Peer(opts);
 NET.peer=peer;NET.leaving=false;
 let over=false,stage='server';      // server → host → joined: which step failed decides the message
 const failed=(msg,retry)=>{
  if(over||NET.peer!==peer)return;over=true;clearTimeout(timer);
  try{peer.destroy()}catch(_){}
  NET.conn=null;
  const inRoom=NET.role==='client';
  if(retry&&!NET.leaving&&attempt<(inRoom?6:1)){   // first join: one automatic retry
   if(inRoom)toast('방장에게 다시 연결하는 중…',true);else netMsg('연결이 안 돼서 한 번 더 시도하는 중…');
   NET.retryT=setTimeout(()=>netJoin(code,NET.token||token,attempt+1),Math.min(1500*(attempt+1),7000));return;
  }
  leaveRoom(msg);
  if(!inRoom)$('#netCode').value=code;   // keep the code so 입장 can be pressed again
 };
 const stageFail=()=>stage==='server'?SERVER_FAIL:stage==='host'?P2P_FAIL:'방장에게 연결하지 못했어요. 방 코드로 다시 입장해 주세요';
 const timer=setTimeout(()=>failed(stageFail(),true),15000);
 peer.on('error',e=>{
  if(e.type==='peer-unavailable'){failed(peerError(e),NET.role==='client');return}
  failed(stage==='host'&&!SERVER_ERRORS.includes(e.type)?P2P_FAIL:peerError(e),true);
 });
 peer.on('open',()=>{
  stage='host';
  const conn=peer.connect(ROOM_PREFIX+code,{reliable:true,serialization:'json'});
  NET.conn=conn;
  conn.on('open',()=>{stage='joined';conn.send({type:'join',name,token:token||''})});
  conn.on('data',m=>{
   if(over||!m)return;
   if(m.type==='err'){failed(m.msg,false);return}
   clearTimeout(timer);
   if(m.type==='hello'){NET.role='client';NET.code=code;NET.seat=m.seat;NET.token=m.token;NET.attempt=0;remember({role:'client',code,name,token:m.token});return}
   if(m.type==='lobby'){NET.role='client';NET.lobby=m;NET.inGame=false;$('#resultOv').classList.remove('show');showLobby();return}
   if(m.type==='view'){NET.role='client';NET.inGame=true;applyView(m.v);return}
   if(m.type==='res'){if(!m.ok)toast(m.reason);else{S.sel.clear();render()}return}
   if(m.type==='ask'){
    $('#askTxt').textContent=m.text;$('#askOv').classList.add('show');
    const answer=ok=>{$('#askOv').classList.remove('show');conn.send({type:'ans',id:m.id,ok})};
    $('#askYes').onclick=()=>answer(true);$('#askNo').onclick=()=>answer(false);
   }
  });
  const lost=()=>failed(stage==='joined'?'방장과의 연결이 끊겼어요':P2P_FAIL,true);
  conn.on('close',lost);conn.on('error',lost);
 });
}
NET.send=m=>{if(NET.conn&&NET.conn.open)NET.conn.send(m);else toast('방장과 연결되어 있지 않아요')};
function applyView(v){
 const prev=S.names?S:null,sel=S.sel instanceof Set?S.sel:new Set();
 S=Object.assign(v,{sel,drag:null,stock:Array(v.stockN).fill(null),sim:false});
 tempo=TEMPOS[S.tempoKey]||TEMPOS.normal;
 closeScreens();
 if(prev&&prev.handNo===S.handNo){
  if(S.pile.length>prev.pile.length)sfx('discard');
  else if(!S.pile.length&&prev.pile.length)sfx('take');
  else if(S.stockN<prev.stock.length)sfx('draw');
  if(Object.keys(S.melds[0]).length+Object.keys(S.melds[1]).length>Object.keys(prev.melds[0]).length+Object.keys(prev.melds[1]).length)sfx('meld');
 }else if(!prev||prev.handNo!==S.handNo){sfx('deal');keepAwake()}
 if(prev&&prev.handNo===S.handNo&&prev.phase!=='over')queueViewFlight(prev,S);
 render();
 if(S.phase==='over'&&S.result){if(NET.shownResult!==S.handNo){NET.shownResult=S.handNo;setTimeout(showResult,500)}}
 else $('#resultOv').classList.remove('show');
}

// Guests only get snapshots, so rebuild the card flight for what changed since the last one.
// Without it cards appeared in place at once and looked like they had turned into other cards.
function queueViewFlight(a,b){
 const actor=a.turn,from=id=>actor===0&&$(`#hand [data-id="${id}"]`)?`#hand [data-id="${id}"]`:seatSelector(actor);
 const ids=h=>new Set(h.map(c=>c.id));
 // discard
 if(b.pile.length===a.pile.length+1){const c=b.pile[b.pile.length-1];queueFlight(from(c.id),`#pileStack [data-id="${c.id}"]`,c);return}
 // pile taken into a meld
 if(!b.pile.length&&a.pile.length&&b.lastPileTake){
  const c=b.lastPileTake.card,t=T(b.lastPileTake.p);
  queueFlight('#pileStack',`.mg[data-t="${t}"][data-rank="${c.r}"] .meld-face`,c);return;
 }
 // cards added to a meld
 for(const t of [0,1])for(const r of Object.keys(b.melds[t])){
  const old=ids(a.melds[t][r]||[]),added=b.melds[t][r].filter(c=>!old.has(c.id));
  if(added.length){const c=added.find(x=>!isWild(x))||added[0];queueFlight(from(c.id),`.mg[data-t="${t}"][data-rank="${r}"] .meld-face`,c);return}
 }
 // draw from the stock
 if(b.stockN<a.stock.length){
  if(actor===0){const had=ids(a.hands[0]),c=b.hands[0].find(x=>!had.has(x.id));if(c){queueFlight('#stock',`#hand [data-id="${c.id}"]`,c);return}}
  queueFlight('#stock',seatSelector(actor));
 }
}

/* --- screens --- */
function closeScreens(){$('#startOv').classList.remove('show');$('#lobbyOv').classList.remove('show');$('#lbSide').contains($('#setSection'))&&$('#titleSide').appendChild($('#setSection'))}
function showLobby(){
 $('#startOv').classList.remove('show');
 if(NET.role==='host'){$('#lbSide').appendChild($('#setSection'));NET.lobby=Object.assign(lobbyState(),{you:0})}
 $('#lobbyOv').classList.add('show');
 renderLobby();
 if(NET.role==='host')saveHost();
}
function renderLobby(){
 const L=NET.lobby;if(!L)return;
 const host=NET.role==='host';
 $('#lbCode').textContent=L.code.replace(/(\d{4})(\d{4})/,'$1 $2');
 $('#lbLink').value=location.origin+location.pathname+'?room='+L.code;
 $('#lbSeats').innerHTML=seatOrder(L.N).map(r=>(r+L.you)%L.N).map(s=>{
  const x=L.seats[s];if(!x)return'';
  const tag=x.kind==='host'?'방장':x.kind==='friend'?'친구':'AI · '+x.level;
  const move=host&&x.kind==='friend'?`<button class="sec seat-move" data-token="${x.token}">자리 옮기기</button>`:'';
  return `<li class="${s===L.you?'me':''}"><span class="seat-role">${seatLabel(s,L.you,L.N)}</span><span class="seat-name">${x.kind==='ai'?'AI':esc(x.name)}</span><span class="seat-tag">${tag}</span>${move}</li>`;
 }).join('');
 const friends=L.seats.filter(x=>x.kind==='friend').length;
 $('#lbSub').textContent=host?(friends?`친구 ${friends}명이 들어왔어요. 빈자리는 AI가 맡아요.`:'친구에게 코드나 링크를 보내 주세요. 빈자리는 AI가 맡아요.'):`${L.N===4?'4인 팀전':'2인 대전'} · 목표 ${L.target.toLocaleString('ko-KR')}점 · 방장이 시작하길 기다리는 중이에요`;
 $('#lbStart').hidden=!host;
 $('#lbSide').hidden=!host;
 $('#lbSeats').querySelectorAll('.seat-move').forEach(b=>b.onclick=()=>moveSeat(b.dataset.token));
}
function leaveRoom(msg){
 peerAttempt++;
 NET.leaving=true;clearTimeout(NET.retryT);
 for(const p of NET.players)if(p.conn)try{p.conn.close()}catch(_){}
 try{NET.peer&&NET.peer.destroy()}catch(_){}
 const wasOnline=!!NET.role;
 Object.assign(NET,{role:null,peer:null,conn:null,players:[],inGame:false,lobby:null,code:'',pending:new Map()});
 remember(null);
 $('#resultOv').classList.remove('show');$('#askOv').classList.remove('show');
 if(wasOnline){S={N:4,score:[0,0],target:5000,handNo:0,log:[],sel:new Set(),phase:'none',turn:0,level:[1,1,1,1],drag:null,hands:[[],[],[],[]],melds:[{},{}],red3:[[],[]],stock:[],pile:[],initialDone:[false,false],startScore:[0,0]};render()}
 closeScreens();openTitle();
 if(msg)netMsg(msg);
}
function applySettings(o){for(const id of settingIds){const f=$('#'+id);if(f&&o&&Array.from(f.options).some(x=>x.value===o[id]))f.value=o[id]}}
$('#bHost').onclick=()=>{if(!readName())return;ac();netHost()};
$('#bJoin').onclick=()=>{
 const c=$('#netCode').value.replace(/\D/g,'');
 if(c.length!==8){netMsg('8자리 숫자 방 코드를 입력하세요');$('#netCode').focus();return}
 if(!readName())return;ac();netJoin(c,'');
};
$('#netCode').addEventListener('keydown',e=>{if(e.key==='Enter')$('#bJoin').click()});
$('#lbStart').onclick=()=>startOnline();
$('#lbLeave').onclick=()=>{if(NET.role!=='host'||confirm('방을 닫을까요? 들어온 친구들도 나가게 돼요.'))leaveRoom()};
$('#lbCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('#lbLink').value);toast('초대 링크를 복사했어요',true)}catch(_){$('#lbLink').select()}};
['modeSel','lvPartner','lvOpp','targetSel'].forEach(id=>$('#'+id).addEventListener('change',()=>{
 if(NET.role!=='host'||NET.inGame)return;
 if(id==='modeSel'&&+$('#modeSel').value===2){
  const friends=NET.players.filter(p=>!p.host);
  if(friends.length>1){$('#modeSel').value='4';toast('친구가 두 명 이상이면 2인 대전을 할 수 없어요');return}
  if(friends[0])friends[0].seat=1;
 }
 lobbyBroadcast();
}));

/* ---------- ui wiring ---------- */
const openMenu=o=>{$('#bMenu').setAttribute('aria-expanded',String(o));$('#side').inert=!o;$('#side').classList.toggle('open',o);$('#drawerBg').classList.toggle('show',o);$('#bCloseMenu').style.display=o?'block':'none'};
$('#bMenu').onclick=()=>openMenu(true);$('#bCloseMenu').onclick=$('#drawerBg').onclick=()=>openMenu(false);
$('#bRules').onclick=$('#bRules2').onclick=()=>$('#rulesOv').classList.add('show');
$('#bRulesClose').onclick=()=>$('#rulesOv').classList.remove('show');
$('#bNew').onclick=()=>{
 openMenu(false);
 if(NET.role==='host'){if(!NET.inGame)showLobby();else if(confirm('지금 게임을 끝내고 대기실로 갈까요?'))NET.backToLobby();return}
 if(NET.role==='client'){if(confirm('방에서 나갈까요?'))leaveRoom();return}
 openTitle();
};
const inGame=()=>S.hands&&S.hands.length&&S.phase!=='none'&&!!S.stock&&(S.stock.length+S.hands.flat().length)>0;
function openTitle(){
 const d=readSave(),live=inGame()&&S.phase!=='over';
 const resume=$('#bResume');
 resume.hidden=!d||live;
 if(d&&!live){
  const g=d.S,mins=Math.round((Date.now()-d.at)/60000);
  const when=mins<1?'방금':mins<60?mins+'분 전':mins<1440?Math.round(mins/60)+'시간 전':Math.round(mins/1440)+'일 전';
  $('#resumeInfo').textContent=`${g.handNo+1}번째 판 · ${g.score[0].toLocaleString('ko-KR')} : ${g.score[1].toLocaleString('ko-KR')} · ${when}`;
 }
 $('#bStart').classList.toggle('sec',!resume.hidden);
 $('#bBack').hidden=!live;
 if(!$('#tsFan').childElementCount){
  const fan=[{id:-1,r:'3',s:'D'},{id:-2,r:'K',s:'S'},{id:-3,r:'JK',s:'R'},{id:-4,r:'A',s:'H'},{id:-5,r:'2',s:'C'}];
  $('#tsFan').innerHTML=fan.map((c,i)=>`<span class="ts-card" style="--r:${(i-2)*11}deg;--d:${i*90}ms;--z:${5-Math.abs(i-2)}">${cardHTML(c).replace(' enter','')}</span>`).join('');
 }
 $('#startOv').classList.add('show');
 (resume.hidden?$('#bStart'):resume).focus({preventScroll:true});
}
$('#bBack').onclick=()=>{
 peerAttempt++;
 $('#startOv').classList.remove('show')};
$('#bResume').onclick=()=>{
 peerAttempt++;
 if(AIRUN){toast('AI 턴이 끝나면 이어할 수 있어요');return}
 ac();$('#startOv').classList.remove('show');
 if(!resumeGame()){toast('저장된 게임을 불러오지 못했어요');openTitle()}
 keepAwake();
};
$('#bSound').onclick=()=>{MUTE=!MUTE;$('#bSound').textContent=MUTE?'소리 꺼짐':'소리 켜짐';if(!MUTE)sfx('yes')};
const settingIds=['modeSel','lvPartner','lvOpp','tempoSel','targetSel'];
try{
 const previous=JSON.parse(localStorage.getItem('canasta-settings')||'{}');
 for(const id of settingIds){
  const field=$('#'+id);
  if(Array.from(field.options).some(option=>option.value===previous[id]))field.value=previous[id];
 }
}catch(_){}
$('#bStart').onclick=()=>{
 peerAttempt++;
 if(AIRUN){toast('AI 턴이 끝나면 새 게임을 시작할 수 있어요');return}
 ac();$('#startOv').classList.remove('show');
 try{localStorage.setItem('canasta-settings',JSON.stringify(Object.fromEntries(settingIds.map(id=>[id,$('#'+id).value]))))}catch(_){}
 tempo=TEMPOS[$('#tempoSel').value]||TEMPOS.normal;
 const N=+$('#modeSel').value;
 newGame({N,target:+$('#targetSel').value,lvPartner:+$('#lvPartner').value,lvOpp:+$('#lvOpp').value,tempoKey:$('#tempoSel').value});
 sfx('deal');afterHuman();keepAwake();
};
// Keep the screen on while a game is open (where the browser supports it).
let wakeLock=null;
async function keepAwake(){
 try{if('wakeLock' in navigator&&!wakeLock&&document.visibilityState==='visible'){wakeLock=await navigator.wakeLock.request('screen');wakeLock.addEventListener('release',()=>{wakeLock=null})}}catch(_){}
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&inGame())keepAwake()});
window.addEventListener('resize',()=>{if(S.hands&&S.hands.length)render()});
window.__C={get S(){return S},askPartner,NET,meldSelection,newGame,newHand,aiTurn,render,showResult,FAST,drawStock,takePile,discard,meldNew,addTo,aiPermit,LV,
 total:()=>S.stock.length+S.pile.length+S.hands.reduce((s,h)=>s+h.length,0)+S.red3[0].length+S.red3[1].length+Object.values(S.melds[0]).flat().length+Object.values(S.melds[1]).flat().length};
S.hands=[[],[],[],[]];S.melds=[{},{}];S.red3=[[],[]];S.stock=[];S.pile=[];S.initialDone=[false,false];S.startScore=[0,0];S.level=[1,1,1,1];
render();
try{$('#netName').value=localStorage.getItem(NAME_KEY)||''}catch(_){}
if(!/[?&]test\b/.test(location.search)){
 openTitle();
 const room=(new URLSearchParams(location.search).get('room')||'').replace(/\D/g,'');
 let saved=null;try{saved=JSON.parse(sessionStorage.getItem(NET_KEY)||'null')}catch(_){}
 if(saved&&saved.role==='host'&&(!room||room===saved.code))netHost(saved);
 else if(saved&&saved.role==='client'&&(!room||room===saved.code)&&$('#netName').value){NET.role='client';netJoin(saved.code,saved.token,1)}
 else if(room){$('#netCode').value=room;netMsg($('#netName').value?'방 코드가 입력돼 있어요. 입장을 누르세요':'이름을 입력하고 입장을 누르세요');($('#netName').value?$('#bJoin'):$('#netName')).focus()}
}
})();
