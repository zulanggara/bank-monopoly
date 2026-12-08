/* Logika Bank Monopoli */
(function(){
"use strict";
/* ======================= render tenang =======================
   Isi yang tidak berubah tidak digambar ulang, jadi layar tidak berkedip atau melompat. */
const nativeHTML=Object.getOwnPropertyDescriptor(Element.prototype,'innerHTML');
document.querySelectorAll('.wrap [id]').forEach(el=>{
  let last=null,first=null;
  Object.defineProperty(el,'innerHTML',{configurable:true,get(){return nativeHTML.get.call(this)},set(v){
    if(v===last&&this.firstChild===first)return;
    nativeHTML.set.call(this,v);last=v;first=this.firstChild;
  }});
});
/* ======================= constants ======================= */
const APP_URL=location.origin+location.pathname;
const BANK='BANK', MAXP=6, SKEY='bm-session-v5';
const CUR={
  USD:{sym:'$',sp:'',loc:'en-US',label:'Dolar AS',def:{start:1500,salary:200,bank:20580}},
  IDR:{sym:'Rp',sp:' ',loc:'id-ID',label:'Rupiah',def:{start:15000000,salary:2000000,bank:205800000}},
  EUR:{sym:'€',sp:' ',loc:'de-DE',label:'Euro',def:{start:1500,salary:200,bank:20580}}
};
const GROUPS={coklat:'Coklat',biru_muda:'Biru muda',pink:'Merah muda',oranye:'Oranye',merah:'Merah',kuning:'Kuning',hijau:'Hijau',biru_tua:'Biru tua'};
const LIGHT_GROUPS=['biru_muda','kuning'];
const KIND={properti:'Properti',stasiun:'Stasiun',utilitas:'Utilitas'};
const TYPES={
  modal:{l:'Modal awal',hidden:true},
  gaji:{l:'Gaji',dir:'out',hint:'Bank membayar gaji. Lebih cepat lewat tombol Gaji di kartu pemain.'},
  bonus:{l:'Bonus / Dana Umum',dir:'out',hint:'Bank membayar hadiah kartu Kesempatan atau Dana Umum.'},
  pajak:{l:'Pajak / denda',dir:'in',hint:'Pemain membayar ke bank.'},
  beli:{l:'Beli aset dari bank',dir:'in',asset:true,hint:'Harga bisa diubah. Nilai aset dicatat sesuai harga di daftar.'},
  bangun:{l:'Bangun rumah/hotel',dir:'in',asset:true,fixed:true,hint:'Harus memiliki semua properti satu grup dan tidak ada yang digadai. Rumah ke-5 menjadi hotel.'},
  jual_bangunan:{l:'Jual bangunan ke bank',dir:'out',asset:true,fixed:true,hint:'Bank membayar 50% biaya bangunan. Satu rumah/hotel dilepas.'},
  gadai:{l:'Gadai aset',dir:'out',asset:true,fixed:true,hint:'Bank membayar 50% harga aset. Aset dan grupnya harus tanpa bangunan.'},
  tebus:{l:'Tebus gadai (+10%)',dir:'in',asset:true,fixed:true,hint:'Pemain membayar nilai gadai + bunga 10% ke bank.'},
  sewa:{l:'Bayar sewa aset',dir:'p2p',asset:true,hint:'Sewa dihitung otomatis dan dibayar ke pemilik aset.'},
  transfer:{l:'Transfer antarpemain',dir:'p2p',hint:'Uang berpindah antarpemain.'},
  jual_aset:{l:'Jual aset antarpemain',hidden:true},
  tukar_aset:{l:'Tukar aset',hidden:true},
  tagihan:{l:'Bayar tagihan',hidden:true},
  lelang:{l:'Menang lelang',hidden:true},
  denda_penjara:{l:'Denda keluar penjara',hidden:true},
  likuidasi:{l:'Likuidasi bangunan',hidden:true},
  bangkrut:{l:'Kebangkrutan',hidden:true},
  koreksi:{l:'Koreksi',hidden:true}
};
const ACTIVE=['menunggu_harga','menunggu_penjual','menunggu_persetujuan','menunggu_bayar'];
const NOTE_BASE=[500,100,50,20,10,5,1];

/* ======================= helpers ======================= */
const $=s=>document.querySelector(s);
const $$=(s,r)=>[...(r||document).querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const css=v=>getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const pc=p=>'var(--p'+(p?p.c:0)+')';
const gc=a=>'var(--g-'+(a.kind==='properti'?a.group:a.kind)+')';
const reduce=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
function cur(){return CUR[M?.cur]||CUR.USD}
function numStr(n,c){return Math.abs(Math.round(n)).toLocaleString((c||cur()).loc)}
function fmt(n,c){c=c||cur();return (n<0?'−':'')+c.sym+c.sp+numStr(n,c)}
function fmtS(n,c){c=c||cur();return (n>0?'+':n<0?'−':'±')+c.sym+c.sp+numStr(n,c)}
function compact(v){const a=Math.abs(v);return (v<0?'−':'')+new Intl.NumberFormat(cur().loc,{notation:'compact',maximumFractionDigits:1}).format(a)}
const refOf=id=>'TRX-'+String(id).slice(-6).toUpperCase();
const pinOk=p=>/^\d{4,6}$/.test(p);
const randPin=()=>String(Math.floor(1000+Math.random()*9000));
function toast(msg){const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toast._t);toast._t=setTimeout(()=>t.hidden=true,2800)}
/* di HP tidak memunculkan keyboard sendiri */
function focusSoft(el){if(el&&!matchMedia('(pointer:coarse)').matches)el.focus({preventScroll:true})}
function showErr(el,msg){if(!el)return;el.textContent=msg||'';el.hidden=!msg}
function getSession(){try{return JSON.parse(localStorage.getItem(SKEY)||'null')}catch(e){return null}}
function setSession(s){try{s?localStorage.setItem(SKEY,JSON.stringify(s)):localStorage.removeItem(SKEY)}catch(e){}}
const b64=buf=>btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));

/* ======================= crypto ======================= */
async function hashPin(rid,pid,pin){
  const s='bm:'+rid+':'+pid+':'+pin;
  try{const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
  catch(e){let h=2166136261;for(const ch of s){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)}return 'f'+(h>>>0).toString(16)}
}
async function bankKey(rid,pin){
  try{const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
    const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode('bm-salt:'+rid),iterations:100000,hash:'SHA-256'},base,256);return b64(bits)}catch(e){return null}
}
async function aes(k){return crypto.subtle.importKey('raw',unb64(k),'AES-GCM',false,['encrypt','decrypt'])}
async function encPin(k,pin){if(!k)return null;try{const iv=crypto.getRandomValues(new Uint8Array(12));const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},await aes(k),new TextEncoder().encode(pin));return{iv:b64(iv),ct:b64(ct)}}catch(e){return null}}
async function decPin(k,enc){if(!k||!enc)return null;try{const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(enc.iv)},await aes(k),unb64(enc.ct));return new TextDecoder().decode(pt)}catch(e){return null}}

/* ======================= asset rules ======================= */
function defaultCatalog(scale){
  const s=v=>Math.round(v*scale);
  const P=(name,group,price,build,rent)=>({name,kind:'properti',group,price:s(price),build:s(build),rent:rent.map(s)});
  const list=[
    P('Medan','coklat',60,50,[2,10,30,90,160,250]),P('Pekanbaru','coklat',60,50,[4,20,60,180,320,450]),
    P('Palembang','biru_muda',100,50,[6,30,90,270,400,550]),P('Padang','biru_muda',100,50,[6,30,90,270,400,550]),P('Lampung','biru_muda',120,50,[8,40,100,300,450,600]),
    P('Bandung','pink',140,100,[10,50,150,450,625,750]),P('Bogor','pink',140,100,[10,50,150,450,625,750]),P('Cirebon','pink',160,100,[12,60,180,500,700,900]),
    P('Semarang','oranye',180,100,[14,70,200,550,750,950]),P('Yogyakarta','oranye',180,100,[14,70,200,550,750,950]),P('Solo','oranye',200,100,[16,80,220,600,800,1000]),
    P('Surabaya','merah',220,150,[18,90,250,700,875,1050]),P('Malang','merah',220,150,[18,90,250,700,875,1050]),P('Denpasar','merah',240,150,[20,100,300,750,925,1100]),
    P('Mataram','kuning',260,150,[22,110,330,800,975,1150]),P('Makassar','kuning',260,150,[22,110,330,800,975,1150]),P('Manado','kuning',280,150,[24,120,360,850,1025,1200]),
    P('Balikpapan','hijau',300,200,[26,130,390,900,1100,1275]),P('Pontianak','hijau',300,200,[26,130,390,900,1100,1275]),P('Banjarmasin','hijau',320,200,[28,150,450,1000,1200,1400]),
    P('Jakarta Pusat','biru_tua',350,200,[35,175,500,1100,1300,1500]),P('Jakarta Selatan','biru_tua',400,200,[50,200,600,1400,1700,2000]),
    ...['Stasiun Gambir','Stasiun Pasar Senen','Stasiun Tugu','Stasiun Gubeng'].map(n=>({name:n,kind:'stasiun',group:'',price:s(200),build:0,rent:[25,50,100,200].map(s)})),
    ...['PLN (Listrik)','PDAM (Air)'].map(n=>({name:n,kind:'utilitas',group:'',price:s(150),build:0,rent:[4,10].map(s)}))
  ];
  return list.map((a,i)=>Object.assign(a,{id:'a'+String(i+1).padStart(2,'0'),order:i+1,owner:null,houses:0,mortgaged:false}));
}
function fullGroup(a,assets,owner){
  if(a.kind!=='properti')return false;
  const g=assets.filter(x=>x.kind==='properti'&&x.group===a.group);
  return g.length>0&&g.every(x=>x.owner===(owner||a.owner));
}
function rentOf(a,assets,dice){
  if(!a.owner||a.mortgaged)return 0;
  const mine=assets.filter(x=>x.owner===a.owner&&x.kind===a.kind&&!x.mortgaged);
  if(a.kind==='stasiun')return a.rent[Math.max(0,Math.min(mine.length,a.rent.length)-1)]||0;
  if(a.kind==='utilitas')return (a.rent[Math.max(0,Math.min(mine.length,a.rent.length)-1)]||0)*(dice||0);
  if(a.houses>0)return a.rent[a.houses]||0;
  const g=assets.filter(x=>x.kind==='properti'&&x.group===a.group);
  const full=g.every(x=>x.owner===a.owner&&!x.mortgaged);
  return (a.rent[0]||0)*(full?2:1);
}
const bldLabel=a=>a.kind!=='properti'?'–':a.houses===5?'Hotel':a.houses>0?a.houses+' rumah':'Tanah kosong';
const rentLabels=a=>a.kind==='properti'?['Tanah','1 rumah','2 rumah','3 rumah','4 rumah','Hotel']:a.kind==='stasiun'?['1 stasiun','2 stasiun','3 stasiun','4 stasiun']:['1 utilitas','2 utilitas'];
function ladderText(a){if(a.kind==='utilitas')return a.rent.map(v=>fmt(v)+'×dadu').join(' / ');return a.rent.map(v=>compact(v)).join(' · ')}
const mortgageVal=a=>Math.floor(a.price/2);
const bookVal=a=>a.price+(a.kind==='properti'?a.build*(a.houses||0):0);
const aName=id=>AS.find(a=>a.id===id)?.name||'Aset dihapus';

/* ======================= asset templates (lobby-level) ======================= */
const stripAsset=a=>({name:a.name,kind:a.kind,group:a.group||'',price:a.price,build:a.build||0,rent:(a.rent||[]).slice()});
const BUILTIN={id:'builtin',name:'Standar Indonesia',base:200,builtin:true,assets:defaultCatalog(1).map(stripAsset)};
let TPL=[];
const tplList=()=>[BUILTIN,...TPL.slice().sort((a,b)=>(a.name||'').localeCompare(b.name||''))];
const tplById=id=>tplList().find(t=>t.id===id)||null;
function tplAssets(t,factor){
  const s=v=>Math.max(0,Math.round(v*factor));
  return (t.assets||[]).map((a,i)=>({id:'a'+String(i+1).padStart(2,'0'),order:i+1,name:a.name,kind:a.kind,group:a.kind==='properti'?a.group:'',price:Math.max(1,s(a.price)),build:a.kind==='properti'?s(a.build):0,rent:(a.rent||[]).map(s),owner:null,houses:0,mortgaged:false}));
}
function tplSummary(t){const as=t.assets||[],n=k=>as.filter(a=>a.kind===k).length;return `${n('properti')} properti · ${n('stasiun')} stasiun · ${n('utilitas')} utilitas`}
function fillTplSelect(sel,withEmpty){
  if(!sel)return;const v=sel.options.length?sel.value:'builtin';
  sel.innerHTML=tplList().map(t=>`<option value="${esc(t.id)}">${esc(t.name)}${t.builtin?' (bawaan)':''} · ${(t.assets||[]).length} aset</option>`).join('')+(withEmpty?'<option value="">Tanpa aset (isi manual di room)</option>':'');
  sel.value=[...sel.options].some(o=>o.value===v)?v:'builtin';
}
function renderTemplates(){
  $('#tplList').innerHTML=tplList().map(t=>`<article class="rcard">
    <div class="rhead"><div style="min-width:0"><h3>${esc(t.name)}</h3><div class="muted small">${tplSummary(t)}</div></div>${t.builtin?'<span class="cur">Bawaan</span>':''}</div>
    <div class="tokens">${[...new Set((t.assets||[]).filter(a=>a.kind==='properti').map(a=>a.group))].map(g=>`<span class="tk" style="--pc:var(--g-${g})"><i></i>${GROUPS[g]||g}</span>`).join('')}</div>
    <p class="hint">Gaji acuan ${(t.base||200).toLocaleString('id-ID')} · harga ikut diskalakan ke gaji room</p>
    <div class="row"><button class="btn sm" type="button" data-tpl="open" data-id="${esc(t.id)}">${t.builtin||!isAdmin?'Lihat':'Ubah'}</button>${isAdmin?`<button class="btn sm" type="button" data-tpl="dup" data-id="${esc(t.id)}">Duplikat</button>`:''}${t.builtin||!isAdmin?'':`<button class="btn sm danger" type="button" data-tpl="del" data-id="${esc(t.id)}">Hapus</button>`}</div>
  </article>`).join('');
  fillTplSelect($('#cTpl'),true);if(!session)hintCreate();
}
/* template editor: works on a local draft, saved with one confirm */
let tplDraft=null,tplEditIdx=-1;
function openTplEditor(t,asCopy){
  tplDraft={id:asCopy?null:(t&&!t.builtin?t.id:null),ro:!isAdmin||!!(t&&t.builtin&&!asCopy),name:t?(asCopy?t.name+' (salinan)':t.name):'',base:t?.base||200,assets:(t?.assets||[]).map(stripAsset),dirty:!!asCopy};
  $('#tplEd').hidden=false;$('#tpForm').hidden=true;showErr($('#tplErr'),'');
  $('#tplEdTitle').textContent=tplDraft.ro?t.name:tplDraft.id?'Ubah template':'Template baru';
  $('#tplRO').hidden=!tplDraft.ro;$('#tplRO').textContent=isAdmin?'Bawaan · hanya bisa dilihat':'Hanya bank yang bisa mengubah template';$('#tplDupFromEd').hidden=!tplDraft.ro||!isAdmin;
  $('#tplName').value=tplDraft.name;$('#tplBase').value=tplDraft.base;
  ['#tplName','#tplBase','#tplAddAsset','#tplSave'].forEach(s=>$(s).disabled=tplDraft.ro);
  drawTplTable();$('#tplEd').scrollTop=0;
}
function drawTplTable(){
  const d=tplDraft,n=d.assets.length;
  $('#tplCount').textContent=n?n+' aset · '+tplSummary(d):'Belum ada aset';
  $('#tplTable').innerHTML=n?d.assets.map((a,i)=>`<tr><td class="num muted">${i+1}</td><td><span class="gdot" style="--gc:${gc(a)}"></span><b>${esc(a.name)}</b>${a.kind==='properti'?`<div class="muted small">${GROUPS[a.group]||''}</div>`:''}</td><td>${KIND[a.kind]}</td>
    <td class="amt num">${a.price.toLocaleString('id-ID')}</td><td class="amt num">${a.kind==='properti'?a.build.toLocaleString('id-ID'):'–'}</td><td class="rents">${a.rent.map(v=>v.toLocaleString('id-ID')).join(' · ')}${a.kind==='utilitas'?' ×dadu':''}</td>
    <td>${d.ro?'':`<div class="row" style="flex-wrap:nowrap"><button class="btn xs" type="button" data-tpa="edit" data-i="${i}">Ubah</button><button class="btn xs ghost" type="button" data-tpa="up" data-i="${i}" aria-label="Naikkan" ${i?'':'disabled'}>↑</button><button class="btn xs ghost" type="button" data-tpa="down" data-i="${i}" aria-label="Turunkan" ${i<n-1?'':'disabled'}>↓</button><button class="btn xs danger" type="button" data-tpa="del" data-i="${i}">Hapus</button></div>`}</td></tr>`).join('')
    :'<tr><td colspan="7" class="muted" style="text-align:center;padding:20px">Template masih kosong. Klik <b>+ Tambah aset</b>.</td></tr>';
}
function openTpForm(i){
  tplEditIdx=i;const a=i>=0?tplDraft.assets[i]:null;$('#tpForm').hidden=false;
  $('#tpFormTitle').textContent=a?'Ubah aset: '+a.name:'Tambah aset';fillAssetForm('tp',a);showErr($('#tpErr'),'');focusSoft($('#tpName'));
}
$('#tplNew').addEventListener('click',()=>openTplEditor(null));
$('#tplAddAsset').addEventListener('click',()=>openTpForm(-1));
$('#tpCancel').addEventListener('click',()=>{$('#tpForm').hidden=true});
$('#tpKind').addEventListener('change',()=>rentInputs($('#tpKind').value,null,'tp'));
$('#tplName').addEventListener('input',()=>{tplDraft.name=$('#tplName').value;tplDraft.dirty=true});
$('#tplBase').addEventListener('input',()=>{tplDraft.base=Math.round(+$('#tplBase').value);tplDraft.dirty=true});
$('#tpForm').addEventListener('submit',e=>{
  e.preventDefault();const cur0=tplEditIdx>=0?tplDraft.assets[tplEditIdx]:null;
  const r=readAssetForm('tp',tplDraft.assets.map(a=>a.name),cur0?.name);if(r.err)return showErr($('#tpErr'),r.err);
  if(cur0)tplDraft.assets[tplEditIdx]=r.data;else tplDraft.assets.push(r.data);
  tplDraft.dirty=true;$('#tpForm').hidden=true;drawTplTable();toast((cur0?'Aset diperbarui':'Aset ditambahkan')+' di draf. Klik Simpan template untuk menyimpan.');
});
$('#tplTable').addEventListener('click',async e=>{
  const b=e.target.closest('[data-tpa]');if(!b||b.disabled)return;const i=+b.dataset.i,as=tplDraft.assets;
  if(b.dataset.tpa==='edit')openTpForm(i);
  else if(b.dataset.tpa==='up'||b.dataset.tpa==='down'){const j=b.dataset.tpa==='up'?i-1:i+1;[as[i],as[j]]=[as[j],as[i]];tplDraft.dirty=true;drawTplTable()}
  else if(b.dataset.tpa==='del'){const ok=await confirmBox({title:'Hapus '+as[i].name+' dari draf?',rows:[['Jenis',KIND[as[i].kind]],['Harga',as[i].price.toLocaleString('id-ID')]],ok:'Hapus dari draf',danger:true});if(ok){as.splice(i,1);tplDraft.dirty=true;drawTplTable()}}
});
$('#tplSave').addEventListener('click',async()=>{
  const d=tplDraft,er=$('#tplErr'),name=$('#tplName').value.trim(),base=Math.round(+$('#tplBase').value);
  if(!name)return showErr(er,'Isi nama template.');
  if(tplList().some(t=>t.id!==d.id&&t.name.toLowerCase()===name.toLowerCase()))return showErr(er,'Nama template sudah dipakai.');
  if(!(base>0))return showErr(er,'Gaji acuan harus lebih dari 0.');
  if(!d.assets.length)return showErr(er,'Tambahkan minimal satu aset.');
  showErr(er,'');
  await confirmBox({title:d.id?'Simpan perubahan template?':'Simpan template baru?',rows:[['Nama',esc(name)],['Isi',d.assets.length+' aset · '+tplSummary(d)],['Gaji acuan',base.toLocaleString('id-ID')]],note:'Room yang sudah dibuat tidak berubah. Template dipakai untuk room baru.',ok:'Simpan template',
    run:async()=>{try{
      const data={name,base,assets:d.assets,updated:Date.now()};
      if(d.id)await db.collection('templates').doc(d.id).update(data);else{const ref=db.collection('templates').doc();await ref.set(Object.assign(data,{created:Date.now()}));d.id=ref.id}
      d.dirty=false;$('#tplEd').hidden=true;toast('Template "'+name+'" disimpan');
    }catch(x){return errMsg(x)}}});
});
$('#tplClose').addEventListener('click',async()=>{
  if(tplDraft?.dirty&&!tplDraft.ro){const ok=await confirmBox({title:'Tutup tanpa menyimpan?',rows:[['Template',esc($('#tplName').value||'Tanpa nama')]],warn:'Perubahan di draf akan hilang.',ok:'Tutup',danger:true});if(!ok)return}
  $('#tplEd').hidden=true;tplDraft=null;
});
$('#tplDupFromEd').addEventListener('click',()=>{const t=tplById('builtin');openTplEditor(t,true)});
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-tpl]');if(!b)return;const t=tplById(b.dataset.id);if(!t)return;
  if(b.dataset.tpl==='open')openTplEditor(t);
  else if(b.dataset.tpl==='dup')openTplEditor(t,true);
  else if(b.dataset.tpl==='del'){
    await confirmBox({title:'Hapus template "'+t.name+'"?',rows:[['Isi',tplSummary(t)]],note:'Room yang dibuat dari template ini tidak terpengaruh.',danger:true,ok:'Hapus template',
      run:async()=>{try{await db.collection('templates').doc(t.id).delete();if(tplDraft?.id===t.id){$('#tplEd').hidden=true;tplDraft=null}toast('Template dihapus')}catch(x){return errMsg(x)}}});
  }
});

/* ======================= global state ======================= */
let db=null, dl=null, canWrite=true;
let rooms=[], M=null, TX=[], AS=[], OF=[], AU=[], ST={}, PINS={};
let session=null, unsub=[], C=null;
let loaded={};
let selB=null, allTab='nw', bShowAll=false, pShowAll=false, bTab='pemain', pAct='sewa', view='lobby';
const charts={};
const seenTx=new Set(), seenOffer=new Map(), seenAuc=new Map(), seenSt={};
let baseTx=false, baseSt=false, deepDone=false;
let soundOn=(()=>{try{return localStorage.getItem('bm-sound')!=='0'}catch(e){return true}})();

/* ======================= compute ======================= */
function txSort(a,b){return (a.r-b.r)||(a.at-b.at)||(a.id<b.id?-1:1)}
function compute(){
  const R=M.round||0,P={},hist={},flows=[];
  M.players.forEach(p=>{P[p.id]={cash:0,asset:0,debt:0};hist[p.id]=[]});
  const txs=TX.slice().sort(txSort);let k=0;
  for(let r=0;r<=R;r++){
    const f={out:0,in:0};
    while(k<txs.length&&(txs[k].r||0)<=r){
      const t=txs[k++];
      if(t.from===BANK)f.out+=t.amount;else if(P[t.from])P[t.from].cash-=t.amount;
      if(t.to===BANK)f.in+=t.amount;else if(P[t.to])P[t.to].cash+=t.amount;
      for(const pid in (t.fx||{})){if(P[pid]){P[pid].asset+=t.fx[pid].a||0;P[pid].debt+=t.fx[pid].d||0}}
    }
    flows.push(f);
    M.players.forEach(p=>{const x=P[p.id];hist[p.id].push({cash:x.cash,asset:x.asset,debt:x.debt,nw:x.cash+x.asset-x.debt})});
  }
  const cu=M.players.map(p=>{const x=P[p.id];return{p,cash:x.cash,asset:x.asset,debt:x.debt,nw:x.cash+x.asset-x.debt}});
  const circ=cu.reduce((s,x)=>s+x.cash,0);
  const bankHist=[];for(let r=0;r<=R;r++)bankHist.push(M.bankTotal-M.players.reduce((s,p)=>s+hist[p.id][r].cash,0));
  return{R,cur:cu,hist,flows,circ,bank:M.bankTotal-circ,bankHist,asset:cu.reduce((s,x)=>s+x.asset,0),debt:cu.reduce((s,x)=>s+x.debt,0)};
}
const me=pid=>C.cur.find(x=>x.p.id===pid);
const pOf=pid=>M?.players.find(p=>p.id===pid);
const nameOf=id=>id===BANK?'Bank':(pOf(id)?.name||'Pemain dihapus');
const isOut=pid=>!!ST[pid]?.bankrupt;
const inJail=pid=>!!ST[pid]?.jail;
const activePlayers=()=>M.players.filter(p=>!isOut(p.id));
function status(x){
  if(isOut(x.p.id))return['Bangkrut','bad'];
  if(inJail(x.p.id))return['Di penjara','warn'];
  if(x.cash<(M.salary||0)*0.75)return['Saldo menipis','warn'];
  if(x.debt>0)return['Ada gadai','warn'];
  return['Aman','ok'];
}
const sortedAssets=()=>AS.slice().sort((a,b)=>(a.order||0)-(b.order||0)||a.name.localeCompare(b.name));
const salaryTx=(pid,r)=>TX.find(t=>t.type==='gaji'&&t.to===pid&&t.r===r&&!t.reversed);
const fineOf=()=>M.fine??Math.round(50*((M.salary||200)/200));
const scaleOf=()=>(M.salary||0)>0?M.salary/200:M.start/1500;
function rentEarned(aid){return TX.filter(t=>t.type==='sewa'&&t.aid===aid&&!t.reversed).reduce((s,t)=>s+t.amount,0)}
const activeAuction=()=>AU.find(a=>a.status==='buka');
const ended=()=>!!M?.ended;

