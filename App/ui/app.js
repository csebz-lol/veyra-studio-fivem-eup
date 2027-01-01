let panel='design',maskReveal=false,mirrorOn=false
const icon=k=>icons[k]||''
document.querySelectorAll('[data-ic]').forEach(x=>x.insertAdjacentHTML('afterbegin',icon(x.dataset.ic)))
let layers=[],sel=-1,stamp=0,onlyFav=false,favs=new Set(JSON.parse(localStorage.favorites||'[]'))
const cur=()=>layers[sel]
const $=id=>document.getElementById(id),test=location.search==='?test',pending=new Map()
let seq=0,items=[],item,variant=0,page=0,rev=0,ready=false,loading=false,dirty=false,delay,notice
const api=(cmd,data={})=>new Promise((resolve,reject)=>{let id=++seq;pending.set(id,{resolve,reject});chrome.webview.postMessage({id,cmd,...data})})
chrome.webview.addEventListener('message',({data:{id,value,error}})=>{let p=pending.get(id);if(!p)return;pending.delete(id);error?p.reject(Error(error)):p.resolve(value)})
function toast(s){$('toast').hidden=false;$('toast').textContent=s;clearTimeout(notice);notice=setTimeout(()=>$('toast').hidden=true,3600)}
function fail(e){toast(e.message||e);if(test)api('test',{s:String(e.stack||e)})}
window.onerror=(msg,url,line)=>fail(msg+' '+line)
window.onunhandledrejection=e=>fail(e.reason)
const names={jbib:'Tops',lowr:'Pants',feet:'Shoes',uppr:'Arms',accs:'Undershirts',hand:'Bags',task:'Vests',teef:'Accessories',berd:'Masks',decl:'Decals',hair:'Hair',head:'Heads',p_head:'Hats',p_eyes:'Glasses',p_ears:'Earrings',p_lwrist:'Watches',p_rwrist:'Bracelets',p_misc:'Props'}
for(let [k,n] of Object.entries(names))$('kind').add(new Option(n,k))
$('kind').add(new Option('All types',''))
const canvas=()=>document.createElement('canvas'),flat=$('flat'),wire=$('wire'),paint=canvas(),ctx=paint.getContext('2d',{willReadFrequently:true}),out=flat.getContext('2d'),image=async s=>{let i=new Image;i.src=s;await i.decode();return i}
let base,parts=[],undo=[],redo=[],zoom=1,panX=0,panY=0,tool='move',logo,drag,mode='draw',yaw=0,pitch=0,scale=1
const ray=new THREE.Raycaster(),scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(29,1,.01,100),gl=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true})
gl.setPixelRatio(Math.min(1.6,devicePixelRatio));$('stage').append(gl.domElement)
function lights(s){s.add(new THREE.HemisphereLight(0xfffaff,0xdedffb,1.8));let key=new THREE.DirectionalLight(0xfff8ea,2.1);key.position.set(3,5,4);s.add(key);let back=new THREE.DirectionalLight(0xe4ddff,1.2);back.position.set(-3,2,-4);s.add(back)}
lights(scene)
const thumbGL=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});thumbGL.setSize(230,205)
function model(data,img){
 let group=new THREE.Group(),tex=new THREE.CanvasTexture(img);tex.flipY=false;tex.colorSpace=THREE.SRGBColorSpace;tex.wrapS=tex.wrapT=THREE.RepeatWrapping
 let mat=new THREE.MeshStandardMaterial({map:tex,side:THREE.DoubleSide,roughness:.88,alphaTest:.14})
 for(let p of data){let g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p.pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(p.uv,2));g.setIndex(p.idx);g.computeVertexNormals();group.add(new THREE.Mesh(g,mat))}
 let box=new THREE.Box3().setFromObject(group),center=box.getCenter(new THREE.Vector3),size=box.getSize(new THREE.Vector3)
 for(let m of group.children)m.position.sub(center)
 return {group,size,tex,dispose(){group.children.forEach(m=>m.geometry.dispose());tex.dispose();mat.dispose()}}
}
function render(s,c,r,object,a,b,factor){
 if(!object)return
 let {group,size}=object
 group.rotation.set(b,a,0,'YXZ')
 c.aspect=r.domElement.width/r.domElement.height;c.position.z=(Math.max(size.x/c.aspect,size.y)*2.22+size.z*.49)/factor;c.updateProjectionMatrix();r.render(s,c)
}
let object
let cameraX=0,cameraY=0,spacePan=false,placing=false,spinning=false,snapEnabled=true,stash=null,comparison=false
function view(){if(!$('stage').clientWidth)return;let w=gl.domElement.width,h=gl.domElement.height
 cam.setViewOffset(w,h,-cameraX*w,-cameraY*h,w,h);render(scene,cam,gl,object,yaw,pitch,scale)}
