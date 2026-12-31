const frame=action=>api('frame',{action})
window.showMax=state=>$('max').innerHTML=icon(state?'copy':'square')
frame('state').then(showMax)
for(let id of ['min','max','close'])$(id).onclick=()=>frame(id)
let titleStart=null
$('titlebar').onpointerdown=e=>{
 if(e.button||e.target.closest('button,input,select'))return
 titleStart=[e.clientX,e.clientY]
}
$('titlebar').onpointermove=e=>{
 if(titleStart&&e.buttons===1&&Math.hypot(e.clientX-titleStart[0],e.clientY-titleStart[1])>3){titleStart=null;frame('drag')}
}
window.addEventListener('pointerup',()=>titleStart=null)
$('titlebar').ondblclick=e=>{if(!e.target.closest('button,input,select'))frame('max')}
$('openLeft').onclick=()=>$('left').click()
$('resetCam').onclick=()=>{cameraX=cameraY=0;spinning=false;$('spinModel').classList.remove('selected');$('front').click()}
for(let id of ['front','back']){
 let orig=$(id).onclick;$(id).onclick=()=>{spinning=false;$('spinModel').classList.remove('selected');cameraX=cameraY=0;orig()}
}
window.addEventListener('keydown',e=>{if(e.code==='Space'&&!e.target.closest('input,select,textarea')&&!document.querySelector('dialog[open]')){spacePan=true;e.preventDefault()}})
window.addEventListener('keyup',e=>{if(e.code==='Space')spacePan=false})
window.addEventListener('blur',()=>{spacePan=false;uncompare()})
$('stage').onwheel=e=>{
 e.preventDefault()
 if(drag)return
 if(cur()?.img&&e.altKey)transformArt(e.deltaY<0?1.06:1/1.06,0)
 else if(cur()?.img&&e.shiftKey)transformArt(1,(e.deltaY||e.deltaX)<0?3:-3)
 else{scale=clamp(scale*(e.deltaY<0?1.1:1/1.1),.5,4);view()}
}
$('grow').onclick=()=>transformArt(1.1,0)
$('shrink').onclick=()=>transformArt(1/1.1,0)
$('turn').onclick=()=>transformArt(1,15)
$('place').onclick=()=>{placing=!placing;$('place').classList.toggle('selected',placing);if(placing)toast('Click a spot on the garment to place this layer')}
$('flipY').onclick=()=>edit(l=>l.flipY=!l.flipY)
$('lock').onclick=()=>{if(cur()){mark();cur().locked=!cur().locked;changed()}}
$('blend').onchange=e=>edit(l=>l.blend=e.target.value)
$('shadow').onclick=()=>edit(l=>l.shadow=!l.shadow)
$('sample').onclick=async()=>{if(!window.EyeDropper)return toast('Screen picker unavailable in this WebView');try{let c=await new EyeDropper().open();recolor(c.sRGBHex)}catch{}}
$('compare').onpointerdown=e=>{if(!ready)return;e.currentTarget.setPointerCapture(e.pointerId);comparison=true;$('compare').classList.add('selected');composite()}
function uncompare(){if(comparison){comparison=false;$('compare').classList.remove('selected');composite()}}
$('compare').onlostpointercapture=uncompare
$('snap').classList.add('selected')
$('snap').onclick=()=>{snapEnabled=!snapEnabled;$('snap').classList.toggle('selected',snapEnabled);toast(snapEnabled?'Snapping on · Hold Alt to bypass':'Snapping off')}
function hideGuides(){$('guidex').hidden=$('guidey').hidden=true}
function snapMove(l,x,y,bypass){
 hideGuides()
 if(snapEnabled&&!bypass){
  let r=flat.getBoundingClientRect(),s=$('surface').getBoundingClientRect(),k=r.width/flat.width
  const axis=(v,key,max,origin,guide,prop)=>{
   // Match projected edges as well as centers, including rotated artwork.
   const half=o=>{let a=Math.abs(Math.cos(rad(o.angle))),b=Math.abs(Math.sin(rad(o.angle)));return (key==='x'?o.w*a+o.h*b:o.h*a+o.w*b)/2}
   let candidates=[0,max/2,max]
   for(let other of layers.filter(o=>o!==l&&!multi.includes(o)&&o.visible&&o.img))candidates.push(other[key],other[key]-half(other),other[key]+half(other))
   const offsets=[0,-half(l),half(l)]
   let closest=null,dist=5/k
   for(let edge of candidates)for(let offset of offsets){
    let delta=Math.abs(edge-offset-v)
    if(delta<dist){dist=delta;closest={edge,offset}}
   }
   if(!closest)return v
   $(guide).hidden=false;$(guide).style[prop]=(origin+k*closest.edge)+'px'
   return closest.edge-closest.offset

  }
  x=axis(x,'x',flat.width,r.left-s.left,'guidex','left')
  y=axis(y,'y',flat.height,r.top-s.top,'guidey','top')
 }
 moveTo(l,x,y)
}
function extraUI(l,txt,move){
 $('previewtools').hidden=!move||!l?.img||l.locked
 $('effects').hidden=!move||!l?.img
 $('blend').value=l?.blend||'source-over'
 $('shadow').classList.toggle('selected',!!l?.shadow)
 $('lock').disabled=$('stash').disabled=!l;$('reuse').disabled=!stash
 $('lock').classList.toggle('selected',!!l?.locked)
 $('lock').title=l?.locked?'Unlock layer':'Lock layer'
 $('edit').inert=!!l?.locked&&move
 $('edit').classList.toggle('locked',!!l?.locked&&move)
 if(txt){
  $('fonts').textContent=l.font+'  ▾';$('fonts').style.fontFamily=l.font
  for(let k of ['bold','italic','underline'])$(k).classList.toggle('selected',k==='bold'?l.bold!==false:!!l[k])
  $('track').value=l.track||0;$('trackVal').textContent=$('track').value
  $('stroke').value=l.stroke||0;$('strokeColor').value=l.strokeColor||'#10141a'
  if(![...$('font').options].some(o=>o.value===l.font))$('font').add(new Option(l.font,l.font))
 }
}
function redrawText(l){
 let im=raster(1,1),c=im.getContext('2d')
 function style(){c.font=(l.italic?'italic ':'')+(l.bold===false?'':'bold ')+'110px "'+l.font.replace(/["\\]/g,'')+'"';c.letterSpacing=(l.track||0)+'px';c.textBaseline='middle';c.textAlign='center';c.lineJoin='round'}
 style()
 let width=Math.ceil(c.measureText(l.name).width)+54,ratio=Math.min(3,4096/width)
 im.width=Math.ceil(width*ratio);im.height=Math.ceil(164*ratio);c.scale(ratio,ratio);style()
 if(l.stroke){c.lineWidth=2*l.stroke;c.strokeStyle=l.strokeColor||'#10141a';c.strokeText(l.name,width/2,80)}
 c.fillStyle=l.color;c.fillText(l.name,width/2,80)
 if(l.underline)c.fillRect(22,137,width-44,7)
 l.img=im;l.w=l.h*width/164
}
for(let k of ['bold','italic','underline'])$(k).onclick=()=>edit(l=>{l[k]=k==='bold'?l.bold===false:!l[k];redrawText(l)})
for(let k of ['stroke','track','strokeColor']){
 $(k).oninput=()=>{
  if(!cur()||cur().locked)return
  if(!$(k).dataset.touch){mark();$(k).dataset.touch='1'}
  cur()[k]=k==='strokeColor'?$(k).value:+$(k).value
  $('trackVal').textContent=$('track').value;redrawText(cur());fields();liveUpdate()
 }
 $(k).onchange=()=>{delete $(k).dataset.touch;changed()}
}
const presets={
 Varsity:['Impact',6,5,'#fff9e6','#1b315a',false],
 Utility:['Consolas',13,0,'#1c2329','#ffffff',false],
 Speed:['Arial Black',-5,3,'#ec4429','#fff1df',true],
 Classic:['Georgia',2,0,'#253046','#ffffff',true]
}
$('preset').onchange=e=>{
 let a=presets[e.target.value];if(!a)return
 edit(l=>{[l.font,l.track,l.stroke,l.color,l.strokeColor,l.italic]=a;l.bold=true;l.underline=false;redrawText(l)})
 e.target.value=''
}
let fonts=[]
const fontReady=api('fonts').then(list=>{
 fonts=list;for(let f of list)if(![...$('font').options].some(o=>o.value===f))$('font').add(new Option(f,f))
})
function fontList(){
 let grid=$('fontGrid');grid.replaceChildren();grid.scrollTop=0
 let list=fonts.filter(n=>n.toLowerCase().includes($('fontFilter').value.trim().toLowerCase()))
 $('fontCount').textContent=list.length+(list.length===1?' font':' fonts')
 if(!list.length){const msg=document.createElement('p');msg.textContent='No matching fonts. Try another name.';grid.append(msg)}
 for(let f of list){
  let b=document.createElement('button'),name=document.createElement('small'),sample=document.createElement('span')
  name.textContent=f;sample.textContent=cur()?.name||'VEYRA';b.title=f;sample.style.fontFamily=JSON.stringify(f);sample.style.fontStyle=cur()?.italic?'italic':'normal';sample.style.fontWeight=cur()?.bold===false?'400':'700';b.append(name,sample)
  b.classList.toggle('selected',f===cur()?.font)
  b.onclick=()=>{edit(l=>{l.font=f;redrawText(l)});$('fontDialog').close()};grid.append(b)
 }
}
$('fonts').onclick=async()=>{await fontReady;$('fontFilter').value='';fontList();$('fontDialog').showModal();$('fontFilter').focus();$('fontGrid').querySelector('.selected')?.scrollIntoView({block:'center'})}
$('fontFilter').oninput=fontList
const patterns=['Circle','Square','Star','Triangle','Diamond','Shield','Stripe','Cross','Hexagon']
function redrawShape(l){
 let c=raster(1024,1024),g=c.getContext('2d');g.scale(2,2);g.fillStyle=l.color;g.beginPath()
 if(l.name==='Circle')g.arc(256,256,254,0,Math.PI*2)
 else if(l.name==='Square'||l.name==='Stripe')g.rect(0,0,512,512)
 else if(l.name==='Cross'){g.rect(176,0,160,512);g.rect(0,176,512,160)}
 else if(l.name==='Shield'){g.moveTo(20,0);g.lineTo(492,0);g.lineTo(492,248);g.quadraticCurveTo(470,423,256,512);g.quadraticCurveTo(42,423,20,248)}
 else{
  let sides={Star:10,Triangle:3,Diamond:4,Hexagon:6}[l.name]
  for(let i=0;i<sides;i++){let a=Math.PI*2*i/sides,r=l.name==='Star'&&i%2?109:255;g.lineTo(256+r*Math.sin(a),256-r*Math.cos(a))}
 }
 g.closePath();g.fill();l.img=c
}
$('shapes').onclick=()=>{
 if(!ready)return
 let grid=$('shapeGrid');grid.replaceChildren()
 for(let n of patterns){
  let b=document.createElement('button'),o={name:n,color:'#a6e9ff'};redrawShape(o)
  b.append(o.img,n);if(n==='Stripe')o.img.style.height='9px'
  b.onclick=()=>{let w=flat.width*.18,l=layer('shape',n,null,w,n==='Stripe'?w*.18:w,...placement());l.color=brushColor;redrawShape(l);add(l);$('shapeDialog').close()};grid.append(b)
 }
 $('shapeDialog').showModal()
}
$('stash').onclick=()=>{
 if(!cur())return
 stash={items:selectedArt()?.map(l=>({...l})),layer:{...cur()},width:flat.width,height:flat.height}
 $('reuse').disabled=false;toast('Layer copied · Ctrl V pastes it onto another texture')
}
$('reuse').onclick=()=>{
 if(!stash||!ready)return
 if(stash.items)return duplicateSet(stash.items,flat.width/stash.width,0)
 let l={...stash.layer,locked:false,visible:true}
 if(l.img){resize(l,flat.width/stash.width);[l.x,l.y]=placement()}
 add(l)
}
$('project').onclick=()=>{if(ready)$('projectFile').click()}
$('store').onclick=async()=>{
 if(!ready)return
 let result=await api('project',{i:item.i,v:variant,project:{version:1,width:flat.width,height:flat.height,item:item.name,layers:serialize()}})
 if(result)toast('Saved '+result)
}
async function applyDesign(p){
 if(p.version!==1||!Array.isArray(p.layers)||p.layers.length>100||!(p.width>0&&p.height>0))throw Error('Choose a Veyra design file.')
 for(let a of p.layers){
  if(!['logo','text','paint','shape','tint'].includes(a.type)||typeof a.name!=='string'||![a.x,a.y,a.w,a.h,a.angle,a.alpha].every(Number.isFinite)||a.w<=0||a.h<=0||a.type!=='tint'&&!/^data:image\/png;base64,/.test(a.src)||a.type==='text'&&typeof a.font!=='string')throw Error('Invalid layer in this design.')
 }
 const incoming=await restore(p.layers)
 for(let a of incoming){a.x*=flat.width/p.width;a.y*=flat.height/p.height;resize(a,flat.width/p.width)}
 mark();layers.push(...incoming);sel=layers.length-1;pick('move');changed()
}
$('projectFile').onchange=async e=>{
 let f=e.target.files[0];if(!f)return
 try{if(f.size>100000000)throw Error('Design exceeds 100 MB.');await applyDesign(JSON.parse(await f.text()));toast('Artwork added to the current texture')}catch(e){fail(e)}finally{$('projectFile').value=''}
}
const rigs={Studio:['#617384','#24313d',0xfffaff,0xfff8ea,0xe4ddff],Polar:['#9fa9c1','#434e67',0xd1e7ff,0xd4eaff,0x899cff],Sand:['#caa784','#614534',0xffddbe,0xffe6c1,0xff9a55],Neon:['#673c89','#1e2849',0xe8a4ff,0xa7eeff,0xff62bd],Ink:['#36414e','#10151d',0xd5deff,0xffffff,0xadbfff],Pearl:['#f5f7fb','#afbcd0',0xffffff,0xffffff,0xf5faff]}
const lightNodes=scene.children.filter(n=>n.isLight)
for(let [n,a] of Object.entries(rigs)){
 let b=document.createElement('button');b.textContent=n;b.style.background='linear-gradient(135deg,'+a[0]+','+a[1]+')'
 b.onclick=()=>{$('scene').style.background='radial-gradient(ellipse at 48% 35%,'+a[0]+','+a[1]+')';lightNodes.forEach((v,i)=>v.color.setHex(a[2+i]));view()};$('rigs').append(b)
}
$('rigs').firstChild.click()
$('lighting').onclick=()=>$('lightDialog').showModal()
$('light').oninput=()=>{lightNodes.forEach((n,i)=>n.intensity=[1.8,2.1,1.2][i]*$('light').value/100);view()}
$('backdrop').oninput=e=>$('scene').style.background=e.target.value
function orbit(){if(!spinning)return;yaw+=.008;view();requestAnimationFrame(orbit)}
$('spinModel').onclick=()=>{spinning=!spinning;$('spinModel').classList.toggle('selected',spinning);if(spinning){$('lightDialog').close();orbit()}}
$('shot').onclick=async()=>{
 if(!ready||!object)return
 let w=$('stage').clientWidth,h=$('stage').clientHeight
 gl.setSize(Math.round(1800*w/Math.max(w,h)),Math.round(1800*h/Math.max(w,h)),false);view()
 let png=gl.domElement.toDataURL();gl.setSize(w,h);view()
 let f=await api('shot',{i:item.i,v:variant,png});if(f)toast('Saved '+f)
}