/* ======================= sound ======================= */
let actx=null;
function chime(kind){
  if(!soundOn||session?.role!=='player')return;
  try{actx=actx||new (window.AudioContext||window.webkitAudioContext)();const t0=actx.currentTime;
    const notes=kind==='in'?[880,1320]:kind==='out'?[520,390]:[660,660];
    notes.forEach((f,i)=>{const o=actx.createOscillator(),g=actx.createGain();o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(0.0001,t0+i*.12);g.gain.exponentialRampToValueAtTime(0.18,t0+i*.12+.02);g.gain.exponentialRampToValueAtTime(0.0001,t0+i*.12+.25);o.connect(g).connect(actx.destination);o.start(t0+i*.12);o.stop(t0+i*.12+.3)});
  }catch(e){}
  try{navigator.vibrate&&navigator.vibrate(kind==='in'?[60,40,60]:[80])}catch(e){}
}
function syncSoundBtn(){const b=$('#pSound');b.textContent='Suara: '+(soundOn?'aktif':'mati');b.setAttribute('aria-pressed',String(soundOn))}
$('#pSound').addEventListener('click',()=>{soundOn=!soundOn;try{localStorage.setItem('bm-sound',soundOn?'1':'0')}catch(e){}syncSoundBtn();if(soundOn)chime('in')});

/* ======================= dialogs ======================= */
const dq=[],dstack=[];let dlgOpen=null;
/* priority dialogs open on top of the current one (its DOM is parked and restored intact); others queue */
function dialog(o){
  if(o.priority&&dlgOpen){
    if(dlgOpen.auto){clearTimeout(dlgOpen._t);dlgOpen=null;openDlg(o);return}
    const d=$('#dlg'),frag=document.createDocumentFragment();while(d.firstChild)frag.appendChild(d.firstChild);
    dstack.push({o:dlgOpen,frag});dlgOpen=null;openDlg(o);return;
  }
  if(o.priority){openDlg(o);return}
  dq.push(o);if(!dlgOpen)nextDialog();
}
function nextDialog(){
  const o=dq.shift();if(!o){dlgOpen=null;$('#scrim').hidden=true;return}
  if(o.valid&&!o.valid()){nextDialog();return}
  openDlg(o);
}
function openDlg(o){
  dlgOpen=o;const d=$('#dlg');
  d.innerHTML=`<h2 id="dlgTitle">${esc(o.title)}</h2>${o.html||''}${o.auto?`<div class="timer" aria-hidden="true"><i style="--dur:${o.auto}ms"></i></div>`:''}<div class="acts">${(o.actions||[{label:'Tutup',cls:'primary'}]).map((a,i)=>`<button type="button" class="btn ${a.cls||''}" data-act="${i}">${esc(a.label)}</button>`).join('')}</div>`;
  $('#scrim').hidden=false;
  d.querySelectorAll('[data-act]').forEach(b=>b.onclick=async()=>{
    const a=(o.actions||[{}])[+b.dataset.act];
    if(a.fn){$$('[data-act]',d).forEach(x=>x.disabled=true);let keep;try{keep=await a.fn(d)}catch(e){keep=false}$$('[data-act]',d).forEach(x=>x.disabled=false);if(keep===false)return}
    closeDialog();
  });
  d.querySelectorAll('input').forEach(i=>i.addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();d.querySelector('[data-act="0"]')?.click()}}));
  if(o.mount)o.mount(d);
  (matchMedia('(pointer:coarse)').matches?d:d.querySelector('input,select')||d.querySelector('[data-act]'))?.focus({preventScroll:true});
  if(o.auto)o._t=setTimeout(()=>{if(dlgOpen===o)closeDialog()},o.auto);
}
function closeDialog(){
  if(dlgOpen?._t)clearTimeout(dlgOpen._t);const o=dlgOpen;dlgOpen=null;if(o?.onClose)o.onClose();
  if(dstack.length){const s=dstack.pop(),d=$('#dlg');d.innerHTML='';d.appendChild(s.frag);dlgOpen=s.o;$$('[data-act]',d).forEach(x=>x.disabled=false);$('#scrim').hidden=false;return}
  nextDialog();
}
function closeAllDialogs(){dq.length=0;dstack.length=0;if(dlgOpen?._t)clearTimeout(dlgOpen._t);dlgOpen=null;$('#scrim').hidden=true}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&dlgOpen&&!dlgOpen.sticky)closeDialog()});
const recap=rows=>`<dl class="recap">${rows.filter(Boolean).map(([k,v])=>`<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
/* confirm with recap. With o.pin the player types a PIN; it is hashed here and handed to o.run(h) — the bank verifies it, the page never reads PIN hashes. */
function confirmBox(o){
  return new Promise(res=>{
    let done=false;const fin=v=>{if(!done){done=true;res(v)}};
    dialog({priority:true,title:o.title,sticky:!!o.pin,
      html:(o.lead?`<p>${o.lead}</p>`:'')+recap(o.rows||[])+(o.warn?`<p class="err">${esc(o.warn)}</p>`:'')+(o.note?`<p class="hint">${esc(o.note)}</p>`:'')+
        (o.pin?`<label for="cfPin">Masukkan PIN Anda untuk menyetujui<input id="cfPin" class="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="current-password" placeholder="••••"></label>`:'')+'<p class="err" id="cfErr" hidden></p>',
      actions:[{label:o.ok||'Ya, lanjutkan',cls:o.danger?'dangerfill':'primary',fn:async d=>{
        let h=null;
        if(o.pin){const v=d.querySelector('#cfPin').value.trim(),er=d.querySelector('#cfErr');
          if(!pinOk(v))return showErr(er,'PIN berisi 4–6 angka.'),false;
          h=await hashPin(M.id,session.pid,v)}
        if(o.run){showErr(d.querySelector('#cfErr'),'');const m=await o.run(h);if(m){showErr(d.querySelector('#cfErr'),m);return false}}
        fin(true);
      }},{label:'Batal',cls:'ghost',fn:()=>{fin(false)}}],
      onClose:()=>fin(false)});
  });
}
function balRow(pid,delta){if(pid===BANK){const b=C.bank;return['Kas bank',`${fmt(b)} → ${fmt(b+delta)}`]}const x=me(pid);return['Saldo '+x.p.name,`${fmt(x.cash)} → <span class="${x.cash+delta<0?'out':''}">${fmt(x.cash+delta)}</span>`]}

