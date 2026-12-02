/* NametagFlow print geometry. Units are millimetres; preview and PDF share paths. */
(function(root){
'use strict';
const C=root.NFCore,F=root.NFPrintFont,L=root.NFLocalFonts,BUILD='13.8.14',MM=72/25.4;
const ALIGNED_LOGO_PLACEMENT='aligned-v1',CENTERED_LOGO_PLACEMENT='centered-v2',BLACK_FIELD_INSET=2.075;
const BLACK='#000000',WHITE='#ffffff',THIN_BORDER_WIDTH=.6;
const LEGACY_DEFAULTS={pageWidth:210,pageHeight:290,tagWidth:80.4,tagHeight:20.4,margin:8,gapX:3,gapY:2,nameHeight:7.5,nameNipHeight:5.4,nipHeight:3.1,shortSpacing:.8,condense:.62,cropMarks:true,layoutMode:'grid',designVersion:'13.6'};
const V13_7_DEFAULTS={pageWidth:210,pageHeight:290,tagWidth:80.4,tagHeight:20.4,margin:11.85,gapX:.85,gapY:.25,nameHeight:7.5,nameNipHeight:5.4,nipHeight:3.1,shortSpacing:2.4,condense:.86,cropMarks:false,layoutMode:'corel29',designVersion:'13.7'};
const V13_8_DEFAULTS={pageWidth:210,pageHeight:290,tagWidth:80.4,tagHeight:20.4,margin:11.85,gapX:.85,gapY:.25,nameHeight:6.771,nameNipHeight:5.294,nipHeight:3.290,shortSpacing:2.734,condense:1,cropMarks:false,layoutMode:'corel29',designVersion:'13.8.2'};
const DEFAULTS={pageWidth:210,pageHeight:290,tagWidth:80.4,tagHeight:20.4,margin:11.85,gapX:.85,gapY:.25,nameHeight:28*25.4/72,nameNipHeight:21*25.4/72,nipHeight:13*25.4/72,shortSpacing:2.734,condense:1,nameWidthScale:.7,nameNipWidthScale:.7,nipWidthScale:.79,cropMarks:false,layoutMode:'corel29',designVersion:'13.8.14'};
// The CDR's common horizontal/vertical text-scale ratio is 0.6991316.
// Use an editable 70% default for new sheets; historical sheets keep their geometry.
const V13_8_13_DEFAULTS={...DEFAULTS,designVersion:'13.8.13'};
const V13_8_12_DEFAULTS={...DEFAULTS,designVersion:'13.8.12'};
const V13_8_11_DEFAULTS={...DEFAULTS,nameNipHeight:7.3812,nipHeight:4.5861,nameNipWidthScale:1,nipWidthScale:1,designVersion:'13.8.11'};
const V13_8_10_DEFAULTS={...V13_8_11_DEFAULTS,nameWidthScale:1,designVersion:'13.8.10'};
const V13_8_6_DEFAULTS={...V13_8_10_DEFAULTS,nameHeight:9.8414,designVersion:'13.8.9'};
function referenceWidthEngine(engine=BUILD){const v=String(engine||BUILD).split('.').map(Number);return v[0]>13||(v[0]===13&&(v[1]>8||(v[1]===8&&v[2]>=11)));}
function swisBoldEngine(engine=BUILD){const v=String(engine||BUILD).split('.').map(Number);return v[0]>13||(v[0]===13&&(v[1]>8||(v[1]===8&&v[2]>=12)));}
function exactCurveEngine(engine=BUILD){const v=String(engine||BUILD).split('.').map(Number);return v[0]>13||(v[0]===13&&(v[1]>8||(v[1]===8&&v[2]>=13)));}
function swisFontKey(engine=BUILD){return swisBoldEngine(engine)?'swisBold':'swis';}
function boldFontEngine(engine=BUILD){const v=String(engine||BUILD).split('.').map(Number);return v[0]>13||(v[0]===13&&(v[1]>8||(v[1]===8&&v[2]>=10)));}
function arialFontKey(engine=BUILD){return boldFontEngine(engine)?'arialBold':'arial';}
const clone=v=>JSON.parse(JSON.stringify(v)),round=v=>Math.round(v*100000)/100000;
const ranges={pageWidth:[100,1000],pageHeight:[100,1000],tagWidth:[40,150],tagHeight:[16,40],margin:[0,50],gapX:[0,20],gapY:[0,20],nameHeight:[2,12],nameNipHeight:[2,9],nipHeight:[1.5,5],shortSpacing:[0,4],condense:[.4,1.2],nameWidthScale:[.4,1],nameNipWidthScale:[.4,1],nipWidthScale:[.4,1]};
function engineProfile(engine=BUILD){const v=String(engine||BUILD).split('.').map(Number),major=v[0]||0,minor=v[1]||0;if(major<13||(major===13&&minor<7))return 'legacy';if(major===13&&minor<8)return 'v13_7';return 'current';}
function legacyEngine(engine){return engineProfile(engine)==='legacy';}
function settings(input={},engine=BUILD){const profile=engineProfile(engine),base=profile==='legacy'?LEGACY_DEFAULTS:profile==='v13_7'?V13_7_DEFAULTS:nativeFontEngine(engine)?(boldFontEngine(engine)?(referenceWidthEngine(engine)?(swisBoldEngine(engine)?(exactCurveEngine(engine)?(engine==='13.8.13'?V13_8_13_DEFAULTS:DEFAULTS):V13_8_12_DEFAULTS):V13_8_11_DEFAULTS):V13_8_10_DEFAULTS):V13_8_6_DEFAULTS):V13_8_DEFAULTS,s={...base,...input};if(!referenceWidthEngine(engine))s.nameWidthScale=1;if(!swisBoldEngine(engine)){s.nameNipWidthScale=1;s.nipWidthScale=1;}s.layoutMode=profile==='legacy'?'grid':(s.layoutMode==='grid'?'grid':'corel29');s.designVersion=base.designVersion;for(const [key,[min,max]] of Object.entries(ranges)){s[key]=Number(s[key]);if(!Number.isFinite(s[key])||s[key]<min||s[key]>max)throw new Error(key.endsWith('WidthScale')?'Lebar tulisan harus 40–100%.':'Ukuran '+key+' harus '+min+'–'+max+(key==='condense'?'':' mm')+'.');}s.cropMarks=!!s.cropMarks;grid(s);return s;}
function currentSettings(input={},alignLogos=false){const logoSettings=alignLogos?{logoPlacement:CENTERED_LOGO_PLACEMENT}:{};if(!input||!Object.keys(input).length)return settings({...DEFAULTS,...logoSettings});const migrated={...input,...logoSettings,designVersion:DEFAULTS.designVersion},oldDesign=input.designVersion!==DEFAULTS.designVersion;for(const key of Object.keys(DEFAULTS)){if(key==='designVersion')continue;const value=input[key];if(value===undefined)continue;if(oldDesign&&engineProfile(input.designVersion||'13.6')!=='current'&&(value===V13_7_DEFAULTS[key]||value===LEGACY_DEFAULTS[key]))migrated[key]=DEFAULTS[key];}/* New jobs adopt the current typography; saved jobs keep their original engine and settings. */if(oldDesign&&!referenceWidthEngine(input.designVersion||'0'))Object.assign(migrated,{nameHeight:DEFAULTS.nameHeight,nameNipHeight:DEFAULTS.nameNipHeight,nipHeight:DEFAULTS.nipHeight,shortSpacing:DEFAULTS.shortSpacing,condense:DEFAULTS.condense,nameWidthScale:DEFAULTS.nameWidthScale});if(oldDesign&&!swisBoldEngine(input.designVersion||'0'))Object.assign(migrated,{nameNipHeight:DEFAULTS.nameNipHeight,nipHeight:DEFAULTS.nipHeight,nameNipWidthScale:DEFAULTS.nameNipWidthScale,nipWidthScale:DEFAULTS.nipWidthScale});if(!Object.prototype.hasOwnProperty.call(input,'layoutMode'))Object.assign(migrated,{layoutMode:DEFAULTS.layoutMode,margin:DEFAULTS.margin,gapX:DEFAULTS.gapX,gapY:DEFAULTS.gapY});return settings(migrated);}
function grid(s){if(s.layoutMode==='corel29'){const cols=2,rows=Math.floor((s.pageHeight-s.margin+s.gapY+1e-8)/(s.tagHeight+s.gapY)),mainWidth=cols*s.tagWidth+s.gapX,center=(s.pageWidth-mainWidth)/2,shift=Math.max(0,s.tagHeight/2-.2),left=center+shift,sideLeft=left-s.tagHeight-.4,sideTop=s.margin+26.55,sideGap=.18,sideCount=sideLeft>=0?Math.max(0,Math.floor((s.pageHeight-sideTop+sideGap+1e-8)/(s.tagWidth+sideGap))):0;if(rows<1||left<0||left+mainWidth>s.pageWidth)throw new Error('Nametag tidak muat pada layout Corel. Periksa ukuran kertas dan nametag.');return{mode:'corel29',cols,rows,capacity:cols*rows+sideCount,left,top:s.margin,sideLeft,sideTop,sideGap,sideCount};}const cols=Math.floor((s.pageWidth-2*s.margin+s.gapX+1e-8)/(s.tagWidth+s.gapX)),rows=Math.floor((s.pageHeight-2*s.margin+s.gapY+1e-8)/(s.tagHeight+s.gapY));if(cols<1||rows<1)throw new Error('Nametag tidak muat. Periksa ukuran kertas, margin, dan jarak.');return{mode:'grid',cols,rows,capacity:cols*rows,left:(s.pageWidth-(cols*s.tagWidth+(cols-1)*s.gapX))/2,top:s.margin,sideCount:0};}
function logoKey(o){const name=C.text(o.logo).normalize('NFC').toUpperCase().replace(/\s+/g,' ');return name?'LOGO:'+name:'ORDER:'+o.id;}
function jobAssets(job){
 const assets={...(job.assets||{})},version=String(job.engine||'13.4').split('.');
 if(Number(version[0])===13&&Number(version[1])<6)for(const o of job.orders||[]){const key=logoKey(o),legacy=C.key(o.logo)||'MODEL_'+C.modelNumber(o.model);if(!assets[key]&&assets[legacy])assets[key]=assets[legacy];}
 return assets;
}
function logoImageInfo(asset){
 const match=typeof asset?.data==='string'&&asset.data.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/);
 if(!match||asset.data.length>12*1024*1024)throw new Error('File logo tidak valid. Unggah ulang PNG/JPG.');
 let bytes;try{bytes=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0));}catch(e){throw new Error('Data logo rusak. Unggah ulang PNG/JPG.');}
 let width=0,height=0;
 if(match[1]==='png'){
  if(bytes.length>=33&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)&&String.fromCharCode(...bytes.slice(12,16))==='IHDR'){
   const view=new DataView(bytes.buffer);width=view.getUint32(16);height=view.getUint32(20);
  }
 }else if(bytes[0]===255&&bytes[1]===216){
  for(let i=2;i+3<bytes.length;){if(bytes[i++]!==255)break;while(bytes[i]===255)i++;const marker=bytes[i++];if(marker===217||marker===218)break;if(marker===1||marker>=208&&marker<=215)continue;
   const size=bytes[i]*256+bytes[i+1];if(size<2||i+size>bytes.length)break;
   if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&size>=8){height=bytes[i+3]*256+bytes[i+4];width=bytes[i+5]*256+bytes[i+6];break;}i+=size;
  }
 }
 if(!width||!height||width*height>40000000||asset.width!==width||asset.height!==height)throw new Error('Ukuran atau isi logo tidak sesuai. Unggah ulang gambar asli.');
 return{width,height};
}
function checkLogoPixels(pixels,backgrounds=[BLACK]){
 const colors=[...new Set(backgrounds.length?backgrounds:[BLACK])].map(hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)));
 const unmatched=new Set(colors.keys());
 let visible=false;
 for(let i=0;i<pixels.length;i+=4){
  const alpha=pixels[i+3]/255;
  if(alpha>.03)visible=true;
  for(const index of unmatched){
   const [r,g,b]=colors[index];
   if(Math.max(Math.abs(pixels[i]-r),Math.abs(pixels[i+1]-g),Math.abs(pixels[i+2]-b))*alpha>12)unmatched.delete(index);
  }
  if(visible&&!unmatched.size)break;
 }
 if(!visible)throw new Error('Logo seluruhnya transparan. Pilih gambar yang terlihat.');
 if(unmatched.size){
  const [index]=unmatched;
  if(colors[index].every(channel=>channel===0))throw new Error('Logo terlalu gelap pada latar hitam. Gunakan logo putih/berwarna atau berlatar terang.');
  throw new Error('Kontras logo terlalu rendah pada salah satu warna latar. Gunakan varian logo yang terlihat jelas.');
 }
}
function signature(o){return JSON.stringify([...['name','nip','model','logo','notes','mp'].map(k=>C.text(o[k])),Number(o.printCount)||1,C.text(o.printCycleId)]);}
function samePrintedOrder(printed,live){
 return signature(printed)===signature(live)
  &&C.printGroup(printed)===C.printGroup(live)
  &&C.designFor(printed).material===C.designFor(live).material;
}
function sameCycle(a,b){return (Number(a.printCount)||1)===(Number(b.printCount)||1)&&C.text(a.printCycleId)===C.text(b.printCycleId);}
function printableText(value){return C.text(value).normalize('NFC');}
function nativeFontEngine(engine=BUILD){const v=String(engine||BUILD).split('.').map(Number);return (v[0]||0)>13||((v[0]||0)===13&&((v[1]||0)>8||((v[1]||0)===8&&(v[2]||0)>=6)));}
function fontFor(engine=BUILD,chars=''){const profile=engineProfile(engine);if(nativeFontEngine(engine)&&L){const local=L.get(arialFontKey(engine),chars);if(local)return local;}return profile==='legacy'&&F.legacy?F.legacy:profile==='v13_7'&&F.v13_7?F.v13_7:F;}
function fitText(value,box,height,spacing=0,condense=.86,font=F,proportional=false){
 const str=printableText(value),chars=Array.from(str),glyphs=chars.map(c=>{const g=font.glyphs[c];if(!g)throw new Error('Karakter “'+c+'” belum didukung font cetak. Periksa isian sebelum mencetak.');return g;});
 if(!chars.length)return{paths:[],width:0,compression:1,spacing:0,text:str};
 const drawn=glyphs.filter(g=>g.d),minY=Math.min(0,...drawn.map(g=>g.b[1])),maxY=Math.max(0,...drawn.map(g=>g.b[3])),sy=Math.min(height,box.h/Math.max(.01,maxY-minY));
 let advance=0,minX=Infinity,maxX=-Infinity;const positions=[];
 glyphs.forEach((g,i)=>{if(i&&font.kernPairs){const k=font.kernPairs[chars[i-1]+chars[i]]||0;advance+=k*sy*condense;}positions.push(advance);if(g.d){minX=Math.min(minX,advance+g.b[0]*sy*condense);maxX=Math.max(maxX,advance+g.b[2]*sy*condense);}advance+=g.a*sy*condense+(i<chars.length-1?spacing:0);});
 if(!Number.isFinite(minX))return{paths:[],width:0,compression:1,spacing,text:str};
 const natural=maxX-minX,compression=Math.min(1,box.w/Math.max(.001,natural)),width=natural*compression,finalSy=sy*(proportional?compression:1),baseX=box.x+(box.w-width)/2-minX*compression,baseY=box.y+(box.h-(maxY-minY)*finalSy)/2-minY*finalSy;
 return{paths:glyphs.map((g,i)=>({d:g.d,x:baseX+positions[i]*compression,y:baseY,sx:sy*condense*compression,sy:finalSy})).filter(g=>g.d),width,compression,spacing:spacing*compression,text:str};
}
function proportionalFitEngine(engine=BUILD){const v=String(engine||BUILD).split('.').map(Number);return (v[0]||0)===13&&(v[1]||0)===8&&(v[2]||0)===4;}
function addBorderBands(shapes,width,height,thickness,fill){
 const innerHeight=height-2*thickness;
 shapes.push(
  {type:'rect',x:0,y:0,w:width,h:thickness,fill},
  {type:'rect',x:0,y:height-thickness,w:width,h:thickness,fill},
  {type:'rect',x:0,y:thickness,w:thickness,h:innerHeight,fill},
  {type:'rect',x:width-thickness,y:thickness,w:thickness,h:innerHeight,fill}
 );
}
function artwork(order,input=DEFAULTS,assets={},preview=false,engine=BUILD){
 const profile=engineProfile(engine),legacy=profile==='legacy',v137=profile==='v13_7',native=nativeFontEngine(engine),s=settings(input,engine),font=fontFor(engine,C.text(order.name)+C.text(order.nip)+'LOGO');
 const design=engine===BUILD&&s.materialArtwork!==false?C.designFor(order):null;
 const m=C.modelLayout(design?.model??order.model);if(!m)throw new Error('Pilih model 1–11 untuk '+(order.name||'nametag')+'.');
 if(!C.text(order.name))throw new Error('Nama nametag belum diisi.');
 C.validateIdentifiers(order);
 const w=s.tagWidth,h=s.tagHeight,thinBorder=m.number===11,inset=thinBorder?THIN_BORDER_WIDTH:m.border?BLACK_FIELD_INSET:0;
 const b={x:inset,y:inset,w:w-2*inset,h:h-2*inset},shapes=[],warnings=[...(design?.contrastWarnings||[])];
 const background=(design?.background||BLACK).toLowerCase(),textColor=(design?.text||WHITE).toLowerCase();
 const nipColor=(design?.nipColor||textColor).toLowerCase(),lineColor=(design?.lineColor||textColor).toLowerCase();
 const borderColor=(design?.border==='text'?textColor:design?.border||WHITE).toLowerCase();
 const exposed=background==='material';
 if(thinBorder){
  addBorderBands(shapes,w,h,THIN_BORDER_WIDTH,borderColor);
 }else if(m.border){
  const edge=legacy?.12:v137?.15:.05;
  const edgeWidth=legacy?.24:v137?.35:.1;
  if(exposed)addBorderBands(shapes,w,h,inset,borderColor);
  shapes.push({type:'rect',x:edge,y:edge,w:w-(legacy?.24:v137?.3:.1),h:h-(legacy?.24:v137?.3:.1),...(exposed?{}:{fill:borderColor}),stroke:BLACK,line:edgeWidth});
 }
 const field={type:'rect',...b,fill:exposed?design.previewBackground.toLowerCase():background};
 if(exposed)field.previewOnly=true;
 else if(profile==='current'&&m.border&&!thinBorder)Object.assign(field,{stroke:background,line:.2});
 shapes.push(field);
 // v13.8.13: align logo models to the outer tag, so the plain variants
 // retain the same logo positions as their bordered reference examples.
 const referenceLogo=m.logo&&exactCurveEngine(engine),pad=m.border?1.3:2.4,logoW=15.5,dividerX=referenceLogo?17.8:b.x+logoW+1,textLeft=referenceLogo?20.7:m.logo?b.x+logoW+2:b.x+pad,right=referenceLogo?w-4.7:b.x+b.w-pad,available=right-textLeft,maxName=m.logo?55:73,nameW=Math.min(available,maxName),textX=textLeft+(available-nameW)/2;
 if(available<12)throw new Error('Area nama terlalu sempit untuk model berlogo.');
 if(m.logo){const key=logoKey(order),asset=assets[key],dividerStroke=legacy ? .32 : .75;let rect;
  if(referenceLogo&&(s.logoPlacement===CENTERED_LOGO_PLACEMENT||s.logoPlacement===ALIGNED_LOGO_PLACEMENT)){
   const box=m.divider?{w:11.4,h:14.4}:m.nip?{w:14.4,h:14}:{w:12.6,h:13.2};
   const height=Math.min(box.h,h-2*(BLACK_FIELD_INSET+.85));
   const fieldLeft=b.x-(field.line||0)/2,columnRight=m.divider?dividerX-dividerStroke/2:textLeft;
   const center=s.logoPlacement===CENTERED_LOGO_PLACEMENT?(fieldLeft+columnRight)/2:10.2;
   rect={x:center-box.w/2,y:(h-height)/2,w:box.w,h:height};
  }
  else if(referenceLogo){
   // Visible reference extents: blue ~12.33 x 12.26 mm; gold ~15.38 x
   // 13.89 (model 4), ~14.94 x 13.50 (9); shield ~10.52 x 14.47 (5/10).
   // These are fitting boxes: other aspect ratios remain proportional.
   const spec=m.divider?{cx:9.8,w:11.2,h:14.5}:m.number===4?{cx:10.35,w:15.4,h:14}:m.number===9?{cx:11.05,w:15,h:13.6}:{cx:10.05,w:12.4,h:13.2},height=Math.min(spec.h,b.h-1.4);
   rect={x:spec.cx-spec.w/2,y:(h-height)/2,w:spec.w,h:height};
  }
  else if(legacy)rect={x:b.x+1.6,y:b.y+1.1,w:logoW-2.8,h:b.h-2.2};
  else{const maxW=m.divider?11.2:12.4,maxH=Math.min(b.h-2.8,m.divider?14.2:13.2);rect={x:b.x+1.8,y:b.y+(b.h-maxH)/2,w:maxW,h:maxH};}
  if(asset?.data){const info=logoImageInfo(asset),scale=Math.min(rect.w/info.width,rect.h/info.height),dpi=25.4/scale;
   if(dpi<150&&!preview)throw new Error('Resolusi logo '+(C.text(order.logo)||order.name)+' hanya '+Math.round(dpi)+' dpi. Gunakan gambar lebih besar (minimal 150 dpi, disarankan 300 dpi).');
   if(dpi<300)warnings.push('Resolusi logo '+Math.round(dpi)+' dpi; disarankan minimal 300 dpi pada ukuran cetak.');
   shapes.push({type:'image',key,data:asset.data,x:rect.x+(rect.w-info.width*scale)/2,y:rect.y+(rect.h-info.height*scale)/2,w:info.width*scale,h:info.height*scale});}
  else if(asset?.omit){warnings.push('Area logo sengaja dikosongkan.');}
  else if(preview){shapes.push({type:'rect',...rect,fill:'#233e50',stroke:'#aac5d6',line:.15});const t=fitText('LOGO',rect,2.1,0,legacy ? .8 : .9,font);shapes.push(...t.paths.map(p=>({type:'path',...p,fill:'#ffffff'})));warnings.push('Unggah logo atau pilih area logo kosong.');}
  else throw new Error('Logo '+(C.text(order.logo)||'Model '+m.number)+' belum diunggah.');
   if(m.divider)shapes.push({type:'line',x:dividerX,y:b.y,x2:dividerX,y2:b.y+b.h,line:dividerStroke,stroke:lineColor});
 }
  const widthScale=m.nip?s.nameNipWidthScale:s.nameWidthScale,rawName=printableText(order.name),letters=Array.from(rawName).filter(c=>/\p{L}/u.test(c)).length,tracking=letters>0&&letters<8&&(profile!=='current'||!/(?:\s)/u.test(rawName.trim()))?s.shortSpacing*widthScale:0,lineY=b.y+b.h*(profile==='current'?.56:.58);
  const nameBox={x:textX,y:b.y+.85,w:nameW,h:m.nip?lineY-b.y-1.65:b.h-1.7},nameFont=profile==='current'&&m.nip?(native&&L&&L.get(swisFontKey(engine),C.text(order.name)+C.text(order.nip))||F.swis||font):font,nameCondense=s.condense*widthScale;
 const name=fitText(order.name,nameBox,m.nip?s.nameNipHeight:s.nameHeight,tracking,nameCondense,nameFont,proportionalFitEngine(engine));
 shapes.push(...name.paths.map(p=>({type:'path',...p,fill:textColor})));
 let nipFont=null;
 if(name.compression<.55)warnings.push('Nama sangat panjang; periksa keterbacaan.');
 if(m.nip){shapes.push({type:'line',x:referenceLogo&&m.divider?dividerX:textLeft,y:lineY,x2:referenceLogo&&m.divider?b.x+b.w:right,y2:lineY,line:legacy?.3:referenceLogo&&m.number===9?.5:.75,stroke:lineColor});let raw=printableText(order.nip);if(/^\d[\d .-]*$/.test(raw))raw='NIP. '+raw;
  nipFont=profile==='current'?(native&&L&&L.get(swisFontKey(engine),raw)||F.swis||font):font;const nipCondense=s.condense*s.nipWidthScale,nip=fitText(raw,{x:textLeft,y:lineY+.85,w:available,h:b.y+b.h-lineY-1.55},s.nipHeight,0,nipCondense,nipFont,proportionalFitEngine(engine));
  shapes.push(...nip.paths.map(p=>({type:'path',...p,fill:nipColor})));if(!raw)warnings.push('Baris NIP / jabatan kosong.');if(nip.compression<.55)warnings.push('NIP / jabatan sangat panjang; periksa keterbacaan.');
 }else if(C.text(order.nip))warnings.push('Model ini tidak menampilkan NIP / jabatan.');
 const notes=design?.notes??order.notes;
 if(C.text(notes))warnings.push('Catatan custom: '+notes);
 if(native&&(!L||!L.status(engine).ready))warnings.unshift('Preview sementara memakai font pengganti. Hubungkan '+(boldFontEngine(engine)?'Arial Bold':'Arial Regular')+' dan Swis721 BT '+(swisBoldEngine(engine)?'Bold':'Regular')+' asli sebelum PDF dibuat.');
  return{width:w,height:h,shapes,warnings,nameSizePt:(m.nip?s.nameNipHeight:s.nameHeight)*MM,nameWidth:name.width,nameWidthScale:widthScale,nipWidthScale:m.nip?s.nipWidthScale:null,nameCompression:name.compression,nameSpacing:name.spacing,model:m,font:nameFont.name,nipFont:m.nip?nipFont.name:'',nativeFonts:native&&L?L.status(engine):null};
}
function svgShapes(shapes){return shapes.map(p=>{
 if(p.type==='rect')return`<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="${p.fill??'none'}"${p.stroke?` stroke="${p.stroke}" stroke-width="${p.line}"`:''}/>`;
 if(p.type==='line')return`<path d="M${p.x},${p.y}L${p.x2},${p.y2}" fill="none" stroke="${p.stroke}" stroke-width="${p.line}"/>`;
 if(p.type==='image')return`<image href="${p.data}" xlink:href="${p.data}" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}"/>`;
 return`<path d="${p.d}" fill="${p.fill}" transform="translate(${round(p.x)} ${round(p.y)}) scale(${round(p.sx)} ${round(p.sy)})"/>`;
 }).join('');}
