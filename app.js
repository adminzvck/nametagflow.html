'use strict';
const C=NFCore,$=id=>document.getElementById(id),STAGES=['Cetak vinyl','Laminasi','Akrilik','Resin','Pengait','Packing','Pengiriman'],COLORS=['#adc788','#c5c797','#90b9c3','#9cafd4','#bda8cc','#d8bf93','#90c5af'];
let endpoint=localStorage.getItem('nf13_endpoint')||C.ENDPOINT,token=sessionStorage.getItem('nf13_token')||'',operator=localStorage.getItem('nf13_operator')||'',S={snapshot:null,pending:[],lastSync:''},db,page='active',pageNo=1,selected=new Set(),running=false,scanner=null,modalDirty=false,authGeneration=0,modalRevision=0;
const PAGE_SIZE=25,channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('nf13-state'):null;
let printCache={};
let syncRequested=false,syncTimer,refreshRequested=false,retryCount=0,inflightIds=new Set(),lastSaveStats=null,groupByMP=localStorage.getItem('nf13_group_by_mp')==='true',collapsedMP=new Set();
const PACK_FIELDS=[['name','Nama'],['nip','NIP / jabatan'],['model','Model & logo'],['hook','Pengait'],['notes','Catatan custom']];
const PAPER_LABELS={acrylic:'Cetak Akrilik',metal:'Cetak Logam',review:'Bahan perlu diperiksa'};
const DESIGN_SWATCHES=[['Hitam','#000000'],['Putih','#ffffff'],['Gold','#c9a227'],['Silver','#c5ccd3'],['Merah','#b52336'],['Biru','#214c91'],['Hijau','#237147'],['Navy','#15243d']];
if(document.documentElement?.style)document.documentElement.style.setProperty('--catalog-image','url("'+C.CATALOG_IMAGE+'")');
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open('nametagflow-v13',1);r.onupgradeneeded=()=>r.result.createObjectStore('workspaces');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function storage(change,key=endpoint){return new Promise((resolve,reject)=>{const tx=db.transaction('workspaces',change?'readwrite':'readonly'),store=tx.objectStore('workspaces'),req=store.get(key);let value;req.onsuccess=()=>{try{value=req.result||(key.endsWith('::print')?{}:{snapshot:null,pending:[],lastSync:''});if(change){change(value);store.put(value,key);}}catch(e){tx.abort();reject(e);}};tx.oncomplete=()=>resolve(value);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Penyimpanan lokal gagal. Jangan tutup draf ini.'));});}
function repairPrintCycleBlocks(state){
 let repaired=0;
 for(const p of state.pending||[]){
  if(p.status==='blocked'&&p.code==='PRINT_CYCLE_CHANGED'&&p.operation?.kind==='upsert'&&!p.operation.printJobId){p.status='queued';p.error='';delete p.code;repaired++;}
 }
 return repaired;
}
function accessContext(){return{endpoint,generation:authGeneration};}
function sameAccess(ctx){return ctx.endpoint===endpoint&&ctx.generation===authGeneration;}
function assertAccess(ctx){if(!sameAccess(ctx))throw new Error('Akses atau ruang produksi berubah. Buka ulang tindakan ini.');}
async function editState(fn,ctx=accessContext()){
 assertAccess(ctx);const value=await storage(s=>{assertAccess(ctx);fn(s);},ctx.endpoint);
 if(sameAccess(ctx)){S=value;channel?.postMessage({endpoint:ctx.endpoint});render();}return value;
}
// Print artwork is a separate record: normal save acknowledgments never rewrite logos/history.
async function editPrintState(fn,ctx=accessContext()){
 assertAccess(ctx);const value=await storage(s=>{assertAccess(ctx);fn(s);},ctx.endpoint+'::print');
 if(sameAccess(ctx)){printCache=value;channel?.postMessage({endpoint:ctx.endpoint});render();}return value;
}
function restoreWorkspace(backup,includePending=false){return new Promise((resolve,reject)=>{
 const ep=endpoint,generation=authGeneration;
 if(backup.endpoint&&backup.endpoint!==ep){reject(new Error('Backup berasal dari alamat backend lain.'));return;}
 const tx=db.transaction('workspaces','readwrite'),store=tx.objectStore('workspaces'),mainReq=store.get(ep),printReq=store.get(ep+'::print');let main,prints,count=0,failed;
 function ready(){if(++count!==2)return;try{
  if(endpoint!==ep||generation!==authGeneration)throw new Error('Akses berubah. Buka ulang pemulihan backup.');
  main=mainReq.result||{pending:[]};prints=printReq.result||{};NFPrint.restoreBackup(main,prints,backup,includePending);
  store.put(main,ep);store.put(prints,ep+'::print');
 }catch(e){failed=e;tx.abort();}}
 mainReq.onsuccess=ready;printReq.onsuccess=ready;
 tx.oncomplete=()=>{if(endpoint===ep&&generation===authGeneration){S=main;printCache=prints;channel?.postMessage({endpoint:ep});render();}resolve();};
 tx.onerror=()=>reject(failed||tx.error);tx.onabort=()=>reject(failed||tx.error||new Error('Pemulihan gagal. Antrean dan riwayat sebelumnya tetap disimpan.'));
});}
function commitPrintJob(id,fresh){return new Promise((resolve,reject)=>{
 const ep=endpoint,generation=authGeneration,tx=db.transaction('workspaces','readwrite'),store=tx.objectStore('workspaces'),mainReq=store.get(ep),printReq=store.get(ep+'::print');let main,prints,count=0,failed;
 function ready(){if(++count!==2)return;try{if(ep!==endpoint||generation!==authGeneration)throw new Error('Akses berubah. Buka ulang riwayat cetak.');main=mainReq.result||{pending:[]};prints=printReq.result||{};const combined={...main,...prints,snapshot:fresh,pending:main.pending,printReceipts:main.printReceipts};NFPrint.finishJob(combined,id,operator);main.snapshot=fresh;main.lastSync=new Date().toISOString();main.pending=combined.pending;main.printReceipts=combined.printReceipts;prints.printJobs=combined.printJobs;store.put(main,ep);store.put(prints,ep+'::print');}catch(e){failed=e;tx.abort();}}
 mainReq.onsuccess=ready;printReq.onsuccess=ready;tx.oncomplete=()=>{if(endpoint===ep&&generation===authGeneration){S=main;printCache=prints;channel?.postMessage({endpoint:ep});render();}resolve();};tx.onerror=()=>reject(failed||tx.error);tx.onabort=()=>reject(failed||tx.error||new Error('Konfirmasi cetak gagal disimpan di perangkat.'));
});}
function toast(msg){$('toast').textContent=msg;$('toast').classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').classList.remove('show'),4200);}
function errorMessage(e){return e?.message||String(e);}
function dateKey(v){if(!v)return '';const d=new Date(v);if(isNaN(d))return '';return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);}
function fmtDate(v,time=false){const d=new Date(v);return !v||isNaN(d)?'Tanggal belum tercatat':new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric',...(time?{hour:'2-digit',minute:'2-digit'}:{})}).format(d);}
function today(){return dateKey(new Date());}
function download(name,data){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function viewOrders(){return C.overlay(S.snapshot,S.pending);}
function viewArchives(){const map=new Map((S.snapshot?.archives||[]).map(x=>[x.id,{...x}]));for(const p of S.pending){const op=p.operation;if(op.kind==='archiveStatus'&&map.has(op.id))map.set(op.id,{...map.get(op.id),archiveStatus:op.status,revision:'pending:'+op.opId,_pending:p.status||'queued',_action:op.kind});else if(['restore','reprint'].includes(op.kind)&&map.has(op.id)){map.get(op.id)._pending=p.status||'queued';map.get(op.id)._action=op.kind;}}return [...map.values()];}
function eligibleOrders(){return viewOrders().filter(o=>!o._action);}
function selectable(o){return !o._action&&!S.pending.some(p=>p.operation.id===o.id&&p.status==='blocked');}
function selectionRows(){return filterRows(viewOrders()).filter(selectable);}
function selectAllResults(){selected=new Set(selectionRows().map(o=>o.id));render();}
function currentData(){if(page==='archives')return viewArchives();if(page==='history')return [...viewOrders().map(o=>({...o,_source:'Aktif'})),...viewArchives().map(o=>({...o,_source:'Arsip'}))];return viewOrders();}
function filterRows(rows){
 const q=$('search').value.toLowerCase().trim(),stage=$('stageFilter').value,date=$('dateFilter').value,model=$('modelFilter').value,hook=$('hookFilter').value,paper=$('paperFilter').value;
 return rows.filter(o=>{
  const design=C.designFor(o);
  const match=!q||[o.id,o.name,o.nip,o.mp,o.resi,o.sku,design.notes,o.logo,design.model,o.hook,design.material].some(v=>String(v||'').toLowerCase().includes(q))||[o.id,o.mp,o.resi].some(v=>C.key(v)&&C.key(v)===C.key(q));
  return match&&(!date||C.productionDay(o)===date)&&(!stage||page!=='active'||(stage==='reject'?o.isReject:Number(o.currentStep)===Number(stage)))&&(!model||C.modelNumber(design.model)===Number(model))&&(!hook||C.text(o.hook).toLowerCase()===hook.toLowerCase())&&(!paper||C.printGroup(o)===paper);
 });
}
function updateFilterOptions(){
 const el=$('hookFilter'),value=el.value,hooks=[...new Set([...(S.snapshot?.settings?.hooks||[]),...currentData().map(o=>o.hook)].filter(Boolean))];
 const html='<option value="">Semua pengait</option>'+hooks.map(h=>`<option value="${C.esc(h)}">${C.esc(h)}</option>`).join('');
 if(el.innerHTML!==html){el.innerHTML=html;el.value=value;}
 $('groupByMP').checked=groupByMP;$('groupControl').classList.toggle('hidden',page!=='active');
}
function renderSyncSummary(){
 const pending=S.pending||[],blocked=pending.filter(p=>p.status==='blocked').length,waiting=Math.max(0,pending.length-blocked-inflightIds.size);
 $('syncSummary').classList.toggle('hidden',!S.snapshot);
 $('saveStatus').textContent=pending.length?`${inflightIds.size} sedang dikirim · ${waiting} menunggu${blocked?' · '+blocked+' perlu diperiksa':''}`:'Semua perubahan sudah dikonfirmasi pusat';
 const caps=S.snapshot?.capabilities||{};
 $('saveMode').textContent=caps.writeBatch?(caps.groupedRecovery?'Simpan kelompok aktif · hingga 100 perubahan/kiriman':'Simpan kelompok 25 · perbarui Apps Script ke v13.8.12 untuk percepatan'):caps.mutateBatch?'Pusat masih v13.2 · pasang pembaruan simpan cepat':'Simpan satu per satu · pembaruan pusat diperlukan';
 $('saveMode').className=caps.writeBatch?'save-mode':'save-mode needs-update';
 $('saveTiming').textContent=lastSaveStats?`${lastSaveStats.count} terkonfirmasi dalam ${(lastSaveStats.ms/1000).toFixed(1)} detik`:'';
}
function updateConnection(text,state=''){ $('connectionText').textContent=text;$('connection').className='connection '+state;}
function render(){
 document.body.classList.toggle('locked',!token);const snap=S.snapshot,orders=viewOrders(),pending=S.pending,role=snap?.role||'operator';document.querySelectorAll('.admin-only').forEach(e=>e.classList.toggle('hidden',role!=='admin'));
 $('navActive').textContent=orders.length;$('navQueue').textContent=pending.length;$('operatorBadge').textContent=operator||'Operator';
 updateFilterOptions();renderSyncSummary();
 const names={active:'Antrean produksi',archives:'Arsip pesanan',history:'Cari data lama',queue:'Antrean simpan',recycle:'Pemulihan',logs:'Log perubahan'};
 $('breadcrumb').textContent=names[page];$('pageTitle').textContent=page==='active'?'Alur rapi. Pesanan selesai.':names[page];$('eyebrow').textContent=page==='active'?'PRODUCTION OVERVIEW':'JOHN STORE / WORKSPACE';
 $('pageSub').textContent={active:'Pantau setiap nametag, dari cetak hingga pengiriman.',archives:'Pesanan selesai diproduksi, lengkap dengan riwayatnya.',history:'Temukan data aktif dan arsip tanpa menebak nama atau nomor pesanan.',queue:'Draf tersimpan di perangkat ini sampai pusat mengonfirmasi.',recycle:'Pesanan yang dihapus dapat dipulihkan oleh pemilik.',logs:'Jejak perubahan untuk membantu pemeriksaan produksi.'}[page];
 document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('selected',b.dataset.page===page));
 ['activeActions','metrics','productionPanel'].forEach(id=>$(id).classList.toggle('hidden',page!=='active'));
 $('filters').classList.toggle('hidden',['queue','recycle','logs'].includes(page));$('batchBtn').classList.toggle('hidden',page!=='active');$('stageFilter').classList.toggle('hidden',page!=='active');$('listTitle').textContent=page==='active'?(PAPER_LABELS[$('paperFilter').value]||'Semua pesanan aktif'):names[page];
 const scoped=orders.filter(o=>!$('dateFilter').value||C.productionDay(o)===$('dateFilter').value),inProcess=scoped.filter(o=>o.currentStep<7),shipped=scoped.filter(o=>o.currentStep===7),issues=scoped.filter(o=>o.isReject);
 $('metrics').innerHTML=[['Total nametag',scoped.length,'Dalam cakupan tanggal ini','▦'],['Sedang diproduksi',inProcess.length,'Tahap cetak sampai packing','◷'],['Dalam pengiriman',shipped.length,'Siap dipindahkan ke arsip','↗'],['Perlu cetak ulang',issues.length,'Periksa alasan cacat','↻']].map((m,i)=>`<div class="metric ${i===0?'highlight':''}"><span class="metric-label">${m[0]}</span><span class="metric-icon">${m[3]}</span><strong>${m[1]}</strong><small>${m[2]}</small></div>`).join('');
 $('stages').innerHTML=STAGES.map((n,i)=>`<button class="stage ${$('stageFilter').value==i+1?'active':''}" data-stage="${i+1}"><span class="stage-number">0${i+1}</span><strong>${scoped.filter(o=>o.currentStep===i+1).length}</strong><span class="stage-name">${n}</span><div class="stage-bar" style="--stage-color:${COLORS[i]}"></div></button>`).join('');
 $('scopeLabel').textContent=$('dateFilter').value?'Produksi '+fmtDate($('dateFilter').value):'Semua tanggal';$('lastSync').textContent=S.lastSync?'Pusat diperiksa '+fmtDate(S.lastSync,true):'Belum disinkronkan';
 const blocked=pending.filter(p=>p.status==='blocked'),waiting=pending.filter(p=>p.status!=='blocked');
 if(blocked.length){$('notice').className='notice error';$('notice').textContent=`${blocked.length} perubahan perlu diperiksa. Draf tetap disimpan. Buka Antrean simpan untuk membandingkan dengan data pusat.`;}
 else if(pending.length){$('notice').className='notice';$('notice').textContent=`${waiting.length} perubahan menunggu konfirmasi pusat. Kamu boleh melanjutkan pekerjaan; jangan hapus data browser sebelum antrean selesai.`;}
 else if(!snap){$('notice').className='notice';$('notice').textContent='Masuk dengan kode akses untuk memuat data pusat. Belum ada data yang ditampilkan.';}
 else $('notice').className='notice hidden';
 const available=page==='active'?selectionRows():[],availableIds=new Set(available.map(o=>o.id));selected=new Set([...selected].filter(id=>availableIds.has(id)));
 if(page==='queue')renderQueue();else if(page==='recycle')renderRecycle();else if(page==='logs')renderLogs();else renderTable(filterRows(currentData()));
 $('selectionBar').classList.toggle('hidden',page!=='active'||!selected.size);$('selectedCount').textContent=selected.size+' nametag dipilih';
 const printGroups=new Set(available.filter(o=>selected.has(o.id)).map(C.printGroup));
 const selectedPaper=printGroups.size===1?[...printGroups][0]:'';
 $('printSelected').textContent=selectedPaper&&selectedPaper!=='review'?PAPER_LABELS[selectedPaper]:'Buat lembar cetak';
 $('selectAllResults').classList.toggle('hidden',available.length<=selected.size);$('selectAllResults').textContent='Pilih semua '+available.length+' hasil filter';$('moveSelected').disabled=!$('targetStage').value;
 document.body.classList.toggle('has-selection',page==='active'&&selected.size>0);
 $('footerInfo').textContent=page==='queue'?pending.length+' perubahan tersimpan di perangkat ini':page==='logs'?'300 perubahan terakhir':`Zona waktu Jakarta · ${pending.length} perubahan menunggu`;
}
function pill(o){
 const stage=o.archiveStatus||`${o.currentStep} · ${STAGES[o.currentStep-1]||'Belum ada tahap'}`;
 const blocked=S.pending.some(p=>p.operation.id===o.id&&p.status==='blocked');
 const saved=blocked?'Perlu diperiksa':inflightIds.has(o.id)?'Menyimpan…':o._pending?'Menunggu simpan':'';
 return `<div class="status-stack"><span class="pill ${o.archiveStatus||o.currentStep===7?'finished':'progress'}">${C.esc(stage)}</span>${o.isReject?'<span class="pill error">Cetak ulang</span>':''}${saved?`<small class="save-state ${blocked?'error':''}">${C.esc(saved)}</small>`:''}</div>`;
}
function orderRow(o,i){
 const design=C.designFor(o),active=page==='active',workDate=C.productionDay(o),waiting=S.pending.some(p=>p.operation.id===o.id),canReprint=!o.archiveStatus||S.snapshot?.role==='admin';
 const reprint=canReprint?`<button data-reprint="${C.esc(o.id)}" ${waiting||o._action?'disabled':''}>Cetak ulang</button>`:'';
 const dateInfo=`${workDate?fmtDate(workDate):fmtDate(o.createdAt)}${workDate&&dateKey(o.createdAt)!==workDate?'<small>Pesanan awal '+fmtDate(o.createdAt)+'</small>':''}`;
 const actions=active?`<button data-edit="${C.esc(o.id)}" aria-label="Edit ${C.esc(o.name)}">Edit</button><button data-next="${C.esc(o.id)}" ${!selectable(o)||o.currentStep>=7?'disabled':''} aria-label="Lanjutkan tahap ${C.esc(o.name)}">→</button><button data-packing="${C.esc(o.id)}">Cek packing</button>${reprint}`:page==='archives'?`<button data-archive-status="${C.esc(o.id)}" ${o._pending?'disabled':''}>Status</button>${S.snapshot.role==='admin'?`<button data-restore="${C.esc(o.id)}" ${o._pending?'disabled':''}>Pulihkan</button>${reprint}`:''}`:`<button data-reuse="${C.esc(o.id)}">Pakai data</button>${reprint}`;
 return `<tr class="${selected.has(o.id)&&active?'row-selected':''}"><td>${active?`<input type="checkbox" data-select="${C.esc(o.id)}" ${selected.has(o.id)?'checked':''} ${!selectable(o)?'disabled':''} aria-label="Pilih ${C.esc(o.name)}">`:(pageNo-1)*PAGE_SIZE+i+1}</td><td><span class="name">${C.esc(o.name)}</span><small>${C.esc(o.nip||'Tanpa NIP / jabatan')}</small>${design.notes?`<small class="order-notes" title="${C.esc(design.notes)}">${C.esc(design.notes.slice(0,90))}${design.notes.length>90?'…':''}</small>`:''}${o.isReject&&o.rejectReason?`<small class="reprint-reason">Cetak ulang: ${C.esc(o.rejectReason)}</small>`:''}</td><td>${orderThumbnail(o)}<small>${C.esc(designSummary(design))}</small><small>${C.esc(o.hook)}${o.logo?' · '+C.esc(o.logo):''}</small></td><td><span class="mp">${C.esc(o.mp||'NP belum ada')}</span><small>${C.esc(o.resi||'Resi belum diisi')}</small></td><td>${pill(o)}<small>${page==='history'?C.esc(o._source)+' · ':''}Cetak ke-${Number(o.printCount)||1}</small></td><td>${dateInfo}<details class="order-id"><summary>ID pesanan</summary><code>${C.esc(o.id)}</code></details></td><td><div class="row-actions">${actions}</div></td></tr>`;
}
function renderTable(rows){
 $('resultCount').textContent=rows.length;const grouped=page==='active'&&groupByMP,groups=grouped?C.groupOrders(rows):[],size=grouped?10:PAGE_SIZE,length=grouped?groups.length:rows.length,total=Math.max(1,Math.ceil(length/size));pageNo=Math.min(pageNo,total);
 const visibleGroups=groups.slice((pageNo-1)*size,pageNo*size),slice=grouped?visibleGroups.flatMap(g=>g.rows):rows.slice((pageNo-1)*size,pageNo*size);
 $('pagination').innerHTML=`<button data-paging="-1" ${pageNo<=1?'disabled':''} aria-label="Halaman sebelumnya">‹</button> ${pageNo} / ${total}${grouped?' · '+groups.length+' NP':''} <button data-paging="1" ${pageNo>=total?'disabled':''} aria-label="Halaman selanjutnya">›</button>`;
 if(!rows.length){$('content').innerHTML=`<div class="empty"><strong>${S.snapshot?'Belum ada pesanan yang cocok.':'Ruang produksi siap digunakan.'}</strong><span>${S.snapshot?'Ubah pencarian atau filter model, pengait, dan tanggal.':'Masuk untuk melihat antrean John Store.'}</span></div>`;return;}
 const allGroups=new Map(C.groupOrders(viewOrders()).map(g=>[g.key,g]));
 const body=grouped?visibleGroups.map(g=>{const full=allGroups.get(g.key)?.rows.length||g.rows.length,choices=g.rows.filter(selectable),count=choices.filter(o=>selected.has(o.id)).length,closed=collapsedMP.has(g.key);return `<tr class="mp-group"><td><input type="checkbox" data-select-group="${C.esc(g.key)}" ${choices.length&&count===choices.length?'checked':''} ${!choices.length?'disabled':''} aria-label="Pilih hasil filter NP ${C.esc(g.mp)}"></td><td colspan="6"><div class="mp-group-head"><button class="group-toggle" data-toggle-group="${C.esc(g.key)}" aria-expanded="${!closed}">${closed?'▸':'▾'} NP ${C.esc(g.mp)}</button><span>${g.rows.length===full?full+' nametag':g.rows.length+' dari '+full+' nametag cocok filter'}</span><button class="btn small" data-packing="${C.esc(g.rows[0].id)}">Periksa seluruh NP</button></div></td></tr>${closed?'':g.rows.map(orderRow).join('')}`;}).join(''):slice.map(orderRow).join('');
 $('content').innerHTML=`<div class="table-wrap"><table><thead><tr><th>${page==='active'?'<input type="checkbox" id="selectPage" aria-label="Pilih semua hasil pada halaman ini">':'NO.'}</th><th>NAMA & IDENTITAS</th><th>DETAIL NAMETAG</th><th>NOMOR PESANAN</th><th>TAHAP & SIMPAN</th><th>${page==='active'?'JADWAL PRODUKSI':'TANGGAL'}</th><th>AKSI</th></tr></thead><tbody>${body}</tbody></table></div>`;
 if(page==='active'&&$('selectPage')){const choices=slice.filter(selectable),count=choices.filter(o=>selected.has(o.id)).length;$('selectPage').checked=!!choices.length&&count===choices.length;$('selectPage').indeterminate=count>0&&count<choices.length;$('selectPage').disabled=!choices.length;$('selectPage').onchange=e=>{choices.forEach(o=>e.target.checked?selected.add(o.id):selected.delete(o.id));render();};}
 document.querySelectorAll('[data-select-group]').forEach(el=>{const g=visibleGroups.find(x=>x.key===el.dataset.selectGroup),choices=g.rows.filter(selectable),count=choices.filter(o=>selected.has(o.id)).length;el.indeterminate=count>0&&count<choices.length;});
}
function renderQueue(){
 $('pagination').innerHTML='';$('resultCount').textContent=S.pending.length;
 $('content').innerHTML=S.pending.length?S.pending.map(p=>`<article class="queue-card"><h3>${C.esc(p.operation.data?.name||p.operation.id)} <span class="pill ${p.status==='blocked'?'error':'warn'}">${p.status==='blocked'?'Perlu diperiksa':'Menunggu pusat'}</span></h3><p>${C.esc(p.operation.kind)} · ${fmtDate(p.createdAt,true)}${p.error?' · '+C.esc(p.error):''}</p><div class="row-actions"><button data-check-op="${C.esc(p.operation.opId)}">Periksa draf</button><button data-export-op="${C.esc(p.operation.opId)}">Ekspor draf</button></div></article>`).join(''):'<div class="empty"><strong>Semua perubahan sudah beres.</strong>Tidak ada antrean simpan di perangkat ini.</div>';
}
function renderRecycle(){
 const rows=S.snapshot?.recycle||[];$('resultCount').textContent=rows.length;$('pagination').innerHTML='';$('content').innerHTML=rows.length?rows.map(x=>`<article class="queue-card"><h3>${C.esc(x.order.name)}</h3><p>${C.esc(x.order.mp)} · Dihapus ${fmtDate(x.deletedAt,true)}</p><button class="btn small" data-restore="${C.esc(x.id)}">Pulihkan pesanan</button></article>`).join(''):'<div class="empty"><strong>Tidak ada pesanan terhapus.</strong>Pesanan yang dihapus akan tersedia di sini.</div>';
}
function renderLogs(){const logs=S.logs||[];$('pagination').innerHTML='';$('resultCount').textContent=logs.length;$('content').innerHTML=logs.length?`<div class="table-wrap"><table><thead><tr><th>WAKTU</th><th>AKSI</th><th>PESANAN</th><th>OPERATOR</th></tr></thead><tbody>${logs.map(l=>`<tr><td>${fmtDate(l.time,true)}</td><td>${C.esc(l.field==='reprint'?'Cetak ulang':l.field)}</td><td>${C.esc(l.newValue)}<small>${C.esc(l.id)}</small>${l.field==='reprint'?'<small>'+C.esc(l.note||'')+'</small>':''}</td><td>${C.esc(l.operator)}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty"><strong>Belum ada log yang dimuat.</strong>Gunakan Muat ulang untuk mengambil log terbaru.</div>';}
function go(p){page=p;pageNo=1;selected.clear();$('stageFilter').value='';$('search').value='';$('dateFilter').value='';$('modelFilter').value='';$('hookFilter').value='';$('paperFilter').value='';render();if(p==='logs')loadLogs();}
async function loadLogs(){const ctx=accessContext();try{const logs=await C.request(ctx.endpoint,token,'logs');if(!sameAccess(ctx))return;await editState(s=>s.logs=logs,ctx);}catch(e){if(sameAccess(ctx))toast(errorMessage(e));}}
function modal(title,html,printView=false){modalRevision++;if(!printView)NFPrintUI.cancel();$('modal').classList.remove('bulk-modal','packing-modal','print-modal');$('modalTitle').textContent=title;$('modalBody').innerHTML=html;modalDirty=false;if(!$('modal').open)$('modal').showModal();}
async function closeModal(){if(!token){toast('Masukkan kode akses untuk membuka ruang produksi.');return;}if(modalDirty&&!confirm('Tutup tanpa menyimpan isian formulir ini?'))return;if(scanner){try{await scanner.stop();await scanner.clear();}catch(e){}scanner=null;}NFPrintUI.cancel();modalRevision++;$('modal').close();modalDirty=false;}
$('closeModal').onclick=closeModal;$('modal').addEventListener('cancel',e=>{e.preventDefault();closeModal();});$('modalBody').addEventListener('input',()=>modalDirty=true);
function authModal(){
 modal('Hubungkan ruang produksi',`<p class="form-help">Masukkan nama operator dan kode akses yang diberikan pemilik. Kode hanya disimpan selama sesi browser ini.</p><form id="authForm"><div class="form-grid"><label class="field full">Nama operator<input id="authName" required value="${C.esc(operator)}" autocomplete="name"></label><label class="field full">Kode akses<input id="authToken" type="password" required autocomplete="off" value="${C.esc(token)}"></label></div><details><summary>Alamat backend</summary><input id="authEndpoint" type="url" value="${C.esc(endpoint)}" aria-label="URL backend"><p>Gunakan URL deployment /exec yang diberikan pemilik.</p></details><p id="authError" class="form-error"></p><div class="form-actions"><button type="button" class="btn" id="logoutBtn">Keluar</button><button class="btn primary" id="loginBtn">Hubungkan</button></div></form>`);
 $('logoutBtn').onclick=()=>{token='';authGeneration++;sessionStorage.removeItem('nf13_token');updateConnection('Belum terhubung');modalDirty=false;render();authModal();};
 $('authForm').onsubmit=async e=>{
  e.preventDefault();const btn=$('loginBtn');if(btn.disabled)return;btn.disabled=true;$('authError').textContent='';
  const ep=$('authEndpoint').value.trim(),tk=$('authToken').value.trim(),name=$('authName').value.trim(),view=modalRevision;let generation=authGeneration;
  const current=()=>view===modalRevision&&generation===authGeneration;
  try{
   const snapshot=await C.request(ep,tk,'snapshot');if(!current())return;
   const prints=await storage(null,ep+'::print');if(!current())return;
   endpoint=ep;token=tk;operator=name;generation=++authGeneration;printCache=prints;retryCount=0;lastSaveStats=null;
   sessionStorage.setItem('nf13_token',token);localStorage.setItem('nf13_endpoint',endpoint);localStorage.setItem('nf13_operator',operator);
   await editState(s=>{s.snapshot=snapshot;s.lastSync=new Date().toISOString();if(snapshot.role!=='admin')s.logs=[];});if(!current())return;
   if(snapshot.role!=='admin'&&['logs','recycle'].includes(page))go('active');modalDirty=false;closeModal();updateConnection('Terhubung pusat','ok');sync();
  }catch(err){if(current())$('authError').textContent=errorMessage(err);}finally{if(current())btn.disabled=false;}
 };
}
function options(values,value){const list=[...values];if(value&&!list.includes(value))list.unshift(value);return '<option value="">Pilih…</option>'+list.map(v=>`<option ${v===value?'selected':''} value="${C.esc(v)}">${C.esc(v)}</option>`).join('');}
function modelGuide(){return `<details class="model-guide"><summary>Lihat acuan 11 model</summary><img src="${C.CATALOG_IMAGE}" alt="Acuan desain John Store untuk model 1 sampai 10" loading="lazy"><div class="model-guide-thin">${modelSample('Model 11')}<strong>Model 11 · Nama + Lis Tipis 0,6 mm</strong></div><p>Model 1–5 memakai lis luar. Model 6–10 polos. Model 5 dan 10 memiliki garis vertikal pembatas logo.</p></details>`;}
function modelSample(model,large=false){
 const n=C.modelNumber(model);if(n===11)return `<span class="model-sample-svg${large?' large':''}">${C.nametagSvg({model,name:'NAMA CONTOH'})}</span>`;
 if(!n||n>10)return '<span class="model-missing">Pilih Model 1–11 untuk melihat contoh.</span>';
 const x=n<=5?210:499,y=[164,231,299,366,433][(n-1)%5];
 return `<span class="model-sample${large?' large':''}" role="img" aria-label="Contoh desain Model ${n} dari katalog John Store" style="background-position:${(x/(754-196)*100).toFixed(5)}% ${(y/(591-54)*100).toFixed(5)}%"></span>`;
}
function modelThumbnail(model){const n=C.modelNumber(model);return n&&n<=11?`<button class="model-thumb" data-model="${n}" title="Perbesar contoh Model ${n}">${modelSample(model)}<span>Model ${n} <span class="model-example">· Contoh ↗</span></span></button>`:`<span class="tag">${C.esc(model||'Model belum dipilih')}</span>`;}
function chosenModel(model){return `<div class="model-chosen">${modelSample(model,true)}<p>Contoh dari katalog John Store. Nama dan logo pesanan mengikuti isian pesanan.</p></div>`;}
function productionPreviewSvg(order){
 const paper=C.printGroup(order),settings=printCache.printPaperSettings?.[paper]||(paper==='acrylic'?printCache.printSettings:undefined);
 try{return NFPrint.tagSvg({...order,name:order.name||'NAMA NAMETAG'},NFPrint.currentSettings(settings,true),printCache.printAssets||{},true);}
 catch(e){return C.nametagSvg(order);}
}
function nametagPreview(order,help=false){
 const design=C.designFor(order),layout=C.modelLayout(design.model);
 return `<div class="nametag-preview">${productionPreviewSvg(order)}${help&&layout?`<p class="preview-help">Model ${layout.number} · ${layout.number===11?'Lis tipis 0,6 mm':layout.border?'Dengan lis luar':'Tanpa lis luar'}${layout.divider?' · Garis vertikal logo':''}${layout.logo?' · Logo memakai penanda jika gambarnya belum dipilih.':''}${!layout.nip&&C.text(order.nip)?'<br><strong>Model ini tidak menampilkan NIP/jabatan.</strong> Isian tetap disimpan. Model 2, 4, 5, 7, 9, dan 10 menampilkan NIP/jabatan.':''}</p>`:''}</div>`;
}
function designSummary(design){return [design.material||'Periksa bahan',C.DESIGN_PRESETS[design.preset]].filter(Boolean).join(' · ');}
function orderThumbnail(order){return `<button class="model-thumb order-preview" data-preview-id="${C.esc(order.id)}" title="Perbesar nametag ${C.esc(order.name)}">${nametagPreview(order)}<span>Model ${C.modelNumber(C.designFor(order).model)||'–'} <span class="model-example">· Perbesar ↗</span></span></button>`;}
function showOrderPreview(id){
 const order=currentData().find(o=>o.id===id);if(!order)return;
 const design=C.designFor(order);
 modal('Pratinjau nametag · '+order.name,`<div class="preview-large">${nametagPreview(order,true)}</div><dl class="preview-info"><dt>Model</dt><dd>${C.esc(design.model)}</dd><dt>Bahan dan tampilan</dt><dd>${C.esc(designSummary(design))}</dd><dt>Antrean</dt><dd>${C.esc(PAPER_LABELS[C.printGroup(order)])}</dd><dt>Logo pesanan</dt><dd>${C.esc(order.logo||'Tidak ada')}</dd><dt>Pengait</dt><dd>${C.esc(order.hook)}</dd><dt>Catatan custom</dt><dd>${C.esc(design.notes||'Tidak ada')}</dd></dl>`);
}
function collectItem(box){
 return Object.fromEntries([...box.querySelectorAll('[data-field]')].map(el=>[el.dataset.field,el.dataset.field==='notes'?el.value:el.value.trim()]));
}
function designControls(v){
 const d=C.designFor(v);
 function swatch(label,field,color){
  return `<label class="field design-swatch">${label}<input type="color" data-design="${field}" value="${C.esc(color)}" list="orderSwatches"></label>`;
 }
 return `<div class="item-design">
  <div class="form-grid">
   <label class="field">Bahan<select data-design="materialOverride"><option value="">Otomatis dari SKU</option>${C.DESIGN_MATERIALS.map(m=>`<option value="${C.esc(m)}" ${d.materialOverride===m?'selected':''}>${C.esc(m)}</option>`).join('')}</select></label>
   <label class="field">Tampilan<select data-design="preset">${Object.entries(C.DESIGN_PRESETS).map(([value,label])=>`<option value="${value}" ${d.preset===value?'selected':''}>${C.esc(label)}</option>`).join('')}</select></label>
  </div>
  <p class="form-help material-result" aria-live="polite"></p>
  <div class="form-grid design-colors" hidden>
   <div>${swatch('Warna dasar','background',d.previewBackground)}<label class="design-toggle"><input type="checkbox" data-design="useMaterial" ${d.background==='material'?'checked':''}> Ikut warna bahan</label></div>
   <div>${swatch('Warna nama','text',d.text)}</div>
   <div data-color-nip>${swatch('Warna NIP / jabatan','nip',d.nipColor)}<label class="design-toggle"><input type="checkbox" data-design="nipFollows" ${d.nip==='text'?'checked':''}> Ikut warna nama</label></div>
   <div data-color-lis>${swatch('Warna lis dan garis','border',d.lineColor)}<label class="design-toggle"><input type="checkbox" data-design="lisFollows" ${d.border==='text'?'checked':''}> Ikut warna nama</label></div>
  </div>
  <p class="form-error design-warning" aria-live="polite"></p>
 </div>`;
}
function itemDesign(box,model,notes){
 const control=key=>box.querySelector(`[data-design="${key}"]`);
 return {model,notes,materialOverride:control('materialOverride').value,preset:control('preset').value,
  background:control('useMaterial').checked?'material':control('background').value,text:control('text').value,
  nip:control('nipFollows').checked?'text':control('nip').value,border:control('lisFollows').checked?'text':control('border').value};
}
function updateItemPreview(box){
 const item=collectItem(box),model=$('orderModel').value,sku=$('orderSku').value.trim();
 const control=key=>box.querySelector(`[data-design="${key}"]`),materialOverride=control('materialOverride').value;
 const material=materialOverride||C.designFor({sku}).material,metal=material==='Kuningan'||material==='Stainless';
 const preset=control('preset'),layout=C.modelLayout(model),useMaterial=control('useMaterial');
 preset.querySelector('option[value=material]').disabled=!metal;
 if(!metal&&preset.value==='material')preset.value='standard';
 if(!metal)useMaterial.checked=false;
 useMaterial.closest('label').hidden=!metal;
 control('background').disabled=useMaterial.checked;
 control('nip').disabled=control('nipFollows').checked;
 control('border').disabled=control('lisFollows').checked;
 box.querySelector('[data-color-nip]').hidden=!layout?.nip;
 box.querySelector('[data-color-lis]').hidden=!(layout?.border||layout?.nip||layout?.divider);
 box.querySelector('.design-colors').hidden=preset.value!=='custom';
 const status=box.querySelector('.material-result'),warn=box.querySelector('.design-warning');
 status.textContent=material?`${material} · ${PAPER_LABELS[metal?'metal':'acrylic']}${materialOverride?' · pilihan manual':''}`:'SKU memuat STNL dan KUN. Pilih bahan secara manual.';
 warn.textContent='';
 if(!layout){box.querySelector('.item-preview').innerHTML=nametagPreview({...item,model});return;}
 try{
  const design=itemDesign(box,model,item.notes);
  const data={...item,sku,...C.encodeDesign({sku},design,S.snapshot.settings.models)};
  warn.textContent=C.designFor(data).contrastWarnings.join(' ');
  box.querySelector('.item-preview').innerHTML=nametagPreview(data,true);
 }catch(e){warn.textContent=errorMessage(e);box.querySelector('.item-preview').innerHTML='';}
}
function modelCards(value){
 const models=new Map(C.modelList(S.snapshot?.settings?.models||[]).map(m=>[C.modelNumber(m),m]));
 return Array.from({length:11},(_,i)=>{const n=i+1,model=models.get(n),active=C.modelNumber(value)===n;return `<button type="button" class="model-choice ${active?'chosen':''}" data-choose-model="${C.esc(model||'')}" aria-pressed="${active}" ${model?'':'disabled'} title="${C.esc(model||'Belum terdaftar di pusat')}">${modelSample('Model '+n)}<strong>Model ${n}</strong><span>${n===11?'Lis tipis 0,6 mm':n<=5?'Lis luar':'Tanpa lis'}${n===5||n===10?' · Garis logo':''}</span></button>`;}).join('');
}
function packingRows(id){const row=viewOrders().find(o=>o.id===id);return row?viewOrders().filter(o=>C.groupKey(o)===C.groupKey(row)):[];}
function checkedPacking(row,field){const saved=S.packingChecks?.[row.id];return saved?.signature===C.packingSignature(row)&&saved.checks?.[field]===true;}
function packingProgress(rows){
 if(!$('packingProgress')||!$('packingSelect'))return;
 const current=new Map(viewOrders().map(o=>[o.id,o]));let checked=0,changed=false;
 rows.forEach(row=>{const live=current.get(row.id);if(!live||C.packingSignature(live)!==C.packingSignature(row)){changed=true;return;}if(PACK_FIELDS.every(([field])=>checkedPacking(live,field)))checked++;});
 $('packingProgress').textContent=changed?'Data pesanan berubah. Buka ulang pemeriksaan sebelum melanjutkan.':`${checked} dari ${rows.length} nametag selesai diperiksa`;
 $('packingProgress').className=changed?'notice error':checked===rows.length?'packing-complete':'form-help';
 $('packingSelect').disabled=changed||checked!==rows.length||rows.some(o=>!selectable(current.get(o.id)||o));
}
function packingModal(id){
 const rows=packingRows(id);if(!rows.length)return;const mp=rows[0].mp||'NP belum diisi',archived=(S.snapshot.archives||[]).filter(o=>C.groupKey(o)===C.groupKey(rows[0])).length;
 const valueOf=(o,field)=>field==='model'?C.designFor(o).model:o[field];
 const summary=field=>[...new Map(rows.map(o=>[C.text(valueOf(o,field)),rows.filter(r=>C.text(valueOf(r,field))===C.text(valueOf(o,field))).length])).entries()].map(([v,n])=>`${C.esc(v||'Belum diisi')} × ${n}`).join(' · ');
 modal('Periksa packing · '+mp,`<div class="packing-summary"><strong>${rows.length} nametag aktif</strong><p>Menampilkan seluruh nametag aktif dalam NP ini, termasuk yang tidak terlihat karena filter.</p><p><b>Model:</b> ${summary('model')}</p><p><b>Pengait:</b> ${summary('hook')}</p>${archived?`<p class="bulk-warning">${archived} nametag lain pada NP ini sudah ada di arsip.</p>`:''}</div><p class="form-help">Cocokkan barang fisik dengan detail berikut. Checklist tersimpan otomatis di perangkat ini dan diulang jika detail pesanan berubah.</p><div id="packingItems">${rows.map((o,i)=>`<article class="packing-item"><div class="packing-item-head"><strong>${i+1}. ${C.esc(o.name)}</strong>${pill(o)}</div><div class="packing-details"><div>${nametagPreview(o)}<span>${C.esc(C.designFor(o).model)}</span></div><dl><dt>NIP / jabatan</dt><dd>${C.esc(o.nip||'Tidak ada')}</dd><dt>Logo</dt><dd>${C.esc(o.logo||'Tidak ada')}</dd><dt>Pengait</dt><dd>${C.esc(o.hook)}</dd><dt>Resi</dt><dd>${C.esc(o.resi||'Belum diisi')}</dd><dt>Bahan dan tampilan</dt><dd>${C.esc(designSummary(C.designFor(o)))}</dd><dt>Catatan custom</dt><dd class="packing-notes">${C.esc(C.designFor(o).notes||'Tidak ada')}</dd>${o.isReject?`<dt>Perlu cetak ulang</dt><dd class="form-error">${C.esc(o.rejectReason||'Periksa kondisi nametag')}</dd>`:''}</dl></div><div class="packing-checks">${PACK_FIELDS.map(([field,label])=>`<label><input type="checkbox" data-pack-id="${C.esc(o.id)}" data-pack-field="${field}" ${checkedPacking(o,field)?'checked':''}>${label} sesuai</label>`).join('')}</div></article>`).join('')}</div><p id="packingProgress" aria-live="polite"></p><p id="packingError" class="form-error" role="alert"></p><div class="form-actions"><button class="btn" id="packingClose">Tutup</button><button class="btn primary" id="packingSelect">Pilih untuk tahap Pengiriman</button></div>`);
 $('modal').classList.add('packing-modal');packingProgress(rows);
 $('packingItems').onchange=async e=>{const el=e.target;if(!el.dataset.packId)return;const row=rows.find(o=>o.id===el.dataset.packId),field=el.dataset.packField;if(!row||!PACK_FIELDS.some(([k])=>k===field))return;el.disabled=true;
  try{await editState(s=>{const live=C.overlay(s.snapshot,s.pending).find(o=>o.id===row.id);if(!live||C.packingSignature(live)!==C.packingSignature(row))throw new Error('Detail berubah. Buka ulang pemeriksaan packing.');s.packingChecks??={};const signature=C.packingSignature(live),old=s.packingChecks[row.id];s.packingChecks[row.id]={signature,checks:{...(old?.signature===signature?old.checks:{}),[field]:el.checked},checkedAt:new Date().toISOString(),operator};});modalDirty=false;if($('packingError'))$('packingError').textContent='';}
  catch(err){el.checked=checkedPacking(row,field);if($('packingError'))$('packingError').textContent=errorMessage(err);}finally{el.disabled=false;packingProgress(rows);}
 };
 $('packingClose').onclick=()=>{modalDirty=false;closeModal();};
 $('packingSelect').onclick=()=>{const live=packingRows(id);if(live.length!==rows.length||rows.some(o=>!live.some(r=>r.id===o.id&&C.packingSignature(r)===C.packingSignature(o)))){toast('Pesanan berubah. Periksa ulang daftar packing.');return;}if(live.some(o=>!selectable(o)||!PACK_FIELDS.every(([f])=>checkedPacking(o,f))))return;go('active');$('paperFilter').value='';selected=new Set(live.map(o=>o.id));$('targetStage').value='7';modalDirty=false;closeModal();render();};
}
function showModel(number){const model=C.modelList(S.snapshot?.settings?.models||[]).find(m=>C.modelNumber(m)===Number(number));if(!model)return;modal('Contoh Model '+number,`${chosenModel(model)}<p class="model-description">${C.esc(model)}</p>${modelGuide()}`);}
function openOrder(id,seed){
 if(!S.snapshot){authModal();return;}const existing=id?viewOrders().find(x=>x.id===id):null;if(id&&!existing)return;if(existing?._action){toast('Tunggu pemindahan pesanan ini selesai.');return;}
 const d=existing||seed||{},settings=S.snapshot.settings,appearance=C.designFor(d);
 modal(existing?'Edit nametag':'Pesanan baru',`<p class="form-help">${existing?'Perubahan akan dibandingkan dengan versi pusat sebelum disimpan.':'Satu NP dapat memiliki beberapa nametag. Nama yang sama tetap dihitung sebagai item terpisah.'}</p><form id="orderForm"><div class="form-grid"><label class="field">NP / Nomor Pesanan<input name="mp" required value="${C.esc(d.mp||'')}"></label><label class="field">No. resi<input name="resi" value="${C.esc(d.resi||'')}"></label><label class="field full">SKU toko (opsional)<input name="sku" id="orderSku" list="skuSuggestions" value="${C.esc(d.sku||'')}" placeholder="Boleh kosong atau ketik SKU baru"><datalist id="skuSuggestions">${(settings.skus||[]).map(v=>'<option value="'+C.esc(v)+'">').join('')}</datalist><small>STNL untuk stainless, KUN untuk kuningan. SKU lain mengikuti akrilik.</small></label><label class="field">Model<select name="model" id="orderModel" required>${options(C.modelList(settings.models),appearance.model)}</select></label><label class="field">Pengait<select name="hook" required>${options(settings.hooks,d.hook)}</select></label>${!existing?'<label class="field full">Tanggal input<input name="createdAt" type="date" value="'+today()+'" required></label>':''}</div><div class="model-picker" id="modelPicker" aria-label="Pilih desain nametag">${modelCards(appearance.model)}</div><p id="chosenModelPreview" class="form-help">Atur bahan dan tampilan pada tiap nametag. Pratinjau berubah sesuai pilihan.</p>${modelGuide()}<div class="mini-items" id="itemForms"></div>${!existing?'<button type="button" class="text-btn" id="extraItemBtn">＋ Tambah nama dalam pesanan ini</button>':''}${existing?`<div class="form-grid" style="margin-top:18px"><label class="field">Tahap produksi<select name="currentStep">${STAGES.map((s,i)=>`<option value="${i+1}" ${d.currentStep===i+1?'selected':''}>${i+1} · ${s}</option>`).join('')}</select></label><label class="field">Cetak ke-<input type="number" readonly name="printCount" value="${d.printCount}" aria-describedby="printCountHelp"><small id="printCountHelp">Otomatis bertambah lewat Cetak ulang hari ini.</small></label><label class="field full">Alasan cetak ulang / cacat<input name="rejectReason" value="${C.esc(d.rejectReason||'')}"></label><label class="field full"><span><input type="checkbox" name="isReject" ${d.isReject?'checked':''}> Tandai perlu cetak ulang</span></label></div>`:''}<p id="orderError" class="form-error"></p><div class="form-actions">${existing&&S.snapshot.role==='admin'?'<button type="button" class="btn danger" id="deleteBtn">Hapus ke pemulihan</button>':''}<button class="btn primary" id="saveOrderBtn">Simpan perubahan</button></div></form>`);
 $('orderModel').onchange=()=>{$('modelPicker').innerHTML=modelCards($('orderModel').value);$('itemForms').querySelectorAll('.item-form').forEach(updateItemPreview);modalDirty=true;};
 $('modelPicker').onclick=e=>{const b=e.target.closest('[data-choose-model]');if(!b)return;$('orderModel').value=b.dataset.chooseModel;$('orderModel').onchange();modalDirty=true;};
 const itemTemplate=(v,i)=>`<div class="item-form"><div class="item-head"><span>Nametag ${i+1}</span>${i?'<button type="button" class="text-btn remove-item">Hapus item</button>':''}</div><div class="form-grid"><label class="field">Nama<input data-field="name" required value="${C.esc(v.name||'')}"></label><label class="field">NIP / jabatan<input data-field="nip" value="${C.esc(v.nip||'')}"></label><label class="field full">Logo<input data-field="logo" value="${C.esc(v.logo||'')}" list="logoList"></label><label class="field full">Catatan / custom<textarea data-field="notes" rows="2">${C.esc(C.designFor(v).notes)}</textarea></label></div>${designControls(v)}<div class="item-preview" aria-label="Pratinjau nametag ${i+1}"></div></div>`;
 $('itemForms').innerHTML=itemTemplate(d,0)+`<datalist id="logoList">${(S.snapshot.logos||[]).map(v=>'<option value="'+C.esc(v)+'">').join('')}</datalist>`;
 $('itemForms').insertAdjacentHTML('beforeend',`<datalist id="orderSwatches">${DESIGN_SWATCHES.map(([name,hex])=>`<option value="${hex}" label="${C.esc(name)}"></option>`).join('')}</datalist>`);
 const refreshItemPreviews=()=>$('itemForms').querySelectorAll('.item-form').forEach(updateItemPreview);
 refreshItemPreviews();
 $('orderSku').oninput=()=>{refreshItemPreviews();modalDirty=true;};
 if($('extraItemBtn'))$('extraItemBtn').onclick=()=>{const n=$('itemForms').querySelectorAll('.item-form').length;if(n>=50){toast('Maksimal 50 nametag sekali input.');return;}$('itemForms').insertAdjacentHTML('beforeend',itemTemplate({},n));refreshItemPreviews();modalDirty=true;};
 $('itemForms').oninput=e=>{const box=e.target.closest('.item-form');if(box){updateItemPreview(box);modalDirty=true;}};
 $('itemForms').onclick=e=>{if(e.target.classList.contains('remove-item')){e.target.closest('.item-form').remove();modalDirty=true;}};
 if($('deleteBtn'))$('deleteBtn').onclick=async()=>{if(!confirm('Pindahkan '+existing.name+' ke Pemulihan?'))return;try{await enqueue([{kind:'delete',id:existing.id,expectedRevision:existing.revision}]);modalDirty=false;closeModal();}catch(e){$('orderError').textContent=errorMessage(e);}};
 $('orderForm').onsubmit=async e=>{e.preventDefault();$('saveOrderBtn').disabled=true;try{const f=new FormData(e.target),common=Object.fromEntries(f),boxes=[...$('itemForms').querySelectorAll('.item-form')];
 const ops=boxes.map(box=>{
  const item=collectItem(box),chosen=itemDesign(box,common.model,item.notes);
  const data={...C.fields(d),...common,...item,...C.encodeDesign({...d,sku:common.sku},chosen,settings.models),currentStep:existing?Number(f.get('currentStep')):1,printCount:existing?Number(d.printCount):1,printCycleId:existing?d.printCycleId||'':'',isReject:existing?f.get('isReject')==='on':false,createdAt:existing?d.createdAt:new Date(common.createdAt+'T12:00:00+07:00').toISOString()};
  if(!C.designFor(data).material)throw new Error('SKU memuat STNL dan KUN. Pilih bahan secara manual.');
  C.validateIdentifiers(data);
  return{kind:'upsert',id:existing?existing.id:C.uid('NT-'),expectedRevision:existing?existing.revision:null,data};
 });
 await enqueue(ops);modalDirty=false;closeModal();}catch(err){$('orderError').textContent=errorMessage(err);}finally{if($('saveOrderBtn'))$('saveOrderBtn').disabled=false;}};
}
async function enqueue(ops,validate){
 if(!ops.length)return;
 await editState(s=>{if(validate)validate(s);C.queueOperations(s,ops,operator);});
 toast(ops.length+' perubahan masuk antrean simpan.');sync();
}
async function advance(id){const o=viewOrders().find(x=>x.id===id);if(!o||o.currentStep>=7||o._action)return;await enqueue([{kind:'upsert',id:o.id,expectedRevision:o.revision,data:{...C.fields(o),currentStep:o.currentStep+1,isReject:false}}]);}
async function moveSelected(){
 const target=Number($('targetStage').value);if(!Number.isInteger(target)||target<1||target>7){toast('Pilih tahap tujuan dahulu.');return;}
 const rows=selectionRows().filter(o=>selected.has(o.id)&&o.currentStep!==target);
 if(!rows.length){toast('Pesanan pilihan sudah berada di tahap tujuan atau perlu diperiksa.');return;}
 const backwards=rows.filter(o=>o.currentStep>target).length;
 if(!confirm(`Pindahkan ${rows.length} nametag langsung ke tahap ${target} · ${STAGES[target-1]}?${backwards?'\n'+backwards+' nametag akan kembali ke tahap sebelumnya.':''}`))return;
 const btn=$('moveSelected');btn.disabled=true;
 try{
  await enqueue(rows.map(o=>({kind:'upsert',id:o.id,expectedRevision:o.revision,data:{...C.fields(o),currentStep:target}})),state=>{
   const current=new Map(C.overlay(state.snapshot,state.pending).map(o=>[o.id,o]));
   if(rows.some(o=>!current.has(o.id)||current.get(o.id).revision!==o.revision||current.get(o.id)._action||state.pending.some(p=>p.operation.id===o.id&&p.status==='blocked')))throw new Error('Ada pesanan yang berubah saat dipilih. Periksa daftar terbaru lalu ulangi pemindahan.');
  });
  selected.clear();$('targetStage').value='';render();
 }catch(e){toast(errorMessage(e));}finally{btn.disabled=!$('targetStage').value;}
}
function reprintModal(ids){
 if(!S.snapshot?.capabilities?.printCycle){toast('Perbarui Apps Script lalu Muat ulang untuk memakai Cetak ulang hari ini.');return;}
 const available=new Map([...viewArchives(),...viewOrders()].map(o=>[o.id,o])),rows=[...new Set(ids)].map(id=>available.get(id)).filter(Boolean);
 if(!rows.length){toast('Pilih nametag yang perlu dibuat ulang.');return;}if(rows.length>100){toast('Pilih maksimal 100 nametag untuk satu permintaan cetak ulang.');return;}
 if(rows.some(o=>S.pending.some(p=>p.operation.id===o.id)||o._action)){toast('Selesaikan antrean simpan nametag pilihan sebelum meminta cetak ulang.');return;}
 if(rows.some(o=>o.archiveStatus)&&S.snapshot.role!=='admin'){toast('Cetak ulang dari arsip memerlukan akses pemilik.');return;}
 if(rows.some(o=>Number(o.printCount)>=999)){toast('Ada nametag yang sudah mencapai cetak ke-999. Periksa pesanan dahulu.');return;}
 let busy=false;
 modal('Cetak ulang hari ini',`<p class="form-help">${rows.length} nametag masuk ke <b>1 · Cetak vinyl</b> untuk ${fmtDate(today())} (mengikuti tanggal saat disimpan). Nomor cetakan bertambah satu dan tanggal pesanan awal tetap tercatat. Pesanan dari arsip dipindahkan kembali ke antrean aktif.</p><div class="reprint-items">${rows.map(o=>`<article><b>${C.esc(o.name)}</b><span>NP ${C.esc(o.mp)} · cetak ke-${Number(o.printCount)||1} → ${(Number(o.printCount)||1)+1}</span><small>Pesanan awal ${fmtDate(o.createdAt)}${o.archiveStatus?' · dari arsip':''}</small></article>`).join('')}</div><form id="reprintForm"><label class="field">Alasan cetak ulang<select id="reprintReason" required><option>Kotor / bernoda</option><option>Hasil cetak kurang jelas</option><option>Tergores / rusak</option><option>Kesalahan hasil produksi</option><option>Lainnya</option></select></label><label class="field">Keterangan tambahan<textarea id="reprintNote" rows="3" maxlength="450" placeholder="Contoh: ada noda pada permukaan nametag"></textarea></label><p class="form-help">Jika nama, NIP, atau model perlu dikoreksi, edit datanya dahulu. Cetak ulang menggunakan detail pesanan yang tersimpan.</p><p id="reprintError" class="form-error" role="alert"></p><div class="form-actions"><button class="btn primary" id="reprintSubmit">Masukkan ke antrean hari ini</button></div></form>`);
 $('reprintForm').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;$('reprintSubmit').disabled=true;try{
  const day=today(),category=$('reprintReason').value,note=$('reprintNote').value.trim();if(category==='Lainnya'&&!note)throw new Error('Isi keterangan untuk alasan Lainnya.');const reason=category+(note?' — '+note:'');
  const ops=rows.map(o=>{C.validateIdentifiers(o);return{kind:'reprint',id:o.id,expectedRevision:o.revision,reason,productionDate:day,data:C.fields(o)};});
  await enqueue(ops,state=>{const live=new Map([...(state.snapshot?.archives||[]),...C.overlay(state.snapshot,state.pending)].map(o=>[o.id,o]));if(rows.some(o=>live.get(o.id)?.revision!==o.revision||state.pending.some(p=>p.operation.id===o.id)))throw new Error('Pesanan berubah atau sedang disimpan. Buka ulang Cetak ulang untuk memeriksa data terbaru.');});
  modalDirty=false;closeModal();go('active');$('dateFilter').value=day;render();toast(rows.length+' nametag masuk jadwal produksi hari ini. Status simpan mengikuti konfirmasi pusat.');
 }catch(err){if($('reprintError'))$('reprintError').textContent=errorMessage(err);}finally{busy=false;if($('reprintSubmit'))$('reprintSubmit').disabled=false;}};
}

async function acknowledge(p,result){await editState(s=>C.applyAcknowledgment(s,p.operation,result));}
function scheduleSync(delay=0){clearTimeout(syncTimer);syncTimer=setTimeout(sync,delay);}
function saveError(state,opId,error){const row=state.pending.find(p=>p.operation.opId===opId);if(!row)return;row.error=errorMessage(error);row.code=error.code||'NETWORK';if(!C.retryable(error)&&error.code!=='AUTH_REQUIRED')row.status='blocked';}
async function sync(force=false){
 if(!db||!token)return;
 if(running){syncRequested=true;refreshRequested=refreshRequested||force===true;return;}
 if(navigator.onLine===false){updateConnection('Koneksi terputus','warn');return;}
 clearTimeout(syncTimer);running=true;syncRequested=false;const generation=authGeneration,ep=endpoint,tk=token;let failed=false,locked=false,lastFailure=null;
 const task=async()=>{if(generation!==authGeneration||ep!==endpoint)return;updateConnection(S.pending.length?'Mengirim perubahan…':'Memeriksa pusat…');try{
  locked=true;const saved=await storage(null,ep);if(generation!==authGeneration||ep!==endpoint)return;S=saved;let n=0,wrote=false,needsSnapshot=force===true;
  if(!S.snapshot?.capabilities){const snapshot=await C.request(ep,tk,'snapshot');snapshot.capabilities??={mutateBatch:0};if(generation!==authGeneration)return;await editState(s=>{s.snapshot=snapshot;s.lastSync=new Date().toISOString();});}
  const started=Date.now();
  while(n++<100&&generation===authGeneration&&Date.now()-started<25000){
   const caps=S.snapshot?.capabilities||{},limit=Math.max(1,Math.min(100,Number(caps.mutateBatch)||1));let batch=[];
   // Freeze the payload in the same IndexedDB transaction as attempted=true.
   await editState(s=>{C.repairPendingDependencies(s);const ready=C.readyOperations(s.pending,limit);for(const p of ready)p.attempted=true;batch=JSON.parse(JSON.stringify(ready));inflightIds=new Set(batch.map(p=>p.operation.id));});
   if(generation!==authGeneration)return;if(!batch.length)break;
   updateConnection('Menyimpan '+batch.length+' · '+S.pending.length+' tersisa','warn');
   let responseHandled=false;const sent=Date.now();
   try{
    if(batch.length===1&&!caps.writeBatch){
     const p=batch[0],result=await C.request(ep,tk,'mutate',{operation:p.operation,operator:p.operator},65000);if(generation!==authGeneration)return;await acknowledge(p,result);wrote=true;needsSnapshot=needsSnapshot||p.operation.kind!=='upsert';lastSaveStats={count:1,ms:Date.now()-sent};
    }else{
     const result=C.checkBatchResponse(batch,await C.request(ep,tk,'mutateBatch',{operations:batch.map(p=>({operation:p.operation,operator:p.operator}))},65000));
     if(generation!==authGeneration)return;let retryError=null,confirmed=0;
     await editState(s=>{for(const row of result.results){const p=batch.find(x=>x.operation.opId===row.opId);if(row.ok){C.applyAcknowledgment(s,p.operation,row.data);confirmed++;needsSnapshot=needsSnapshot||p.operation.kind!=='upsert';}else{const e=Object.assign(new Error(row.error),{code:row.code});saveError(s,row.opId,e);if(C.retryable(e)||e.code==='AUTH_REQUIRED')retryError=e;}}});
     wrote=wrote||confirmed>0;lastSaveStats={count:confirmed,ms:Date.now()-sent};responseHandled=true;if(retryError)throw retryError;
    }
    retryCount=0;
   }catch(e){
    if(generation!==authGeneration)return;
    if(e.code==='UPGRADE_REQUIRED'&&(batch.length>1||caps.writeBatch)){await editState(s=>{s.snapshot.capabilities={mutateBatch:0};});continue;}
    if(!responseHandled)await editState(s=>{for(const p of batch)saveError(s,p.operation.opId,e);});if(C.retryable(e)||e.code==='AUTH_REQUIRED')throw e;
   }finally{inflightIds.clear();}
  }
  if(generation!==authGeneration)return;
  // A confirmed upsert already contains the exact stored row. Avoid a full
  // orders+archives reload after every edit; refresh on demand and once/minute.
  const expired=!S.lastSync||Date.now()-new Date(S.lastSync).getTime()>=60000;
  if(!C.readyOperations(S.pending,1).length&&(needsSnapshot||refreshRequested||(!wrote&&expired))){
   refreshRequested=false;const snapshot=await C.request(ep,tk,'snapshot');snapshot.capabilities??={mutateBatch:0};if(generation!==authGeneration)return;await editState(s=>{s.snapshot=snapshot;s.lastSync=new Date().toISOString();});
  }
  updateConnection(S.pending.length?'Ada '+S.pending.length+' perubahan menunggu':'Tersimpan di pusat',S.pending.length?'warn':'ok');
 }catch(e){failed=true;lastFailure=e;if(generation!==authGeneration)return;updateConnection(e.code==='AUTH_REQUIRED'?'Kode akses diperlukan':navigator.onLine===false?'Koneksi terputus':'Mencoba simpan kembali…','warn');toast(errorMessage(e));}finally{inflightIds.clear();render();}};
 try{if(navigator.locks)await navigator.locks.request('nf13-sync:'+ep,{ifAvailable:true},lock=>lock?task():null);else await task();}
 finally{
  running=false;const ready=C.readyOperations(S.pending,1).length,again=syncRequested||ready||refreshRequested;syncRequested=false;
  if(token&&navigator.onLine!==false){
   if(failed&&lastFailure&&C.retryable(lastFailure)&&ready)scheduleSync(Math.min(30000,2000*Math.pow(2,Math.min(retryCount++,4))));
   else if(!failed&&again)scheduleSync(locked?0:1500);
  }
 }
}
async function checkOp(opId){
 const ctx=accessContext();
 const p=S.pending.find(x=>x.operation.opId===opId);if(!p)return;const op=p.operation,current=S.snapshot?.orders.find(x=>x.id===op.id);
 modal('Periksa perubahan',`<p class="form-help">${C.esc(p.error||'Perubahan ini belum mendapat konfirmasi pusat. Jika koneksi terputus, kirim ulang dengan ID yang sama agar tidak membuat duplikat.')}</p><div class="compare"><div><h3>Draf perangkat ini</h3><pre>${C.esc(JSON.stringify(op.data||{aksi:op.kind,id:op.id},null,2))}</pre></div><div><h3>Versi pusat terakhir dimuat</h3><pre>${C.esc(JSON.stringify(current?C.fields(current):{status:'Tidak ada di antrean aktif'},null,2))}</pre></div></div><p class="form-help">Untuk mengambil versi pusat terbaru, tutup dialog lalu klik Muat ulang.</p><div class="form-actions"><button class="btn" id="retryOp">Coba kirim lagi</button>${p.status==='blocked'?'<button class="btn danger" id="discardOp">Gunakan versi pusat</button>':''}${p.status==='blocked'&&op.kind==='upsert'&&current?'<button class="btn primary" id="rebaseOp">Terapkan draf setelah diperiksa</button>':''}</div><p id="opError" class="form-error"></p>`);
 const view=modalRevision,valid=()=>sameAccess(ctx)&&view===modalRevision;
 $('retryOp').onclick=async()=>{await editState(s=>{const x=s.pending.find(x=>x.operation.opId===opId);if(x){x.status='queued';x.error='';}});closeModal();sync();};
 if($('discardOp'))$('discardOp').onclick=async()=>{if(!confirm('Ekspor draf lalu batalkan SEMUA perubahan tertunda untuk pesanan ini?'))return;download('draf-dibatalkan-'+op.id+'.json',S.pending.filter(x=>x.operation.id===op.id));await editState(s=>{NFPrint.cancelOperations(s,s.pending.filter(x=>x.operation.id===op.id).map(x=>x.operation.opId));s.pending=s.pending.filter(x=>x.operation.id!==op.id);});closeModal();};
 if($('rebaseOp'))$('rebaseOp').onclick=async()=>{try{if(!valid())return;const fresh=await C.request(ctx.endpoint,token,'snapshot');if(!valid())return;const remote=fresh.orders.find(x=>x.id===op.id);if(!remote)throw new Error('Pesanan tidak lagi aktif. Gunakan pemulihan jika diperlukan.');if(remote.revision!==current.revision){await editState(s=>s.snapshot=fresh,ctx);if(!valid())return;checkOp(opId);toast('Versi pusat berubah lagi. Periksa perbandingan terbaru.');return;}if(!confirm('Terapkan draf ini di atas versi pusat yang telah ditampilkan?'))return;
 const dependent=S.pending.filter(x=>x.operation.id===op.id);if(dependent.length>1)throw new Error('Ada beberapa perubahan untuk ID ini. Ekspor draf dan gunakan versi pusat dahulu, lalu edit ulang.');
 await editState(s=>{s.pending=s.pending.filter(x=>x.operation.opId!==opId);s.snapshot=fresh;const replacement={...op,data:NFPrint.rebaseData(s,op,remote),opId:C.uid(),expectedRevision:remote.revision};s.pending.push({operation:replacement,status:'queued',createdAt:new Date().toISOString(),operator});NFPrint.relinkOperation(s,opId,replacement.opId);},ctx);if(!valid())return;closeModal();sync();}catch(e){if(valid())$('opError').textContent=errorMessage(e);}};
}
function batchModal(){
 if(!S.snapshot)return authModal();
 modal('Impor massal',`<p class="form-help">Satu baris = satu nametag. Tempel maksimal 100 baris dari Excel, Sheets, atau hasil Gemini, lalu periksa sebelum menyimpan.</p><div class="bulk-tools"><button class="btn small" id="bulkDownload">Unduh template TSV</button><button class="btn small" id="bulkCopyHeader">Salin format</button><button class="btn small" id="bulkCopyPrompt">Salin prompt Gemini</button></div><form id="batchForm"><label class="field">Urutan kolom jika data tanpa judul<select id="bulkLayout"><option value="standard">NP · Nama · NIP · Model · Pengait · Logo · Resi · SKU · Catatan</option><option value="legacy">Format lama: NP · Resi · SKU · Nama · NIP · Logo · Pengait · Model · Catatan</option></select></label><p class="form-help">Hasil Gemini memakai 9 kolom. Pisahkan kolom dengan TAB atau tanda |. Jika ingin mengisi bahan dan warna di kolom tersendiri, gunakan judul dari Salin format. Bahan otomatis mengikuti SKU dan warna memakai tampilan standar jika tidak diisi. M berarti Magnet dan P berarti Peniti.</p><label class="field">Data pesanan<textarea id="batchText" rows="7" required spellcheck="false" placeholder="NP | Nama | NIP | Model | Pengait | Logo | Resi | SKU | Catatan"></textarea></label><p id="batchError" class="form-error" role="alert"></p><div class="form-actions"><button class="btn" id="bulkCheck">Periksa pratinjau</button></div></form><div id="bulkPreview" aria-live="polite"></div>${modelGuide()}<details class="bulk-reference"><summary>Daftar model nametag</summary><ul>${C.modelList(S.snapshot.settings.models).map(m=>'<li>'+C.esc(m)+'</li>').join('')}</ul><p>Model 11 memakai nama dan lis tipis 0,6 mm. Pilih model yang sesuai pesanan.</p></details>`);
 $('modal').classList.add('bulk-modal');let preview=null,saving=false;
 const stateFor=s=>({...s.snapshot,orders:C.overlay(s.snapshot,s.pending)});
 const invalid=p=>p.errors.length||p.rows.some(r=>r.errors.length);
 const invalidate=()=>{preview=null;$('bulkPreview').innerHTML='';$('batchError').textContent='';};
 $('batchText').addEventListener('input',invalidate);$('bulkLayout').onchange=invalidate;
 function renderPreview(p){
  const failedRows=p.rows.filter(r=>r.errors.length),failed=failedRows.length,warnings=p.rows.filter(r=>r.warnings.length).length;
  $('batchError').textContent=p.errors.join(' ');
  if(!p.rows.length){$('bulkPreview').innerHTML='';return;}
  const listErrors=rows=>`<ul>${rows.map(row=>`<li><strong>Baris ${row.line}</strong> · ${row.errors.map(C.esc).join(' ')}</li>`).join('')}</ul>`;
  const remainingErrors=failedRows.slice(5);
  const rowErrors=failed?`<div class="notice error" id="bulkRowErrors"><strong>Periksa data pesanan</strong>${listErrors(failedRows.slice(0,5))}${remainingErrors.length?`<details><summary>Lihat ${remainingErrors.length} baris lainnya</summary>${listErrors(remainingErrors)}</details>`:''}</div>`:'';
  function cells(row){
   if(row.shapeError)return `<td colspan="${C.BULK_COLUMNS.length+2}">Data belum terbaca</td>`;
   const design=C.designFor(row.data);
   const record={...row.data,model:design.model,notes:design.notes};
   const normal=C.BULK_COLUMNS.map(key=>`<td>${C.esc(record[key]||'–')}${key==='model'?'<div class="bulk-nametag">'+nametagPreview(row.data)+'</div>':''}</td>`).join('');
   return normal+`<td>${C.esc(design.material||'Periksa SKU')}</td><td>${C.esc(C.DESIGN_PRESETS[design.preset]||'Standar')}</td>`;
  }
  $('bulkPreview').innerHTML=`<div class="bulk-summary"><strong>${p.rows.length} nametag</strong><span>${p.rows.length-failed} valid · ${failed} perlu diperbaiki · ${warnings} perlu diperiksa</span></div>${rowErrors}<div class="table-wrap bulk-table"><table><thead><tr><th>BARIS</th>${C.BULK_LABELS.map(t=>'<th>'+C.esc(t)+'</th>').join('')}<th>Bahan</th><th>Tampilan</th><th>HASIL PEMERIKSAAN</th></tr></thead><tbody>${p.rows.map(r=>`<tr class="${r.errors.length?'bulk-invalid':''}"><td>${r.line}</td>${cells(r)}<td>${r.errors.length?'<span class="pill error">Perlu diperbaiki</span>':'<span class="pill finished">Valid</span>'}${r.warnings.length?'<ul class="bulk-warning">'+r.warnings.map(v=>'<li>'+C.esc(v)+'</li>').join('')+'</ul>':''}</td></tr>`).join('')}</tbody></table></div>${p.duplicateCount?'<label class="bulk-ack"><input type="checkbox" id="bulkDuplicateAck"> Saya sudah memeriksa '+p.duplicateCount+' baris identik. Baris tersebut memang item tambahan.</label>':''}<p class="form-help">${failed?'Perbaiki semua baris bermasalah, lalu periksa ulang.':'Seluruh baris valid akan dibuat sebagai item baru. Status tetap Menunggu simpan sampai dikonfirmasi pusat.'}</p><div class="form-actions bulk-submit"><button class="btn primary" id="bulkSave" ${invalid(p)||p.duplicateCount?'disabled':''}>Masukkan ${p.rows.length} nametag ke antrean simpan</button></div>`;
  if($('bulkDuplicateAck'))$('bulkDuplicateAck').onchange=()=>{$('bulkSave').disabled=invalid(p)||!$('bulkDuplicateAck').checked;};
  $('bulkSave').onclick=save;
 }
 $('batchForm').onsubmit=e=>{e.preventDefault();const raw=$('batchText').value,layout=$('bulkLayout').value,p=C.parseBulk(raw,stateFor(S),layout);preview={raw,layout,result:p};renderPreview(p);};
 async function save(){
  if(saving||!preview)return;const captured=preview,duplicateAck=!!$('bulkDuplicateAck')?.checked;
  if(captured.raw!==$('batchText').value||captured.layout!==$('bulkLayout').value){invalidate();return;}
  saving=true;$('bulkSave').disabled=true;
  try{
   if(invalid(captured.result))throw new Error('Perbaiki baris bermasalah sebelum menyimpan.');
   const createdAt=new Date().toISOString(),ops=captured.result.rows.map(r=>({kind:'upsert',id:C.uid('NT-'),expectedRevision:null,data:{...r.data,currentStep:1,printCount:1,isReject:false,rejectReason:'',createdAt}}));
   await enqueue(ops,s=>{const latest=C.parseBulk(captured.raw,stateFor(s),captured.layout);if(invalid(latest)||(latest.duplicateCount&&!duplicateAck)||JSON.stringify(latest.rows.map(r=>r.data))!==JSON.stringify(captured.result.rows.map(r=>r.data)))throw new Error('Data pusat atau antrean berubah. Klik Periksa pratinjau lagi untuk meninjau hasil terbaru.');});
   modalDirty=false;closeModal();go('queue');
  }catch(e){$('batchError').textContent=errorMessage(e);if($('bulkSave'))$('bulkSave').disabled=false;}finally{saving=false;}
 }
 function downloadText(name,body,type='text/plain;charset=utf-8'){const url=URL.createObjectURL(new Blob([body],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 async function copyText(value){try{await navigator.clipboard.writeText(value);toast('Teks sudah disalin.');}catch(e){$('bulkPreview').innerHTML='<label class="field">Salin teks ini secara manual<textarea id="bulkCopyFallback" rows="8" readonly></textarea></label>';$('bulkCopyFallback').value=value;$('bulkCopyFallback').select();preview=null;}}
 $('bulkDownload').onclick=()=>downloadText('Template-Impor-NametagFlow.tsv','\uFEFF'+C.bulkTemplate(),'text/tab-separated-values;charset=utf-8');
 $('bulkCopyHeader').onclick=()=>copyText(C.bulkTemplate());
 $('bulkCopyPrompt').onclick=()=>copyText(C.bulkPrompt(S.snapshot.settings));
}
async function restore(id){const r=S.snapshot?.recycle.find(x=>x.id===id)||S.snapshot?.archives.find(x=>x.id===id);if(!r||!confirm('Pulihkan pesanan ini ke antrean aktif?'))return;await enqueue([{kind:'restore',id,expectedRevision:r.revision}]);}
function archiveStatus(id){const o=viewArchives().find(x=>x.id===id);if(!o||o._pending)return;modal('Status arsip',`<form id="archiveForm"><p class="form-help">${C.esc(o.name)} · ${C.esc(o.mp)}</p><label class="field">Status<select id="archiveValue">${options(['Dalam Pengiriman','Selesai Transaksi','Kendala / Retur'],o.archiveStatus)}</select></label><div class="form-actions"><button class="btn primary">Simpan status</button></div></form>`);$('archiveForm').onsubmit=async e=>{e.preventDefault();await enqueue([{kind:'archiveStatus',id,expectedRevision:o.revision,status:$('archiveValue').value}]);modalDirty=false;closeModal();};}
async function scanModal(){
 modal('Scan resi pengiriman',`<p class="form-help">Scanner USB dapat langsung mengetik resi. Hasil scan hanya menampilkan pesanan; periksa dahulu sebelum memindahkan tahap.</p><form id="scanForm"><label class="field">Nomor resi<input id="scanInput" autofocus autocomplete="off" required></label><div class="form-actions"><button type="button" class="btn" id="cameraBtn">Buka kamera</button><button class="btn primary">Temukan pesanan</button></div></form><div id="cameraArea"></div><div id="scanResults" style="margin-top:20px"></div>`);
 function find(){const key=C.key($('scanInput').value),rows=viewOrders().filter(o=>C.key(o.resi)===key);$('scanResults').innerHTML=rows.length?`<p class="form-help">${rows.length} nametag ditemukan.</p>${rows.map(o=>`<div class="card"><h3>${C.esc(o.name)}</h3><p>${C.esc(o.mp)} · ${C.esc(STAGES[o.currentStep-1])}</p></div>`).join('')}<button class="btn primary" id="shipScan">Pindahkan yang tahap 6 ke Pengiriman</button>`:'<p class="form-error">Resi tidak ditemukan di antrean aktif.</p>';if($('shipScan'))$('shipScan').onclick=async()=>{const targets=rows.filter(o=>o.currentStep===6&&!o._action);if(!targets.length){toast('Tidak ada item tahap Packing untuk resi ini.');return;}await enqueue(targets.map(o=>({kind:'upsert',id:o.id,expectedRevision:o.revision,data:{...C.fields(o),currentStep:7}})));modalDirty=false;closeModal();};}
 $('scanForm').onsubmit=e=>{e.preventDefault();find();};$('cameraBtn').onclick=async()=>{try{if(!window.Html5Qrcode)await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js';s.onload=resolve;s.onerror=()=>reject(new Error('Pustaka kamera gagal dimuat. Gunakan input resi atau scanner USB.'));document.head.appendChild(s);});scanner=new Html5Qrcode('cameraArea');await scanner.start({facingMode:'environment'},{fps:8,qrbox:{width:250,height:150}},text=>{$('scanInput').value=text;find();scanner.stop().catch(()=>{});},()=>{});}catch(e){toast(errorMessage(e));}};
}
$('nav').onclick=e=>{const b=e.target.closest('[data-page]');if(b)go(b.dataset.page);};$('stages').onclick=e=>{const b=e.target.closest('[data-stage]');if(b){$('stageFilter').value=$('stageFilter').value===b.dataset.stage?'':b.dataset.stage;pageNo=1;selected.clear();render();}};
['search','stageFilter','dateFilter','modelFilter','hookFilter','paperFilter'].forEach(id=>$(id).addEventListener('input',()=>{pageNo=1;selected.clear();render();}));$('allDatesBtn').onclick=()=>{$('dateFilter').value='';selected.clear();render();};$('todayBtn').onclick=()=>{$('dateFilter').value=today();selected.clear();render();};
$('content').addEventListener('change',e=>{if(e.target.dataset.selectGroup){const rows=selectionRows().filter(o=>C.groupKey(o)===e.target.dataset.selectGroup);rows.forEach(o=>e.target.checked?selected.add(o.id):selected.delete(o.id));render();return;}if(e.target.dataset.select){e.target.checked?selected.add(e.target.dataset.select):selected.delete(e.target.dataset.select);render();}});
$('content').onclick=async e=>{const b=e.target.closest('button');if(!b)return;try{if(b.dataset.toggleGroup){const k=b.dataset.toggleGroup;collapsedMP.has(k)?collapsedMP.delete(k):collapsedMP.add(k);render();}if(b.dataset.packing)packingModal(b.dataset.packing);if(b.dataset.previewId)showOrderPreview(b.dataset.previewId);if(b.dataset.model)showModel(b.dataset.model);if(b.dataset.edit)openOrder(b.dataset.edit);if(b.dataset.reprint)reprintModal([b.dataset.reprint]);if(b.dataset.next)await advance(b.dataset.next);if(b.dataset.checkOp)checkOp(b.dataset.checkOp);if(b.dataset.exportOp)download('nametag-draf.json',S.pending.find(p=>p.operation.opId===b.dataset.exportOp));if(b.dataset.restore)await restore(b.dataset.restore);if(b.dataset.archiveStatus)archiveStatus(b.dataset.archiveStatus);if(b.dataset.reuse){const d=currentData().find(x=>x.id===b.dataset.reuse);openOrder(null,{...C.fields(d),mp:'',resi:'',createdAt:''});}}catch(err){toast(errorMessage(err));}};
$('pagination').onclick=e=>{const b=e.target.closest('[data-paging]');if(b){pageNo+=Number(b.dataset.paging);render();}};
$('groupByMP').onchange=e=>{groupByMP=e.target.checked;localStorage.setItem('nf13_group_by_mp',String(groupByMP));pageNo=1;render();};
$('selectAllResults').onclick=selectAllResults;$('targetStage').onchange=()=>{$('moveSelected').disabled=!$('targetStage').value;};$('moveSelected').onclick=moveSelected;
$('reprintSelected').onclick=()=>reprintModal([...selected]);
$('clearSelection').onclick=()=>{selected.clear();$('targetStage').value='';render();};$('advanceSelected').onclick=async()=>{const rows=filterRows(viewOrders()).filter(o=>selected.has(o.id)&&o.currentStep<7&&!o._action);if(!rows.length)return;if(!confirm('Lanjutkan tahap '+rows.length+' nametag yang dipilih?'))return;await enqueue(rows.map(o=>({kind:'upsert',id:o.id,expectedRevision:o.revision,data:{...C.fields(o),currentStep:o.currentStep+1,isReject:false}})));selected.clear();render();};$('archiveSelected').onclick=async()=>{const rows=filterRows(viewOrders()).filter(o=>selected.has(o.id)&&o.currentStep===7&&!o._action);if(!rows.length){toast('Pilih pesanan tahap Pengiriman terlebih dahulu.');return;}if(!confirm('Arsipkan '+rows.length+' nametag yang dipilih?'))return;await enqueue(rows.map(o=>({kind:'archive',id:o.id,expectedRevision:o.revision})));selected.clear();render();};
$('addBtn').onclick=()=>openOrder();$('batchBtn').onclick=batchModal;$('scanBtn').onclick=scanModal;$('settingsBtn').onclick=authModal;$('connection').onclick=()=>token?sync(true):authModal();$('refreshBtn').onclick=()=>page==='logs'?loadLogs():sync(true);$('exportBtn').onclick=()=>download('nametagflow-backup-'+today()+'.json',{version:13,exportedAt:new Date().toISOString(),snapshot:S.snapshot,pending:S.pending,operationReceipts:S.operationReceipts,print:{settings:printCache.printSettings,paperSettings:printCache.printPaperSettings,assets:printCache.printAssets,jobs:printCache.printJobs?.map(j=>({...j,moves:NFPrint.exportMoves(j,S)})),receipts:S.printReceipts},packingChecks:S.packingChecks,legacy:{orders:JSON.parse(localStorage.getItem('nametag_orders')||'[]'),archives:JSON.parse(localStorage.getItem('nametag_archives')||'[]')}});
window.addEventListener('online',sync);window.addEventListener('offline',()=>updateConnection('Koneksi terputus','warn'));channel?.addEventListener('message',async e=>{if(e.data.endpoint===endpoint&&db){const ctx=accessContext();try{const saved=await storage(null,ctx.endpoint),prints=await storage(null,ctx.endpoint+'::print');if(!sameAccess(ctx))return;S=saved;printCache=prints;render();}catch(err){if(sameAccess(ctx))toast(errorMessage(err));}}});
(async()=>{try{db=await openDB();S=await storage(s=>repairPrintCycleBlocks(s));printCache=await storage(null,endpoint+'::print');render();if(token)sync();else authModal();setInterval(()=>{if(!document.hidden)sync(true);},60000);}catch(e){$('notice').className='notice error';$('notice').textContent='Penyimpanan perangkat tidak tersedia: '+errorMessage(e)+'. Jangan input pesanan sebelum masalah ini selesai.';}})();

function safeLegacy(key){try{const value=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(value)?value:[];}catch(e){return [];}}
async function finishPrintJob(id){
 if(running)throw new Error('Penyimpanan sedang berjalan. Tunggu selesai lalu konfirmasi cetak lagi.');
 if(!token||navigator.onLine===false)throw new Error('Hubungkan ke pusat untuk mengonfirmasi cetak. PDF tetap tersimpan.');
 const ep=endpoint,tk=token,generation=authGeneration;running=true;
 try{
  const commit=async()=>{const fresh=await C.request(ep,tk,'snapshot');if(ep!==endpoint||generation!==authGeneration)throw new Error('Akses berubah. Buka ulang riwayat cetak.');
   await commitPrintJob(id,fresh);
  };
  if(navigator.locks)await navigator.locks.request('nf13-sync:'+ep,{ifAvailable:true},lock=>{if(!lock)throw new Error('Tab lain sedang menyimpan. Coba konfirmasi lagi sebentar.');return commit();});else await commit();
 }finally{running=false;sync();}
}
function exportWorkspace(){download('nametagflow-backup-'+today()+'.json',{version:13,endpoint,exportedAt:new Date().toISOString(),snapshot:S.snapshot,pending:S.pending,operationReceipts:S.operationReceipts,print:{settings:printCache.printSettings,paperSettings:printCache.printPaperSettings,assets:printCache.printAssets,jobs:printCache.printJobs?.map(j=>({...j,moves:NFPrint.exportMoves(j,S)})),receipts:S.printReceipts},packingChecks:S.packingChecks,legacy:{orders:safeLegacy('nametag_orders'),archives:safeLegacy('nametag_archives')}});}
function dataModal(){
 modal('Backup & pemulihan draf',`<p class="form-help">Backup ini berisi data dan draf perangkat, tanpa kode akses. Simpan sebelum pindah komputer atau membersihkan data browser.</p><div class="form-actions" style="justify-content:flex-start"><button class="btn primary" id="downloadBackup">Unduh backup perangkat</button><button class="btn" id="legacyPreview">Periksa draf web lama</button></div><label class="field" style="margin-top:20px">Baca file backup JSON<input id="backupInput" type="file" accept=".json,application/json"></label><p id="backupError" class="form-error"></p><div id="backupPreview"></div>`);
 $('downloadBackup').onclick=exportWorkspace;
 $('legacyPreview').onclick=()=>previewBackup({orders:safeLegacy('nametag_orders')});
 $('backupInput').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;if(file.size>80*1024*1024)throw new Error('Batas file backup 80 MB.');previewBackup(JSON.parse(await file.text()));}catch(err){$('backupError').textContent=errorMessage(err);}};
}
function previewBackup(backup){
 $('backupError').textContent='';if(!S.snapshot){$('backupError').textContent='Hubungkan ke pusat terlebih dahulu, lalu periksa backup.';return;}
 if(backup.endpoint&&backup.endpoint!==endpoint){$('backupError').textContent='Backup berasal dari alamat backend lain. Hubungkan ke backend asal sebelum memulihkan.';return;}
 const entries=Array.isArray(backup)?backup:backup.orders||backup.snapshot?.orders||backup.legacy?.orders||[];
 const pending=Array.isArray(backup.pending)?backup.pending:[],hasPrint=!!backup.print;
 const printRestore=hasPrint?'<div class="card"><h3>Riwayat, logo, dan pengaturan cetak</h3><p>Pulihkan bersama hubungan konfirmasi cetak. Data pusat tetap menjadi acuan.</p><button class="btn" id="restorePrintBackup">Pulihkan data cetak</button></div>':'';
 function bindPrintRestore(){if($('restorePrintBackup'))$('restorePrintBackup').onclick=async()=>{try{await restoreWorkspace(backup,false);modalDirty=false;closeModal();toast('Data cetak dan hubungan konfirmasi dipulihkan.');}catch(e){$('backupError').textContent=errorMessage(e);}};}

 if(pending.length){$('backupPreview').innerHTML=`<div class="card"><h3>${pending.length} perubahan tertunda dalam backup</h3><p>ID pengiriman asli akan dipertahankan. Jika pusat sudah menerima perubahan, pengiriman ulang tidak membuat duplikat.</p><button class="btn primary" id="restorePending">Pulihkan antrean & data cetak</button></div>`;
 $('restorePending').onclick=async()=>{const btn=$('restorePending');if(btn.disabled)return;btn.disabled=true;try{if(!confirm('Pulihkan '+pending.length+' perubahan beserta riwayat dan logo cetak ke perangkat ini?'))return;await restoreWorkspace(backup,true);modalDirty=false;closeModal();go('queue');sync();}catch(e){$('backupError').textContent=errorMessage(e);}finally{btn.disabled=false;}};return;
 }
 if(!Array.isArray(entries)||!entries.length){$('backupPreview').innerHTML=printRestore+'<p class="form-help">Tidak ditemukan draf pesanan aktif dalam sumber ini. Arsip tidak diubah menjadi pesanan aktif secara otomatis.</p>';bindPrintRestore();return;}
 const remote=new Map(S.snapshot.orders.map(o=>[o.id,o])),archived=new Set(S.snapshot.archives.map(o=>o.id)),recycled=new Set(S.snapshot.recycle.map(x=>x.id)),seen=new Set();
 const candidates=entries.filter(o=>{if(!o?.id||!o.name||seen.has(o.id))return false;seen.add(o.id);if(archived.has(o.id)||recycled.has(o.id))return false;const r=remote.get(o.id);return !r||['name','nip','model','hook','logo','mp','resi','sku','notes','currentStep','printCount','isReject'].some(k=>String(o[k]??'')!==String(r[k]??''));});
 $('backupPreview').innerHTML=printRestore+`<p class="form-help">${candidates.length} draf berbeda atau belum ada di pusat. Pilih hanya draf yang memang ingin dipulihkan. Item yang sudah ada akan meminta pemeriksaan konflik jika berubah lagi.</p>${candidates.slice(0,100).map((o,i)=>`<div class="card"><label><input type="checkbox" class="restore-choice" value="${i}"> <b>${C.esc(o.name)}</b> · ${C.esc(o.mp)}</label><p>${remote.has(o.id)?'Ada di pusat: '+C.esc(remote.get(o.id).name)+' · '+C.esc(C.designFor(remote.get(o.id)).notes||'tanpa catatan'):'Belum ada di daftar aktif yang dimuat'}<br>Draf: ${C.esc(C.designFor(o).notes||'tanpa catatan')}</p></div>`).join('')}${candidates.length?'<button class="btn primary" id="restoreChoices">Pulihkan pilihan ke antrean</button>':''}`;
 bindPrintRestore();
 if($('restoreChoices'))$('restoreChoices').onclick=async()=>{try{const picks=[...document.querySelectorAll('.restore-choice:checked')].map(x=>candidates[Number(x.value)]);if(!picks.length)throw new Error('Pilih minimal satu draf.');if(!confirm('Terapkan '+picks.length+' draf pilihan? Versi lokal dapat mengganti detail pesanan pusat.'))return;await enqueue(picks.map(o=>({kind:'upsert',id:o.id,expectedRevision:remote.get(o.id)?.revision||null,data:{...C.fields(o),createdAt:C.fields(o).createdAt||new Date().toISOString()}})));modalDirty=false;closeModal();go('queue');}catch(e){$('backupError').textContent=errorMessage(e);}};
}
$('exportBtn').textContent='Backup & draf';$('exportBtn').onclick=dataModal;
NFPrintUI.init({state:()=>({...S,...printCache,pending:S.pending,printReceipts:S.printReceipts}),save:editPrintState,restore:restoreWorkspace,context:()=>endpoint+'|'+authGeneration,endpoint:()=>endpoint,operator:()=>operator,selectedOrders:()=>selectionRows().filter(o=>selected.has(o.id)),modal,toast,dirty:v=>modalDirty=v,isDirty:()=>modalDirty,editOrder:openOrder,finish:finishPrintJob});
window.NFAppReady='13.8.14';