/* ======================= lembar & gerak ======================= */
function animateIn(el){if(!el)return;el.classList.remove('enter');void el.offsetWidth;el.classList.add('enter');clearTimeout(el._enter);el._enter=setTimeout(()=>el.classList.remove('enter'),600)}
function restoreScroll(y){requestAnimationFrame(()=>requestAnimationFrame(()=>window.scrollTo(0,y||0)))}
const openSheetsList=()=>$$('.sheet').filter(s=>!s.hidden&&!s.parentElement.closest('.wrap[hidden],[data-pane][hidden],.sheet[hidden]'));
function closeSheet(s){
  const x=s.querySelector(':scope>.phead [data-sheet-close],:scope>.phead [data-close],#pPinClose'),target=x?.dataset.sheetClose;
  if(target)$(target).click();else if(s.id==='themeSheet'||s.id==='pPin')x.click();else s.hidden=true;
}
function closeSheets(){$$('.sheet').forEach(s=>s.hidden=true)}
function syncOverlay(){
  const sheets=openSheetsList().length>0,lock=sheets||!$('#scrim').hidden;
  if($('#sheetBack').hidden===sheets)$('#sheetBack').hidden=!sheets;
  document.documentElement.classList.toggle('locked',lock);
}
new MutationObserver(syncOverlay).observe(document.body,{subtree:true,childList:false,attributes:true,attributeFilter:['hidden']});
new MutationObserver(syncOverlay).observe(document.body,{childList:true});
document.addEventListener('click',e=>{
  if(e.target.id==='sheetBack'){const s=openSheetsList().pop();if(s)closeSheet(s);return}
  const x=e.target.closest('[data-sheet-close]');if(!x)return;
  if(x.dataset.sheetClose)$(x.dataset.sheetClose).click();else x.closest('.sheet').hidden=true;
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#scrim').hidden){const s=openSheetsList().pop();if(s)closeSheet(s)}});
/* saldo bergulir ke nilai baru */
let shownCash=null,cashAnim=0;
function showCash(el,v){
  if(v===shownCash)return;
  const from=shownCash;shownCash=v;cancelAnimationFrame(cashAnim);
  if(from===null||reduce()||document.documentElement.dataset.motion==='off'){el.textContent=fmt(v);return}
  el.classList.remove('up','down');void el.offsetWidth;el.classList.add(v>from?'up':'down');
  const t0=performance.now();
  const step=t=>{const k=Math.min(1,(t-t0)/700),e=1-Math.pow(1-k,3);el.textContent=fmt(from+(v-from)*e);if(k<1)cashAnim=requestAnimationFrame(step)};
  cashAnim=requestAnimationFrame(step);
  setTimeout(()=>{if(shownCash===v)el.textContent=fmt(v)},900);
}
/* ======================= db plumbing ======================= */
/* Access model (enforced by the db rules declared at publish):
   - everything under the root: readable by viewers, writable only by admins (= the bank: page owner/editors)
   - secret/<rid>/pins/*: PIN hashes, readable and writable only by admins
   - req/<uid>: each player's private request box, writable only by that account; admins read all of them
   Players never write game data. They post requests; the open bank page validates and executes them. */
const roomDoc=rid=>db.doc('rooms/'+rid);
const col=(name,rid)=>db.collection('rooms/'+(rid||M.id)+'/'+name);
const pinDoc=(rid,id)=>db.doc('secret/'+rid+'/pins/'+id);
const TAB=Math.random().toString(36).slice(2,10);
let UID=null,isAdmin=false,myReq={items:{}},reqUnsub=null,leaseTimer=null,holding=false,procBusy=false,REQ=[],DONE=new Set(),LOCK=null;
const pendingReq=new Map();
async function boot(){
  renderTemplates();
  try{db=await window.claude?.use?.('db')}catch(e){db=null}
  try{dl=await window.claude?.use?.('downloads')}catch(e){dl=null}
  $$('[data-dl]').forEach(e=>e.hidden=!dl);
  if(!db){
    $('#dbNote').hidden=false;$('#dbNote').textContent='Data room tidak dapat dimuat. Periksa koneksi lalu muat ulang halaman.';
    $('#rooms').innerHTML='<div class="empty">Room tidak tersedia tanpa koneksi data.</div>';$('#roomCount').textContent='';$('#createPanel').hidden=true;$('#tplNew').hidden=true;return;
  }
  try{const u=await window.claude.use('user');if(u){UID=await u.id();isAdmin=await u.canEdit()}}catch(e){}
  setupBankButton();$('#lNav').hidden=!isAdmin;
  $('#createPanel').hidden=!isAdmin;$('#tplNew').hidden=!isAdmin;
  if(!UID){$('#dbNote').hidden=false;$('#dbNote').textContent='Server tidak bisa dihubungi. Periksa koneksi lalu muat ulang halaman.'}
  if(UID)reqUnsub=db.doc('req/'+UID).onSnapshot(d=>{myReq=d.exists?Object.assign({items:{}},d.data()):{items:{}}},()=>{});
  db.collection('templates').onSnapshot(snap=>{
    TPL=snap.docs.map(d=>Object.assign({id:d.id},d.data())).filter(t=>Array.isArray(t.assets));renderTemplates();
  },()=>{});
  let first=true;
  db.collection('rooms').onSnapshot(snap=>{
    rooms=snap.docs.map(d=>Object.assign({id:d.id},d.data()));
    if(session){const r=rooms.find(x=>x.id===session.rid);
      if(!r&&!snap.metadata.fromCache){toast('Room sudah dihapus oleh bank');logout();return}
      if(r){M=r;schedule()}}
    else{renderLobby();deepLink()}
    if(first&&!snap.metadata.fromCache){first=false;restoreSession()}
  },e=>{$('#dbNote').hidden=false;$('#dbNote').textContent='Gagal memuat room ('+e.code+'). Muat ulang halaman.'});
  show('lobby');
}
async function restoreSession(){
  const s=getSession();if(!s||session)return;
  const r=rooms.find(x=>x.id===s.rid);if(!r){setSession(null);return}
  if(s.role==='bank'){
    if(!isAdmin){setSession(null);return}
    try{const d=await pinDoc(r.id,'bank').get();if(d.exists&&d.data().h===s.h){enterRoom(s);return}}catch(e){}
  }else{
    const p=(r.players||[]).find(x=>x.id===s.pid);
    if(UID&&p&&p.uid===UID){enterRoom(s);return}
  }
  setSession(null);
}
function deepLink(){
  if(deepDone||session)return;const m=/^#r-([A-Za-z0-9_.~-]+)$/.exec(location.hash||'');if(!m)return;
  const r=rooms.find(x=>x.id===m[1]);if(!r)return;deepDone=true;openLogin(r.id,'player');
}
function show(v){view=v;['Lobby','Bank','Player','Table'].forEach(n=>$('#v'+n).hidden=v!==n.toLowerCase());closeSheets();animateIn($('#v'+v[0].toUpperCase()+v.slice(1)));window.scrollTo(0,0)}
function enterRoom(s){
  session=s;setSession(s);stopProcessor();
  unsub.forEach(u=>u());unsub=[];TX=[];AS=[];OF=[];AU=[];ST={};PINS={};loaded={};LOCK=null;
  seenTx.clear();seenOffer.clear();seenAuc.clear();for(const k in seenSt)delete seenSt[k];baseTx=false;baseSt=false;
  selB=null;bShowAll=false;pShowAll=false;
  M=rooms.find(r=>r.id===s.rid)||null;
  const onErr=e=>toast('Koneksi data terputus ('+e.code+'). Muat ulang halaman.');
  if(!M)roomDoc(s.rid).get().then(d=>{if(d.exists){M=Object.assign({id:d.id},d.data());schedule()}else{toast('Room tidak ditemukan');logout()}});
  const sub=(name,fn)=>unsub.push(col(name,s.rid).onSnapshot(snap=>{fn(snap);loaded[name]=true;schedule()},onErr));
  sub('tx',snap=>{TX=snap.docs.map(d=>Object.assign({id:d.id},d.data()));onTxChanges(snap)});
  sub('assets',snap=>{AS=snap.docs.map(d=>Object.assign({id:d.id},d.data()))});
  sub('offers',snap=>{OF=snap.docs.map(d=>Object.assign({id:d.id},d.data()))});
  sub('auctions',snap=>{AU=snap.docs.map(d=>Object.assign({id:d.id},d.data()))});
  sub('state',snap=>{ST={};snap.docs.forEach(d=>ST[d.id]=d.data())});
  unsub.push(db.doc('rooms/'+s.rid+'/lock/proc').onSnapshot(d=>{const was=bankOnline();LOCK=d.exists?d.data():null;if(bankOnline()!==was)schedule()},()=>{}));
  if(s.role==='bank'){
    unsub.push(db.collection('secret/'+s.rid+'/pins').onSnapshot(snap=>{PINS={};snap.docs.forEach(d=>PINS[d.id]=d.data());schedule()},onErr));
    startProcessor(s.rid);
  }else if(UID){
    unsub.push(col('done',s.rid).where('uid','==',UID).onSnapshot(snap=>{snap.docs.forEach(d=>onResult(d.data()))},()=>{}));
  }
  $('#fType').innerHTML='';
  for(const k in bScroll)delete bScroll[k];for(const k in pScroll)delete pScroll[k];shownCash=null;
  if(s.role==='bank')setBTab('pemain');else setPTab('beranda');
  show(s.role==='bank'?'bank':'player');
}
function logout(){
  stopProcessor();unsub.forEach(u=>u());unsub=[];session=null;M=null;setSession(null);
  Object.values(charts).forEach(c=>c.destroy());for(const k in charts)delete charts[k];
  closeAllDialogs();show('lobby');renderLobby();
}
$$('[data-logout]').forEach(b=>b.addEventListener('click',logout));
let rq=0;function schedule(){if(rq)return;rq=requestAnimationFrame(()=>{rq=0;render()})}
function render(){
  if(!session||!M||!loaded.tx||!loaded.assets||!loaded.state)return;
  if(session.role==='player'){const p=pOf(session.pid);if(!p||p.uid!==UID){toast(p?'Slot pemain ini dilepas oleh bank. Masuk lagi dengan PIN.':'Anda tidak lagi terdaftar di room ini');logout();return}}
  C=compute();
  if(view==='table')renderTable();
  else if(session.role==='bank'){renderBank();if(holding)processQueue()}
  else{renderPlayer();notifyPlayer()}
}
async function writeTx(doc,patches,by){
  for(const p of (patches||[]))await col('assets').doc(p.aid).update(p.patch);
  const ref=col('tx').doc();
  await ref.set(Object.assign({at:Date.now(),r:M.round||0,note:'',fx:{},by:by||'bank'},doc));
  return ref.id;
}
const errMsg=x=>x?.code==='quota_exceeded'?'Penyimpanan penuh. Hapus room lama lalu coba lagi.':x?.code==='invalid_argument'?'Akses ditolak untuk perubahan ini.':'Gagal menyimpan ('+(x?.code||'error')+'). Coba lagi.';
const lockedMsg='Permainan sudah diakhiri. Lanjutkan permainan dari tab Pengaturan untuk mencatat transaksi.';
const bankOnline=()=>!!LOCK&&Date.now()-(LOCK.beat||0)<30000;

/* ======================= player → bank requests ======================= */
let reqChain=Promise.resolve();
function writeMyReq(mut){reqChain=reqChain.then(async()=>{const items=Object.assign({},myReq.items||{});mut(items);myReq={items};await db.doc('req/'+UID).set({items})}).catch(()=>{});return reqChain}
/* posts a request and resolves with null (ok) or an error message */
async function request(op,args,h){
  if(!UID)return'Server tidak bisa dihubungi. Muat ulang halaman.';
  const id=Date.now().toString(36)+Math.random().toString(36).slice(2,7);
  const item={rid:session?.rid||args.rid,op,args:Object.assign({},args,h?{h}:{}),at:Date.now()};
  try{
    await new Promise((res,rej)=>{writeMyReq(items=>{items[id]=item}).then(res,rej)});
  }catch(e){return'Permintaan tidak bisa dikirim. Periksa koneksi lalu coba lagi.'}
  return await new Promise(res=>{
    const t=setTimeout(()=>{pendingReq.delete(id);res(bankOnline()?'Bank belum menjawab. Permintaan tetap dalam antrean.':'Meja bank sedang tidak aktif. Permintaan disimpan dan diproses saat bank membuka room.')},bankOnline()?20000:4000);
    pendingReq.set(id,r=>{clearTimeout(t);res(r.ok?null:(r.msg||'Ditolak bank.'))});
  });
}
const seenResult=new Set();
function onResult(r){
  if(!r||!r.reqId||seenResult.has(r.reqId))return;seenResult.add(r.reqId);
  const cb=pendingReq.get(r.reqId);
  if(cb){pendingReq.delete(r.reqId);cb(r)}
  else if(Date.now()-(r.at||0)<120000)toast((r.ok?'Diproses bank: ':'Ditolak bank: ')+(r.msg||r.op));
  if(myReq.items&&myReq.items[r.reqId])writeMyReq(items=>{delete items[r.reqId]});
}

/* ======================= bank: request processor ======================= */
function startProcessor(rid){
  const lockRef=db.doc('rooms/'+rid+'/lock/proc');
  const beat=async()=>{const had=holding;try{const r=await lockRef.acquire({holder:TAB,ttlMs:20000,data:{beat:Date.now()}});holding=!!r.acquired;if(holding)await lockRef.update({beat:Date.now()});if(holding!==had)schedule()}catch(e){holding=false}};
  beat();leaseTimer=setInterval(beat,8000);
  unsub.push(db.collection('req').onSnapshot(snap=>{REQ=snap.docs.map(d=>({uid:d.id,items:d.data().items||{}}));schedule()},()=>{}));
  unsub.push(col('done',rid).onSnapshot(snap=>{snap.docs.forEach(d=>DONE.add(d.id));schedule()},()=>{}));
}
function stopProcessor(){if(leaseTimer)clearInterval(leaseTimer);leaseTimer=null;holding=false;REQ=[];DONE=new Set()}
const PIN_OPS=['sewa','transfer','tukar','offer_approve','gadai','tebus','denda','pin','claim'];
const pinFails={},slotFails={};
async function processQueue(){
  if(procBusy||!holding||!M||!loaded.tx||!loaded.assets||!loaded.state||!loaded.offers||!loaded.auctions)return;
  const todo=[];
  for(const d of REQ)for(const[id,it]of Object.entries(d.items))if(/^[a-z0-9]{6,32}$/.test(id)&&it&&it.rid===M.id&&!DONE.has(d.uid+'__'+id))todo.push({uid:d.uid,id,it});
  if(!todo.length)return;
  procBusy=true;
  try{
    todo.sort((a,b)=>(a.it.at||0)-(b.it.at||0));
    for(const t of todo){
      C=compute();let res;
      try{res=await handleRequest(t.uid,t.it)}catch(e){res={ok:false,msg:'Gagal diproses ('+(e?.code||'error')+').'}}
      const key=t.uid+'__'+t.id;
      try{await col('done').doc(key).set({uid:t.uid,reqId:t.id,op:t.it.op,ok:!!res.ok,msg:res.msg||'',at:Date.now(),pid:res.pid||null})}catch(e){}
      DONE.add(key);
      await new Promise(r=>setTimeout(r,250)); // let snapshots catch up before validating the next one
    }
  }finally{procBusy=false;schedule()}
}
async function handleRequest(uid,it){
  const op=it.op,a=it.args||{};
  if(Date.now()-(it.at||0)>10*60*1000)return{ok:false,msg:'Permintaan kedaluwarsa.'};
  // claim binds this Claude account to a player slot
  if(op==='claim'){
    const p=pOf(a.pid);if(!p)return{ok:false,msg:'Pemain tidak ditemukan.'};
    if(p.uid&&p.uid!==uid)return{ok:false,msg:'Slot '+p.name+' sudah dipakai perangkat lain. Minta bank melepasnya.'};
    const other=M.players.find(x=>x.uid===uid&&x.id!==p.id);if(other)return{ok:false,msg:'Perangkat ini sudah terikat ke '+other.name+' di room ini.'};
    const f=pinFails[uid]||{n:0,until:0};if(Date.now()<f.until)return{ok:false,msg:'Terlalu banyak PIN salah. Coba lagi sebentar lagi.'};
    const sf=slotFails[p.id]||(slotFails[p.id]={n:0,until:0});if(Date.now()<sf.until)return{ok:false,msg:'Slot ini dikunci sementara karena terlalu banyak PIN salah.'};
    if(!PINS[p.id]||PINS[p.id].h!==a.h){if(++sf.n>=10){sf.until=Date.now()+300000;sf.n=0}f.n++;if(f.n>=5){f.until=Date.now()+60000;f.n=0}pinFails[uid]=f;return{ok:false,msg:'PIN salah.'}}
    pinFails[uid]={n:0,until:0};
    if(p.uid!==uid)await roomDoc(M.id).update({players:M.players.map(x=>x.id===p.id?Object.assign({},x,{uid}):x)});
    return{ok:true,msg:'Masuk sebagai '+p.name,pid:p.id};
  }
  const p=M.players.find(x=>x.uid===uid);
  if(!p)return{ok:false,msg:'Perangkat ini belum terikat ke pemain mana pun.'};
  const pid=p.id;
  if(PIN_OPS.includes(op)&&op!=='claim'){
    const f=pinFails[uid]||{n:0,until:0};if(Date.now()<f.until)return{ok:false,msg:'Terlalu banyak PIN salah. Coba lagi sebentar lagi.'};
    const need=op==='pin'?a.old:a.h;
    if(!(op==='tukar'&&!a.needPin)&&(!PINS[pid]||PINS[pid].h!==need)){f.n++;if(f.n>=5){f.until=Date.now()+60000;f.n=0}pinFails[uid]=f;return{ok:false,msg:op==='pin'?'PIN lama salah.':'PIN salah.'}}
    pinFails[uid]={n:0,until:0};
  }
  if(op==='pin'){if(typeof a.nh!=='string'||a.nh.length<16)return{ok:false,msg:'PIN baru tidak valid.'};await pinDoc(M.id,pid).set({h:a.nh,changed:true});return{ok:true,msg:'PIN diganti'}}
  if(ended())return{ok:false,msg:'Permainan sudah diakhiri.'};
  if(isOut(pid))return{ok:false,msg:'Anda sudah bangkrut.'};
  const int=v=>Number.isInteger(v)&&v>0;
  const active=id=>!!pOf(id)&&!isOut(id)&&id!==pid;
  const tradable=x=>x&&!x.houses&&!x.mortgaged&&!OF.some(o=>ACTIVE.includes(o.status)&&(o.aid===x.id||(o.give||[]).includes(x.id)||(o.take||[]).includes(x.id)));
  const now=Date.now();
  switch(op){
    case'sewa':{
      const as=AS.find(x=>x.id===a.aid);if(!as||!as.owner||as.owner===pid||as.mortgaged||isOut(as.owner))return{ok:false,msg:'Aset tidak bisa ditagih sewanya.'};
      const dice=as.kind==='utilitas'?+a.dice:0;if(as.kind==='utilitas'&&!(Number.isInteger(dice)&&dice>=2&&dice<=12))return{ok:false,msg:'Total dadu harus 2–12.'};
      const amt=rentOf(as,AS,dice);if(amt!==a.amount)return{ok:false,msg:'Sewa berubah menjadi '+fmt(amt)+'. Ulangi.'};
      if(!(amt>0))return{ok:false,msg:'Sewa aset ini 0.'};if(me(pid).cash<amt)return{ok:false,msg:'Saldo tidak cukup.'};
      await writeTx({type:'sewa',from:pid,to:as.owner,amount:amt,aid:as.id,note:'Sewa '+as.name+(dice?' (dadu '+dice+')':'')},[],pid);return{ok:true,msg:'Sewa '+fmt(amt)+' dibayar'};
    }
    case'transfer':{
      if(!active(a.to))return{ok:false,msg:'Penerima tidak valid.'};if(!int(a.amount))return{ok:false,msg:'Jumlah tidak valid.'};
      if(me(pid).cash<a.amount)return{ok:false,msg:'Saldo tidak cukup.'};
      await writeTx({type:'transfer',from:pid,to:a.to,amount:a.amount,note:String(a.note||'').slice(0,60)},[],pid);return{ok:true,msg:'Transfer '+fmt(a.amount)+' terkirim'};
    }
    case'tagih':{
      if(!active(a.to))return{ok:false,msg:'Pemain tujuan tidak valid.'};if(!int(a.amount))return{ok:false,msg:'Jumlah tidak valid.'};
      await col('offers').doc().set({kind:'tagih',seller:pid,buyer:a.to,amount:a.amount,note:String(a.note||'').slice(0,60),status:'menunggu_bayar',at:now,upd:now,lastBy:pid});return{ok:true,msg:'Tagihan dikirim'};
    }
    case'jual':{
      const as=AS.find(x=>x.id===a.aid);if(!as||as.owner!==pid||!tradable(as))return{ok:false,msg:'Aset tidak bisa dijual.'};if(!active(a.to))return{ok:false,msg:'Pemain tujuan tidak valid.'};
      await col('offers').doc().set({kind:'jual',aid:as.id,seller:pid,buyer:a.to,status:'menunggu_harga',price:null,at:now,upd:now,lastBy:pid});return{ok:true,msg:'Penawaran dikirim'};
    }
    case'tukar':{
      if(!active(a.to))return{ok:false,msg:'Pemain tujuan tidak valid.'};
      const give=Array.isArray(a.give)?a.give:[],take=Array.isArray(a.take)?a.take:[],cash=Number.isInteger(a.cash)?a.cash:NaN;
      if(!give.length&&!take.length)return{ok:false,msg:'Pilih minimal satu aset.'};if(Number.isNaN(cash))return{ok:false,msg:'Jumlah uang tidak valid.'};
      if(give.some(i=>{const x=AS.find(z=>z.id===i);return!x||x.owner!==pid||!tradable(x)})||take.some(i=>{const x=AS.find(z=>z.id===i);return!x||x.owner!==a.to||!tradable(x)}))return{ok:false,msg:'Ada aset yang tidak bisa ditukar.'};
      if(a.needPin!==(cash<0||give.length>0))return{ok:false,msg:'Permintaan tidak valid.'};
      if(cash<0&&me(pid).cash<-cash)return{ok:false,msg:'Saldo tidak cukup.'};
      await col('offers').doc().set({kind:'tukar',seller:pid,buyer:a.to,give,take,cash,status:'menunggu_persetujuan',at:now,upd:now,lastBy:pid});return{ok:true,msg:'Ajakan tukar dikirim'};
    }
    case'offer_price':{
      const o=OF.find(x=>x.id===a.oid);if(!o||kindOf(o)!=='jual'||o.status!=='menunggu_harga'||o.buyer!==pid)return{ok:false,msg:'Penawaran sudah berubah.'};
      if(!int(a.price))return{ok:false,msg:'Harga tidak valid.'};if(me(pid).cash<a.price)return{ok:false,msg:'Saldo tidak cukup.'};
      await col('offers').doc(o.id).update({price:a.price,status:'menunggu_penjual',upd:now,lastBy:pid});return{ok:true,msg:'Harga dikirim'};
    }
    case'offer_approve':{
      const o=OF.find(x=>x.id===a.oid);if(!o||!needsAction(o,pid))return{ok:false,msg:'Penawaran sudah berubah.'};
      const k=kindOf(o);let m;
      if(k==='jual'&&o.status==='menunggu_penjual')m=await approveSale(o.id,pid);
      else if(k==='tukar')m=await approveSwap(o.id,pid);
      else if(k==='tagih')m=await payBill(o.id,pid);
      else return{ok:false,msg:'Aksi tidak sesuai.'};
      return m?{ok:false,msg:m}:{ok:true,msg:'Selesai'};
    }
    case'offer_reject':{const o=OF.find(x=>x.id===a.oid);if(!o||!needsAction(o,pid))return{ok:false,msg:'Penawaran sudah berubah.'};await col('offers').doc(o.id).update({status:'ditolak',upd:now,lastBy:pid});return{ok:true,msg:'Ditolak'}}
    case'offer_cancel':{const o=OF.find(x=>x.id===a.oid);if(!o||o.seller!==pid||!ACTIVE.includes(o.status))return{ok:false,msg:'Penawaran tidak bisa dibatalkan.'};await col('offers').doc(o.id).update({status:'dibatalkan',upd:now,lastBy:pid});return{ok:true,msg:'Dibatalkan'}}
    case'bid':{
      const au=AU.find(x=>x.id===a.auid);if(!au||au.status!=='buka')return{ok:false,msg:'Lelang sudah ditutup.'};
      const top=bidsOf(au)[0],mn=top?top.v+stepOf():au.min;if(!int(a.v)||a.v<mn)return{ok:false,msg:'Tawaran minimal '+fmt(mn)+'.'};
      if(me(pid).cash<a.v)return{ok:false,msg:'Saldo tidak cukup.'};
      await col('auctions').doc(au.id).update({bids:{[pid]:{v:a.v,at:now}}});return{ok:true,msg:'Tawaran '+fmt(a.v)+' tercatat'};
    }
    case'gadai':case'tebus':{
      const as=AS.find(x=>x.id===a.aid);if(!as||as.owner!==pid)return{ok:false,msg:'Aset bukan milik Anda.'};
      const plan=planBank(op,pid,{amount:autoAmount(op,as),aid:as.id});if(plan.err)return{ok:false,msg:plan.err};
      await writeTx(plan.doc,plan.patches,pid);return{ok:true,msg:(op==='gadai'?'Digadai: ':'Ditebus: ')+as.name};
    }
    case'denda':{
      if(!inJail(pid))return{ok:false,msg:'Anda tidak sedang di penjara.'};const fine=fineOf();if(me(pid).cash<fine)return{ok:false,msg:'Saldo tidak cukup.'};
      await writeTx({type:'denda_penjara',from:pid,to:BANK,amount:fine,note:'Keluar penjara'},[],pid);await col('state').doc(pid).set(Object.assign({},ST[pid]||{},{jail:false}));return{ok:true,msg:'Bebas dari penjara'};
    }
  }
  return{ok:false,msg:'Permintaan tidak dikenal.'};
}

/* ======================= lobby & login ======================= */
function renderLobby(){
  if(session)return;
  const list=rooms.slice().sort((a,b)=>(b.created||0)-(a.created||0));
  $('#roomCount').textContent=list.length?list.length+' room':'';
  $('#rooms').innerHTML=list.length?list.map(r=>{const k=CUR[r.cur]||CUR.USD,mine=UID&&(r.players||[]).find(p=>p.uid===UID);return `<article class="rcard">
    <div class="rhead"><div style="min-width:0"><h3>${esc(r.name)}</h3><div class="muted small">Putaran ${r.round||0}${r.ended?' · selesai':''}${r.sample?' · data contoh':''}</div></div><span class="cur">${k.sym} ${esc(r.cur)}</span></div>
    <div class="tokens">${(r.players||[]).map(p=>`<span class="tk" style="--pc:${pc(p)}"><i></i>${esc(p.name)}${p.uid&&p.uid===UID?' (Anda)':''}</span>`).join('')}</div>
    <div class="row"><button class="btn primary sm" type="button" data-login="player" data-rid="${esc(r.id)}">${mine?'Lanjut sebagai '+esc(mine.name):'Masuk sebagai pemain'}</button>${isAdmin?`<button class="btn sm" type="button" data-login="bank" data-rid="${esc(r.id)}">Masuk sebagai bank</button>`:''}</div>
  </article>`}).join(''):`<div class="empty">Belum ada room.${isAdmin?' Buat room pertama di panel <b>Buat room baru</b>.':' Tunggu bank membuat room.'}</div>`;
}
const fails={};
function openLogin(rid,role){
  const r=rooms.find(x=>x.id===rid);if(!r)return;
  if(role==='bank'&&!isAdmin)return toast('Meja bank hanya untuk game master.');
  if(role==='player'){
    const mine=UID&&(r.players||[]).find(p=>p.uid===UID);
    if(mine){enterRoom({rid:r.id,role:'player',pid:mine.id});return}
    if(!UID)return toast('Server tidak bisa dihubungi. Muat ulang halaman.');
  }
  const free=(r.players||[]).filter(p=>!p.uid);
  dialog({title:role==='bank'?'Masuk sebagai bank':'Masuk sebagai pemain',
    html:`<p class="muted small">${esc(r.name)}</p>
      ${role==='player'?(free.length?`<label for="lgP">Nama pemain<select id="lgP">${free.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label><p class="hint">Setelah masuk, slot ini terikat ke HP/browser ini. Perangkat lain tidak bisa memakainya walaupun tahu PIN-nya.</p>`:'<p class="err">Semua slot pemain sudah terikat ke perangkat lain. Minta bank melepas slot Anda di tab PIN & akses.</p>'):''}
      <label for="lgPin">PIN<input id="lgPin" class="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="current-password" placeholder="••••"></label>
      <p class="err" id="lgErr" hidden></p>`,
    actions:[{label:'Masuk',cls:'primary',fn:async d=>{
      const pin=d.querySelector('#lgPin').value.trim(),err=d.querySelector('#lgErr');
      const pid=role==='bank'?'bank':d.querySelector('#lgP')?.value;
      if(!pid)return showErr(err,'Tidak ada slot pemain yang tersedia.'),false;
      const key=r.id+':'+pid,f=fails[key]||{n:0,until:0};
      if(Date.now()<f.until)return showErr(err,'Terlalu banyak percobaan. Coba lagi dalam '+Math.ceil((f.until-Date.now())/1000)+' detik.'),false;
      if(!pinOk(pin))return showErr(err,'PIN berisi 4–6 angka.'),false;
      const h=await hashPin(r.id,pid,pin);
      if(role==='bank'){
        let ok=false;try{const doc=await pinDoc(r.id,'bank').get();ok=doc.exists&&doc.data().h===h}catch(x){return showErr(err,'Gagal memeriksa PIN. Coba lagi.'),false}
        if(!ok){f.n++;if(f.n>=5){f.until=Date.now()+30000;f.n=0}fails[key]=f;return showErr(err,'PIN salah.'),false}
        fails[key]={n:0,until:0};
        enterRoom({rid:r.id,role,pid:null,h,k:await bankKey(r.id,pin)});return;
      }
      showErr(err,'Menunggu verifikasi dari meja bank…');
      try{const ld=await db.doc('rooms/'+r.id+'/lock/proc').get();LOCK=ld.exists?ld.data():null}catch(x){LOCK=null}
      const tmp=col('done',r.id).where('uid','==',UID).onSnapshot(snap=>snap.docs.forEach(x=>onResult(x.data())),()=>{});
      const saved=session;session={rid:r.id,role:'pending',pid};M=r;
      const m=await request('claim',{pid,rid:r.id},h);
      session=saved;if(!saved)M=null;tmp();
      if(m){if(m==='PIN salah.'){f.n++;if(f.n>=5){f.until=Date.now()+30000;f.n=0}fails[key]=f}return showErr(err,m),false}
      fails[key]={n:0,until:0};
      // wait until the binding is visible in the room snapshot
      for(let i=0;i<20&&!(rooms.find(x=>x.id===r.id)?.players||[]).some(p=>p.id===pid&&p.uid===UID);i++)await new Promise(z=>setTimeout(z,250));
      enterRoom({rid:r.id,role:'player',pid});
    }},{label:'Batal',cls:'ghost'}]});
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-login]');if(b)openLogin(b.dataset.rid,b.dataset.login)});


/* ---------- currency picker & player editor ---------- */
function curPicker(el,name,value,onChange){
  el.innerHTML=Object.entries(CUR).map(([k,c])=>`<label for="${name}-${k}"><input type="radio" id="${name}-${k}" name="${name}" value="${k}" ${k===value?'checked':''}><span><b>${c.sym}</b> ${k}<small>${c.label}</small></span></label>`).join('');
  el.onchange=()=>onChange&&onChange(pickedCur(el));
}
const pickedCur=el=>el.querySelector('input:checked')?.value||'USD';
function editor(el,rows,o){
  function draw(){
    el.innerHTML=rows.map((r,i)=>`<div class="prow-ed ${o.pins?'':'nopin'}" style="--pc:var(--p${r.c})"><span class="dot" aria-hidden="true"></span>
      <input type="text" data-i="${i}" data-f="name" id="${o.prefix}-n${i}" maxlength="20" value="${esc(r.name)}" placeholder="Nama pemain ${i+1}" aria-label="Nama pemain ${i+1}">
      ${o.pins?`<input type="text" class="pin" data-i="${i}" data-f="pin" id="${o.prefix}-p${i}" inputmode="numeric" maxlength="6" autocomplete="off" value="${esc(r.pin||'')}" placeholder="PIN" aria-label="PIN awal pemain ${i+1}">`:''}
      <button class="xbtn" type="button" data-x="${i}" aria-label="Hapus pemain ${i+1}" ${rows.length<=2||r.locked?'disabled':''} title="${r.locked?'Sudah bertransaksi':'Hapus'}">×</button>
      ${!r.id&&o.newNote?`<span class="note2">${o.newNote}</span>`:''}</div>`).join('');
    o.addBtn.disabled=rows.length>=MAXP;
  }
  el.oninput=e=>{const i=e.target.dataset.i;if(i!=null)rows[i][e.target.dataset.f]=e.target.value};
  el.onclick=e=>{const x=e.target.closest('[data-x]');if(!x||x.disabled)return;rows.splice(+x.dataset.x,1);draw()};
  o.addBtn.onclick=()=>{if(rows.length>=MAXP)return;const used=rows.map(r=>r.c);let c=0;while(used.includes(c))c++;rows.push({name:'',pin:'',c});draw();focusSoft(el.querySelector(`[data-i="${rows.length-1}"]`))};
  draw();
  return{rows,draw,validate(){
    const names=rows.map(r=>r.name.trim());
    if(rows.length<2)return'Minimal 2 pemain.';
    if(names.some(n=>!n))return'Isi nama untuk semua pemain, atau hapus baris yang kosong.';
    const low=names.map(n=>n.toLowerCase());if(new Set(low).size!==low.length)return'Nama pemain tidak boleh sama.';
    if(o.pins)for(const r of rows)if(!pinOk((r.pin||'').trim()))return'PIN '+(r.name.trim()||'pemain')+' harus 4–6 angka.';
    return null}};
}

/* ---------- create room ---------- */
let cEd,cDirty=false;
function setDefaults(k){const d=CUR[k].def;$('#cStart').value=d.start;$('#cSalary').value=d.salary;$('#cBank').value=d.bank}
function createFactor(t){const salary=Math.round(+$('#cSalary').value)||0;return t&&$('#cScale').checked&&salary>0?salary/(t.base||200):1}
function hintCreate(){
  const k=CUR[pickedCur($('#cCur'))],t=tplById($('#cTpl').value),f=createFactor(t);
  $('#cScaleLbl').textContent=t?'Sesuaikan harga aset dengan gaji (acuan '+fmt(t.base||200,k)+' → ×'+(f).toLocaleString('id-ID',{maximumFractionDigits:4})+')':'Sesuaikan harga aset dengan gaji';
  $('#cScale').disabled=!t;
  const s=t?tplAssets(t,f):[],ex=s[0];
  $('#cHint').textContent='Tampilan uang: modal '+fmt(+$('#cStart').value||0,k)+', gaji '+fmt(+$('#cSalary').value||0,k)+' per putaran.'+(t?' Template "'+t.name+'": '+s.length+' aset'+(ex?', contoh '+ex.name+' '+fmt(ex.price,k):'')+'.':' Room dimulai tanpa aset.');
}
function initCreate(){
  curPicker($('#cCur'),'ccur','USD',k=>{if(!cDirty)setDefaults(k);hintCreate()});
  setDefaults('USD');cDirty=false;$('#cName').value='';$('#cBankPin').value='';
  ['#cStart','#cSalary','#cBank'].forEach(s=>$(s).oninput=()=>{cDirty=true;hintCreate()});
  $('#cTpl').onchange=hintCreate;$('#cScale').onchange=hintCreate;fillTplSelect($('#cTpl'),true);
  cEd=editor($('#cPlayers'),[0,1,2,3].map(c=>({name:'',pin:'',c})),{prefix:'c',addBtn:$('#cAdd'),pins:true});
  hintCreate();
}
$('#cRand').addEventListener('click',()=>{cEd.rows.forEach(r=>{if(!pinOk((r.pin||'').trim()))r.pin=randPin()});cEd.draw()});
$('#createForm').addEventListener('submit',async e=>{
  e.preventDefault();const er=$('#cErr'),btn=$('#cSubmit');
  const ck=pickedCur($('#cCur')),k=CUR[ck],start=Math.round(+$('#cStart').value),salary=Math.round(+$('#cSalary').value),bank=Math.round(+$('#cBank').value),bpin=$('#cBankPin').value.trim();
  let msg=cEd.validate();
  if(!msg&&!(start>0))msg='Modal awal harus lebih dari 0.';
  if(!msg&&!(salary>=0))msg='Gaji per putaran tidak boleh negatif.';
  if(!msg&&!(bank>=start*cEd.rows.length))msg='Total uang bank minimal '+fmt(start*cEd.rows.length,k)+' agar cukup untuk modal semua pemain.';
  if(!msg&&!pinOk(bpin))msg='PIN bank harus 4–6 angka.';
  if(msg)return showErr(er,msg);showErr(er,'');
  const name=$('#cName').value.trim()||'Room '+(rooms.length+1);
  const tpl=tplById($('#cTpl').value),factor=createFactor(tpl),cat=tpl?tplAssets(tpl,factor):[];
  const ok=await new Promise(res=>{let d=false;dialog({priority:true,title:'Buat room ini?',html:recap([['Nama room',esc(name)],['Mata uang',k.sym+' '+ck],['Modal awal',fmt(start,k)+' × '+cEd.rows.length+' pemain'],['Gaji per putaran',fmt(salary,k)],['Total uang bank',fmt(bank,k)],['Pemain',esc(cEd.rows.map(r=>r.name.trim()).join(', '))],['Template aset',tpl?esc(tpl.name)+' · '+cat.length+' aset'+(factor!==1?' · harga ×'+factor.toLocaleString('id-ID',{maximumFractionDigits:4}):''):'Kosong']]),actions:[{label:'Ya, buat room',cls:'primary',fn:()=>{d=true;res(true)}},{label:'Batal',cls:'ghost',fn:()=>{d=true;res(false)}}],onClose:()=>{if(!d)res(false)}})});
  if(!ok)return;
  btn.disabled=true;btn.textContent='Membuat room…';
  try{
    const rid=db.collection('rooms').doc().id;
    const players=cEd.rows.map((r,i)=>({id:'p'+(i+1),name:r.name.trim(),c:r.c}));
    const scale=salary>0?salary/200:start/1500,key=await bankKey(rid,bpin);
    await roomDoc(rid).set({name,cur:ck,start,salary,bankTotal:bank,round:0,pseq:players.length,players,fine:Math.round(50*scale),created:Date.now()});
    const writes=[pinDoc(rid,'bank').set({h:await hashPin(rid,'bank',bpin)})];
    for(let i=0;i<players.length;i++){const pin=cEd.rows[i].pin.trim();writes.push(pinDoc(rid,players[i].id).set({h:await hashPin(rid,players[i].id,pin),enc:await encPin(key,pin),changed:false}))}
    players.forEach(p=>writes.push(col('tx',rid).doc().set({at:Date.now(),r:0,type:'modal',from:BANK,to:p.id,amount:start,note:'Modal awal',fx:{},by:'bank'})));
    await Promise.all(writes);
    for(let i=0;i<cat.length;i+=7)await Promise.all(cat.slice(i,i+7).map(({id,...a})=>col('assets',rid).doc(id).set(Object.assign(a,{template:tpl?.name||''}))));
    const h=await hashPin(rid,'bank',bpin);initCreate();
    toast('Room "'+name+'" dibuat');enterRoom({rid,role:'bank',pid:null,h,k:key});
  }catch(x){showErr(er,errMsg(x))}
  finally{btn.disabled=false;btn.textContent='Buat room'}
});

/* ======================= notifications (player) ======================= */
function onTxChanges(snap){
  if(!baseTx){snap.docs.forEach(d=>seenTx.add(d.id));baseTx=true;return}
  for(const ch of snap.docChanges()){
    if(ch.type!=='added'||seenTx.has(ch.doc.id))continue;
    seenTx.add(ch.doc.id);if(!M||!session)continue;
    const t=Object.assign({id:ch.doc.id},ch.doc.data());
    if(session.role==='player'){
      const pid=session.pid;if(t.by===pid||(t.to!==pid&&t.from!==pid))continue;
      const credit=t.to===pid,other=credit?t.from:t.to;
      if(!t.amount&&t.type!=='tukar_aset')continue;
      chime(credit?'in':'out');
      dialog({title:credit?'Uang masuk':'Uang keluar',auto:4500,
        html:`<div class="amount num ${credit?'in':'out'}">${credit?'+':'−'}${esc(fmt(t.amount))}</div>
        <p>${esc(TYPES[t.type]?.l||t.type)} ${credit?'dari':'ke'} <b>${esc(nameOf(other))}</b>${t.note?' · '+esc(t.note):''}</p>
        <p class="muted small num">${refOf(t.id)} · putaran ${t.r}</p>`,actions:[{label:'Oke',cls:'primary'}]});
    }else if(t.by&&t.by!=='bank'){toast(nameOf(t.by)+': '+(TYPES[t.type]?.l||t.type)+' '+fmt(t.amount))}
  }
}
const needsAction=(o,pid)=>(o.status==='menunggu_harga'&&o.buyer===pid)||(o.status==='menunggu_penjual'&&o.seller===pid)||(o.status==='menunggu_persetujuan'&&o.buyer===pid)||(o.status==='menunggu_bayar'&&o.buyer===pid);
function notifyPlayer(){
  const pid=session.pid;
  if(loaded.offers){
    const first=seenOffer.size===0&&!notifyPlayer._of;notifyPlayer._of=true;
    for(const o of OF){
      if(seenOffer.get(o.id)===o.status)continue;seenOffer.set(o.id,o.status);
      if(o.buyer!==pid&&o.seller!==pid)continue;
      if(needsAction(o,pid)){chime('ping');openOfferAction(o.id)}
      else if(!first&&(o.status==='ditolak'||o.status==='dibatalkan')&&o.lastBy!==pid){
        dialog({title:o.status==='ditolak'?'Ditolak':'Dibatalkan',auto:4000,html:`<p><b>${esc(nameOf(o.lastBy))}</b> ${o.status==='ditolak'?'menolak':'membatalkan'} ${esc(offerTitle(o).toLowerCase())}.</p>`,actions:[{label:'Oke',cls:'primary'}]});
      }
    }
  }
  if(loaded.auctions){
    for(const a of AU){
      const prev=seenAuc.get(a.id);if(prev===a.status)continue;seenAuc.set(a.id,a.status);
      if(a.status==='buka'&&!isOut(pid)&&!ended()){chime('ping');openBid(a.id)}
      else if(prev==='buka'&&a.status==='selesai')dialog({title:'Lelang selesai',auto:4500,html:`<p><b>${esc(aName(a.aid))}</b> dimenangkan ${esc(nameOf(a.winner))} seharga <b class="num">${esc(fmt(a.price))}</b>.</p>`,actions:[{label:'Oke',cls:'primary'}]});
      else if(prev==='buka'&&a.status==='batal')dialog({title:'Lelang dibatalkan',auto:3500,html:`<p>Lelang ${esc(aName(a.aid))} dibatalkan oleh bank.</p>`,actions:[{label:'Oke',cls:'primary'}]});
    }
  }
  const s=ST[pid]||{},prev=seenSt[pid];seenSt[pid]={jail:!!s.jail,bankrupt:!!s.bankrupt};
  if(prev){
    if(!prev.jail&&s.jail){chime('out');dialog({title:'Anda masuk penjara',auto:5000,html:`<p>Bank menandai Anda di penjara. Anda tidak menerima gaji sampai bebas. Bayar denda <b class="num">${esc(fmt(fineOf()))}</b> untuk keluar.</p>`,actions:[{label:'Oke',cls:'primary'}]})}
    if(prev.jail&&!s.jail)dialog({title:'Anda bebas dari penjara',auto:3500,html:'<p>Status penjara Anda sudah dicabut.</p>',actions:[{label:'Oke',cls:'primary'}]});
    if(!prev.bankrupt&&s.bankrupt)dialog({title:'Anda dinyatakan bangkrut',html:'<p>Bank menyatakan Anda bangkrut. Saldo dan aset Anda sudah dialihkan.</p>',actions:[{label:'Mengerti',cls:'primary'}]});
  }
}

/* ======================= offers (jual / tukar / tagih) ======================= */
const kindOf=o=>o.kind||'jual';
function offerTitle(o){const k=kindOf(o);if(k==='tagih')return'Tagihan '+fmt(o.amount);if(k==='tukar')return'Tukar aset';return'Penjualan '+aName(o.aid)}
function offerBody(o){
  const k=kindOf(o);
  if(k==='tagih')return `${whoHtml(o.seller)} menagih ${whoHtml(o.buyer)} · <span class="num">${esc(fmt(o.amount))}</span>${o.note?' · '+esc(o.note):''}`;
  if(k==='tukar'){const cash=o.cash||0;return `${whoHtml(o.seller)} memberi ${esc((o.give||[]).map(aName).join(', ')||'–')} · meminta ${esc((o.take||[]).map(aName).join(', ')||'–')}${cash?` · ${cash>0?esc(nameOf(o.buyer))+' membayar':esc(nameOf(o.seller))+' membayar'} <span class="num">${esc(fmt(Math.abs(cash)))}</span>`:''}`}
  return `${whoHtml(o.seller)} → ${whoHtml(o.buyer)}${o.price?` · <span class="num">${esc(fmt(o.price))}</span>`:''}`;
}
const stLabel={menunggu_harga:'Menunggu harga pembeli',menunggu_penjual:'Menunggu persetujuan penjual',menunggu_persetujuan:'Menunggu persetujuan',menunggu_bayar:'Menunggu pembayaran',selesai:'Selesai',ditolak:'Ditolak',dibatalkan:'Dibatalkan'};
function offerCard(o,viewer){
  const need=viewer&&needsAction(o,viewer),active=ACTIVE.includes(o.status);
  let acts='';
  if(need)acts=`<button class="btn primary sm" type="button" data-offer="${o.id}" data-do="open">Tindak lanjuti</button>`;
  if(viewer&&active&&o.seller===viewer&&!need)acts+=`<button class="btn danger sm" type="button" data-offer="${o.id}" data-do="cancel">Batalkan</button>`;
  return `<div class="offer ${need?'need':''}"><div class="meta"><b>${esc(offerTitle(o))}</b><span class="chip ${o.status==='selesai'?'ok':active?'warn':'bad'}">${stLabel[o.status]||esc(o.status)}</span></div><div class="small">${offerBody(o)}</div>${acts?`<div class="row">${acts}</div>`:''}</div>`;
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-offer]');if(!b)return;
  const o=OF.find(x=>x.id===b.dataset.offer);if(!o)return;
  if(b.dataset.do==='open')openOfferAction(o.id);
  else if(b.dataset.do==='cancel'){
    const ok=await confirmBox({title:'Batalkan '+offerTitle(o).toLowerCase()+'?',rows:[['Pihak',offerBody(o)]],ok:'Ya, batalkan',danger:true});
    if(ok){const m=await request('offer_cancel',{oid:o.id});toast(m||'Dibatalkan')}
  }
});
const stillNeeds=id=>()=>{const o=OF.find(x=>x.id===id);return !!o&&needsAction(o,session.pid)};
function openOfferAction(id){
  const o=OF.find(x=>x.id===id);if(!o||!needsAction(o,session.pid))return;
  if(dlgOpen?.offerId===id||dq.some(d=>d.offerId===id))return;
  const k=kindOf(o),x=me(session.pid),reject=async()=>{const m=await request('offer_reject',{oid:id});toast(m||'Ditolak')};
  if(k==='jual'&&o.status==='menunggu_harga'){
    const a=AS.find(z=>z.id===o.aid);if(!a)return;
    dialog({offerId:id,title:'Tawaran aset untuk Anda',valid:stillNeeds(id),
      html:`<p><b>${esc(nameOf(o.seller))}</b> ingin menjual <b>${esc(a.name)}</b> (${KIND[a.kind]}${a.kind==='properti'?' · '+GROUPS[a.group]:''}) kepada Anda.</p>
        ${recap([['Harga di daftar',fmt(a.price)],['Sewa dasar',a.kind==='utilitas'?fmt(a.rent[0])+'×dadu':fmt(a.rent[0])],['Saldo Anda',fmt(x.cash)]])}
        <label for="byAmt">Harga yang ingin Anda bayar (${esc(cur().sym)})<input id="byAmt" class="num" type="number" min="1" step="1" value="${a.price}"></label><p class="err" id="byErr" hidden></p>`,
      actions:[{label:'Lanjut',cls:'primary',fn:async d=>{
        const v=Math.round(+d.querySelector('#byAmt').value),er=d.querySelector('#byErr');C=compute();
        if(!(v>0))return showErr(er,'Isi harga lebih dari 0.'),false;
        if(v>me(session.pid).cash)return showErr(er,'Saldo Anda '+fmt(me(session.pid).cash)+', tidak cukup.'),false;
        const ok=await confirmBox({title:'Kirim harga tawaran?',rows:[['Aset',esc(a.name)],['Penjual',esc(nameOf(o.seller))],['Harga',`<span class="num">${fmt(v)}</span>`],balRow(session.pid,-v)],note:'Uang baru berpindah setelah penjual menyetujui.',ok:'Kirim harga',run:async()=>{const m=await request('offer_price',{oid:id,price:v});if(!m)toast('Harga '+fmt(v)+' dikirim ke '+nameOf(o.seller));return m}});
        if(!ok)return false;
      }},{label:'Tolak',cls:'danger',fn:reject},{label:'Nanti',cls:'ghost'}]});
  }else if(k==='jual'&&o.status==='menunggu_penjual'){
    const a=AS.find(z=>z.id===o.aid);if(!a)return;
    dialog({offerId:id,title:'Harga tawaran masuk',valid:stillNeeds(id),
      html:`<p><b>${esc(nameOf(o.buyer))}</b> menawar <b>${esc(a.name)}</b>:</p><div class="amount num">${esc(fmt(o.price))}</div>${recap([['Harga di daftar',fmt(a.price)],balRow(session.pid,o.price),['Aset pindah ke',esc(nameOf(o.buyer))]])}<p class="err" id="slErr" hidden></p>`,
      actions:[{label:'Setujui & jual',cls:'primary',fn:async d=>{
        const ok=await confirmBox({title:'Setujui penjualan?',rows:[['Aset',esc(a.name)],['Pembeli',esc(nameOf(o.buyer))],['Harga',`<span class="num">${fmt(o.price)}</span>`],balRow(session.pid,o.price)],pin:true,ok:'Jual sekarang',run:async h=>{const m=await request('offer_approve',{oid:id},h);if(!m)toast(a.name+' terjual');return m}});
        if(!ok)return false;
      }},{label:'Tolak',cls:'danger',fn:reject},{label:'Nanti',cls:'ghost'}]});
  }else if(k==='tukar'){
    const cash=o.cash||0;
    dialog({offerId:id,title:'Ajakan tukar aset',valid:stillNeeds(id),
      html:`<p><b>${esc(nameOf(o.seller))}</b> mengajak Anda tukar aset.</p>${recap([['Anda menerima',esc((o.give||[]).map(aName).join(', ')||'–')],['Anda memberikan',esc((o.take||[]).map(aName).join(', ')||'–')],cash?['Uang',cash>0?'Anda membayar '+fmt(cash):'Anda menerima '+fmt(-cash)]:null,balRow(session.pid,-cash)])}`,
      actions:[{label:'Tinjau & setujui',cls:'primary',fn:async()=>{
        const ok=await confirmBox({title:'Setujui tukar aset?',rows:[['Anda menerima',esc((o.give||[]).map(aName).join(', ')||'–')],['Anda memberikan',esc((o.take||[]).map(aName).join(', ')||'–')],cash?['Uang',cash>0?'Anda membayar '+fmt(cash):'Anda menerima '+fmt(-cash)]:null,balRow(session.pid,-cash)],pin:true,ok:'Setujui tukar',run:async h=>{const m=await request('offer_approve',{oid:id},h);if(!m)toast('Tukar aset selesai');return m}});
        if(!ok)return false;
      }},{label:'Tolak',cls:'danger',fn:reject},{label:'Nanti',cls:'ghost'}]});
  }else if(k==='tagih'){
    dialog({offerId:id,title:'Tagihan masuk',valid:stillNeeds(id),
      html:`<p><b>${esc(nameOf(o.seller))}</b> menagih Anda:</p><div class="amount num">${esc(fmt(o.amount))}</div>${recap([['Untuk',esc(o.note||'–')],balRow(session.pid,-o.amount)])}`,
      actions:[{label:'Bayar',cls:'primary',fn:async()=>{
        const ok=await confirmBox({title:'Bayar tagihan?',rows:[['Kepada',esc(nameOf(o.seller))],['Jumlah',`<span class="num">${fmt(o.amount)}</span>`],['Untuk',esc(o.note||'–')],balRow(session.pid,-o.amount)],pin:true,ok:'Bayar sekarang',run:async h=>{const m=await request('offer_approve',{oid:id},h);if(!m)toast('Tagihan dibayar');return m}});
        if(!ok)return false;
      }},{label:'Tolak',cls:'danger',fn:reject},{label:'Nanti',cls:'ghost'}]});
  }
}
async function freshOffer(id,st){try{const s=await col('offers').doc(id).get();if(!s.exists)return[null,'Data tidak ditemukan.'];const o=s.data();if(o.status!==st)return[null,'Status sudah berubah. Muat ulang daftar.'];return[o,null]}catch(e){return[null,'Gagal memeriksa data.']}}
const writeTxBy=(by,doc,patches)=>writeTx(doc,patches,by);
async function approveSale(id,actor){
  if(ended())return lockedMsg;
  const[o,er]=await freshOffer(id,'menunggu_penjual');if(er)return er;
  const a=AS.find(x=>x.id===o.aid);C=compute();
  if(!a||a.owner!==o.seller)return'Aset sudah bukan milik Anda.';
  if(a.houses>0||a.mortgaged)return'Aset harus tanpa bangunan dan tidak digadai.';
  const buyer=me(o.buyer);if(!buyer||isOut(o.buyer))return'Pembeli tidak aktif.';
  if(buyer.cash<o.price)return'Saldo '+nameOf(o.buyer)+' tidak cukup ('+fmt(buyer.cash)+').';
  try{
    const tid=await writeTxBy(actor,{type:'jual_aset',from:o.buyer,to:o.seller,amount:o.price,aid:a.id,note:a.name,fx:{[o.buyer]:{a:a.price},[o.seller]:{a:-a.price}},undo:{assets:[{aid:a.id,prev:{owner:o.seller,houses:0,mortgaged:false}}]}},[{aid:a.id,patch:{owner:o.buyer}}]);
    await col('offers').doc(id).update({status:'selesai',txId:tid,upd:Date.now(),lastBy:actor});
    toast(a.name+' terjual ke '+nameOf(o.buyer));
  }catch(x){return errMsg(x)}
  return null;
}
async function approveSwap(id,actor){
  if(ended())return lockedMsg;
  const[o,er]=await freshOffer(id,'menunggu_persetujuan');if(er)return er;
  C=compute();const A=o.seller,B=o.buyer,cash=o.cash||0;
  const give=(o.give||[]).map(i=>AS.find(a=>a.id===i)),take=(o.take||[]).map(i=>AS.find(a=>a.id===i));
  if(give.some(a=>!a||a.owner!==A)||take.some(a=>!a||a.owner!==B))return'Kepemilikan aset sudah berubah. Tukar tidak bisa diproses.';
  if([...give,...take].some(a=>a.houses||a.mortgaged))return'Aset harus tanpa bangunan dan tidak digadai.';
  if(isOut(A)||isOut(B))return'Salah satu pemain tidak aktif.';
  if(cash>0&&me(B).cash<cash)return'Saldo Anda tidak cukup.';
  if(cash<0&&me(A).cash<-cash)return'Saldo '+nameOf(A)+' tidak cukup.';
  const gv=give.reduce((s,a)=>s+a.price,0),tv=take.reduce((s,a)=>s+a.price,0);
  try{
    const patches=[...give.map(a=>({aid:a.id,patch:{owner:B}})),...take.map(a=>({aid:a.id,patch:{owner:A}}))];
    const tid=await writeTxBy(actor,{type:'tukar_aset',from:cash>=0?B:A,to:cash>=0?A:B,amount:Math.abs(cash),note:[...give,...take].map(a=>a.name).join(' ⇄ '),fx:{[A]:{a:tv-gv},[B]:{a:gv-tv}},
      undo:{assets:[...give.map(a=>({aid:a.id,prev:{owner:A,houses:0,mortgaged:false}})),...take.map(a=>({aid:a.id,prev:{owner:B,houses:0,mortgaged:false}}))]}},patches);
    await col('offers').doc(id).update({status:'selesai',txId:tid,upd:Date.now(),lastBy:actor});toast('Tukar aset selesai');
  }catch(x){return errMsg(x)}
  return null;
}
async function payBill(id,actor){
  if(ended())return lockedMsg;
  const[o,er]=await freshOffer(id,'menunggu_bayar');if(er)return er;
  C=compute();if(me(o.buyer).cash<o.amount)return'Saldo Anda tidak cukup.';
  try{const tid=await writeTxBy(actor,{type:'tagihan',from:o.buyer,to:o.seller,amount:o.amount,note:o.note||'Tagihan'});await col('offers').doc(id).update({status:'selesai',txId:tid,upd:Date.now(),lastBy:actor});toast('Tagihan dibayar')}catch(x){return errMsg(x)}
  return null;
}

/* ======================= auctions ======================= */
const bidsOf=a=>Object.entries(a.bids||{}).map(([pid,b])=>({pid,v:b.v,at:b.at})).sort((x,y)=>y.v-x.v||x.at-y.at);
const stepOf=()=>Math.max(1,Math.round(10*scaleOf()));
function openBid(id){
  const a=AU.find(x=>x.id===id);if(!a||a.status!=='buka')return;
  if(dlgOpen?.aucId===id||dq.some(d=>d.aucId===id))return;
  const as=AS.find(z=>z.id===a.aid);if(!as)return;
  const top=bidsOf(a)[0],min=top?top.v+stepOf():a.min,mine=a.bids?.[session.pid]?.v;
  dialog({aucId:id,title:'Lelang: '+as.name,valid:()=>AU.find(x=>x.id===id)?.status==='buka',
    html:recap([['Jenis',KIND[as.kind]+(as.kind==='properti'?' · '+GROUPS[as.group]:'')],['Harga di daftar',fmt(as.price)],['Penawaran tertinggi',top?`${esc(nameOf(top.pid))} · ${fmt(top.v)}`:'Belum ada'],mine?['Tawaran Anda',fmt(mine)]:null,['Saldo Anda',fmt(me(session.pid).cash)]])+
      `<label for="bidAmt">Tawaran Anda (minimal ${esc(fmt(min))})<input id="bidAmt" class="num" type="number" min="${min}" step="1" value="${min}"></label><p class="err" id="bidErr" hidden></p>`,
    actions:[{label:'Tawar',cls:'primary',fn:async d=>{
      const cur2=AU.find(x=>x.id===id);if(!cur2||cur2.status!=='buka')return showErr(d.querySelector('#bidErr'),'Lelang sudah ditutup.'),false;
      const t2=bidsOf(cur2)[0],mn=t2?t2.v+stepOf():cur2.min,v=Math.round(+d.querySelector('#bidAmt').value),er=d.querySelector('#bidErr');C=compute();
      if(!(v>=mn))return showErr(er,'Tawaran minimal '+fmt(mn)+'.'),false;
      if(v>me(session.pid).cash)return showErr(er,'Saldo Anda '+fmt(me(session.pid).cash)+', tidak cukup.'),false;
      const ok=await confirmBox({title:'Kirim tawaran lelang?',rows:[['Aset',esc(as.name)],['Tawaran',`<span class="num">${fmt(v)}</span>`],balRow(session.pid,-v)],note:'Uang dipotong hanya jika Anda menang saat bank menutup lelang.',ok:'Kirim tawaran',run:async()=>{const m=await request('bid',{auid:id,v});if(!m)toast('Tawaran '+fmt(v)+' tercatat');return m}});
      if(!ok)return false;
    }},{label:'Lewati',cls:'ghost'}]});
}

/* ======================= shared render bits ======================= */
function whoHtml(id){if(id===BANK)return'<span class="who"><i style="--pc:var(--accent)"></i>Bank</span>';const p=pOf(id);return `<span class="who"><i style="--pc:${p?pc(p):'var(--muted)'}"></i>${esc(nameOf(id))}</span>`}
function sparkSvg(arr,color){
  const w=200,h=38,pad=3,min=Math.min(...arr),max=Math.max(...arr),rng=max-min||1;
  const pts=arr.map((v,i)=>[pad+(arr.length>1?i/(arr.length-1):0)*(w-2*pad),h-pad-(v-min)/rng*(h-2*pad)]);
  const d=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' '),last=pts[pts.length-1];
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${d} L${last[0]} ${h} L${pad} ${h} Z" fill="${color}" fill-opacity=".12" stroke="none"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/><circle cx="${last[0]}" cy="${last[1]}" r="3" fill="${color}"/></svg>`;
}
const labels=()=>Array.from({length:C.R+1},(_,i)=>i===0?'Awal':'P'+i);
function themeChart(){Chart.defaults.font.family=css('--f-body')||'system-ui';Chart.defaults.font.size=12;Chart.defaults.color=css('--muted');Chart.defaults.borderColor=css('--line')}
function baseOpts(extra={}){
  return Object.assign({responsive:true,maintainAspectRatio:false,animation:{duration:reduce()?0:300},interaction:{mode:'index',intersect:false},
    plugins:{legend:{position:'bottom',labels:{boxWidth:10,boxHeight:10,usePointStyle:true,padding:12}},
      tooltip:{backgroundColor:css('--fg'),titleColor:css('--bg'),bodyColor:css('--bg'),padding:10,callbacks:{label:c=>' '+c.dataset.label+': '+fmt(c.parsed.y??c.parsed.x)}}},
    scales:{x:{grid:{display:false}},y:{grid:{color:css('--line')},ticks:{callback:compact}}}},extra);
}
function mk(id,cfg){
  const el=document.getElementById(id),old=charts[id],sig=JSON.stringify(cfg);
  if(!el||el.offsetParent===null)return; // tersembunyi: biarkan, digambar saat terlihat
  if(old&&old.canvas===el&&old.config.type===cfg.type){if(old.$sig!==sig){old.data=cfg.data;old.options=cfg.options;old.$sig=sig;old.update()}return}
  old?.destroy();charts[id]=new Chart(el,cfg);charts[id].$sig=sig;
}
function noChart(ids){ids.forEach(id=>{const c=document.getElementById(id);if(c&&c.parentElement)c.parentElement.innerHTML='<p class="muted" style="padding:20px">Grafik tidak dapat dimuat. Periksa koneksi lalu muat ulang halaman.</p>'})}
function personalCharts(pid,trendId,plId){
  const p=pOf(pid);if(!p)return;
  const h=C.hist[pid],col=css('--p'+p.c),L=labels();
  mk(trendId,{type:'line',data:{labels:L,datasets:[
    {label:'Kekayaan bersih',data:h.map(v=>v.nw),borderColor:css('--fg'),backgroundColor:css('--fg'),borderWidth:2.5,tension:.3,pointRadius:0,pointHoverRadius:4},
    {label:'Saldo',data:h.map(v=>v.cash),borderColor:col,backgroundColor:col+'22',fill:true,borderWidth:2,tension:.3,pointRadius:0,pointHoverRadius:4},
    {label:'Aset',data:h.map(v=>v.asset),borderColor:col,borderDash:[5,4],backgroundColor:col,borderWidth:2,tension:.3,pointRadius:0,pointHoverRadius:4},
    {label:'Utang',data:h.map(v=>v.debt),borderColor:css('--bad'),backgroundColor:css('--bad'),borderWidth:1.5,borderDash:[2,3],tension:.3,pointRadius:0,pointHoverRadius:4}]},options:baseOpts()});
  const pl=h.slice(1).map((v,i)=>v.nw-h[i].nw);
  mk(plId,{type:'bar',data:{labels:L.slice(1),datasets:[{label:'Laba/rugi',data:pl,backgroundColor:pl.map(v=>v>=0?css('--good'):css('--bad')),borderRadius:3,maxBarThickness:28}]},
    options:baseOpts({plugins:{legend:{display:false},tooltip:{backgroundColor:css('--fg'),titleColor:css('--bg'),bodyColor:css('--bg'),callbacks:{label:c=>' '+fmtS(c.parsed.y)}}}})});
}
function standings(){
  return [...C.cur].sort((a,b)=>b.nw-a.nw).map((x,i)=>{
    const h=C.hist[x.p.id];let best={v:-Infinity,r:0};h.forEach((v,j)=>{if(j&&v.nw-h[j-1].nw>best.v)best={v:v.nw-h[j-1].nw,r:j}});
    return{rank:i+1,x,assets:AS.filter(a=>a.owner===x.p.id).length,pl:x.nw-M.start,best};
  });
}
function finalHtml(){
  const st=standings();
  const topAsset=AS.map(a=>({a,e:rentEarned(a.id)})).sort((p,q)=>q.e-p.e)[0];
  const bestRound=st.reduce((b,s)=>s.best.v>b.v?{v:s.best.v,r:s.best.r,n:s.x.p.name}:b,{v:-Infinity});
  const rentTotal=TX.filter(t=>t.type==='sewa'&&!t.reversed).reduce((s,t)=>s+t.amount,0);
  return `<div class="dstats">
      <div class="dstat"><span>Pemenang</span><b>${esc(st[0]?.x.p.name||'–')}</b></div>
      <div class="dstat"><span>Putaran dimainkan</span><b class="num">${M.round||0}</b></div>
      <div class="dstat"><span>Putaran terbaik</span><b>${bestRound.r?esc(bestRound.n)+' · P'+bestRound.r+' '+fmtS(bestRound.v):'–'}</b></div>
      <div class="dstat"><span>Aset paling cuan</span><b>${topAsset&&topAsset.e?esc(topAsset.a.name)+' · '+fmt(topAsset.e):'–'}</b></div>
      <div class="dstat"><span>Total sewa dibayar</span><b class="num">${fmt(rentTotal)}</b></div>
      <div class="dstat"><span>Transaksi</span><b class="num">${TX.filter(t=>t.type!=='modal').length}</b></div>
    </div>
    <div class="tablewrap"><table><thead><tr><th>#</th><th>Pemain</th><th class="amt">Kekayaan bersih</th><th class="amt">Saldo</th><th class="amt">Aset</th><th class="amt">Utang</th><th class="amt">Laba/rugi</th><th>Status</th></tr></thead><tbody>
    ${st.map(s=>`<tr><td class="num">${s.rank}</td><td>${whoHtml(s.x.p.id)}</td><td class="amt num"><b>${fmt(s.x.nw)}</b></td><td class="amt num">${fmt(s.x.cash)}</td><td class="amt num">${fmt(s.x.asset)} · ${s.assets}</td><td class="amt num">${fmt(s.x.debt)}</td><td class="amt num ${s.pl>=0?'in':'out'}">${fmtS(s.pl)}</td><td>${isOut(s.x.p.id)?'<span class="chip bad">Bangkrut</span>':''}</td></tr>`).join('')}
    </tbody></table></div>`;
}