function tagSvg(o,s,assets={},preview=true,engine=BUILD){const a=artwork(o,s,assets,preview,engine);return`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${a.width} ${a.height}" role="img" aria-label="${C.esc(o.name)}" class="print-tag"><title>${C.esc(o.name)}</title>${svgShapes(a.shapes)}</svg>`;}
function plan(orders,input,assets={},preview=false,engine=BUILD){
 const s=settings(input,engine),g=grid(s);if(!Array.isArray(orders)||!orders.length)throw new Error('Pilih minimal satu nametag.');if(orders.length>1000)throw new Error('Maksimal 1.000 nametag per lembar kerja cetak.');
 const pages=[],mainCount=g.cols*g.rows;orders.forEach((o,i)=>{const pi=Math.floor(i/g.capacity),slot=i%g.capacity;pages[pi]??=[];let x,y,rotation=0;if(g.mode==='corel29'&&slot>=mainCount){const side=slot-mainCount;x=g.sideLeft;y=g.sideTop+side*(s.tagWidth+g.sideGap);rotation=90;}else{x=g.left+(slot%g.cols)*(s.tagWidth+s.gapX);y=g.top+Math.floor(slot/g.cols)*(s.tagHeight+s.gapY);}pages[pi].push({index:i,order:o,x,y,rotation,art:artwork(o,s,assets,preview,engine)});});return{settings:s,grid:g,pages,engine};
}
function jobPlan(job,preview=false){
 const settings={...job.settings,materialArtwork:job.settings?.materialArtwork===true};
 return plan(job.orders,settings,jobAssets(job),preview,job.engine||'13.6.0');
}
function crops(x,y,w,h){const gap=.4,len=1;return[[x-gap-len,y,x-gap,y],[x,y-gap-len,x,y-gap],[x+w+gap,y,x+w+gap+len,y],[x+w,y-gap-len,x+w,y-gap],[x-gap-len,y+h,x-gap,y+h],[x,y+h+gap,x,y+h+gap+len],[x+w+gap,y+h,x+w+gap+len,y+h],[x+w,y+h+gap,x+w,y+h+gap+len]];}
function sheetSvg(layout,pageIndex=0){const s=layout.settings,items=layout.pages[pageIndex];return`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${s.pageWidth} ${s.pageHeight}" class="print-sheet" role="img" aria-label="Lembar ${pageIndex+1}"><rect width="${s.pageWidth}" height="${s.pageHeight}" fill="white"/>${items.map(v=>{const group=v.rotation===90?`<g transform="matrix(0 1 -1 0 ${v.x+s.tagHeight} ${v.y})">${svgShapes(v.art.shapes)}</g>`:`<g transform="translate(${v.x} ${v.y})">${svgShapes(v.art.shapes)}</g>`,cw=v.rotation===90?s.tagHeight:s.tagWidth,ch=v.rotation===90?s.tagWidth:s.tagHeight;return group+(s.cropMarks?crops(v.x,v.y,cw,ch).map(([x,y,x2,y2])=>`<path d="M${x},${y}L${x2},${y2}" stroke="#666" stroke-width=".1"/>`).join(''):'');}).join('')}</svg>`;}
// TrueType outlines use quadratic SVG Q segments. The bundled PDF library maps
// Q to PDF v (a different cubic curve). Convert exactly before exporting new
// sheets, while keeping the SVG preview and archived sheets unchanged.
function pdfFontPath(d){
 if(!/[Qq]/.test(d))return d;
 const tokens=d.match(/[+-]?(?:\d*\.\d+|\d+\.?\d*)(?:e[+-]?\d+)?|[a-z]/gi)||[],out=[];
 let i=0,x=0,y=0,startX=0,startY=0,op=null;
 while(i<tokens.length){
  if(/^[a-z]$/i.test(tokens[i])){const token=tokens[i++];op=token==='z'?'Z':token;}
  const count={M:2,L:2,H:1,V:1,Q:4,C:6,Z:0}[op];
  if(count===undefined)throw new Error('Kurva font tidak didukung. Pilih file TTF standar.');
  const a=tokens.slice(i,i+count).map(Number);i+=count;
  if(a.length!==count||a.some(v=>!Number.isFinite(v)))throw new Error('Kurva font tidak valid. Pilih ulang file TTF.');
  if(op==='Q'){
   const [qx,qy,endX,endY]=a;
   out.push('C'+[x+(qx-x)*2/3,y+(qy-y)*2/3,endX+(qx-endX)*2/3,endY+(qy-endY)*2/3,endX,endY].join(' '));
   x=endX;y=endY;
  }else{
   out.push(op+a.join(' '));
   if(op==='Z'){x=startX;y=startY;op=null;}
   else if(op==='H')x=a[0];
   else if(op==='V')y=a[0];
   else{x=a[count-2];y=a[count-1];if(op==='M'){startX=x;startY=y;op='L';}}
  }
 }
 return out.join('');
}
async function pdf(job){
 const engine=job.engine||'13.6.0';
 if(nativeFontEngine(engine)){if(!L)throw new Error('Modul font lokal belum dimuat. Muat ulang aplikasi.');L.requireReady(job.orders||[],engine);}
 const lib=root.PDFLib;if(!lib)throw new Error('Mesin PDF belum termuat. Muat ulang halaman.');const layout=jobPlan(job),doc=await lib.PDFDocument.create();
 doc.setTitle('NametagFlow '+job.id);doc.setSubject('Cetak ukuran asli 100%. '+layout.settings.tagWidth+' x '+layout.settings.tagHeight+' mm. Layout '+layout.settings.layoutMode+'.');doc.setCreator('NametagFlow '+engine);doc.setCreationDate(new Date(job.createdAt));doc.setModificationDate(new Date(job.createdAt));
 const color=hex=>hex===BLACK?lib.grayscale(0):hex===WHITE?lib.grayscale(1):lib.rgb(parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255),images=new Map(),fontPaths=new Map(),exactCurves=exactCurveEngine(engine);
 for(const items of layout.pages){const s=layout.settings,page=doc.addPage([s.pageWidth*MM,s.pageHeight*MM]),point=(item,x,y)=>item.rotation===90?{x:(item.x+s.tagHeight-y)*MM,y:(s.pageHeight-item.y-x)*MM}:{x:(item.x+x)*MM,y:(s.pageHeight-item.y-y)*MM};
  for(const item of items){for(const p of item.art.shapes){
   if(p.previewOnly)continue;
   if(p.type==='rect'){
    const paint={...(p.fill?{color:color(p.fill)}:{}),...(p.stroke?{borderColor:color(p.stroke),borderWidth:p.line*MM}:{})};
    if(item.rotation===90){const x=(item.x+s.tagHeight-p.y-p.h)*MM,y=(s.pageHeight-item.y-p.x-p.w)*MM;page.drawRectangle({x,y,width:p.h*MM,height:p.w*MM,...paint});}
    else{const x=(item.x+p.x)*MM,y=(s.pageHeight-item.y-p.y)*MM;page.drawRectangle({x,y:y-p.h*MM,width:p.w*MM,height:p.h*MM,...paint});}
   }
   else if(p.type==='line'){const a=point(item,p.x,p.y),b=point(item,p.x2,p.y2);page.drawLine({start:a,end:b,thickness:p.line*MM,color:color(p.stroke)});}
   else if(p.type==='image'){if(!images.has(p.data))images.set(p.data,p.data.startsWith('data:image/png')?await doc.embedPng(p.data):await doc.embedJpg(p.data));if(item.rotation===90){const x=(item.x+s.tagHeight-p.y-p.h)*MM,y=(s.pageHeight-item.y-p.x)*MM;page.drawImage(images.get(p.data),{x,y,width:p.w*MM,height:p.h*MM,rotate:lib.degrees(-90)});}else{const x=(item.x+p.x)*MM,y=(s.pageHeight-item.y-p.y)*MM;page.drawImage(images.get(p.data),{x,y:y-p.h*MM,width:p.w*MM,height:p.h*MM});}}
   else{const a=point(item,p.x,p.y);page.pushOperators(lib.pushGraphicsState(),item.rotation===90?lib.concatTransformationMatrix(0,-p.sx*MM,p.sy*MM,0,a.x,a.y):lib.concatTransformationMatrix(p.sx*MM,0,0,p.sy*MM,a.x,a.y));if(exactCurves&&!fontPaths.has(p.d))fontPaths.set(p.d,pdfFontPath(p.d));page.drawSvgPath(exactCurves?fontPaths.get(p.d):p.d,{x:0,y:0,scale:1,color:color(p.fill)});page.pushOperators(lib.popGraphicsState());}
  }
  if(s.cropMarks){const cw=item.rotation===90?s.tagHeight:s.tagWidth,ch=item.rotation===90?s.tagWidth:s.tagHeight;for(const [x,y,x2,y2] of crops(item.x,item.y,cw,ch))page.drawLine({start:{x:x*MM,y:(s.pageHeight-y)*MM},end:{x:x2*MM,y:(s.pageHeight-y2)*MM},color:lib.grayscale(.45),thickness:.1*MM});}
  }
 }
 return doc.save({useObjectStreams:false});
}
function createJob(orders,input,assets={},operator=''){
 if(!Array.isArray(orders)||!orders.length)throw new Error('Pilih minimal satu nametag.');
 const groups=new Set(orders.map(C.printGroup));
 if(groups.has('review'))throw new Error('Periksa SKU atau pilih bahan secara manual sebelum membuat lembar cetak.');
 if(groups.size!==1)throw new Error('Pisahkan pesanan akrilik dan logam ke lembar cetak masing-masing.');
 const [paperGroup]=groups;
 if(nativeFontEngine(BUILD)){if(!L)throw new Error('Modul font lokal belum dimuat. Muat ulang aplikasi.');L.requireReady(orders);}
 if(new Set(orders.map(o=>o.id)).size!==orders.length||orders.some(o=>!C.text(o.id)))throw new Error('ID nametag harus unik dan terisi. Nama yang sama tetap boleh memakai ID berbeda.');
 const used={};let hasLogo=false;for(const o of orders){if(!C.modelLayout(C.designFor(o).model)?.logo)continue;hasLogo=true;const key=logoKey(o);if(assets[key])used[key]=clone(assets[key]);}
 const printSettings=settings({...input,materialArtwork:true,...(hasLogo?{logoPlacement:CENTERED_LOGO_PLACEMENT}:{})});
 const job={version:1,engine:BUILD,id:C.uid('CT-'),createdAt:new Date().toISOString(),operator,paperGroup,orders:orders.map(o=>({id:o.id,revision:o.revision,...C.fields(o)})),settings:printSettings,assets:used};
 jobPlan(job);return job;
}
function finishJob(state,id,operator){
 const job=(state.printJobs||[]).find(j=>j.id===id);if(!job)throw new Error('Lembar cetak tidak ditemukan.');if(job.finishSubmittedAt)return job;
 if(!job.downloadedAt)throw new Error('Unduh dan cetak PDF terlebih dahulu.');
 const current=new Map((state.snapshot?.orders||[]).map(o=>[o.id,o])),ops=[];
 for(const printed of job.orders){const live=current.get(printed.id);if(!live)throw new Error(printed.name+' tidak ada di antrean aktif. Periksa data pusat.');
  if(state.pending.some(p=>p.operation.id===printed.id))throw new Error('Tunggu antrean simpan '+printed.name+' selesai sebelum konfirmasi cetak.');
  if(!samePrintedOrder(printed,live))throw new Error('Detail, bahan, atau nomor cetakan '+printed.name+' berubah sejak PDF dibuat. Buat lembar cetak baru dari data terbaru.');
  if(Number(live.currentStep)===1)ops.push({kind:'upsert',id:live.id,expectedRevision:live.revision,printJobId:job.id,printSignature:signature(printed),data:{...C.fields(live),currentStep:2,isReject:false}});
 }
 C.queueOperations(state,ops,operator);job.moves=ops.map(op=>({id:op.id,opId:state.pending.find(p=>p.operation.id===op.id).operation.opId,confirmed:false}));job.finishSubmittedAt=new Date().toISOString();job.finishedBy=operator;
 state.printReceipts??={};for(const move of job.moves)state.printReceipts[move.opId]={jobId:job.id,confirmed:false};
 if(!ops.length)job.completedAt=job.finishSubmittedAt;return job;
}
function relinkOperation(state,oldId,newId){state.printReceipts??={};const receipt=state.printReceipts[oldId];if(!receipt?.jobId)return;state.printReceipts[oldId]={...receipt,activeOpId:newId,confirmed:false,cancelled:false};state.printReceipts[newId]={jobId:receipt.jobId,confirmed:false};}
function rebaseData(state,op,remote){
 if(!sameCycle(op.data,remote))throw new Error('Detail atau nomor cetakan pusat berbeda dari draf/PDF. Gunakan versi pusat lalu buat lembar cetak terbaru.');
 const jobId=op.printJobId||state.printReceipts?.[op.opId]?.jobId;
 if(!jobId)return op.data;
 if(!samePrintedOrder(op.data,remote)||(op.printSignature&&op.printSignature!==signature(remote)))throw new Error('Detail, bahan, atau nomor cetakan pusat berbeda dari PDF. Gunakan versi pusat lalu buat lembar cetak terbaru.');
 return{...C.fields(remote),currentStep:Number(remote.currentStep)===1?2:remote.currentStep,isReject:Number(remote.currentStep)===1?false:remote.isReject};
}
function cancelOperations(state,ids){state.printReceipts??={};for(const id of ids)state.printReceipts[id]={...state.printReceipts[id],cancelled:true};}
function moveState(move,state){
 let id=move.activeOpId||move.opId,confirmed=!!move.confirmed,cancelled=!!move.cancelled;const seen=new Set();
 while(!seen.has(id)){seen.add(id);const r=state.printReceipts?.[id];confirmed=confirmed||!!r?.confirmed;cancelled=cancelled||!!r?.cancelled;if(!r?.activeOpId||r.activeOpId===id)break;id=r.activeOpId;}
 const receipt=state.operationReceipts?.[id];confirmed=confirmed||!!(receipt&&receipt.id===move.id);return{...move,activeOpId:id,confirmed,cancelled};
}
function exportMoves(job,state){return job.moves?.map(m=>moveState(m,state));}
function restoreBackup(main,prints,backup,includePending=false){
 const data=backup.print||backup,pending=includePending?(backup.pending||[]):[],jobs=data.jobs||[];
 if(!Array.isArray(pending)||!Array.isArray(jobs))throw new Error('Format antrean atau riwayat cetak tidak valid.');
 const paperSettings={};
 if(data.paperSettings!==undefined){
  if(!data.paperSettings||typeof data.paperSettings!=='object'||Array.isArray(data.paperSettings))throw new Error('Format profil kertas cetak tidak valid.');
  for(const [group,profile] of Object.entries(data.paperSettings)){
   if(!['acrylic','metal'].includes(group)||!profile||typeof profile!=='object'||Array.isArray(profile))throw new Error('Format profil kertas cetak tidak valid.');
   paperSettings[group]=currentSettings(profile);
  }
 }
 const opPattern=/^op_[a-zA-Z0-9_-]{8,100}$/,incomingReceipts=data.receipts||{},incomingOperations=backup.operationReceipts||data.operationReceipts||{};
 for(const job of jobs){
  if(typeof job.id!=='string'||!job.id.startsWith('CT-')||!Array.isArray(job.orders)||!Number.isFinite(Date.parse(job.createdAt)))throw new Error('Format lembar cetak tidak valid.');
  if(new Set(job.orders.map(o=>o.id)).size!==job.orders.length)throw new Error('ID nametag berulang dalam lembar backup.');
  jobPlan(job);
  for(const move of job.moves||[])if(!opPattern.test(move.opId)||move.activeOpId&&!opPattern.test(move.activeOpId)||!job.orders.some(o=>o.id===move.id))throw new Error('Hubungan konfirmasi cetak dalam backup tidak valid.');
 }
 for(const p of pending){
  if(!p?.operation||!opPattern.test(p.operation.opId)||!C.text(p.operation.id))throw new Error('Format antrean backup tidak valid.');
  const existing=(main.pending||[]).find(x=>x.operation.opId===p.operation.opId);
  if(existing&&JSON.stringify(existing.operation)!==JSON.stringify(p.operation))throw new Error('ID pengiriman backup memiliki isi berbeda. Antrean belum dipulihkan.');
 }
 if(data.settings)currentSettings(data.settings);
 main.pending??=[];main.printReceipts??={};main.operationReceipts??={};prints.printJobs??=[];
 for(const [id,receipt] of Object.entries(incomingOperations))if(opPattern.test(id)&&receipt&&C.text(receipt.id)&&!main.operationReceipts[id])main.operationReceipts[id]=clone(receipt);
 for(const [id,receipt] of Object.entries(incomingReceipts))if(opPattern.test(id)&&receipt&&C.text(receipt.jobId)&&(!receipt.activeOpId||opPattern.test(receipt.activeOpId))&&!main.printReceipts[id])main.printReceipts[id]=clone(receipt);
 const ids=new Set(main.pending.map(p=>p.operation.opId));
 for(const p of pending)if(!ids.has(p.operation.opId)){main.pending.push({...clone(p),status:p.status==='blocked'?'blocked':'queued'});ids.add(p.operation.opId);}
 for(const saved of jobs){
  const existing=prints.printJobs.find(j=>j.id===saved.id);
  if(existing&&JSON.stringify([existing.orders,existing.settings,existing.assets])!==JSON.stringify([saved.orders,saved.settings,saved.assets]))throw new Error('ID lembar cetak backup memiliki desain berbeda. Pemulihan dibatalkan.');
  if(!existing)prints.printJobs.push(clone(saved));
  else if(!existing.finishSubmittedAt&&saved.finishSubmittedAt)Object.assign(existing,{moves:clone(saved.moves||[]),finishSubmittedAt:saved.finishSubmittedAt,finishedBy:saved.finishedBy,completedAt:saved.completedAt});
  const job=existing||prints.printJobs.at(-1);
  for(const move of job.moves||[]){
   const resolved=moveState(move,{printReceipts:incomingReceipts,operationReceipts:incomingOperations}),leaf=resolved.activeOpId;
   // Rebuild missing links even for v13.6 print backups that stored only resolved moves.
   main.printReceipts[move.opId]??={jobId:job.id,activeOpId:leaf,confirmed:resolved.confirmed,cancelled:resolved.cancelled};
   main.printReceipts[leaf]??={jobId:job.id,confirmed:resolved.confirmed,cancelled:resolved.cancelled};
  }
 }
 for(const p of main.pending)if(p.operation.printJobId)main.printReceipts[p.operation.opId]??={jobId:p.operation.printJobId,confirmed:false};
 if(data.settings)prints.printSettings=currentSettings(data.settings);
 if(data.paperSettings!==undefined)prints.printPaperSettings={...prints.printPaperSettings,...paperSettings};
 if(data.assets)prints.printAssets={...(prints.printAssets||{}),...clone(data.assets)};
 C.repairPendingDependencies(main);
}
function acknowledge(state,op,result){if(!result?.committed)return;state.printReceipts??={};if(state.printReceipts[op.opId]||op.printJobId)state.printReceipts[op.opId]={jobId:op.printJobId,...state.printReceipts[op.opId],confirmed:true,confirmedAt:new Date().toISOString()};}
function jobStatus(j,state){if(j.completedAt)return 'Cetak dikonfirmasi';if(j.finishSubmittedAt){const moves=(j.moves||[]).map(m=>moveState(m,state)),left=moves.filter(m=>!m.confirmed&&!m.cancelled);if(!left.length)return moves.some(m=>m.cancelled&&!m.confirmed)?'Cetak dikonfirmasi · perpindahan dibatalkan':'Cetak dikonfirmasi';return left.some(m=>!state.pending.some(p=>p.operation.opId===m.activeOpId&&p.status!=='blocked'))?'Periksa perpindahan di antrean simpan':'Cetak dikonfirmasi · menunggu '+left.length+' penyimpanan';}return j.downloadedAt?'PDF diunduh · belum dikonfirmasi cetak':'Siap diunduh';}
root.NFPrint={BUILD,exactCurveEngine,pdfFontPath,DEFAULTS,V13_8_10_DEFAULTS,V13_8_6_DEFAULTS,V13_8_DEFAULTS,V13_7_DEFAULTS,LEGACY_DEFAULTS,settings,currentSettings,grid,engineProfile,legacyEngine,nativeFontEngine,boldFontEngine,arialFontKey,swisBoldEngine,swisFontKey,fontFor,logoKey,jobAssets,logoImageInfo,checkLogoPixels,signature,samePrintedOrder,sameCycle,fitText,proportionalFitEngine,artwork,tagSvg,plan,jobPlan,sheetSvg,pdf,createJob,finishJob,acknowledge,relinkOperation,rebaseData,cancelOperations,moveState,exportMoves,restoreBackup,jobStatus};
if(typeof module!=='undefined')module.exports=root.NFPrint;
})(globalThis);
