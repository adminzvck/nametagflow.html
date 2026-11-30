/* Shared by website and extension. No access code is bundled here. */
(function(root){
'use strict';
const CATALOG_IMAGE='acuan-model-13.8.14.png';
const WEB_BUILD='13.8.14';
const ENDPOINT='https://script.google.com/macros/s/AKfycbyUrQmRMUK2yYCLAaG5XM5BjepCRMwNymIxzxX4Op0xaQjv9snLGCZpa415VXP1V5i-AQ/exec';
const key=v=>String(v??'').trim().toUpperCase().replace(/^[-#:\s]+/,'').replace(/\s+/g,'');
const text=v=>String(v??'').trim();
const uid=prefix=>(prefix||'op_')+crypto.randomUUID().replace(/-/g,'');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const retryable=e=>!e.code||['BUSY','SERVER_ERROR','NETWORK','TIMEOUT'].includes(e.code);
function validEndpoint(v){return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(v);}
async function request(endpoint,token,action,payload={},timeout=30000){
 if(!validEndpoint(endpoint))throw Object.assign(new Error('URL harus berupa deployment Apps Script /macros/s/.../exec.'),{code:'ENDPOINT'});
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
 try{const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({...payload,action,token}),redirect:'follow',cache:'no-store',signal:controller.signal});
 let result;try{result=JSON.parse(await response.text());}catch(e){throw Object.assign(new Error('Pusat belum mengirim respons JSON. Periksa URL deployment dan aksesnya.'),{code:'NETWORK'});}
 if(!response.ok||result.ok!==true){const e=new Error(result.error||'Pusat belum mengonfirmasi permintaan.');e.code=result.code||'SERVER_ERROR';e.details=result.details;throw e;}
 if(!/^13\./.test(result.version||''))throw Object.assign(new Error('Backend belum versi 13. Perbarui deployment dahulu.'),{code:'VERSION'});
 return result.data;
 }catch(e){if(e.name==='AbortError')throw Object.assign(new Error('Koneksi melewati batas waktu. Status simpan belum pasti; antrean tetap disimpan.'),{code:'TIMEOUT'});if(e.name==='TypeError'&&!e.code)throw Object.assign(new Error('Koneksi ke pusat gagal. Status simpan belum pasti; periksa Antrean simpan. Perubahan tertunda akan dikirim ulang otomatis.'),{code:'NETWORK'});throw e;}finally{clearTimeout(timer);}
}
function fields(o){const d={};['name','nip','model','hook','logo','mp','resi','sku','notes','rejectReason','currentStep','printCount','isReject','createdAt','productionDate','printCycleId'].forEach(k=>{d[k]=o[k]??({currentStep:1,printCount:1,isReject:false}[k]??'');});return d;}
function scientificNumber(value){return /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)e[+-]?\d+$/i.test(text(value));}
function validateIdentifiers(data){for(const field of ['mp','resi','nip']){const value=field==='nip'?text(data[field]).replace(/^NIP\.?\s*/i,''):data[field];if(scientificNumber(value))throw new Error((field==='mp'?'NP':field.toUpperCase())+' berbentuk notasi ilmiah. Salin nomor lengkap sebagai teks dari sumber asli.');}}
function productionDay(order){if(/^\d{4}-\d{2}-\d{2}$/.test(order.productionDate||''))return order.productionDate;const d=new Date(order.createdAt);return isNaN(d)?'':new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);}
function groupKey(o){return key(o.mp)?'mp:'+key(o.mp):'id:'+o.id;}
function groupOrders(rows){const groups=new Map();for(const row of rows){const k=groupKey(row);if(!groups.has(k))groups.set(k,{key:k,mp:row.mp||'NP belum diisi',rows:[]});groups.get(k).rows.push(row);}return [...groups.values()];}
function packingSignature(o){return JSON.stringify(['name','nip','model','hook','logo','notes','mp','resi','sku','printCount','isReject','rejectReason'].map(k=>o[k]??''));}
function overlay(snapshot,pending){const map=new Map((snapshot?.orders||[]).map(x=>[x.id,{...x}]));for(const p of pending){const op=p.operation;if(op.kind==='upsert'){map.set(op.id,{...map.get(op.id),...op.data,id:op.id,revision:'pending:'+op.opId,_pending:p.status||'queued',_error:p.error||''});}else if(op.kind==='reprint'){const base=map.get(op.id)||op.data||{};map.set(op.id,{...base,id:op.id,currentStep:1,printCount:(Number(op.data?.printCount??base.printCount)||1)+1,isReject:true,rejectReason:op.reason,productionDate:op.productionDate,printCycleId:'pending:'+op.opId,revision:'pending:'+op.opId,_pending:p.status||'queued',_error:p.error||''});}else if(['delete','archive','restore'].includes(op.kind)&&map.has(op.id)){map.get(op.id)._pending=p.status||'queued';map.get(op.id)._action=op.kind;}}return [...map.values()];}
function orderMatch(snapshot,d){
 const active=snapshot.orders||[],archives=snapshot.archives||[],mp=key(d.mp),resi=key(d.resi);
 const byMp=mp?active.filter(x=>key(x.mp)===mp):[],byResi=resi?active.filter(x=>key(x.resi)===resi):[];
 if(byResi.some(x=>mp&&key(x.mp)!==mp))throw new Error('Resi dipakai oleh NP lain. Periksa nomor pesanan.');
 const archived=archives.filter(x=>(mp&&key(x.mp)===mp)||(resi&&key(x.resi)===resi));
 if(archived.length)throw new Error('Pesanan ditemukan di arsip. Pulihkan lewat web sebelum mengubahnya.');
 return byMp.length?byMp:(!mp?byResi:[]);
}
function inferModel(x){const n=text(x.notes).toLowerCase(),logo=!!text(x.logo),nip=!!text(x.nip),plain=/polos|tanpa lis/.test(n),line=/line|garis/.test(n);
 const names={1:'Lis + Nama',2:'Lis + Nama + NIP',3:'Lis + Logo + Nama',4:'Lis + Logo + Nama + NIP',5:'Lis + Logo + Nama + Line + NIP',6:'Polos + Nama',7:'Polos + Nama + NIP',8:'Polos + Logo + Nama',9:'Polos + Logo + Nama + NIP',10:'Polos + Logo + Nama + Line + NIP'};
 const i=plain?(logo?(nip?(line?10:9):8):(nip?7:6)):(logo?(nip?(line?5:4):3):(nip?2:1));return `Model ${i} (${names[i]})`;}