/* ======================= downloads ======================= */
const csvCell=v=>{const s=String(v??'');return /[",\n;]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
async function saveFile(filename,data){if(!dl)return;try{await dl.save({filename,data});toast('File siap disimpan')}catch(e){if(e?.code!=='declined')toast('Gagal mengunduh ('+(e?.code||'error')+')')}}
const slug=()=>(M.name||'room').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
$('#dlLedger').addEventListener('click',()=>{
  const rows=[['ref','putaran','waktu','jenis','dari','ke','jumlah','keterangan','status']];
  TX.slice().sort(txSort).forEach(t=>rows.push([refOf(t.id),t.r,new Date(t.at).toISOString(),TYPES[t.type]?.l||t.type,nameOf(t.from),nameOf(t.to),t.amount,t.note||'',t.reversed?'dikoreksi':'']));
  saveFile('buku-besar-'+slug()+'.csv',rows.map(r=>r.map(csvCell).join(',')).join('\n'));
});
$('#dlFinal').addEventListener('click',()=>{
  const rows=[['peringkat','pemain','kekayaan_bersih','saldo','nilai_aset','jumlah_aset','utang','laba_rugi']];
  standings().forEach(s=>rows.push([s.rank,s.x.p.name,s.x.nw,s.x.cash,s.x.asset,s.assets,s.x.debt,s.pl]));
  saveFile('klasemen-'+slug()+'.csv',rows.map(r=>r.map(csvCell).join(',')).join('\n'));
});
$('#dlChart').addEventListener('click',async()=>{const c=charts.cAll;if(!c)return;const blob=await (await fetch(c.toBase64Image('image/png',1))).blob();saveFile('grafik-'+allTab+'-'+slug()+'.png',blob)});

/* ======================= BANK VIEW ======================= */
const bScroll={},pScroll={};
function setBTab(t){
  const same=t===bTab;if(!same){bScroll[bTab]=window.scrollY;closeSheets()}
  bTab=t;$('#vBank').dataset.tab=t;$$('#bNav [data-tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===t)));
  $$('#vBank [data-pane]').forEach(p=>{p.hidden=p.dataset.pane!==t;if(!p.hidden&&!same)animateIn(p)});
  schedule();if(!same)restoreScroll(bScroll[t]);
}
$('#bNav').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b)setBTab(b.dataset.tab)});
function renderBank(){
  if(!selB||!pOf(selB))selB=[...C.cur].sort((a,b)=>b.nw-a.nw)[0]?.p.id;
  $('#bSample').hidden=!M.sample;
  $('#bName').textContent=M.name;$('#bSeal').textContent=cur().sym;
  $('#bMeta').textContent=`Bank · ${M.players.length} pemain · modal ${fmt(M.start)} · gaji ${fmt(M.salary)}/putaran · ${M.cur}`;
  $('#bRound').textContent=M.round||0;$('#fRound').textContent='Dicatat di putaran '+(M.round||0);
  $('#bEnded').hidden=!ended();$('#bEnded').innerHTML=ended()?'<b>Permainan sudah diakhiri.</b> Transaksi dikunci. Lihat tab Ringkasan akhir, atau lanjutkan permainan dari tab Pengaturan.':'';
  $('#bAkhirTab').hidden=!ended();if(!ended()&&bTab==='akhir')setBTab('pemain');
  $('#bNextBtn').disabled=ended();
  $('#bUndo').disabled=!lastReversible();
  const pend=OF.filter(o=>ACTIVE.includes(o.status)).length+(activeAuction()?1:0);
  $('#bLelangBadge').hidden=!pend;$('#bLelangBadge').textContent=pend;
  const pc0=$('#bProc'),q=REQ.reduce((n,d)=>n+Object.entries(d.items).filter(([id,it])=>it&&it.rid===M.id&&!DONE.has(d.uid+'__'+id)).length,0);
  pc0.className='chip '+(holding?'ok':'warn');pc0.textContent=holding?'Pemroses aktif'+(q?' · '+q+' antre':''):'Pemroses di perangkat bank lain';
  bSummary();bForm();
  if(bTab==='pemain'){bPlayers();bCharts()}
  else if(bTab==='aset')bAssets();
  else if(bTab==='lelang'){bAuction();bOffers()}
  else if(bTab==='buku'){bLedger();bRecon()}
  else if(bTab==='pin')bPins();
  else if(bTab==='atur'){if(!sEd)openSet()}
  else if(bTab==='akhir')$('#bFinal').innerHTML=finalHtml();
}
function reconcile(){
  const rows=M.players.map(p=>{const x=me(p.id),own=AS.filter(a=>a.owner===p.id);
    const listA=own.reduce((s,a)=>s+bookVal(a),0),listD=own.filter(a=>a.mortgaged).reduce((s,a)=>s+mortgageVal(a),0);
    return{p,x,listA,listD,ok:listA===x.asset&&listD===x.debt}});
  return{rows,ok:rows.every(r=>r.ok)&&C.bank>=0};
}
function bSummary(){
  const pct=Math.max(0,Math.min(100,C.bank/M.bankTotal*100));
  $('#bCash').textContent=fmt(C.bank);
  $('#bCashSub').textContent=pct.toLocaleString('id-ID',{maximumFractionDigits:1})+'% dari total uang '+fmt(M.bankTotal)+(C.bank<0?' · kas minus, periksa total uang bank':'');
  $('#bCashBar').style.width=pct+'%';
  const scale=(M.salary||0)/200;
  if(scale>0&&Number.isInteger(scale)){let rem=Math.max(0,C.bank);
    $('#bNotes').innerHTML=NOTE_BASE.map((b,i)=>{const d=b*scale,q=Math.floor(rem/d);rem-=q*d;return q?`<span class="note" style="background:var(--n${i})">${q} × ${compact(d)}</span>`:''}).join('');$('#bNotes').hidden=false}
  else $('#bNotes').hidden=true;
  const prevCirc=C.R>0?M.bankTotal-C.bankHist[C.R-1]:C.circ;
  $('#kCirc').textContent=fmt(C.circ);$('#kCircD').textContent=C.R>0?fmtS(C.circ-prevCirc)+' dibanding putaran '+(C.R-1):M.players.length+' pemain';
  $('#kAsset').textContent=fmt(C.asset);$('#kAssetD').textContent=AS.filter(a=>a.owner).length+' dari '+AS.length+' aset sudah dimiliki';
  $('#kDebt').textContent=fmt(C.debt);const nd=AS.filter(a=>a.mortgaged).length;$('#kDebtD').textContent=nd?nd+' aset sedang digadai':'Tidak ada gadai aktif';
  const rc=reconcile();$('#kRec').innerHTML=rc.ok?'<span class="chip ok">Seimbang</span>':'<span class="chip bad">Ada selisih</span>';
  $('#kRecD').textContent=rc.ok?'Saldo, aset, dan gadai cocok dengan buku besar':'Periksa tab Buku besar';
}
function bPlayers(){
  const sorted=[...C.cur].sort((a,b)=>b.nw-a.nw),r=M.round||0;
  $('#bPlayers').innerHTML=sorted.map((x,i)=>{const pid=x.p.id,[st,cls]=status(x),pl=x.nw-M.start,na=AS.filter(a=>a.owner===pid).length,paid=salaryTx(pid,r),out=isOut(pid),jail=inJail(pid);
    return `<article class="pcard ${pid===selB?'sel':''} ${out?'dead':''}" style="--pc:${pc(x.p)}">
      <button type="button" class="phit" data-pb="${pid}" aria-label="Lihat detail ${esc(x.p.name)}">
        <div class="prow"><span class="token">${esc((x.p.name[0]||'?').toUpperCase())}</span><span class="pname">${esc(x.p.name)}</span><span class="rank">#${i+1}</span></div>
        <div><div class="eyebrow">Saldo</div><div class="pnw num">${fmt(x.cash)}</div></div>
        <div class="dots" aria-label="${na} aset">${na?sortedAssets().filter(a=>a.owner===pid).map(a=>`<i class="${a.mortgaged?'off':''}" style="--gc:${gc(a)}" title="${esc(a.name)}"></i>`).join(''):'<span class="muted small">Belum punya aset</span>'}</div>
        <div class="pgrid num"><div><span>Aset (${na})</span>${fmt(x.asset)}</div><div><span>Utang</span>${fmt(x.debt)}</div><div><span>Kekayaan</span>${fmt(x.nw)}</div></div>
      </button>
      <div class="row between"><span class="chip ${cls}">${st}</span>${paid?'<span class="chip ok">Gaji P'+r+' ✓</span>':''}<span class="num ${pl>=0?'in':'out'}" style="font-size:.8rem;font-weight:600">${fmtS(pl)}</span></div>
      ${out?'':`<div class="pacts">
        <button class="btn primary sm" type="button" data-pa-sal="${pid}" ${ended()?'disabled':''}>Gaji ${esc(fmt(M.salary||0))}</button>
        <button class="btn sm" type="button" data-pa-jail="${pid}" ${ended()?'disabled':''}>${jail?'Bebaskan':'Penjara'}</button>
        <button class="btn sm danger" type="button" data-pa-bk="${pid}" ${ended()?'disabled':''}>Bangkrut</button></div>`}
    </article>`}).join('');
  $('#bSel').innerHTML=M.players.map(p=>`<button type="button" class="selbtn" data-pb="${p.id}" aria-pressed="${p.id===selB}" style="--pc:${pc(p)}"><i></i>${esc(p.name)}</button>`).join('');
  const x=me(selB);if(!x)return;
  const h=C.hist[selB],pl=x.nw-M.start,best=h.reduce((b,v,i)=>i&&v.nw-h[i-1].nw>b.v?{v:v.nw-h[i-1].nw,r:i}:b,{v:-Infinity,r:0});
  $('#hDetail').textContent='Detail '+x.p.name;
  $('#bDStats').innerHTML=[['Saldo tunai',fmt(x.cash)],['Aset',fmt(x.asset)+' · '+AS.filter(a=>a.owner===selB).length+' aset'],['Utang gadai',fmt(x.debt)],['Kekayaan bersih',fmt(x.nw)],
    ['Laba/rugi total',`<span class="${pl>=0?'in':'out'}">${fmtS(pl)}</span>`],['Putaran terbaik',best.r?('P'+best.r+' · '+fmtS(best.v)):'–']]
    .map(([k,v])=>`<div class="dstat"><span>${k}</span><b class="num">${v}</b></div>`).join('');
}
document.addEventListener('click',async e=>{
  if(!session||session.role!=='bank')return;
  const b=e.target.closest('[data-pb],[data-pa-sal],[data-pa-jail],[data-pa-bk]');if(!b)return;
  if(b.dataset.pb){selB=b.dataset.pb;$('#fFrom').value=selB;if(b.classList.contains('phit')){$('#bDetail').hidden=false;$('#bDetail').scrollTop=0}schedule();return}
  if(ended())return toast(lockedMsg);
  C=compute();
  if(b.dataset.paSal)paySalary(b.dataset.paSal);
  else if(b.dataset.paJail)toggleJail(b.dataset.paJail);
  else if(b.dataset.paBk)declareBankrupt(b.dataset.paBk);
});
async function paySalary(pid){
  const r=M.round||0,amt=M.salary||0,paid=salaryTx(pid,r);
  if(!(amt>0))return toast('Gaji per putaran masih 0. Atur di tab Pengaturan.');
  const warn=[paid?nameOf(pid)+' sudah menerima gaji di putaran ini ('+refOf(paid.id)+').':'',inJail(pid)?nameOf(pid)+' sedang di penjara.':''].filter(Boolean).join(' ');
  await confirmBox({title:'Bayar gaji ke '+nameOf(pid)+'?',rows:[['Dari','Bank'],['Ke',whoHtml(pid)],['Jumlah',`<span class="num">${fmt(amt)}</span>`],['Putaran',String(r)],balRow(pid,amt),balRow(BANK,-amt)],warn,ok:'Bayar gaji',
    run:async()=>{C=compute();if(C.bank<amt)return'Kas bank tidak cukup.';try{const id=await writeTx({type:'gaji',from:BANK,to:pid,amount:amt,note:'Gaji putaran '+r});toast('Gaji '+fmt(amt)+' ke '+nameOf(pid)+' · '+refOf(id))}catch(x){return errMsg(x)}}});
}
async function toggleJail(pid){
  const j=inJail(pid);
  await confirmBox({title:j?'Bebaskan '+nameOf(pid)+' dari penjara?':'Masukkan '+nameOf(pid)+' ke penjara?',rows:[['Pemain',whoHtml(pid)],['Status baru',j?'Bebas':'Di penjara'],['Denda keluar',fmt(fineOf())]],note:j?'Tidak ada uang yang berpindah. Pakai ini jika pemain keluar lewat dadu kembar atau kartu bebas.':'Pemain bisa membayar denda dari aplikasinya untuk keluar.',ok:j?'Bebaskan':'Masukkan ke penjara',
    run:async()=>{try{await col('state').doc(pid).set(Object.assign({},ST[pid]||{},{jail:!j}));toast(nameOf(pid)+(j?' bebas':' masuk penjara'))}catch(x){return errMsg(x)}}});
}
async function declareBankrupt(pid){
  const others=activePlayers().filter(p=>p.id!==pid);
  const own=AS.filter(a=>a.owner===pid),x=me(pid);
  const bld=own.filter(a=>a.houses>0),liq=bld.reduce((s,a)=>s+Math.floor(a.build/2)*a.houses,0);
  dialog({priority:true,title:'Nyatakan '+nameOf(pid)+' bangkrut',
    html:`<label for="bkTo">Kreditur (penerima harta)<select id="bkTo"><option value="BANK">Bank</option>${others.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>
      ${recap([['Saldo saat ini',fmt(x.cash)],['Bangunan dijual ke bank',bld.length?bld.reduce((s,a)=>s+a.houses,0)+' bangunan · +'+fmt(liq):'Tidak ada'],['Uang diserahkan',fmt(Math.max(0,x.cash+liq))],['Aset dialihkan',own.length?esc(own.map(a=>a.name).join(', ')):'Tidak ada'],['Utang gadai',fmt(x.debt)]])}
      <p class="hint">Jika kreditur Bank: aset kembali ke bank tanpa gadai. Jika pemain: aset pindah beserta status gadainya.</p>`,
    actions:[{label:'Lanjut',cls:'dangerfill',fn:async d=>{
      const to=d.querySelector('#bkTo').value;
      const ok=await confirmBox({title:'Yakin? Ini tidak bisa dibatalkan dengan mudah',rows:[['Pemain',whoHtml(pid)],['Kreditur',to===BANK?'Bank':whoHtml(to)],['Uang diserahkan',fmt(Math.max(0,x.cash+liq))],['Aset',String(own.length)]],danger:true,ok:'Nyatakan bangkrut',run:()=>runBankrupt(pid,to)});
      if(!ok)return false;
    }},{label:'Batal',cls:'ghost'}]});
}
async function runBankrupt(pid,to){
  try{
    C=compute();const own=AS.filter(a=>a.owner===pid),bld=own.filter(a=>a.houses>0);
    if(bld.length){
      const liq=bld.reduce((s,a)=>s+Math.floor(a.build/2)*a.houses,0),book=bld.reduce((s,a)=>s+a.build*a.houses,0);
      await writeTx({type:'likuidasi',from:BANK,to:pid,amount:liq,note:'Likuidasi '+bld.map(a=>a.name).join(', '),fx:{[pid]:{a:-book}},undo:{assets:bld.map(a=>({aid:a.id,prev:{owner:a.owner,houses:a.houses,mortgaged:!!a.mortgaged}}))}},bld.map(a=>({aid:a.id,patch:{houses:0}})));
    }
    C=compute();const x=me(pid);
    const book=own.reduce((s,a)=>s+a.price,0),debt=own.filter(a=>a.mortgaged).reduce((s,a)=>s+mortgageVal(a),0);
    const fx={[pid]:{a:-book,d:-debt}};if(to!==BANK)fx[to]={a:book,d:debt};
    const patches=own.map(a=>({aid:a.id,patch:to===BANK?{owner:null,houses:0,mortgaged:false}:{owner:to}}));
    await writeTx({type:'bangkrut',from:pid,to,amount:Math.max(0,x.cash),note:nameOf(pid)+' bangkrut',fx,undo:{assets:own.map(a=>({aid:a.id,prev:{owner:pid,houses:0,mortgaged:!!a.mortgaged}})),state:{pid,prev:Object.assign({},ST[pid]||{})}}},patches);
    await col('state').doc(pid).set({jail:false,bankrupt:true});
    toast(nameOf(pid)+' dinyatakan bangkrut');
  }catch(x){return errMsg(x)}
  return null;
}
function bCharts(){
  if(!window.Chart){noChart(['cAll','cComp','cTrend','cPl']);return}
  themeChart();
  const L=labels(),pcol=p=>css('--p'+p.c);let cfg,cap;
  if(allTab==='nw'||allTab==='cash'){
    cfg={type:'line',data:{labels:L,datasets:M.players.map(p=>{const d=C.hist[p.id].map(h=>h[allTab]);return{label:p.name,data:d,borderColor:pcol(p),backgroundColor:pcol(p),borderWidth:2.25,tension:.3,pointRadius:d.map((_,i)=>i===d.length-1?4:0),pointHoverRadius:4}})},options:baseOpts()};
    cap=allTab==='nw'?'Kekayaan bersih = saldo + nilai aset − utang gadai, di akhir tiap putaran.':'Saldo tunai tiap pemain di akhir tiap putaran.';
  }else if(allTab==='pl'){
    cfg={type:'bar',data:{labels:L.slice(1),datasets:M.players.map(p=>{const h=C.hist[p.id];return{label:p.name,data:h.slice(1).map((v,i)=>v.nw-h[i].nw),backgroundColor:pcol(p),borderRadius:3,maxBarThickness:18}})},options:baseOpts()};
    cap='Perubahan kekayaan bersih tiap pemain per putaran. Batang di bawah nol berarti rugi.';
  }else{
    cfg={type:'bar',data:{labels:L,datasets:[
      {label:'Masuk ke bank',data:C.flows.map(f=>f.in),backgroundColor:css('--good'),borderRadius:3,maxBarThickness:22,order:2},
      {label:'Keluar dari bank',data:C.flows.map(f=>-f.out),backgroundColor:css('--bad'),borderRadius:3,maxBarThickness:22,order:2},
      {type:'line',label:'Kas bank',data:C.bankHist,borderColor:css('--accent'),backgroundColor:css('--accent'),borderWidth:2.5,tension:.3,pointRadius:0,yAxisID:'y1',order:1}]},
      options:baseOpts({scales:{x:{stacked:true,grid:{display:false}},y:{stacked:true,grid:{color:css('--line')},ticks:{callback:compact},title:{display:true,text:'Arus per putaran'}},y1:{position:'right',grid:{display:false},ticks:{callback:compact},title:{display:true,text:'Kas bank'}}}})};
    cfg.options.plugins.tooltip.callbacks.label=c=>' '+c.dataset.label+': '+fmt(Math.abs(c.parsed.y));
    cap='Uang masuk dan keluar dari bank tiap putaran, dengan garis kas bank. "Awal" berisi modal awal pemain.';
  }
  mk('cAll',cfg);$('#cAllCap').textContent=cap;
  const sorted=[...C.cur].sort((a,b)=>b.nw-a.nw);
  mk('cComp',{type:'bar',data:{labels:sorted.map(x=>x.p.name),datasets:[
    {label:'Saldo',data:sorted.map(x=>x.cash),backgroundColor:css('--accent'),borderRadius:3,maxBarThickness:26},
    {label:'Aset',data:sorted.map(x=>x.asset),backgroundColor:css('--p0'),borderRadius:3,maxBarThickness:26},
    {label:'Utang',data:sorted.map(x=>-x.debt),backgroundColor:css('--bad'),borderRadius:3,maxBarThickness:26}]},
    options:baseOpts({indexAxis:'y',interaction:{mode:'index',axis:'y',intersect:false},scales:{x:{stacked:true,grid:{color:css('--line')},ticks:{callback:compact}},y:{stacked:true,grid:{display:false}}}})});
  if(charts.cComp){charts.cComp.options.plugins.tooltip.callbacks.label=c=>' '+c.dataset.label+': '+fmt(Math.abs(c.parsed.x));charts.cComp.update('none')}
  personalCharts(selB,'cTrend','cPl');
}
$('#allTabs').addEventListener('click',e=>{const t=e.target.closest('[data-t]');if(!t)return;allTab=t.dataset.t;$$('#allTabs .tab').forEach(x=>x.setAttribute('aria-selected',String(x===t)));bCharts()});

