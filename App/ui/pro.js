const effectCache=new WeakMap()
const settings={light:['Brightness',0,200,100],contrast:['Contrast',0,200,100],sat:['Saturation',0,250,100],hue:['Hue',-180,180,0]}
const hasEffects=l=>!!(l.mask||l.shadow||l.blend||Object.keys(settings).some(k=>l[k]!=null&&l[k]!==settings[k][3]))
// Never write adjusted pixels into the original raster.
function processed(l){
 const mask=l.maskOff?null:l.mask
 const filter='brightness('+(l.light??100)+'%) contrast('+(l.contrast??100)+'%) saturate('+(l.sat??100)+'%) hue-rotate('+(l.hue??0)+'deg)'
 if(!mask&&filter==='brightness(100%) contrast(100%) saturate(100%) hue-rotate(0deg)')return l.img
 let hit=effectCache.get(l)
 if(hit&&hit.filter===filter&&hit.source===l.img&&hit.mask===mask)return hit.canvas
 const c=hit?.canvas||raster(l.img.width,l.img.height)
 if(c.width!==l.img.width||c.height!==l.img.height){c.width=l.img.width;c.height=l.img.height}
 const g=c.getContext('2d')
 g.clearRect(0,0,c.width,c.height);g.save();g.filter=filter;g.drawImage(l.img,0,0);g.restore()
 if(mask){g.save();g.globalCompositeOperation='destination-in';g.drawImage(mask,0,0,c.width,c.height);g.restore()}
 effectCache.set(l,{canvas:c,source:l.img,mask,filter});return c
}
function proUI(l,move){
 let eligible=!!(move&&l?.img)
 if(!eligible||l.locked)panel='design'
 $('fabricPanel').hidden=!(move&&l?.type==='tint')
 $('multiplyTint').classList.toggle('selected',!l?.fabric);$('fabricTint').classList.toggle('selected',!!l?.fabric)
 $('workspaceTabs').hidden=!eligible
 for(let k of ['adjust','mask','design']){
  $(k+'Tab').classList.toggle('selected',panel===k)
  $(k+'Panel').hidden=panel!==k
 }
 $('brushExtras').hidden=move
 $('replaceImage').hidden=l?.type!=='logo'
 if(eligible){
  for(let k in settings){
   $('fx'+k).value=l[k]??settings[k][3]
   $('out'+k).textContent=$('fx'+k).value+(k==='hue'?'°':'%')
  }
  if(panel==='mask'){
   $('toolName').textContent='Layer mask'
   $('hint').textContent='Paint on your artwork • X switches Hide and Reveal • V moves'
   $('cutout').hidden=l.type!=='logo'
   drawMaskThumb()
  }
  if(panel==='adjust')$('toolName').textContent='Adjustments'
 }
 flat.style.cursor=move&&panel!=='mask'?'move':'crosshair'
}
for(let k of ['design','adjust','mask'])$(k+'Tab').onclick=()=>{
 if(!cur()?.img||cur().locked)return
 panel=k;$('draw').click();ui()
}
for(let [k,[name,min,max,def]] of Object.entries(settings)){
 let row=document.createElement('label')
 row.className='range';row.textContent=name
 let slider=document.createElement('input');slider.type='range';slider.min=min;slider.max=max;slider.value=def;slider.id='fx'+k
 let val=document.createElement('output');val.id='out'+k
 row.append(slider,val);$('sliders').append(row)
 slider.oninput=()=>{
  if(!cur()?.img||cur().locked)return
  if(!slider.dataset.edit){mark();slider.dataset.edit='yes'}
  cur()[k]=+slider.value;val.textContent=slider.value+(k==='hue'?'°':'%');liveUpdate()
 }
 slider.onchange=slider.onblur=()=>{if(slider.dataset.edit){delete slider.dataset.edit;changed()}}
 slider.ondblclick=()=>edit(l=>l[k]=def)
}
$('resetFx').onclick=()=>edit(l=>{for(let k in settings)delete l[k]})
for(const b of $('looks').children)b.onclick=()=>edit(l=>{
 const values={Mono:[100,118,0,0],Vivid:[106,115,145,0],Faded:[111,83,72,0]}
 Object.keys(settings).forEach((k,i)=>l[k]=values[b.textContent][i])
})
async function replaceImage(f){
 let l=cur();if(!f||l?.type!=='logo'||l.locked)return
 let url=URL.createObjectURL(f)
 try{
  let im=await image(url),ratio=Math.min(1,2048/Math.max(im.width,im.height))
  if(cur()!==l)return
  let c=raster(Math.max(1,im.width*ratio),Math.max(1,im.height*ratio));c.getContext('2d').drawImage(im,0,0,c.width,c.height)
  edit(a=>{a.img=c;a.name=f.name.replace(/\.[^.]+$/,'');a.h=a.w*c.height/c.width})
 }finally{URL.revokeObjectURL(url)}
}
$('replaceImage').onclick=()=>$('swapFile').click()
$('swapFile').onchange=e=>{replaceImage(e.target.files[0]).catch(fail);e.target.value=''}
function layerActions(row,title,a,n){
 title.title='Double-click to rename'
 row.draggable=true
 row.ondragstart=e=>{e.dataTransfer.setData('application/x-veyra-layer',String(n));e.dataTransfer.effectAllowed='move'}
 row.ondragover=e=>{if(e.dataTransfer.types.includes('application/x-veyra-layer')){e.preventDefault();row.classList.add('dropzone')}}
 row.ondragleave=()=>row.classList.remove('dropzone')
 row.ondrop=e=>{
  row.classList.remove('dropzone')
  const s=e.dataTransfer.getData('application/x-veyra-layer');if(!s)return
  e.preventDefault();e.stopPropagation()
  const j=+s
  if(!Number.isInteger(j)||!layers[j]||j===n||layers[j].locked)return
  mark();multi=[];anchor=null;layers.splice(n,0,layers.splice(j,1)[0]);sel=n;pick('move');changed()
 }
 if(a.mask){let chip=document.createElement('span');chip.textContent=a.maskOff?'Off':'M';chip.className='maskChip';chip.title='Mask';title.prepend(chip)}
}
let lastNameClick=null
function selectLayer(n,ev){
 if(extendSelection(n,ev)){lastNameClick=null;return}
 multi=[];anchor=layers[n]
 let a=layers[n]
 if(ev.target.closest('strong')){
  if(lastNameClick?.layer===a&&performance.now()-lastNameClick.time<500&&!a.locked){
   lastNameClick=null;sel=n;renameCurrent();return
  }
  lastNameClick={layer:a,time:performance.now()}
 }
 sel=n;pick('move')
}
function renameCurrent(){
 if(!cur()||cur().locked)return
 $('newName').value=cur().label||cur().name;$('renameDialog').showModal();$('newName').select()
}
$('renameForm').onsubmit=e=>{e.preventDefault();edit(l=>l.label=$('newName').value.trim());$('renameDialog').close()}
$('mirror').onclick=()=>{mirrorOn=!mirrorOn;$('mirror').classList.toggle('selected',mirrorOn)}
// Reflect the camera ray about the model's local X plane. The second intersection
// supplies the opposite side's actual UV coordinates, even on separate UV islands.
const mirrored=new THREE.Raycaster()
function mirrorPoint(x,y){
 if(!object)return
 const r=gl.domElement.getBoundingClientRect()
 mirrored.setFromCamera({x:(x-r.left)/r.width*2-1,y:1-(y-r.top)/r.height*2},cam)
 let transform=object.group.matrixWorld
 mirrored.ray.applyMatrix4(transform.clone().invert())
 mirrored.ray.origin.x*=-1;mirrored.ray.direction.x*=-1
 mirrored.ray.applyMatrix4(transform)
 let hit=mirrored.intersectObjects(object.group.children)[0]
 if(!hit)return
 return [(hit.uv.x-Math.floor(hit.uv.x))*flat.width,(hit.uv.y-Math.floor(hit.uv.y))*flat.height]
}
function maskCopy(l){
 let m=raster(l.img.width,l.img.height),g=m.getContext('2d')
 if(l.mask)g.drawImage(l.mask,0,0,m.width,m.height)
 else{g.fillStyle='white';g.fillRect(0,0,m.width,m.height)}
 return m
}
function drawMaskThumb(){
 const l=cur();if(!l)return
 const c=$('maskThumb'),g=c.getContext('2d')
 g.fillStyle=l.mask?'black':'white';g.fillRect(0,0,c.width,c.height)
 if(l.mask)g.drawImage(l.mask,0,0,c.width,c.height)
 $('maskState').textContent=l.mask?(l.maskOff?'Disabled':'Enabled'):'Full visibility'
 $('disableMask').disabled=$('resetMask').disabled=!l.mask;$('disableMask').textContent=l.maskOff?'Enable':'Disable'
}
function startMask(pt){
 const l=cur(),[x,y]=local(l,pt)
 if(Math.abs(x)>l.w/2||Math.abs(y)>l.h/2)return false
 mark();l.mask=maskCopy(l);l.maskOff=false
 drag={action:'mask',modified:true,pt};maskStroke(pt);return true
}
function maskStroke(pt,prev){
 let l=cur(),m=l.mask,c=m.getContext('2d')
 const point=p=>{let [x,y]=local(l,p);return [x+l.w/2,(l.flipY?-y:y)+l.h/2]}
 c.save();c.scale(m.width/l.w,m.height/l.h)
 c.globalCompositeOperation=maskReveal?'source-over':'destination-out'
 c.fillStyle=c.strokeStyle='white';c.lineWidth=+$('maskSize').value;c.lineCap='round';c.beginPath()
 if(prev){c.moveTo(...point(prev));c.lineTo(...point(pt));c.stroke()}
 else{c.arc(...point(pt),c.lineWidth/2,0,Math.PI*2);c.fill()}
 c.restore();effectCache.delete(l);drawMaskThumb();liveUpdate()
}
function chooseMask(b){maskReveal=b;$('conceal').classList.toggle('selected',!b);$('reveal').classList.toggle('selected',b)}
$('conceal').onclick=()=>chooseMask(false);$('reveal').onclick=()=>chooseMask(true);chooseMask(false)
$('maskSize').oninput=()=>$('maskPx').textContent=$('maskSize').value+' px'
$('disableMask').onclick=()=>edit(l=>l.maskOff=!l.maskOff)
$('resetMask').onclick=()=>edit(l=>{delete l.mask;delete l.maskOff})
$('invertMask').onclick=()=>edit(l=>{
 const src=maskCopy(l),m=raster(src.width,src.height),g=m.getContext('2d')
 g.fillStyle='#fff';g.fillRect(0,0,m.width,m.height);g.globalCompositeOperation='destination-out';g.drawImage(src,0,0)
 l.mask=m;l.maskOff=false
})
$('tol').oninput=()=>$('tolVal').textContent=$('tol').value
function cutEdge(l,tol){
 const w=l.img.width,h=l.img.height,pixels=l.img.getContext('2d').getImageData(0,0,w,h).data
 const n=w*h,seen=new Uint8Array(n),queue=new Int32Array(n)
 let count=0,start=0
 function seed(i){
  if(seen[i])return
  seen[i]=1;let p=i*4
  if((pixels[p]-pixels[0])**2+(pixels[p+1]-pixels[1])**2+(pixels[p+2]-pixels[2])**2+(pixels[p+3]-pixels[3])**2<=tol*tol)queue[count++]=i
 }
 for(let i=0;i<w;i++){seed(i);seed(i+w*(h-1))}
 for(let i=0;i<h;i++){seed(i*w);seed(i*w+w-1)}
 const mask=maskCopy(l),g=mask.getContext('2d'),out=g.getImageData(0,0,w,h)
 while(start<count){
  let i=queue[start++];out.data[i*4+3]=0
  if(i>=w)seed(i-w);if(i<n-w)seed(i+w);if(i%w)seed(i-1);if(i%w<w-1)seed(i+1)
 }
 if(count===n){toast('No distinct foreground found. Try a lower tolerance.');return}
 g.putImageData(out,0,0);l.mask=mask;l.maskOff=false
}
$('cut').onclick=()=>edit(l=>cutEdge(l,+$('tol').value))
const dbReady=new Promise((resolve,reject)=>{
 const q=indexedDB.open(test?'VeyraStudioTests':'VeyraSnapshots',1)
 q.onupgradeneeded=()=>q.result.createObjectStore('versions',{keyPath:'id'}).createIndex('variant','variant')
 q.onsuccess=()=>resolve(q.result)
 q.onerror=()=>reject(q.error)
})
const versionKey=()=>item.name+'|'+item.variants[variant]
async function versionStore(action,arg){
 let db=await dbReady
 return new Promise((resolve,reject)=>{
  let tx=db.transaction('versions',action==='list'?'readonly':'readwrite'),store=tx.objectStore('versions')
  let req=action==='list'?store.index('variant').getAll(arg):store[action](arg)
  tx.oncomplete=()=>resolve(req.result)
  tx.onabort=()=>reject(tx.error||Error('Could not access snapshots'))
 })
}
async function captureVersion(title){
 const t=raster(220,180),g=t.getContext('2d')
 composite()
 const source=object&&$('stage').clientWidth?gl.domElement:flat
 const k=Math.min(220/source.width,180/source.height)
 g.drawImage(source,(220-source.width*k)/2,(180-source.height*k)/2,source.width*k,source.height*k)
 const snap={id:crypto.randomUUID(),title,variant:versionKey(),time:Date.now(),thumb:t.toDataURL(),layers:serialize(),sel,yaw,pitch,scale,cameraX,cameraY}
 await versionStore('put',snap)
 return snap
}
async function restoreVersion(snap){
 if(versionKey()!==snap.variant)return
 const incoming=await restore(snap.layers)
 if(versionKey()!==snap.variant)return
 mark();layers=incoming;sel=snap.sel;yaw=snap.yaw;pitch=snap.pitch;scale=snap.scale;cameraX=snap.cameraX;cameraY=snap.cameraY
 pick('move');changed()
}
async function gallery(){
 $('versionPreview').hidden=true;const list=await versionStore('list',versionKey())
 let pane=$('gallery');pane.replaceChildren()
 $('versionTitle').textContent=item.name.split('^')[1]+'   /   '+$('variant').selectedOptions[0].text
 $('versionName').placeholder='Version '+(list.length+1)
 if(!list.length){let p=document.createElement('p');p.textContent='Capture a design before trying another look. You can restore it later, even after closing Veyra.';pane.append(p)}
 for(let snap of list.sort((a,b)=>b.time-a.time)){
  let card=document.createElement('div'),img=new Image(),title=document.createElement('strong'),meta=document.createElement('small'),restoreBtn=document.createElement('button'),remove=document.createElement('button'),row=document.createElement('div')
  img.src=snap.thumb;title.textContent=snap.title;meta.textContent=new Date(snap.time).toLocaleString()
  restoreBtn.textContent='Restore';remove.innerHTML=icon('trash-2');remove.title='Delete this snapshot'
  restoreBtn.onclick=async()=>{await restoreVersion(snap);$('versionDialog').close();toast('Snapshot restored · Ctrl Z to undo')}
  remove.onclick=async()=>{
   if(!remove.dataset.sure){remove.textContent='Delete?';remove.dataset.sure='1';return}
   await versionStore('delete',snap.id);await gallery()
  }
  const show=document.createElement('button')
  show.innerHTML=icon('eye');show.title='Preview this version without restoring'
  show.onclick=async()=>{
   if($('versionPreview').hidden===false&&$('versionPreview').dataset.id===snap.id){$('versionPreview').hidden=true;return}
   const alternate=await restore(snap.layers)
   if(!$('versionDialog').open)return
   const c=$('versionCanvas'),ctx=c.getContext('2d')
   const savedLayers=layers
   try{
    layers=alternate;composite()
    c.width=gl.domElement.width;c.height=gl.domElement.height
    ctx.drawImage(gl.domElement,0,0)
   }finally{layers=savedLayers;composite()}
   $('versionPreview').hidden=false;$('versionPreview').dataset.id=snap.id;$('previewName').textContent=snap.title
  }
  row.className='row';row.append(restoreBtn,show,remove);card.append(img,title,meta,row);pane.append(card)
 }
}
$('versions').onclick=async()=>{if(!ready||drag)return;if(!$('stage').clientWidth){$('views').className='split';await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))}spinning=false;$('spinModel').classList.remove('selected');await gallery();$('versionDialog').showModal();$('versionName').focus()}
$('versionForm').onsubmit=async e=>{
 e.preventDefault();let button=$('versionForm').querySelector('button');if(button.disabled)return
 button.disabled=true
 try{await captureVersion($('versionName').value.trim()||$('versionName').placeholder);$('versionName').value='';await gallery()}finally{button.disabled=false}
}
async function testPro(verify,move,at){
 let l=cur(),orig=l.img.toDataURL()
 $('adjustTab').click();$('fxhue').value=110;$('fxhue').oninput();$('fxhue').onchange()
 verify(l.hue===110&&l.img.toDataURL()===orig&&processed(l).toDataURL()!==orig,'adjust')
 $('maskTab').click()
 const b=flat.getBoundingClientRect(),x=b.left+l.x*b.width/flat.width,y=b.top+l.y*b.height/flat.height
 move(flat,x,y,1,1)
 verify(l.mask&&l.type==='text'&&l.img.toDataURL()===orig,'mask')
 const alpha=()=>cur().mask.getContext('2d').getImageData(cur().mask.width/2,cur().mask.height/2,1,1).data[3]
 verify(alpha()===0,'conceal')
 $('reveal').click();move(flat,x,y,1,1);verify(alpha()===255,'reveal')
 $('undo').click();verify(alpha()===0,'mask undo')
 const snap=await captureVersion('checkpoint')
 await $('versions').onclick()
 await $('gallery').querySelector('.row button:nth-child(2)').onclick()
 if($('versionPreview').hidden||!$('versionCanvas').width)throw Error('preview')
 $('versionDialog').close()

 $('remove').click();verify(!layers.length,'removed')
 let records=await versionStore('list',versionKey())
 await restoreVersion(records.find(a=>a.id===snap.id))
 verify(alpha()===0&&cur().hue===110&&cur().img.toDataURL()===orig,'restore')
 await versionStore('delete',snap.id)
 await save();let saved=await api('texture',{i:item.i,v:0});let read=await restore(JSON.parse(saved.layers));verify(!!read[0].mask,'mask persistence')
 let solid=raster(50,50),ctx=solid.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,50,50);ctx.fillStyle='red';ctx.fillRect(10,10,30,30);ctx.fillStyle='white';ctx.fillRect(20,20,10,10)
 let sample={img:solid};cutEdge(sample,10);let g=sample.mask.getContext('2d')
 verify(g.getImageData(0,0,1,1).data[3]===0&&g.getImageData(22,22,1,1).data[3]===255,'edge background removal')
 $('maskTab').click();$('resetMask').click();$('adjustTab').click();$('resetFx').click();pick('move')
 let r=gl.domElement.getBoundingClientRect()
 let twin=mirrorPoint(r.left+r.width*.43,r.top+r.height*.46)
 verify(twin&&twin.every(isFinite),'3D mirror')
 $('mirror').click();pick('brush');move(flat,b.left+b.width*.25,b.top+b.height*.25,1,1)
 verify(cur().w>flat.width*.48,'2D mirror')
 $('remove').click();pick('move');$('mirror').click()
 const raw=flat.toDataURL();add({...layer('tint','Fabric tint',null,flat.width,flat.height,0,0),color:'#ca3831',fabric:true})
 verify(raw!==flat.toDataURL(),'fabric change')
 $('remove').click();verify(flat.toDataURL()===raw,'fabric revert')
 await api('test',{s:'MASK / RESTORE / FX / CUTOUT / MIRROR / FABRIC OK'})
 await save();$('toast').hidden=true
}
$('closePreview').onclick=()=>$('versionPreview').hidden=true
let compareCopy
$('holdCurrent').onpointerdown=e=>{
 const c=$('versionCanvas')
 compareCopy=raster(c.width,c.height);compareCopy.getContext('2d').drawImage(c,0,0)
 e.currentTarget.setPointerCapture(e.pointerId)
 let g=c.getContext('2d');g.clearRect(0,0,c.width,c.height);g.drawImage(gl.domElement,0,0,c.width,c.height)
}
$('holdCurrent').onlostpointercapture=()=>{
 if(!compareCopy)return
 const c=$('versionCanvas'),g=c.getContext('2d')
 g.clearRect(0,0,c.width,c.height);g.drawImage(compareCopy,0,0);compareCopy=null
}
$('multiplyTint').onclick=()=>edit(l=>l.fabric=false)
$('fabricTint').onclick=()=>edit(l=>l.fabric=true)
let fabricCache
function fabric(hex){
 if(!fabricCache||fabricCache.source!==base){
  const c=raster(base.width,base.height),g=c.getContext('2d',{willReadFrequently:true})
  g.drawImage(base,0,0)
  const im=g.getImageData(0,0,c.width,c.height),p=im.data,hist=new Uint32Array(256),lum=new Uint8Array(p.length/4)
  let count=0
  for(let i=0;i<lum.length;i++){
   let j=i*4,y=(p[j]*54+p[j+1]*183+p[j+2]*19)>>8
   lum[i]=y
   if(p[j+3]>16&&y>2){hist[y]++;count++}
  }
  let median=0,sum=0
  while(median<255&&(sum+=hist[median])<count*.5)median++
  fabricCache={source:base,c,g,im,lum,median:Math.max(median,12)}
 }
 const a=fabricCache
 if(a.hex===hex)return a.c
 const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)),table=new Uint8ClampedArray(256*3)
 for(let y=0;y<256;y++){
  const diff=(y-a.median)/Math.max(32,a.median)
  for(let j=0;j<3;j++)table[y*3+j]=rgb[j]*(1+Math.min(0,diff)*.93)+(255-rgb[j])*Math.min(.85,Math.max(0,diff)*.65)
 }
 let d=a.im.data
 for(let i=0;i<a.lum.length;i++){
  const k=a.lum[i]*3,j=i*4
  d[j]=table[k];d[j+1]=table[k+1];d[j+2]=table[k+2];d[j+3]=255
 }
 a.g.putImageData(a.im,0,0);a.hex=hex;return a.c
}
start()
