let multi=[],anchor=null
const eligibleArt=l=>l?.img&&l.visible&&!l.locked
function selectedArt(){
 if(!multi.includes(cur())||multi.some(l=>!eligibleArt(l)||!layers.includes(l)))multi=[]
 return multi.length>1?multi:null
}
function chooseArt(items,primary,origin){
 const chosen=new Set(items.filter(eligibleArt))
 multi=layers.filter(l=>chosen.has(l))
 sel=layers.indexOf(chosen.has(primary)?primary:multi.at(-1))
 anchor=origin||cur()
 pick('move')
}
function extendSelection(n,e){
 if(!e.ctrlKey&&!e.shiftKey)return false
 const item=layers[n]
 if(!eligibleArt(item)){toast('Choose visible, unlocked artwork');return true}
 const set=new Set(selectedArt()||[cur()])
 if(e.shiftKey&&eligibleArt(anchor||cur())&&layers.includes(anchor||cur())){
  const start=anchor||cur(),j=layers.indexOf(start)
  const range=layers.slice(Math.min(n,j),Math.max(n,j)+1)
  chooseArt(e.ctrlKey?[...set,...range]:range,item,start)
 }else{
  if(set.has(item))set.delete(item);else set.add(item)
  chooseArt([...set],item)
 }
 return true
}
function allArt(){
 if(ready&&!drag)chooseArt(layers)
}
document.getElementById('selectAllArt').onclick=allArt
document.getElementById('leaveMulti').onclick=()=>{multi=[];anchor=cur();pick('move')}
function boundsOf(items){
 let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
 for(const l of items){
  const c=Math.abs(Math.cos(rad(l.angle))),s=Math.abs(Math.sin(rad(l.angle)))
  const w=(l.w*c+l.h*s)/2,h=(l.h*c+l.w*s)/2
  left=Math.min(left,l.x-w);right=Math.max(right,l.x+w)
  top=Math.min(top,l.y-h);bottom=Math.max(bottom,l.y+h)
 }
 return {x:(left+right)/2,y:(top+bottom)/2,w:right-left,h:bottom-top,angle:0}
}
function groupState(items){
 return {box:boundsOf(items),parts:items.map(l=>({l,x:l.x,y:l.y,w:l.w,h:l.h,angle:l.angle}))}
}
function applyGroup(state,dx,dy,f=1,angle=0){
 const {parts,box}=state
 const c=Math.cos(rad(angle)),s=Math.sin(rad(angle))
 f=clamp(f,Math.max(...parts.map(p=>2/Math.max(p.w,p.h))),Math.min(...parts.map(p=>8192/Math.max(p.w,p.h))))
 for(const p of parts){
  const x=p.x-box.x,y=p.y-box.y
  Object.assign(p.l,{x:box.x+dx+f*(x*c-y*s),y:box.y+dy+f*(x*s+y*c),w:p.w*f,h:p.h*f,angle:(p.angle+angle)%360})
 }
}
function transformArt(f,angle){
 const set=selectedArt()
 if(!set)return edit(l=>{if(f!==1)resize(l,f);l.angle=(l.angle+angle)%360})
 mark();applyGroup(groupState(set),0,0,f,angle);changed()
}
function dragGroup(d,pt,prev,e){
 const b=d.group.box,start=d.start
 if(d.action==='move'){
  let target={...b}
  if(d.is3){
   if(!prev)return
   const now=boundsOf(multi)
   moveTo(target,now.x+pt[0]-prev[0],now.y+pt[1]-prev[1])
  }else snapMove(target,b.x+pt[0]-start[0],b.y+pt[1]-start[1],e.altKey)
  applyGroup(d.group,target.x-b.x,target.y-b.y)
 }else if(d.action==='scale'){
  const distance=q=>Math.hypot(q[0]-b.x,q[1]-b.y)
  applyGroup(d.group,0,0,distance(pt)/Math.max(.1,distance(start)))
 }else{
  const angle=q=>Math.atan2(q[1]-b.y,q[0]-b.x)*180/Math.PI
  let a=angle(pt)-angle(start)
  applyGroup(d.group,0,0,1,e.shiftKey?Math.round(a/15)*15:a)
 }
 liveUpdate()
}
function duplicateSet(items,f=1,offset=12){
 const copies=items.map(l=>({...l,x:l.x*f+offset,y:l.y*f+offset,w:l.w*f,h:l.h*f}))
 mark();layers.push(...copies);chooseArt(copies);changed()
}
function removeSelected(){
 const set=selectedArt()
 if(!set)return deleteLayer(sel)
 if(!ready||drag||loading)return
 mark();layers=layers.filter(l=>!set.includes(l));chooseArt([]);changed()
 toast(set.length+' layers deleted · Ctrl Z to undo')
}
function selectionUI(){
 const set=selectedArt()
 $('multiPanel').hidden=!set
 $('selectAllArt').disabled=!layers.some(eligibleArt)
 if(!set)return
 $('edit').hidden=true
 $('toolName').textContent=set.length+' layers selected'
 $('hint').textContent='Drag to move selection · Ctrl-click to toggle · Esc to deselect'
 $('lock').disabled=$('up').disabled=$('down').disabled=true
}