new ResizeObserver(()=>fit()).observe($('surface'))
function fit(){
 let el=$('surface'),w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;let ratio=Math.min((w-48)/flat.width,(h-135)/flat.height)*zoom
 let a=flat.width*ratio,b=flat.height*ratio
 Object.assign($('canvasBox').style,{left:((w-a)/2+panX)+'px',top:((h-b)/2+panY)+'px',width:a+'px',height:b+'px'})
 $('fit').textContent=Math.round(zoom*100)+'%';outline()
}
new ResizeObserver(()=>{if(!$('stage').clientWidth)return;gl.setSize($('stage').clientWidth,$('stage').clientHeight);view();fit()}).observe($('stage'))
function guides(){
 let c=wire.getContext('2d');c.clearRect(0,0,wire.width,wire.height);c.lineWidth=.6;c.strokeStyle='#a1ff50b0';c.beginPath()
 for(let {uv,idx} of parts)for(let i=0;i<idx.length;i+=3){for(let j=0;j<3;j++){let v=idx[i+j]*2;c[j?'lineTo':'moveTo'](uv[v]*wire.width,uv[v+1]*wire.height)}c.closePath()}c.stroke()
}
const cache=new Map()
async function thumbs(list,n){
 for(let [it,im] of list){
  if(n!==rev)return
  try{
   if(!cache.has(it.i)){
    let data=await api('mesh',{i:it.i,v:0});if(n!==rev)return
    let img=await image(await api('thumb',{i:it.i,v:0}))
    let ob=model(data,img),s=new THREE.Scene();lights(s);s.add(ob.group)
    render(s,new THREE.PerspectiveCamera(29,1,.01,100),thumbGL,ob,-.23,.08,1.02)
    cache.set(it.i,thumbGL.domElement.toDataURL('image/webp',.86));ob.dispose()
    if(cache.size>240)cache.delete(cache.keys().next().value)
   }
   im.src=cache.get(it.i)
  }catch{im.alt='No preview'}
 }
}
function filtered(){
 let q=$('search').value.toLowerCase().trim(),k=$('kind').value,g=$('gender').value,p=$('pack').value
 return items.filter(a=>(!onlyFav||favs.has(a.name))&&(!k||a.kind===k)&&(g==='All'||g===a.gender)&&(!p||a.source===p)&&[a.name,a.source,names[a.kind]].join(' ').toLowerCase().includes(q))
}
function pageView(reset=true){
 if(reset)page=0
 let rows=filtered(),max=Math.max(1,Math.ceil(rows.length/12));page=Math.min(max-1,Math.max(page,0))
 $('count').textContent=rows.length;$('pn').textContent=(page+1)+' / '+max;$('prev').disabled=!page;$('next').disabled=page===max-1
 let list=rows.slice(page*12,page*12+12),key=list.map(a=>a.i).join(',')
 if($('items').dataset.list===key)return
 let cards=[];$('items').dataset.list=key;$('items').replaceChildren();$('items').scrollTop=0
 for(let a of list){
  let btn=document.createElement('button');btn.className='tile'+(a===item?' active':'');btn.dataset.i=a.i;btn.title=a.name+' · '+a.source
  btn.innerHTML='<img><b></b><small></small>';btn.querySelector('b').textContent=a.name.split('^')[1];btn.querySelector('small').textContent=a.source+' · '+a.variants.length
  let star=document.createElement('span');star.className='star'+(favs.has(a.name)?' liked':'');star.innerHTML=icon('heart');star.title='Favorite';star.onclick=e=>{e.stopPropagation();if(favs.has(a.name))favs.delete(a.name);else favs.add(a.name);star.classList.toggle('liked',favs.has(a.name));localStorage.favorites=JSON.stringify([...favs]);if(onlyFav)pageView()};btn.append(star)
  btn.onclick=()=>load(a,0);$('items').append(btn);cards.push([a,btn.firstChild])
 }
 if(!list.length)$('items').textContent='No matches'
 thumbs(cards,++rev)
}
for(let id of ['kind','pack','search','gender'])$(id).oninput=()=>pageView()
$('prev').onclick=()=>{page--;pageView(false)};$('next').onclick=()=>{page++;pageView(false)}
$('variant').onchange=()=>load(item,$('variant').selectedIndex)
async function load(a,v){
 if(!a||loading||drag)return
 panel='design'
 cameraX=cameraY=0;spinning=placing=false;$('spinModel').classList.remove('selected')
 loading=true;$('variant').disabled=true
 try{
  if(dirty)await save()
  ready=false;item=a;variant=v;drag=null
  $('variant').replaceChildren();a.variants.forEach((s,j)=>$('variant').add(new Option('Texture '+(s.match(/_diff_\d+_(\w)/)?.[1]?.toUpperCase()||j+1),j)));$('variant').selectedIndex=v
  document.querySelectorAll('.tile').forEach(el=>el.classList.toggle('active',+el.dataset.i===a.i))
  $('wait').hidden=false;$('wait').textContent='Loading '+a.name.split('^')[1]+'…'
  $('current').textContent=a.gender+'  /  '+names[a.kind]+'  /  '+a.name.split('^')[1]
  let o={i:a.i,v},result=await api('texture',o);base=await image(result.baseImage)
  if(object){scene.remove(object.group);object.dispose();object=null}
  for(let c of [paint,flat,wire]){c.width=base.width;c.height=base.height}
  layers=[]
  if(result.layers&&!test)layers=await restore(JSON.parse(result.layers))
  else if(result.paint&&!test){
   ctx.drawImage(await image(result.paint),0,0)
   let old=crop(paint);if(old)layers.push(old)
  }
  sel=layers.length-1
  $('dims').textContent=flat.width+' × '+flat.height+(hd()>1?'  ·  Exports '+flat.width*hd()+' × '+flat.height*hd():'')
  undo=[];redo=[];zoom=scale=1;panX=panY=pitch=yaw=0;fit();composite()
  $('saved').textContent=(result.paint||result.layers)?'Saved locally':'Original texture'
  try{live.hidden=false;parts=await api('mesh',o);setupPreview();object=model(parts,live);object.tex.anisotropy=gl.capabilities.getMaxAnisotropy();scene.add(object.group);composite();guides();$('badge').textContent='3D'}catch(e){parts=[];live.hidden=true;$('badge').textContent='3D unavailable';fail(e)}
  ready=true;$('wait').hidden=true;pick('move');if(cur()&&cur().x<flat.width/2&&item.kind==='jbib')$('back').click()
 }catch(e){$('wait').textContent=e.message;fail(e)}finally{loading=false;$('variant').disabled=false}
}
window.saveBeforeExit=()=>{if(!dirty)return false;window.savedBeforeExit=false;save().then(()=>window.savedBeforeExit=true).catch(fail);return true}
async function save(){
 if(!ready)return
 if(drag){clearTimeout(delay);delay=setTimeout(()=>save().catch(fail),400);return}
 clearTimeout(delay);let s=++stamp
 await api('save',{i:item.i,v:variant,layers:serialize()})
 if(s===stamp){dirty=false;$('saved').textContent='Saved locally'}
}
$('save').onclick=()=>save().catch(fail)
let server=null
const how=()=>document.querySelector('[name=how]:checked').value
const exportNames=JSON.parse(localStorage.exportNames||'{}')
function slotLetter(i){return (item.variants[i].match(/_diff_\d+_(\w)/)?.[1]||String.fromCharCode(97+i)).toLowerCase()}
// Logos drawn from fewer pixels than the export gives them will look soft in game.
function softArtwork(){const k=hd();return layers.filter(l=>l.visible&&l.type==='logo'&&l.img.width<l.w*k*.75)}
function exportState(){
 const addon=how()==='addon',i=$('slot').selectedIndex,taken=server?.used.find(u=>u.letter===slotLetter(i)),notes=[]
 const eup=$('eupTarget').checked
 $('eupHint').textContent=eup?'Uses data/ and stream/ inside eup-stream. Only ensure eup-stream.':'Exports a separate FiveM resource.'
 $('exportInstall').textContent=eup?'Install to eup-stream':'Install to server'
 $('eupImport').hidden=!server?.eup
 $('slotRow').hidden=addon
 $('serverState').textContent=server?.root?'Server: '+server.root:'Check your server for clashes'
 $('serverState').title=server?.root||''
 $('serverPick').textContent=server?.root?'Change':'Choose server'
 $('exportInstall').disabled=!server?.root
 let clash=false
 if(!addon&&taken){clash=true;notes.push('Texture '+slotLetter(i).toUpperCase()+' is already used by '+taken.where+'. The two would clash. Pick a free slot.')}
 if(!addon&&$('withModel').checked&&server?.model){clash=true;notes.push('This clothing model is already on your server in '+server.model+'.')}
 const soft=softArtwork();if(soft.length){clash=true;notes.push('"'+(soft[0].label||soft[0].name)+'" is a small image and may look soft. Use a bigger one if you can.')}
 if(!notes.length)notes.push(addon?'In game, look near the end of the '+names[item.kind].toLowerCase()+' list.':'In game, pick texture '+i+' of this item. Counting starts at 0.')
 $('exportNote').textContent=notes.join('\n');$('exportNote').classList.toggle('warn',clash)
}
async function serverCheck(){
 const target=item;$('serverState').textContent='Checking your server…'
 const result=await api('check',{i:target.i,v:variant});if(item!==target)return
 server=result
 $('eupTarget').checked=!!result.eup && !test && localStorage.veyraShared!=='off'
 $('eupTarget').disabled=!result.eup
 ;[...$('slot').options].forEach((o,i)=>{const u=server.used.find(u=>u.letter===slotLetter(i));o.textContent='Texture '+slotLetter(i).toUpperCase()+(u?'  ·  used by '+u.where:server.root?'  ·  free':'')})
 // Start on the design's own slot, or the first free one when that would clash.
 const taken=i=>server.used.some(u=>u.letter===slotLetter(i))
 if(taken($('slot').selectedIndex)){const free=item.variants.findIndex((_,i)=>!taken(i));if(free>=0)$('slot').selectedIndex=free}
 exportState()
}
async function openExport(){
 if(!ready||drag)return
 composite();server=null
 const prop=item.kind.startsWith('p_')
 $('exportKinds').querySelector('[value=addon]').disabled=prop
 $('exportKinds').querySelector(prop?'[value=zip]':'[value=addon]').checked=true
 $('slot').replaceChildren(...item.variants.map((_,i)=>new Option('Texture '+slotLetter(i).toUpperCase(),i)));$('slot').selectedIndex=variant
 $('resName').value=exportNames[item.name]||'veyra_'+names[item.kind].toLowerCase()
 exportState();$('exports').showModal();await serverCheck()
}
$('export').onclick=()=>openExport().catch(fail)
$('exportKinds').onchange=$('slot').onchange=$('withModel').onchange=exportState
$('resName').oninput=()=>{$('resName').value=$('resName').value.toLowerCase().replace(/[\s-]+/g,'_').replace(/[^a-z0-9_]/g,'')}
$('serverPick').onclick=async()=>{try{if(await api('server'))await serverCheck()}catch(e){fail(e);exportState()}}
$('eupTarget').onchange=()=>{localStorage.veyraShared=$('eupTarget').checked?'on':'off';exportState()}
async function addExisting(folder){
 const note=$('exportNote')
 try{
  const path=await api('importEup',{folder})
  if(path){await serverCheck();note.classList.remove('warn');note.textContent='Clothing installed in '+path+'\nRestart eup-stream and reconnect.'}
 }catch(e){note.textContent=e.message;note.classList.add('warn')}
}
$('eupZip').onclick=()=>addExisting(false)
$('eupFolder').onclick=()=>addExisting(true)
async function exportResource(install){
 const eup=$('eupTarget').checked && !!server?.eup

 const name=$('resName').value
 if(!/^[a-z][a-z0-9_]{2,23}$/.test(name)){$('exportNote').textContent='Give it a name with 3 to 24 letters, numbers or underscores. Start with a letter.';$('exportNote').classList.add('warn');$('resName').focus();return}
 const mode=how()==='addon'?'addon':$('withModel').checked?'zip':'texture',slot=$('slot').selectedIndex
 for(const b of ['exportZip','exportInstall'])$(b).disabled=true
 $('exportNote').classList.remove('warn');$('exportNote').textContent='Exporting…'
 try{
  const result=await api('export',{mode,i:item.i,v:variant,slot,name,install,eup,png:exportImage().toDataURL()})
  if(!result)return exportState()
  exportNames[item.name]=name;localStorage.exportNames=JSON.stringify(exportNames)
  $('exportNote').textContent=(install?'Installed in '+result:'Saved '+result)+(eup?'\n'+(install?'':'Merge resources with the selected server. ')+'Keep ensure eup-stream. Restart the server and reconnect.':'\nAdd this to server.cfg after your other clothing packs, then restart the server and FiveM:\nensure '+name)
  return result
 }catch(e){$('exportNote').textContent=e.message;$('exportNote').classList.add('warn');if(test)throw e}
 finally{$('exportZip').disabled=false;$('exportInstall').disabled=!server?.root}
}
$('exportZip').onclick=()=>exportResource(false);$('exportInstall').onclick=()=>exportResource(true)
for(let b of document.querySelectorAll('[data-mode]'))b.onclick=async()=>{$('exports').close();try{let result=await api('export',{mode:b.dataset.mode,i:item.i,v:variant,png:exportImage().toDataURL()});if(result)toast('Saved '+result)}catch(e){fail(e)}}
$('folder').onclick=async()=>{if(dirty)await save();await api('folder')}
function zoomBy(f){zoom=Math.min(8,Math.max(.5,zoom*f));fit()}
$('in').onclick=()=>zoomBy(1.25);$('out').onclick=()=>zoomBy(.8);$('fit').onclick=()=>{panX=panY=0;zoom=1;fit()}
$('surface').onwheel=e=>{e.preventDefault();zoomBy(e.deltaY<0?1.12:1/1.12)}
$('uv').onclick=()=>wire.style.display=$('uv').classList.toggle('selected')?'block':'none'
$('stage').onwheel=e=>{scale=Math.min(4,Math.max(.6,scale*(e.deltaY<0?1.1:1/1.1)));view()}
$('front').onclick=()=>{pitch=yaw=0;scale=1;view()};$('back').onclick=()=>{yaw=Math.PI;pitch=0;scale=1;view()}
function locate(e,is3){
 let r=(is3?gl.domElement:flat).getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height
 if(is3){
  if(!object)return
  ray.setFromCamera({x:x*2-1,y:1-y*2},cam)
  let hit=ray.intersectObjects(object.group.children)[0];if(!hit)return
  x=hit.uv.x-Math.floor(hit.uv.x);y=hit.uv.y-Math.floor(hit.uv.y)
 }
 return [x*flat.width,y*flat.height]
}
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const rad=a=>a*Math.PI/180
// GTA's textures are often only 512 px. Artwork keeps the source coordinates but is drawn larger for export.
const hd=()=>Math.max(1,Math.floor(2048/Math.max(flat.width,flat.height)))
function exportImage(){
 const k=hd(),c=raster(flat.width*k,flat.height*k),g=c.getContext('2d')
 g.scale(k,k);renderArtwork(g);return c
}
const raster=(w,h)=>{let c=canvas();c.width=w;c.height=h;return c}
function crop(c,k=1){
 let w=c.width,h=c.height,d=c.getContext('2d').getImageData(0,0,w,h).data
 let x1=w,y1=h,x2=-1,y2=-1
 for(let j=3;j<d.length;j+=4)if(d[j]){let n=j>>2,x=n%w,y=Math.floor(n/w);x1=Math.min(x,x1);x2=Math.max(x,x2);y1=Math.min(y,y1);y2=Math.max(y,y2)}
 if(x2<0)return null
 let img=raster(x2-x1+1,y2-y1+1);img.getContext('2d').drawImage(c,-x1,-y1)
 return layer('paint','Artwork',img,img.width/k,img.height/k,(x1+img.width/2)/k,(y1+img.height/2)/k)
}
function layer(type,name,img,w,h,x,y){return {type,name,img,w,h,x,y,angle:0,flip:false,alpha:1,visible:true}}
// Committed raster layers are immutable. Reuse their encoding on transform-only saves.
const encodedImages=new WeakMap()
function serialize(){return layers.map(({img,mask,...o})=>{
 if(img&&!encodedImages.has(img))encodedImages.set(img,img.toDataURL())
 if(mask&&!encodedImages.has(mask))encodedImages.set(mask,mask.toDataURL())
 return {...o,maskSrc:mask?encodedImages.get(mask):undefined,src:img?encodedImages.get(img):undefined}
})}
async function restore(list){return Promise.all(list.map(async({src,maskSrc,...o})=>{
 delete o.mask;delete o.img
 if(maskSrc){
  if(typeof maskSrc!=='string'||!maskSrc.startsWith('data:image/png;base64,'))throw Error('Invalid layer mask')
  let im=await image(maskSrc);o.mask=raster(im.width,im.height);o.mask.getContext('2d').drawImage(im,0,0)
 }
 if(src){let im=await image(src);o.img=raster(im.width,im.height);o.img.getContext('2d').drawImage(im,0,0)}
 return o
}))}
function renderLayer(c,l){
 if(!l.visible)return
 c.save();c.globalAlpha=l.alpha
 if(l.blend)c.globalCompositeOperation=l.blend
 if(l.shadow){c.shadowColor='#080a15b8';let sz=Math.max(1,l.h*.045*c.getTransform().a);c.shadowBlur=sz;c.shadowOffsetX=sz*.6;c.shadowOffsetY=sz}
 if(l.type==='tint'){
  if(l.fabric){c.globalCompositeOperation='source-atop';c.drawImage(fabric(l.color),0,0)}
  else{c.globalCompositeOperation='multiply';c.fillStyle=l.color;c.fillRect(0,0,flat.width,flat.height)}
 }
 else{c.translate(l.x,l.y);c.rotate(rad(l.angle));if(l.flip)c.scale(-1,1);if(l.flipY)c.scale(1,-1);c.drawImage(processed(l),-l.w/2,-l.h/2,l.w,l.h)}
 c.restore()
}
// Keep GPU texture dimensions constant for the lifetime of each garment.
const live=$('sharp'),liveCtx=live.getContext('2d')
let pendingFrame=0
function setupPreview(){
 const k=Math.min(hd(),2048/Math.max(flat.width,flat.height))
 live.width=Math.max(1,Math.round(flat.width*k))
 live.height=Math.max(1,Math.round(flat.height*k))
 liveCtx.setTransform(live.width/flat.width,0,0,live.height/flat.height,0,0)
}
function renderArtwork(c,original=false){
 c.imageSmoothingQuality='high';c.clearRect(0,0,flat.width,flat.height);c.drawImage(base,0,0)
 if(!original)for(let l of layers)renderLayer(c,l)
}
function composite(){
 if(pendingFrame){cancelAnimationFrame(pendingFrame);pendingFrame=0}
 if(!base)return
 renderArtwork(out)
 if(object){
  renderArtwork(liveCtx,comparison)
  object.tex.needsUpdate=true
  view()
 }
 outline()
}
function liveUpdate(){
 if(!pendingFrame)pendingFrame=requestAnimationFrame(()=>{pendingFrame=0;composite()})
}
function outline(){
 let set=selectedArt(),l=set?boundsOf(set):cur(),box=$('box')
 box.hidden=panel==='mask'||!l||l.locked||(!set&&!l.visible)||tool!=='move'||l.type==='tint'
 if(box.hidden)return
 Object.assign(box.style,{width:l.w/flat.width*100+'%',height:l.h/flat.height*100+'%',left:(l.x-l.w/2)/flat.width*100+'%',top:(l.y-l.h/2)/flat.height*100+'%',transform:'rotate('+l.angle+'deg)'})
}
function snapshot(s){s.push({sel,selection:selectedArt()?.map(l=>layers.indexOf(l)),layers:layers.map(l=>({...l}))});if(s.length>40)s.shift()}
function mark(){snapshot(undo);redo=[]}
function changed(){
 stamp++;dirty=true;composite();ui();$('saved').textContent='Saving…'
 clearTimeout(delay);if(!test)delay=setTimeout(()=>save().catch(fail),600)
}
function historyMove(from,to){if(!ready||!from.length||drag)return;snapshot(to);let a=from.pop();layers=a.layers;sel=a.sel;multi=(a.selection||[]).map(i=>layers[i]);anchor=cur();placing=false;panel='design';if(multi.length)pick('move');changed()}
$('undo').onclick=()=>historyMove(undo,redo);$('redo').onclick=()=>historyMove(redo,undo)
function add(l){
 if(!ready)return
 mark();if(l.type==='tint'){layers.unshift(l);sel=0}else sel=layers.push(l)-1
 anchor=l;pick('move');changed()
}
function edit(f){if(!cur())return;if(cur().locked)return toast('Unlock this layer to edit it');mark();f(cur());changed()}
function deleteLayer(index){
 if(!ready||drag||loading)return
 if(document.activeElement===$('word'))$('word').blur()
 let l=layers[index]
 if(!l)return toast('Select an artwork layer first.')
 if(l.locked)return toast('Unlock this layer to delete it.')
 mark();multi=[];anchor=null;layers.splice(index,1)
 if(sel>index)sel--;else if(sel===index)sel=Math.min(index,layers.length-1)
 placing=false;changed();toast('Layer deleted · Ctrl Z to undo')
}
$('remove').onclick=$('remove3').onclick=removeSelected
$('clearDesign').onclick=()=>{if(ready&&!drag&&layers.length)$('clearDialog').showModal()}
$('clearConfirm').onclick=()=>{
 $('clearDialog').close()
 if(!ready||drag||!layers.length)return
 mark();layers=layers.filter(l=>l.locked);sel=-1;placing=false;changed()
 toast('Unlocked artwork cleared · Ctrl Z to undo')
}
$('trashFile').onclick=async()=>{
 if(!ready||drag)return
 const result=await api('trashProject')
 if(result)toast('Moved '+result+' to the Recycle Bin')
}
$('copy').onclick=()=>{if(selectedArt())return duplicateSet(multi);if(cur())add({...cur(),locked:false,x:cur().x+12,y:cur().y+12,name:cur().type==='text'?cur().name:cur().name+' copy'})}
function shift(n){if(layers[sel+n])edit(l=>{layers.splice(sel,1);sel+=n;layers.splice(sel,0,l)})}
$('up').onclick=()=>shift(1);$('down').onclick=()=>shift(-1)
$('new').onclick=()=>{sel=-1;pick('brush')}
$('flip').onclick=()=>edit(l=>l.flip=!l.flip)
$('center').onclick=()=>edit(l=>{[l.x,l.y]=placement()})
function fields(){
 let l=cur();if(!l)return
 for(let [key,k] of Object.entries({posX:'x',posY:'y',width:'w',height:'h',angle:'angle'}))$(key).value=Math.round(l[k])
}
for(let [key,k] of Object.entries({posX:'x',posY:'y',width:'w',height:'h',angle:'angle'})){
 const field=$(key)
 field.oninput=()=>{
  const l=cur(),v=field.valueAsNumber
  if(!l||l.locked||!Number.isFinite(v))return
  if(!field.dataset.edit){mark();field.dataset.edit='1'}
  if(k==='w'||k==='h')resize(l,clamp(v,2,8192)/l[k]);else l[k]=v
  liveUpdate()
 }
 field.onchange=field.onblur=()=>{if(field.dataset.edit){delete field.dataset.edit;changed()}}
}
function resize(l,f){f=clamp(f,2/Math.max(l.w,l.h),8192/Math.max(l.w,l.h));l.w*=f;l.h*=f}
const hints={move:'Drag artwork • Right-drag to orbit • Middle-drag to pan',brush:'Draw on the texture or garment • Right-drag to rotate',erase:'Erase the selected layer • Undo with Ctrl Z'}
let brushColor='#18365a',brushAlpha=1
function setColor(c){$('color').value=c;$('hex').value=c.toUpperCase()}
function ui(){
 let l=cur(),move=tool==='move',txt=move&&l?.type==='text'
 $('empty').hidden=!move||!!l;$('edit').hidden=move&&!l
 $('toolName').textContent=move?(l?.type==='tint'?'Fabric tint':txt?'Text':'Transform'):tool==='brush'?'Brush':'Eraser'
 $('textControls').hidden=!txt;$('transform').hidden=!move||!l||l.type==='tint'
 $('colors').hidden=move?!txt&&l?.type!=='tint'&&l?.type!=='shape':tool==='erase'
 $('sizeControl').hidden=move
 $('opacity').value=100*(move&&l?l.alpha:brushAlpha);$('opVal').textContent=$('opacity').value+'%'
 extraUI(l,txt,move);if(txt){$('word').value=l.name;$('font').value=l.font}
 setColor(move&&l?.color?l.color:brushColor);fields()
 $('hint').textContent=move&&!l?'Add a logo or text • Drop an image here to get started':hints[tool]
 $('undo').disabled=!undo.length;$('redo').disabled=!redo.length
 $('up').disabled=!l||sel===layers.length-1;$('down').disabled=sel<=0
 $('copy').disabled=!l
 $('remove').disabled=$('remove3').disabled=!l||!!l.locked
 $('clearDesign').disabled=!layers.some(a=>!a.locked)
 $('num').textContent=layers.length+1
 proUI(l,move);selectionUI();let list=$('layers');list.replaceChildren()
 for(let n=layers.length-1;n>=-1;n--){
  let a=layers[n],row=document.createElement('div')
  row.className='layer'+(a&&(n===sel||multi.includes(a))?' active':'')
  let sample=document.createElement('span');sample.className='sample';sample.dataset.ic=''
  if(a?.type==='tint')sample.style.background=a.color
  else {let mini=raster(72,72),src=a?(a.img?processed(a):null):base;if(src){let k=66/Math.max(src.width,src.height);mini.getContext('2d').drawImage(src,(72-src.width*k)/2,(72-src.height*k)/2,src.width*k,src.height*k)}mini.style.width='36px';sample.append(mini)}
  let title=document.createElement('strong');title.textContent=a?(a.locked?'🔒 ':'')+(a.label||a.name):'Original texture'
  let sub=document.createElement('small');sub.textContent=a?Math.round(a.alpha*100)+'%  ·  '+({text:'Text',paint:'Artwork',logo:'Image',shape:'Shape',tint:'Tint'})[a.type]:'Locked'
  title.append(sub);let space=document.createElement('div');space.className='grow'
  let btn=document.createElement('button');btn.innerHTML=icon(!a?'lock':a.visible?'eye':'eye-off')
  row.append(sample,title,space,btn);list.append(row)
  if(a){
   layerActions(row,title,a,n)
   let del=document.createElement('button')
   del.innerHTML=icon('trash-2');del.className='deleteLayer';del.disabled=!!a.locked
   del.title=a.locked?'Unlock before deleting':'Delete '+a.name
   del.setAttribute('aria-label',del.title)
   del.onpointerdown=e=>{e.preventDefault();e.stopPropagation()}
   del.onclick=e=>{e.stopPropagation();deleteLayer(n)}
   row.append(del)
   row.onclick=e=>selectLayer(n,e)
   btn.onclick=e=>{e.stopPropagation();mark();a.visible=!a.visible;changed()}
  }else btn.disabled=true
 }
 outline()
}
function pick(t){
 if(t!=='move'){multi=[];anchor=null}
 panel='design';
 tool=t;document.querySelectorAll('[data-tool]').forEach(b=>b.classList.toggle('selected',b.dataset.tool===t))
 flat.style.cursor=t==='move'?'move':'crosshair';$('draw').click();ui()
}
for(let id of ['rotate','draw','hand'])$(id).onclick=()=>{mode=id;placing=false;$('place').classList.remove('selected');for(let k of ['rotate','draw','hand'])$(k).classList.toggle('selected',k===mode);$('stage').style.cursor=id==='draw'?(tool==='move'?'move':'crosshair'):'grab'}
function placement(){
 if(object&&$('stage').clientWidth){
  let r=gl.domElement.getBoundingClientRect()
  for(let dx of [0,.08,-.08,.16,-.16]){let p=locate({clientX:r.left+r.width*(.5+dx),clientY:r.top+r.height*.46},true);if(p)return p}
 }
 return [flat.width/2,flat.height/2]
}
function addText(){
 if(!ready)return
 let l=layer('text','VEYRA',null,0,flat.width*.088,...placement());l.font='Arial Black';l.color=brushColor;redrawText(l);add(l);$('word').focus();$('word').select()
}
function textInput(){
 let l=cur();if(l?.locked||l?.type!=='text')return
 if(!this.dataset.editing){mark();this.dataset.editing='true'}
 l.name=$('word').value||' ';l.font=$('font').value;redrawText(l);fields();liveUpdate();dirty=true;stamp++;clearTimeout(delay);if(!test)delay=setTimeout(()=>save().catch(fail),650)
}
$('word').oninput=textInput;$('word').onblur=function(){if(this.dataset.editing){delete this.dataset.editing;changed()}}
$('font').onchange=()=>edit(l=>{l.font=$('font').value;redrawText(l)})
async function importFile(file){
 if(!file||!ready)return
 let url=URL.createObjectURL(file)
 try{
  let im=await image(url),k=Math.min(1,2048/Math.max(im.width,im.height)),c=raster(Math.max(1,im.width*k),Math.max(1,im.height*k)),g=c.getContext('2d')
  g.imageSmoothingQuality='high';g.drawImage(im,0,0,c.width,c.height)
  let w=Math.min(flat.width*.23,flat.height*.38*c.width/c.height)
  add(layer('logo',file.name.replace(/\.[^.]+$/,''),c,w,w*c.height/c.width,...placement()))
 }catch{toast('Choose a PNG, JPEG or WebP image.')}finally{URL.revokeObjectURL(url)}
}
$('file').onchange=()=>{importFile($('file').files[0]);$('file').value=''}
$('import').onclick=()=>$('file').click()
window.ondragover=e=>e.preventDefault()
window.ondrop=e=>{e.preventDefault();importFile(e.dataTransfer.files[0])}
document.onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();importFile(e.clipboardData.files[0])}}
for(let b of document.querySelectorAll('[data-tool]'))b.onclick=()=>{
 let t=b.dataset.tool;if(!ready)return
 if(t==='text')addText()
 else if(t==='logo')$('file').click()
 else if(t==='tint')add({...layer('tint','Fabric tint',null,flat.width,flat.height,0,0),color:brushColor})
 else pick(t)
}
function recolor(c){
 if(!/^#[\da-f]{6}$/i.test(c))return setColor($('color').value)
 brushColor=c;setColor(c)
 if(tool==='move'&&cur()?.color)edit(l=>{l.color=c;if(l.type==='text')redrawText(l);if(l.type==='shape')redrawShape(l)})
}
for(let color of ['#ffffff','#171825','#8b65ff','#ff506a','#ff933d','#ffdc5a','#bdf97a','#37d4ae','#53c9ff','#4975fa','#e498ff','#ff87a7']){
 let b=document.createElement('button');b.style.background=color;b.onclick=()=>recolor(color);$('palette').append(b)
}
$('color').onchange=()=>recolor($('color').value);$('hex').onchange=()=>recolor($('hex').value)
$('size').oninput=()=>$('sizeVal').textContent=$('size').value+' px'
$('opacity').oninput=()=>{
 let a=+$('opacity').value/100
 if(tool==='move'&&cur()){
  if(!$('opacity').dataset.active){mark();$('opacity').dataset.active='1'}
  cur().alpha=a;liveUpdate()
 }else brushAlpha=a
 $('opVal').textContent=$('opacity').value+'%'
}
$('opacity').onchange=()=>{if($('opacity').dataset.active){delete $('opacity').dataset.active;changed()}}
function local(l,p){
 let a=rad(l.angle),dx=p[0]-l.x,dy=p[1]-l.y
 return [(dx*Math.cos(a)+dy*Math.sin(a))*(l.flip?-1:1),-dx*Math.sin(a)+dy*Math.cos(a)]
}
function hit(pt){
 for(let j=layers.length-1;j>=0;j--){
  let l=layers[j];if(l.locked||!l.visible||!l.img)continue
  let [x,y]=local(l,pt);if(Math.abs(x)<=l.w/2&&Math.abs(y)<=l.h/2)return j
 }
 return -1
}
function stroke(pt,prev){
 drawSegment(pt,prev)
 if(mirrorOn){
  let twin=drag.is3?mirrorPoint(drag.x,drag.y):[flat.width-pt[0],pt[1]]
  let last=drag.twin;drag.twin=twin
  if(twin)drawSegment(twin,prev&&last&&Math.hypot(last[0]-twin[0],last[1]-twin[1])<flat.width*.12?last:null)
 }
}
function drawSegment(pt,prev){
 let c=drag.c,w=+$('size').value
 c.strokeStyle=c.fillStyle=brushColor;c.lineWidth=w;c.lineCap='round';c.beginPath()
 if(prev){c.moveTo(...prev);c.lineTo(...pt);c.stroke()}else{c.arc(...pt,w/2,0,Math.PI*2);c.fill()}
 liveUpdate()
}
function beginStroke(pt){
 let l=cur(),k=hd(),im=raster(flat.width*k,flat.height*k),c=im.getContext('2d',{willReadFrequently:true})
 c.scale(k,k);c.imageSmoothingQuality='high'
 if(l?.locked&&tool==='erase'){toast('Layer locked');return false}
 if(tool==='erase'&&(!l||!l.img||!l.visible)){toast('Select an artwork layer first');return false}
 mark()
 let a=layer('paint','Brush',im,flat.width,flat.height,flat.width/2,flat.height/2)
 if(tool==='erase'||(l?.type==='paint'&&!hasEffects(l)&&!l.locked&&l.visible&&l.alpha===brushAlpha)){
  renderLayer(c,{...l,alpha:1});a.alpha=l.alpha;layers[sel]=a
 }else{a.alpha=brushAlpha;sel=layers.push(a)-1}
 drag.c=c
 if(tool==='erase')c.globalCompositeOperation='destination-out'
 stroke(pt);return true
}
function moveTo(l,x,y){
 l.x=clamp(x,0,flat.width);l.y=clamp(y,0,flat.height)
}
for(let el of [flat,gl.domElement,...$('box').children]){
 let is3=el===gl.domElement,handle=el.parentElement===$('box')
 el.onpointerdown=e=>{
  if(!ready||loading||drag)return
  let pt=locate(e,is3),action=handle?(el.id==='spin'?'spin':'scale'):is3&&(mode==='rotate'||e.button!==0)?'rotate':!is3&&e.button!==0?'pan':tool
  if(is3&&placing&&pt&&cur()?.img){edit(l=>{if(selectedArt()){const g=groupState(multi);applyGroup(g,pt[0]-g.box.x,pt[1]-g.box.y)}else [l.x,l.y]=pt});$('draw').click();return}
  if(is3&&(mode==='hand'||spacePan||e.button===1)&&e.button!==2)action='camera'
  if(is3){spinning=false;$('spinModel').classList.remove('selected')}
  if(action==='move'&&panel==='mask'&&cur()?.img){
   if(!pt||cur().locked||!cur().visible)return
   if(!startMask(pt))return
   if(!test)el.setPointerCapture(e.pointerId)
   return
  }
  if(action==='move'){
   let n=pt?hit(pt):-1
   if(n>=0&&extendSelection(n,e))return
   if(n<0){
    if(is3)action='rotate'
    else {sel=-1;ui();return}
   }else{if(!selectedArt()?.includes(layers[n]))multi=[];sel=n;anchor=cur();ui()}
  }
  if(!pt&&!['rotate','pan','camera'].includes(action))return
  drag={pt,action,x:e.clientX,y:e.clientY,start:pt,orig:{...cur()}}
  drag.is3=is3
  if(['move','scale','spin'].includes(action)&&selectedArt())drag.group=groupState(multi)
  if(['brush','erase'].includes(action)&&!beginStroke(pt)){drag=null;return}
  if(!test)el.setPointerCapture(e.pointerId)
 }
 el.onpointermove=e=>{
  if(!drag||(!test&&!el.hasPointerCapture(e.pointerId)))return
  let dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY
  if(drag.action==='camera'){cameraX=clamp(cameraX+dx/$('stage').clientWidth,-1,1);cameraY=clamp(cameraY+dy/$('stage').clientHeight,-1,1);view();return}
  if(drag.action==='pan'){panX+=dx;panY+=dy;fit();return}
  if(drag.action==='rotate'){yaw+=dx*.012;pitch=clamp(pitch+dy*.01,-1.5,1.5);view();return}
  let pt=locate(e,is3),prev=drag.pt;drag.pt=pt;if(!pt)return
  if(prev&&is3&&Math.hypot(pt[0]-prev[0],pt[1]-prev[1])>flat.width*.12)prev=null
  if(drag.action==='mask'){maskStroke(pt,prev);return}
  if(drag.c){stroke(pt,prev);return}
  let l=cur(),o=drag.orig,p=drag.start;if(!l)return
  if(!drag.modified){mark();drag.modified=true}
  if(drag.group)return dragGroup(drag,pt,prev,e)
  if(drag.action==='move'){
   if(!is3)snapMove(l,o.x+pt[0]-p[0],o.y+pt[1]-p[1],e.altKey)
   else if(prev)moveTo(l,l.x+pt[0]-prev[0],l.y+pt[1]-prev[1])
  }else if(drag.action==='scale'){
   l.w=o.w;l.h=o.h;resize(l,Math.hypot(pt[0]-o.x,pt[1]-o.y)/Math.max(.1,Math.hypot(p[0]-o.x,p[1]-o.y)))
  }else{
   let angle=q=>Math.atan2(q[1]-o.y,q[0]-o.x)*180/Math.PI
   l.angle=(o.angle+angle(pt)-angle(p))%360
   if(e.shiftKey)l.angle=Math.round(l.angle/15)*15
  }
  fields();liveUpdate()
 }
 el.onlostpointercapture=()=>{
  if(!drag)return
  let d=drag;drag=null;hideGuides()
  if(d.c){
   let a=crop(d.c.canvas,hd())
   if(a){a.alpha=cur().alpha;a.name='Brush';layers[sel]=a}
   else{layers.splice(sel,1);sel=layers.length-1}
  }
  if(d.c||d.modified)changed()
 }
}
$('help').onclick=()=>$('shortcuts').showModal()
$('fav').onclick=()=>{onlyFav=$('fav').classList.toggle('selected');pageView()}
for(let id of ['left','right'])$(id).onclick=()=>$(id).classList.toggle('selected',document.body.classList.toggle(id==='left'?'noLeft':'noRight'))
for(let id of ['2','3'])$('focus'+id).onclick=()=>{
 $('views').className=$('views').className==='only'+id?'split':'only'+id
}
document.onkeydown=e=>{
 if(document.querySelector('dialog[open]')||drag||!ready)return
 let k=e.key.toLowerCase()
 if(k==='enter'&&e.target.matches?.('input')){e.target.blur();return}
 if(e.ctrlKey&&e.shiftKey&&k==='s'){e.preventDefault();$('versions').click();return}
 if(e.ctrlKey&&k==='s'){e.preventDefault();$('save').click();return}
 if(e.target.matches?.('input[type=text],input[type=search],input[type=number],input:not([type]),textarea,[contenteditable=true]'))return
 if(e.ctrlKey&&k==='a'){e.preventDefault();allArt();return}
 if(e.ctrlKey&&k==='c'&&cur()){$('stash').click();e.preventDefault();return}
 if(e.ctrlKey&&k==='v'&&stash&&!e.shiftKey){$('reuse').click();e.preventDefault();return}
 if(e.ctrlKey){let b={z:'undo',y:'redo',d:'copy'}[k];if(b){e.preventDefault();$(b).click()}return}
 if(k==='m'&&!selectedArt()&&cur()?.img){pick('move');$('maskTab').click()}
 if(k==='x'&&panel==='mask')$(maskReveal?'conceal':'reveal').click()
 if(k==='['||k===']'){let f=$(panel==='mask'?'maskSize':'size');f.value=+f.value+(k==='['?-3:3);f.oninput()}
 if(k==='h')$('hand').click()
 if(k==='delete'||k==='backspace'){e.preventDefault();removeSelected();return}
 if(k==='escape'){anchor=null;multi=[];sel=-1;pick('move')}
 let action={v:'move',b:'brush',e:'erase',l:'logo',t:'text'}[k]
 if(action)document.querySelector('[data-tool="'+action+'"]').click()
 let delta={arrowup:[0,-1],arrowdown:[0,1],arrowleft:[-1,0],arrowright:[1,0]}[k]
 if(delta&&cur()?.img){e.preventDefault();let f=e.shiftKey?10:1;edit(l=>selectedArt()?applyGroup(groupState(multi),delta[0]*f,delta[1]*f):moveTo(l,l.x+delta[0]*f,l.y+delta[1]*f))}
}
async function selfTest(){
 const verify=(value,why)=>{if(!value)throw Error(why)}
 await api('test',{s:'FIRST '+items.length})
 const move=(el,x,y,dx,dy)=>{
  let evt=(x,y)=>({clientX:x,clientY:y,pointerId:1,button:0})
  el.onpointerdown(evt(x,y));el.onpointermove(evt(x+dx,y+dy));el.onlostpointercapture()
 }
 const at=(el,dx,dy)=>{let r=el.getBoundingClientRect();move(el,r.left+r.width/2,r.top+r.height/2,dx,dy)}
 const blob=await new Promise(r=>flat.toBlob(r))
 await importFile(new File([blob],'test.png',{type:'image/png'}))
 verify(cur().type==='logo','logo')
 let x0=cur().x,y0=cur().y,w0=cur().w,r=gl.domElement.getBoundingClientRect()
 const beforeRelease=async()=>{
  // Read actual WebGL output while the edit is still in progress.
  const snapshot=()=>gl.domElement.toDataURL()
  const tick=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  const e={clientX:r.left+r.width*.5,clientY:r.top+r.height*.46,button:0,pointerId:1}
  let frames=new Set([snapshot()])
  gl.domElement.onpointerdown(e)
  for(let offset of [9,20,32]){
   gl.domElement.onpointermove({...e,clientX:e.clientX+offset})
   await tick();frames.add(snapshot())
  }
  verify(drag?.modified&&frames.size===4,'3D frames frozen while dragging: '+frames.size)
  gl.domElement.onlostpointercapture()
  $('undo').click()
  let rect=$('box').getBoundingClientRect(),point={...e,clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2}
  const before=snapshot()
  flat.onpointerdown(point);flat.onpointermove({...point,clientY:point.clientY+18})
  await tick()
  verify(drag?.modified&&snapshot()!==before,'flat drag did not update garment')
  flat.onlostpointercapture();$('undo').click()
  verify(gl.getContext().getError()===0,'WebGL texture error')
  await api('test',{s:'LIVE 3D: 4 distinct frames before release; flat drag updated model'})
 }
 await beforeRelease()
 move(gl.domElement,r.left+r.width/2,r.top+r.height*.46,9,6)
 verify(cur().x!==x0&&cur().y!==y0,'3D drag')
 let x1=cur().x;let b=$('box').getBoundingClientRect();move(flat,b.left+b.width/2,b.top+b.height/2,12,16)
 verify(cur().x>x1,'2D drag')
 at(document.querySelector('.se'),20,20);verify(cur().w>w0,'resize')
 at($('spin'),32,16);verify(cur().angle!==0,'rotate')
 await save();let saved=await api('texture',{i:item.i,v:0});let again=await restore(JSON.parse(saved.layers))
 verify(again[0].w===cur().w&&again[0].angle===cur().angle&&again[0].x===cur().x,'logo save')
 $('remove').click();verify(layers.length===0,'delete')
 pick('brush');at(flat,14,2);verify(cur().type==='paint','brush')
 $('remove').click()
 await api('test',{s:'LOGO DRAG 2D 3D RESIZE ROTATE SAVE BRUSH OK'})

 addText();$('word').blur();let original=cur().x
 document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',shiftKey:true}))
 verify(cur().x===original+10,'nudge')
 $('undo').click();verify(cur().x===original,'undo')
 $('redo').click();verify(cur().x===original+10,'redo')
 $('copy').click();$('remove').click();verify(layers.length===1,'duplicate')
 edit(l=>{l.x=original;l.angle=-6;l.color='#6032b0';redrawText(l)})
 await save();let result=await api('texture',{i:item.i,v:0});let data=await restore(JSON.parse(result.layers))
 verify(data.length===1&&data[0].angle===-6&&data[0].img.width===cur().img.width,'draft')
 {const k=hd(),big=exportImage();verify(k>1&&big.width===flat.width*k&&live.width===big.width,'HD export size')
 const px=big.getContext('2d').getImageData(0,0,big.width,big.height).data;let clear=0;for(let j=3;j<px.length;j+=4)if(px[j]!==255)clear++
 verify(!clear,'palette alpha left in '+clear+' pixels');await api('test',{s:'SOLID COLOURS OK'})
 await api('export',{mode:'zip',i:item.i,v:0,png:big.toDataURL()})
 pick('brush');at(flat,14,2);const s=cur();verify(Math.abs(s.img.width-s.w*k)<.01&&s.w<flat.width/2,'HD brush');$('undo').click();pick('move')
 await api('test',{s:'HD EXPORT AND BRUSH OK'})}
 await openExport()
 verify(server.root&&server.used.some(u=>u.letter==='a')&&how()==='addon','server check')
 $('exportKinds').querySelector('[value=zip]').click();verify($('slot').selectedIndex>0&&!server.used.some(u=>u.letter===slotLetter($('slot').selectedIndex)),'free slot')
 $('slot').selectedIndex=0;exportState();verify($('exportNote').classList.contains('warn'),'clash warning')
 verify($('exports').scrollWidth<=$('exports').clientWidth&&$('exports').scrollHeight<=$('exports').clientHeight+1,'export dialog overflow');await api('test',{s:'EXPORT DIALOG CLASH OK'})
 $('slot').selectedIndex=9;await exportResource(false);await api('test',{s:'SLOT J EXPORT OK'})
 $('exportKinds').querySelector('[value=addon]').click();$('resName').value='My Test-Shirt!';$('resName').oninput();verify($('resName').value==='my_test_shirt','name cleanup')
 await exportResource(true);await exportResource(true);await exportResource(false);await api('test',{s:'EXPORT ADDON AND INSTALL OK'})
 let refused='';try{$('resName').value='someone_else';await exportResource(true)}catch(e){refused=e.message};verify(/already has/.test(refused),'overwrote another resource')
 $('exports').close()
 $('copy').click();$('layers').querySelector('.deleteLayer').click()
 verify(layers.length===1,'layer row delete')
 $('undo').click();verify(layers.length===2,'restore deleted')
 $('lock').click();$('clearDesign').click();$('clearConfirm').click()
 verify(layers.length===1&&layers[0].locked,'clear unlocked')
 $('undo').click();$('lock').click();$('remove3').click();verify(layers.length===1,'preview delete')
 document.dispatchEvent(new KeyboardEvent('keydown',{key:'Backspace'}));verify(!layers.length,'backspace')
 $('undo').click()
 await api('test',{s:'DELETION AND RECOVERY OK'})
 await fontReady
 verify(fonts.length>10,'No system fonts')
 $('fonts').click();await new Promise(r=>setTimeout(r,120));verify($('fontGrid').children.length===fonts.length,'font browser')
 const grid=$('fontGrid'),filter=$('fontFilter')
 for(const height of ['680px','480px']){
  $('fontDialog').style.height=height
  verify([...grid.children].every(card=>{
   const box=card.getBoundingClientRect(),label=card.firstChild.getBoundingClientRect(),sample=card.lastChild.getBoundingClientRect()
   return label.top>=box.top && sample.top>=label.bottom && sample.bottom<=box.bottom && sample.height>=30
  }),'font card clipping '+height)
 }
 $('fontDialog').style.height=''
 grid.scrollTop=grid.scrollHeight
 await new Promise(r=>setTimeout(r,150))
 await api('test',{s:'FONT LAYOUT OK '+grid.children.length})
 filter.value='___absent___';filter.oninput();verify(!!grid.querySelector('p'),'font empty')
 filter.value=' Impact ';filter.oninput();verify(grid.scrollTop===0 && grid.querySelector('button'),'font search')
 grid.querySelector('button').click();verify(!$('fontDialog').open&&cur().font==='Impact','font selection')
 $('preset').value='Varsity';$('preset').onchange({target:$('preset')})
 verify(cur().font==='Impact'&&cur().stroke===5,'presets')
 $('lock').click();let x=cur().x;edit(l=>l.x++);verify(cur().x===x,'lock');$('lock').click()
 $('stash').click();$('reuse').click();verify(layers.length===2,'reuse');$('remove').click()
 $('shapes').click();$('shapeGrid').children[2].click();verify(cur().type==='shape','shape')
 $('remove').click();$('hand').click();at(gl.domElement,30,30);verify(cameraX>0&&cameraY>0,'pan')
 $('resetCam').click();verify(cameraX===0&&cameraY===0,'reset')
 $('draw').click();$('grow').click();$('turn').click();$('turn').click()
 $('place').click()
 gl.domElement.onpointerdown({clientX:r.left+r.width*.5,clientY:r.top+r.height*.46,button:0})
 verify(!placing,'place')
 let design={version:1,width:flat.width,height:flat.height,layers:serialize()}
 await $('store').onclick()
 await applyDesign(design);verify(layers.length===2,'project');$('remove').click()
 await $('shot').onclick()
 edit(l=>{l.angle=-5;l.track=9;l.color='#fdfcf8';l.strokeColor='#132f4c';l.stroke=6;redrawText(l)})
 await api('test',{s:'FONTS '+fonts.length+' LOCK PRESET SHAPE PAN COPY PROJECT PREVIEW OK'})
 $('toast').hidden=true
 await new Promise(r=>setTimeout(r,300))
 await testPro(verify,move,at)
 {const original=layers,oldSel=sel
 layers=[0,1,2,3,4].map(i=>({...cur(),x:120+i*40,y:150,w:30,h:30,locked:i===3,visible:i!==4}))
 sel=0;anchor=cur();pick('move')
 const clickRow=(i,opts)=>$('layers').children[layers.length-i-1].dispatchEvent(new MouseEvent('click',{bubbles:true,...opts}))
 clickRow(2,{ctrlKey:true});verify(multi.length===2&&$('layers').querySelectorAll('.active').length===2,'ctrl click')
 clickRow(0,{shiftKey:true});verify(multi.length===3,'range')
 clickRow(1,{ctrlKey:true});verify(multi.length===2,'toggle')
 $('selectAllArt').click();verify(multi.length===3&&!$('box').hidden,'visible unlocked')
 const fr=flat.getBoundingClientRect()
 move(flat,fr.left+fr.width*120/flat.width,fr.top+fr.height*150/flat.height,17,14)
 verify(layers[0].x!==120&&Math.abs(layers[2].x-layers[0].x-80)<.01&&layers[3].x===240,'group drag')
 $('undo').click();verify(multi.length===3&&layers[0].x===120,'group undo')
 $('grow').click();$('turn').click();verify(multi.every(l=>l.w===33&&l.angle===layers[0].angle),'transform')
 $('copy').click();verify(layers.length===8&&multi.length===3,'duplicate group')
 $('remove3').click();verify(layers.length===5,'remove group')
 $('undo').click();verify(layers.length===8&&multi.length===3,'restore group')
 $('stash').click();$('reuse').click();verify(layers.length===11&&multi.length===3,'paste group')
 layers=original;sel=oldSel;multi=[];anchor=null;pick('move');changed()}
 await api('test',{s:'MULTISELECT DRAG SCALE ROTATE DUPLICATE DELETE UNDO COPY OK'})
 await api('test',{s:'PAINT OK '+items.length})
 await api('finish')
}
async function start(){
 try{
  let result=await api('scan'),packs=new Set()
  do{
   items.push(...result.items)
   for(let a of result.items)if(!packs.has(a.source)){packs.add(a.source);$('pack').add(new Option(a.source,a.source))}
   $('scan').title=result.gta;$('scan').textContent=items.length+' items  ·  '+(result.remaining?result.remaining+' packs left':'GTA V Legacy')
   pageView(false)
   if(!item)await load(filtered()[0],0)

   if(!result.remaining)break
   await new Promise(r=>setTimeout(r,90));result=await api('more')
  }while(true)
  if(test)await selfTest()
 }catch(e){$('wait').hidden=false;$('wait').textContent=e.message;fail(e)}
}