/* ---------- bank: next round & reversal ---------- */
$('#bNextBtn').addEventListener('click',async()=>{
  if(ended())return;C=compute();const r=(M.round||0)+1,cur0=M.round||0;
  const unpaid=activePlayers().filter(p=>!salaryTx(p.id,cur0)&&!inJail(p.id)).map(p=>p.name);
  await confirmBox({title:'Mulai putaran '+r+'?',rows:[['Putaran sekarang',String(cur0)],['Putaran baru',String(r)],['Belum gaji di putaran '+cur0,unpaid.length?esc(unpaid.join(', ')):'Semua sudah'],['Di penjara',esc(M.players.filter(p=>inJail(p.id)).map(p=>p.name).join(', ')||'–')]],note:'Gaji tidak dibayar otomatis. Bayar lewat tombol Gaji di kartu tiap pemain.',ok:'Mulai putaran '+r,
    run:async()=>{try{await roomDoc(M.id).update({round:r});toast('Putaran '+r+' dimulai')}catch(x){return errMsg(x)}}});
});
function lastReversible(){return TX.filter(t=>t.type!=='modal'&&t.type!=='koreksi'&&!t.reversed).sort(txSort).pop()}
$('#bUndo').addEventListener('click',async()=>{
  const t=lastReversible();if(!t)return;C=compute();
  await confirmBox({title:'Koreksi '+refOf(t.id)+'?',lead:'Transaksi ini dibalik dengan transaksi koreksi. Catatan aslinya tetap ada di buku besar.',
    rows:[['Jenis',esc(TYPES[t.type]?.l||t.type)],['Asal',whoHtml(t.from)+' → '+whoHtml(t.to)],['Jumlah',`<span class="num">${fmt(t.amount)}</span>`],['Keterangan',esc(t.note||'–')],t.undo?.assets?.length||t.undo?.aid?['Aset dikembalikan',esc((t.undo.assets||[t.undo]).map(u=>aName(u.aid)).join(', '))]:null],ok:'Buat koreksi',danger:true,
    run:()=>reverseTx(t)});
});
async function reverseTx(t){
  try{
    const neg={};for(const k in (t.fx||{}))neg[k]={a:-(t.fx[k].a||0),d:-(t.fx[k].d||0)};
    const list=t.undo?.assets||(t.undo?.aid?[{aid:t.undo.aid,prev:t.undo.prev}]:[]);
    const patches=list.filter(u=>AS.some(a=>a.id===u.aid)).map(u=>({aid:u.aid,patch:u.prev}));
    const id=await writeTx({type:'koreksi',from:t.to,to:t.from,amount:t.amount,fx:neg,ref:t.id,note:'Koreksi '+refOf(t.id)+' · '+(TYPES[t.type]?.l||t.type)},patches);
    await col('tx').doc(t.id).update({reversed:true,revBy:id});
    if(t.undo?.state)await col('state').doc(t.undo.state.pid).set(t.undo.state.prev);
    if(t.type==='denda_penjara')await col('state').doc(t.from).set(Object.assign({},ST[t.from]||{},{jail:true}));
    const o=OF.find(x=>x.txId===t.id);if(o)await col('offers').doc(o.id).update({status:'dibatalkan',upd:Date.now(),lastBy:'bank'});
    const au=AU.find(x=>x.txId===t.id);if(au)await col('auctions').doc(au.id).update({status:'batal'});
    toast(refOf(t.id)+' dikoreksi');
  }catch(x){return errMsg(x)}
  return null;
}