function parsePayload(raw){
 let str=text(raw).replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');const obj=JSON.parse(str);
 if(!obj||Array.isArray(obj))throw new Error('JSON harus berupa objek pesanan.');
 const mp=text(obj.orderId??obj.mp??obj.order_id),resi=text(obj.resi??obj.trackingNumber??obj.awb),sku=text(obj.sku??obj.skuToko);
 if(!mp&&!resi)throw new Error('NP atau resi wajib ada.');
 let items=obj.items;if(!items&&Array.isArray(obj.names))items=obj.names.map((n,i)=>({name:n,...(Array.isArray(obj.nips)?{nip:obj.nips[i]}:{}),...(Array.isArray(obj.logos)?{logo:obj.logos[i]}:{})}));
 if(!items&&(obj.name||obj.nama))items=[obj];if(!Array.isArray(items)||!items.length||items.length>50)throw new Error('Isi 1 sampai 50 item.');
 const qty=Number(obj.qty??obj.quantity??items.length);if(!Number.isInteger(qty)||qty!==items.length)throw new Error('Qty harus sama dengan jumlah item.');
 const aliases={name:['name','nama'],nip:['nip','position','jabatan','jurusan'],logo:['logo'],notes:['notes','note','customNote','catatan'],model:['model'],hook:['hook','pengait']};
 items=items.map(x=>{if(!x||typeof x!=='object')throw new Error('Item harus berupa objek.');const y={provided:[]};Object.entries(aliases).forEach(([k,a])=>{const found=a.find(f=>Object.hasOwn(x,f));if(found){y[k]=text(x[found]);y.provided.push(k);}});if(!y.name)throw new Error('Ada item tanpa nama.');return y;});
 return{mp,resi,sku,model:text(obj.model),hook:text(obj.hook??obj.pengait),qty,items};
}
function inferHook(sku){const s=text(sku).toUpperCase();return /(?:^|[_-])PEN$/.test(s)?'Peniti':/(?:^|[_-])MAG$/.test(s)?'Magnet':/(?:^|[_-])PIN$/.test(s)?'Paku / Pin':'';}
const BULK_COLUMNS=['mp','name','nip','model','hook','logo','resi','sku','notes'];
const BULK_LABELS=['NP','Nama','NIP','Model','Pengait','Logo','Resi','SKU','Catatan'];
const LEGACY_COLUMNS=['mp','resi','sku','name','nip','logo','hook','model','notes'];
const optionalText=v=>/^[-–—]$/.test(text(v))?'':text(v);
function modelNumber(value){const m=text(value).match(/^(?:Model\s*)?(\d+)(?:\s|\(|$)/i);return m?Number(m[1]):0;}
function modelLayout(value){
 const number=modelNumber(value);if(number<1||number>10)return null;
 return {number,border:number<=5,logo:[3,4,5,8,9,10].includes(number),nip:[2,4,5,7,9,10].includes(number),divider:number===5||number===10,spaced:number===6||number===8};
}
function nametagSvg(order={}){
 const layout=modelLayout(order.model);if(!layout)return '<span class="model-missing">Pilih Model 1–10 untuk melihat pratinjau.</span>';
 const name=text(order.name)||'NAMA NAMETAG',raw=text(order.nip),nip=/^\d[\d .-]*$/.test(raw)?'NIP. '+raw:raw;
 const left=layout.logo?101:23,right=layout.border?371:375,width=right-left,x=(left+right)/2;
 const lettering=(value,y,size,spacing=0,swis=false)=>{
  // Screen preview follows the Corel reference: Arial regular; NIP designs use a Swiss/Helvetica-compatible face.
  const units=Array.from(value).reduce((sum,c)=>sum+(/[ilI1.,' ]/.test(c)?.28:/[MWmw@]/.test(c)?.85:.57),0),face=swis?'Swis721 BT, Swiss 721 BT, Nimbus Sans, Helvetica, Arial, sans-serif':'Arial, Arimo, Liberation Sans, sans-serif',factor=swis?1:1.02;
  const length=Math.min(width,Math.max(1,units*size*factor+Math.max(0,Array.from(value).length-1)*spacing));
  return `<text x="${x}" y="${y}" fill="white" text-anchor="middle" font-family="${face}" font-weight="400" font-size="${size}" textLength="${length.toFixed(1)}" lengthAdjust="spacingAndGlyphs">${esc(value)}</text>`;
 };
 const logoLeft=layout.border?10.12-.5:0,logoRight=layout.divider?88-3.66/2:left;
 const logoCenter=(logoLeft+logoRight)/2;
 const logo=layout.logo?`<g class="preview-logo" aria-label="Penanda posisi logo"><circle cx="${logoCenter}" cy="50" r="28" fill="#182c39" stroke="#d2b66e" stroke-width="2"/><text x="${logoCenter}" y="54" text-anchor="middle" fill="white" font-family="sans-serif" font-size="12" font-weight="700">LOGO</text></g>`:'';
 const shortSpacing=Array.from(name).filter(c=>/\p{L}/u.test(c)).length<8&&!/(?:\s)/u.test(name.trim())?13.3:0; return `<svg xmlns="http://www.w3.org/2000/svg" class="nametag-svg" viewBox="0 0 392 100" role="img" aria-label="${esc('Model '+layout.number+' · '+name+(layout.nip&&nip?' · '+nip:''))}" data-model-number="${layout.number}"><title>${esc('Model '+layout.number+' — '+name)}</title>${layout.border?'<rect class="preview-border" x="0.25" y="0.25" width="391.5" height="99.5" fill="white" stroke="#555" stroke-width="0.5"/><rect x="10.12" y="10.12" width="371.76" height="79.76" fill="black" stroke="black" stroke-width="1"/>':'<rect width="392" height="100" fill="black"/>'}${logo}${layout.divider?`<path class="preview-divider" d="M88 ${layout.border?10.1:0}V${layout.border?89.9:100}" stroke="white" stroke-width="3.66"/>`:''}${lettering(name,layout.nip?45:63,layout.nip?36.1:48.2,shortSpacing,layout.nip)}${layout.nip?`<path class="preview-nip-line" d="M${left} 55.2H${right}" stroke="white" stroke-width="3.66"/>${nip?lettering(nip,82,22.4,0,true):''}`:''}</svg>`;
}
function modelList(models){return models.filter(m=>modelNumber(m)>=1&&modelNumber(m)<=10).slice().sort((a,b)=>modelNumber(a)-modelNumber(b));}
function normalizeModel(value,models){
 if(modelNumber(value)>10)throw new Error('Katalog John Store hanya Model 1 sampai 10.');
 models=modelList(models);
 const input=optionalText(value),exact=models.find(m=>text(m).toLowerCase()===input.toLowerCase());
 if(exact)return exact;
 const number=input.match(/^(?:model\s*)?0*(\d{1,2})$/i);
 if(number){const found=models.filter(m=>{const n=text(m).match(/^Model\s+(\d+)(?:\s|$|\()/i);return n&&Number(n[1])===Number(number[1]);});if(found.length===1)return found[0];}
 throw new Error(input?'Model "'+input+'" belum cocok dengan daftar Pengaturan.':'Model wajib diisi.');
}
function normalizeHook(value,hooks){
 const input=optionalText(value),aliases={M:'Magnet',MAG:'Magnet',P:'Peniti',PEN:'Peniti'},candidate=aliases[input.toUpperCase()]||input;
 const found=hooks.find(h=>h.toLowerCase()===candidate.toLowerCase());
 if(found)return found;
 throw new Error(input?'Pengait "'+input+'" belum terdaftar. Gunakan M/Magnet atau P/Peniti.':'Pengait wajib diisi.');
}
function bulkHeader(cells){
 const aliases={mp:['np','nonp','nomornp','npnomorpesanan','nomorpesanannp','nomorpesanan','nopesanan','orderid','mp','nomp'],name:['nama','name'],nip:['nip','nipjabatan','jabatan'],model:['model'],hook:['pengait','hook'],logo:['logo','logoinstansi'],resi:['resi','noresi','nomorresi'],sku:['sku','skutoko'],notes:['catatan','catatancustom','notes']};
 return cells.map(c=>Object.keys(aliases).find(k=>aliases[k].includes(text(c).toLowerCase().replace(/[^a-z0-9]/g,''))));
}
// Quoted TSV cells may contain tabs/newlines. Identifier values never become numbers.
function bulkRecords(raw){
 const source=String(raw??'').replace(/^\uFEFF/,'').replace(/^```(?:tsv|text|csv)?[ \t]*\r?\n/i,'').replace(/\r?\n```\s*$/,'');
 const first=source.split(/\r?\n/).find(l=>l.trim())||'',delimiter=first.includes('\t')?'\t':'|';
 const records=[];let cells=[],cell='',quoted=false,line=1,start=1;
 const emit=()=>{cells.push(cell.trim());if(cells.some(c=>c))records.push({line:start,cells});cells=[];cell='';};
 for(let i=0;i<source.length;i++){
  const ch=source[i];
  if(ch==='"'&&(quoted||!cell.trim())){if(quoted&&source[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;continue;}
  if(!quoted&&ch===delimiter){cells.push(cell.trim());cell='';continue;}
  if(ch==='\n'||ch==='\r'){
   if(ch==='\r'&&source[i+1]==='\n')i++;
   if(quoted)cell+='\n';else emit();
   line++;if(!quoted)start=line;continue;
  }
  cell+=ch;
 }
 if(quoted)throw new Error('Tanda kutip pada data belum ditutup.');
 emit();return records;
}
function bulkFingerprint(d){return JSON.stringify(BULK_COLUMNS.map(k=>k==='mp'||k==='resi'?key(d[k]):optionalText(d[k]).toLowerCase()));}
function parseBulk(raw,snapshot,layout='standard'){
 const result={rows:[],errors:[],format:layout,duplicateCount:0};
 if(String(raw??'').length>400000){result.errors.push('Data terlalu besar. Bagi menjadi beberapa impor, maksimal 100 baris.');return result;}
 const settings=snapshot?.settings;
 if(!settings||!['models','hooks'].every(k=>Array.isArray(settings[k])&&settings[k].length)){result.errors.push('Daftar Model dan Pengait dari pusat belum lengkap. Muat ulang pusat.');return result;}
 let records;try{records=bulkRecords(raw);}catch(e){result.errors.push(e.message);return result;}
 let columns=layout==='legacy'?LEGACY_COLUMNS:BULK_COLUMNS;
 if(records.length){const mapped=bulkHeader(records[0].cells);if(mapped.filter(Boolean).length>=3){
  if(new Set(mapped).size!==mapped.length||mapped.some(x=>!x)||!['mp','name','model','hook'].every(k=>mapped.includes(k))){result.errors.push('Judul harus unik dan memuat NP, Nama, Model, Pengait. Kolom NIP, Logo, Resi, SKU, Catatan boleh tidak disertakan.');return result;}
  columns=mapped;records.shift();result.format='header';
 }}
 if(!records.length){result.errors.push('Tempel minimal satu baris pesanan di bawah judul.');return result;}
 if(records.length>100){result.errors.push('Maksimal 100 baris sekali impor. Data belum dimasukkan.');return result;}
 const known=new Map(),tracking=new Map();
 for(const o of snapshot.orders||[]){known.set(bulkFingerprint(o),true);if(key(o.resi))tracking.set(key(o.resi),key(o.mp));}
 const seen=new Set();
 for(const record of records){
  const row={line:record.line,data:Object.fromEntries(BULK_COLUMNS.map(k=>[k,''])),errors:[],warnings:[]};result.rows.push(row);
  if(record.cells.length!==columns.length){row.errors.push('Ditemukan '+record.cells.length+' kolom; sesuai format/judul harus '+columns.length+'. Gunakan TAB jika catatan memuat |.');continue;}
  columns.forEach((field,i)=>row.data[field]=optionalText(record.cells[i]));const d=row.data;
  for(const field of BULK_COLUMNS){if(d[field].startsWith('='))row.errors.push(BULK_LABELS[BULK_COLUMNS.indexOf(field)]+' tidak boleh diawali =.');if(d[field].length>(field==='notes'?2000:500))row.errors.push('Teks '+BULK_LABELS[BULK_COLUMNS.indexOf(field)]+' terlalu panjang.');}
  try{validateIdentifiers(d);}catch(e){row.errors.push(e.message);}
  for(const field of ['mp','resi']){
   if(/^\d+(?:[.,]\d+)?e[+-]?\d+$/i.test(d[field]))row.errors.push((field==='mp'?'NP (Nomor Pesanan)':field.toUpperCase())+' berbentuk notasi ilmiah. Salin ulang nomor lengkap sebagai teks.');
   d[field]=key(d[field].replace(/^'(?=[A-Za-z0-9])/ ,''));
  }
  if(!d.mp)row.errors.push('NP (Nomor Pesanan) wajib diisi.');if(!d.name)row.errors.push('Nama wajib diisi.');
  try{d.model=normalizeModel(d.model,settings.models);}catch(e){row.errors.push(e.message);}
  try{d.hook=normalizeHook(d.hook,settings.hooks);}catch(e){row.errors.push(e.message);}
  const sku=(settings.skus||[]).find(s=>s.toLowerCase()===d.sku.toLowerCase());if(sku)d.sku=sku;
  const inferred=inferHook(d.sku);if(inferred&&d.hook&&inferred!==d.hook)row.warnings.push('Pengait '+d.hook+' berbeda dari akhiran SKU '+inferred+'. Periksa perubahan pesanan.');
  if(d.mp){try{orderMatch(snapshot,d);}catch(e){row.errors.push(e.message);}}
  if(d.resi){if(tracking.has(d.resi)&&tracking.get(d.resi)!==d.mp)row.errors.push('Resi juga digunakan NP lain di pusat atau impor ini.');else tracking.set(d.resi,d.mp);}
  const signature=bulkFingerprint(d);
  if(known.has(signature)||seen.has(signature)){row.warnings.push('Data identik sudah ada di pusat/draf atau baris sebelumnya. Tetap dihitung sebagai item tambahan.');row.duplicate=true;result.duplicateCount++;}
  seen.add(signature);
 }
 return result;
}
function bulkTemplate(){return BULK_LABELS.join('\t')+'\n';}
function bulkPrompt(settings){return [
 'Rapikan pesanan berikut untuk Impor massal NametagFlow John Store.',
 '',
 'TUJUAN OUTPUT',
 'Keluarkan HANYA satu blok teks berformat TAB/TSV, tanpa tabel Markdown, tanpa bullet, tanpa penjelasan sebelum atau sesudah data.',
 'Tepat 9 kolom dalam urutan:',BULK_LABELS.join('\t'),
 'Satu baris = satu nametag. Pertahankan jumlah item, termasuk item/nama yang sama. Jangan gabungkan atau menghapus duplikat.',
 '',
 'ATURAN SUMBER DATA & REVISI TERBARU — WAJIB',
 '1. Baca Catatan Pesanan dan seluruh chat customer secara kronologis.',
 '2. Jika data yang sama muncul lebih dari sekali dan ada revisi, pakai informasi PALING BARU yang dikirim customer.',
 '3. KHUSUS NAMA: jika ada nama di Catatan Pesanan lalu ada nama/koreksi nama di chat yang lebih baru, gunakan nama dari chat terbaru. Jika nama berubah beberapa kali, selalu ambil nama paling terakhir yang relevan untuk nametag tersebut.',
 '   Contoh: Catatan Pesanan “Nama: ANDI”, lalu chat terbaru “nama BUDI” -> gunakan BUDI.',
 '4. Jangan memakai nama penerima, nama akun, nama pengirim chat, atau nama pada alamat sebagai Nama nametag kecuali jelas disebut sebagai tulisan nametag.',
 '5. Revisi eksplisit terbaru seperti “ganti nama jadi…”, “yang benar…”, “pakai nama…”, “pengaitnya ganti…”, atau “modelnya…” mengalahkan data yang lebih lama.',
 '6. Jika ada beberapa nametag dalam satu NP, cocokkan revisi ke item yang dimaksud. Jangan memindahkan nama/revisi ke item lain.',
 '',
 'ATURAN PENULISAN NAMA — WAJIB',
 '1. Pertahankan ejaan, gelar, tanda baca, spasi khusus, dan kapitalisasi customer jika penulisannya sudah bukan huruf kecil semua. Contoh: “Budi Santoso”, “BUDI SANTOSO”, “dr. Budi, S.Pd.”, atau “S A H R E L” -> pertahankan PERSIS.',
 '2. Jika nama terbaru ditulis huruf kecil semua, ubah huruf alfabet menjadi HURUF KAPITAL. Contoh: “budi santoso” -> “BUDI SANTOSO”.',
 '3. PENGECUALIAN: jika customer meminta “jangan diubah”, “sesuai ketikan”, “huruf kecil”, “lowercase”, atau instruksi sejenis, pertahankan nama PERSIS walaupun semuanya huruf kecil.',
 '4. Jangan memperbaiki ejaan, menambah/menghapus gelar, menambah spasi antarhuruf, atau menebak nama yang tidak dikirim customer.',
 '',
 'NP / NIP / RESI / SKU',
 '- NP = Nomor Pesanan asli dari sumber, bukan NIP dan bukan Resi.',
 '- NP, Resi, dan NIP wajib berupa teks utuh; pertahankan nol awal. Jangan gunakan notasi ilmiah atau rumus.',
 '- NIP/jabatan, Logo, Resi, SKU, dan Catatan boleh diisi - jika kosong.',
 '- SKU opsional. Pertahankan SKU sumber walaupun belum terdaftar. Jika tidak ada, isi -. JANGAN menebak SKU.',
 '- NP, Nama, Model, dan Pengait harus jelas.',
 '',
 'ATURAN MODEL — BACA CIRI SATU PER SATU',
 'Katalog hanya Model 1–10. Tidak ada Model 11. Jika customer/sumber menyebut nomor model secara eksplisit, ikuti model eksplisit TERBARU. Jika model tidak disebut, tentukan hanya dari fitur yang benar-benar diminta.',
 '',
 'Model 1 = LIS LUAR + NAMA saja. Tidak ada logo/NIP. DEFAULT: jika customer HANYA mengirim nama dan tidak ada request model/fitur lain, WAJIB pilih Model 1.',
 'Model 2 = LIS LUAR + NAMA + NIP/jabatan. Tidak ada logo. Nama + NIP tanpa request lain -> Model 2.',
 'Model 3 = LIS LUAR + LOGO + NAMA. Tidak ada NIP. Nama + logo tanpa request polos -> Model 3.',
 'Model 4 = LIS LUAR + LOGO + NAMA + NIP/jabatan. Tidak ada garis vertikal pembatas logo. Nama + logo + NIP tanpa request polos/line -> Model 4.',
 'Model 5 = LIS LUAR + LOGO + NAMA + LINE VERTIKAL + NIP/jabatan. Line = garis vertikal pembatas area logo, BUKAN garis horizontal NIP. Gunakan hanya jika Model 5/line vertikal disebut atau diminta.',
 'Model 6 = POLOS/TANPA LIS LUAR + NAMA saja. Gunakan jika polos/tanpa lis diminta atau Model 6 disebut.',
 'Model 7 = POLOS/TANPA LIS LUAR + NAMA + NIP/jabatan. Tidak ada logo.',
 'Model 8 = POLOS/TANPA LIS LUAR + LOGO + NAMA. Tidak ada NIP.',
 'Model 9 = POLOS/TANPA LIS LUAR + LOGO + NAMA + NIP/jabatan. Tidak ada line vertikal.',
 'Model 10 = POLOS/TANPA LIS LUAR + LOGO + NAMA + LINE VERTIKAL + NIP/jabatan. Line = garis vertikal pembatas logo. Gunakan hanya jika Model 10/line vertikal disebut atau diminta.',
 '',
 'RINGKASAN PEMILIHAN MODEL JIKA MODEL TIDAK DISEBUT',
 '- Nama saja -> Model 1.',
 '- Nama + NIP/jabatan -> Model 2.',
 '- Nama + Logo -> Model 3.',
 '- Nama + Logo + NIP/jabatan -> Model 4.',
 '- Tambahkan line vertikal hanya jika diminta -> Model 5.',
 '- Jika customer eksplisit meminta polos/tanpa lis, gunakan pasangan polos: 1->6, 2->7, 3->8, 4->9, 5->10.',
 '- Jangan menganggap kata “garis” sebagai line vertikal jika konteksnya tidak jelas.',
 '',
 'Daftar model yang diterima aplikasi:',...modelList(settings.models),
 '',
 'PENGAIT',
 '- Nilai yang diterima: '+settings.hooks.join(', ')+'. M/MAG = Magnet. P/PEN = Peniti.',
 '- Ikuti pengait yang disebut eksplisit paling baru. Jangan biarkan SKU lama menimpa revisi pengait dari chat.',
 '',
 'REFERENSI SKU — BUKAN PEMBATAS DAN JANGAN DITEBAK',...(settings.skus||[]),
 '',
 'PEMERIKSAAN SEBELUM OUTPUT',
 '- Pastikan nama yang dipakai adalah nama TERBARU jika Catatan Pesanan dan chat berbeda.',
 '- Pastikan nama lowercase semua sudah menjadi UPPERCASE, kecuali ada instruksi jangan diubah/lowercase.',
 '- Pastikan nama saja tanpa request lain = Model 1.',
 '- Pastikan Model 1–5 berlis; Model 6–10 polos; hanya Model 5/10 yang memiliki line vertikal.',
 '- Pastikan tepat 9 kolom TAB setiap baris.',
 '- Jangan menambahkan komentar apa pun di luar blok data.',
 '',
 'DATA PESANAN:',
 '[tempel Catatan Pesanan + chat customer + rincian pesanan di sini]'
].join('\n');}
function readyOperations(pending,limit=10){const seen=new Set(),ready=[];for(const p of pending){const op=p.operation;if(seen.has(op.id))continue;seen.add(op.id);if(p.status==='blocked'||String(op.expectedRevision||'').startsWith('pending:'))continue;ready.push(p);if(ready.length>=limit)break;}return ready;}
function repairPendingDependencies(state){
 const pendingIds=new Set(state.pending.map(p=>p.operation.opId));
 for(const p of state.pending){const ref=String(p.operation.expectedRevision||'');if(!ref.startsWith('pending:')||pendingIds.has(ref.slice(8)))continue;
  const receipt=state.operationReceipts?.[ref.slice(8)],live=state.snapshot?.orders?.find(o=>o.id===p.operation.id)||state.snapshot?.archives?.find(o=>o.id===p.operation.id);
  if(!p.attempted&&receipt?.id===p.operation.id&&receipt.revision&&receipt.revision===live?.revision){p.operation.expectedRevision=receipt.revision;adoptConfirmedCycle(p.operation,receipt,ref.slice(8));if(p.code==='STALE_DRAFT'){p.status='queued';p.error='';delete p.code;}}
  else{p.status='blocked';p.code='STALE_DRAFT';p.error='Formulir memakai perubahan yang sudah selesai atau tidak lagi ada. Periksa draf dan versi pusat sebelum menerapkan ulang.';}
 }
}
function adoptConfirmedCycle(op,receipt,previousId){if(op.kind==='upsert'&&Number(op.data?.printCount)===Number(receipt.printCount)&&(!text(op.data.printCycleId)||op.data.printCycleId==='pending:'+previousId))op.data.printCycleId=receipt.printCycleId||'';}
function queueOperations(state,operations,operator){
 for(const input of operations){
  const previous=state.pending.filter(p=>p.operation.id===input.id).at(-1);
  if(input.kind==='upsert'&&previous?.operation.kind==='upsert'&&!previous.operation.printJobId&&!state.printReceipts?.[previous.operation.opId]?.jobId&&!previous.attempted&&previous.status==='queued'&&previous.operator===operator&&input.expectedRevision==='pending:'+previous.operation.opId){previous.operation.data={...input.data};previous.error='';continue;}
  state.pending.push({operation:{...input,opId:uid()},status:'queued',createdAt:new Date().toISOString(),operator});
 }
 repairPendingDependencies(state);
}
function checkAcknowledgment(op,result){
 const fail=()=>{throw Object.assign(new Error('Pusat belum mengonfirmasi pesanan dan ID pengiriman yang benar. Draf dipertahankan.'),{code:'NETWORK'});};
 if(result?.committed!==true||result.opId!==op.opId||result.id!==op.id||result.kind!==op.kind)fail();
 if(['upsert','restore','reprint'].includes(op.kind)&&(!result.order||result.order.id!==op.id||!result.order.revision))fail();
 if(['archive','archiveStatus'].includes(op.kind)&&(!result.archive||result.archive.id!==op.id||!result.archive.revision))fail();
}
function applyAcknowledgment(state,op,result){
 checkAcknowledgment(op,result);
 state.lastSaved=new Date().toISOString();
 state.pending=state.pending.filter(p=>p.operation.opId!==op.opId);
 state.operationReceipts??={};state.operationReceipts[op.opId]={id:op.id,kind:op.kind,revision:result.order?.revision||result.archive?.revision||'',confirmedAt:state.lastSaved,printCount:result.order?.printCount,printCycleId:result.order?.printCycleId};
 const receiptKeys=Object.keys(state.operationReceipts);for(const k of receiptKeys.slice(0,Math.max(0,receiptKeys.length-1000)))delete state.operationReceipts[k];
 const snap=state.snapshot;if(!snap)return;
 snap.orders=snap.orders.filter(o=>o.id!==result.id);if(result.order)snap.orders.push(result.order);
 if(result.archive){snap.archives=snap.archives.filter(o=>o.id!==result.id);snap.archives.push(result.archive);}
 if(['restore','reprint'].includes(result.kind)){snap.archives=snap.archives.filter(o=>o.id!==result.id);snap.recycle=(snap.recycle||[]).filter(o=>o.id!==result.id);}
 for(const p of state.pending)if(p.operation.expectedRevision==='pending:'+op.opId){p.operation.expectedRevision=result.order?.revision||result.archive?.revision;if(!p.attempted)adoptConfirmedCycle(p.operation,state.operationReceipts[op.opId],op.opId);}
 if(root.NFPrint)root.NFPrint.acknowledge(state,op,result);
}
function checkBatchResponse(batch,result){
 const expected=new Map(batch.map(p=>[p.operation.opId,p.operation])),seen=new Set();
 const fail=()=>{throw Object.assign(new Error('Konfirmasi kelompok simpan tidak lengkap. Draf dipertahankan untuk dikirim ulang.'),{code:'NETWORK'});};
 if(!Array.isArray(result?.results)||!Array.isArray(result.deferred))fail();
 for(const row of result.results){const op=expected.get(row.opId);if(!op||seen.has(row.opId)||row.id!==op.id||typeof row.ok!=='boolean')fail();seen.add(row.opId);if(row.ok)checkAcknowledgment(op,row.data);else if(!row.code||!row.error)fail();}
 for(const opId of result.deferred){if(!expected.has(opId)||seen.has(opId))fail();seen.add(opId);}
 if(seen.size!==expected.size||!result.results.length)fail();
 return result;
}
root.NFCore={CATALOG_IMAGE,WEB_BUILD,ENDPOINT,key,text,uid,esc,request,retryable,validEndpoint,fields,scientificNumber,validateIdentifiers,productionDay,groupKey,groupOrders,packingSignature,overlay,orderMatch,inferModel,parsePayload,inferHook,normalizeModel,normalizeHook,modelList,modelNumber,modelLayout,nametagSvg,parseBulk,bulkTemplate,bulkPrompt,BULK_COLUMNS,BULK_LABELS,readyOperations,repairPendingDependencies,queueOperations,checkAcknowledgment,applyAcknowledgment,checkBatchResponse};
if(typeof module!=='undefined')module.exports=root.NFCore;
})(typeof globalThis!=='undefined'?globalThis:this);
