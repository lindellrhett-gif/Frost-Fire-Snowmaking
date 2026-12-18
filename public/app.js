{
/* ---------- helpers ---------- */
const $=i=>document.getElementById(i);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const map=$('map'),st=$('status');
const TRAILS=['Appleton Meadow','Chicory','Lions Tooth','Spiderwort','Yarrow','Harebell','Wild Columbine / Dragons Mouth','Oxeye','Prairie Smoke','Old Mans Beard','Blue line base','Tubing','Magic carpet area','Base area','Lodge area'];
const fmt=t=>{const d=new Date(t);return isNaN(d)?'':d.toLocaleString([], {month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'})};
const ago=t=>{const m=Math.round((Date.now()-t)/60000);return m<1?'just now':m<60?m+' min ago':m<1440?Math.round(m/60)+' h ago':Math.round(m/1440)+' d ago'};
const localDay=t=>{const d=new Date(t);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const nid=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
function toast(m){const t=$('toast');t.textContent=m;t.style.display='block';clearTimeout(toast.t);toast.t=setTimeout(()=>t.style.display='none',2200)}
const LS={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
let me='';
const DIRS=['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
$('trails').innerHTML=TRAILS.map(t=>`<option value="${esc(t)}">`).join('');

/* ---------- state ---------- */
let db=null,H={},G={},LOG=[],WX=[],sel=null,gsel=null,placing=false,editing=false,adding=false,zoom=1;
const cleanH=h=>({name:String(h.name||''),trail:String(h.trail||''),type:String(h.type||'Air & water'),notes:String(h.notes||''),x:+h.x||0,y:+h.y||0,n:+h.n||0});
const hList=()=>Object.values(H).sort((a,b)=>a.n-b.n);
const hName=id=>H[id]?.name||id||'';
const short=h=>{const m=String(h.name||'').match(/\d+[a-z]?/i);return m?m[0].slice(0,3):String(h.n)};
const parked=h=>/not placed/i.test(h.notes||'')&&h.y>0.9;

/* ---------- derived ---------- */
function lastCheck(id){return LOG.find(l=>l.kind==='check'&&l.hid===id)}
function gunName(id){return id?(G[id]?.name||''):''}
const valvesOf=l=>{const v=parseInt(l.stage,10);return isNaN(v)?(l.status==='running'?1:0):v};
const isOn=l=>l.status==='running'&&valvesOf(l)>0;
const dayStart=()=>{const d=new Date();d.setHours(0,0,0,0);return+d};
/* Runtime for a gun, from its check log: running from a check with valves on until the next check that says off. */
function gunRun(gid){
  const E=LOG.filter(l=>l.kind==='check'&&l.gun===gid).sort((a,b)=>a.t-b.t);
  const now=Date.now(),d0=dayStart();let since=0,total=0,today=0,last=null;
  const add=(a,b)=>{total+=b-a;if(b>d0)today+=b-Math.max(a,d0)};
  for(const l of E){if(since&&!isOn(l)){add(since,l.t);since=0}else if(!since&&isOn(l))since=l.t;last=l}
  if(since)add(since,now);
  const aimL=[...E].reverse().find(l=>l.aim);
  return{on:!!since,since,valves:last&&since?valvesOf(last):0,total,today,last,aim:aimL?aimL.aim:''};
}
const hrs=ms=>{const m=Math.round(ms/60000);return m<60?m+' min':Math.floor(m/60)+' h '+String(m%60).padStart(2,'0')+' m'};

/* ---------- render ---------- */
function renderHyd(){
  map.querySelectorAll('.hy').forEach(e=>{if(!H[e.dataset.h])e.remove()});
  let run=0,prob=0;
  for(const h of hList()){
    let b=map.querySelector(`.hy[data-h="${h.id}"]`);
    if(!b){b=document.createElement('button');b.dataset.h=h.id;map.append(b)}
    if(!(hdrag&&hdrag.id===h.id)){b.style.left=h.x*100+'%';b.style.top=h.y*100+'%'}
    b.textContent=short(h);
    const c=lastCheck(h.id),s=c?c.status:'off';
    b.className='hy '+s+(s==='running'&&c&&Date.now()-c.t>7200000?' stale':'')+(h.id===sel?' sel':'')+(editing?' edit':'')+(parked(h)?' park':'');
    b.setAttribute('aria-label','Hydrant '+(h.name||h.n));
    if(s==='running')run++;if(s==='problem')prob++;
  }
  $('summary').textContent=`${hList().length} hydrants · ${run} running · ${prob} problem · ${Object.keys(G).length} guns`;
  const gl=Object.values(G).sort((a,b)=>String(a.name).localeCompare(String(b.name),undefined,{numeric:true}));
  const opts='<option value="">All guns and hydrants</option>'+(gl.length?'<optgroup label="Guns">'+gl.map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')+'</optgroup>':'')+'<optgroup label="Hydrants">'+hList().map(h=>`<option value="${esc(h.id)}">${esc(h.name||'#'+h.n)}</option>`).join('')+'</optgroup>';
  const f=$('f-h'),v=f.value;if(f.dataset.o!==opts){f.innerHTML=opts;f.dataset.o=opts;f.value=v}
}
// Spray cone, pointing up (north) before rotation: a 50° fan from the gun out to the edge of the box.
const CONE='<svg class="cone" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 50 L28.9 4.7 A50 50 0 0 1 71.1 4.7 Z"/></svg>';
function renderGuns(){
  map.querySelectorAll('.gn').forEach(e=>{if(!G[e.dataset.g])e.remove()});
  const L=Object.values(G).sort((a,b)=>String(a.name).localeCompare(String(b.name),undefined,{numeric:true}));
  for(const g of L){
    let e=map.querySelector(`.gn[data-g="${g.id}"]`);
    if(!e){e=document.createElement('button');e.className='gn';e.dataset.g=g.id;e.innerHTML=CONE+'<i></i><span></span>';map.append(e)}
    if(drag&&drag.id===g.id)continue;
    e.style.left=g.x*100+'%';e.style.top=g.y*100+'%';
    const R=gunRun(g.id);
    e.querySelector('span').textContent=(g.name||'Gun')+(R.on?' · '+R.valves+'v':'');e.title=`${g.name||'Gun'}${R.on?`, ${R.valves} valves on`:', off'}${R.aim?', pointed '+R.aim:''}`;
    e.classList.toggle('sel',g.id===gsel);e.classList.toggle('on',R.on);
    const ai=DIRS.indexOf(R.aim);e.querySelector('.cone').style.display=ai<0?'none':'';e.style.setProperty('--aim',(ai<0?0:ai*22.5)+'deg');
    e.setAttribute('aria-label',`Gun ${g.name}${g.hydrant?' on '+hName(g.hydrant):''}`);
  }
  $('guns').innerHTML=L.map(g=>{const R=gunRun(g.id);return`<li><span class="dot${R.on?' on':''}"></span><b>${esc(g.name)}</b><span>${g.hydrant?esc(hName(g.hydrant)):'not hooked up'}${R.on?' · '+R.valves+' valves':''}</span><button data-find="${esc(g.id)}">Open</button></li>`}).join('');
  $('nogun').hidden=L.length>0;
  const gf=G[gsel];$('gform').hidden=!gf;
  if(gf){for(const k of['name','type']){const f=$('g-'+k);if(document.activeElement!==f)f.value=gf[k]||''}
    const R=gunRun(gf.id);
    $('gh').textContent=gf.name||'Gun';
    $('gmeta').textContent=[gf.hydrant?'On '+hName(gf.hydrant)+(H[gf.hydrant]?.trail?' ('+H[gf.hydrant].trail+')':''):'Not hooked up',R.on?`Running, ${R.valves} valve${R.valves===1?'':'s'} on, for ${hrs(Date.now()-R.since)}`:'Off',R.last?'Last log '+ago(R.last.t):''].filter(Boolean).join(' · ');
    $('gup').innerHTML=`<div><b>${hrs(R.today)}</b><span>today</span></div><div><b>${hrs(R.total)}</b><span>season</span></div>`;
    if(document.activeElement!==$('v-n')&&$("gform").dataset.g!==gf.id){$('v-n').value=R.valves||'';$('v-aim').value=R.aim||'';$('v-status').value='';autoWx('v');$("gform").dataset.g=gf.id}
    const RL=LOG.filter(l=>l.gun===gf.id).slice(0,6);
    $('grecent').innerHTML=RL.length?RL.map(l=>`<li>${fmt(l.t)} ${l.kind==='move'?'<span class="pill move">moved</span> '+esc(l.notes):`<span class="pill ${isOn(l)?'running':'off'}">${isOn(l)?valvesOf(l)+' valves':'off'}</span> ${l.aim?'pointed '+esc(l.aim)+' · ':''}${l.wb?'wb '+esc(l.wb)+'° · ':''}${l.windMph?'wind '+esc(l.windMph)+' '+esc(l.windDir)+' · ':''}${esc(l.hydrant)} ${l.notes?'· '+esc(l.notes):''}`} ${l.by?'· '+esc(l.by):''}</li>`).join(''):'<li>Nothing logged yet.</li>';
  }
  const cur=$('c-gun').value;
  $('c-gun').innerHTML='<option value="">None</option>'+L.map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('');
  const onH=sel&&L.find(g=>g.hydrant===sel);
  $('c-gun').value=G[cur]?cur:(onH?onH.id:'');
}
function renderCard(){
  const h=H[sel];$('hbody').hidden=!h;$('hempty').hidden=!!h;
  $('hh').textContent=h?`Hydrant ${h.name||'#'+h.n}`:'Pick a hydrant';
  $('hdel').hidden=!editing;
  if(!h)return;
  const c=lastCheck(h.id);
  const guns=Object.values(G).filter(g=>g.hydrant===h.id).map(g=>g.name).join(', ');
  $('hmeta').textContent=[h.trail||'No trail set',h.type,guns?'Gun: '+guns:'',c?'Last check '+ago(c.t):'Never checked'].filter(Boolean).join(' · ');
  for(const k of['name','trail','type','notes']){const f=$('h-'+k);if(document.activeElement!==f)f.value=h[k]||''}
  const R=LOG.filter(l=>l.hid===h.id).slice(0,5);
  $('hrecent').innerHTML=R.length?R.map(l=>`<li>${fmt(l.t)} <span class="pill ${l.kind==='move'?'move':esc(l.status)}">${l.kind==='move'?'gun moved':esc(l.status)}</span> ${esc(l.gunName||gunName(l.gun))} ${l.stage?'stage '+esc(l.stage):''} ${l.notes?'· '+esc(l.notes):''} ${l.by?'· '+esc(l.by):''}</li>`).join(''):'<li>Nothing logged yet.</li>';
}
function filtered(){const fh=$('f-h').value,ft=$('f-t').value,fd=$('f-d').value;return LOG.filter(l=>(!fh||l.hid===fh||l.gun===fh)&&(!ft||l.kind===ft)&&(!fd||localDay(l.t)===fd))}
function renderLog(){
  const R=filtered(),show=R.slice(0,300);
  $('rows').innerHTML=show.map(l=>{const hn=esc(l.hydrant||hName(l.hid)||'–');return l.kind==='move'
   ?`<tr><td>${fmt(l.t)}</td><td class="h" data-h="${esc(l.hid)}">${hn}</td><td><span class="pill move">gun moved</span></td><td>${esc(l.gunName||gunName(l.gun))}</td><td></td><td></td><td></td><td></td><td></td><td></td><td>${esc(l.notes)}</td><td>${esc(l.by)}</td></tr>`
   :`<tr><td>${fmt(l.t)}</td><td class="h" data-h="${esc(l.hid)}">${hn}</td><td><span class="pill ${esc(l.status)}">${esc(l.status)}</span></td><td>${esc(l.gunName||gunName(l.gun))}</td><td>${l.gun&&l.stage!==''?valvesOf(l):esc(l.stage)}</td><td>${esc(l.aim)}</td><td>${esc(l.wb)}</td><td>${l.windMph||l.windDir?esc(l.windMph)+' '+esc(l.windDir):''}</td><td>${esc(l.psi)}</td><td>${esc(l.q)}</td><td>${esc(l.notes)}</td><td>${esc(l.by)}</td></tr>`}).join('');
  $('nolog').hidden=R.length>0;
  $('more').textContent=R.length>300?`Showing the newest 300 of ${R.length}. Use the filters or download the CSV for the rest.`:'';
}
function renderUp(){
  const L=Object.values(G).sort((a,b)=>String(a.name).localeCompare(String(b.name),undefined,{numeric:true}));
  $('uprows').innerHTML=L.map(g=>{const R=gunRun(g.id);return`<tr><td><b>${esc(g.name)}</b></td><td>${g.hydrant?esc(hName(g.hydrant)):'–'}</td><td><span class="pill ${R.on?'running':'off'}">${R.on?R.valves+' valves on':'off'}</span></td><td>${R.on?hrs(Date.now()-R.since):''}</td><td>${hrs(R.today)}</td><td>${hrs(R.total)}</td></tr>`}).join('');
  $('noup').hidden=L.length>0;
}
function renderAll(){renderGuns();renderHyd();renderCard();renderLog();renderUp();renderWx()}

/* ---------- selection ---------- */
function pick(id){const ch=id!==sel;sel=id;if(id)gsel=null;if(id&&ch)autoWx('c');renderAll();if(id&&innerWidth<=980)$('hcard').scrollIntoView({block:'start',behavior:'smooth'})}
$('hclose').onclick=()=>{sel=null;renderAll()};
$('rows').addEventListener('click',e=>{const c=e.target.closest('td.h');if(c&&H[c.dataset.h]){pick(c.dataset.h);map.querySelector(`.hy[data-h="${c.dataset.h}"]`)?.scrollIntoView({block:'center',inline:'center'})}});
$('guns').addEventListener('click',e=>{const b=e.target.closest('[data-find]');if(!b)return;gsel=b.dataset.find;sel=null;renderAll();map.querySelector(`.gn[data-g="${gsel}"]`)?.scrollIntoView({block:'center',inline:'center'})});

/* ---------- map pointer ---------- */
function pos(e){const r=map.getBoundingClientRect();return{x:Math.min(1,Math.max(0,(e.clientX-r.left)/r.width)),y:Math.min(1,Math.max(0,(e.clientY-r.top)/r.height))}}
function nearest(p){const r=map.getBoundingClientRect();let best=null,bd=1e9;for(const h of hList()){const d=Math.hypot((h.x-p.x)*r.width,(h.y-p.y)*r.height);if(d<bd){bd=d;best=h}}return bd<=34?best:null}
let drag=null,hdrag=null,placedAt=0;
map.addEventListener('pointerdown',e=>{
  const g=e.target.closest('.gn');
  if(g){drag={id:g.dataset.g,el:g,sx:e.clientX,sy:e.clientY,moved:false};g.setPointerCapture(e.pointerId);e.preventDefault();return}
  const hb=e.target.closest('.hy');
  if(hb&&editing){hdrag={id:hb.dataset.h,el:hb,sx:e.clientX,sy:e.clientY,moved:false};hb.setPointerCapture(e.pointerId);e.preventDefault();return}
  if(placing){e.preventDefault();placedAt=Date.now();placeGun(pos(e));return}
  if(hb)return;
  if(adding){addHydrant(pos(e))}
});
map.addEventListener('pointermove',e=>{
  const d=drag||hdrag;if(!d)return;
  if(!d.moved&&Math.hypot(e.clientX-d.sx,e.clientY-d.sy)<6)return;
  d.moved=true;d.el.classList.add('drag');
  const p=pos(e);d.el.style.left=p.x*100+'%';d.el.style.top=p.y*100+'%';
});
map.addEventListener('pointerup',e=>{
  if(hdrag){const d=hdrag;hdrag=null;d.el.classList.remove('drag');
    if(!d.moved){pick(d.id===sel?null:d.id);return}
    const h=H[d.id];if(!h)return;Object.assign(h,pos(e));
    if(parked({notes:h.notes,y:1}))h.notes=h.notes.replace(/\s*\(?not placed yet[^)]*\)?\.?/i,'').trim();
    renderAll();saveHyd(h);return}
  if(!drag)return;const d=drag;drag=null;d.el.classList.remove('drag');
  if(!d.moved){const open=()=>{gsel=d.id;sel=null;renderAll();if(innerWidth<=980)$('gcard').scrollIntoView({block:'start',behavior:'smooth'})};
    if(d.id!==gsel&&needWx()){openWx(open);return}
    gsel=d.id===gsel?null:d.id;if(gsel)sel=null;renderAll();if(gsel&&innerWidth<=980)$('gcard').scrollIntoView({block:'start',behavior:'smooth'});return}
  dropGun(d.id,pos(e));
});
map.addEventListener('pointercancel',()=>{drag=hdrag=null;renderAll()});
map.addEventListener('click',e=>{const b=e.target.closest('.hy');if(b&&!placing&&!editing&&Date.now()-placedAt>600)pick(b.dataset.h===sel?null:b.dataset.h)});
map.addEventListener('keydown',e=>{
  const k={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!k)return;
  const g=e.target.closest('.gn');if(g){e.preventDefault();const o=G[g.dataset.g];dropGun(o.id,{x:o.x+k[0]*.006,y:o.y+k[1]*.006});return}
  const hb=e.target.closest('.hy');if(hb&&editing){e.preventDefault();const h=H[hb.dataset.h];h.x+=k[0]*.003;h.y+=k[1]*.003;renderHyd();clearTimeout(ht.k);ht.k=setTimeout(()=>saveHyd(h),500)}
  if(hb&&(e.key==='Enter'))pick(hb.dataset.h);
});

/* guns */
function dropGun(id,p){
  const g=G[id];if(!g)return;
  const h=nearest(p),prev=g.hydrant||'';
  if((h?h.id:'')!==prev&&gunRun(id).on)addLog({kind:'check',hid:prev,hydrant:hName(prev),status:'off',stage:'0',gun:id,gunName:g.name,notes:'Turned off to move'});
  Object.assign(g,h?{x:h.x+0.012,y:h.y+0.032}:p,{hydrant:h?h.id:'',moved:Date.now(),by:me});
  renderAll();saveGun(g);
  if((h?h.id:'')!==prev)addLog({kind:'move',hid:h?h.id:prev,hydrant:hName(h?h.id:prev),gun:id,gunName:g.name,notes:h?`${g.name} hooked up to ${hName(h.id)}${prev?' (from '+hName(prev)+')':''}`:`${g.name} unhooked from ${hName(prev)}`});
  if(h)toast(`${g.name} → ${hName(h.id)}`);
}
function placeGun(p){
  const id=nid('g');
  G[id]={id,name:'Gun '+(Object.keys(G).length+1),type:'SMI fan gun',x:p.x,y:p.y,hydrant:'',moved:Date.now(),by:me};
  setMode('');gsel=id;dropGun(id,p);setTimeout(()=>$('g-name').focus(),50);
}
let gt={};
for(const k of['name','type'])$('g-'+k).addEventListener('input',e=>{const g=G[gsel];if(!g)return;g[k]=e.target.value;renderGuns();clearTimeout(gt[k]);gt[k]=setTimeout(()=>saveGun(g),500)});
$('gdone').onclick=()=>{gsel=null;renderGuns()};
function logValves(n,notes){
  const g=G[gsel];if(!g)return;
  const status=n===0?'off':($('v-status').value||'running');
  addLog({kind:'check',hid:g.hydrant||'',hydrant:hName(g.hydrant),status,stage:String(n),wb:$('v-wb').value,windMph:$('v-ws').value,windDir:$('v-wd').value,psi:$('v-psi').value,q:$('v-q').value,aim:$('v-aim').value,gun:g.id,gunName:g.name,notes});
  $('v-psi').value='';$('v-q').value='';$('v-status').value='';
  toast(n>0?`${g.name}: ${n} valve${n===1?'':'s'} on${$('v-aim').value?', pointed '+$('v-aim').value:''}`:`${g.name} turned off`);
}
$('vform').addEventListener('submit',e=>{e.preventDefault();const n=Math.max(0,parseInt($('v-n').value,10)||0);logValves(n,$('v-notes').value.trim());$('v-notes').value=''});
$('voff').onclick=()=>{$('v-n').value=0;logValves(0,$('v-notes').value.trim());$('v-notes').value=''};
$('vminus').onclick=()=>{$('v-n').value=Math.max(0,(parseInt($('v-n').value,10)||0)-1)};
$('vplus').onclick=()=>{$('v-n').value=(parseInt($('v-n').value,10)||0)+1};
$('gdel').onclick=()=>{const g=G[gsel];if(!g)return;delete G[g.id];gsel=null;renderAll();queue('guns/'+g.id,null);addLog({kind:'move',hid:g.hydrant||'',hydrant:hName(g.hydrant),gun:g.id,gunName:g.name,notes:g.name+' removed from map'})};

/* hydrants */
function addHydrant(p){
  const n=Math.max(0,...hList().map(h=>h.n))+1,id=nid('h');
  H[id]={id,...p,n,name:'H-'+n,trail:'',type:'Air & water',notes:''};
  sel=id;renderAll();saveHyd(H[id]);
}
let ht={};
for(const k of['name','trail','type','notes'])$('h-'+k).addEventListener('input',e=>{const h=H[sel];if(!h)return;h[k]=e.target.value;renderHyd();renderLog();clearTimeout(ht[k]);ht[k]=setTimeout(()=>saveHyd(h),600)});
$('hdel').onclick=()=>{const h=H[sel];if(!h)return;delete H[h.id];sel=null;renderAll();queue('hydrants/'+h.id,null)};

/* modes */
function setMode(m){
  placing=m==='gun';adding=m==='hyd';
  $('addgun').setAttribute('aria-pressed',placing);$('addgun').textContent=placing?'Tap the map to place':'+ Place a gun';
  $('addh').setAttribute('aria-pressed',adding);$('addh').textContent=adding?'Tap the map to add':'+ Add hydrant';
  map.classList.toggle('placing',placing||adding);
}
$('addgun').onclick=()=>setMode(placing?'':'gun');
$('addh').onclick=()=>setMode(adding?'':'hyd');
$('edit').onclick=()=>{editing=!editing;document.body.classList.toggle('editing',editing);$('edit').setAttribute('aria-pressed',editing);$('edit').textContent=editing?'Done editing':'Edit hydrants';$('addh').hidden=!editing;if(!editing)setMode('');renderAll()};
addEventListener('keydown',e=>{if(e.key==='Escape')setMode('')});

/* check form */
$('chk').addEventListener('submit',e=>{
  e.preventDefault();if(!H[sel])return;
  const gid=$('c-gun').value;
  addLog({kind:'check',hid:sel,hydrant:hName(sel),status:$('c-status').value,stage:$('c-stage').value,wb:$('c-wb').value,windMph:$('c-ws').value,windDir:$('c-wd').value,psi:$('c-psi').value,q:$('c-q').value,gun:gid,gunName:G[gid]?.name||'',notes:$('c-notes').value.trim()});
  for(const k of['c-psi','c-notes'])$(k).value='';
  toast('Check logged for '+hName(sel));
});

/* ---------- weather check before a gun round ---------- */
$('v-aim').innerHTML='<option value="">–</option>'+DIRS.map(d=>`<option>${d}</option>`).join('');
for(const k of['v-wd','c-wd'])$(k).innerHTML='<option value="">–</option>'+DIRS.map(d=>`<option>${d}</option>`).join('');
$('w-dir').innerHTML='<option value="">–</option>'+DIRS.map(d=>`<option>${d}</option>`).join('');
const nOr=v=>{const n=parseFloat(v);return isNaN(n)?null:n};
const f1=n=>Math.round(n*10)/10;
function wetBulbF(tF,rh){const t=(tF-32)*5/9;const w=t*Math.atan(0.151977*Math.sqrt(rh+8.313659))+Math.atan(t+rh)-Math.atan(rh-1.676331)+0.00391838*Math.pow(rh,1.5)*Math.atan(0.023101*rh)-4.686035;return f1(w*9/5+32)}
const lastWx=()=>WX[0];
const dirTurn=(a,b)=>{const i=DIRS.indexOf(a),j=DIRS.indexOf(b);if(i<0||j<0)return 0;let d=(j-i+16)%16;return d>8?d-16:d};
function wxCompare(cur,prev){
  if(!prev)return'<p class="meta">This is the first weather check logged.</p>';
  const out=[],when=`since ${fmt(prev.t)} (${ago(prev.t)})`;
  const wb=nOr(cur.wbF),pwb=nOr(prev.wbF);
  if(wb!==null&&pwb!==null){const d=f1(wb-pwb);out.push(`<li><b>Wet bulb ${wb}°F</b>, ${d===0?'no change':(d<0?'down '+(-d)+'°, colder':'up '+d+'°, warmer')} ${when}${wb>=28?' <span class="pill problem">marginal</span>':''}</li>`)}
  else if(wb!==null)out.push(`<li><b>Wet bulb ${wb}°F</b></li>`);
  const w=nOr(cur.windMph),pw=nOr(prev.windMph);
  if(w!==null){let t=`<b>Wind ${w} mph${cur.windDir?' '+cur.windDir:''}</b>${nOr(cur.gustMph)?', gusts '+cur.gustMph:''}`;
    if(pw!==null){const d=f1(w-pw);t+=`, ${d===0?'same speed':(d>0?'up '+d+' mph':'down '+(-d)+' mph')}`}
    if(cur.windDir&&prev.windDir){const r=dirTurn(prev.windDir,cur.windDir);t+=r===0?', same direction':`, shifted from ${prev.windDir} to ${cur.windDir}`+(Math.abs(r)>=2?' <span class="pill standby">check gun aim</span>':'')}
    out.push(`<li>${t} ${pw!==null?when:''}</li>`)}
  return out.length?'<ul class="mini">'+out.join('')+'</ul>':'';
}
function wxForm(){return{wbF:$('w-wb').value,tempF:$('w-t').value,rh:$('w-rh').value,windMph:$('w-ws').value,gustMph:$('w-wg').value,windDir:$('w-dir').value}}
function wxRefresh(){$('wcmp').innerHTML=wxCompare(wxForm(),lastWx())}
let wxSrc='',wxAfter=null,wxSkipped=0;
async function openWx(after){
  wxAfter=after||null;wxSrc='';
  for(const k of['w-wb','w-t','w-rh','w-ws','w-wg','w-notes'])$(k).value='';$('w-dir').value='';
  $('wsrc').textContent='Getting the latest reading from the National Weather Service…';
  wxRefresh();$('wx').showModal();
  try{
    const r=await api('weather');
    $('w-t').value=r.tempF??'';$('w-rh').value=r.rh??'';$('w-wb').value=r.wbF??'';$('w-ws').value=r.windMph??'';$('w-wg').value=r.gustMph??'';$('w-dir').value=r.windDir||'';
    wxSrc=`NWS ${r.station} ${new Date(r.at).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}`;
    $('wsrc').textContent=`From NWS station ${r.station}, reported ${ago(r.at)}. Change any number to match your own gauge.`;
  }catch(e){$('wsrc').textContent=online&&!signedOut?'Could not get the NWS reading. Type in your gauge readings.':'No signal. Type in your gauge readings; they will sync later.'}
  wxRefresh();
}
for(const k of['w-t','w-rh'])$(k).addEventListener('input',()=>{const t=nOr($('w-t').value),rh=nOr($('w-rh').value);if(t!==null&&rh!==null&&rh>0&&rh<=100)$('w-wb').value=wetBulbF(t,rh);wxSrc=wxSrc&&!/edited/.test(wxSrc)?wxSrc+' (edited)':wxSrc;wxRefresh()});
for(const k of['w-wb','w-ws','w-wg','w-dir'])$(k).addEventListener('input',()=>{wxSrc=wxSrc&&!/edited/.test(wxSrc)?wxSrc+' (edited)':wxSrc;wxRefresh()});
$('wform').addEventListener('submit',e=>{
  e.preventDefault();const d=wxForm();
  if(!d.wbF&&!d.windMph){toast('Enter the wet bulb or the wind first');return}
  const id=nid('w'),rec={t:Date.now(),...d,source:wxSrc||'crew gauge',notes:$('w-notes').value.trim(),by:me};
  queue('weather/'+id,rec);if(gsel)autoWx('v');if(sel)autoWx('c');$('wx').close();toast('Weather logged');
  const a=wxAfter;wxAfter=null;if(a)a();
});
$('wskip').onclick=()=>{wxSkipped=Date.now();$('wx').close();const a=wxAfter;wxAfter=null;if(a)a()};
$('wxbtn').onclick=()=>openWx();
/* Auto-fill wet bulb and wind on checks: the latest weather check if under 2 h old, else a fresh NWS reading. */
let nwsCache=null;
async function autoWx(pfx){
  const set=(o,src)=>{$(pfx+'-wb').value=o.wbF??'';$(pfx+'-ws').value=o.windMph??'';$(pfx+'-wd').value=o.windDir||'';if($(pfx+'-src'))$(pfx+'-src').textContent=src};
  const w=lastWx();
  if(w&&Date.now()-w.t<7200000){set(w,`Wet bulb and wind from the weather check ${ago(w.t)}.`);return}
  if(nwsCache&&Date.now()-nwsCache.got<600000){set(nwsCache,`Wet bulb and wind from NWS ${nwsCache.station}, ${ago(nwsCache.at)}.`);return}
  if($(pfx+'-src'))$(pfx+'-src').textContent='Getting wet bulb and wind…';
  try{const r=await api('weather');nwsCache={...r,got:Date.now()};set(r,`Wet bulb and wind from NWS ${r.station}, ${ago(r.at)}.`)}
  catch(e){if($(pfx+'-src'))$(pfx+'-src').textContent='No weather reading available. Type wet bulb and wind in.'}
}
const needWx=()=>{const w=lastWx();return(!w||Date.now()-w.t>3600000)&&Date.now()-wxSkipped>1800000};
function renderWx(){
  const w=lastWx();
  $('wxnow').innerHTML=w?`<b>Wet bulb ${esc(w.wbF||'–')}°F</b> · wind ${esc(w.windMph||'–')} mph ${esc(w.windDir)} · ${ago(w.t)}${Date.now()-w.t>3600000?' <span class="pill standby">due</span>':''}`:'No weather logged yet';
  $('wxrows').innerHTML=WX.slice(0,20).map((x,i)=>{const p=WX[i+1],d=p&&nOr(x.wbF)!==null&&nOr(p.wbF)!==null?f1(x.wbF-p.wbF):null;return`<tr><td>${fmt(x.t)}</td><td><b>${esc(x.wbF)}</b></td><td>${d===null?'':(d>0?'+':'')+d}</td><td>${esc(x.tempF)}</td><td>${esc(x.rh)}</td><td>${esc(x.windMph)}${x.gustMph?' (g '+esc(x.gustMph)+')':''}</td><td>${esc(x.windDir)}</td><td>${esc(x.source)}${x.notes?' · '+esc(x.notes):''}</td><td>${esc(x.by)}</td></tr>`}).join('');
  $('nowx').hidden=WX.length>0;
  // Compass: the arrow points the way the wind is blowing (a NW wind blows toward the SE).
  let wd=WX.find(x=>x.windDir||x.windMph);if(nwsCache&&(!wd||nwsCache.at>wd.t))wd={...nwsCache,t:nwsCache.at};const i=wd?DIRS.indexOf(wd.windDir):-1;
  $('compass').classList.toggle('none',i<0);
  if(i>=0)$('warrow').style.transform=`rotate(${i*22.5+180}deg)`;
  $('wlabel').textContent=wd?`Wind from ${wd.windDir||'?'} ${wd.windMph||'–'} mph${wd.gustMph?' (g '+wd.gustMph+')':''} · ${ago(wd.t)}`:'No wind logged';
}

/* ---------- storage: Cloudflare API with an offline outbox ---------- */
let OUT=LS.get('ffs-outbox',[]),signedOut=false,lastOk=0,online=navigator.onLine;
function cache(){LS.set('ffs-cache',{H,G,LOG:LOG.slice(0,4000),WX:WX.slice(0,300),me,at:lastOk})}
function syncLabel(){
  const n=OUT.length,c=`${n} change${n===1?'':'s'}`;
  $('signin').hidden=!signedOut;
  if(signedOut)st.textContent=`Signed out${n?' · '+c+' saved on this phone':''}. Sign in again to sync.`;
  else if(!online)st.textContent=`Offline · ${n?c+' saved on this phone, will sync when back online':'showing data from '+(lastOk?ago(lastOk):'this phone')}`;
  else st.textContent=n?`Syncing ${c}…`:`Live${me?' · signed in as '+me:''}`;
}
function queue(path,data){OUT=OUT.filter(o=>o.path!==path||path.startsWith('log/'));OUT.push({path,data});LS.set('ffs-outbox',OUT);cache();renderAll();flush()}
async function api(path,body){
  const r=await fetch('/api/'+path,{method:body?'POST':'GET',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined,redirect:'manual',cache:'no-store',credentials:'same-origin'});
  if(r.type==='opaqueredirect'||r.status===401||r.status===403){signedOut=true;throw new Error('signed out')}
  if(!r.ok)throw new Error((await r.json().catch(()=>({}))).error||'HTTP '+r.status);
  signedOut=false;online=true;return r.json();
}
function applyState(s){
  me=s.me?.name||me;lastOk=s.at||Date.now();
  const N={};for(const h of s.hydrants)N[h.id]={...h,...cleanH(h)};
  if(hdrag&&H[hdrag.id])N[hdrag.id]=H[hdrag.id];
  if(sel&&H[sel]&&/^h-/.test(document.activeElement?.id||''))N[sel]=H[sel];
  H=N;
  const M={};for(const g of s.guns)M[g.id]={...g,x:+g.x,y:+g.y,moved:+g.moved};
  if(drag&&G[drag.id])M[drag.id]=G[drag.id];
  if(gsel&&G[gsel]&&/^g-/.test(document.activeElement?.id||''))M[gsel]=G[gsel];
  G=M;
  LOG=s.log.map(l=>({...l,t:+l.t}));WX=(s.weather||[]).map(w=>({...w,t:+w.t}));
  overlay();if(sel&&!H[sel])sel=null;if(gsel&&!G[gsel])gsel=null;
  renderAll();cache();
}
let busy=false;
async function flush(){
  if(busy)return;busy=true;
  try{
    if(OUT.length){
      const batch=OUT.slice(0,200);
      const s=await api('sync',{ops:batch});
      OUT=OUT.slice(batch.length);LS.set('ffs-outbox',OUT);
      applyState(s);
      if(OUT.length){busy=false;return flush()}
    }else if(document.visibilityState!=='hidden'){
      applyState(await api('state'));
    }
  }catch(e){if(!signedOut&&e instanceof TypeError)online=false}
  finally{busy=false;syncLabel()}
}
addEventListener('online',()=>{online=true;flush()});addEventListener('offline',()=>{online=false;syncLabel()});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')flush()});
setInterval(flush,20000);
function saveGun(g){queue('guns/'+g.id,{name:String(g.name||''),type:String(g.type||''),x:+g.x,y:+g.y,hydrant:String(g.hydrant||''),moved:+g.moved||Date.now()})}
function saveHyd(h){queue('hydrants/'+h.id,cleanH(h))}
function addLog(o){
  const id=nid('c');
  const rec={t:Date.now(),by:me,...o};for(const k in rec)if(k!=='t')rec[k]=String(rec[k]??'');
  queue('log/'+id,rec);
}
function overlay(){
  for(const o of OUT){
    const [col,id]=o.path.split('/');
    if(col==='guns'){if(o.data===null)delete G[id];else G[id]={id,...o.data,by:me}}
    if(col==='hydrants'){if(o.data===null)delete H[id];else H[id]={id,...o.data}}
    if(col==='log'&&!LOG.some(l=>l.id===id))LOG.unshift({id,...o.data});
    if(col==='weather'&&!WX.some(w=>w.id===id))WX.unshift({id,...o.data});
  }
  LOG.sort((a,b)=>b.t-a.t);WX.sort((a,b)=>b.t-a.t);
}

/* ---------- zoom, layers, filters, csv ---------- */
// Status rings sit on Aidan's printed spigot pins, so they scale with the map.
const ringSize=()=>map.style.setProperty('--ring',Math.max(16,map.offsetWidth*0.017)+'px');
addEventListener('resize',ringSize);
const setZoom=z=>{zoom=Math.min(4,Math.max(1,z));map.style.width=zoom*100+'%';ringSize()};
$('zi').onclick=()=>setZoom(zoom+.5);$('zo').onclick=()=>setZoom(zoom-.5);
const layer=(id,cls)=>{const f=()=>document.body.classList.toggle(cls,!$(id).checked);$(id).onchange=f;f()};
layer('l-hy','nohy');layer('l-gn','nogn');
{const f=()=>document.body.classList.toggle('klj',$('l-klj').checked);$('l-klj').onchange=f;f()}
for(const i of['f-h','f-t','f-d'])$(i).addEventListener('input',renderLog);
$('csv').onclick=()=>{
  const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"',fd=$('f-d').value;
  const csv=['Date,Time,Type,Hydrant,Trail,Status,Gun,Valves on,Gun pointed,Wet bulb F,Wind mph,Wind from,Water psi,Snow quality,Notes,Checked by',...filtered().map(l=>{const d=new Date(l.t);return[localDay(l.t),d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}),l.kind,l.hydrant||hName(l.hid),H[l.hid]?.trail||'',l.status,l.gunName||gunName(l.gun),l.stage,l.aim,l.wb,l.windMph,l.windDir,l.psi,l.q,l.notes,l.by].map(q).join(',')})].join('\r\n');
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='Frost Fire snowmaking log'+(fd?' '+fd:'')+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
};

/* ---------- boot ---------- */
{const c=LS.get('ffs-cache',null);if(c){H=c.H||{};G=c.G||{};LOG=c.LOG||[];WX=c.WX||[];me=c.me||'';lastOk=c.at||0}overlay()}
renderAll();syncLabel();flush();ringSize();$('img').addEventListener('load',ringSize);
// Keep the compass current with the NWS wind every 15 minutes while the app is open.
const wxPoll=()=>{if(navigator.onLine&&document.visibilityState!=='hidden')api('weather').then(r=>{nwsCache={...r,got:Date.now()};renderWx()}).catch(()=>{})};setTimeout(wxPoll,1500);setInterval(wxPoll,900000);
// Phones: start zoomed in on the runs so pins are big enough to tap; scroll the map to pan.
if(innerWidth<=600){setZoom(2);requestAnimationFrame(()=>{const b=$('mapbox');b.scrollLeft=(b.scrollWidth-b.clientWidth)*0.45;b.scrollTop=(b.scrollHeight-b.clientHeight)*0.55})}
setInterval(()=>{renderHyd();renderCard();renderGuns();renderUp();renderWx()},60000);
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
$('img').addEventListener('error',()=>{$('nomap').hidden=false});
}