/* ---------- bank: kasir ---------- */
function eligible(type,pid){
  const all=sortedAssets();
  switch(type){
    case'beli':return all.filter(a=>!a.owner);
    case'bangun':return all.filter(a=>a.owner===pid&&a.kind==='properti'&&a.houses<5&&!a.mortgaged&&fullGroup(a,all)&&all.filter(x=>x.group===a.group&&x.kind==='properti').every(x=>!x.mortgaged));
    case'jual_bangunan':return all.filter(a=>a.owner===pid&&a.houses>0);
    case'gadai':return all.filter(a=>a.owner===pid&&!a.mortgaged&&a.houses===0&&(a.kind!=='properti'||all.filter(x=>x.kind==='properti'&&x.group===a.group).every(x=>!x.houses)));
    case'tebus':return all.filter(a=>a.owner===pid&&a.mortgaged);
    case'sewa':return all.filter(a=>a.owner&&a.owner!==pid&&!a.mortgaged&&!isOut(a.owner));
  }
  return[];
}
function autoAmount(type,a,dice){
  if(!a)return'';
  switch(type){
    case'beli':return a.price;case'bangun':return a.build;case'jual_bangunan':return Math.floor(a.build/2);
    case'gadai':return mortgageVal(a);case'tebus':return Math.ceil(mortgageVal(a)*1.1);
    case'sewa':return a.kind==='utilitas'?(+dice?rentOf(a,AS,+dice):''):rentOf(a,AS);
  }
  return'';
}
function bForm(){
  const ty=$('#fType');
  if(!ty.options.length){ty.innerHTML=Object.entries(TYPES).filter(([,v])=>!v.hidden).map(([k,v])=>`<option value="${k}">${v.l}</option>`).join('');ty.value='sewa'}
  const act=activePlayers(),opts=act.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');
  const fv=$('#fFrom').value,tv=$('#fTo').value;
  $('#fFrom').innerHTML=opts;$('#fTo').innerHTML=opts;
  $('#fFrom').value=act.some(p=>p.id===fv)?fv:(act.some(p=>p.id===selB)?selB:act[0]?.id||'');
  $('#fTo').value=act.some(p=>p.id===tv)&&tv!==$('#fFrom').value?tv:(act.find(p=>p.id!==$('#fFrom').value)?.id||'');
  $$('#txForm input,#txForm select,#txForm button').forEach(el=>el.disabled=ended());
  syncForm(true);
}
function syncForm(keepAmt){
  const k=$('#fType').value,t=TYPES[k],pid=$('#fFrom').value;
  $('#fToWrap').hidden=k!=='transfer';
  $('#fFromLbl').textContent=k==='sewa'?'Penyewa (pembayar)':k==='transfer'?'Pengirim':'Pemain';
  $('#fAssetWrap').hidden=!t.asset;
  let a=null;
  if(t.asset){
    const list=eligible(k,pid),prev=$('#fAsset').value;
    $('#fAsset').innerHTML=list.length?list.map(x=>`<option value="${x.id}">${esc(x.name)} · ${KIND[x.kind]}${x.kind==='properti'?' '+GROUPS[x.group]:''}${k==='sewa'?' · milik '+esc(nameOf(x.owner)):''}${x.houses?' · '+bldLabel(x):''}</option>`).join(''):'<option value="">Tidak ada aset yang memenuhi syarat</option>';
    if(list.some(x=>x.id===prev))$('#fAsset').value=prev;
    a=AS.find(x=>x.id===$('#fAsset').value)||null;
  }
  $('#fDiceWrap').hidden=!(k==='sewa'&&a&&a.kind==='utilitas');
  $('#fAmtLbl').textContent=(k==='sewa'?'Sewa':'Jumlah')+' ('+cur().sym+')';
  const amt=$('#fAmt');amt.readOnly=!!t.fixed||k==='sewa';
  if(t.asset){if(!keepAmt||t.fixed||k==='sewa'||!amt.value)amt.value=autoAmount(k,a,$('#fDice').value)}
  else if(k==='gaji'&&!amt.value&&M.salary>0)amt.value=M.salary;
  let hint=t.hint||'';
  if(a&&k==='sewa')hint=`Pemilik: ${nameOf(a.owner)} · ${bldLabel(a)}${a.kind==='properti'&&!a.houses&&fullGroup(a,AS)?' · satu grup penuh, sewa tanah 2×':''}${a.kind==='utilitas'?' · '+ladderText(a):''}`;
  $('#fHint').textContent=hint;
  if(!ended())$('#fSubmit').disabled=!!t.asset&&!a;
}
$('#fType').addEventListener('change',()=>{$('#fAmt').value='';showErr($('#fErr'),'');syncForm(false)});
$('#fFrom').addEventListener('change',()=>{selB=$('#fFrom').value;$('#fAmt').value='';showErr($('#fErr'),'');schedule()});
$('#fAsset').addEventListener('change',()=>{showErr($('#fErr'),'');syncForm(false)});
$('#fDice').addEventListener('input',()=>syncForm(false));
function planBank(k,pid,opt){
  const t=TYPES[k];let amount=Math.round(+opt.amount),from,to,fx={},patch=null,note=opt.note||'',a=null;
  if(t.asset){a=AS.find(x=>x.id===opt.aid);if(!a)return{err:'Pilih aset terlebih dahulu.'};if(!eligible(k,pid).some(x=>x.id===a.id))return{err:'Aset ini tidak memenuhi syarat untuk transaksi tersebut.'}}
  if(!(amount>0))return{err:k==='sewa'&&a?.kind==='utilitas'?'Isi total mata dadu (2–12).':'Isi jumlah lebih dari 0.'};
  switch(k){
    case'gaji':case'bonus':from=BANK;to=pid;break;
    case'pajak':from=pid;to=BANK;break;
    case'transfer':from=pid;to=opt.to;if(!to||from===to)return{err:'Pengirim dan penerima harus berbeda.'};break;
    case'beli':from=pid;to=BANK;fx[pid]={a:a.price};patch={owner:pid,houses:0,mortgaged:false};note=note||a.name;break;
    case'bangun':from=pid;to=BANK;fx[pid]={a:a.build};patch={houses:a.houses+1};note=note||(a.houses+1===5?'Hotel':'Rumah '+(a.houses+1))+' di '+a.name;break;
    case'jual_bangunan':from=BANK;to=pid;fx[pid]={a:-a.build};patch={houses:a.houses-1};note=note||'Jual '+(a.houses===5?'hotel':'rumah')+' di '+a.name;break;
    case'gadai':from=BANK;to=pid;fx[pid]={d:mortgageVal(a)};patch={mortgaged:true};note=note||a.name;break;
    case'tebus':from=pid;to=BANK;fx[pid]={d:-mortgageVal(a)};patch={mortgaged:false};note=note||a.name;break;
    case'sewa':from=pid;to=a.owner;note=note||'Sewa '+a.name+(a.kind==='utilitas'?' (dadu '+opt.dice+')':'');break;
  }
  if(from!==BANK){const x=me(from);if(x.cash<amount)return{err:`Saldo ${x.p.name} ${fmt(x.cash)}, kurang ${fmt(amount-x.cash)}. Gadai aset atau jual bangunan dulu.`}}
  else if(C.bank<amount)return{err:`Kas bank hanya ${fmt(C.bank)}.`};
  const doc={type:k,from,to,amount,note,fx};
  if(a)doc.aid=a.id;if(patch)doc.undo={assets:[{aid:a.id,prev:{owner:a.owner,houses:a.houses,mortgaged:!!a.mortgaged}}]};
  return{doc,patches:patch?[{aid:a.id,patch}]:[],a};
}
/* ---------- mortgage (gadai/tebus) shared by bank & player ---------- */
function mgBlock(a){
  if(!a.owner)return'Aset belum dimiliki';
  if(a.mortgaged)return null;
  if(a.houses>0)return'Jual bangunannya dulu';
  if(a.kind==='properti'&&AS.some(x=>x.kind==='properti'&&x.group===a.group&&x.houses>0))return'Grup '+GROUPS[a.group]+' masih punya bangunan';
  return null;
}
function mgButton(a,cls){
  if(!a.owner||ended()||isOut(a.owner))return'';
  if(session?.role==='player'&&a.owner!==session.pid)return'';
  const why=mgBlock(a),tebus=a.mortgaged;
  return `<button class="${cls}" type="button" data-mg="${tebus?'tebus':'gadai'}" data-id="${a.id}" ${why?`disabled title="${esc(why)}"`:''}>${tebus?'Tebus '+fmt(Math.ceil(mortgageVal(a)*1.1)):'Gadai +'+fmt(mortgageVal(a))}</button>`;
}
async function doMortgage(k,aid){
  if(ended())return toast(lockedMsg);
  C=compute();const a=AS.find(x=>x.id===aid);if(!a||!a.owner)return;
  const pid=a.owner,isPlayer=session.role==='player';
  if(isPlayer&&pid!==session.pid)return;
  const why=k==='gadai'?mgBlock(a):null;if(why)return toast(why);
  const plan=planBank(k,pid,{amount:autoAmount(k,a),aid});if(plan.err)return toast(plan.err);
  const v=mortgageVal(a),amt=plan.doc.amount;
  const rows=[['Aset',esc(a.name)+' · '+KIND[a.kind]+(a.kind==='properti'?' '+GROUPS[a.group]:'')],['Pemilik',whoHtml(pid)],['Harga aset',fmt(a.price)],['Nilai gadai (50%)',fmt(v)],
    k==='tebus'?['Bunga 10%',fmt(amt-v)]:null,[k==='gadai'?'Diterima dari bank':'Dibayar ke bank',`<span class="num ${k==='gadai'?'in':'out'}">${fmt(amt)}</span>`],
    balRow(pid,k==='gadai'?amt:-amt),['Utang gadai',`${fmt(me(pid).debt)} → ${fmt(me(pid).debt+(k==='gadai'?v:-v))}`]];
  await confirmBox({title:k==='gadai'?'Gadaikan '+a.name+'?':'Tebus '+a.name+'?',rows,
    note:k==='gadai'?'Selama digadai, sewa aset ini tidak bisa ditagih dan aset tidak bisa dibangun atau dijual ke pemain lain.':'Setelah ditebus, sewa aset ini bisa ditagih lagi.',
    pin:isPlayer,ok:k==='gadai'?'Gadaikan':'Tebus sekarang',
    run:async h=>{if(isPlayer){const m=await request(k,{aid},h);if(!m)toast((k==='gadai'?'Digadai':'Ditebus')+': '+a.name);return m}C=compute();const p2=planBank(k,pid,{amount:autoAmount(k,AS.find(x=>x.id===aid)),aid});if(p2.err)return p2.err;
      try{const id=await writeTx(p2.doc,p2.patches);toast((k==='gadai'?'Digadai':'Ditebus')+': '+a.name+' · '+refOf(id))}catch(x){return errMsg(x)}}});
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-mg]');if(b&&!b.disabled&&session)doMortgage(b.dataset.mg,b.dataset.id)});
$('#paGadai').addEventListener('submit',e=>{
  e.preventDefault();const f=e.currentTarget;if(!guardPlayer(f))return;
  const a=AS.find(x=>x.id===$('#pmAsset').value);if(!a||a.owner!==session.pid)return showErr(ferr(f),'Pilih aset milik Anda.');
  const why=a.mortgaged?null:mgBlock(a);if(why)return showErr(ferr(f),why+'.');
  doMortgage(a.mortgaged?'tebus':'gadai',a.id);
});
function syncGadai(){
  const a=AS.find(x=>x.id===$('#pmAsset').value);
  if(!a){$('#pmHint').textContent='';$('#pmBtn').textContent='Lanjut ke konfirmasi';return}
  const why=a.mortgaged?null:mgBlock(a);
  $('#pmHint').innerHTML=a.mortgaged?`Sedang digadai · tebus dengan <b class="num">${esc(fmt(Math.ceil(mortgageVal(a)*1.1)))}</b>`:why?esc(why)+'.':`Bank membayar <b class="num">${esc(fmt(mortgageVal(a)))}</b> · utang gadai bertambah sama`;
  $('#pmBtn').textContent=a.mortgaged?'Tebus aset':'Gadaikan aset';
}
$('#pmAsset').addEventListener('change',syncGadai);
$('#txForm').addEventListener('submit',async e=>{
  e.preventDefault();if(ended())return showErr($('#fErr'),lockedMsg);
  C=compute();const k=$('#fType').value;
  const plan=planBank(k,$('#fFrom').value,{amount:$('#fAmt').value,aid:$('#fAsset').value,to:$('#fTo').value,note:$('#fNote').value.trim(),dice:$('#fDice').value});
  if(plan.err)return showErr($('#fErr'),plan.err);showErr($('#fErr'),'');
  const d=plan.doc,rows=[['Jenis',esc(TYPES[k].l)],['Dari → ke',whoHtml(d.from)+' → '+whoHtml(d.to)],plan.a?['Aset',esc(plan.a.name)+(k==='bangun'?' · menjadi '+(plan.a.houses+1===5?'hotel':(plan.a.houses+1)+' rumah'):'')]:null,['Jumlah',`<span class="num">${fmt(d.amount)}</span>`],d.note?['Keterangan',esc(d.note)]:null,
    d.from!==BANK?balRow(d.from,-d.amount):null,d.to!==BANK?balRow(d.to,d.amount):null,(d.from===BANK||d.to===BANK)?balRow(BANK,d.to===BANK?d.amount:-d.amount):null];
  const ok=await confirmBox({title:'Konfirmasi transaksi',rows,ok:'Catat transaksi',run:async()=>{C=compute();const p2=planBank(k,$('#fFrom').value,{amount:$('#fAmt').value,aid:$('#fAsset').value,to:$('#fTo').value,note:$('#fNote').value.trim(),dice:$('#fDice').value});if(p2.err)return p2.err;try{const id=await writeTx(p2.doc,p2.patches);toast('Tercatat '+refOf(id))}catch(x){return errMsg(x)}}});
  if(ok){$('#fNote').value='';$('#fAmt').value='';$('#fDice').value='';syncForm(false)}
});

/* ---------- bank: assets management ---------- */
let editingAsset=null;
function bAssets(){
  const f=$('#aFilter'),fv=f.value||'all';
  f.innerHTML='<option value="all">Semua aset</option><option value="free">Belum dimiliki</option><option value="mort">Sedang digadai</option><option value="properti">Properti</option><option value="stasiun">Stasiun</option><option value="utilitas">Utilitas</option>'+M.players.map(p=>`<option value="${p.id}">Milik ${esc(p.name)}</option>`).join('');
  f.value=[...f.options].some(o=>o.value===fv)?fv:'all';
  const q=$('#aSearch').value.trim().toLowerCase(),all=sortedAssets(),auc=activeAuction();
  const list=all.filter(a=>(f.value==='all'||(f.value==='free'?!a.owner:f.value==='mort'?a.mortgaged:KIND[f.value]?a.kind===f.value:a.owner===f.value))&&(!q||a.name.toLowerCase().includes(q)));
  // group overview
  $('#aGroups').innerHTML=Object.entries(GROUPS).map(([g,l])=>{const items=all.filter(a=>a.kind==='properti'&&a.group===g);if(!items.length)return'';
    const owners=[...new Set(items.map(a=>a.owner).filter(Boolean))],full=owners.length===1&&items.every(a=>a.owner===owners[0]);
    return `<div class="grp"><b><span class="gdot" style="--gc:var(--g-${g})"></span>${l}</b><div class="pips">${items.map(a=>`<i style="${a.owner?'background:'+pc(pOf(a.owner)):''}" title="${esc(a.name)}: ${esc(a.owner?nameOf(a.owner):'Bank')}"></i>`).join('')}</div><span class="muted">${full?'Lengkap · '+esc(nameOf(owners[0])):items.filter(a=>a.owner).length+'/'+items.length+' dimiliki'}</span></div>`}).join('')
    +['stasiun','utilitas'].map(k=>{const items=all.filter(a=>a.kind===k);if(!items.length)return'';return `<div class="grp"><b><span class="gdot" style="--gc:var(--g-${k})"></span>${KIND[k]}</b><div class="pips">${items.map(a=>`<i style="${a.owner?'background:'+pc(pOf(a.owner)):''}" title="${esc(a.name)}"></i>`).join('')}</div><span class="muted">${items.filter(a=>a.owner).length}/${items.length} dimiliki</span></div>`}).join('');
  $('#aTable').innerHTML=list.length?list.map(a=>{const e=rentEarned(a.id),inv=bookVal(a),i=all.indexOf(a);
    return `<tr><td class="num muted">${a.order||i+1}</td><td><span class="gdot" style="--gc:${gc(a)}"></span><b>${esc(a.name)}</b>${a.kind==='properti'?`<div class="muted small">${GROUPS[a.group]||''}</div>`:''}</td>
      <td>${KIND[a.kind]}</td><td class="amt num">${fmt(a.price)}</td><td class="amt num">${a.kind==='properti'?fmt(a.build):'–'}</td>
      <td class="rents">${esc(ladderText(a))}</td>
      <td>${a.owner?whoHtml(a.owner):'<span class="muted">Bank</span>'}</td>
      <td>${bldLabel(a)}${a.mortgaged?' <span class="chip warn">Digadai</span>':''}</td>
      <td class="amt num">${a.owner?(a.kind==='utilitas'?esc(fmt(a.rent[Math.min(AS.filter(x=>x.owner===a.owner&&x.kind==='utilitas'&&!x.mortgaged).length,2)-1]||0))+'×dadu':fmt(rentOf(a,AS))):'–'}</td>
      <td class="amt num">${e?fmt(e):'–'}</td><td class="amt num">${e?(e/inv*100).toLocaleString('id-ID',{maximumFractionDigits:0})+'%':'–'}</td>
      <td><div class="row" style="flex-wrap:nowrap">
        <button class="btn xs" type="button" data-asx="edit" data-id="${a.id}">Ubah</button>
        <button class="btn xs" type="button" data-asx="dup" data-id="${a.id}">Duplikat</button>
        <button class="btn xs ghost" type="button" data-asx="up" data-id="${a.id}" aria-label="Naikkan urutan" ${i===0?'disabled':''}>↑</button>
        <button class="btn xs ghost" type="button" data-asx="down" data-id="${a.id}" aria-label="Turunkan urutan" ${i===all.length-1?'disabled':''}>↓</button>
        ${!a.owner&&!auc&&!ended()?`<button class="btn xs" type="button" data-asx="auc" data-id="${a.id}">Lelang</button>`:''}
        ${a.owner?mgButton(a,'btn xs'):''}
        <button class="btn xs danger" type="button" data-asx="del" data-id="${a.id}" ${a.owner?'disabled title="Aset yang dimiliki pemain tidak bisa dihapus"':''}>Hapus</button>
      </div></td></tr>`}).join('')
    :`<tr><td colspan="12" class="muted" style="text-align:center;padding:20px">${AS.length?'Tidak ada aset untuk filter ini.':'Belum ada aset. Klik <b>+ Tambah aset</b> atau <b>Tambah aset standar</b>.'}</td></tr>`;
}
$('#aFilter').addEventListener('change',bAssets);$('#aSearch').addEventListener('input',bAssets);
function rentInputs(kind,vals,P='a'){
  const n=kind==='properti'?6:kind==='stasiun'?4:2,lbl=rentLabels({kind});
  $('#'+P+'RentLegend').textContent=kind==='utilitas'?'Pengali sewa (× total dadu)':'Harga sewa';
  $('#'+P+'Rents').innerHTML=Array.from({length:n},(_,i)=>`<label for="${P}R${i}">${lbl[i]}<input id="${P}R${i}" class="num" type="number" min="0" step="1" value="${vals&&vals[i]!=null?vals[i]:''}"></label>`).join('');
  $('#'+P+'GroupWrap').hidden=kind!=='properti';$('#'+P+'BuildWrap').hidden=kind!=='properti';
}
/* reads an asset form (prefix a = room, tp = template) → {data} or {err} */
function readAssetForm(P,names,selfName){
  const kind=$('#'+P+'Kind').value,name=$('#'+P+'Name').value.trim(),price=Math.round(+$('#'+P+'Price').value),build=kind==='properti'?Math.round(+$('#'+P+'Build').value):0;
  const rent=$$('#'+P+'Rents input').map(i=>Math.round(+i.value)),group=kind==='properti'?$('#'+P+'Group').value:'';
  if(!name)return{err:'Isi nama aset.'};
  if(names.some(n=>n.toLowerCase()===name.toLowerCase()&&n.toLowerCase()!==(selfName||'').toLowerCase()))return{err:'Nama aset sudah dipakai.'};
  if(!(price>0))return{err:'Harga beli harus lebih dari 0.'};
  if(kind==='properti'&&!(build>0))return{err:'Isi biaya per rumah/hotel.'};
  if(rent.some(v=>!(v>=0))||!rent.some(v=>v>0))return{err:'Lengkapi harga sewa.'};
  return{data:{name,kind,group,price,build,rent}};
}
function fillAssetForm(P,a,nameOverride){
  $('#'+P+'Group').innerHTML=Object.entries(GROUPS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');
  $('#'+P+'Name').value=nameOverride??(a?.name||'');$('#'+P+'Kind').value=a?.kind||'properti';$('#'+P+'Group').value=a?.group||'coklat';
  $('#'+P+'Price').value=a?.price??'';$('#'+P+'Build').value=a?.build??'';
  rentInputs($('#'+P+'Kind').value,a?.rent,P);
}
function openAssetForm(a,copy){
  editingAsset=copy?null:(a||null);const f=$('#aForm');f.hidden=false;
  $('#aFormTitle').textContent=editingAsset?'Ubah aset: '+a.name:copy?'Duplikat dari '+a.name:'Tambah aset';
  $('#aGroup').innerHTML=Object.entries(GROUPS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');
  $('#aName').value=a?(copy?a.name+' 2':a.name):'';$('#aKind').value=a?.kind||'properti';$('#aGroup').value=a?.group||'coklat';
  $('#aPrice').value=a?.price??'';$('#aBuild').value=a?.build??'';
  rentInputs($('#aKind').value,a?.rent);
  $('#aFormHint').textContent=editingAsset?.owner?'Aset ini dimiliki '+nameOf(editingAsset.owner)+'. Mengubah harga tidak mengubah nilai buku yang sudah tercatat, sehingga rekonsiliasi bisa menunjukkan selisih.':'';
  showErr($('#aErr'),'');f.scrollTop=0;focusSoft($('#aName'));
}
$('#aAddBtn').addEventListener('click',()=>openAssetForm(null));
$('#aCancel').addEventListener('click',()=>{$('#aForm').hidden=true});
$('#aKind').addEventListener('change',()=>rentInputs($('#aKind').value,null));
$('#aStd').addEventListener('click',()=>{
  dialog({priority:true,title:'Tambah aset dari template',
    html:`<label for="atTpl">Template<select id="atTpl"></select></label><label class="check" for="atScale"><input id="atScale" type="checkbox" checked> <span id="atScaleLbl">Sesuaikan harga dengan gaji room</span></label><p class="hint" id="atHint"></p><p class="err" id="atErr" hidden></p>`,
    mount:d=>{fillTplSelect(d.querySelector('#atTpl'),false);const upd=()=>{const t=tplById(d.querySelector('#atTpl').value),f=t&&d.querySelector('#atScale').checked&&M.salary>0?M.salary/(t.base||200):1,have=new Set(AS.map(a=>a.name.toLowerCase())),miss=t?tplAssets(t,f).filter(a=>!have.has(a.name.toLowerCase())):[];
      d.querySelector('#atScaleLbl').textContent='Sesuaikan harga dengan gaji room (×'+f.toLocaleString('id-ID',{maximumFractionDigits:4})+')';
      d.querySelector('#atHint').textContent=miss.length?miss.length+' aset belum ada di room ini: '+miss.map(a=>a.name).join(', '):'Semua aset di template ini sudah ada di room.'};
      d.querySelector('#atTpl').onchange=upd;d.querySelector('#atScale').onchange=upd;upd()},
    actions:[{label:'Lanjut',cls:'primary',fn:async d=>{
      const t=tplById(d.querySelector('#atTpl').value);if(!t)return showErr(d.querySelector('#atErr'),'Pilih template.'),false;
      const f=d.querySelector('#atScale').checked&&M.salary>0?M.salary/(t.base||200):1,have=new Set(AS.map(a=>a.name.toLowerCase())),miss=tplAssets(t,f).filter(a=>!have.has(a.name.toLowerCase()));
      if(!miss.length)return showErr(d.querySelector('#atErr'),'Tidak ada aset baru untuk ditambahkan.'),false;
      const base=Math.max(0,...AS.map(a=>a.order||0));
      const ok=await confirmBox({title:'Tambah '+miss.length+' aset ke room ini?',rows:[['Template',esc(t.name)],['Aset',esc(miss.map(a=>a.name).join(', '))],['Skala harga','×'+f.toLocaleString('id-ID',{maximumFractionDigits:4})]],note:'Hanya berlaku untuk room ini.',ok:'Tambahkan',
        run:async()=>{try{for(let i=0;i<miss.length;i+=7)await Promise.all(miss.slice(i,i+7).map(({id,...a},j)=>col('assets').doc().set(Object.assign(a,{order:base+i+j+1,template:t.name}))));toast(miss.length+' aset ditambahkan')}catch(x){return errMsg(x)}}});
      if(!ok)return false;
    }},{label:'Batal',cls:'ghost'}]});
});
$('#aSaveTpl').addEventListener('click',()=>{
  if(!AS.length)return toast('Daftar aset room ini masih kosong.');
  dialog({priority:true,title:'Simpan daftar aset sebagai template',
    html:`<label for="stName">Nama template<input id="stName" type="text" maxlength="40" value="${esc(M.name+' · aset')}"></label><p class="hint">Template berisi ${AS.length} aset dengan harga saat ini (gaji acuan ${esc(fmt(M.salary||200))}). Status kepemilikan tidak ikut disimpan.</p><p class="err" id="stErr" hidden></p>`,
    actions:[{label:'Lanjut',cls:'primary',fn:async d=>{
      const n=d.querySelector('#stName').value.trim();if(!n)return showErr(d.querySelector('#stErr'),'Isi nama template.'),false;
      if(tplList().some(t=>t.name.toLowerCase()===n.toLowerCase()))return showErr(d.querySelector('#stErr'),'Nama template sudah dipakai.'),false;
      const ok=await confirmBox({title:'Simpan template "'+n+'"?',rows:[['Jumlah aset',String(AS.length)],['Gaji acuan',fmt(M.salary||200)]],note:'Template baru muncul di halaman depan dan bisa dipakai room lain.',ok:'Simpan template',
        run:async()=>{try{await db.collection('templates').doc().set({name:n,base:M.salary||200,assets:sortedAssets().map(stripAsset),created:Date.now(),updated:Date.now()});toast('Template "'+n+'" disimpan')}catch(x){return errMsg(x)}}});
      if(!ok)return false;
    }},{label:'Batal',cls:'ghost'}]});
});
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-asx]');if(!b||b.disabled)return;
  const all=sortedAssets(),a=AS.find(x=>x.id===b.dataset.id);if(!a)return;
  const act=b.dataset.asx;
  if(act==='edit')openAssetForm(a);
  else if(act==='dup')openAssetForm(a,true);
  else if(act==='up'||act==='down'){
    const i=all.indexOf(a),j=act==='up'?i-1:i+1,o=all[j];if(!o)return;
    const oa=a.order||i+1,ob=o.order||j+1;
    try{await col('assets').doc(a.id).update({order:ob===oa?ob+(act==='up'?-1:1):ob});await col('assets').doc(o.id).update({order:oa})}catch(x){toast(errMsg(x))}
  }else if(act==='del'){
    await confirmBox({title:'Hapus aset '+a.name+'?',rows:[['Jenis',KIND[a.kind]],['Harga',fmt(a.price)],['Sewa terkumpul',fmt(rentEarned(a.id))]],note:'Riwayat transaksi aset ini tetap ada di buku besar.',danger:true,ok:'Hapus aset',
      run:async()=>{try{await col('assets').doc(a.id).delete();toast('Aset '+a.name+' dihapus')}catch(x){return errMsg(x)}}});
  }else if(act==='auc'){setBTab('lelang');$('#aucAsset').value=a.id;$('#aucMin').value=Math.max(1,Math.round(a.price/2));focusSoft($('#aucAsset'))}
});
$('#aForm').addEventListener('submit',async e=>{
  e.preventDefault();const er=$('#aErr');
  const kind=$('#aKind').value,name=$('#aName').value.trim(),price=Math.round(+$('#aPrice').value),build=kind==='properti'?Math.round(+$('#aBuild').value):0;
  const rent=$$('#aRents input').map(i=>Math.round(+i.value)),group=kind==='properti'?$('#aGroup').value:'';
  if(!name)return showErr(er,'Isi nama aset.');
  if(AS.some(a=>a.name.toLowerCase()===name.toLowerCase()&&a.id!==editingAsset?.id))return showErr(er,'Nama aset sudah dipakai.');
  if(!(price>0))return showErr(er,'Harga beli harus lebih dari 0.');
  if(kind==='properti'&&!(build>0))return showErr(er,'Isi biaya per rumah/hotel.');
  if(rent.some(v=>!(v>=0))||!rent.some(v=>v>0))return showErr(er,'Lengkapi harga sewa.');
  if(editingAsset&&editingAsset.kind!==kind&&editingAsset.houses)return showErr(er,'Jual bangunan dulu sebelum mengubah jenis aset.');
  showErr(er,'');
  const data={name,kind,group,price,build,rent},ea=editingAsset;
  const rows=[['Nama',esc(name)],['Jenis',KIND[kind]+(group?' · '+GROUPS[group]:'')],['Harga',fmt(price)+(ea&&ea.price!==price?' (sebelumnya '+fmt(ea.price)+')':'')],kind==='properti'?['Biaya bangun',fmt(build)]:null,['Sewa',esc(rent.map(v=>compact(v)).join(' · '))]];
  await confirmBox({title:ea?'Simpan perubahan aset?':'Tambah aset baru?',rows,warn:ea?.owner&&ea.price!==price?'Aset ini sudah dimiliki. Nilai buku lama tidak ikut berubah.':'',ok:ea?'Simpan':'Tambah aset',
    run:async()=>{try{
      if(ea){await col('assets').doc(ea.id).update(data);toast('Aset '+name+' diperbarui')}
      else{const order=Math.max(0,...AS.map(a=>a.order||0))+1;await col('assets').doc().set(Object.assign(data,{order,owner:null,houses:0,mortgaged:false}));toast('Aset '+name+' ditambahkan')}
      $('#aForm').hidden=true;
    }catch(x){return errMsg(x)}}});
});

