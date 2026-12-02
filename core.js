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
const MODEL_11='Model 11 (Nama + Lis Tipis)';
const DESIGN_MATERIALS=Object.freeze(['Akrilik','Kuningan','Stainless']);
const DESIGN_PRESETS=Object.freeze({standard:'Hitam + Tulisan Putih',reverse:'Putih + Tulisan Hitam',gold:'Hitam + Tulisan Emas',material:'Bahan Asli + Tulisan Hitam',custom:'Warna Kustom'});
const DESIGN_COLORS=Object.freeze({
 standard:{background:'#000000',text:'#ffffff',nip:'text',border:'text'},
 reverse:{background:'#ffffff',text:'#000000',nip:'text',border:'text'},
 gold:{background:'#000000',text:'#c9a227',nip:'text',border:'text'},
 material:{background:'material',text:'#000000',nip:'text',border:'text'}
});
const MATERIAL_BACKGROUND={Kuningan:'#c7a55d',Stainless:'#c5cace'};
const DESIGN_SUFFIX='[[NAMETAGFLOW_DESIGN_V1:';
const HEX_COLOR=/^#[0-9a-f]{6}$/i;
const DESIGN_FIELDS=['background','text','nip','border'];
function storedDesign(value){
 const raw=String(value??''),start=raw.lastIndexOf(DESIGN_SUFFIX);
 if(start<0||(start>0&&raw[start-1]!=='\n')||!raw.endsWith(']]'))return {notes:raw,config:{}};
 let config;
 try{config=JSON.parse(raw.slice(start+DESIGN_SUFFIX.length,-2));}catch{return {notes:raw,config:{}};}
 if(!config||Array.isArray(config)||typeof config!=='object')return {notes:raw,config:{}};
 const keys=Object.keys(config);
 if(!keys.some(k=>k!=='leading')||keys.some(k=>!['model','material','preset','leading',...DESIGN_FIELDS].includes(k)))return {notes:raw,config:{}};
 if((config.model!==undefined&&config.model!==11)||(config.material!==undefined&&!DESIGN_MATERIALS.includes(config.material))||(config.preset!==undefined&&!Object.hasOwn(DESIGN_PRESETS,config.preset)))return {notes:raw,config:{}};
 if(config.leading!==undefined&&(typeof config.leading!=='string'||!/^\s+$/.test(config.leading)))return {notes:raw,config:{}};
 for(const field of DESIGN_FIELDS){
  if(!Object.hasOwn(config,field))continue;
  const color=config[field],special=field==='background'?'material':field==='text'?null:'text';
  if(typeof color!=='string'||(!HEX_COLOR.test(color)&&color!==special))return {notes:raw,config:{}};
 }
 return {notes:(config.leading||'')+raw.slice(0,start>0?start-1:0),config};
}
function inferredMaterial(sku){
 const code=text(sku).toUpperCase(),stainless=code.includes('STNL'),brass=code.includes('KUN');
 return stainless?(brass?null:'Stainless'):brass?'Kuningan':'Akrilik';
}
function luminance(hex){
 const [r,g,b]=[1,3,5].map(i=>{const c=parseInt(hex.slice(i,i+2),16)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
 return .2126*r+.7152*g+.0722*b;
}
function contrast(left,right){const a=luminance(left),b=luminance(right);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);}
function designFor(order={}){
 const {notes,config}=storedDesign(order.notes),rawModel=text(order.model),number=modelNumber(rawModel);
 const model=config.model===11&&number===1?MODEL_11:rawModel;
 const materialOverride=config.material||'',material=materialOverride||inferredMaterial(order.sku),preset=config.preset||'standard';
 const colors=preset==='custom'?Object.fromEntries(DESIGN_FIELDS.map(k=>[k,config[k]?.toLowerCase()||DESIGN_COLORS.standard[k]])):DESIGN_COLORS[preset];
 const {background,text:ink,nip,border}=colors;
 const materialColor=MATERIAL_BACKGROUND[material],previewBackground=background==='material'?(materialColor||'#ffffff'):background;
 const nipColor=nip==='text'?ink:nip,borderColor=border==='text'?ink:border,lineColor=borderColor;
 const layout=modelLayout(model),contrastWarnings=[];
 if(!material)contrastWarnings.push('SKU memuat STNL dan KUN. Pilih bahan pesanan secara manual.');
 if(background==='material'&&!materialColor)contrastWarnings.push('Warna dasar bahan asli hanya tersedia untuk Kuningan atau Stainless.');
 if(contrast(ink,previewBackground)<4.5)contrastWarnings.push('Kontras warna tulisan dan dasar rendah.');
 if(layout?.nip&&nipColor!==ink&&contrast(nipColor,previewBackground)<4.5)contrastWarnings.push('Kontras warna NIP dan dasar rendah.');
 if((layout?.border||layout?.nip)&&contrast(lineColor,previewBackground)<3)contrastWarnings.push('Kontras warna lis atau garis dan dasar rendah.');
 return {model,notes,material,materialOverride,preset,background,text:ink,nip,border,previewBackground,nipColor,borderColor,lineColor,contrastWarnings};
}
function normalizeMaterial(value){
 const input=optionalText(value).toLowerCase(),aliases={acrylic:'Akrilik',brass:'Kuningan',stnl:'Stainless',kun:'Kuningan','stainless steel':'Stainless'};
 if(!input||input==='auto'||input==='otomatis')return '';
 const material=DESIGN_MATERIALS.find(field=>field.toLowerCase()===input)||aliases[input];
 if(!material||!DESIGN_MATERIALS.includes(material))throw new Error('Bahan harus Akrilik, Kuningan, atau Stainless.');
 return material;
}
function normalizePreset(value){
 const input=optionalText(value).toLowerCase(),aliases={standar:'standard','hitam putih':'standard','putih hitam':'reverse','balik hitam/putih':'reverse',emas:'gold','hitam emas':'gold','hitam + gold':'gold','bahan asli':'material','ikut warna bahan':'material',kustom:'custom','warna custom':'custom'};
 const preset=input&&(Object.hasOwn(DESIGN_PRESETS,input)?input:Object.keys(DESIGN_PRESETS).find(k=>DESIGN_PRESETS[k].toLowerCase()===input)||aliases[input]);
 if(!input)return 'standard';
 if(!preset||!Object.hasOwn(DESIGN_PRESETS,preset))throw new Error('Tampilan harus Standar, Reverse, Gold, Bahan Asli, atau Kustom.');
 return preset;
}
function normalizeDesignColor(field,value){
 const input=optionalText(value).toLowerCase(),labels={background:'Warna Dasar',text:'Warna Tulisan',nip:'Warna NIP',border:'Warna Lis'};
 const named={hitam:'#000000',black:'#000000',putih:'#ffffff',white:'#ffffff',emas:'#c9a227',gold:'#c9a227',silver:'#c5ccd3',perak:'#c5ccd3',merah:'#b52336',biru:'#214c91',hijau:'#237147',navy:'#15243d'};
 const aliases=field==='background'?{material:'material',bahan:'material','bahan asli':'material','ikut warna bahan':'material'}:field==='text'?{}:{text:'text',tulisan:'text','ikut tulisan':'text','ikut warna nama':'text'};
 const color=(Object.hasOwn(named,input)?named[input]:null)||(Object.hasOwn(aliases,input)?aliases[input]:null)||input;
 if(!color||HEX_COLOR.test(color)||Object.hasOwn(aliases,input))return color;
 throw new Error(labels[field]+' harus dalam format #RRGGBB'+(field==='background'?', atau Bahan Asli':field==='text'?'':', atau Ikut Tulisan')+'.');
}
function printGroup(order){
 const {material,background}=designFor(order);
 if(!material||(background==='material'&&!MATERIAL_BACKGROUND[material]))return 'review';
 return material==='Akrilik'?'acrylic':'metal';
}
function encodeDesign(order={},chosen={},models){
 const current=designFor(order),effective=Object.hasOwn(chosen,'model')?chosen.model:current.model;
 const logical=modelNumber(effective),config={};
 let model;
 if(logical===11){
  const configured=Array.isArray(models)?models.filter(m=>modelNumber(m)===11):[];
  const physical=Array.isArray(models)?models.filter(m=>modelNumber(m)===1):[];
  if(configured.length){model=configured.find(m=>text(m).toLowerCase()===text(effective).toLowerCase())||configured[0];}
  else if(Array.isArray(models)){
   const defaultModel=physical.find(m=>text(m).toLowerCase()==='model 1')||(physical.length===1?physical[0]:null);
   if(!defaultModel)throw new Error('Model 11 memerlukan Model 1 yang sah di Pengaturan pusat.');
   model=defaultModel;config.model=11;
  }else if(modelNumber(order.model)===1){model=order.model;config.model=11;}
  else{model=MODEL_11;}
 }else{
  if(Array.isArray(models)&&text(effective)===text(order.model)&&modelLayout(effective))model=order.model;
  else if(Array.isArray(models))model=normalizeModel(effective,models);
  else if(modelLayout(effective))model=text(effective);
  else throw new Error('Pilih Model 1–11 untuk pesanan.');
 }
 const materialInput=Object.hasOwn(chosen,'materialOverride')?chosen.materialOverride:Object.hasOwn(chosen,'material')?chosen.material:current.materialOverride;
 const materialOverride=normalizeMaterial(materialInput),material=materialOverride||inferredMaterial(order.sku);
 if(materialOverride)config.material=materialOverride;
 const customColors={};
 for(const field of DESIGN_FIELDS){if(Object.hasOwn(chosen,field))customColors[field]=normalizeDesignColor(field,chosen[field]);}
 const preset=Object.hasOwn(chosen,'preset')?normalizePreset(chosen.preset):Object.values(customColors).some(Boolean)?'custom':current.preset;
 if(preset!=='standard')config.preset=preset;
 const colors=preset==='custom'?Object.fromEntries(DESIGN_FIELDS.map(k=>[k,customColors[k]||(Object.hasOwn(customColors,k)?DESIGN_COLORS.standard[k]:current[k])])):DESIGN_COLORS[preset];
 if(colors.background==='material'&&!MATERIAL_BACKGROUND[material])throw new Error('Warna dasar bahan asli hanya tersedia untuk Kuningan atau Stainless. Pilih bahan lebih dahulu.');
 if(preset==='custom')for(const field of DESIGN_FIELDS){if(colors[field]!==DESIGN_COLORS.standard[field])config[field]=colors[field];}
 const human=Object.hasOwn(chosen,'notes')?String(chosen.notes??''):current.notes;
 if(/^\s*=/.test(human))throw new Error('Catatan tidak boleh diawali tanda =.');
 let notes=human;
 if(Object.keys(config).length){
  // The existing backend trims both ends of notes. Keep any intentional leading whitespace in the suffix.
  const leading=human.match(/^\s+/)?.[0]||'',body=human.slice(leading.length);
  if(leading)config.leading=leading;
  notes=`${body}${body?'\n':''}${DESIGN_SUFFIX}${JSON.stringify(config)}]]`;
 }
 if(notes.length>2000)throw new Error('Catatan dan pengaturan desain melebihi batas 2.000 karakter.');
 return {model,notes};
}
function inferModel(x){const n=designFor(x).notes.toLowerCase(),logo=!!text(x.logo),nip=!!text(x.nip),plain=/polos|tanpa lis/.test(n),line=/line|garis/.test(n);
 if(!logo&&!nip&&!plain&&/\b(?:lis|bingkai)\s+tipis\b/.test(n))return MODEL_11;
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
const BULK_DESIGN_COLUMNS=['materialOverride','preset','background','text','nipColor','border'];
const BULK_DESIGN_LABELS=['Bahan','Tampilan','Warna Dasar','Warna Tulisan','Warna NIP','Warna Lis'];
const LEGACY_COLUMNS=['mp','resi','sku','name','nip','logo','hook','model','notes'];
const optionalText=v=>/^[-–—]$/.test(text(v))?'':text(v);
function modelNumber(value){const m=text(value).match(/^(?:Model\s*)?(\d+)(?:\s|\(|$)/i);return m?Number(m[1]):0;}
function modelLayout(value){
 const number=modelNumber(value);if(number===11)return {number,border:true,logo:false,nip:false,divider:false,spaced:false,thin:true};if(number<1||number>10)return null;
 return {number,border:number<=5,logo:[3,4,5,8,9,10].includes(number),nip:[2,4,5,7,9,10].includes(number),divider:number===5||number===10,spaced:number===6||number===8};
}
function nametagSvg(order={}){
 const design=designFor(order),layout=modelLayout(design.model);if(!layout)return '<span class="model-missing">Pilih Model 1–11 untuk melihat pratinjau.</span>';
 const name=text(order.name)||'NAMA NAMETAG',raw=text(order.nip),nip=/^\d[\d .-]*$/.test(raw)?'NIP. '+raw:raw;
 const left=layout.logo?101:23,right=layout.thin?369:layout.border?371:375,width=right-left,x=(left+right)/2;
 const svgColor=color=>color==='#ffffff'?'white':color==='#000000'?'black':color;
 const background=svgColor(design.previewBackground),line=svgColor(design.lineColor),border=svgColor(design.borderColor);
 const lettering=(value,y,size,spacing=0,swis=false,color=design.text)=>{
  // Screen preview follows the Corel reference: Arial regular; NIP designs use a Swiss/Helvetica-compatible face.
  const units=Array.from(value).reduce((sum,c)=>sum+(/[ilI1.,' ]/.test(c)?.28:/[MWmw@]/.test(c)?.85:.57),0),face=swis?'Swis721 BT, Swiss 721 BT, Nimbus Sans, Helvetica, Arial, sans-serif':'Arial, Arimo, Liberation Sans, sans-serif',factor=swis?1:1.02;
  const length=Math.min(width,Math.max(1,units*size*factor+Math.max(0,Array.from(value).length-1)*spacing));
  return `<text x="${x}" y="${y}" fill="${svgColor(color)}" text-anchor="middle" font-family="${face}" font-weight="400" font-size="${size}" textLength="${length.toFixed(1)}" lengthAdjust="spacingAndGlyphs">${esc(value)}</text>`;
 };
 const logoLeft=layout.border?10.12-.5:0,logoRight=layout.divider?88-3.66/2:left;
 const logoCenter=(logoLeft+logoRight)/2;
 const logo=layout.logo?`<g class="preview-logo" aria-label="Penanda posisi logo"><circle cx="${logoCenter}" cy="50" r="28" fill="#182c39" stroke="#d2b66e" stroke-width="2"/><text x="${logoCenter}" y="54" text-anchor="middle" fill="white" font-family="sans-serif" font-size="12" font-weight="700">LOGO</text></g>`:'';
 const base=`<rect width="392" height="100" fill="${background}"/>`;
 const frame=layout.thin?`${base}<rect class="preview-border" x="1.47" y="1.47" width="389.06" height="97.06" fill="none" stroke="${border}" stroke-width="2.94"/>`:layout.border?`<rect class="preview-border" x="0.25" y="0.25" width="391.5" height="99.5" fill="${border}" stroke="#555" stroke-width="0.5"/><rect x="10.12" y="10.12" width="371.76" height="79.76" fill="${background}" stroke="${background}" stroke-width="1"/>`:base;
 const shortSpacing=Array.from(name).filter(c=>/\p{L}/u.test(c)).length<8&&!/(?:\s)/u.test(name.trim())?13.3:0;
 return `<svg xmlns="http://www.w3.org/2000/svg" class="nametag-svg" viewBox="0 0 392 100" role="img" aria-label="${esc('Model '+layout.number+' · '+name+(layout.nip&&nip?' · '+nip:''))}" data-model-number="${layout.number}"><title>${esc('Model '+layout.number+' — '+name)}</title>${frame}${logo}${layout.divider?`<path class="preview-divider" d="M88 ${layout.border?10.1:0}V${layout.border?89.9:100}" stroke="${line}" stroke-width="3.66"/>`:''}${lettering(name,layout.nip?45:63,layout.nip?36.1:48.2,shortSpacing,layout.nip)}${layout.nip?`<path class="preview-nip-line" d="M${left} 55.2H${right}" stroke="${line}" stroke-width="3.66"/>${nip?lettering(nip,82,22.4,0,true,design.nipColor):''}`:''}</svg>`;
}
function modelList(models=[]){
 const valid=(Array.isArray(models)?models:[]).filter(m=>modelLayout(m));
 if(!valid.some(m=>modelNumber(m)===11))valid.push(MODEL_11);
 return valid.sort((a,b)=>modelNumber(a)-modelNumber(b));
}
function normalizeModel(value,models){
 if(modelNumber(value)>11)throw new Error('Katalog John Store hanya Model 1 sampai 11.');
 models=modelList(models);
 const input=optionalText(value),exact=models.find(m=>text(m).toLowerCase()===input.toLowerCase());
 if(exact)return exact;
 if(modelNumber(input)===11)return models.find(m=>modelNumber(m)===11);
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
 const aliases={mp:['np','nonp','nomornp','npnomorpesanan','nomorpesanannp','nomorpesanan','nopesanan','orderid','mp','nomp'],name:['nama','name'],nip:['nip','nipjabatan','jabatan'],model:['model'],hook:['pengait','hook'],logo:['logo','logoinstansi'],resi:['resi','noresi','nomorresi'],sku:['sku','skutoko'],notes:['catatan','catatancustom','notes'],materialOverride:['bahan','material','bahanpesanan'],preset:['tampilan','preset','presetwarna','desain'],background:['warnadasar','warnalatar','warnalatarbelakang','background','backgroundcolor'],text:['warnatulisan','warnanama','textcolor'],nipColor:['warnanip','warnajabatan','nipcolor'],border:['warnalis','warnaborder','bordercolor']};
 return cells.map(c=>Object.keys(aliases).find(k=>aliases[k].includes(text(c).toLowerCase().replace(/[^a-z0-9]/g,''))));
}
function bulkDesignNote(note){
 const start=/(?:^|\s)\[\[DESAIN:/i.exec(note);
 if(!start)return {notes:note,options:{},thin:false};
 const marker=note.slice(start.index).trim().match(/^\[\[DESAIN:\s*([^\[\]\r\n]+)\]\]$/i);
 if(!marker)throw new Error('Letakkan satu petunjuk [[DESAIN: ...]] lengkap di akhir Catatan.');
 const keys={bahan:'materialOverride',tampilan:'preset',dasar:'background',tulisan:'text',nip:'nip',lis:'border',model:'model'};
 const options={},seen=new Set();let thin=false;
 for(const entry of marker[1].split(',')){
  const pair=entry.trim().match(/^([a-z]+)\s*=\s*([^=]+)$/i),name=pair?.[1].toLowerCase(),value=optionalText(pair?.[2]);
  if(!pair||!value||!Object.hasOwn(keys,name)||seen.has(name))throw new Error('Periksa petunjuk DESAIN. Gunakan bahan, tampilan, dasar, tulisan, nip, lis, atau model satu kali per pilihan.');
  seen.add(name);
  if(name==='model'){
   if(value!=='11')throw new Error('Di Catatan, model=11 hanya digunakan untuk model lis tipis.');
   thin=true;
  }else options[keys[name]]=value;
 }
 return {notes:optionalText(note.slice(0,start.index)),options,thin};
}
function normalizeBulkDesign(field,value){
 if(field==='materialOverride')return normalizeMaterial(value);
 if(field==='preset')return normalizePreset(value);
 return normalizeDesignColor(field,value);
}
// Quoted TSV cells may contain tabs/newlines. Identifier values never become numbers.
function bulkRecords(raw){
 const source=String(raw??'').replace(/^\uFEFF/,'').replace(/^(?:[ \t]*\r?\n)*[ \t]*```(?:tsv|text|csv)?[ \t]*\r?\n/i,'').replace(/\r?\n[ \t]*```\s*$/,'');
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
 if(records.length){
  const title=records[0].cells.slice();while(title.length&&!title.at(-1))title.pop();
  const mapped=bulkHeader(title);if(mapped.filter(Boolean).length>=3){
  if(new Set(mapped).size!==mapped.length||mapped.some(x=>!x)||!['mp','name','model','hook'].every(k=>mapped.includes(k))){result.errors.push('Judul harus unik dan memuat NP, Nama, Model, Pengait. Kolom NIP, Logo, Resi, SKU, Catatan, Bahan, Tampilan, dan warna bersifat opsional.');return result;}
  columns=mapped;records.shift();result.format='header';
 }}
 if(!records.length){result.errors.push('Tempel minimal satu baris pesanan di bawah judul.');return result;}
 if(records.length>100){result.errors.push('Maksimal 100 baris sekali impor. Data belum dimasukkan.');return result;}
 // Only the trailing note and design cells may be absent. Never shift values across columns.
 const minimumColumns=columns.reduce((minimum,field,index)=>field==='notes'||BULK_DESIGN_COLUMNS.includes(field)?minimum:index+1,0);
 const expectedCount=minimumColumns===columns.length?String(columns.length):minimumColumns+'–'+columns.length;
 const known=new Map(),tracking=new Map();
 for(const o of snapshot.orders||[]){known.set(bulkFingerprint(o),true);if(key(o.resi))tracking.set(key(o.resi),key(o.mp));}
 const seen=new Set();
 for(const record of records){
  const row={line:record.line,data:Object.fromEntries(BULK_COLUMNS.map(k=>[k,''])),errors:[],warnings:[]};result.rows.push(row);
  const count=record.cells.length;
  if(count<minimumColumns||record.cells.slice(columns.length).some(Boolean)){
   row.shapeError=true;
   row.errors.push(count===1?'Data terbaca sebagai satu kolom. Salin isi blok TSV dari Gemini atau gunakan tanda | antarkolom. Spasi biasa tidak memisahkan kolom.':'Terbaca '+count+' kolom. Format ini memerlukan '+expectedCount+' kolom. Gunakan TAB dan isi - untuk kolom kosong yang berada di tengah.');
   continue;
  }
  const d=row.data,designInput={};
  columns.forEach((field,i)=>{
   const value=optionalText(record.cells[i]);
   if(!BULK_DESIGN_COLUMNS.includes(field))d[field]=value;
   else if(value)designInput[field==='nipColor'?'nip':field]=value;
  });
  for(const field of BULK_COLUMNS){if(d[field].startsWith('='))row.errors.push(BULK_LABELS[BULK_COLUMNS.indexOf(field)]+' tidak boleh diawali =.');if(d[field].length>(field==='notes'?2000:500))row.errors.push('Teks '+BULK_LABELS[BULK_COLUMNS.indexOf(field)]+' terlalu panjang.');}
  try{validateIdentifiers(d);}catch(e){row.errors.push(e.message);}
  for(const field of ['mp','resi']){
   if(/^\d+(?:[.,]\d+)?e[+-]?\d+$/i.test(d[field]))row.errors.push((field==='mp'?'NP (Nomor Pesanan)':field.toUpperCase())+' berbentuk notasi ilmiah. Salin ulang nomor lengkap sebagai teks.');
   d[field]=key(d[field].replace(/^'(?=[A-Za-z0-9])/ ,''));
  }
  if(!d.mp)row.errors.push('NP (Nomor Pesanan) wajib diisi.');if(!d.name)row.errors.push('Nama wajib diisi.');
  let thin=false;
  try{
   const style=bulkDesignNote(d.notes);
   d.notes=style.notes;thin=style.thin;
   for(const [field,choice] of Object.entries(style.options)){
    const normalized=normalizeBulkDesign(field,choice);
    if(Object.hasOwn(designInput,field)&&normalizeBulkDesign(field,designInput[field])!==normalized)throw new Error('Pilihan desain di Catatan dan kolom tambahan berbeda. Samakan atau pilih salah satu.');
    designInput[field]=normalized;
   }
  }catch(e){row.errors.push(e.message);}
  let effective;
  try{
   effective=normalizeModel(d.model,settings.models);
   if(thin){
    if(![1,11].includes(modelNumber(effective)))throw new Error('Model lis tipis di Catatan perlu Model 1 atau Model 11 pada kolom Model.');
    effective=normalizeModel('11',settings.models);
   }
  }catch(e){row.errors.push(e.message);}
  try{d.hook=normalizeHook(d.hook,settings.hooks);}catch(e){row.errors.push(e.message);}
  const sku=(settings.skus||[]).find(s=>s.toLowerCase()===d.sku.toLowerCase());if(sku)d.sku=sku;
  if(effective){
   try{
    if(designInput.preset){
     const base=DESIGN_COLORS[normalizePreset(designInput.preset)];
     const hasOverrides=base&&DESIGN_FIELDS.some(k=>designInput[k]&&normalizeDesignColor(k,designInput[k])!==base[k]);
     if(hasOverrides)Object.assign(designInput,{...base,...designInput,preset:'custom'});
    }
    Object.assign(d,encodeDesign({...d,model:effective},{model:effective,...designInput},settings.models));
    const design=designFor(d);
    if(!design.material)row.errors.push('SKU memuat STNL dan KUN. Isi kolom Bahan dengan pilihan manual.');
    else row.warnings.push(...design.contrastWarnings);
    if(modelLayout(design.model)?.thin&&(d.nip||d.logo))row.warnings.push('Model 11 hanya mencetak nama dan lis tipis. NIP atau logo tetap tercatat.');
   }catch(e){row.errors.push(e.message);}
  }
  const inferred=inferHook(d.sku);if(inferred&&d.hook&&inferred!==d.hook)row.warnings.push('Pengait '+d.hook+' berbeda dari akhiran SKU '+inferred+'. Periksa perubahan pesanan.');
  if(d.mp){try{orderMatch(snapshot,d);}catch(e){row.errors.push(e.message);}}
  if(d.resi){if(tracking.has(d.resi)&&tracking.get(d.resi)!==d.mp)row.errors.push('Resi juga digunakan NP lain di pusat atau impor ini.');else tracking.set(d.resi,d.mp);}
  const signature=bulkFingerprint(d);
  if(known.has(signature)||seen.has(signature)){row.warnings.push('Data identik sudah ada di pusat/draf atau baris sebelumnya. Tetap dihitung sebagai item tambahan.');row.duplicate=true;result.duplicateCount++;}
  seen.add(signature);
 }
 return result;
}
function bulkTemplate(){return [...BULK_LABELS,...BULK_DESIGN_LABELS].join('\t')+'\n';}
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
 'Daftar model yang diterima aplikasi:',...modelList(settings.models).filter(m=>modelNumber(m)<=10),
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
 "TAMBAHAN OPSIONAL — BAHAN, WARNA, DAN LIS TIPIS",
 "Gunakan format 9 kolom yang sama dengan karakter TAB asli. Pertahankan pemisah di antara isian. Isi - jika kolom biasa kosong.",
 "Jika customer tidak meminta bahan, warna, atau lis tipis secara eksplisit, isi Catatan seperti biasa. Aplikasi membaca STNL sebagai Stainless dan KUN sebagai Kuningan dari SKU. Tampilan standar adalah dasar hitam dengan tulisan dan lis putih.",
 "Jika ada permintaan desain khusus, tambahkan satu blok [[DESAIN: kunci=nilai]] di akhir kolom Catatan yang sama. Sertakan hanya yang diminta. Jika ada catatan biasa, pertahankan sebelum blok ini. Contoh: Kirim sesuai ejaan [[DESAIN: bahan=Kuningan, tampilan=gold]].",
 "Pilihan bahan: Akrilik, Kuningan, Stainless. Pilihan tampilan: standard (hitam dengan tulisan putih), reverse (putih dengan tulisan hitam), gold (hitam dengan tulisan emas), material (dasar ikut bahan logam, tulisan hitam), custom.",
 "Warna kustom memakai dasar, tulisan, nip, atau lis dengan kode #RRGGBB. Untuk logam, dasar juga bisa bernilai material. nip dan lis bisa bernilai text untuk mengikuti warna tulisan. Contoh: [[DESAIN: dasar=#FFFFFF, tulisan=#000000, lis=#C9A227]].",
 "Untuk pesanan nama saja yang eksplisit meminta Model 11 atau lis luar tipis, gunakan Model 1 di kolom Model dan tambahkan [[DESAIN: model=11]] di Catatan. Aplikasi akan memakai lis tipis 0,6 mm. Jika ada permintaan desain lain untuk item yang sama, gabungkan semua pilihan dalam satu blok desain.",
 "Gunakan permintaan terbaru untuk tiap item. Jangan menebak bahan, warna, atau model lis tipis.",
 "",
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
root.NFCore={CATALOG_IMAGE,WEB_BUILD,ENDPOINT,key,text,uid,esc,request,retryable,validEndpoint,fields,scientificNumber,validateIdentifiers,productionDay,groupKey,groupOrders,packingSignature,overlay,orderMatch,inferModel,parsePayload,inferHook,normalizeModel,normalizeHook,modelList,modelNumber,modelLayout,nametagSvg,DESIGN_MATERIALS,DESIGN_PRESETS,designFor,encodeDesign,printGroup,parseBulk,bulkTemplate,bulkPrompt,BULK_COLUMNS,BULK_LABELS,BULK_DESIGN_COLUMNS,BULK_DESIGN_LABELS,readyOperations,repairPendingDependencies,queueOperations,checkAcknowledgment,applyAcknowledgment,checkBatchResponse};
if(typeof module!=='undefined')module.exports=root.NFCore;
})(typeof globalThis!=='undefined'?globalThis:this);
