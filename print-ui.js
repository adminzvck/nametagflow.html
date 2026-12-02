(function(root){
'use strict';
const P=root.NFPrint,C=root.NFCore,L=root.NFLocalFonts,$=id=>document.getElementById(id),esc=C.esc,copy=v=>JSON.parse(JSON.stringify(v));let api,active=0;
function init(adapter){api=adapter;$('printSelected').onclick=()=>openBuilder(api.selectedOrders());$('printJobsBtn').onclick=history;}
function openModal(title,body){api.modal(title,body,true);$('modal').classList.add('print-modal');}
function note(message){const el=$('pcError');if(el)el.textContent=message;else api.toast(message);}
function fileDownload(bytes,name,type){const url=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
function context(){return api.context();}
function currentView(run,ctx){return run===active&&ctx===context();}
function sameContext(saved){if(saved!==context())throw new Error('Akses atau ruang produksi berubah. Buka ulang Cetak Produksi.');}
const paperNames={acrylic:'Cetak Akrilik',metal:'Cetak Logam'};
function validSelection(rows){
 if(!rows.length)throw new Error('Centang pesanan pada daftar, lalu klik Buat lembar cetak.');
 if(rows.some(o=>o._action||o._pending))throw new Error('Selesaikan perubahan bermasalah sebelum membuat lembar cetak.');
 const groups=new Set(rows.map(C.printGroup));
 if(groups.has('review'))throw new Error('Periksa bahan dan warna dasar pesanan. SKU yang memuat STNL dan KUN harus dikoreksi secara manual.');
 if(groups.size!==1)throw new Error('Akrilik dan logam memakai kertas berbeda. Pilih satu antrean cetak dahulu.');
 return groups.values().next().value;
}
function colorDetails(design,layout){
 const preset=C.DESIGN_PRESETS[design.preset]||C.DESIGN_PRESETS.standard;
 const background=design.background==='material'?'Ikut warna bahan (area dasar tanpa isi di PDF)':design.background.toUpperCase();
 let colors='Dasar '+background+' · Nama '+design.text.toUpperCase();
 if(layout?.nip)colors+=' · NIP '+design.nipColor.toUpperCase();
 if(layout?.border||layout?.nip)colors+=' · Lis/garis '+design.lineColor.toUpperCase();
 return '<br><b>Bahan:</b> '+esc(design.material||'Perlu diperiksa')+'<br><b>Tampilan:</b> '+esc(preset)+' · '+esc(colors);
}

function fontStateHtml(engine=P.BUILD){const label=P.boldFontEngine(engine)?'Arial Bold':'Arial Regular',swisLabel=P.swisBoldEngine(engine)?'Swis721 BT Bold':'Swis721 BT Regular',st=L?L.status(engine):{ready:false,arial:false,swis:false};return `<div class="font-status"><p><b>${label}:</b> ${st.arial?'✓ '+esc(st.arialSource||'siap'):'Belum terhubung'}</p><p><b>${swisLabel}:</b> ${st.swis?'✓ '+esc(st.swisSource||'siap'):'Belum terhubung'}</p></div>`;}
function showFontSetup(rows,onReady,error,onBack,engine=P.BUILD){
 const run=active,ctx=context();
 const bold=P.boldFontEngine(engine),label=bold?'Arial Bold':'Arial Regular',key=P.arialFontKey(engine),swisKey=P.swisFontKey(engine),swisLabel=P.swisBoldEngine(engine)?'Swis721 BT Bold':'Swis721 BT Regular',chars=L?L.charsFromOrders(rows):'';openModal(onBack?'Kelola font Corel asli':'Hubungkan font Corel asli',`<p class="form-help">Lembar ini membuat kurva PDF dari <b>${label} asli${bold?' · 28 pt untuk nama tanpa NIP':''}</b> dan <b>${swisLabel} asli</b> milik PC ini. File font tidak diunggah ke GitHub atau server.</p><div id="pcFontStatus">${fontStateHtml(engine)}</div>${error?`<p class="form-error">${esc(error)}</p>`:''}<div class="font-connect"><button class="btn" id="pcDetectFonts">Deteksi font yang terpasang</button><label class="field">${label} (.ttf)<input type="file" id="pcArialFile" accept=".ttf,font/ttf"></label><label class="field">${swisLabel} (.ttf)<input type="file" id="pcSwisFile" accept=".ttf,font/ttf"></label></div><p class="form-help">Jika deteksi otomatis tidak tersedia, klik Pilih file pada ${label}. Di Windows, masukkan <b>${bold?'C:\\Windows\\Fonts\\arialbd.ttf':'C:\\Windows\\Fonts\\arial.ttf'}</b> pada kolom Nama file, lalu klik Buka. Swis721 BT pilih ${P.swisBoldEngine(engine)?'Bold':'Regular/Roman'}.  Jangan pilih Italic. Font yang berhasil dibaca disimpan hanya di browser PC ini.</p><button class="text-btn" id="pcClearFonts">Hapus font lokal dari NametagFlow</button><p id="pcError" class="form-error" role="alert"></p><div class="form-actions">${onBack?'<button class="btn" id="pcFontBack">Kembali</button>':''}<button class="btn primary" id="pcFontContinue">Lanjut cetak</button></div>`);
 function refresh(){if($('pcFontStatus'))$('pcFontStatus').innerHTML=fontStateHtml(engine);if($('pcFontContinue'))$('pcFontContinue').disabled=!L||!L.status(engine).ready;}
 async function act(fn){if(!currentView(run,ctx))return;try{note('');await fn();if(currentView(run,ctx))refresh();}catch(e){if(currentView(run,ctx)){note(e.message);refresh();}}}
 $('pcDetectFonts').onclick=()=>act(()=>L.detect(chars,engine));$('pcArialFile').onchange=e=>act(()=>L.loadFile(key,e.target.files[0],chars));$('pcSwisFile').onchange=e=>act(()=>L.loadFile(swisKey,e.target.files[0],chars));$('pcClearFonts').onclick=()=>act(async()=>{if(!confirm('Hapus Arial dan Swis721 BT yang tersimpan lokal dari NametagFlow di PC ini?'))return;await L.clear();});$('pcFontContinue').onclick=()=>{if(!currentView(run,ctx)||!L.status(engine).ready)return;active++;return onReady();};if(onBack)$('pcFontBack').onclick=()=>{if(!currentView(run,ctx))return;active++;return onBack();};refresh();
}
async function ensureCorelFonts(rows,onReady,engine=P.BUILD){
 const run=active,ctx=context();if(!L){api.toast('Modul font lokal belum termuat. Muat ulang aplikasi.');return false;}
 const chars=L.charsFromOrders(rows);let err='';
 try{await L.restore(chars);if(!currentView(run,ctx))return false;if(!L.status(engine).ready)await L.detect(chars,engine);}catch(e){err=e.message;}
 if(!currentView(run,ctx))return false;
 if(L.status(engine).ready){L.prepare(rows,engine);return true;}showFontSetup(rows,onReady,err,undefined,engine);return false;
}

function fontSummaryHtml(layout){const names=new Set(),nips=new Set();for(const page of layout.pages)for(const item of page){if(item.art.font)names.add(item.art.font+(item.art.nameSizePt?' · '+Number(item.art.nameSizePt.toFixed(2))+' pt':'')+(' · lebar '+Math.round(item.art.nameWidthScale*100)+'%'));if(item.art.nipFont)nips.add(item.art.nipFont+' · lebar '+Math.round(item.art.nipWidthScale*100)+'%');}return `<div class="font-status"><b>Font pada lembar ini</b><p>Font nama: ${[...names].map(esc).join(' · ')||'Tidak ada'}</p>${nips.size?`<p>Font NIP / jabatan: ${[...nips].map(esc).join(' · ')}</p>`:''}</div>`;}
async function manageFonts(rows,onReturn,engine=P.BUILD){if(!L){api.toast('Modul font lokal belum termuat. Muat ulang aplikasi.');return;}const run=++active,ctx=context();try{await L.restore(L.charsFromOrders(rows));if(run!==active)return;sameContext(ctx);showFontSetup(rows,onReturn,'',onReturn,engine);}catch(e){api.toast(e.message);}}
const labels={pageWidth:'Lebar kertas',pageHeight:'Tinggi kertas',tagWidth:'Lebar nametag',tagHeight:'Tinggi nametag',margin:'Margin kertas',gapX:'Jarak kolom',gapY:'Jarak baris',nameHeight:'Ukuran font nama tanpa NIP',nameNipHeight:'Ukuran font nama dengan NIP',nipHeight:'Ukuran font NIP / jabatan',shortSpacing:'Spasi nama < 8 huruf',condense:'Pengali lebar semua tulisan',nameWidthScale:'Lebar nama tanpa NIP',nameNipWidthScale:'Lebar nama dengan NIP',nipWidthScale:'Lebar nomor NIP'};
function inputs(s,keys){return keys.map(k=>`<label class="field">${labels[k]}${k==='nameHeight'?' (pt)':k.endsWith('WidthScale')?' (%)':k==='condense'?'':' (mm)'}<input type="number" step="${k.endsWith('WidthScale')?'1':k==='nameHeight'||k==='condense'?'.01':'.1'}" id="pc_${k}" data-print-setting="${k}" value="${k==='nameHeight'?Number((s[k]*72/25.4).toFixed(6)):k.endsWith('WidthScale')?Number((s[k]*100).toFixed(2)):s[k]}" required></label>`).join('');}
async function openBuilder(rows,draft){
 let group;
 try{group=validSelection(rows);}catch(e){api.toast(e.message);return;}
 if(!api.state().snapshot?.capabilities?.printCycle){api.toast('Perbarui Apps Script lalu Muat ulang sebelum mencetak.');return;}
 const run=++active,ctx=context();rows=copy(rows);
 try{if(!(await ensureCorelFonts(rows,()=>openBuilder(rows,draft))))return;}catch(e){if(currentView(run,ctx))api.toast(e.message);return;}
 if(!currentView(run,ctx))return;
 const state=api.state(),savedSettings=state.printPaperSettings?.[group]??(group==='acrylic'?state.printSettings:undefined);
 const designs=rows.map(C.designFor);
 const hasLogo=o=>C.modelLayout(C.designFor(o).model)?.logo;
 let s=P.currentSettings(draft?.settings??savedSettings,rows.some(hasLogo)),assets=copy(draft?.assets||state.printAssets||{}),layout,selectedItem=Math.min(draft?.selectedItem||0,rows.length-1),page=draft?.page||0,busy=false,uploads=0;
 const uploadErrors=new Map(draft?.uploadErrors||[]),uploadVersions=new Map();
 if(!draft)for(const [key,asset] of Object.entries(assets))if(asset?.omit)delete assets[key];
 const needs=[...new Map(rows.filter(hasLogo).map(o=>[P.logoKey(o),o])).entries()];
 const paperHint=group==='metal'
  ?'Kuningan dan stainless berbagi ukuran kertas Logam. Periksa ukuran dan susunan sebelum mengunduh PDF.'
  :'Ukuran kertas Akrilik menggunakan pengaturan khusus antrean ini.';
 const paperReview=group==='metal'
  ?`<label class="print-check"><input type="checkbox" id="pcPaperReviewed" ${(draft?.paperReviewed??Boolean(savedSettings))?'checked':''}> Saya sudah memeriksa ukuran dan susunan kertas Logam.</label>`
  :'';
 openModal(paperNames[group],`<div class="print-intro"><div><b>${rows.length} nametag dipilih</b><p>${esc(paperHint)}</p></div><div class="form-actions"><button class="btn small" id="pcManageFonts">Kelola font</button><button class="btn small" id="pcHistory">Riwayat cetak</button></div></div><div class="print-workbench"><section class="print-controls"><details open><summary>Kertas & ukuran · ${esc(paperNames[group])}</summary><div class="print-presets"><button class="btn small" data-paper="290">Sumber Corel · 210 × 290</button><button class="btn small" data-paper="297">A4 · 210 × 297</button></div><label class="field">Susunan lembar<select id="pc_layoutMode" data-print-layout><option value="corel29" ${s.layoutMode==='corel29'?'selected':''}>Corel hemat · 29 posisi</option><option value="grid" ${s.layoutMode==='grid'?'selected':''}>Grid biasa</option></select></label><p class="form-help">Mode Corel meniru susunan referensi: 2 × 13 posisi utama + 3 posisi samping diputar 90°.</p><div class="print-fields">${inputs(s,['pageWidth','pageHeight','tagWidth','tagHeight','margin','gapX','gapY'])}</div><label class="print-check"><input type="checkbox" id="pc_cropMarks" ${s.cropMarks?'checked':''}> Tanda potong</label>${paperReview}</details><details><summary>Ukuran tulisan</summary><p class="form-help">Tanpa logo maks. 73 mm; dengan logo maks. 55 mm. Nama tanpa NIP memakai lebar awal 70% mengikuti proporsi umum referensi Corel. Jika masih melewati batas, lebar dipadatkan lagi. Nama di bawah batas tidak diperbesar. Nama satu kata di bawah 8 huruf tetap memakai spasi tambahan.</p><div class="print-fields">${inputs(s,['nameHeight','nameWidthScale','nameNipHeight','nameNipWidthScale','nipHeight','nipWidthScale','shortSpacing','condense'])}</div><p class="form-help">Pengaturan awal nama tanpa NIP: Arial Bold asli 28 pt (9,877778 mm), lebar 70%. Tinggi huruf tetap; proporsi mendatar dibuat lebih ramping. Atur lebar 40–100% jika perlu. Nama dengan NIP memakai Swis721 BT Bold 21 pt, lebar 70%; nomor NIP memakai font yang sama 13 pt, lebar 79%. PDF memakai bentuk huruf dari file font asli. Batas lebar adalah maksimum, bukan lebar wajib.</p></details>${needs.length?`<details open><summary>Logo pesanan (${needs.length})</summary><p class="form-help">Pilih lambang yang sesuai dengan label logo pada pesanan. Posisi dan ukuran menyesuaikan model secara otomatis. PNG transparan baru dipangkas pada margin transparannya. JPG dan latar putih dipertahankan. Unggah ulang PNG lama jika ingin memangkas marginnya. Maksimal 5 MB per file. Disarankan minimal 300 dpi pada ukuran cetak; di bawah 150 dpi ditolak. Gambar logo tersimpan di browser ini. Pilihan logo kosong hanya berlaku untuk lembar ini.</p>${needs.map(([key,o],i)=>`<div class="print-logo"><b>${esc(o.logo||'Model '+C.modelNumber(C.designFor(o).model))}</b><span id="pcLogoStatus${i}"></span><label class="field">Pilih logo<input type="file" accept="image/png,image/jpeg" data-logo-upload="${i}"></label><label class="print-check"><input type="checkbox" data-logo-omit="${i}" ${assets[key]?.omit?'checked':''}> Sengaja kosongkan logo pada lembar ini</label></div>`).join('')}</details>`:''}<details open><summary>Periksa pesanan</summary><label class="field">Nametag<select id="pcItem">${rows.map((o,i)=>`<option value="${i}">${i+1}. ${esc(o.name)} · Model ${C.modelNumber(designs[i].model)} · ${esc(designs[i].material)} · NP ${esc(o.mp)}</option>`).join('')}</select></label><div id="pcTag"></div><div id="pcItemInfo"></div><button class="btn small" id="pcEdit">Edit data pesanan ini</button><p class="form-help">Perbaikan data disimpan lewat formulir pesanan. Setelah itu pilih pesanan kembali untuk membuat lembar baru.</p></details></section><section class="print-preview"><div class="print-preview-head"><strong id="pcStats"></strong><div><button class="btn small" id="pcPrev" aria-label="Lembar sebelumnya">‹</button><span id="pcPage"></span><button class="btn small" id="pcNext" aria-label="Lembar berikutnya">›</button></div></div><div id="pcFontsUsed"></div><div id="pcSheet" class="print-paper"></div><p class="form-help">Pratinjau diperkecil di layar. PDF memakai ukuran asli.</p></section></div><div id="pcWarnings" class="print-warnings"></div><p id="pcError" class="form-error" role="alert"></p><div class="print-bottom"><label class="print-check"><input type="checkbox" id="pcReviewed"> Nama, NIP, model, bahan, warna, logo, dan catatan custom sudah saya periksa.</label><button class="btn primary" id="pcExport">Simpan & unduh PDF</button></div><p class="form-help">Cetak PDF dengan skala 100% / Actual size. Matikan Fit / Sesuaikan halaman. Tahap pesanan baru berubah setelah kamu mengonfirmasi Selesai Cetak.</p>`);
 function read(){for(const k of Object.keys(labels))s[k]=Number($('pc_'+k).value)*(k==='nameHeight'?25.4/72:k.endsWith('WidthScale')?.01:1);s.layoutMode=$('pc_layoutMode').value;s.cropMarks=$('pc_cropMarks').checked;return P.settings(s);}
 function redraw(){if(run!==active||!$('pcSheet'))return;try{s=read();layout=P.plan(rows,s,assets,true);page=Math.min(page,layout.pages.length-1);$('pcFontsUsed').innerHTML=fontSummaryHtml(layout);$('pcSheet').innerHTML=P.sheetSvg(layout,page);$('pcStats').textContent=`${layout.pages.length} lembar · hingga ${layout.grid.capacity} nametag / lembar`;$('pcPage').textContent=`${page+1} / ${layout.pages.length}`;$('pcPrev').disabled=page===0;$('pcNext').disabled=page>=layout.pages.length-1;
 const o=rows[selectedItem],design=designs[selectedItem],a=P.artwork(o,s,assets,true);$('pcTag').innerHTML=P.tagSvg(o,s,assets);$('pcItemInfo').innerHTML=`<p class="form-help">NP ${esc(o.mp)}<br>Cetak ke-${Number(o.printCount)||1}<br>NIP / jabatan: ${esc(o.nip||'Tidak ada')}<br>Font nama: ${esc(a.font)}${a.nipFont?'<br>Font NIP: '+esc(a.nipFont):''}<br>Lebar nama: ${a.nameWidth.toFixed(1)} mm${colorDetails(design,C.modelLayout(design.model))}${design.notes?'<br><b>Catatan:</b> '+esc(design.notes):''}</p>`;
 const warnings=layout.pages.flat().filter(v=>v.art.warnings.length);$('pcWarnings').innerHTML=warnings.length?`<details><summary>${warnings.length} nametag perlu diperiksa</summary>${warnings.map(v=>`<p><b>${esc(v.order.name)}:</b> ${esc(v.art.warnings.join(' '))}</p>`).join('')}</details>`:'';
 needs.forEach(([key],i)=>{$('pcLogoStatus'+i).textContent=assets[key]?.data?'Logo siap':assets[key]?.omit?'Area logo kosong':'Belum ada gambar';});note([...uploadErrors.values()].join(' '));$('pcExport').disabled=busy||uploads>0||uploadErrors.size>0||(group==='metal'&&!$('pcPaperReviewed').checked);
 }catch(e){layout=null;$('pcFontsUsed').innerHTML='';$('pcSheet').innerHTML='';$('pcTag').innerHTML='';$('pcStats').textContent='Periksa pengaturan';$('pcExport').disabled=true;note(e.message);}}
 const paperReviewBox=group==='metal'?$('pcPaperReviewed'):null;
 if(paperReviewBox)paperReviewBox.onchange=()=>redraw();
 $('modalBody').querySelectorAll('[data-print-setting],[data-print-layout],#pc_cropMarks').forEach(el=>el.oninput=()=>{
  if(paperReviewBox&&['pc_pageWidth','pc_pageHeight','pc_layoutMode'].includes(el.id))paperReviewBox.checked=false;
  $('pcReviewed').checked=false;redraw();
 });
 $('modalBody').querySelectorAll('[data-paper]').forEach(el=>el.onclick=()=>{
  $('pc_pageWidth').value=210;$('pc_pageHeight').value=el.dataset.paper;
  if(paperReviewBox)paperReviewBox.checked=false;
  $('pcReviewed').checked=false;redraw();api.dirty(true);
 });
 $('pcPrev').onclick=()=>{page--;redraw();};$('pcNext').onclick=()=>{page++;redraw();};$('pcItem').onchange=()=>{selectedItem=Number($('pcItem').value);if(layout)page=Math.floor(selectedItem/layout.grid.capacity);redraw();};
 $('pcEdit').onclick=()=>{if(!confirm('Buka formulir untuk memperbaiki '+rows[selectedItem].name+'? Susunan lembar yang belum diunduh perlu dibuat kembali.'))return;active++;api.dirty(false);api.editOrder(rows[selectedItem].id);};
 $('pcManageFonts').onclick=()=>{if(busy||uploads){note('Tunggu pembuatan PDF atau pemrosesan logo selesai.');return;}try{const resume={settings:read(),assets:copy(assets),selectedItem,page,paperReviewed:paperReviewBox?.checked,uploadErrors:[...uploadErrors]};return manageFonts(rows,()=>openBuilder(rows,resume));}catch(e){note(e.message);}};
 $('pcHistory').onclick=()=>{if(api.isDirty()&&!confirm('Buka riwayat dan tinggalkan pengaturan yang belum disimpan?'))return;history();};
 $('modalBody').querySelectorAll('[data-logo-upload]').forEach(el=>el.onchange=async()=>{
  const i=Number(el.dataset.logoUpload),key=needs[i][0],file=el.files[0];if(!file)return;const version=(uploadVersions.get(key)||0)+1;uploadVersions.set(key,version);uploads++;delete assets[key];uploadErrors.delete(key);$('pcReviewed').checked=false;$('modalBody').querySelector(`[data-logo-omit="${i}"]`).checked=false;redraw();
  try{
   const backgrounds=rows.filter(o=>hasLogo(o)&&P.logoKey(o)===key).map(o=>C.designFor(o).previewBackground);
   const logo=await readLogo(file,backgrounds);sameContext(ctx);if(run!==active||uploadVersions.get(key)!==version)return;assets[key]=logo;api.dirty(true);}
  catch(e){if(run===active&&uploadVersions.get(key)===version)uploadErrors.set(key,e.message);}
  finally{uploads--;if(run===active)redraw();}
 });
 $('modalBody').querySelectorAll('[data-logo-omit]').forEach(el=>el.onchange=()=>{const key=needs[Number(el.dataset.logoOmit)][0];uploadVersions.set(key,(uploadVersions.get(key)||0)+1);uploadErrors.delete(key);if(el.checked)assets[key]={omit:true};else delete assets[key];$('pcReviewed').checked=false;api.dirty(true);redraw();});
 $('pcExport').onclick=async()=>{if(busy||uploads||uploadErrors.size)return;try{if(paperReviewBox&&!paperReviewBox.checked)throw new Error('Periksa ukuran dan susunan kertas Logam sebelum mengunduh.');if(!$('pcReviewed').checked)throw new Error('Periksa hasil dan centang pemeriksaan sebelum mengunduh.');sameContext(ctx);busy=true;$('pcExport').disabled=true;$('pcExport').textContent='Membuat PDF…';const selectedSettings=read(),job=P.createJob(rows,selectedSettings,assets,api.operator()),bytes=await P.pdf(job);sameContext(ctx);if(run!==active)return;
 job.downloadedAt=new Date().toISOString();await api.save(state=>{state.printJobs??=[];state.printJobs.unshift(job);state.printPaperSettings??={};state.printPaperSettings[group]=copy(selectedSettings);if(group==='acrylic')state.printSettings=copy(selectedSettings);state.printAssets=copy(Object.fromEntries(Object.entries(assets).filter(([,asset])=>!asset.omit)));});if(!currentView(run,ctx))return;fileDownload(bytes,job.id+'.pdf','application/pdf');api.dirty(false);showJob(job.id);
 }catch(e){if(currentView(run,ctx))note(e.message);}finally{busy=false;if(currentView(run,ctx)&&$('pcExport')){$('pcExport').disabled=uploads>0||uploadErrors.size>0||Boolean(paperReviewBox&&!paperReviewBox.checked);$('pcExport').textContent='Simpan & unduh PDF';}}};$('pcItem').value=String(selectedItem);redraw();
}
function visibleLogoBounds(img){
 const canvas=document.createElement('canvas');
 canvas.width=Math.min(img.width,1024);
 canvas.height=Math.min(img.height,1024);
 const context=canvas.getContext('2d',{willReadFrequently:true});
 if(!context)throw new Error('Browser tidak dapat memproses logo.');
 let left=img.width,top=img.height,right=-1,bottom=-1;
 for(let y=0;y<img.height;y+=canvas.height){
  const height=Math.min(canvas.height,img.height-y);
  for(let x=0;x<img.width;x+=canvas.width){
   const width=Math.min(canvas.width,img.width-x);
   context.clearRect(0,0,width,height);
   context.drawImage(img,x,y,width,height,0,0,width,height);
   const pixels=context.getImageData(0,0,width,height).data;
   for(let row=0;row<height;row++){
    for(let column=0;column<width;column++){
     if(!pixels[(row*width+column)*4+3])continue;
     left=Math.min(left,x+column);
     top=Math.min(top,y+row);
     right=Math.max(right,x+column);
     bottom=Math.max(bottom,y+row);
    }
   }
  }
 }
 if(right<0)throw new Error('Logo seluruhnya transparan. Pilih gambar yang terlihat.');
 return {x:left,y:top,width:right-left+1,height:bottom-top+1};
}
async function readLogo(file,backgrounds){
 if(!['image/png','image/jpeg'].includes(file.type))throw new Error('Gunakan file PNG atau JPG.');if(file.size>5*1024*1024)throw new Error('Maksimal 5 MB per logo.');
 const source=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('Logo gagal dibaca.'));r.readAsDataURL(file);});
 const img=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('Gambar logo rusak atau tidak terbaca.'));image.src=source;});
 if(!img.width||!img.height)throw new Error('Ukuran gambar logo tidak valid.');
 if(img.width*img.height>40000000)throw new Error('Resolusi logo terlalu besar. Gunakan gambar di bawah 40 megapiksel.');
 const bounds=file.type==='image/png'?visibleLogoBounds(img):{x:0,y:0,width:img.width,height:img.height};
 const scale=Math.min(1,1024/Math.max(bounds.width,bounds.height));
 const canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(bounds.width*scale));
 canvas.height=Math.max(1,Math.round(bounds.height*scale));
 const context=canvas.getContext('2d');
 if(!context)throw new Error('Browser tidak dapat memproses logo.');
 context.drawImage(img,bounds.x,bounds.y,bounds.width,bounds.height,0,0,canvas.width,canvas.height);
 P.checkLogoPixels(context.getImageData(0,0,canvas.width,canvas.height).data,backgrounds);
 return {data:canvas.toDataURL('image/png'),width:canvas.width,height:canvas.height,name:file.name};
}
function history(){
 ++active;const state=api.state(),jobs=state.printJobs||[];openModal('Riwayat Cetak Produksi',`<p class="form-help">Centang pesanan di Antrean produksi, lalu pilih <b>Buat lembar cetak</b>. Riwayat, pengaturan, dan logo tersimpan di browser ini. Gunakan Backup cetak untuk pindah perangkat.</p><div class="form-actions"><button class="btn" id="pcManageFonts">Kelola font</button><button class="btn" id="pcBackup">Backup cetak</button><label class="btn">Pulihkan backup cetak<input id="pcRestore" type="file" accept=".json,application/json" hidden></label></div><p id="pcError" class="form-error" role="alert"></p>${jobs.length?`<div class="print-jobs">${jobs.map(j=>`<article class="print-job"><div><strong>${esc(new Date(j.createdAt).toLocaleString('id-ID'))}</strong><p>${j.orders.length} nametag · ${paperNames[j.paperGroup]?esc(paperNames[j.paperGroup])+' · ':''}${esc(P.jobStatus(j,state))}</p><small>${esc(j.id)}</small></div><button class="btn small" data-print-job="${esc(j.id)}">Buka lembar</button></article>`).join('')}</div>`:'<div class="empty"><strong>Belum ada lembar cetak.</strong><span>Pilih pesanan untuk membuat PDF pertama.</span></div>'}`);
 $('modalBody').querySelectorAll('[data-print-job]').forEach(b=>b.onclick=()=>showJob(b.dataset.printJob));$('pcBackup').onclick=backup;$('pcManageFonts').onclick=()=>manageFonts([],history);
 $('pcRestore').onchange=async e=>{const ctx=context();try{const file=e.target.files[0];if(!file)return;if(file.size>80*1024*1024)throw new Error('Batas backup cetak 80 MB.');const backup=JSON.parse(await file.text()),data=backup.print||backup;sameContext(ctx);if((!backup.print&&data.format!=='nametagflow-print-v1')||!Array.isArray(data.jobs)||backup.endpoint!==api.endpoint())throw new Error('Backup cetak tidak cocok dengan ruang produksi ini.');
 if(!confirm('Pulihkan '+data.jobs.length+' riwayat cetak beserta pengaturan, logo, dan hubungan konfirmasinya? Pesanan pusat tidak diubah.'))return;
 await api.restore(backup,false);api.dirty(false);history();api.toast('Riwayat dan hubungan cetak dipulihkan.');
 }catch(err){note(err.message);}};
}
function backup(){const s=api.state();fileDownload(JSON.stringify({format:'nametagflow-print-v1',endpoint:api.endpoint(),jobs:(s.printJobs||[]).map(j=>({...j,moves:P.exportMoves(j,s)})),settings:s.printSettings||P.DEFAULTS,paperSettings:s.printPaperSettings,assets:s.printAssets||{},receipts:s.printReceipts||{},operationReceipts:s.operationReceipts||{}},null,2),'NametagFlow-backup-cetak.json','application/json');}
async function showJob(id){
 const run=++active,ctx=context(),job=(api.state().printJobs||[]).find(j=>j.id===id);if(!job)return;
 try{if(P.nativeFontEngine(job.engine||'13.6.0')&&!(await ensureCorelFonts(job.orders,()=>showJob(id),job.engine)))return;if(run!==active)return;sameContext(ctx);}catch(e){api.toast(e.message);return;}
 let page=0,busy=false,layout;try{layout=P.jobPlan(job,true);}catch(e){api.toast(e.message);return;}
 openModal((paperNames[job.paperGroup]||'Lembar cetak')+' · '+job.orders.length+' nametag',`<div class="print-intro"><div><b>${esc(P.jobStatus(job,api.state()))}</b><p>${esc(job.id)} · ${layout.pages.length} lembar · ${job.settings.pageWidth} × ${job.settings.pageHeight} mm</p></div><div class="form-actions"><button class="btn" id="pcManageFonts">Kelola font</button><button class="btn" id="pcHistory">Riwayat</button></div></div><p class="form-help">Desain pada lembar ini disimpan tetap. Mengedit pesanan tidak mengubah PDF lama. Gunakan skala cetak 100% / Actual size.</p><div id="pcFontsUsed">${fontSummaryHtml(layout)}</div><div class="print-saved-preview"><div class="print-preview-head"><span id="pcPage"></span><div><button class="btn small" id="pcPrev">‹ Sebelumnya</button><button class="btn small" id="pcNext">Berikutnya ›</button></div></div><div class="print-paper" id="pcSheet"></div></div><details class="print-order-list"><summary>Daftar ${job.orders.length} nametag dalam PDF</summary><ol>${job.orders.map(o=>{const design=C.designFor(o);return `<li>${esc(o.name)} · Model ${C.modelNumber(job.paperGroup?design.model:o.model)}${job.paperGroup?' · '+esc(design.material):''} · NP ${esc(o.mp)} · Cetak ke-${Number(o.printCount)||1}${o.nip?' · '+esc(o.nip):''}</li>`;}).join('')}</ol></details><p id="pcError" class="form-error" role="alert"></p><div class="print-bottom"><button class="btn" id="pcRedownload">Unduh PDF lagi</button>${!job.finishSubmittedAt?'<button class="btn primary" id="pcFinish">Selesai Cetak</button>':'<span class="form-help">Konfirmasi cetak sudah dicatat. Status perpindahan dapat dilihat di Antrean simpan.</span>'}</div>${!job.finishSubmittedAt?'<p class="form-help">Klik Selesai Cetak hanya setelah seluruh nametag dalam PDF selesai dicetak. Pesanan tahap 1 berpindah ke 2 · Laminasi; tahap lain tetap. Nomor cetakan tetap; tanda perlu cetak ulang tahap 1 selesai setelah dikonfirmasi.</p>':''}`);
 function redraw(){$('pcSheet').innerHTML=P.sheetSvg(layout,page);$('pcPage').textContent=`Lembar ${page+1} / ${layout.pages.length}`;$('pcPrev').disabled=page===0;$('pcNext').disabled=page===layout.pages.length-1;}
 $('pcPrev').onclick=()=>{page--;redraw();};$('pcNext').onclick=()=>{page++;redraw();};$('pcHistory').onclick=history;$('pcManageFonts').onclick=()=>{if(busy)return;return manageFonts(job.orders,()=>showJob(id),job.engine);};
 $('pcRedownload').onclick=async()=>{if(busy)return;if(P.nativeFontEngine(job.engine||'13.6.0')&&!(await ensureCorelFonts(job.orders,()=>showJob(id),job.engine)))return;busy=true;$('pcRedownload').disabled=true;try{const bytes=await P.pdf(job);sameContext(ctx);if(run!==active)return;fileDownload(bytes,job.id+'.pdf','application/pdf');}catch(e){if(currentView(run,ctx))note(e.message);}finally{busy=false;if(currentView(run,ctx)&&$('pcRedownload'))$('pcRedownload').disabled=false;}};
 if($('pcFinish'))$('pcFinish').onclick=async()=>{if(busy||!confirm('Seluruh '+job.orders.length+' nametag pada lembar ini sudah selesai dicetak? Pesanan tahap 1 akan dipindahkan ke Laminasi.'))return;busy=true;$('pcFinish').disabled=true;$('pcFinish').textContent='Memeriksa data pusat…';try{sameContext(ctx);await api.finish(id);if(run===active)showJob(id);api.toast('Cetak dikonfirmasi. Perpindahan tahap masuk antrean simpan.');}catch(e){if(currentView(run,ctx))note(e.message);}finally{busy=false;if(currentView(run,ctx)&&$('pcFinish')){$('pcFinish').disabled=false;$('pcFinish').textContent='Selesai Cetak';}}};redraw();
}
root.NFPrintUI={BUILD:P.BUILD,cancel:()=>active++,init,openBuilder,history,showJob,backup,readLogo};
})(globalThis);