/* ---------- bank: auctions & offers ---------- */
function bAuction(){
  const a=activeAuction(),box=$('#bAuction');
  const free=sortedAssets().filter(x=>!x.owner),sv=$('#aucAsset').value;
  $('#aucAsset').innerHTML=free.length?free.map(x=>`<option value="${x.id}">${esc(x.name)} · ${fmt(x.price)}</option>`).join(''):'<option value="">Semua aset sudah dimiliki</option>';
  if(free.some(x=>x.id===sv))$('#aucAsset').value=sv;
  if(!$('#aucMin').value){const f=AS.find(x=>x.id===$('#aucAsset').value);if(f)$('#aucMin').value=Math.max(1,Math.round(f.price/2))}
  $('#aucForm').hidden=!!a||ended();
  if(!a){const last=AU.filter(x=>x.status!=='buka').sort((p,q)=>(q.at||0)-(p.at||0))[0];
    box.innerHTML=last?`<p class="muted small">Lelang terakhir: ${esc(aName(last.aid))} · ${last.status==='selesai'?'dimenangkan '+esc(nameOf(last.winner))+' '+fmt(last.price):'dibatalkan'}</p>`:'<div class="empty">Belum ada lelang berjalan.</div>';return}
  const as=AS.find(x=>x.id===a.aid),bids=bidsOf(a);
  box.innerHTML=`<div class="offer need"><div class="meta"><b><span class="gdot" style="--gc:${as?gc(as):'var(--muted)'}"></span>${esc(as?.name||'Aset')}</b><span class="chip warn">Berlangsung</span></div>
    <p class="small">Harga awal ${fmt(a.min)} · kelipatan ${fmt(stepOf())} · harga di daftar ${as?fmt(as.price):'–'}</p>
    <div class="bids">${bids.length?bids.map(b=>`<div><span>${whoHtml(b.pid)}</span><span class="num">${fmt(b.v)}</span></div>`).join(''):'<p class="muted small">Belum ada tawaran.</p>'}</div>
    <div class="row"><button class="btn primary sm" type="button" id="aucClose" ${bids.length?'':'disabled'}>Tutup & tetapkan pemenang</button><button class="btn danger sm" type="button" id="aucCancel">Batalkan lelang</button></div></div>`;
  $('#aucClose').onclick=()=>closeAuction(a.id);
  $('#aucCancel').onclick=()=>confirmBox({title:'Batalkan lelang?',rows:[['Aset',esc(as?.name||'')],['Tawaran masuk',String(bids.length)]],danger:true,ok:'Batalkan lelang',run:async()=>{try{await col('auctions').doc(a.id).update({status:'batal',closedAt:Date.now()});toast('Lelang dibatalkan')}catch(x){return errMsg(x)}}});
}
$('#aucAsset').addEventListener('change',()=>{const f=AS.find(x=>x.id===$('#aucAsset').value);if(f)$('#aucMin').value=Math.max(1,Math.round(f.price/2))});
$('#aucForm').addEventListener('submit',async e=>{
  e.preventDefault();const er=$('#aucErr'),a=AS.find(x=>x.id===$('#aucAsset').value),min=Math.round(+$('#aucMin').value);
  if(ended())return showErr(er,lockedMsg);
  if(activeAuction())return showErr(er,'Masih ada lelang yang berjalan.');
  if(!a||a.owner)return showErr(er,'Pilih aset yang belum dimiliki.');
  if(!(min>0))return showErr(er,'Harga awal harus lebih dari 0.');
  showErr(er,'');
  await confirmBox({title:'Buka lelang '+a.name+'?',rows:[['Aset',esc(a.name)],['Harga di daftar',fmt(a.price)],['Harga awal',fmt(min)],['Kelipatan',fmt(stepOf())],['Peserta',esc(activePlayers().map(p=>p.name).join(', '))]],ok:'Buka lelang',
    run:async()=>{try{await col('auctions').doc().set({aid:a.id,status:'buka',min,bids:{},at:Date.now()});toast('Lelang '+a.name+' dibuka');$('#aucMin').value=''}catch(x){return errMsg(x)}}});
});
async function closeAuction(id){
  const a=AU.find(x=>x.id===id);if(!a)return;C=compute();
  const as=AS.find(x=>x.id===a.aid),bids=bidsOf(a).filter(b=>!isOut(b.pid));
  const win=bids.find(b=>me(b.pid).cash>=b.v);
  if(!as||as.owner)return toast('Aset sudah tidak tersedia.');
  if(!win)return toast('Tidak ada penawar dengan saldo cukup.');
  const skipped=bids.slice(0,bids.indexOf(win)).map(b=>nameOf(b.pid));
  await confirmBox({title:'Tetapkan pemenang lelang?',rows:[['Aset',esc(as.name)],['Pemenang',whoHtml(win.pid)],['Harga',`<span class="num">${fmt(win.v)}</span>`],balRow(win.pid,-win.v),balRow(BANK,win.v)],warn:skipped.length?'Dilewati karena saldo tidak cukup: '+skipped.join(', '):'',ok:'Tetapkan pemenang',
    run:async()=>{try{
      const tid=await writeTx({type:'lelang',from:win.pid,to:BANK,amount:win.v,aid:as.id,note:'Lelang '+as.name,fx:{[win.pid]:{a:as.price}},undo:{assets:[{aid:as.id,prev:{owner:null,houses:0,mortgaged:false}}]}},[{aid:as.id,patch:{owner:win.pid,houses:0,mortgaged:false}}]);
      await col('auctions').doc(id).update({status:'selesai',winner:win.pid,price:win.v,txId:tid,closedAt:Date.now()});toast(as.name+' dimenangkan '+nameOf(win.pid));
    }catch(x){return errMsg(x)}}});
}
function bOffers(){
  const list=OF.slice().sort((a,b)=>(b.upd||b.at||0)-(a.upd||a.at||0));
  const active=list.filter(o=>ACTIVE.includes(o.status)),done=list.filter(o=>!active.includes(o)).slice(0,8);
  $('#bOffers').innerHTML=active.length||done.length?[...active,...done].map(o=>offerCard(o,null)).join(''):'<div class="empty">Belum ada penawaran. Pemain mengajukan jual, tukar, atau tagihan dari aplikasinya.</div>';
}

/* ---------- bank: ledger & reconciliation ---------- */
function bLedger(){
  const lf=$('#lFilter'),lv=lf.value||'all';
  lf.innerHTML='<option value="all">Semua transaksi</option><option value="bank">Hanya yang melibatkan bank</option><option value="rev">Koreksi</option>'+M.players.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');
  lf.value=[...lf.options].some(o=>o.value===lv)?lv:'all';const f=lf.value;
  let rows=TX.slice().sort(txSort).reverse().filter(t=>f==='all'||(f==='bank'?(t.from===BANK||t.to===BANK):f==='rev'?(t.type==='koreksi'||t.reversed):(t.from===f||t.to===f)));
  const total=rows.length;if(!bShowAll)rows=rows.slice(0,25);
  $('#bLedger').innerHTML=rows.length?rows.map(t=>{
    const b=t.to===BANK?`<span class="in">+${fmt(t.amount)}</span>`:t.from===BANK?`<span class="out">−${fmt(t.amount)}</span>`:`<span class="muted">${fmt(t.amount)}</span>`;
    return `<tr class="${t.reversed?'rev':''}"><td class="num muted">${refOf(t.id)}</td><td class="num">${t.r}</td><td><span class="tchip">${TYPES[t.type]?.l||esc(t.type)}</span>${t.reversed?' <span class="chip neutral">Dikoreksi</span>':''}</td><td>${whoHtml(t.from)} → ${whoHtml(t.to)}</td><td class="note-cell">${esc(t.note)}${t.by&&t.by!=='bank'?' · oleh '+esc(nameOf(t.by)):''}</td><td class="amt num">${b}</td></tr>`}).join('')
    :'<tr><td colspan="6" class="muted" style="text-align:center;padding:20px">Belum ada transaksi untuk filter ini.</td></tr>';
  $('#bMore').hidden=total<=25;$('#bMore').textContent=bShowAll?'Tampilkan 25 terbaru':'Tampilkan semua ('+total+')';
}
$('#lFilter').addEventListener('change',bLedger);
$('#bMore').addEventListener('click',()=>{bShowAll=!bShowAll;bLedger()});
function bRecon(){
  // double-entry on cash accounts: every tx debits the receiver and credits the sender
  const acc={};const add=(k,d,c)=>{acc[k]=acc[k]||{d:0,c:0};acc[k].d+=d;acc[k].c+=c};
  add('BANK',M.bankTotal,0);
  for(const t of TX){add(t.to,t.amount,0);add(t.from,0,t.amount)}
  const keys=['BANK',...M.players.map(p=>p.id)];let D=0,K=0;
  $('#recTable').innerHTML=keys.map(k=>{const a=acc[k]||{d:0,c:0};D+=a.d;K+=a.c;return `<tr><td>${k==='BANK'?'Kas bank (termasuk uang awal '+fmt(M.bankTotal)+')':'Kas '+esc(nameOf(k))}</td><td class="amt num">${fmt(a.d)}</td><td class="amt num">${fmt(a.c)}</td><td class="amt num">${fmt(a.d-a.c)}</td></tr>`}).join('');
  $('#recFoot').innerHTML=`<tr><td>Total</td><td class="amt num">${fmt(D)}</td><td class="amt num">${fmt(K)}</td><td class="amt num">${fmt(D-K)} ${D-K===M.bankTotal?'<span class="chip ok">= total uang</span>':'<span class="chip bad">≠ total uang</span>'}</td></tr>`;
  const rc=reconcile();
  $('#recAssets').innerHTML=rc.rows.map(r=>`<tr><td>${whoHtml(r.p.id)}</td><td class="amt num">${fmt(r.x.asset)}</td><td class="amt num">${fmt(r.listA)}</td><td class="amt num">${fmt(r.x.debt)}</td><td class="amt num">${fmt(r.listD)}</td><td>${r.ok?'<span class="chip ok">Cocok</span>':'<span class="chip bad">Selisih '+fmt(r.listA-r.x.asset)+'</span>'}</td></tr>`).join('');
  $('#recChip').innerHTML=rc.ok&&D-K===M.bankTotal?'<span class="chip ok">Seimbang</span>':'<span class="chip bad">Ada selisih</span>';
}

/* ---------- bank: PIN management & sharing ---------- */
const revealed={};
function bPins(){
  $('#pinTable').innerHTML=M.players.map(p=>{const d=PINS[p.id]||{},changed=!!d.changed,shown=revealed[p.id];
    const pinCell=changed?'<span class="muted">Tersembunyi</span>':!d.enc?'<span class="muted">Tidak tersedia</span>':shown?`<b class="num" style="letter-spacing:.2em">${esc(shown)}</b>`:'<span class="num muted">••••</span>';
    return `<tr><td>${whoHtml(p.id)}</td><td>${p.uid?'<span class="chip ok">Terikat</span>':'<span class="chip neutral">Belum masuk</span>'}</td><td>${changed?'<span class="chip neutral">Sudah diubah pemain</span>':'<span class="chip ok">PIN awal dari bank</span>'}</td><td>${pinCell}</td><td><div class="row" style="flex-wrap:nowrap">
      ${!changed&&d.enc?`<button class="btn xs" type="button" data-pinx="show" data-id="${p.id}">${shown?'Sembunyikan':'Lihat'}</button>`:''}
      <button class="btn xs danger" type="button" data-pinx="reset" data-id="${p.id}">Reset PIN</button>${p.uid?`<button class="btn xs" type="button" data-pinx="unbind" data-id="${p.id}">Lepas ikatan</button>`:''}</div></td></tr>`}).join('');
  const link=APP_URL+'#r-'+M.id;
  if($('#qrLink').textContent!==link){$('#qrLink').textContent=link;$('#qrBox').innerHTML='';
    try{new QRCode($('#qrBox'),{text:link,width:180,height:180,colorDark:'#13211A',colorLight:'#FFFFFF',correctLevel:QRCode.CorrectLevel.M})}catch(e){$('#qrBox').innerHTML='<p class="muted small" style="color:#5A6B60">QR tidak dapat dibuat. Bagikan tautan di bawah.</p>'}}
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-pinx]');if(!b)return;const pid=b.dataset.id,d=PINS[pid]||{};
  if(b.dataset.pinx==='unbind'){
    await confirmBox({title:'Lepas ikatan perangkat '+nameOf(pid)+'?',rows:[['Pemain',whoHtml(pid)],['Status','Terikat ke satu perangkat']],note:'Perangkat yang sedang memakai slot ini akan keluar. Slot bisa dipakai lagi oleh siapa pun yang tahu PIN-nya, jadi reset PIN juga jika perlu.',ok:'Lepas ikatan',danger:true,
      run:async()=>{try{await roomDoc(M.id).update({players:M.players.map(x=>{if(x.id!==pid)return x;const{uid,...rest}=x;return rest})});toast('Ikatan '+nameOf(pid)+' dilepas')}catch(x){return errMsg(x)}}});
    return;
  }
  if(b.dataset.pinx==='show'){
    if(revealed[pid]){delete revealed[pid];bPins();return}
    if(!session.k)return toast('Keluar lalu masuk lagi sebagai bank untuk melihat PIN.');
    const v=await decPin(session.k,d.enc);if(!v)return toast('PIN tidak bisa dibuka dengan kunci bank saat ini.');
    revealed[pid]=v;bPins();setTimeout(()=>{if(revealed[pid]===v){delete revealed[pid];if(bTab==='pin')bPins()}},15000);
  }else{
    dialog({priority:true,title:'Reset PIN '+nameOf(pid),
      html:`<p class="muted small">PIN baru bisa dilihat bank sampai pemain menggantinya sendiri.</p><div class="row" style="align-items:flex-end"><label for="rpPin" style="flex:1">PIN baru<input id="rpPin" class="pin" type="text" inputmode="numeric" maxlength="6" autocomplete="off" value="${randPin()}"></label><button class="btn sm" type="button" id="rpRand">Acak</button></div><p class="err" id="rpErr" hidden></p>`,
      mount:dd=>{dd.querySelector('#rpRand').onclick=()=>{dd.querySelector('#rpPin').value=randPin()}},
      actions:[{label:'Lanjut',cls:'primary',fn:async dd=>{
        const v=dd.querySelector('#rpPin').value.trim();if(!pinOk(v))return showErr(dd.querySelector('#rpErr'),'PIN harus 4–6 angka.'),false;
        const ok=await confirmBox({title:'Reset PIN '+nameOf(pid)+'?',rows:[['Pemain',whoHtml(pid)],['PIN baru',`<b class="num">${esc(v)}</b>`],['Status',d.changed?'PIN pilihan pemain akan diganti':'Mengganti PIN awal']],note:'Pemain yang sedang masuk tetap masuk sampai keluar. Beritahu PIN baru secara langsung.',ok:'Reset PIN',danger:true,
          run:async()=>{try{await pinDoc(M.id,pid).set({h:await hashPin(M.id,pid,v),enc:await encPin(session.k,v),changed:false});delete revealed[pid];toast('PIN '+nameOf(pid)+' direset')}catch(x){return errMsg(x)}}});
        if(!ok)return false;
      }},{label:'Batal',cls:'ghost'}]});
  }
});
$('#qrCopy').addEventListener('click',async()=>{const t=$('#qrLink').textContent;try{await navigator.clipboard.writeText(t);toast('Tautan disalin')}catch(e){const r=document.createRange();r.selectNodeContents($('#qrLink'));const s=getSelection();s.removeAllRanges();s.addRange(r);toast('Tekan salin untuk menyalin tautan')}});
$('#bankPinForm').addEventListener('submit',async e=>{
  e.preventDefault();const er=$('#bpErr'),o=$('#bpOld').value.trim(),n=$('#bpNew').value.trim(),n2=$('#bpNew2').value.trim();
  if(!pinOk(n))return showErr(er,'PIN baru harus 4–6 angka.');if(n!==n2)return showErr(er,'Ulangi PIN baru dengan angka yang sama.');
  const ref=pinDoc(M.id,'bank');let cur0;try{cur0=await ref.get()}catch(x){return showErr(er,errMsg(x))}
  if(!cur0.exists||cur0.data().h!==await hashPin(M.id,'bank',o))return showErr(er,'PIN bank sekarang salah.');
  showErr(er,'');const visible=M.players.filter(p=>PINS[p.id]&&!PINS[p.id].changed&&PINS[p.id].enc);
  await confirmBox({title:'Ganti PIN bank?',rows:[['PIN pemain yang dienkripsi ulang',String(visible.length)]],note:'Perangkat bank lain akan diminta masuk ulang.',ok:'Ganti PIN bank',
    run:async()=>{try{
      const oldK=await bankKey(M.id,o),newK=await bankKey(M.id,n);
      for(const p of visible){const v=await decPin(oldK,PINS[p.id].enc);if(v)await pinDoc(M.id,p.id).update({enc:await encPin(newK,v)})}
      const h=await hashPin(M.id,'bank',n);await ref.set({h});session.h=h;session.k=newK;setSession(session);$('#bankPinForm').reset();toast('PIN bank diganti');
    }catch(x){return errMsg(x)}}});
});

/* ---------- bank: settings ---------- */
let sEd=null;
const hasActivity=pid=>TX.some(t=>t.type!=='modal'&&(t.from===pid||t.to===pid))||AS.some(a=>a.owner===pid)||OF.some(o=>o.seller===pid||o.buyer===pid);
function openSet(){
  $('#sName').value=M.name;curPicker($('#sCur'),'scur',M.cur);$('#sSalary').value=M.salary;$('#sFine').value=fineOf();
  $('#sLock').textContent='Modal awal '+fmt(M.start)+' dan total uang bank '+fmt(M.bankTotal)+' ditetapkan saat room dibuat.';
  sEd=editor($('#sPlayers'),M.players.map(p=>({id:p.id,name:p.name,c:p.c,locked:hasActivity(p.id)})),{prefix:'s',addBtn:$('#sAdd'),newNote:'Pemain baru: mendapat modal awal dan PIN acak'});
  showErr($('#sErr'),'');
  $('#bEndBtn').textContent=ended()?'Lanjutkan permainan':'Akhiri permainan';
}
$('#sReset').addEventListener('click',openSet);
$('#bNav').addEventListener('click',e=>{if(e.target.closest('[data-tab="atur"]'))openSet()});
$('#setForm').addEventListener('submit',async e=>{
  e.preventDefault();const er=$('#sErr');
  let msg=sEd.validate();const salary=Math.round(+$('#sSalary').value),fine=Math.round(+$('#sFine').value);
  if(!msg&&!(salary>=0))msg='Gaji per putaran tidak boleh negatif.';
  if(!msg&&!(fine>=0))msg='Denda tidak boleh negatif.';
  const newRows=sEd.rows.filter(r=>!r.id);C=compute();
  if(!msg&&newRows.length&&C.bank<M.start*newRows.length)msg='Kas bank '+fmt(C.bank)+' tidak cukup untuk modal '+newRows.length+' pemain baru.';
  if(msg)return showErr(er,msg);showErr(er,'');
  const removed=M.players.filter(p=>!sEd.rows.some(r=>r.id===p.id)),renamed=sEd.rows.filter(r=>r.id&&pOf(r.id).name!==r.name.trim());
  const ck=pickedCur($('#sCur'));
  const rows=[['Nama room',esc($('#sName').value.trim()||M.name)],['Mata uang',CUR[ck].sym+' '+ck],['Gaji per putaran',fmt(salary,CUR[ck])],['Denda penjara',fmt(fine,CUR[ck])],
    newRows.length?['Pemain baru',esc(newRows.map(r=>r.name.trim()).join(', '))+' · modal '+fmt(M.start)]:null,removed.length?['Dihapus',esc(removed.map(p=>p.name).join(', '))]:null,renamed.length?['Ganti nama',esc(renamed.map(r=>pOf(r.id).name+' → '+r.name.trim()).join(', '))]:null];
  await confirmBox({title:'Simpan pengaturan?',rows,ok:'Simpan',run:async()=>{try{
    let pseq=M.pseq||M.players.length;
    const players=sEd.rows.map(r=>r.id?Object.assign({},pOf(r.id),{name:r.name.trim(),c:r.c}):{id:'p'+(++pseq),name:r.name.trim(),c:r.c,_new:true});
    const writes=[],fresh=[];
    for(const p of players.filter(p=>p._new)){const pin=randPin();fresh.push(p.name+': '+pin);writes.push(pinDoc(M.id,p.id).set({h:await hashPin(M.id,p.id,pin),enc:await encPin(session.k,pin),changed:false}));
      writes.push(col('tx').doc().set({at:Date.now(),r:M.round||0,type:'modal',from:BANK,to:p.id,amount:M.start,note:M.round?'Modal awal (bergabung putaran '+M.round+')':'Modal awal',fx:{},by:'bank'}))}
    for(const p of removed){TX.filter(t=>t.to===p.id&&t.type==='modal').forEach(t=>writes.push(col('tx').doc(t.id).delete()));writes.push(pinDoc(M.id,p.id).delete())}
    await roomDoc(M.id).update({name:$('#sName').value.trim()||M.name,cur:ck,salary,fine,pseq,players:players.map(({_new,...p})=>p)});
    await Promise.all(writes);
    $('#fType').innerHTML='';sEd=null;toast('Pengaturan disimpan'+(fresh.length?' · PIN pemain baru ada di tab PIN':''));
  }catch(x){return errMsg(x)}}});
});
$('#bEndBtn').addEventListener('click',async()=>{
  const en=ended();
  await confirmBox({title:en?'Lanjutkan permainan?':'Akhiri permainan?',rows:[['Putaran',String(M.round||0)],['Pemimpin',esc(standings()[0]?.x.p.name||'–')]],note:en?'Transaksi bisa dicatat lagi.':'Transaksi dikunci dan semua pemain melihat klasemen akhir.',ok:en?'Lanjutkan':'Akhiri permainan',
    run:async()=>{try{await roomDoc(M.id).update({ended:!en,endedAt:Date.now()});toast(en?'Permainan dilanjutkan':'Permainan diakhiri');if(!en)setBTab('akhir');else $('#bEndBtn').textContent='Akhiri permainan'}catch(x){return errMsg(x)}}});
});
$('#sDelete').addEventListener('click',async()=>{
  const rid=M.id,name=M.name;
  await confirmBox({title:'Hapus room "'+name+'"?',rows:[['Transaksi',String(TX.length)],['Aset',String(AS.length)],['Pemain',String(M.players.length)]],warn:'Semua data room ini dihapus permanen dan tidak bisa dikembalikan.',danger:true,ok:'Hapus permanen',
    run:async()=>{try{
      const dels=[...TX.map(t=>col('tx').doc(t.id)),...AS.map(a=>col('assets').doc(a.id)),...OF.map(o=>col('offers').doc(o.id)),...AU.map(a=>col('auctions').doc(a.id)),...Object.keys(ST).map(id=>col('state').doc(id)),...['bank',...M.players.map(p=>p.id)].map(id=>pinDoc(rid,id)),...[...DONE].map(id=>col('done').doc(id)),db.doc('rooms/'+rid+'/lock/proc')];
      unsub.forEach(u=>u());unsub=[];
      for(let i=0;i<dels.length;i+=8)await Promise.all(dels.slice(i,i+8).map(r=>r.delete()));
      await roomDoc(rid).delete();setTimeout(()=>{logout();toast('Room "'+name+'" dihapus')},0);
    }catch(x){return errMsg(x)}}});
});

/* ---------- table screen ---------- */
$('#bTvBtn').addEventListener('click',()=>{show('table');schedule()});
$('#tExit').addEventListener('click',()=>{try{document.fullscreenElement&&document.exitFullscreen()}catch(e){}show('bank');schedule()});
$('#tFull').addEventListener('click',async()=>{try{await document.documentElement.requestFullscreen()}catch(e){toast('Layar penuh tidak tersedia di sini')}});
function renderTable(){
  $('#tName').textContent=M.name;$('#tSeal').textContent=cur().sym;$('#tRound').textContent=M.round||0;$('#tBank').textContent=fmt(C.bank);
  const st=standings();
  $('#tRank').innerHTML=st.map(s=>`<div style="--pc:${pc(s.x.p)}"><span class="pos">${s.rank}</span><span class="token">${esc((s.x.p.name[0]||'?').toUpperCase())}</span><span style="flex:1">${esc(s.x.p.name)}</span><span class="muted small">${s.assets} aset${inJail(s.x.p.id)?' · penjara':''}${isOut(s.x.p.id)?' · bangkrut':''}</span></div>`).join('');
  const a=activeAuction();$('#tAucWrap').hidden=!a;
  if(a){const top=bidsOf(a)[0];$('#tAuc').innerHTML=esc(aName(a.aid))+' · '+(top?esc(nameOf(top.pid))+' '+esc(fmt(top.v)):'belum ada tawaran')}
  $('#tFeed').innerHTML=TX.filter(t=>t.type!=='modal').sort(txSort).reverse().slice(0,10).map(t=>`<div><span class="tchip">${esc(TYPES[t.type]?.l||t.type)}</span><span>${whoHtml(t.from)} → ${whoHtml(t.to)}${t.note?' <span class="muted small">· '+esc(t.note)+'</span>':''}</span><b class="num">${fmt(t.amount)}</b></div>`).join('')||'<div class="empty">Belum ada transaksi.</div>';
}

/* ======================= PLAYER VIEW ======================= */
let pTab='beranda';
const openLadder=new Set();
function setPTab(t){
  const same=t===pTab;if(!same)pScroll[pTab]=window.scrollY;
  pTab=t;$$('#pNav [data-pt]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.pt===t)));
  $$('#vPlayer [data-pp]').forEach(p=>{p.hidden=p.dataset.pp!==t;if(!p.hidden&&!same)animateIn(p)});
  schedule();if(!same)restoreScroll(pScroll[t]);
}
function setPAct(k){pAct=k;$$('#pActTabs .tab').forEach(x=>x.setAttribute('aria-selected',String(x.dataset.pa===k)));$$('[data-paf]').forEach(f=>f.hidden=f.dataset.paf!==k)}
$('#pNav').addEventListener('click',e=>{const b=e.target.closest('[data-pt]');if(b)setPTab(b.dataset.pt)});
$('#vPlayer').addEventListener('click',e=>{
  const g=e.target.closest('[data-go]'),t=e.target.closest('[data-goto]');
  if(g){setPAct(g.dataset.go);setPTab('bayar')}else if(t)setPTab(t.dataset.goto);
});
$('#pAssets').addEventListener('toggle',e=>{const id=e.target.dataset.l;if(id)e.target.open?openLadder.add(id):openLadder.delete(id)},true);
document.addEventListener('click',e=>{const m=$('#pMenu');if(m.open&&(!m.contains(e.target)||e.target.closest('button')))m.open=false});
function renderHome(pid,mine){
  $('#pAssetMini').innerHTML=mine.length?mine.map(a=>{
    const n=AS.filter(z=>z.owner===pid&&z.kind===a.kind&&!z.mortgaged).length;
    const rent=a.mortgaged?'Digadai':a.kind==='utilitas'?fmt(a.rent[Math.max(0,Math.min(n,a.rent.length)-1)])+'×':fmt(rentOf(a,AS));
    return `<button type="button" class="mini ${a.mortgaged?'off':''}" data-goto="aset" style="--gc:${gc(a)}"><i></i><b>${esc(a.name)}</b><span>${a.kind==='properti'?bldLabel(a):KIND[a.kind]}</span><em class="num">${rent}</em></button>`}).join('')
    :'<div class="empty">Belum punya aset.</div>';
  const last=TX.filter(t=>t.from===pid||t.to===pid).sort(txSort).reverse().slice(0,5);
  $('#pRecent').innerHTML=last.map(t=>{const cr=t.to===pid;
    return `<div class="li"><span class="ico ${cr?'in':'out'}" aria-hidden="true">${cr?'↓':'↑'}</span><span class="mid"><b>${esc(TYPES[t.type]?.l||t.type)}</b><span>${cr?'dari':'ke'} ${esc(nameOf(cr?t.from:t.to))}${t.reversed?' · dikoreksi':''}</span></span><span class="end num ${cr?'in':'out'}">${cr?'+':'−'}${fmt(t.amount)}</span></div>`}).join('')
    ||'<div class="empty">Belum ada transaksi.</div>';
}
function renderPlayer(){
  const pid=session.pid,p=pOf(pid),x=me(pid),out=isOut(pid),jail=inJail(pid);
  $('#pSeal').textContent=(p.name[0]||'?').toUpperCase();$('#pSeal').style.setProperty('--sealbg',pc(p));
  $('#pVault').style.setProperty('--vaultbg',pc(p));
  $('#pHello').textContent='Halo, '+p.name;$('#pMeta').textContent=M.name+' · '+M.cur;
  $('#pRound').textContent=M.round||0;syncSoundBtn();
  showCash($('#pCash'),x.cash);
  const h=C.hist[pid],prev=h.length>1?h[h.length-2].cash:x.cash;
  $('#pCashSub').textContent=h.length>1?fmtS(x.cash-prev)+' dibanding akhir putaran '+(C.R-1):'Modal awal '+fmt(M.start);
  const mine=sortedAssets().filter(a=>a.owner===pid),pl=x.nw-M.start;
  $('#pkAsset').textContent=fmt(x.asset);$('#pkAssetD').textContent=mine.length+' aset · '+mine.reduce((s,a)=>s+(a.kind==='properti'&&a.houses<5?a.houses:0),0)+' rumah, '+mine.filter(a=>a.houses===5).length+' hotel';
  $('#pkDebt').textContent=fmt(x.debt);const nm=mine.filter(a=>a.mortgaged).length;$('#pkDebtD').textContent=nm?nm+' aset digadai':'Tidak ada gadai';
  $('#pkNw').textContent=fmt(x.nw);
  $('#pkPl').innerHTML=`<span class="${pl>=0?'in':'out'}">${esc(fmtS(pl))}</span>`;$('#pkPlD').textContent='Dibanding modal awal '+fmt(M.start);
  // banners
  const need=OF.filter(o=>needsAction(o,pid)),auc=activeAuction(),bn=[];
  if(ended())bn.push('<div class="banner"><b>Permainan sudah diakhiri.</b> Lihat klasemen akhir di bawah.</div>');
  if(isAdmin)bn.push('<div class="banner bad"><b>Perangkat ini dalam mode bank.</b> Aturan pengaman tidak membatasinya. Untuk bermain jujur, keluar dari mode bank di halaman depan.</div>');
  if(!bankOnline()&&!ended())bn.push('<div class="banner warn"><b>Meja bank sedang tidak aktif.</b> Transaksi Anda disimpan dan diproses saat bank membuka room.</div>');
  const pend=Object.values(myReq.items||{}).filter(it=>it&&it.rid===M.id).length;if(pend)bn.push('<div class="banner"><b>'+pend+' permintaan menunggu diproses bank.</b></div>');
  if(out)bn.push('<div class="banner bad"><b>Anda sudah bangkrut.</b> Anda masih bisa melihat riwayat dan grafik.</div>');
  if(jail&&!out)bn.push(`<div class="banner warn"><b>Anda di penjara.</b> Bayar denda ${esc(fmt(fineOf()))} untuk keluar.<button class="btn sm primary" type="button" id="payFine" ${ended()?'disabled':''}>Bayar denda</button></div>`);
  if(auc&&!out&&!ended()){const top=bidsOf(auc)[0];bn.push(`<div class="banner"><b>Lelang: ${esc(aName(auc.aid))}</b> · tertinggi ${top?esc(nameOf(top.pid))+' '+esc(fmt(top.v)):'belum ada'}<button class="btn sm primary" type="button" data-bid="${auc.id}">Ikut menawar</button></div>`)}
  if(need.length)bn.push(`<div class="banner warn"><b>${need.length} penawaran/tagihan menunggu tindakan Anda.</b><button class="btn sm" type="button" data-offer="${need[0].id}" data-do="open">Buka</button></div>`);
  $('#pBanners').innerHTML=bn.join('');
  $('#pFinalWrap').hidden=!ended();if(ended())$('#pFinal').innerHTML=finalHtml();
  // assets
  $('#pAssetCount').textContent=mine.length?mine.length+' aset':'';
  $('#pAssets').innerHTML=mine.length?mine.map(a=>{const lbl=rentLabels(a),curIdx=a.kind==='properti'?a.houses:Math.min(AS.filter(z=>z.owner===pid&&z.kind===a.kind&&!z.mortgaged).length,a.rent.length)-1;
    const now=a.kind==='utilitas'?fmt(a.rent[Math.max(0,curIdx)])+' × dadu':fmt(rentOf(a,AS)),e=rentEarned(a.id);
    return `<article class="acard" style="--gc:${gc(a)}"><div class="band ${a.kind==='properti'&&LIGHT_GROUPS.includes(a.group)?'light':''}">${a.kind==='properti'?GROUPS[a.group]:KIND[a.kind]}</div>
      <div class="body"><div class="rhead"><h3>${esc(a.name)}</h3>${a.mortgaged?'<span class="chip warn">Digadai</span>':''}</div>
      <div class="pgrid num" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div><span>Harga</span>${fmt(a.price)}</div><div><span>Sewa sekarang</span>${a.mortgaged?'–':now}</div><div><span>Sewa terkumpul</span>${fmt(e)}</div><div><span>ROI</span>${e?(e/bookVal(a)*100).toLocaleString('id-ID',{maximumFractionDigits:0})+'%':'–'}</div></div>
      ${a.kind==='properti'?`<div class="small">${bldLabel(a)} · biaya bangun ${fmt(a.build)}${!a.houses&&fullGroup(a,AS)?' · grup lengkap':''}</div>`:''}
      <details data-l="${a.id}" ${openLadder.has(a.id)?'open':''}><summary>Daftar sewa</summary><div class="ladder num">${a.rent.map((v,i)=>`<span class="${i===curIdx?'cur-l':''}">${lbl[i]}</span><span>${a.kind==='utilitas'?fmt(v)+'×':fmt(v)}</span>`).join('')}</div></details>
      ${mgButton(a,'btn sm')}</div></article>`}).join('')
    :'<div class="empty">Anda belum punya aset. Beli dari bank, ikut lelang, atau beli dari pemain lain.</div>';
  renderPlayerForms(pid,mine);
  renderHome(pid,mine);
  // offers
  const myOf=OF.filter(o=>o.seller===pid||o.buyer===pid).sort((a,b)=>(b.upd||b.at||0)-(a.upd||a.at||0));
  const act=myOf.filter(o=>ACTIVE.includes(o.status)),done=myOf.filter(o=>!act.includes(o)).slice(0,5);
  $('#pOfferBadge').hidden=!need.length;$('#pOfferBadge').textContent=need.length;
  $('#pOffers').innerHTML=act.length||done.length?[...act,...done].map(o=>offerCard(o,pid)).join(''):'<div class="empty">Belum ada penawaran atau tagihan.</div>';
  // ledger
  let rows=TX.filter(t=>t.from===pid||t.to===pid).sort(txSort).reverse();const total=rows.length;if(!pShowAll)rows=rows.slice(0,20);
  $('#pLedger').innerHTML=rows.length?rows.map(t=>{const credit=t.to===pid,other=credit?t.from:t.to;
    return `<tr class="${t.reversed?'rev':''}"><td class="num muted">${refOf(t.id)}</td><td class="num">${t.r}</td><td><span class="tchip">${TYPES[t.type]?.l||esc(t.type)}</span></td><td>${credit?'dari ':'ke '}${whoHtml(other)}</td><td class="note-cell">${esc(t.note)}</td><td class="amt num ${credit?'in':'out'}">${credit?'+':'−'}${fmt(t.amount)}</td></tr>`}).join('')
    :'<tr><td colspan="6" class="muted" style="text-align:center;padding:20px">Belum ada transaksi.</td></tr>';
  $('#pMore').hidden=total<=20;$('#pMore').textContent=pShowAll?'Tampilkan 20 terbaru':'Tampilkan semua ('+total+')';
  if(window.Chart){themeChart();personalCharts(pid,'pTrend','pPl')}else noChart(['pTrend','pPl']);
}
function fillSelect(sel,items,emptyText){const v=sel.value;sel.innerHTML=items.length?items.map(([val,l])=>`<option value="${esc(val)}">${esc(l)}</option>`).join(''):`<option value="">${esc(emptyText)}</option>`;if(items.some(([val])=>val===v))sel.value=v}
function fillChecks(box,items,name){const keep=new Set($$('input:checked',box).map(i=>i.value));box.innerHTML=items.length?items.map(a=>`<label for="${name}-${a.id}"><input type="checkbox" id="${name}-${a.id}" value="${a.id}" ${keep.has(a.id)?'checked':''}><span class="gdot" style="--gc:${gc(a)}"></span>${esc(a.name)}</label>`).join(''):'<p class="muted small">Tidak ada aset yang bisa ditukar.</p>'}
function renderPlayerForms(pid,mine){
  const others=activePlayers().filter(q=>q.id!==pid).map(q=>[q.id,q.name]);
  const rentable=sortedAssets().filter(a=>a.owner&&a.owner!==pid&&!a.mortgaged&&!isOut(a.owner));
  fillSelect($('#psAsset'),rentable.map(a=>[a.id,a.name+' · milik '+nameOf(a.owner)]),'Belum ada aset milik pemain lain');
  ['#ptTo','#pgTo','#pjTo','#pxTo'].forEach(s=>fillSelect($(s),others,'Tidak ada pemain lain'));
  const tradable=a=>!a.houses&&!a.mortgaged&&!OF.some(o=>ACTIVE.includes(o.status)&&((o.aid===a.id)||(o.give||[]).includes(a.id)||(o.take||[]).includes(a.id)));
  fillSelect($('#pjAsset'),mine.filter(tradable).map(a=>[a.id,a.name+' · '+fmt(a.price)]),'Tidak ada aset yang bisa dijual');
  fillSelect($('#pmAsset'),mine.map(a=>[a.id,a.name+(a.mortgaged?' · digadai, tebus '+fmt(Math.ceil(mortgageVal(a)*1.1)):mgBlock(a)?' · belum bisa digadai':' · gadai +'+fmt(mortgageVal(a)))]),'Anda belum punya aset');
  syncGadai();
  fillChecks($('#pxGive'),mine.filter(tradable),'pxg');
  fillChecks($('#pxTake'),sortedAssets().filter(a=>a.owner===$('#pxTo').value&&tradable(a)),'pxt');
  syncSewa();
  const lock=ended()||isOut(pid);
  $$('#vPlayer [data-paf] input,#vPlayer [data-paf] select,#vPlayer [data-paf] button').forEach(el=>el.disabled=lock);
}
function syncSewa(){
  const a=AS.find(x=>x.id===$('#psAsset').value);
  $('#psDiceWrap').hidden=!(a&&a.kind==='utilitas');
  if(!a){$('#psHint').textContent='';return}
  const amt=a.kind==='utilitas'?(+$('#psDice').value?rentOf(a,AS,+$('#psDice').value):null):rentOf(a,AS);
  $('#psHint').innerHTML=`Pemilik ${esc(nameOf(a.owner))} · ${bldLabel(a)}${a.kind==='properti'&&!a.houses&&fullGroup(a,AS)?' · grup lengkap, sewa 2×':''} · sewa <b class="num">${amt!=null?esc(fmt(amt)):'isi dadu'}</b>`;
}
$('#psAsset').addEventListener('change',syncSewa);$('#psDice').addEventListener('input',syncSewa);
$('#pxTo').addEventListener('change',()=>{$('#pxTake').innerHTML='';schedule()});
$('#pActTabs').addEventListener('click',e=>{const t=e.target.closest('[data-pa]');if(t)setPAct(t.dataset.pa)});
$('#pMore').addEventListener('click',()=>{pShowAll=!pShowAll;renderPlayer()});
const ferr=f=>f.querySelector('.err');
function guardPlayer(f){if(ended())return showErr(ferr(f),lockedMsg),false;if(isOut(session.pid))return showErr(ferr(f),'Anda sudah bangkrut.'),false;showErr(ferr(f),'');C=compute();return true}
$('#paSewa').addEventListener('submit',async e=>{
  e.preventDefault();const f=e.currentTarget;if(!guardPlayer(f))return;const pid=session.pid;
  const a=AS.find(x=>x.id===$('#psAsset').value);if(!a||!a.owner||a.owner===pid||a.mortgaged)return showErr(ferr(f),'Pilih aset milik pemain lain.');
  const dice=+$('#psDice').value;if(a.kind==='utilitas'&&!(dice>=2&&dice<=12))return showErr(ferr(f),'Isi total mata dadu 2–12.');
  const amt=rentOf(a,AS,dice);if(!(amt>0))return showErr(ferr(f),'Sewa aset ini 0.');
  if(me(pid).cash<amt)return showErr(ferr(f),'Saldo Anda '+fmt(me(pid).cash)+', kurang '+fmt(amt-me(pid).cash)+'. Minta bank menggadaikan aset atau jual bangunan.');
  const ok=await confirmBox({title:'Bayar sewa?',rows:[['Aset',esc(a.name)+' · '+bldLabel(a)],['Ke',whoHtml(a.owner)],a.kind==='utilitas'?['Dadu',String(dice)]:null,['Sewa',`<span class="num">${fmt(amt)}</span>`],balRow(pid,-amt)],pin:true,ok:'Bayar sewa',
    run:async h=>{const m=await request('sewa',{aid:a.id,dice,amount:amt},h);if(!m)toast('Sewa '+fmt(amt)+' dibayar');return m}});
  if(ok)$('#psDice').value='';
});
$('#paTransfer').addEventListener('submit',async e=>{
  e.preventDefault();const f=e.currentTarget;if(!guardPlayer(f))return;const pid=session.pid,to=$('#ptTo').value,amt=Math.round(+$('#ptAmt').value),note=$('#ptNote').value.trim();
  if(!pOf(to)||to===pid)return showErr(ferr(f),'Pilih penerima.');if(!(amt>0))return showErr(ferr(f),'Isi jumlah lebih dari 0.');
  if(me(pid).cash<amt)return showErr(ferr(f),'Saldo Anda '+fmt(me(pid).cash)+', tidak cukup.');
  const ok=await confirmBox({title:'Kirim uang?',rows:[['Ke',whoHtml(to)],['Jumlah',`<span class="num">${fmt(amt)}</span>`],note?['Keterangan',esc(note)]:null,balRow(pid,-amt)],pin:true,ok:'Kirim',
    run:async h=>{const m=await request('transfer',{to,amount:amt,note},h);if(!m)toast('Terkirim '+fmt(amt));return m}});
  if(ok)f.reset();
});
$('#paTagih').addEventListener('submit',async e=>{
  e.preventDefault();const f=e.currentTarget;if(!guardPlayer(f))return;const pid=session.pid,to=$('#pgTo').value,amt=Math.round(+$('#pgAmt').value),note=$('#pgNote').value.trim();
  if(!pOf(to)||to===pid)return showErr(ferr(f),'Pilih pemain yang ditagih.');if(!(amt>0))return showErr(ferr(f),'Isi jumlah lebih dari 0.');
  const ok=await confirmBox({title:'Kirim tagihan?',rows:[['Kepada',whoHtml(to)],['Jumlah',`<span class="num">${fmt(amt)}</span>`],['Untuk',esc(note||'–')]],note:'Uang baru berpindah setelah pemain tujuan membayar.',ok:'Kirim tagihan',
    run:async()=>{const m=await request('tagih',{to,amount:amt,note});if(!m)toast('Tagihan dikirim ke '+nameOf(to));return m}});
  if(ok)f.reset();
});
$('#paJual').addEventListener('submit',async e=>{
  e.preventDefault();const f=e.currentTarget;if(!guardPlayer(f))return;const pid=session.pid,a=AS.find(x=>x.id===$('#pjAsset').value),to=$('#pjTo').value;
  if(!a||a.owner!==pid)return showErr(ferr(f),'Pilih aset milik Anda.');if(!pOf(to)||to===pid)return showErr(ferr(f),'Pilih pemain tujuan.');
  await confirmBox({title:'Tawarkan aset?',rows:[['Aset',esc(a.name)],['Harga di daftar',fmt(a.price)],['Calon pembeli',whoHtml(to)]],note:'Pembeli mengisi harga, lalu Anda menyetujui.',ok:'Kirim penawaran',
    run:async()=>{const m=await request('jual',{aid:a.id,to});if(!m)toast('Penawaran dikirim ke '+nameOf(to));return m}});
});
$('#paTukar').addEventListener('submit',async e=>{
  e.preventDefault();const f=e.currentTarget;if(!guardPlayer(f))return;const pid=session.pid,to=$('#pxTo').value;
  const give=$$('#pxGive input:checked').map(i=>i.value),take=$$('#pxTake input:checked').map(i=>i.value),dir=+$('#pxDir').value,amt=Math.round(+$('#pxCash').value)||0;
  if(!pOf(to)||to===pid)return showErr(ferr(f),'Pilih pemain tujuan.');
  if(!give.length&&!take.length)return showErr(ferr(f),'Pilih minimal satu aset.');
  if(dir&&!(amt>0))return showErr(ferr(f),'Isi jumlah uang tambahan.');
  const cash=dir*amt; // >0 they pay me
  if(cash<0&&me(pid).cash<-cash)return showErr(ferr(f),'Saldo Anda tidak cukup.');
  await confirmBox({title:'Ajukan tukar aset?',rows:[['Dengan',whoHtml(to)],['Anda memberi',esc(give.map(aName).join(', ')||'–')],['Anda meminta',esc(take.map(aName).join(', ')||'–')],cash?['Uang',cash>0?'Anda menerima '+fmt(cash):'Anda membayar '+fmt(-cash)]:null],pin:cash<0||give.length>0,ok:'Ajukan',
    run:async h=>{const m=await request('tukar',{to,give,take,cash,needPin:cash<0||give.length>0},h);if(!m)toast('Ajakan tukar dikirim ke '+nameOf(to));return m}});
});
document.addEventListener('click',async e=>{
  if(e.target.closest('#payFine')){
    if(!session||ended())return;C=compute();const pid=session.pid,fine=fineOf();
    if(me(pid).cash<fine)return toast('Saldo tidak cukup untuk denda '+fmt(fine));
    await confirmBox({title:'Bayar denda keluar penjara?',rows:[['Ke','Bank'],['Denda',`<span class="num">${fmt(fine)}</span>`],balRow(pid,-fine)],pin:true,ok:'Bayar denda',
      run:async h=>{const m=await request('denda',{},h);if(!m)toast('Anda bebas dari penjara');return m}});
  }
  const bb=e.target.closest('[data-bid]');if(bb)openBid(bb.dataset.bid);
});
$('#pPinBtn').addEventListener('click',()=>{const s=$('#pPin');s.hidden=!s.hidden;$('#pPinBtn').setAttribute('aria-expanded',String(!s.hidden));if(!s.hidden){$('#pinForm').reset();showErr($('#pinErr'),'');focusSoft($('#pinOld'))}});
$('#pPinClose').addEventListener('click',()=>{$('#pPin').hidden=true;$('#pPinBtn').setAttribute('aria-expanded','false')});
$('#pinForm').addEventListener('submit',async e=>{
  e.preventDefault();const er=$('#pinErr'),o=$('#pinOld').value.trim(),n=$('#pinNew').value.trim(),n2=$('#pinNew2').value.trim();
  if(!pinOk(n))return showErr(er,'PIN baru harus 4–6 angka.');if(n!==n2)return showErr(er,'Ulangi PIN baru dengan angka yang sama.');
  if(!pinOk(o))return showErr(er,'Isi PIN lama (4–6 angka).');showErr(er,'');
  await confirmBox({title:'Ganti PIN?',rows:[['Pemain',whoHtml(session.pid)],['PIN baru','•'.repeat(n.length)]],note:'Setelah diganti, bank tidak bisa melihat PIN Anda dan hanya bisa mereset.',ok:'Ganti PIN',
    run:async()=>{const m=await request('pin',{old:await hashPin(M.id,session.pid,o),nh:await hashPin(M.id,session.pid,n)});if(m)return m;$('#pPin').hidden=true;$('#pPinBtn').setAttribute('aria-expanded','false');toast('PIN berhasil diubah')}});
});

/* ======================= layout HP & mode bank ======================= */
function setHide(on){document.body.classList.toggle('hidebal',on);$('#pHide').textContent=on?'Tampilkan':'Sembunyikan';$('#pHide').setAttribute('aria-pressed',String(on));try{localStorage.setItem('bm-hide',on?'1':'0')}catch(e){}}
$('#pHide').addEventListener('click',()=>setHide(!document.body.classList.contains('hidebal')));
try{setHide(localStorage.getItem('bm-hide')==='1')}catch(e){}
$('#bView').addEventListener('click',e=>{
  const b=e.target.closest('[data-v]');if(!b)return;const v=b.dataset.v;
  $$('#bView .tab').forEach(t=>t.setAttribute('aria-selected',String(t===b)));
  $$('#vBank [data-bv]').forEach(s=>{s.hidden=s.dataset.bv!==v;if(!s.hidden)animateIn(s)});schedule();
});
const wide=matchMedia('(min-width:901px)');
wide.addEventListener?.('change',()=>{if(wide.matches&&bTab==='kasir')setBTab('pemain')});
function setLTab(t){$('#vLobby').dataset.lt=t;$$('#lNav [data-lt]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.lt===t)))}
$('#lNav').addEventListener('click',e=>{const b=e.target.closest('[data-lt]');if(b)setLTab(b.dataset.lt)});
/* tabel menjadi kartu di HP: tiap sel diberi label dari judul kolomnya */
$$('table').forEach(tb=>{
  const heads=[...tb.querySelectorAll('thead th')].map(th=>th.textContent.trim());
  const label=()=>tb.querySelectorAll('tbody tr,tfoot tr').forEach(tr=>[...tr.children].forEach((td,i)=>{if(!td.colSpan||td.colSpan===1)td.dataset.label=heads[i]||''}));
  new MutationObserver(label).observe(tb,{childList:true,subtree:true});label();
});
function setupBankButton(){
  const b=$('#bkBtn');b.hidden=false;b.textContent=isAdmin?'Keluar mode bank':'Saya bank';
  b.onclick=()=>{
    if(isAdmin){confirmBox({title:'Keluar dari mode bank?',rows:[['Perangkat ini','Kembali menjadi pemain']],ok:'Keluar mode bank',run:async()=>{window.BMCloud.bankLogout();setSession(null);location.reload()}});return}
    dialog({title:'Masuk mode bank',
      html:'<p class="muted small">Hanya untuk game master. Perangkat ini bisa membuat room dan memproses transaksi.</p><label for="bkKey">Kode bank<input id="bkKey" type="password" autocomplete="current-password"></label><p class="err" id="bkErr" hidden></p>',
      actions:[{label:'Masuk',cls:'primary',fn:async d=>{
        const v=d.querySelector('#bkKey').value.trim(),er=d.querySelector('#bkErr');if(!v)return showErr(er,'Isi kode bank.'),false;
        let ok=false;try{ok=await window.BMCloud.bankLogin(v)}catch(e){return showErr(er,'Server tidak bisa dihubungi.'),false}
        if(!ok)return showErr(er,'Kode bank salah.'),false;
        location.reload();
      }},{label:'Batal',cls:'ghost'}]});
  };
}
/* iOS/Android hanya mengizinkan suara setelah ada sentuhan: siapkan audio sejak sentuhan pertama */
document.addEventListener('pointerdown',()=>{try{actx=actx||new (window.AudioContext||window.webkitAudioContext)();if(actx.state==='suspended')actx.resume()}catch(e){}});

/* ======================= theme & boot ======================= */
const rethink=()=>{if(session)schedule();else renderLobby()};
new MutationObserver(rethink).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-skin','style']});
initCreate();syncSoundBtn();
boot();
setInterval(()=>{if(session)schedule()},15000);
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{if(session)schedule()});
})();
