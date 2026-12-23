// Orthographic, depth-buffered surface renderer. Keep the native DSM grid and
// interpolate texture and light within each triangle. Units on all axes are metres.
function drawTerrain(canvas,data,model,span,centre,diameter,rotation,tilt,vertical,light,texture,incidence=false,mix=.58,viewWidth=0,camera=null,settled=false){
 const ctx=canvas.getContext('2d')
 const ratio=viewWidth?Math.min(1,(settled?1920:960)/canvas.clientWidth,(settled?1360:680)/canvas.clientHeight):Math.min(1.6,window.devicePixelRatio||1,1630/canvas.clientWidth)
 const W=canvas.width=Math.round(canvas.clientWidth*ratio)
 const H=canvas.height=Math.round(canvas.clientHeight*ratio)
 if(!W||!H)return
 const N=model.n,cell=span/N
 const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
 const rad=Math.PI/180
 // Keep the camera continuous even below one DEM cell. Interpolation does
 // not add terrain detail. Texture and annotations use this same patch.
 const world=clamp(diameter,60,Math.min(span-cell,14000))
 const half=clamp(Math.ceil(world/cell/2),2,viewWidth&&!settled?64:200),size=2*half+1,step=world/(2*half)
 const [west,top]=centre.map(v=>clamp(v-world/2,cell/2,span-world-cell/2))
 function heightAt(x,y){
  const u=clamp(x/cell-.5,0,N-1),v=clamp(y/cell-.5,0,N-1)
  const i=Math.min(Math.floor(u),N-2),j=Math.min(Math.floor(v),N-2),p=j*N+i
  const a=u-i,b=v-j
  return (data[p]*(1-a)+data[p+1]*a)*(1-b)+(data[p+N]*(1-a)+data[p+N+1]*a)*b
 }
 const rgba=texture?.([west,top],world)
 const tex=rgba?.data,tw=rgba?.width
 const co=Math.cos(rotation),si=Math.sin(rotation)
 const up=Math.sin(tilt*rad),down=Math.cos(tilt*rad)
 const az=((light?.azimuth??0)+model.north)*rad,el=(light?.elevation??0)*rad
 const dx=Math.cos(el)*Math.sin(az),dy=-Math.cos(el)*Math.cos(az),dz=Math.sin(el)
 let low=Infinity,high=-Infinity
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
  const h=heightAt(west+i*step,top+j*step);low=Math.min(low,h);high=Math.max(high,h)
 }
 const extent=world*(Math.abs(co)+Math.abs(si))
 const scale=viewWidth?W/viewWidth:.94*Math.min(W/extent,H/(extent*down+(high-low)*vertical*up))
 canvas.dataset.panScale=String(ratio/scale)
 const vertices=[]
 const palette=[[36,87,104],[69,123,128],[110,155,142],[175,186,149],[213,197,160],[236,232,218]]
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
  const east=west+i*step,south=top+j*step,h=heightAt(east,south)
  const x=camera?east-camera[0]:(i-half)*step,y=camera?south-camera[1]:(j-half)*step,z=(h-(high+low)/2)*vertical
  const flow=x*si+y*co
  const gx=(heightAt(east+cell,south)-heightAt(east-cell,south))/(2*cell)
  const gy=(heightAt(east,south+cell)-heightAt(east,south-cell))/(2*cell)
  const normal=(dz-dx*gx-dy*gy)/Math.hypot(1,gx,gy)
  const shade=!incidence&&light?.elevation>0?.36+.87*Math.max(0,normal):1
  const t=(h-low)/Math.max(high-low,1)*4.999,f=Math.floor(t)
  const colour=palette[f].map((c,b)=>(c+(palette[f+1][b]-c)*(t-f))*shade)
  vertices.push({x:W*.5+(x*co-y*si)*scale,y:H*.5+(flow*down-z*up)*scale,
   d:flow*up+z*down,u:i/(size-1),v:j/(size-1),colour,shade,sun:Math.max(0,normal)})
 }
 const pixels=ctx.createImageData(W,H),buffer=pixels.data
 const depth=new Float32Array(W*H).fill(-Infinity)
 function triangle(a,b,c){
  const u=b.x-a.x,v=b.y-a.y,s=c.x-a.x,t=c.y-a.y,det=u*t-v*s
  if(Math.abs(det)<.00001)return
  const xmin=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x))),xmax=Math.min(W-1,Math.ceil(Math.max(a.x,b.x,c.x)))
  const ymin=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y))),ymax=Math.min(H-1,Math.ceil(Math.max(a.y,b.y,c.y)))
  for(let y=ymin;y<=ymax;y++)for(let x=xmin;x<=xmax;x++){
   const p=((x-a.x)*t-(y-a.y)*s)/det,q=(u*(y-a.y)-v*(x-a.x))/det,r=1-p-q
   if(p<-.00001||q<-.00001||r<-.00001)continue
   const z=r*a.d+p*b.d+q*c.d,k=y*W+x
   if(z<=depth[k])continue
   depth[k]=z
   let pixel=-1
   if(tex){
    const i=Math.round((tw-1)*(a.u*r+b.u*p+c.u*q))
    const j=Math.round((tw-1)*(a.v*r+b.v*p+c.v*q))
    if(tex[(j*tw+i)*4+3])pixel=(j*tw+i)*4
   }
   const shade=a.shade*r+b.shade*p+c.shade*q
   for(let band=0;band<3;band++)buffer[k*4+band]=pixel>=0?tex[pixel+band]*shade:
    a.colour[band]*r+b.colour[band]*p+c.colour[band]*q
   if(incidence){
    const t=a.sun*r+b.sun*p+c.sun*q
    buffer[k*4]=(1-mix)*buffer[k*4]+mix*(26+229*t)
    buffer[k*4+1]=(1-mix)*buffer[k*4+1]+mix*(68+143*t)
    buffer[k*4+2]=(1-mix)*buffer[k*4+2]+mix*(151-69*t)
   }
   buffer[k*4+3]=255
  }
 }
 for(let y=1;y<size;y++)for(let x=1;x<size;x++){
  const k=y*size+x,a=vertices[k-size-1],b=vertices[k-size],c=vertices[k],d=vertices[k-1]
  triangle(a,b,d);triangle(b,c,d)
 }
 ctx.putImageData(pixels,0,0)
 if(incidence){
  // Project the same true-scale vector as the camera. It vanishes head-on.
  const x=dx*co-dy*si,y=(dx*si+dy*co)*down-dz*up
  const centrePoint=vertices[half*size+half]
  const projection=Math.hypot(x,y)
  const maxLength=Math.min(150*ratio,W*.30,H*(H/ratio<440?.18:.30))
  const length=projection<.08?0:Math.max(36*ratio,projection*maxLength)
  ctx.save()
  ctx.translate(centrePoint.x,centrePoint.y)
  ctx.rotate(Math.atan2(y,x));ctx.scale(ratio,ratio)
  const end=length/ratio
  ctx.lineJoin='round';ctx.lineCap='round'
  ctx.beginPath()
  if(end>32){
   ctx.moveTo(end-14,0);ctx.lineTo(3,0)
   ctx.moveTo(12,-5);ctx.lineTo(3,0);ctx.lineTo(12,5)
   ctx.translate(end,0)
  }else{
   ctx.arc(0,0,9,0,2*Math.PI)
   ctx.moveTo(1,0);ctx.arc(0,0,1,0,2*Math.PI)
  }
  for(let n=0;n<8;n++){
   ctx.rotate(Math.PI/4);ctx.moveTo(11,0);ctx.lineTo(15,0)
  }
  for(const [ink,width] of [['#091923',5],['#fff3b3',2]]){
   ctx.strokeStyle=ink;ctx.lineWidth=width;ctx.stroke()
  }
  if(end>32){
   ctx.beginPath();ctx.arc(0,0,7,0,2*Math.PI)
   ctx.fillStyle='#ffcf47';ctx.fill();ctx.strokeStyle='#091923';ctx.stroke()
  }
  ctx.restore()
 }
 // Project label anchors with the actual two triangles in each mesh quad.
 function locate([east,south]){
  const u=(east-west)/step,v=(south-top)/step
  if(u<0||v<0||u>=size-1||v>=size-1)return null
  const i=Math.floor(u),j=Math.floor(v),k=j*size+i
  const x=u-i,y=v-j,first=x+y<=1
  const a=vertices[first?k:k+size+1],b=vertices[k+1],c=vertices[k+size]
  const p=first?x:1-y,q=first?y:1-x
  const coordinate=key=>a[key]*(1-p-q)+b[key]*p+c[key]*q
  const X=coordinate('x'),Y=coordinate('y')
  const front=depth[Math.round(Y)*W+Math.round(X)]
  if(front-coordinate('d')>Math.max(3,3/scale))return null
  return [X/ratio,Y/ratio]
 }
 return {low,high,world,ratio,locate,cosine:vertices[half*size+half].sun}
}

// A shared reader for local research and the isolated public calculation service.
;(async function(){
 const q=(id       )    =>document.getElementById(id)
 const all=(selector       )      =>Array.from(document.querySelectorAll('#analysis '+selector))
 const listen=(id       ,event       ,fn         )=>q(id).addEventListener(event,fn)
 const click=(id       ,fn         )=>listen(id,'click',fn)
 const txt=(id       ,value       )=>q(id).textContent=value
 const flag=(el    ,value        )=>el.setAttribute('aria-pressed',String(value))
 const keep=(v       ,lo       ,hi       )=>Math.max(lo,Math.min(hi,v))
 const colours=['#ffbe73','#71e2dd','#feb3e3','#aebdff','#bde888','#ff9788','#ead99b','#b6edef']
 const node=(name       ,text='')=>{const el=document.createElement(name);el.textContent=text;return el}
 const button=(label       ,action         )=>{const el=node('button',label);el.onclick=()=>action();return el}
 const setBusy=(s='')=>{txt('busy',s);q('busy').hidden=!s}
 const canvas=q('flat-map'),ctx=canvas.getContext('2d')
 const {records,common,span,version,optical,issue,blueGold,temporalGrid,differenceStops,layers:geo,stepK}=await fetch('study/map.json').then(r=>r.json())
 const publicScenes=JSON.parse(q('data').textContent).scenes
 const opticalName='Airbus Pléiades Neo'+(optical?.spacecraft?' '+optical.spacecraft:'')
 const opticalDate=optical?new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(optical.date+'T00:00:00Z')):''
 const tiles=new Set(optical?.tiles||[]),cache=new Map(),storage='onn-study-'+version
 // This night capture has complete retained coverage of all seven supplied focus polygons.
 const opening=geo.annotations?.places?.length?'s-20260805-184436':'s-20260806-183009'
 let idx=Math.max(0,records.findIndex(s=>s.id===opening)),mode='local',image    =null,job=0
 let shapes      =[],labels      =[],saved    ={},featureLayer    =null,nextId=1
 try{saved=JSON.parse(localStorage.getItem(storage)||'{}')}catch{}
 if(saved.version===version){
  q('remember').checked=true
  labels=saved.labels||[]
  idx=keep(saved.idx||0,0,records.length-1)
 }
 function store(){
  try{
   if(q('remember').checked)localStorage.setItem(storage,JSON.stringify({version,idx,labels,referencePolygon,bookmarks,matches,angle,water:waterState(),locked:autoLock?null:locked,checks,shapes:shapes.map(({type,points,name,id})=>({type,points,name,id}))}))
   else localStorage.removeItem(storage)
  }catch{txt('hint','This browser cannot store selections. Keep the tab open.')}
 }
 const current=()=>records[idx]
 let mapView='capture'
 const field=()=>mapView==='capture'?current().grid:temporalGrid
 let seriesFilter='all'
 let width=0,height=0,ratio=1,cx=span/2,cy=span/2,metres=5,tool='point',drawing           =[],cursor    =null
 let start    =null,pinch    =null,ticket=0,keyboard=false,initial=true
 const pointers=new Map()
 let angle=Number.isFinite(saved.angle)?saved.angle:0
 const rotation=()=>angle*Math.PI/180
 const rotated=([x,y],a)=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)]
 const screen=([x,y])=>{
  const [a,b]=rotated([x-cx,y-cy],rotation())
  return [a/metres+width/2,b/metres+height/2]
 }
 const offset=([x,y])=>rotated([(x-width/2)*metres,(y-height/2)*metres],-rotation())
 const world=at=>{
  const [dx,dy]=offset(at)
  return [keep(cx+dx,0,span),keep(cy+dy,0,span)]
 }

 function turn(degrees,precise=false){
  angle=+((((precise?degrees:Math.round(degrees))%360)+360)%360).toFixed(2)
  txt('turn-north',angle+'°')
  q('turn-north').setAttribute('aria-label',angle+'° · Reset map to grid north')
  q('needle').style.transform='rotate('+angle+'deg)'
  q('terrain-needle').style.transform=q('needle').style.transform
  const sun=current().sun
  q('sun-marker').hidden=!(geo.terrain&&sun?.elevation>0&&sun.azimuth!=null)
  if(!q('sun-marker').hidden)q('sun-marker').style.transform='rotate('+(angle+geo.terrain.north+sun.azimuth)+'deg)'
  view()
 }
 click('turn-back',()=>{turn(angle-15);store()})
 click('turn-next',()=>{turn(angle+15);store()})
 click('turn-north',()=>{turn(0);store()})
 const pointer=e=>{const b=canvas.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]}
 function view(){
  if(!ticket)ticket=requestAnimationFrame(()=>{ticket=0;paint()})
 }
 function centre(fit=false){
  if(fit)q('terrain-width').value='0'
  const g=field()
  cx=g.x+g.w*g.dx/2;cy=g.y+g.h*g.dy/2
  metres=fit?Math.max((Math.abs(Math.cos(rotation()))*g.w*g.dx+Math.abs(Math.sin(rotation()))*g.h*g.dy)/width,(Math.abs(Math.sin(rotation()))*g.w*g.dx+Math.abs(Math.cos(rotation()))*g.h*g.dy)/height)*1.03:Math.min(g.w*g.dx/width,g.h*g.dy/height)*.63
  view()
 }
 function resize(){
  const oldWidth=width,oldHeight=height
  width=canvas.clientWidth;height=canvas.clientHeight
  if(!width||!height)return
  ratio=Math.min(2,window.devicePixelRatio||1)
  canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio)
  if(initial){initial=false;centre()}
  // The actual canvas size can change after the window resize callback.
  if(tourActive()&&routeViews.length&&(oldWidth!==width||oldHeight!==height)){
   for(let i=0;i<3;i++){
    const target=groupView(i,width,height,'story')
    if(target)routeViews[i+1]=target
   }
   paintFlight(flightPosition)
  }
  view()
 }
 function zoom(factor       ,at=[width/2,height/2]){
  const widthSelect=q('terrain-width')
  if(!surface.hidden){
   const currentWidth=terrainSpan()
   const next=widthSelect.selectedIndex+(factor>1?-1:1)
   if(+widthSelect.value&&next>=1&&next<widthSelect.options.length){
    widthSelect.selectedIndex=next
   }else{
    widthSelect.value='0'
    metres=keep(currentWidth/factor,60,14000)/Math.max(1,Math.min(width,height))
   }
   delayTerrain();return
  }
  const p=world(at)
  metres=keep(metres/factor,.15,Math.min(48,span/Math.min(width,height)))
  const [ox,oy]=offset(at)
  cx=keep(p[0]-ox,0,span);cy=keep(p[1]-oy,0,span)
  view()
 }
 let tileRevision=0
 function tile(name){
  if(!tiles.has(name))return
  let im=cache.get(name)
  if(!im){
   im=Object.assign(new Image(),{crossOrigin:'anonymous'})
   im.onload=()=>{tileRevision++;view()}
   im.onerror=()=>txt('hint','An optical tile could not load. Try resetting the view.')
   im.src='read/rgb-'+name+'.webp?v='+version
   cache.set(name,im)
  }else{cache.delete(name);cache.set(name,im)}
  if(cache.size>240)cache.delete(cache.keys().next().value)
  return im.complete&&im.naturalWidth?im:null
 }
 function backdrop(ctx,x0,y0,x1,y1,resolution){
  if(!optical||!q('base').checked)return
  const level=keep(Math.ceil(Math.log2(span/512/resolution*Math.min(1.4,ratio))),0,optical.maxZoom)
  const size=span/2**level
  ctx.imageSmoothingEnabled=true
  for(let i=Math.floor(x0/size);i<=x1/size;i++){
   for(let j=Math.floor(y0/size);j<=y1/size;j++){
    const x=i*size,y=j*size,w=size+.42*resolution
    const im=tile(level+'-'+i+'-'+j)
    if(im)ctx.drawImage(im,x,y,w,w)
    else if(level>0&&i>=0&&j>=0){
     const preview=tile((level-1)+'-'+(i>>1)+'-'+(j>>1))
     if(preview)ctx.drawImage(preview,(i%2)*256,(j%2)*256,256,256,x,y,w,w)
    }
   }
  }
 }
 const rect=([a,b])=>[a,[b[0],a[1]],b,[a[0],b[1]]]
 function path(points,closed=true){
  ctx.beginPath()
  points.forEach((v,i)=>{const [x,y]=screen(v);if(!i)ctx.moveTo(x,y);else ctx.lineTo(x,y)})
  if(closed)ctx.closePath()
 }
 const placed           =[]
 function badge(p,text,color){
  const [x,y]=screen(p)
  ctx.font='600 13px Sans, sans-serif'
  if(x<0||y<0||x>width||y>height)return
  const limit=Math.min(width*.7,300)
  if(ctx.measureText(text).width>limit){
   while(text.length>1&&ctx.measureText(text+'…').width>limit)text=text.slice(0,-1)
   text+='…'
  }
  const tw=ctx.measureText(text).width+14
  const bx=keep(x,tw/2+3,width-tw/2-3)
  let by=null
  // Keep the sample name clear of the date, range, and key on small maps.
  for(const candidate of [y-35,y+14,y-63,y+42,y-91,y+70,y+98,y-119,y+126,y-147]){
   if(candidate<4||candidate+25>height)continue
   if(placed.every(([a,b,c,h=22])=>Math.abs(a-bx)>(tw+c)/2+4||candidate+25<b||b+h+3<candidate)){by=candidate;break}
  }
  if(by===null)return
  placed.push([bx,by,tw])
  if(by!==y-35||bx!==x){
   ctx.strokeStyle=color;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(bx,by+11);ctx.stroke()
  }
  ctx.fillStyle='#061421eb';ctx.strokeStyle=color;ctx.lineWidth=1.5
  ctx.beginPath();ctx.roundRect(bx-tw/2,by,tw,22,4);ctx.fill();ctx.stroke()
  ctx.fillStyle=color;ctx.textAlign='center';ctx.fillText(text,bx,by+15)
 }
 function drawShape(type,points,color,name='',fill=true){
  if(!points.length)return
  const area=type==='rectangle'&&points.length===2?rect(points):points
  path(area)
  ctx.strokeStyle='#061421';ctx.lineWidth=4;ctx.stroke()
  if(fill){ctx.fillStyle=color+'30';ctx.fill()}
  ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke()
  for(const p of area){
   const [x,y]=screen(p)
   ctx.beginPath();ctx.arc(x,y,type==='point'?5:3.5,0,Math.PI*2)
   ctx.lineWidth=2;ctx.strokeStyle='#061421';ctx.fillStyle=color;ctx.fill();ctx.stroke()
  }
  if(name)badge(points[0],name,color)
 }
 const roadsOn=()=>featureLayer&&q('roads').checked
 function drawRoads(c,extent,res){
  if(!roadsOn())return
  const [x0,y0,x1,y1]=extent
  c.save()
  c.lineCap=c.lineJoin='round'
  const fine=keep(1.35/Math.sqrt(res),.6,1.3)
  for(const f of featureLayer.roads){
   const [l,t,r,b]=f.box
   if(l>x1||r<x0||t>y1||b<y0)continue
   c.lineWidth=(fine+1.1)*res;c.strokeStyle='#05162675';c.stroke(f.line)
   c.lineWidth=fine*res;c.strokeStyle='#fff4c792';c.stroke(f.line)
  }
  c.restore()
 }
 async function loadRoads(){
  if(!optical?.features||featureLayer)return
  try{
   const response=await fetch('study/features.json')
   if(!response.ok)throw Error()
   const layer=await response.json()
   for(const f of layer.roads){
    const xx=f.map(p=>p[0]),yy=f.map(p=>p[1])
    f.box=[Math.min(...xx),Math.min(...yy),Math.max(...xx),Math.max(...yy)]
    f.line=new Path2D()
    f.forEach(([x,y],i)=>i?f.line.lineTo(x,y):f.line.moveTo(x,y))
   }
   featureLayer=layer;tileRevision++;view()
  }catch{q('roads').checked=false;txt('osm-note','Road network unavailable.');view()}
 }
 const pyongyang=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZone:'Asia/Pyongyang'})
 const local=s=>pyongyang.format(new Date(s.t))
 const lightName=s=>s.sun?.elevation==null?'Sun unknown':s.sun.elevation>0?'Day':s.sun.elevation===0?'Horizon':'Night'
 const deg=v=>Number.isFinite(v)?v.toFixed(1)+'°':'unavailable'
 function stampLayer(){
  const requested=q('thermal').checked&&+q('alpha').value>0
  const show=requested&&!blockedBaseline()
  const s=current(),sun=s.sun
  const label=node('b',show?lightName(s):q('base').checked?'Optical':'Hidden')
  label.dataset.light=show?lightName(s):'Optical'
  q('map-date').replaceChildren(label,node('strong',show?local(s)+' · Pyongyang':q('base').checked?opticalName+' · '+opticalDate:blockedBaseline()?'Thermal layer unavailable':'Thermal opacity is zero'),
   node('small',show?s.stamp+'  /  Sun '+deg(sun?.elevation):'SatVu hidden · '+lightName(s)+' · '+local(s)))
  txt('angles','SatVu metadata · Solar elevation '+deg(sun?.elevation)+' · Solar azimuth '+deg(sun?.azimuth)+' · Sensor azimuth '+deg(sun?.sensorAzimuth)+' · Sensor off nadir '+deg(sun?.offNadir)+'. Pyongyang local time uses UTC+9 for these acquisitions.')
  if(show&&meanLayer())stampAverage()
  if(show&&stepK)q('map-date').append(node('small','Interactive grid · '+stepK+' K increments'))
  if(requested&&blockedBaseline()){
   const message=node('small',pendingProfile?'Finding shared cells…':'Δ unavailable · Check reference area')
   message.className='clip-alert';q('map-date').append(message)
  }
  if(show&&deltaLayer())label.textContent=(centredMap()?'Norm. Δ · ':'Δ · ')+lightName(s)
  if(layerKeyFor(s)===image?.dataset?.record&&image.dataset.clip)clipWarning('A',image.dataset.clip.split(','))
  turn(angle,true)
  q('alpha').disabled=!q('thermal').checked
  updateReadings()
 }
 const bookmarks=saved.bookmarks||[]
 const matches=saved.matches||{}
 const sourceRows=all('.source-row')
 const sourceName=row=>row.querySelector('strong').textContent
 const usable=m=>m?.p&&['proposed','reviewed'].includes(m.status)
 const statusName={proposed:'Proposed',reviewed:'Reviewed by me',unresolved:'Unresolved',rejected:'Rejected'}
 let draftMatch=null
 function describeMatch(){
  const p=!!draftMatch.p
  txt('match-detail',p?'Your location is set. Moving a marker returns it to proposed status.':'No position assigned. The report supports the description only.')
  q('match-view').hidden=q('match-clear').hidden=!p
  txt('match-position',p?'Move marker':'Place on map')
 }
 function syncMatches(){
  for(const row of sourceRows){
   const m=matches[sourceName(row)]
   row.querySelector('.match-state').textContent=m?statusName[m.status]+(usable(m)?' · '+m.confidence:''):'No extra marker'
   row.querySelector('button').textContent=m?'Edit review':'Review'
  }
  for(const pane of all('.guide-pane')){
   const entries=Array.from(pane.querySelectorAll('.source-row'),row=>matches[sourceName(row)]?.status)
   const count=status=>entries.filter(s=>s===status).length
   const complete=count('rejected')+count('reviewed')
   pane.querySelector('.review-progress').textContent=entries.length+' source entries · '+count('proposed')+' proposed · '+complete+' reviewed'
  }
 }
 for(const row of sourceRows)row.querySelector('button').onclick=()=>{
  const name=sourceName(row)
  stopPlay()
  draftMatch={name,...matches[name]}
  const log=q('match-history'),list=log.querySelector('ol')
  const history=matches[name]?[...(draftMatch.history||[]),draftMatch]:[]
  log.open=false;log.hidden=!history.length
  list.replaceChildren(...history.reverse().map(rev=>node('li',[
   rev.updated?new Date(rev.updated).toISOString().slice(0,16).replace('T',' ')+' UTC':'Earlier review',
   statusName[rev.status],rev.confidence,rev.note
  ].filter(Boolean).join(' · '))))
  txt('match-title',name)
  txt('match-description',row.querySelector('p').textContent)
  q('match-citations').replaceChildren(row.querySelector('small').cloneNode(true))
  q('match-choice').value=draftMatch.status||'unresolved'
  q('match-confidence').value=draftMatch.confidence||'Unassessed'
  q('match-note').value=draftMatch.note||''
  describeMatch();q('match-dialog').showModal()
 }
 function flat(){
  if(!q('terrain-stage').hidden)q('relief').click()
 }
 click('match-position',()=>{
  q('match-dialog').close()
  flat();choose('review')
  txt('review-message','Proposed position · '+draftMatch.name)
  q('atlas').scrollIntoView({block:'nearest'});q('atlas').focus({preventScroll:true})
 })
 click('review-cancel',()=>choose('move'))
 click('match-view',()=>{
  q('match-dialog').close();flat();[cx,cy]=draftMatch.p
  q('atlas').scrollIntoView({block:'nearest'});view()
 })
 click('match-clear',()=>{
  draftMatch.p=null;q('match-choice').value='unresolved';q('match-confidence').value='Unassessed';describeMatch()
 })
 click('close-match',()=>q('match-dialog').close())
 q('match-form').onsubmit=e=>{
  e.preventDefault()
  const status=q('match-choice').value,confidence=q('match-confidence').value,note=q('match-note').value.trim()
  if(['proposed','reviewed'].includes(status)&&!draftMatch.p){txt('match-detail','Set a position first or save as unresolved.');return}
  if(status==='reviewed'&&(!note||confidence==='Unassessed')){txt('match-detail','Record a confidence level and your reason for accepting this match.');return}
  const previous=matches[draftMatch.name],history=[...(previous?.history||[])]
  if(previous){
   const {status,updated,confidence,note}=previous
   history.push({status,updated,confidence,note})
  }
  matches[draftMatch.name]={p:draftMatch.p||null,status,confidence,note,updated:Date.now(),history}
  q('names').checked=true;q('match-dialog').close();syncMatches();view();store()
 }
 syncMatches()
 const panes=all('[data-topic],#manage-views')
 panes.forEach(b=>b.onclick=()=>{
  const wasOpen=b.getAttribute('aria-expanded')==='true'
  for(const toggle of panes){
   const open=toggle===b&&!wasOpen
   toggle.setAttribute('aria-expanded',String(open))
   q(toggle.getAttribute('aria-controls')).hidden=!open
   if(open&&toggle.dataset.topic!==undefined){
    const slot=+toggle.dataset.topic
    const graph=q('guide-'+slot).querySelector('.focus-plot')
    if(graph)fillMini(graph,slot)
    const saved=savedFor(slot)
    if(saved||areaGroups[slot]?.length){
     pickedPlace=null;ensureAnnotations()
     flyToView(groupView(slot,width,height))
    }else{
     const points=Array.from(q('guide-'+slot).querySelectorAll('.source-row')).map(row=>matches[sourceName(row)]).filter(usable).map(m=>m.p)
     if(points.length){
      const ext=[0,1].map(i=>[Math.min(...points.map(p=>p[i])),Math.max(...points.map(p=>p[i]))])
      flyToView({cx:(ext[0][0]+ext[0][1])/2,cy:(ext[1][0]+ext[1][1])/2,angle,
       metres:Math.max(2,1.35*Math.hypot(ext[0][1]-ext[0][0],ext[1][1]-ext[1][0])/Math.min(width,height))})
     }
    }
   }
  }
 })
 function goTo(item){
  flyToView(item)
 }
 function saveFocus(i){
  const existing=savedFor(i)
  const item={slot:i,name:panes[i].textContent+' · my view',cx,cy,metres,angle,viewSpan:metres*Math.min(width,height)}
  if(i>0){
   item.extent=extents[i]
   item.name=focusTitle(i)+' · my view'
  }
  const fitted=fitPlaces(studyItems(areaGroups[i]),width,height)
  if(fitted)item.zoomRatio=metres/fitted.metres
  if(existing)Object.assign(existing,item)
  else bookmarks.push(item)
  showViews();store()
 }
 all('[data-focus-slot]').forEach((btn,i)=>btn.onclick=()=>saveFocus(i))
 function showViews(){
  all('[data-focus-go]').forEach((btn,i)=>{
   const item=savedFor(i)
   btn.hidden=!item
   btn.onclick=()=>goTo(item)
   all('[data-focus-slot]')[i].textContent=item?'Update my view':'Save current view'
  })
  const list=q('bookmark-list')
  list.replaceChildren()
  for(const item of bookmarks){
   const pair=node('div')
   const go=button(item.name,()=>goTo(item))
   const remove=button('×',()=>{bookmarks.splice(bookmarks.indexOf(item),1);showViews();store()})
   remove.setAttribute('aria-label','Remove view '+item.name)
   pair.append(go,remove);list.append(pair)
  }
 }
 q('view-form').onsubmit=e=>{
  e.preventDefault()
  const name=q('view-title').value.trim()
  if(!name)return
  bookmarks.push({name,cx,cy,metres,angle})
  q('view-title').value=''
  showViews();store()
 }
 let mask    =null,indexValues    =null,maskTask=0
 const legend={ndvi:[[160,82,53],[230,226,194],[0,121,67]],ndwi:[[163,99,44],[234,229,199],[0,109,212]]}
 const maskMode=()=>q('index-layer').value
 const indexHelp=()=>{
  const desc=maskMode()==='ndvi'?'NDVI = (near infrared − red) / (near infrared + red). Higher values often indicate green vegetation. Sparse winter cover can be hard to distinguish.':
    maskMode()==='ndwi'?'NDWI = (green − near infrared) / (green + near infrared). Water often appears blue. Built surfaces or shade can give similar values.':'Select a layer to compare surface cover with the thermal image.'
  txt('index-help',desc+' '+opticalName+' · '+opticalDate+' · '+geo.indices.step+' m grid.')
 }
 if(geo.indices){
  q('surface').hidden=false
  indexHelp()
 }
 listen('index-opacity','input',()=>{txt('index-out',q('index-opacity').value+'%');view()})
 listen('index-layer','change',async()=>{
  const mode=maskMode(),job=++maskTask
  mask=null;indexValues=null
  q('index-key').hidden=mode==='off'
  indexHelp();view()
  if(mode==='off')return
  const ramp=legend[mode]
  q('index-key').classList.toggle('water',mode==='ndwi')
  txt('index-value','Loading optical index…')
  try{
   const img=Object.assign(new Image(),{crossOrigin:'anonymous'})
   img.src='study/'+mode+'.png'
   await img.decode()
   if(job!==maskTask)return
   const c=document.createElement('canvas'),n=geo.indices.n
   c.width=n;c.height=n
   const m=c.getContext('2d',{willReadFrequently:true})
   m.drawImage(img,0,0)
   const frame=m.getImageData(0,0,n,n),bytes=frame.data
   const lookup=new Uint8ClampedArray(1024)
   for(let code=1;code<=255;code++){
    const v=(code-128)/127,t=keep(1+v/.4,0,2),j=t<1?0:1
    for(let b=0;b<3;b++)lookup[4*code+b]=ramp[j][b]+(ramp[j+1][b]-ramp[j][b])*(t-j)
    lookup[4*code+3]=255
   }
   const pixels=new Uint32Array(bytes.buffer),colours=new Uint32Array(lookup.buffer)
   indexValues=new Uint8Array(n*n)
   for(let i=0;i<pixels.length;i++){
    const code=bytes[i*4]
    indexValues[i]=code;pixels[i]=colours[code]
   }
   m.putImageData(frame,0,0)
   mask=c;view()
  }catch{if(job===maskTask)txt('index-value','Could not open this layer.')}
 })
 function indexReadout(){
  if(!indexValues)return
  const n=geo.indices.n,[x,y]=(cursor||[cx,cy]).map(v=>Math.floor(v/span*n))
  const code=x>=0&&x<n&&y>=0&&y<n?indexValues[y*n+x]:0
  txt('index-value',maskMode().toUpperCase()+(cursor?' at cursor · ':' at centre · ')+(code?((code-128)/127).toFixed(2):'No coverage'))
 }
 function rasters(context,extent,res,opacity=Number(q('alpha').value)){
  const [l,t,r,b]=extent
  backdrop(context,l,t,r,b,res)
  const g=field()
  if(image&&q('thermal').checked){
   context.globalAlpha=opacity/100
   context.imageSmoothingEnabled=res>g.dx*.75
   context.drawImage(image,g.x,g.y,g.w*g.dx,g.h*g.dy)
  }
  if(mask&&!compare&&!tourActive()){
   context.imageSmoothingEnabled=false
   context.globalAlpha=Number(q('index-opacity').value)/100
   context.drawImage(mask,0,0,span,span)
  }
  context.globalAlpha=1
 }
 const stage=q('mountains'),surface=q('terrain-panel')
 let heights=null,reliefJob=0,orbit=null
 const textureCanvas=document.createElement('canvas')
 textureCanvas.width=textureCanvas.height=1024
 const textureContext=textureCanvas.getContext('2d',{willReadFrequently:true})
 function drape([x,y],size){
  const n=textureCanvas.width
  const c=textureContext
  c.resetTransform();c.clearRect(0,0,n,n);c.scale(n/size,n/size);c.translate(-x,-y)
  rasters(c,[x,y,x+size,y+size],size/n)
  drawRoads(c,[x,y,x+size,y+size],size/n)
  inkPlaces(c,size/n,focusItems())
  return c.getImageData(0,0,n,n)
 }
 function terrainSpan(){
  return keep(+q('terrain-width').value||Math.max(1,Math.min(width,height))*metres,60,Math.min(14000,span-span/geo.terrain.n))
 }
 function delayTerrain(){
  if(surface.hidden||!heights||reliefJob)return
  reliefJob=window.setTimeout(()=>{
   reliefJob=0
   if(surface.hidden||!stage.clientWidth)return
   const light=q('light').value,tilt=+q('pitch').value,scale=+q('exaggeration').value
   const sun=current().sun
   const day=sun?.elevation>0&&sun?.azimuth!=null
   const incidence=day&&q('terrain-sun').checked
   const source=incidence?sun:light==='studio'?{elevation:39,azimuth:310}:light==='solar'&&day?sun:null
   const imagery=q('drape').value==='map'
   const {low,high,world,cosine,ratio:pixelRatio,locate}=drawTerrain(stage,heights,geo.terrain,span,[cx,cy],terrainSpan(),rotation(),tilt,scale,source,imagery?drape:null,incidence,+q('sun-mix').value/100)
   const overlay=stage.getContext('2d')
   overlay.save();overlay.scale(pixelRatio,pixelRatio)
   labelPlaces(overlay,locate,stage.clientWidth,stage.clientHeight,focusItems(),true,!imagery)
   overlay.restore()
   if(incidence){
    txt('slope-reading','Incidence cosine at patch centre · '+cosine.toFixed(2)+' / 1')
    const stamp=q('map-date')
    q('incidence-key').style.top=stamp.offsetTop+stamp.offsetHeight+5+'px'
   }
   q('height-key').hidden=imagery||incidence
   txt('low-m',Math.round(low)+' m');txt('high-m',Math.round(high)+' m')
   txt('tilt-out',tilt+'°')
   txt('terrain-caption',(cameraMode==='capture'?'Sensor · ':cameraMode==='sun'?'Sun · ':'')+angle+'° rotation · '+(world/1000).toFixed(2)+' km square · '+scale+'× height')
   const note=incidence?'Estimated sunlight on slopes for the selected capture.':light==='studio'?'Illustrative light from the north-west.':light==='none'?'Unshaded.':day?'Sun direction at capture. Simplified slope illumination.':sun?.elevation<0?'Sun below horizon. Direct solar shading disabled.':'No usable solar direction. Unshaded.'
   txt('relief-note',local(current())+' Pyongyang · '+note+' Elevation '+Math.round(low)+'–'+Math.round(high)+' m (EGM2008). '+(imagery?'Where imagery is missing, relief colours show through.':'Green to sand shows low to high elevations in this view.'))
  },orbit?16:55)
 }
 let loadingHeights=null,heightLayer=null,layerKey='',demRange=[]
 async function getHeights(){
  if(heights)return true
  if(!loadingHeights)loadingHeights=fetch('study/terrain.bin').then(async r=>{
   const data=new Float32Array(await r.arrayBuffer())
   if(!r.ok||data.length!==geo.terrain.n**2)throw Error()
   let lo=Infinity,hi=-Infinity
   for(const h of data){
    if(!Number.isFinite(h))throw Error()
    lo=Math.min(h,lo);hi=Math.max(h,hi)
   }
   demRange=[Math.floor(lo),Math.ceil(hi)];heights=data
  }).finally(()=>{loadingHeights=null})
  try{await loadingHeights;return true}catch{return false}
 }
 async function rebuildHeight(){
  const mode=q('height-mode').value
  const sun=current().sun
  q('height-settings').hidden=mode==='off'
  q('height-opacity').disabled=mode==='sun'&&!(sun?.elevation>0&&sun?.azimuth!=null)
  if(!geo.terrain||mode==='off'){heightLayer=null;layerKey='';view();return}
  if(!heights){
   txt('height-description','Loading height grid…')
   if(!await getHeights()){txt('height-description','Height grid unavailable. Try switching this layer off and on.');return}
   return rebuildHeight()
  }
  const key=mode==='sun'?mode+current().id:mode
  if(key===layerKey)return
  layerKey=key
  if(q('height-opacity').disabled){
   heightLayer=null
   txt('height-description',sun?.elevation<0?'Sun below horizon. Direct solar illumination is absent.':'Solar direction unavailable.')
   view();return
  }
  const [lo,hi]=demRange
  const s=mode==='sun'?sun:{azimuth:310,elevation:40}
  const a=(s.azimuth+geo.terrain.north)*Math.PI/180,e=s.elevation*Math.PI/180
  const sx=Math.sin(a)*Math.cos(e),sy=-Math.cos(a)*Math.cos(e),sz=Math.sin(e)
  const n=geo.terrain.n,cell=span/n
  const c=document.createElement('canvas');c.width=n;c.height=n
  const g=c.getContext('2d'),img=g.createImageData(n,n),d=img.data,z=heights
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const k=y*n+x,j=4*k
   const left=x>0?1:0,right=x<n-1?1:0,top=y>0?1:0,bottom=y<n-1?1:0
   const gx=(z[k+right]-z[k-left])/((left+right)*cell)
   const gy=(z[k+bottom*n]-z[k-top*n])/((top+bottom)*cell)
   const direct=keep((sz-gx*sx-gy*sy)/Math.hypot(1,gx,gy),0,1)
   if(mode==='height'){
    const f=(z[k]-lo)/Math.max(1,hi-lo)
    d[j]=23+217*f;d[j+1]=68+161*Math.sqrt(f);d[j+2]=92+118*f
   }else if(mode==='sun'){
    d[j]=38+217*direct;d[j+1]=62+151*direct;d[j+2]=99-30*direct
   }else d[j]=d[j+1]=d[j+2]=255*direct
   d[j+3]=255
  }
  g.putImageData(img,0,0);heightLayer=c
  txt('height-description',mode==='sun'?'Estimated direct sun on slopes. Blue to gold shows the incidence cosine from 0 to 1. This model omits cast shadows, clouds and roofs. It cannot identify reflections.':mode==='height'?'Dark teal to sand · '+lo+' to '+hi+' m across the review grid.':'Illustrative light from the north-west. Brighter slopes face the light.')
  view()
 }
 function readHeight(){
  const active=q('height-mode').value!=='off'&&!!heights&&surface.hidden&&!compare
  q('map-height').hidden=!active
  if(!active)return
  const n=geo.terrain.n,[x,y]=(cursor||[cx,cy]).map(t=>Math.floor(t/span*n))
  const value=x>=0&&y>=0&&x<n&&y<n?heights[y*n+x]:null
  const what=q('height-mode').value
  txt('map-height',(what==='sun'?(heightLayer?'Sun on slopes':'Sun overlay off'):what==='height'?'Elevation':'Hillshade')+' · '+(value==null?'Outside grid':Math.round(value)+' m')+(cursor?' at cursor':' at centre'))
 }
 if(geo.terrain){
  q('relief').hidden=false
  q('elevation-tools').hidden=false
 }
 listen('height-mode','change',rebuildHeight)
 listen('height-opacity','input',()=>{txt('height-out',q('height-opacity').value+'%');view()})
 click('open-terrain',()=>q('relief').click())
 click('relief',async()=>{
  if(compare)toggleCompare(false)
  surface.hidden=!surface.hidden
  const on=!surface.hidden
  if(on){sunView();if(!deltaLayer()&&mode==='visible'&&!locked)lockRange(true)}
  else{manualOrbit();if(mode==='visible'&&!locked)refresh()}
  q('terrain-stage').hidden=!on
  q('analysis').classList.toggle('is-terrain',on)
  flag(q('relief'),on);txt('relief',on?'2D map':'3D terrain')
  for(const el of all('[data-tool],#identify,#grid-toggle'))el.disabled=on
  q('grid-toggle').disabled=on||derived()
  q('atlas').tabIndex=on?-1:0
  q('atlas').setAttribute('aria-label',on?'3D surface view. Drag to rotate and tilt.':'Optical and thermal map. Arrow keys move the centre. Enter samples the centre. Plus or minus zooms.')
  if(!on){hint();view();return}
  choose('move')
  txt('hint','Drag to orbit. Shift-drag to pan. Switch to 2D to sample.')
  q('atlas').scrollIntoView({block:'nearest'})
  if(!heights){
   txt('terrain-message','Loading surface model…')
   if(!await getHeights()){txt('terrain-message','Surface model unavailable. Reopen the preview.');return}
   txt('terrain-message','')
  }
  delayTerrain()
 })
 new ResizeObserver(delayTerrain).observe(stage)
 for(const id of ['pitch','exaggeration','drape','light'])listen(id,'input',delayTerrain)
 listen('drape','change',view)
 click('close-relief',()=>{
  q('relief').click();q('relief').focus();q('atlas').scrollIntoView({block:'nearest'})
 })
 click('reset-relief',()=>{
  q('terrain-sun').checked=false;q('sun-mix').value=58;txt('sun-mix-out','58%');syncSunlight()
  q('pitch').value=52;q('exaggeration').value=1;q('drape').value='relief';q('light').value='studio'
  turn(0);store()
 })
 const terrainTouches=new Map()
 let pinchWidth=0,pinchStart=0
 stage.onpointerdown=e=>{
  stage.focus({preventScroll:true});stage.setPointerCapture(e.pointerId)
  terrainTouches.set(e.pointerId,[e.clientX,e.clientY])
  if(terrainTouches.size===2){
   const [a,b]=[...terrainTouches.values()]
   pinchStart=Math.hypot(a[0]-b[0],a[1]-b[1]);pinchWidth=terrainSpan()
   orbit=null;return
  }
  orbit={x:e.clientX,y:e.clientY,a:angle,p:+q('pitch').value,pan:e.shiftKey,cx,cy}
 }
 stage.onpointermove=e=>{
  if(terrainTouches.has(e.pointerId))terrainTouches.set(e.pointerId,[e.clientX,e.clientY])
  if(terrainTouches.size===2){
   const [a,b]=[...terrainTouches.values()]
   const distance=Math.hypot(a[0]-b[0],a[1]-b[1])
   if(distance&&pinchStart){
    q('terrain-width').value='0'
    metres=keep(pinchWidth*pinchStart/distance,60,14000)/Math.max(1,Math.min(width,height));delayTerrain()
   }
   return
  }
  if(!orbit)return
  if(!orbit.pan)manualOrbit()
  if(orbit.pan){
   const [dx,dy]=rotated([e.clientX-orbit.x,(e.clientY-orbit.y)/Math.cos(orbit.p*Math.PI/180)],-rotation())
   const factor=+stage.dataset.panScale||metres
   cx=keep(orbit.cx-dx*factor,0,span);cy=keep(orbit.cy-dy*factor,0,span)
   view();return
  }
  q('pitch').value=keep(orbit.p+(e.clientY-orbit.y)*.3,0,77)
  turn(orbit.a+(e.clientX-orbit.x)*.45)
 }
 stage.addEventListener('wheel',e=>{
  if(!e.deltaY)return
  e.preventDefault()
  const amount=keep(e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?height:1),-230,230)
  if(+q('terrain-width').value){
   metres=terrainSpan()/Math.min(width,height);q('terrain-width').value='0'
  }
  zoom(Math.exp(-amount*.0026))
 },{passive:false})
 stage.onlostpointercapture=e=>{terrainTouches.delete(e.pointerId);orbit=null;store()}
 stage.onkeydown=e=>{
  if(['+','=','-'].includes(e.key)){zoom(e.key==='-'?1/1.5:1.5);e.preventDefault();return}
  const change={ArrowRight:[5,0],ArrowLeft:[-5,0],ArrowDown:[0,5],ArrowUp:[0,-5]}[e.key]
  if(!change)return
  manualOrbit()
  e.preventDefault();e.stopPropagation()
  q('pitch').value=keep(+q('pitch').value+change[1],0,77)
  turn(angle+change[0]);store()
 }
 let cover=null,coverTask=0
 const coverageOn=()=>q('grid-toggle').getAttribute('aria-pressed')==='true'
 async function loadCoverage(){
  const stamp=++coverTask
  cover=null
  q('coverage-note').hidden=!coverageOn()
  view()
  if(!coverageOn())return
  const scene=current()
  txt('coverage-note','Loading coverage…')
  try{
   const mask=Object.assign(new Image(),{crossOrigin:'anonymous'})
   mask.src='https://yongbyon-pages-api-production.up.railway.app/study/coverage?id='+scene.id
   await mask.decode()
   if(stamp!==coverTask)return
   if(mask.naturalWidth!==scene.grid.w||mask.naturalHeight!==scene.grid.h)throw Error()
   cover=mask;view()
  }catch{if(stamp===coverTask)txt('coverage-note','Coverage unavailable for this image.')}
 }
 click('grid-toggle',()=>{
  flag(q('grid-toggle'),!coverageOn());loadCoverage()
 })
 function drawCoverage(g,extent){
  if(!coverageOn()||!cover||!surface.hidden)return
  const w=g.dx*g.w,h=g.dy*g.h
  ctx.save()
  ctx.globalAlpha=1
  ctx.imageSmoothingEnabled=false
  ctx.drawImage(cover,g.x,g.y,w,h)
  ctx.strokeStyle='#edfafc';ctx.lineWidth=1.6*metres
  ctx.strokeRect(g.x,g.y,w,h)
  const grid=Math.min(g.dx,g.dy)/metres>=8
  if(grid){
   const [l,t,r,b]=extent
   ctx.beginPath()
   for(let i=Math.max(0,Math.ceil((l-g.x)/g.dx));i<=Math.min(g.w,(r-g.x)/g.dx);i++){
    ctx.moveTo(g.x+i*g.dx,g.y);ctx.lineTo(g.x+i*g.dx,g.y+h)
   }
   for(let i=Math.max(0,Math.ceil((t-g.y)/g.dy));i<=Math.min(g.h,(b-g.y)/g.dy);i++){
    ctx.moveTo(g.x,g.y+i*g.dy);ctx.lineTo(g.x+w,g.y+i*g.dy)
   }
   ctx.strokeStyle='#0b1a288f';ctx.lineWidth=1.5*metres;ctx.stroke()
   ctx.strokeStyle='#f8feff94';ctx.lineWidth=.65*metres;ctx.stroke()
  }
  ctx.restore()
  txt('coverage-note','Hatched · excluded   /   '+g.dx.toFixed(2)+' m cells'+(grid?'':' · Zoom in for grid'))
 }
 function paint(){
  if(!width||!height)return
  syncCredits()
  if(drawTour()){
   sceneKey(q('map-date'),tourOpacity()>0)
   q('outside').hidden=true
   q('osm-display').hidden=!roadsOn()
   drawFacility()
   distanceScale()
   return
  }
  ctx.setTransform(ratio,0,0,ratio,0,0)
  ctx.fillStyle='#152a3a';ctx.fillRect(0,0,width,height)
  const g=field(),co=Math.abs(Math.cos(rotation())),si=Math.abs(Math.sin(rotation()))
  const rx=(width*co+height*si)*metres/2,ry=(height*co+width*si)*metres/2
  const extent=[cx-rx,cy-ry,cx+rx,cy+ry]
  const [tx,ty]=screen([g.x+g.w*g.dx/2,g.y+g.h*g.dy/2])
  const outside=Math.abs(tx-width/2)>(width+(g.w*g.dx*co+g.h*g.dy*si)/metres)/2||
    Math.abs(ty-height/2)>(height+(g.w*g.dx*si+g.h*g.dy*co)/metres)/2||
    g.x>cx+rx||g.y>cy+ry||g.x+g.w*g.dx<cx-rx||g.y+g.h*g.dy<cy-ry
  sceneKey(q('map-date'),(tourActive()||studio.classList.contains('reader-map'))&&!outside)
  q('outside').hidden=!q('thermal').checked||+q('alpha').value===0||!outside||!surface.hidden
  if(!q('outside').hidden)txt('outside',(q('base').checked?'Optical only · ':'')+'Outside this capture · Fit view')
  ctx.save()
  ctx.translate(width/2,height/2);ctx.rotate(rotation());ctx.scale(1/metres,1/metres);ctx.translate(-cx,-cy)
  rasters(ctx,extent,metres,openingLive?0:undefined)
  if(heightLayer&&surface.hidden&&!compare){
   ctx.globalAlpha=Number(q('height-opacity').value)/100
   ctx.imageSmoothingEnabled=true
   ctx.drawImage(heightLayer,0,0,span,span)
  }
  drawCoverage(g,extent)
  paintReference(ctx)
  if(surface.hidden&&!compare){drawRoads(ctx,extent,metres);inkPlaces(ctx,metres,focusItems())}
  ctx.restore()
  watchWindow();paintSwipe();inspectCell()
  readHeight()
  indexReadout()
  if(!q('terrain-panel').hidden)delayTerrain()
  drawFacility()
  q('osm-display').hidden=!roadsOn()||compare||!surface.hidden&&q('drape').value!=='map'
  placed.length=0
  if(surface.hidden&&(shapes.length||labels.length||q('names').checked)){
   for(const el of [q('map-date'),q('map-layer-credit'),q('distance'),studio.querySelector('.map-zoom'),studio.querySelector('.north')]){
    if(!el||!el.offsetWidth)continue
    const box=el.getBoundingClientRect(),at=canvas.getBoundingClientRect()
    placed.push([box.left-at.left+box.width/2,box.top-at.top,box.width,box.height])
   }
  }
  if(q('names').checked)for(const row of sourceRows){
   const name=sourceName(row),m=matches[name]
   if(usable(m))drawShape('point',[m.p],m.status==='reviewed'?'#adf8e9':'#ffce87',(m.status==='reviewed'?'✓ ':'? ')+m.confidence+' · '+name)
  }
  if(q('names').checked)labels.forEach(l=>{
   if(l.geometry&&shapes.some(s=>!s.off&&s.id===l.geometry.id))return
   drawShape(l.geometry?.type||'point',l.geometry?.points||[l.p],'#fff',l.name+(l.function?' · '+l.function:''))
  })
  if(activeArea()&&areaMode==='polygon'&&referencePolygon&&!drawingReference){
   drawShape('polygon',referencePolygon,'#56ffe6','',false)
   const visible=referencePolygon.find(p=>{
    const [x,y]=screen(p)
    return x>40&&x<width-40&&y>125&&y<height-10
   })
   if(visible)badge(visible,'Reference','#56ffe6')
  }
  for(const s of shapes){
   if(s.off||waterOpen||s.place&&kmlOn()&&!compare)continue
   drawShape(s.type,s.points,s.color,s.name)
  }
  if(waterOpen)paintWater()
  else if(surface.hidden&&!compare)labelPlaces(ctx,screen,width,height,focusItems(),false,false)
  if(drawing.length)drawShape(tool,cursor?[...drawing,cursor]:drawing,'#ffffff')
  if(compare)for(const [a,b] of pairs())drawShape('polygon',[a,b],'#fff')
  if(keyboard){
   ctx.strokeStyle='white';ctx.lineWidth=2;ctx.strokeRect(width/2-5,height/2-5,10,10)
  }
  distanceScale()
 }
 function distanceScale(){
  const best=[1,2,5,10,20,50,100,200,500,1000,2000,5000].filter(n=>n<Math.min(115,width*.31)*metres).pop()||1
  q('distance').style.width=best/metres+'px'
  txt('distance',best>=1000?best/1000+' km':best+' m')
 }
 function limits(){
  if(deltaLayer())return [-deltaBound(),deltaBound()]
  if(locked)return locked
  if(mode==='local')return current().limits
  if(mode==='shared')return common
  return [Number(q('range-lo').value),Number(q('range-hi').value)]
 }
 async function refresh(prepared=null){
  const before=sequence.join(',')
  const memberList=records.map((_,i)=>i).filter(within)
  if(before!==memberList.join(',')){
   setScope(seriesFilter)
   if(!within(idx)){
    const t=current().t
    idx=sequence.reduce((a,b)=>Math.abs(records[a].t-t)<=Math.abs(records[b].t-t)?a:b)
   }
  }
  const task=prepareReference()
  const s=current(),request=++job
  ++playTicket;clearTimeout(playTimer)
  if(!surface.hidden)sunView()
  environment()
  const position=sequence.indexOf(idx)
  syncThermalViews();referenceOptions();frameStatus(position)
  q('when').value=idx;q('scrub').value=position
  txt('position',(position+1)+' / '+sequence.length)
  const day=s.sun?.elevation>0
  q('sun-warning').hidden=!(day||seriesFilter==='night')
  txt('sun-warning',day?'Daylight · Reflected sunlight may contribute.':'Night filter · Earlier solar heating can persist.')
  stampLayer()
  if(q('height-mode').value==='sun')rebuildHeight()
  txt('scene-condition',s.filter[0].toUpperCase()+s.filter.slice(1)+' filter · '+s.retained+'% retained'+(s.conditions?.cloud!=null?' · '+s.conditions.cloud+'% cloud':''))
  q('earlier').disabled=position===0;q('later').disabled=position===sequence.length-1
  q('range-lock').disabled=true
  q('scale-choice').value=autoLock&&mode==='local'?'shared':mode
  q('tie-pick').disabled=true
  if(compare)txt('compare-stamp','B · Loading…')
  const sameDate=image?.dataset?.record===layerKeyFor(s)
  if(!sameDate)image=null
  frameB=null
  view();setBusy(meanLayer()?'Averaging captures…':deltaLayer()?'Calculating difference…':'Loading capture…')
  if(before!==sequence.join(','))update()
  if(task){
   await task
   if(request!==job)return
   syncThermalViews();frameStatus(position);stampLayer();update()
  }
  if(blockedBaseline()){
   image=null;shown=null;setBusy();stopPlay();view()
   txt('range-note','No normalised values')
   txt('temporal-readout',referenceMessage())
   txt('play-caption','Choose a valid reference area to play differences.')
   return
  }
  let temporary
  try{
   if(!locked&&!deltaLayer()&&(mode==='visible'||(meanLayer()&&mode==='local'))){
    const value=prepared?.area||(mode==='visible'?await viewport(s):await meanRange(s))
    if(request!==job)return
    if(prepared?.area)viewportKey=windowSignature()
    windowData=value
    temporary=value.limits||(meanLayer()?common:s.limits)
   }
   let [lo,hi]=temporary||limits()
   if(!Number.isFinite(lo)||!Number.isFinite(hi)||(!deltaLayer()&&lo<1)||hi>1500||hi<=lo){
    txt('range-note','Set increasing limits from 1 to 1500 K.');setBusy();stopPlay();return
   }
   if(!deltaLayer()){
    q('range-lo').value=String(+lo.toFixed(2));q('range-hi').value=String(+hi.toFixed(2))
   }
   const {img,clip}=prepared||await decodeFrame(s,[lo,hi])
   if(request!==job)return
   img.dataset.record=layerKeyFor(s);img.dataset.clip=clip.join(',');image=img;shown=[lo,hi];reflectLock()
   clipWarning('A',clip)
   if(deltaLayer())drawDistribution(img)
   q('compare-live').disabled=derived()||sequence.length<2
   if(compare)await refreshPair()
   if(request!==job)return
   setBusy()
   txt('range-note',img.dataset.empty==='true'?'No cells meet these criteria':'Clipped ↓ '+clip[0]+'%  ↑ '+clip[1]+'%')
   view();schedule()
  }catch{
   if(request===job){setBusy('Image unavailable. Check the preview server.');stopPlay()}
  }finally{if(request===job)q('range-lock').disabled=compare}
 }
 const fits=(s,filter)=>filter==='all'||(s.filter===filter&&(filter==='night'?s.sun?.elevation<0:s.sun?.elevation>0))
 const within=i=>fits(records[i],seriesFilter)&&(!needsBaseline()||!subsetIds||subsetIds.includes(records[i].id))
 let sequence=[]
 function setScope(filter){
  if(filter!==seriesFilter)subsetIds=null
  seriesFilter=filter
  sequence=records.map((_,i)=>i).filter(within)
  q('when').replaceChildren(...sequence.map(i=>new Option(studio.classList.contains('reader-map')?local(records[i])+' KST':records[i].stamp,i)))
  q('scrub').max=sequence.length-1
  for(const b of all('[data-filter],[data-scope]')){
   const key=b.dataset.filter||b.dataset.scope
   const count=records.filter(s=>fits(s,key)).length
   b.disabled=!count
   flag(b,key===filter)
   if(b.dataset.scope)b.textContent=key[0].toUpperCase()+key.slice(1)+' · '+count
  }
 }
 function setDate(i       ,prepared=null){
  if(!prepared)stopPlay()
  cancelPair()
  idx=keep(i,0,records.length-1)
  if(!within(idx)){subsetIds=null;setScope(fits(records[idx],seriesFilter)?seriesFilter:'all')}
  if(waterOpen)renderWater()
  refresh(prepared);loadCoverage();chart();list();if(metric()==='time')table();store()
 }
 all('[data-filter],[data-scope]').forEach(b=>b.onclick=()=>{
  setScope(b.dataset.filter||b.dataset.scope)
  const t=current().t
  setDate(sequence.reduce((a,b)=>Math.abs(records[a].t-t)<=Math.abs(records[b].t-t)?a:b))
 })
 listen('when','change',e=>setDate(+e.target.value))
 listen('scrub','input',e=>setDate(sequence[+e.target.value]))
 click('earlier',()=>setDate(sequence[Math.max(0,sequence.indexOf(idx)-1)]))
 click('later',()=>setDate(sequence[Math.min(sequence.length-1,sequence.indexOf(idx)+1)]))
 listen('alpha','input',()=>{txt('alpha-out',q('alpha').value+'%');stampLayer();view()})
 function paletteStyle(){
  const palette=q('colours').value
  q('analysis').classList.toggle('grey',palette==='grey')
  q('palette-note').hidden=palette!=='gold'
  q('analysis').querySelector('.scale-inputs .ramp').style.background=palette==='gold'?'linear-gradient(to right,'+blueGold.map(c=>'rgb('+c.join(',')+')').join(',')+')':''
 }
 listen('colours','change',()=>{paletteStyle();refresh()})
 click('outside',()=>centre(true))
 listen('scale-choice','change',e=>{mode=e.target.value;refresh();if(mode==='custom')q('range-lo').focus()})
 for(const id of ['range-lo','range-hi'])listen(id,'change',()=>{mode='custom';refresh()})
 click('reset-display',()=>{if(deltaLayer()){q('delta-limit').value=normalise?'5':'20';refresh();return}if(compare)toggleCompare(false);lockRange(false);mode='local';q('colours').value='citrus';q('analysis').classList.remove('grey');q('palette-note').hidden=true;q('analysis').querySelector('.scale-inputs .ramp').style.background='';q('thermal').checked=true;q('alpha').value=65;txt('alpha-out','65%');refresh()})
 click('map-in',()=>zoom(1.6));click('map-out',()=>zoom(1/1.6))
 click('map-fit',()=>waterOpen?fitWater():centre(true))
 // Full screen, panels and scroll navigation are bound in workspace.ts.
 for(const id of ['base','thermal','names','roads'])listen(id,'change',async()=>{

  if(id==='thermal'&&!q('thermal').checked)stopPlay()
  if(id==='base'||id==='thermal'){
   if(!q('thermal').checked&&!q('base').checked)q(id==='thermal'&&optical?'base':'thermal').checked=true
  }
  stampLayer()
  if(id==='roads'&&q(id).checked)loadRoads()
  view()
 })
 q('base').checked=!!optical;q('base').disabled=!optical
 q('roads').disabled=!optical?.features
 q('roads').checked=!!optical?.features
 txt('optical-note',optical?opticalName+' · '+opticalDate+'. Single optical reference. Local alignment may vary.':issue||'No optical reference supplied.')
 if(geo.osm){
  q('osm-credit').hidden=false
  txt('osm-note','OSM · '+geo.osm.date.slice(0,10)+' UTC. Across the review grid, '+geo.osm.roads.toLocaleString('en-GB')+' road and path sections.')
 }
 if(!optical){q('alpha').value=100;txt('alpha-out','100%')}
 function hint(){
  const msg={point:'Click to sample a point. Drag to pan.',move:'Drag to pan. Use + or − to zoom.',rectangle:'Drag a rectangle or choose two opposite corners.',polygon:'Add vertices, then choose Finish or press Enter.',identify:'Click a feature to add a sourced label.',review:'Click a location to propose a personal map label.'}
  txt('hint',drawingReference?'Reference polygon · '+(drawing.length?drawing.length+' vertices · Finish to apply.':'Click at least three corners, then Finish.'):drawing.length?tool==='rectangle'?'Choose the opposite corner.':drawing.length+' vertices · Select Finish to close.':msg[tool])
  q('done-area').hidden=tool!=='polygon'||drawing.length<3
  q('undo-vertex').hidden=!drawing.length
  q('cancel-area').hidden=!drawing.length&&!drawingReference
 }
 function choose(key){
  if(drawingReference){drawingReference=false;showAreaSettings()}
  tool=key;drawing=[];cursor=null
  all('[data-tool]').forEach(b=>flag(b,b.dataset.tool===key))
  flag(q('identify'),tool==='identify')
  q('review-line').hidden=tool!=='review'
  canvas.style.cursor=tool==='move'?'grab':'crosshair'
  hint();view()
 }
 all('[data-tool]').forEach(b=>b.onclick=()=>choose(b.dataset.tool))
 click('undo-vertex',()=>{drawing.pop();hint();view()})
 click('cancel-area',()=>choose(drawingReference?'move':tool))
 click('identify',()=>{choose(tool==='identify'?'move':'identify');q('atlas').scrollIntoView({block:'nearest'})})
 let pending=null,noteShape=null
 q('shape-note').onsubmit=e=>{
  e.preventDefault()
  const item=shapes.find(s=>s.id===+q('note-selection').value)
  if(!item)return
  noteShape=item;pending=item.points[0]
  q('feature-form').reset();q('feature-form').elements.namedItem('name').value=item.name
  q('feature-dialog').showModal()
 }
 function mark(p){
  if(phase){landmark(p);return}
  if(tool==='review'){
   draftMatch.p=p
   q('match-choice').value='proposed'
   choose('move');describeMatch();q('match-dialog').showModal()
   return
  }
  if(tool==='move')return
  if(tool==='identify'){
   noteShape=null;pending=p;q('feature-form').reset();q('feature-dialog').showModal();return
  }
  if(tool==='point'){add(tool,[p]);return}
  if(drawing.length&&Math.hypot(p[0]-drawing.at(-1)[0],p[1]-drawing.at(-1)[1])<.1)return
  drawing.push(p)
  if(tool==='rectangle'&&drawing.length===2)finish()
  else if(drawing.length>=96)finish()
  hint();view()
 }
 function finish(){
  if(drawing.length>=(tool==='polygon'?3:2)){
   const points=drawing;drawing=[];cursor=null
   if(drawingReference){setOutline(points);return}
   add(tool,points);hint();view()
  }
 }
 click('done-area',finish)
 canvas.onpointerdown=e=>{
  if(e.button!==0)return
  keyboard=false
  q('atlas').focus({preventScroll:true})
  const at=pointer(e)
  canvas.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId,at)
  if(pointers.size===2){
   const [a,b]=[...pointers.values()]
   pinch=Math.hypot(a[0]-b[0],a[1]-b[1]);start=null
   return
  }
  start={at,p:world(at),cx,cy,moved:false}
 }
 canvas.onpointermove=e=>{
  const at=pointer(e)
  if(pointers.has(e.pointerId))pointers.set(e.pointerId,at)
  if(pointers.size===2){
   const [a,b]=[...pointers.values()]
   const d=Math.hypot(a[0]-b[0],a[1]-b[1])
   if(d>0&&pinch>0)zoom(d/pinch,[(a[0]+b[0])/2,(a[1]+b[1])/2])
   pinch=d;return
  }
  if(start){
   const dx=at[0]-start.at[0],dy=at[1]-start.at[1]
   if(Math.hypot(dx,dy)>4)start.moved=true
   if(start.moved){
    if(tool==='rectangle'){if(!drawing.length)drawing=[start.p]}
    else{const [a,b]=rotated([dx,dy],-rotation());cx=keep(start.cx-a*metres,0,span);cy=keep(start.cy-b*metres,0,span)}
   }
  }
  cursor=world(at);view()
 }
 canvas.onpointerup=e=>{
  pointers.delete(e.pointerId)
  if(start&&(!start.moved||tool==='rectangle'))mark(world(pointer(e)))
  start=null;pinch=null
 }
 canvas.onpointerleave=()=>{if(!start&&!drawing.length){cursor=null;view()}}
 canvas.onpointercancel=e=>{pointers.delete(e.pointerId);start=null;pinch=null}
 canvas.ondblclick=()=>{if(tool==='polygon')finish()}
 canvas.addEventListener('wheel',e=>{
  if(!e.ctrlKey&&(tourActive()||document.activeElement!==q('atlas')))return
  e.preventDefault();zoom(e.deltaY<0?1.2:1/1.2,pointer(e))
 },{passive:false})
 q('atlas').onkeydown=e=>{
  if(!surface.hidden||e.target!==q('atlas'))return
  const move={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[e.key]
  const distance=metres*(e.shiftKey?2:24)
  keyboard=true
  if(move){const [x,y]=rotated(move,-rotation());cx=keep(cx+x*distance,0,span);cy=keep(cy+y*distance,0,span)}
  else if(e.key==='Enter'&&tool==='polygon'&&drawing.length>=3&&!e.shiftKey)finish()
  else if(e.key==='Enter')mark([cx,cy])
  else if(e.key==='Escape'&&phase)cancelPair()
  else if(e.key==='Escape'&&tool==='review')choose('move')
  else if(e.key==='Escape'&&(drawing.length||drawingReference))choose(drawingReference?'move':tool)
  else if(e.key==='+'||e.key==='=')zoom(1.5)
  else if(e.key==='-')zoom(1/1.5)
  else return
  cursor=[cx,cy];view();e.preventDefault();e.stopPropagation()
 }
 q('feature-form').onsubmit=e=>{
  e.preventDefault()
  const item=Object.fromEntries(new FormData(e.target))
  let geometry
  if(noteShape){
   const {id,type,points}=noteShape
   geometry={id,type,points}
   noteShape.name=item.name
   noteShape=null
  }
  labels.push({...item,p:pending,geometry})
  q('feature-dialog').close();q('names').checked=true;choose('move');labelList();update()
 }
 click('cancel-label',()=>q('feature-dialog').close())
 function labelList(){
  const list=q('feature-list');list.replaceChildren()
  labels.forEach((l,i)=>{
   const row=node('div')
   const focus=button(l.name,()=>{[cx,cy]=l.p;view()})
   const remove=button('Remove',()=>{labels.splice(i,1);labelList();view();store()})
   const plot=button(l.geometry&&l.geometry.type!=='point'?'Sample area':'Sample point',()=>{
    const match=shapes.find(s=>s.id===l.geometry?.id)
    if(match){match.off=false;update();showChart(true);return}
    add(l.geometry?.type||'point',l.geometry?.points||[l.p],{name:l.name,id:l.geometry?.id})
   })
   row.append(focus,plot,remove,node('p',[l.kind,l.function,l.source,l.confidence&&'Confidence · '+l.confidence].filter(Boolean).join(' · ')))
   list.append(row)
  })
 }
 const formatK=new Intl.NumberFormat('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2})
 const fmt=v=>v==null?'—':formatK.format(v)+' K'
 const metric=()=>q('metric').value
 const ref=()=>shapes.find(s=>s.id===+q('reference').value)
 const accepted=r=>r?.valid>0&&r.valid*100>=r.total*Number(q('min-valid').value)
 const covered=r=>accepted(r)?r.value:null
 function timeValue(layer,i){
  const value=covered(layer.results?.[i])
  const shift=normalise?referenceMean(i):0
  return value==null||shift==null?null:value-shift
 }
 function timeMean(layer){
  const values=sequence.map(i=>timeValue(layer,i)).filter(v=>v!=null)
  return {value:values.length>=2?values.reduce((sum,v)=>sum+v,0)/values.length:null,count:values.length}
 }
 const baseline=i=>metric()==='scene'?records[i].scene.mean:metric()==='reference'?covered(ref()?.results?.[i]):0
 function amount(layer,i){
  if(metric()==='time'&&!within(i))return null
  const value=metric()==='time'?timeValue(layer,i):covered(layer.results?.[i]),base=metric()==='time'?timeMean(layer).value:baseline(i)
  return value==null||base==null?null:value-base
 }
 const display=v=>v==null?'—':(metric()!=='absolute'&&v>=.005?'+':'')+fmt(v)
 function syncReference(){
  const field=q('reference'),previous=field.value
  field.replaceChildren(...shapes.map(s=>new Option(s.name,String(s.id))))
  if(shapes.some(s=>String(s.id)===previous))field.value=previous
  q('metric').querySelector('[value=reference]').disabled=shapes.length<2
  if(metric()==='reference'&&shapes.length<2)q('metric').value='absolute'
  q('ref-cell').hidden=metric()!=='reference'
  q('centre-chart-label').hidden=metric()!=='time'
  showAreaSettings()
 }
 listen('metric','change',()=>{if(fixedArea())changeBaseline();else update()})
 for(const id of ['reference','join-points','min-valid','whiskers'])listen(id,'change',()=>update())
 const active=()=>shapes.filter(s=>!s.off&&s.results)
 function report(i){
  const values=within(i)?active().map(s=>s.name+' '+display(amount(s,i))):['Not plotted for this filter']
  txt('readout',[records[i].stamp,local(records[i])+' Pyongyang',lightName(records[i]),...(metric()==='scene'?['Scene '+fmt(baseline(i))]:[]),...values].join('   ·   '))
 }
 function chart(){
  const target=q('trend'),w=target.clientWidth
  if(!w)return
  const relative=metric()!=='absolute'
  txt('metric-note',metric()==='time'?(fixedArea()?'Δ K · Subtract each capture’s mean over the same shared cells, then subtract the time average of that contrast.':normalise?'Δ K · Subtract each image’s mean, then subtract the time average of that contrast.':'Δ K · Each selection minus its own time average for this filter.')+' At least two valid captures are required. The graph uses native samples. Map cells use a common grid, so values can differ.':metric()==='scene'?'Δ K · Selection minus the mean of all valid cells in each capture. Footprints and masks vary. Seasonal effects may remain.':
   metric()==='reference'?'Δ K · Selection minus '+ref()?.name+' on the same date. The reference plots at zero where available. Check coverage for both.':
   'Surface brightness temperature in kelvin. Day and night filters sample different spectral ranges.')
  const layers=active(),valid=layers.flatMap(s=>s.results.map((r,i)=>amount(s,i)).filter((v,i)=>v!=null&&within(i)))
  q('whiskers').disabled=relative
  const spread=q('whiskers').checked&&!relative
  if(spread)for(const layer of layers)layer.results.forEach((r,i)=>{
   if(within(i)&&accepted(r)&&r.interval)valid.push(...r.interval)
  })
  if(relative&&valid.length)valid.push(0)
  const min=valid.length?Math.floor(Math.min(...valid))-1:0,max=valid.length?Math.ceil(Math.max(...valid))+1:1
  const left=valid.length?52:16,right=w-20,h=valid.length?218:123
  const x=i=>left+(right-left)*(records[i].t-records[0].t)/(records.at(-1).t-records[0].t||1)
  const y=v=>15+(h-62)*(max-v)/(max-min)
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const add=(name,attr,t='')=>{
   const el=document.createElementNS(svg.namespaceURI,name)
   for(const [k,v] of Object.entries(attr))el.setAttribute(k,String(v))
   el.textContent=t;svg.append(el)
  }
  svg.setAttribute('width',w);svg.setAttribute('height',h)
  svg.setAttribute('role','img')
  svg.setAttribute('aria-label',valid.length?(relative?'Temperature differences':'Surface brightness temperature')+' by date in kelvin. Exact values and missing samples are in the table.':'Acquisitions by elapsed time. Select a location for temperature values.')
  target.replaceChildren(svg)
  if(valid.length){
   for(let j=0;j<=4;j++){
    const v=min+(max-min)*j/4
    add('line',{x1:left,x2:right,y1:y(v),y2:y(v),stroke:'#344957'})
    add('text',{x:left-7,y:y(v)+4,'text-anchor':'end'},String(+v.toFixed(1)))
   }
  }else{
   add('text',{x:left,y:22},metric()==='time'&&fixedArea()&&!profile?.cells?'Reference unavailable.':layers.length?'No valid samples here.':'Choose a location on the map.')
  }
  const t=new Date(records[0].t)
  t.setUTCDate(1);t.setUTCHours(0,0,0,0)
  let previous=-Infinity
  while(t.getTime()<records.at(-1).t){
   const u=left+(right-left)*(t.getTime()-records[0].t)/(records.at(-1).t-records[0].t)
   if(u>=left&&u-previous>35&&u<right-18){
    add('text',{x:u,y:h-3,'text-anchor':'middle'},t.toLocaleString('en-GB',{month:'short',timeZone:'UTC'}));previous=u
   }
   t.setUTCMonth(t.getUTCMonth()+1)
  }
  if(relative&&valid.length)add('line',{x1:left,x2:right,y1:y(0),y2:y(0),stroke:'#a4beca','stroke-dasharray':'3 5'})
  if(q('join-points').checked)for(const layer of layers){
   let last=null
   records.forEach((s,i)=>{
    if(!within(i))return
    const v=amount(layer,i)
    if(v==null){last=null;return}
    if(last){
     const gap=s.t-last.t>86400000*7
     add('line',{class:'connector',x1:last.x,x2:x(i),y1:last.y,y2:y(v),stroke:layer.color,'stroke-width':1.65,
      opacity:gap?.65:.9,'stroke-dasharray':gap?'5 4':'none'})
    }
    last={x:x(i),y:y(v),t:s.t}
   })
  }
  if(compare){
   add('line',{x1:x(bIndex),x2:x(bIndex),y1:2,y2:h-24,stroke:'#ffcf8c','stroke-width':1.8,'stroke-dasharray':'4 3'})
   add('text',{x:x(bIndex),y:11,'text-anchor':'middle'},'B')
  }
  add('line',{x1:x(idx),x2:x(idx),y1:2,y2:h-24,stroke:'#80dbcd','stroke-width':1.4})
  records.forEach((s,i)=>{
   if(!within(i))return
   add('line',{x1:x(i),x2:x(i),y1:h-37,y2:h-23,stroke:i===idx?'#fff':'#9ab6c6','stroke-width':i===idx?3:2})
   for(const layer of layers){
    const row=layer.results[i]
    const value=amount(layer,i)
    if(value==null)continue
    const px=x(i),py=y(value),tone=layer.color
    const rr=metric()==='reference'?ref()?.results?.[i]:null
    const base={fill:row.valid===row.total&&(!rr||rr.total===rr.valid)?tone:'#081925',stroke:tone,'stroke-width':1.8}
    if(spread&&row.interval){
     const a=y(row.interval[0]),b=y(row.interval[1])
     add('path',{class:'interval',d:'M'+px+' '+a+'V'+b+'m-4 0h8M'+(px-4)+' '+a+'h8',fill:'none',stroke:tone,'stroke-width':1.6})
    }
    if(layer.type==='point')add('circle',{...base,cx:px,cy:py,r:4.5})
    else if(layer.type==='rectangle')add('rect',{...base,x:px-4,y:py-4,width:8,height:8})
    else add('path',{...base,d:`M${px} ${py-6}l5 10h-10z`})
   }
  })
  const nearest=e=>{
   const xx=e.clientX-target.getBoundingClientRect().left
   return records.reduce((k,s,i)=>within(i)&&(!within(k)||Math.abs(x(i)-xx)<Math.abs(x(k)-xx))?i:k,0)
  }
  target.onpointermove=e=>report(nearest(e))
  target.onpointerleave=()=>report(idx)
  target.onclick=e=>setDate(nearest(e))
  q('scrub').setAttribute('aria-valuetext',current().stamp+' · '+lightName(current()))
  report(idx)
 }
 function list(){
  const box=q('samples');box.replaceChildren()
  q('shape-note').hidden=!shapes.length
  const picker=q('note-selection'),prev=picker.value
  picker.replaceChildren(...shapes.map(s=>new Option(s.name,String(s.id))))
  if(shapes.some(s=>String(s.id)===prev))picker.value=prev
  q('undo-shape').disabled=!shapes.length
  q('plot-link').hidden=q('selection-count').hidden=!shapes.length
  txt('selection-count',String(shapes.length))
  q('dock-chart').setAttribute('aria-label','Graph'+(shapes.length?' '+shapes.length+' selection'+(shapes.length===1?'':'s'):'')+' · Time series')
  if(!shapes.length)box.append(node('p','Add a point, rectangle or polygon to compare locations across the full record.'))
  for(const s of shapes){
   const row=node('div'),r=s.results?.[idx]
   row.className='sample-row'
   const toggle=node('input')                    
   toggle.type='checkbox';toggle.checked=!s.off;toggle.style.accentColor=s.color
   toggle.setAttribute('aria-label','Show '+s.name)
   toggle.onchange=()=>{s.off=!toggle.checked;chart();view()}
   const locate=button(s.name,()=>{[cx,cy]=s.points[0];view();q('atlas').scrollIntoView({block:'nearest'})})
   locate.title='Centre on selection';locate.style.color=s.color
   const remove=button('×',()=>{shapes=shapes.filter(x=>x!==s);update()})
   remove.setAttribute('aria-label','Remove '+s.name)
   const rename=button('Edit',()=>{
    const field=node('input')                    
    field.maxLength=28
    field.value=s.name
    field.setAttribute('aria-label','Selection name')
    const finish=()=>{s.name=field.value.trim()||s.name;update()}
    field.onchange=finish
    field.onkeydown=e=>{
     if(e.key==='Escape'){field.value=s.name;field.blur();update()}
     if(e.key==='Enter'){e.preventDefault();field.blur();if(field.isConnected)finish()}
    }
    field.onblur=()=>{if(field.isConnected)finish()}
    locate.replaceWith(field);field.focus();field.select()
   })
   rename.setAttribute('aria-label','Edit name of '+s.name)
   row.append(toggle,locate,node('strong',r?display(amount(s,idx)):'…'),rename,remove)
   box.append(row)
   if(r?.interval&&q('whiskers').checked&&metric()==='absolute')box.append(node('div','95% interval · '+r.interval.map(v=>v.toFixed(2)).join('–')+' K'))
   if(r&&metric()==='time'){
    const base=timeMean(s)
    box.append(node('div',(normalise?'Mean contrast · ':'Time average · ')+fmt(base.value)+' · '+base.count+' captures'))
   }
   if(r)box.append(node('small',(metric()!=='absolute'||(r.valid&&!accepted(r))?'SBT '+fmt(r.value)+' · ':'')+(r.valid&&!accepted(r)?'Below threshold':r.status)+(r.total?' · '+r.valid+' of '+r.total+(r.total===1?' cell':' cells'):'')+(s.type==='point'?'':' · mean')))
  }
  const plotted=sequence.filter(i=>metric()!=='time'||!fixedArea()||referenceMean(i)!=null)
  txt('series-total',plotted.length+(plotted.length!==records.length?' of '+records.length:'')+' acquisitions · '+new Set(plotted.map(i=>records[i].date)).size+' dates')
 }
 function table(){
  const table=node('table')
  const thead=node('thead'),head=node('tr'),body=node('tbody')
  head.append(node('th','UTC acquisition'),node('th','Pyongyang · UTC+9'),node('th','Filter'),node('th','Sun elevation'),node('th','Capture mean (K)'))
  const fixedColumn=metric()==='time'&&fixedArea()
  if(fixedColumn)head.append(node('th','Reference mean (K)'))
  for(const s of shapes)head.append(node('th',s.name+(metric()==='absolute'?' (K)':' (Δ K)')))
  head.append(node('th','Scene cloud'),node('th','IFS air'),node('th','IFS 24 h rain / snow'),node('th','IFS cloud'))
  thead.append(head)
  table.append(thead,body)
  records.forEach((s,i)=>{
   const row=node('tr'),first=node('td')
   first.append(button(s.stamp,()=>{setDate(i);q('atlas').scrollIntoView({block:'nearest'})}))
   const scene=node('td',fmt(s.scene.mean))
   scene.append(node('small',s.scene.count.toLocaleString('en-GB')+' retained'))
   row.append(first,node('td',local(s)+' · '+lightName(s)),node('td',s.filter),node('td',deg(s.sun?.elevation)),scene)
   if(fixedColumn)row.append(node('td',fmt(referenceMean(i))))
   for(const layer of shapes){
    const r=layer.results?.[i],cell=node('td')
    cell.textContent=r?display(amount(layer,i)):'…'
    if(r&&(metric()!=='absolute'||(r.valid&&!accepted(r))))cell.append(node('small','SBT '+fmt(r.value)+(r.valid&&!accepted(r)?' · below threshold':metric()==='time'?!within(i)?' · outside filter':fixedArea()&&referenceMean(i)==null?' · no reference':timeMean(layer).value==null?' · too few captures':'':baseline(i)==null?' · no reference':'')))
    if(r)cell.append(node('small',r.status+' · '+r.valid+'/'+r.total))
    if(r?.interval)cell.append(node('small','95% · '+r.interval.map(x=>x.toFixed(2)).join('–')+' K'))
    if(r?.shift)cell.append(node('small','Shift · '+r.shift.map(x=>x.toFixed(2)).join('–')+' K · '+r.shiftCount+'/8'))
    else if(r?.valid)cell.append(node('small',r.total>250000?'Shift · area too large':'Shift · no qualifying offsets'))
    row.append(cell)
   }
   row.append(node('td',metValue(s.conditions?.cloud,'%')),node('td',metValue(s.weather?.air,'°C')),node('td',metValue(s.weather?.precip,'mm')),node('td',metValue(s.weather?.cloud,'%')))
   body.append(row)
  })
  q('table-body').replaceChildren(node('p','Intervals and one-cell shift tests use absolute SBT. Weather uses the last full hour. Counts show retained cells / all selected cell centres. Hollow symbols indicate partial coverage. A dash means no estimate.'),table)
 }
 function update(){syncReference();view();chart();list();table();store()}
 async function add(type,points,savedSelection=null){
  if(shapes.length>=colours.length){txt('hint','Remove a selection to add another. Up to eight can be compared.');return}
  const id=savedSelection?.id||nextId++
  nextId=Math.max(nextId,id+1)
  const name=savedSelection?.name||type[0].toUpperCase()+type.slice(1)+' '+id
  const color=colours.find(c=>!shapes.some(s=>s.color===c))
  const layer={type,points,id,name,color,off:false,results:null,place:placeFor(type,points)}
  shapes.push(layer);update()
  try{
   const r=await fetch('https://yongbyon-pages-api-production.up.railway.app/study/series',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type,points})})
   if(!r.ok)throw Error(String(r.status))
   const samples=await r.json()
   if(layer.points===points)layer.results=samples
  }catch(error){
   if(layer.points!==points)return
   shapes=shapes.filter(s=>s!==layer)
   txt('hint',error.message==='429'?'Too many queries. Wait a minute before trying again.':stepK?'Check for crossed edges. Use up to 64 vertices and a bounding box of at most 25 km².':'Could not sample this selection. Check for crossed edges or a disconnected preview.')
  }
  update()
 }
 click('undo-shape',()=>{shapes.pop();update()})
 listen('remember','change',store)
 function linkToStudy(){
  function followDate(){
   const [where,id,area,extent]=location.hash.split('/')
   if(where!=='#analysis'||!id)return
   const i=records.findIndex(s=>s.id===id)
   if(i<0)return
   if(tourActive())pauseFlight()
   if(derived())switchThermalView('capture')
   if(seriesFilter!=='all')setScope('all')
   const slot=['reactors','reprocessing','enrichment'].indexOf(area)
   if(slot>=0){
    if(extent&&slot>0&&roofAreas.length)Array.from(document.querySelectorAll('[data-extent]')).find(el=>el.dataset.area===String(slot)&&el.dataset.extent===extent)?.click()
    flat()
    if(compare)toggleCompare(false)
    q('thermal').checked=true
    if(!+q('alpha').value){q('alpha').value='65';txt('alpha-out','65%')}
    requestAnimationFrame(()=>{
     if(!q('guide-'+slot).hidden)closePanes()
     const toggle=all('[data-topic]')[slot]
     toggle.click()
    })
   }
   setDate(i)
  }
  window.addEventListener('hashchange',followDate)
  document.addEventListener('click',e=>{
   const a=e.target.closest?.('a[href^="#analysis/"]')
   if(a&&a.hash===location.hash&&!e.ctrlKey&&!e.metaKey)followDate()
  })
  followDate()
 }
  // Extra review controls share this map's acquisition, projection and sampling state.
 const metValue=(value,unit)=>value==null?'—':value+' '+unit
 function environment(){
  const s=current(),c=s.conditions||{},w=s.weather
  const info=q('met-info')
  info.replaceChildren()
  function line(label,value){
   const el=node('div');el.className='row'
   el.append(node('span',label),node('strong',value));info.append(el)
  }
  if(w){
   info.append(node('small',new Date(w.at).toISOString().slice(0,16).replace('T',' ')+' UTC'))
   line('Air temperature',metValue(w.air,'°C'))
   line('Precipitation · 24 h',metValue(w.precip,'mm'))
   line('Regional cloud',metValue(w.cloud,'%'))
  }else info.append(node('p','No archived weather for this hour.'))
  line('SatVu scene cloud',metValue(c.cloud,'%')+(c.certainty?' · '+c.certainty+' confidence':''))
  const nominal=c.stacked&&c.refined&&s.sun?.offNadir!=null&&s.sun.offNadir<=30
  txt('georef-info',(c.refined?'Geometric refinement applied. ':'Geometric refinement unconfirmed. ')+(nominal?'SatVu specifies 15 m CE90 for this product class at 0–30° off nadir.':'The nominal 15 m CE90 specification is not applied to this capture.'))
 }
 let locked=Array.isArray(saved.locked)&&saved.locked.length===2&&saved.locked.every(Number.isFinite)?saved.locked:null,shown=null,viewportTimer=0,viewportKey='',windowData=null
 const windowParams=()=>[cx,cy,width*metres,height*metres,rotation(),+q('tails').value]
 const windowSignature=()=>[idx,...windowParams()].join('/')
 function watchWindow(){
  if(deltaLayer()||mode!=='visible'||locked||!surface.hidden)return
  const key=windowSignature()
  if(key===viewportKey)return
  viewportKey=key
  clearTimeout(viewportTimer)
  viewportTimer=window.setTimeout(()=>refresh(),220)
 }
 function reflectLock(){
  const on=!!locked
  flag(q('range-lock'),on)
  txt('range-lock',compare?'Shared range':on?'Unlock range':'Lock range')
  for(const id of ['range-lo','range-hi','scale-choice','tails'])q(id).disabled=on
  q('tails').hidden=mode!=='visible'||on
  txt('range-info',compare?'Close Compare to adjust':on?'Fixed across views and dates':mode==='visible'?(windowData?.n?windowData.n.toLocaleString('en-GB')+' cells':'No cells · image limits'):'')
 }
 function lockRange(on){
  if(on&&shown)locked=shown.slice()
  else locked=null
  reflectLock();frameStatus(sequence.indexOf(idx));store()
 }
 click('range-lock',()=>{
  if(locked){lockRange(false);refresh()}
  else{lockRange(true);schedule()}
 })
 listen('tails','change',()=>refresh())
 async function viewport(s){
  const [x,y,w,h,a,tail]=windowParams()
  viewportKey=windowSignature();clearTimeout(viewportTimer)
  const path=meanLayer()?'https://yongbyon-pages-api-production.up.railway.app/study/mean-range?':'https://yongbyon-pages-api-production.up.railway.app/study/viewport?'
  const r=await fetch(path+new URLSearchParams({id:s.id,...layerParams(),x,y,w,h,a,tail}))
  if(!r.ok)throw Error()
  return r.json()
 }
 const frames=new Map()
 async function renderFrame(s,limits,palette,captureOnly=false){
  const transformed=!captureOnly&&derived()
  const key=JSON.stringify([transformed?layerKeyFor(s):s.id,limits,palette])
  if(frames.has(key))return frames.get(key)
  const url=(transformed?'https://yongbyon-pages-api-production.up.railway.app/study/temporal?':'https://yongbyon-pages-api-production.up.railway.app/study/colour?')+new URLSearchParams({id:s.id,lo:limits[0],hi:limits[1],palette,...(transformed?layerParams():{})})
  const response=await fetch(url)
  if(!response.ok)throw Error()
  const src=URL.createObjectURL(await response.blob())
  try{
   const img=Object.assign(new Image(),{crossOrigin:'anonymous'})
   img.src=src;await img.decode()
   img.dataset.empty=String(response.headers.get('X-Valid')==='0')
   img.dataset.valid=response.headers.get('X-Valid')||''
   img.dataset.histogram=response.headers.get('X-Histogram')||''
   const frame={img,clip:response.headers.get('X-Clip').split(',')}
   frames.set(key,frame)
   if(frames.size>6)frames.delete(frames.keys().next().value)
   return frame
  }finally{URL.revokeObjectURL(src)}
 }
 async function decodeFrame(s,limits){
  const palette=q('colours').value
  if(stepK||derived()||locked||mode==='custom'||mode==='visible'||palette!=='citrus')return renderFrame(s,limits,palette)
  const variant=publicScenes.find(p=>p.id===s.id)
  const v=mode==='local'?variant.main:variant.shared
  const img=Object.assign(new Image(),{crossOrigin:'anonymous'})
  img.src=v.detail;await img.decode()
  return {img,clip:v.clip}
 }
 let playing=false,playTimer=0,playTicket=0
 function stopPlay(){
  ++playTicket;playing=false;clearTimeout(playTimer)
  txt('sequence-play','▶ Play');flag(q('sequence-play'),false)
 }
 async function schedule(){
  const ticket=++playTicket
  clearTimeout(playTimer)
  if(!playing||!q('busy').hidden||meanLayer())return
  const next=sequence.indexOf(idx)+1
  if(next>=sequence.length&&!q('repeat').checked){stopPlay();return}
  // Keep the old image, legend, samples and date together until the next is decoded.
  const due=performance.now()+Number(q('delay').value)
  const i=sequence[next%sequence.length],s=records[i]
  try{
   const key=windowSignature(),area=!deltaLayer()&&mode==='visible'&&!locked?await viewport(s):null
   if(ticket!==playTicket)return
   const frame=await decodeFrame(s,area?.limits||(!deltaLayer()&&!locked&&(mode==='local'||mode==='visible')?s.limits:limits()))
   if(ticket!==playTicket)return
   playTimer=window.setTimeout(()=>{
    if(ticket!==playTicket)return
    if(start||drawing.length||document.querySelector('dialog[open]')){stopPlay();return}
    if(area&&key!==windowSignature()){schedule();return}
    if(next>=sequence.length&&!q('repeat').checked){stopPlay();return}
    setDate(i,{...frame,area})
   },Math.max(0,due-performance.now()))
  }catch{
   if(ticket===playTicket){stopPlay();txt('play-caption','Could not load the next capture. Check the preview server.')}
  }
 }
 click('sequence-play',()=>{
  if(playing){stopPlay();return}
  if(compare)toggleCompare(false)
  if(!q('thermal').checked||+q('alpha').value===0){
   q('thermal').checked=true;q('alpha').value='65';txt('alpha-out','65%');stampLayer();view()
  }
  playing=true;txt('sequence-play','Ⅱ Pause');flag(q('sequence-play'),true)
  if(idx===sequence.at(-1)&&!q('repeat').checked){idx=sequence[0];refresh();loadCoverage();chart();list();store()}
  else if(q('busy').hidden)schedule()
 })
 listen('delay','change',schedule)
 listen('frame','input',e=>setDate(sequence[+e.target.value]))
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPlay()})
 document.addEventListener('keydown',e=>{if(e.key==='Escape')stopPlay()})
 function frameStatus(pos){
  q('frame').max=sequence.length-1;q('frame').value=pos
  q('frame').setAttribute('aria-valuetext',current().stamp)
  q('sequence-play').disabled=sequence.length<2||meanLayer()||blockedBaseline()
  if(meanLayer()){txt('play-caption','One average map · The slider changes the reference date. Choose Δ from avg to play differences.');return}
  const gap=pos?(current().t-records[sequence[pos-1]].t)/1000:0
  const label=gap<120?Math.round(gap)+' s':gap<86400?(gap/3600).toFixed(1)+' h':(gap/86400).toFixed(1)+' d'
  txt('play-caption',(pos?'Δt '+label:'First capture')+' · One frame per capture · '+(deltaLayer()?(centredMap()?'Normalised Δ · ±':'Δ from average · ±')+deltaBound()+' K':locked?'Range locked':mode==='local'||mode==='visible'?'Colours rescale':'Fixed range'))
 }
 let compare=false,autoLock=false,bIndex=0,frameB=null,pairJob=0,phase='',first=null,priorCut=50
 const checks=saved.checks||{}
 const checkKey=()=>current().id+'/'+records[bIndex].id
 const pairs=()=>checks[checkKey()]||[]
 const split=()=>+q('pair-cut').value/100
 function referenceOptions(){
  const other=sequence.filter(i=>i!==idx)
  if(!other.includes(bIndex))bIndex=other.find(i=>i>idx)??other.at(-1)??idx
  q('compare-date').replaceChildren(...other.map(i=>new Option(records[i].stamp,i)))
  q('compare-date').value=String(bIndex)
  q('compare-live').disabled=derived()||other.length===0||!shown
  if(!other.length&&compare)toggleCompare(false)
 }
 function pairSummary(){
  const rows=pairs()
  q('undo-pair').hidden=!rows.length
  const rms=Math.sqrt(rows.reduce((s,[a,b])=>s+(a[0]-b[0])**2+(a[1]-b[1])**2,0)/rows.length)
  txt('registration',rows.length?rows.length+' landmark pair'+(rows.length===1?'':'s')+' · RMS separation '+rms.toFixed(1)+' m · Includes pointing error. No alignment correction applied.':'Use the same stable landmark in both images to measure apparent displacement.')
 }
 function clipWarning(id,clip){
  const el=q(id==='B'?'compare-stamp':'map-date')
  el.querySelector('.clip-alert')?.remove()
  if(!q('thermal').checked||+q('alpha').value===0)return
  if(id==='A'&&derived()&&image?.dataset.empty==='true'){
   const message=node('small','No qualifying thermal cells · Lower the minimum or change the filter')
   message.className='clip-alert';el.append(message);return
  }
  const fraction=Number(clip[0])+Number(clip[1])
  if(fraction<20)return
  const warning=node('small',Math.min(100,fraction).toFixed(0)+'% of '+(derived()?'map':'capture')+' outside colour range')
  warning.className='clip-alert'
  el.append(warning)
 }
 function positionLine(){
  q('swipe-line').style.left=split()*100+'%'
  q('swipe-line').hidden=!compare||split()===0||split()===1
  q('compare-stamp').hidden=!compare||split()===1
  q('map-date').hidden=compare&&split()===0
  view()
 }
 async function refreshPair(){
  const request=++pairJob
  frameB=null;q('tie-pick').disabled=true
  if(!compare||!shown)return
  const s=records[bIndex]
  q('pair-note').textContent=''
  txt('compare-stamp','B · Loading…')
  positionLine();pairSummary()
  try{
   const {img,clip}=await renderFrame(s,shown,q('colours').value)
   if(request!==pairJob||!compare)return
   frameB=img;q('tie-pick').disabled=false
   txt('compare-stamp','B · '+lightName(s)+' · '+local(s)+' Pyongyang')
   q('compare-stamp').append(node('small',s.stamp+'  /  Sun '+deg(s.sun?.elevation)))
   clipWarning('B',clip)
   if(!phase)txt('pair-note','A left · B right · Shared legend '+shown.map(v=>+v.toFixed(2)).join('–')+' K · B clipped ↓ '+clip[0]+'%  ↑ '+clip[1]+'%. Sampling uses A.')
   view()
  }catch{if(request===pairJob){txt('compare-stamp','B unavailable');stopPlay()}}
 }
 function toggleCompare(on){
  if(on){
   flat();stopPlay();referenceOptions()
   q('thermal').checked=true
   if(!+q('alpha').value){q('alpha').value='65';txt('alpha-out','65%')}
   if(coverageOn())q('grid-toggle').click()
   autoLock=!locked
   if(autoLock)locked=(mode==='local'?common:shown).slice()
  }else cancelPair()
  compare=on
  q('analysis').classList.toggle('comparing',on)
  q('pairing').hidden=!on
  q('grid-toggle').disabled=on||!surface.hidden
  q('thermal').disabled=on
  q('range-lock').disabled=on
  flag(q('compare-live'),on)
  stampLayer();positionLine();chart();reflectLock()
  if(on){if(autoLock)refresh();else refreshPair()}
  else if(autoLock){autoLock=false;lockRange(false);refresh()}
 }
 function paintSwipe(){
  if(!compare||!surface.hidden)return
  const cut=width*split()
  ctx.save()
  ctx.beginPath();ctx.rect(cut,0,width-cut,height);ctx.clip()
  ctx.fillStyle='#152a3a';ctx.fillRect(0,0,width,height)
  const radius=metres*Math.hypot(width,height)/2
  ctx.translate(width/2,height/2);ctx.rotate(rotation());ctx.scale(1/metres,1/metres);ctx.translate(-cx,-cy)
  backdrop(ctx,cx-radius,cy-radius,cx+radius,cy+radius,metres)
  if(frameB){
   const g=records[bIndex].grid
   ctx.globalAlpha=Number(q('alpha').value)/100
   ctx.imageSmoothingEnabled=metres>g.dx*.75
   ctx.drawImage(frameB,g.x,g.y,g.w*g.dx,g.h*g.dy)
  }
  ctx.restore()
 }
 function cancelPair(){
  if(!phase)return
  phase='';first=null;q('pair-cut').value=priorCut;q('pair-cut').disabled=false
  txt('tie-pick','Check alignment');positionLine();choose('move')
  txt('pair-note','A left · B right · Same display limits. Sampling uses A.')
 }
 function landmark(p){
  if(phase==='A'){
   first=p;phase='B';q('pair-cut').value=0
   txt('pair-note','B · Mark the same landmark on the second image.')
  }else{
   ;(checks[checkKey()]??=[]).push([first,p])
   cancelPair();pairSummary();store()
  }
  positionLine()
 }
 click('compare-live',()=>toggleCompare(!compare))
 listen('pair-cut','input',positionLine)
 const grip=q('swipe-line')
 grip.onpointerdown=e=>{if(e.button===0)grip.setPointerCapture(e.pointerId)}
 grip.onpointermove=e=>{
  if(!grip.hasPointerCapture(e.pointerId))return
  const bounds=canvas.getBoundingClientRect()
  q('pair-cut').value=String(keep(100*(e.clientX-bounds.left)/bounds.width,1,99))
  positionLine()
 }
 listen('compare-date','change',e=>{cancelPair();stopPlay();bIndex=+e.target.value;refreshPair();chart()})
 click('pair-swap',()=>{cancelPair();const b=bIndex;bIndex=idx;setDate(b)})
 click('tie-pick',()=>{
  if(phase){cancelPair();return}
  if(!frameB||!image)return
  stopPlay();choose('move')
  phase='A';priorCut=+q('pair-cut').value;q('pair-cut').value=100;q('pair-cut').disabled=true
  txt('tie-pick','Cancel check');txt('pair-note','A · Mark a stable landmark on the first image. Then mark the same feature in B.')
  positionLine()
 })
 click('undo-pair',()=>{pairs().pop();pairSummary();store();view()})

 // In this projection the observer faces along the negative screen-y axis.
 // For a true bearing A the camera's grid vector is (sin A, -cos A).
 let cameraMode='',priorOrbit=null
 function sunView(){
  const s=current().sun
  const day=!!geo.terrain&&s?.elevation>0&&s.azimuth!=null
  const sensor=!!geo.terrain&&s?.sensorAzimuth!=null&&s.offNadir!=null
  q('view-sun').disabled=!day
  q('view-capture').disabled=!sensor
  if(cameraMode==='sun'&&!day||cameraMode==='capture'&&!sensor)restoreOrbit()
  const solar=cameraMode==='sun'
  if(cameraMode){
   q('pitch').value=String(solar?90-s.elevation:s.offNadir)
   q('exaggeration').value='1'
   q('light').value=solar?'solar':priorOrbit.light
   turn(180-((solar?s.azimuth:s.sensorAzimuth)+geo.terrain.north),true)
  }
  flag(q('view-sun'),solar)
  flag(q('view-capture'),cameraMode==='capture')
  const sensorNote=sensor?'Sensor '+s.sensorAzimuth.toFixed(1)+'° azimuth · '+s.offNadir.toFixed(1)+'° off nadir. Approximate view.':'Sensor direction unavailable.'
  txt('sun-camera-note',sensorNote+(cameraMode?' Following '+(solar?'sun':'sensor')+' at 1×. Click again to restore.':''))
  syncSunlight()
 }
 function syncSunlight(){
  const s=current().sun,day=s?.elevation>0&&s.azimuth!=null
  const on=day&&q('terrain-sun').checked
  q('terrain-sun').disabled=!day
  q('light').disabled=on
  q('incidence-key').hidden=q('incidence-controls').hidden=!on
  q('terrain-sun').closest('label').title=day?'Show sunlight on terrain':s?.elevation<=0?'Sun below horizon':'Solar direction unavailable'
  txt('ray-caption',day?'Sun '+s.azimuth.toFixed(1)+'° az · '+s.elevation.toFixed(1)+'° up':'')
  txt('incidence-help',!day?(s?.elevation<=0&&s?.elevation!=null?'Sun below horizon. Overlay off.':'No solar direction available.'):
   on?'Blue to gold · grazing to direct light. The arrow shows incoming sunlight. No cast shadows or temperature adjustment.':'Select Sunlight above the map to see the incoming ray and slope illumination from any angle.')
 }
 listen('sun-mix','input',()=>{txt('sun-mix-out',q('sun-mix').value+'%');delayTerrain()})
 listen('terrain-sun','change',()=>{syncSunlight();delayTerrain()})
 function restoreOrbit(){
  cameraMode=''
  if(!priorOrbit)return
  q('pitch').value=priorOrbit.pitch;q('exaggeration').value=priorOrbit.exaggeration
  q('light').value=priorOrbit.light
  turn(priorOrbit.angle,true);priorOrbit=null
 }
 for(const mode of ['capture','sun'])click('view-'+mode,()=>{
  if(cameraMode===mode)restoreOrbit()
  else{
   priorOrbit??={angle,pitch:q('pitch').value,exaggeration:q('exaggeration').value,light:q('light').value}
   cameraMode=mode
  }
  sunView();delayTerrain()
 })
 listen('terrain-width','change',delayTerrain)
 for(const id of ['pitch','exaggeration','reset-relief','turn-back','turn-next','turn-north'])listen(id,id==='pitch'||id==='exaggeration'?'input':'click',manualOrbit)
 function manualOrbit(){
  if(cameraMode){cameraMode='';priorOrbit=null;sunView()}
 }


 // Temporal layers share the spatial transform and the current acquisition filter.
 let minImages=2,captureAlpha=q('alpha').value,temporalAlpha='100'
 function drawDistribution(img){
  const values=img.dataset.histogram.split(',').map(Number)
  const peak=Math.max(1,...values),count=values.reduce((sum,n)=>sum+n,0)
  const bars=values.map(n=>{
   const bar=node('span')
   bar.style.height=n/peak*100+'%'
   return bar
  })
  q('difference-bars').replaceChildren(...bars)
  txt('difference-count',count.toLocaleString('en-GB')+' of '+Number(img.dataset.valid).toLocaleString('en-GB')+' cells in range')
 }
 const meanLayer=()=>mapView==='mean',deltaLayer=()=>mapView==='delta'
 const derived=()=>mapView!=='capture'
 const scopeText=()=>seriesFilter==='all'?'All':seriesFilter==='day'?'Day':'Night'
 const deltaBound=()=>+q('delta-limit').value
 let normalise=false
 const ranges={raw:'20',centred:'5'}
 const centredMap=()=>normalise&&deltaLayer()
 const rangeMode=()=>normalise?'centred':'raw'
 function setNormalisation(value){
  ranges[rangeMode()]=q('delta-limit').value
  normalise=value
  q('centre-scene').checked=q('centre-chart').checked=value
  q('delta-limit').value=ranges[rangeMode()]
 }
 for(const id of ['centre-scene','centre-chart'])listen(id,'change',e=>{
  setNormalisation(e.target.checked)
  if(!normalise)subsetIds=null
  changeBaseline()
 })
 const layerParams=()=>({scope:seriesFilter,min:minImages,kind:mapView,normalise:Number(centredMap()),...(needsBaseline()?{baseline:profile?.key}:{})})
 const layerKeyFor=s=>derived()?[mapView,seriesFilter,minImages,centredMap(),needsBaseline()?profile?.key||'missing':'',meanLayer()?'average':s.id].join('/'):s.id
 const mapGroup=q('time-layers')
 mapGroup.hidden=!temporalGrid||records.length<2
 q('difference-ramp').style.background='linear-gradient(to right,'+differenceStops.map(c=>'rgb('+c.join(',')+')').join(',')+')'
 if(temporalGrid)txt('time-method','Each '+temporalGrid.dx.toFixed(2)+' m cell uses the coarsest grid spacing in the collection. Within each capture, valid pixels are weighted by overlap area. A capture counts if it covers at least half the cell with valid data. Qualifying captures then count equally.')
 function syncThermalViews(){
  const enough=!!temporalGrid&&sequence.length>=2
  if(!enough)mapView='capture'
  const min=q('min-images')
  if(enough){
   minImages=keep(minImages,2,sequence.length)
   if(min.options.length!==sequence.length-1)min.replaceChildren(...sequence.slice(1).map((_,i)=>new Option(String(i+2),String(i+2))))
   min.value=String(minImages)
  }
  for(const b of all('[data-thermal-view]')){
   flag(b,b.dataset.thermalView===mapView)
   b.disabled=!enough&&b.dataset.thermalView!=='capture'
  }
  q('analysis').classList.toggle('is-delta',deltaLayer())
  q('analysis').classList.toggle('is-mean',meanLayer())
  q('time-settings').hidden=!derived()
  q('difference-key').hidden=!deltaLayer()
  q('difference-scale').hidden=blockedBaseline()
  q('temporal-readout').hidden=!derived()
  q('grid-toggle').disabled=derived()||!surface.hidden||compare
  q('compare-live').disabled=derived()||sequence.length<2
  q('scale-choice').querySelector('[value=local]').textContent=meanLayer()?'Average':'Per image'
  txt('cool-end','−'+deltaBound()+(centredMap()?' K lower':' K cooler'))
  txt('warm-end','+'+deltaBound()+(centredMap()?' K higher':' K warmer'))
  showAreaSettings()
  txt('centre-explainer',needsBaseline()?'':centredMap()?'Image mean '+fmt(current().scene.mean)+' · Reduces shifts shared by the whole image. Seasonal effects can remain.':'Optional for broad seasonal shifts. Also applies to Δ from time average in the graph.')
  q('difference-bars').replaceChildren();txt('difference-count','')
  const baseline=scopeText()+' · '+sequence.length+' captures'
  txt('time-explain',baseline+' · '+(meanLayer()?'Average at each location. The date selects a reference for the readout.':centredMap()?'Local contrast minus its time average.':'Selected value minus its time average.')+(seriesFilter==='all'?' Day and night are mixed.':'')+' Uneven date coverage can create seams.')
  resetProbe()
 }
 function switchThermalView(next){
  if(mapView===next)return
  stopPlay()
  if(compare)toggleCompare(false)
  if(coverageOn())q('grid-toggle').click()
  if(derived())temporalAlpha=q('alpha').value;else captureAlpha=q('alpha').value
  mapView=next
  q('thermal').checked=true
  q('alpha').value=derived()?temporalAlpha:captureAlpha
  if(+q('alpha').value===0)q('alpha').value=derived()?'100':'65'
  txt('alpha-out',q('alpha').value+'%')
  refresh()
 }
 all('[data-thermal-view]').forEach(b=>b.onclick=()=>switchThermalView(b.dataset.thermalView))
 listen('min-images','change',e=>{minImages=+e.target.value;refresh()})
 listen('delta-limit','change',()=>refresh())
 function stampAverage(){
  const title=node('b','Average')
  q('map-date').replaceChildren(title,node('strong',scopeText()+' · '+sequence.length+' captures · ≥'+minImages+' per cell'),
   node('small',records[sequence[0]].date+' – '+records[sequence.at(-1)].date+' UTC'))
 }
 let probeTimer=0,probeKey='',probeSerial=0
 function resetProbe(){
  q('value-marker').hidden=true
  clearTimeout(probeTimer);probeKey='';probeSerial++
  txt('temporal-readout',derived()?'Reading common grid…':'')
 }
 function inspectCell(){
  if(!derived()||blockedBaseline())return
  const g=temporalGrid,at=surface.hidden&&cursor?cursor:[cx,cy]
  const x=Math.floor((at[0]-g.x)/g.dx),y=Math.floor((at[1]-g.y)/g.dy)
  const label=surface.hidden&&cursor?'Cursor':'Map centre'
  const key=[idx,x,y,label,q('thermal').checked,+q('alpha').value>0].join('/')
  if(probeKey===key)return
  probeKey=key;clearTimeout(probeTimer)
  q('value-marker').hidden=true
  const ticket=++probeSerial,el=q('temporal-readout')
  if(!q('thermal').checked||+q('alpha').value===0){el.textContent='Thermal layer hidden.';return}
  if(x<0||y<0||x>=g.w||y>=g.h){el.textContent=label+' · Outside the common grid';return}
  el.textContent=label+' · Reading cell…'
  probeTimer=window.setTimeout(async()=>{
   try{
    const r=await fetch('https://yongbyon-pages-api-production.up.railway.app/study/cell?'+new URLSearchParams({id:current().id,...layerParams(),x,y}))
    if(!r.ok)throw Error()
    const v=await r.json()
    if(ticket!==probeSerial)return
    if(deltaLayer()&&v.delta!=null&&Math.abs(v.delta)<=deltaBound()){
     q('value-marker').style.left=(50+50*v.delta/deltaBound())+'%'
     q('value-marker').hidden=false
    }
    const n=v.count+' / '+v.total+' captures'
    const delta=v.delta==null?'—':(v.delta>=.005?'+':'')+fmt(v.delta)
    const caption=centredMap()?'   ·   Mean contrast '+fmt(v.mean)+'   ·   Selected contrast '+fmt(v.value):'   ·   Average '+fmt(v.mean)+'   ·   Selected '+fmt(v.value)
    el.replaceChildren(node('strong',label+' · '+n),node('span',caption+'   ·   Δ '+delta))
    if(v.mean==null)el.append(node('span','   ·   Below minimum'))
    else if(v.value==null)el.append(node('span','   ·   No selected value'))
   }catch{if(ticket===probeSerial)el.textContent='Common grid reading unavailable.'}
  },95)
 }
 async function meanRange(s){
  const r=await fetch('https://yongbyon-pages-api-production.up.railway.app/study/mean-range?'+new URLSearchParams({id:s.id,...layerParams()}))
  if(!r.ok)throw Error()
  return r.json()
 }


 // A single, explicitly chosen set of reference cells supplies every image
 // offset in both the plot and the map. Only the server computes the means.
 const areaPanels=['map','chart']
 let areaMode='scene',referencePolygon=saved.referencePolygon||null,subsetIds=null
 let drawingReference=false,profile=null,profileKey='',pendingProfile=null,profileError=''
 let referenceMask=null,maskVisible=false,maskBusy=false,maskError=''
 const fixedArea=()=>normalise&&areaMode!=='scene'
 const needsBaseline=()=>fixedArea()&&deltaLayer()
 const activeArea=()=>fixedArea()&&(deltaLayer()||metric()==='time')
 const blockedBaseline=()=>needsBaseline()&&!profile?.cells
 const referenceMean=i=>fixedArea()?profile?.means[records[i].id]??null:records[i].scene.mean
 const numberOf=n=>n.toLocaleString('en-GB')
 function clearProfile(){
  profile=null;pendingProfile=null;profileError='';profileKey=''
  referenceMask=null;maskVisible=false;maskBusy=false;maskError=''
 }
 function prepareReference(){
  const points=areaMode==='polygon'?referencePolygon:null
  if(!activeArea()||!temporalGrid||areaMode==='polygon'&&!points||sequence.length<2){
   clearProfile();return
  }
  const body=JSON.stringify({scope:seriesFilter,ids:subsetIds,points})
  if(body===profileKey&&(profile||pendingProfile))return pendingProfile
  clearProfile();profileKey=body
  const task=fetch('https://yongbyon-pages-api-production.up.railway.app/study/baseline',{method:'POST',headers:{'Content-Type':'application/json'},body})
   .then(async r=>{
    if(!r.ok)throw Error()
    const result=await r.json()
    if(pendingProfile===task)profile=result
   }).catch(()=>{
    if(pendingProfile===task)profileError=points?'Cannot use this outline. Check for crossing edges or redraw.':'Reference calculation failed. Check the local preview.'
   }).finally(()=>{
    if(pendingProfile===task)pendingProfile=null
   })
  pendingProfile=task
  return task
 }
 function referenceMessage(){
  if(profileError)return profileError
  if(!temporalGrid||sequence.length<2)return 'At least two captures on a shared grid are required.'
  if(areaMode==='polygon'&&!referencePolygon)return 'Draw a polygon on the flat map. Only cells shared by every selected capture count.'
  if(!profile)return 'Finding the same valid cells across captures…'
  const {cells,ids,requested}=profile
  if(!cells)return requested===0?'No grid centres in this polygon. Draw a larger area.':
   'No shared cells across '+ids.length+' captures'+(requested!=null?' in this polygon':'')+'. '+(profile.suggestion?'Review a smaller set below.':'Try another filter or area.')
  const n=numberOf(cells)+(requested==null?'':' of '+numberOf(requested))
  const currentMean=referenceMean(idx)
  return n+' shared cells · '+ids.length+' captures · '+(currentMean==null?'Current capture excluded.':fmt(currentMean)+' for this capture.')+
   (cells<10?' Very small reference.':'')+(maskVisible?' Mint shows the cells used.':'')+(maskError?' '+maskError:'')
 }
 function showAreaSettings(){
  const fixed=activeArea(),candidate=profile?.suggestion
  const ids=subsetIds||candidate?.ids
  const skipped=ids?records.filter(s=>fits(s,seriesFilter)&&!ids.includes(s.id)):[]
  for(const key of areaPanels){
   const el=id=>q(key+'-'+id)
   el('area-settings').hidden=!normalise||(key==='map'?!deltaLayer():metric()!=='time')
   el('area').value=areaMode
   el('polygon').hidden=areaMode!=='polygon'
   el('draw').textContent=drawingReference?'Cancel drawing':referencePolygon?'Redraw reference':'Draw reference'
   el('clear').hidden=!referencePolygon||drawingReference
   el('area-status').hidden=!fixed
   el('area-status').textContent=fixed?referenceMessage():''
   el('area-status').classList.toggle('no-area',fixed&&!profile?.cells&&!pendingProfile)
   el('mask-actions').hidden=!fixed||!profile?.cells
   flag(el('mask'),maskVisible)
   el('mask').textContent=maskBusy?'Loading…':maskVisible?'Hide cells':'Show cells'
   el('mask').disabled=maskBusy
   el('subset').hidden=!fixed||!ids
   el('subset').textContent=subsetIds?'Restore full set':candidate?'Use '+ids.length+' captures · '+numberOf(candidate.cells)+' cells':''
   el('omissions').hidden=!fixed||!skipped.length
   el('omissions').textContent=skipped.length?(subsetIds?'Excluded · ':'Would exclude · ')+skipped.map(s=>s.stamp).join(' / '):''
  }
 }
 function changeBaseline(){
  stopPlay()
  if(drawingReference)choose('move')
  refresh();update()
 }
 function beginOutline(){
  if(drawingReference){choose('move');return}
  stopPlay();flat();cancelPair()
  if(compare)toggleCompare(false)
  choose('polygon');drawingReference=true
  hint();showAreaSettings()
  q('atlas').scrollIntoView({block:'nearest'});q('atlas').focus({preventScroll:true})
 }
 function setOutline(points){
  referencePolygon=points;subsetIds=null
  choose('move');changeBaseline()
 }
 async function showReference(fit){
  const active=profile
  if(!active?.cells)return
  if(!fit&&maskVisible){maskVisible=false;showAreaSettings();view();return}
  flat()
  if(compare)toggleCompare(false)
  if(fit){
   const [l,t,r,b]=active.box
   cx=(l+r)/2;cy=(t+b)/2
   metres=keep(Math.hypot(r-l,b-t)*1.12/Math.min(width,height),.1,span/20)
  }
  q('atlas').scrollIntoView({block:'nearest'})
  if(!referenceMask){
   const img=Object.assign(new Image(),{crossOrigin:'anonymous'})
   img.src='https://yongbyon-pages-api-production.up.railway.app/study/reference-mask?baseline='+active.key
   maskBusy=true;showAreaSettings()
   try{
    await img.decode()
    if(profile!==active)return
    referenceMask=img;maskError=''
   }catch{
    if(profile===active){maskError='Cell overlay unavailable.';maskBusy=false;showAreaSettings()}
    return
   }
   maskBusy=false
  }
  maskVisible=true;showAreaSettings();view()
 }
 function paintReference(context){
  if(!maskVisible||!referenceMask||!activeArea()||!surface.hidden||compare)return
  const g=temporalGrid
  context.globalAlpha=1;context.imageSmoothingEnabled=false
  context.drawImage(referenceMask,g.x,g.y,g.w*g.dx,g.h*g.dy)
 }
 for(const prefix of areaPanels){
  listen(prefix+'-area','change',e=>{
   areaMode=e.target.value;subsetIds=null;changeBaseline()
  })
  click(prefix+'-draw',beginOutline)
  click(prefix+'-clear',()=>setOutline(null))
  click(prefix+'-mask',()=>showReference(false))
  click(prefix+'-area-fit',()=>showReference(true))
  click(prefix+'-subset',()=>{
   subsetIds=subsetIds?null:profile?.suggestion?.ids||null
   changeBaseline()
  })
 }


 // Operator-supplied geometry, kept separate from publication evidence and
 // from personally reviewed matches. All sampling uses the native SBT grids.
 const {contrasts}=JSON.parse(q('data').textContent)
 const annotations=geo.annotations,places=annotations?.places||[]
 const areaNames=['5 MWe and ELWR reactors','Reprocessing','Enrichment']
 const refs=contrasts?.refs||[]
 const jSite=places.find(p=>p.name==='Probable Enrichment Facility (Yongbyon-J)'&&p.sampleable)
 const areaGroups=[
  ['5 MWe Reactor','ELWR','5 MWe discharge point','ELWR discharge point'],
  ['Radiochemical Laboratory','Radiochemical Laboratory Steam Plant'],
  ['Uranium Enrichment Facility','Enrichment Hall 1','Enrichment Hall 2','Enrichment Hall 3']
 ].map(names=>names.map(name=>places.find(p=>p.name===name)).filter(Boolean))
 const bankPoints=refs.length?areaGroups[0].splice(2,2,...refs.slice(0,2)):[]
 if(jSite)areaGroups[2].push(jSite)
 const primaryPlaces=areaGroups.flat().filter(p=>!refs.includes(p))
 const roofAreas=geo.roofs||[]
 if(roofAreas.length){
  for(const a of roofAreas)if(a.key==='halls')a.name='Halls 1–2'
  for(const i of [1,2])areaGroups[i]=roofAreas.filter(a=>a.slot===i)
 }
 const mappedPlaces=[...places,...refs,...roofAreas]
 const roofViews={
  1:[['all','Overview',['main','processing','storage','steam']],['lab','Laboratory',['main','processing','storage']],['steam','Steam plant',['steam']]],
  2:[['both','Both sites',['halls','hall3','j']],['uef1','UEF1 halls',['halls','hall3','annex']],['j','Yongbyon-J',['j','jAnnex']],['conversion','Conversion',['uo2','uf4','metal']]]
 }
 const extents=['','all','both']
 function focusTitle(slot){
  if(slot===0||extents[slot]===roofViews[slot][0][0])return areaNames[slot]
  return roofViews[slot].find(v=>v[0]===extents[slot])?.[1]||areaNames[slot]
 }
 function studyItems(items){
  if(items===areaGroups[0]&&refs.length)return [...items,...new Set(waterRef.map(i=>refs[i]))]
  const slot=areaGroups.indexOf(items)
  if(slot>0&&roofAreas.length){
   const keys=roofViews[slot].find(v=>v[0]===extents[slot])[2]
   return keys.map(k=>items.find(p=>p.key===k)).filter(Boolean)
  }
  if(slot===2&&jSite&&extents[2]!=='both')return items.filter(p=>(p===jSite)===(extents[2]==='j'))
  return items
 }
 function savedFor(slot){
  return bookmarks.find(b=>b.slot===slot&&(!slot||(b.extent||(slot===1?'all':'uef1'))===extents[slot]))
 }
 function enrichmentOptions(parent,slot){
  if(slot===0||(!roofAreas.length&&(slot!==2||!jSite)))return
  const group=node('div');group.className='extent-options'
  group.setAttribute('role','group');group.setAttribute('aria-label',areaNames[slot]+' area')
  const views=roofAreas.length?roofViews[slot]:roofViews[slot].slice(0,3)
  for(const [key,label] of views){
   const b=button(label,()=>{
    if(extents[slot]===key)return
    extents[slot]=key
    for(const entry of document.querySelectorAll('[data-extent][data-area="'+slot+'"]'))flag(entry,entry.dataset.extent===key)
    articleZoom=1
    showViews()
    const targets='#facility-readings-'+slot+' .spot-series,#guide-'+slot+' .focus-plot,#flight-story .spot-series'
    for(const graph of document.querySelectorAll(targets)){
     if(graph.closest('#flight-story')&&lastStep!==slot+1)continue
     fillMini(graph,slot)
    }
    if(tourActive()){
     routeViews[slot+1]=groupView(slot,width,height,'story')
     paintFlight(flightPosition)
    }else if(!group.closest('.facility-step')){
     pickedPlace=null;ensureAnnotations()
     flyToView(groupView(slot,width,height))
    }
    view()
   })
   b.dataset.extent=key;b.dataset.area=String(slot);flag(b,key===extents[slot]);group.append(b)
  }
  parent.append(group)
 }
 // Match once when sampling or restoring a selection. The graph and map
 // then share its colour and name without drawing a second set of vertices.
 function placeFor(type,points){
  return mappedPlaces.find(p=>type===p.type&&(points===p.points||points.length===p.points.length&&
   points.every(([x,y],i)=>p.points[i][0]===x&&p.points[i][1]===y)))
 }
 const selectionFor=item=>shapes.find(s=>!s.off&&s.place===item)
 const ink=['#ffce87','#87ede1','#f5b5e5','#afc6ff','#bde888','#ff9788','#ead99b','#b6edef']
 const placeCentre=p=>[0,1].map(k=>p.points.reduce((sum,c)=>sum+c[k],0)/p.points.length)
 const shortName=p=>p===jSite?'Yongbyon-J':p.name.replace('Radiochemical Laboratory Steam Plant','Steam plant').replace('Uranium Enrichment Facility','UEF1').replace('Enrichment Hall ','Hall ').replace('discharge point','outlet')
 let pickedPlace=null,framing=-1,fromArticle=false
 const kmlOn=()=>places.length&&q('show-kml').checked
 function focusItems(){
  if(waterOpen)return refs
  if(framing>=0)return studyItems(areaGroups[framing])
  if(tourActive()&&lastStep>0)return studyItems(areaGroups[lastStep-1])
  const samples=shapes.filter(s=>!s.off&&s.place).map(s=>s.place)
  const slot=areaGroups.findIndex((group,i)=>!q('guide-'+i).hidden)
  const focus=pickedPlace?[pickedPlace]:areaGroups[slot]||[]
  return [...new Set([...studyItems(focus),...samples])]
 }
 function inkPlaces(c,res,important,article=false){
  if(!kmlOn()&&!waterOpen)return
  c.save()
  c.globalAlpha=1;c.lineJoin='round'
  for(const item of mappedPlaces){
   if(waterOpen&&(!refs.includes(item)||item===refs[waterIndex]))continue
   if((refs.includes(item)||roofAreas.includes(item))&&!important.includes(item))continue
   if(bankPoints.includes(item)&&!important.includes(item)&&important.includes(refs[0]))continue
   const active=important.indexOf(item),highlight=active>=0
   if(important.length&&!highlight&&tourActive())continue
   const sample=article||tourActive()||insideEdit()?null:selectionFor(item)
   const color=waterOpen?waterColour(active):sample?.color||(highlight?(refs.includes(item)?waterColour(refs.indexOf(item)):ink[active%ink.length]):'#bdfff4')
   c.beginPath()
   item.points.forEach(([x,y],i)=>{if(!i)c.moveTo(x,y);else c.lineTo(x,y)})
   if(item.type==='point')c.arc(...item.points[0],4*res,0,Math.PI*2)
   c.closePath()
   c.fillStyle=color+(highlight?'21':'0c');c.fill()
   c.strokeStyle='#04121dcb';c.lineWidth=(highlight?3.5:2.7)*res;c.stroke()
   c.strokeStyle=color;c.lineWidth=(highlight?1.8:1.15)*res
   c.setLineDash([6*res,3*res]);c.stroke();c.setLineDash([])
  }
  c.restore()
 }
 // Leaders and label widths are in CSS pixels. The anchor in terrain mode
 // comes from the same projected mesh triangle and depth buffer as the drape.
 function labelPlaces(c,project,w,h,important,raised,relief,article=false){
  if(!kmlOn()||w<100||h<80)return
  const story=!article&&tourActive()
  // Pure elevation has no image texture on which to drape the markings.
  if(relief){
   c.save();c.lineJoin='round'
   for(const p of mappedPlaces){
    if(refs.includes(p)&&!important.includes(p))continue
    if(p.type!=='polygon')continue
    c.beginPath()
    let open=false
    for(let i=0;i<p.points.length;i++){
     const a=p.points[i],b=p.points[(i+1)%p.points.length]
     for(let j=0;j<=16;j++){
      const pt=project([mix(a[0],b[0],j/16),mix(a[1],b[1],j/16)])
      if(!pt){open=false;continue}
      if(open)c.lineTo(...pt)
      else c.moveTo(...pt)
      open=true
     }
    }
    c.lineWidth=3;c.strokeStyle='#04121dba';c.stroke()
    c.lineWidth=1.3;c.setLineDash([5,3]);c.strokeStyle=ink[important.indexOf(p)]||'#cdfbf4';c.stroke();c.setLineDash([])
   }
   c.restore()
  }
  if(!q('kml-names').checked)return
  const labels=[...new Set([...important,...primaryPlaces,...places])]
  const tiny=w<600,small=w<850
  const sampling=!article&&!raised&&!story
  const boxes=sampling?placed.map(([x,top,width,height])=>[x-width/2,top,width,height]):[],out=[]
  const selected=sampling?shapes.filter(s=>!s.off):[]
  const tight=sampling&&h<390&&!drawer.hidden&&selected.length
  const pad=small?7:13
  if(article&&tiny){
   const stamp=q('window-stamp')
   boxes.push([8,8,Math.max(stamp.offsetWidth,Math.min(w-16,215)),Math.max(59,stamp.offsetHeight)])
  }
  const header=article?(tiny?7:82):story&&small?146:story?122:raised?108:tight?8:91
  const footer=article?(tiny?55:48):story?(lastStep===0?Math.min(h*.46,tiny?315:235):small?65+Math.min(innerHeight*.41,365):80):42
  const edge=story&&lastStep>0&&!small?w-380:story&&small?w-58:w-pad
  const size=small?11:12
  c.save();c.font='580 '+size+'px Sans, sans-serif';c.textBaseline='middle';c.textAlign='left'
  for(const item of labels){
   const index=important.indexOf(item),active=index>=0
   if(!active&&(refs.includes(item)||bankPoints.includes(item)&&important.includes(refs[0])))continue
   if(tight&&!active&&!primaryPlaces.includes(item))continue
   const overview=story&&lastStep===0||sampling&&studio.classList.contains('reader-map')&&!insideEdit()
   if(overview&&!active&&(item.type==='point'||!primaryPlaces.includes(item))&&(!sampling||metres>1.5))continue
   const sample=article||story||insideEdit()?null:selectionFor(item)
   if(!active&&(article||story&&lastStep>0||story&&!primaryPlaces.includes(item)))continue
   if(!active&&out.length>=(tiny?4:story?5:raised?10:12))break
   const at=project(placeCentre(item))
   if(!at||at[0]<0||at[1]<0||at[0]>w||at[1]>h)continue
   const [x,y]=at
   const title=sample&&sample.name!==item.name?sample.name:shortName(item)
   let text=title
   while(text.length>8&&c.measureText(text).width>Math.min(w*.53,260))text=text.slice(0,-1)
   if(text!==title)text+='…'
   const tw=Math.ceil(c.measureText(text).width)+19
   const gap=raised?54:article?29:39
   const candidates=[[-1,-1],[1,-1],[-1,-1.7],[1,-1.7],[0,-2.3],[1,1],[-1,1],[0,2]]
   if(item.key==='uf4')candidates.unshift([1,1.08],[-1,1.08],[1,1.55])
   if(item.key==='uo2')candidates.unshift([-1,-1.1],[-1,1])
   if(refs.includes(item))candidates.unshift([1,1],[1,0],[1,-1.7])
   if(item===areaGroups[0][2])candidates.unshift([-1,-1.8],[0,-1.75])
   if(article&&tiny){
    if(item===areaGroups[0][0])candidates.unshift([-1,0],[-1,1])
    if(item===areaGroups[0][1])candidates.unshift([-1,1],[-1,0])
    if(item===refs[0])candidates.unshift([1,.65],[1,1])
    if(item===refs[1])candidates.unshift([1,-.35],[1,-.8],[1,-1.7])
    if(item===refs[2])candidates.unshift([1,.15],[1,-1],[1,.4])
    candidates.push([1,2.4],[-1,2.4],[1,-2.4],[-1,-2.4])
   }
   if(tight){
    if(item===areaGroups[2][0])candidates.unshift([1,0],[-1,0])
    candidates.push([1,0],[-1,0],[-1,1.8],[1,1.8],[0,-3],[0,3])
   }
   let best=null
   for(const [side,vertical] of candidates){
    const l=keep(x+side*(tw/2+(tiny?15:32))-tw/2,pad,Math.max(pad,edge-tw))
    const t=keep(y+gap*vertical-12,header,Math.max(header,h-footer-24))
    if(t+25>h-6||boxes.some(([a,b,d,bh=24])=>l<a+d+6&&l+tw+6>a&&t<b+bh+4&&t+28>b))continue
    if(x>=l-5&&x<=l+tw+5&&y>=t-5&&y<=t+29)continue
    best=[l,t,tw];break
   }
   if(!best)continue
   const [l,t]=best
   const color=sample?.color||(active?(refs.includes(item)?waterColour(refs.indexOf(item)):ink[index%ink.length]):'#cdfbf4')
   boxes.push(best)
   const endX=keep(x,l+8,l+tw-8),endY=t+12
   c.beginPath();c.moveTo(x,y)
   if(raised)c.lineTo(x,y+Math.sign(endY-y)*Math.min(18,Math.abs(endY-y)/2))
   c.lineTo(endX,endY)
   c.strokeStyle='#061320db';c.lineWidth=3;c.stroke()
   c.strokeStyle=color;c.lineWidth=1.2;c.stroke()
   c.beginPath();c.arc(x,y,3.2,0,2*Math.PI);c.fillStyle=color;c.fill()
   c.strokeStyle='#091724';c.stroke()
   out.push({l,t,tw,color,text})
  }
  for(const {l,t,tw,color,text} of out){
   c.fillStyle='#061622ee';c.beginPath();c.roundRect(l,t,tw,24,3);c.fill()
   c.fillStyle=color;c.fillRect(l,t+3,2,18)
   c.fillText(text,l+10,t+12)
  }
  c.restore()
 }
 function fitPlaces(items,w,h){
  if(!items.length)return null
  const ext=[0,1].map(i=>{
   const coords=items.flatMap(p=>p.points.map(v=>v[i]))
   return [Math.min(...coords),Math.max(...coords)]
  })
  const dx=ext[0][1]-ext[0][0],dy=ext[1][1]-ext[1][0]
  const scale=Math.max(220/Math.min(w,h),dx*1.65/w,dy*1.95/h)
  return {cx:(ext[0][0]+ext[0][1])/2,cy:(ext[1][0]+ext[1][1])/2,metres:scale,angle:0}
 }
 function groupView(slot,w,h,source='map'){
  const group=studyItems(areaGroups[slot])
  const saved=savedFor(slot)
  const narrow=w<850,story=source==='story'
  const shiftX=story&&!narrow?-Math.min(190,w*.19):0
  const stacked=story&&narrow
  const shortArticle=source==='article'&&w<600&&h<390
  const base=65+Math.min(innerHeight*.41,365)
  // Keep the upstream sample clear of the image stamp on narrow screens.
  const shiftY=stacked?(128-base)/(2*Math.cos(38*Math.PI/180)):shortArticle?14:0
  const usableW=Math.max(100,w+2*shiftX),usableH=stacked?Math.max(100,1.36*(h-128-base)):shortArticle?Math.max(120,1.95*(h-151)):h
  const framing=saved?{...saved}:fitPlaces(group,usableW,usableH)
  if(!framing)return null
  // Scale a saved crop relative to the default fit, not the height of the
  // editing canvas. The reading panel occupies part of the narrow layout.
  if(saved?.zoomRatio&&group.length)framing.metres=saved.zoomRatio*fitPlaces(group,usableW,usableH).metres
  else if(saved?.viewSpan)framing.metres=saved.viewSpan/Math.min(usableW,usableH)
  const [a,b]=rotated([shiftX*framing.metres,shiftY*framing.metres],-framing.angle*Math.PI/180)
  return {...framing,cx:framing.cx-a,cy:framing.cy-b,title:areaNames[slot],detail:''}
 }
 function ensureAnnotations(){
  q('show-kml').checked=true;q('kml-names').checked=true;syncPlaces()
 }
 function syncPlaces(){
  q('kml-names').disabled=!kmlOn();view()
 }
 const resultsFor=new Map()
 function measurePlace(item){
  if(!resultsFor.has(item)){
   const pending=fetch('https://yongbyon-pages-api-production.up.railway.app/study/series',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({type:item.type,points:item.points})}).then(async r=>{
     if(!r.ok)throw Error('Sampling failed')
     return r.json()
    }).catch(error=>{resultsFor.delete(item);throw error})
   resultsFor.set(item,pending)
  }
  return resultsFor.get(item)
 }
 function miniPlot(host,original,data,caption,idx){
  const slot=areaNames.indexOf(caption)
  const trial=host.id==='water-chart'
  const roof=slot>0&&original.every(p=>Array.isArray(p.contrast))
  const series=trial?waterSeries(original,data):slot===0&&refs.length?reactorSeries(original,data):
   roof?original.map(p=>({name:p.name,values:p.contrast})):null
  const delta=!!series&&host.dataset.plot!=='absolute'
  const group=delta?series:original
  const arrays=delta?series.map(s=>s.values):data.map(row=>row.map(r=>r.value))
  const partial=(k,i)=>!delta&&i>=0&&data[k][i].valid>0&&data[k][i].valid<data[k][i].total
  const support=(k,i)=>delta?roof?'Roof mean minus median of surroundings':'At least 80% in both samples':data[k][i].valid+' of '+data[k][i].total+' cells'
  const valid=arrays.flat().filter(Number.isFinite)
  const box=node('div');box.className='spot-chart'
  if(!valid.length&&!series){box.append(node('p','No retained measurements for this outline.'));host.replaceChildren(box);return}
  if(!valid.length)valid.push(0)
  const bound=Math.ceil(Math.max(...valid.map(Math.abs)))+.5
  const low=delta?-bound:Math.floor(Math.min(...valid))-1,high=delta?bound:Math.ceil(Math.max(...valid))+1
  const dates=records.map(s=>s.t),x=i=>33+(dates[i]-dates[0])/(dates.at(-1)-dates[0]||1)*278
  const y=v=>9+(high-v)/(high-low)*98
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const put=(name,attrs,text='')=>{
   const el=document.createElementNS(svg.namespaceURI,name)
   for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v))
   el.textContent=text;svg.append(el);return el
  }
  svg.setAttribute('viewBox','0 0 320 132')
  svg.setAttribute('role','img');svg.setAttribute('aria-label',caption+(delta?' · Difference in brightness temperature, kelvin.':' · Brightness temperature, kelvin.'))
  for(const value of [low,Math.round((high+low)/2),high]){
   put('line',{x1:33,x2:312,y1:y(value),y2:y(value),stroke:'currentColor',opacity:value===0?.85:.22})
   put('text',{x:0,y:y(value)+3},value)
  }
  const timeFormat=new Intl.DateTimeFormat('en-GB',{month:'short',day:'numeric',timeZone:'Asia/Pyongyang'})
  for(const i of [0,records.length-1])put('text',{x:x(i),y:126,'text-anchor':i?'end':'start'},timeFormat.format(dates[i]))
  if(idx>=0)put('line',{x1:x(idx),x2:x(idx),y1:4,y2:111,stroke:'currentColor','stroke-width':1,opacity:.65})
  const legend=node('div');legend.className='spot-key'
  arrays.forEach((vals,k)=>{
   const sampleIndex=trial?refs.indexOf(original[delta?k+1:k]):slot===0?refs.indexOf(original[delta?k+2:k]):-1
   const paint=sampleIndex>=0?waterColour(sampleIndex):ink[k]
   vals.forEach((v,i)=>{
    if(!Number.isFinite(v))return
    if(Number.isFinite(vals[i-1]))put('line',{x1:x(i-1),y1:y(vals[i-1]),x2:x(i),y2:y(v),stroke:paint,'stroke-width':1.4,'stroke-dasharray':dates[i]-dates[i-1]>604800000?'3 3':'none',opacity:.83})
    const hollow=partial(k,i)
    const dot=put('circle',{cx:x(i),cy:y(v),r:idx===i?4:2.35,fill:hollow?'#091b2b':paint,stroke:hollow?paint:'#081923','stroke-width':hollow?1.1:.5})
    const title=document.createElementNS(svg.namespaceURI,'title')
    title.textContent=group[k].name+' · '+records[i].stamp+' · '+fmt(v)+' · '+support(k,i);dot.append(title)
   })
   const coverage=partial(k,idx)?' ('+Math.floor(100*data[k][idx].valid/data[k][idx].total)+'%)':''
   const key=node('span',shortName(group[k])+'  '+(delta&&vals[idx]>0?'+':'')+fmt(vals[idx])+coverage)
   if(idx>=0)key.title=support(k,idx);key.style.color=paint;legend.append(key)
  })
  const units=node('div',delta?roof?'Local contrast · K':'Difference · K':group.some(p=>p.type==='point')?'Point and area measurements · K':'Mean brightness temperature · K');units.className='spot-units'
  if(series){
   const swap=button(delta?'Temperatures':'Differences',()=>{
    host.dataset.plot=delta?'absolute':'difference'
    miniPlot(host,original,data,caption,idx)
    host.querySelector('button').focus({preventScroll:true})
   })
   swap.className='swap-plot'
   swap.title=delta?'Show mean surface brightness temperatures':roof?'Compare each roof with nearby surfaces':'Compare locations within each capture'
   units.append(swap)
  }
  if(slot===0&&waterChanged()){
   const notice=node('div','Personal comparison · Published findings use the original areas')
   notice.className='water-note';box.append(notice)
  }
  box.append(units,svg,legend)
  const missing=!arrays.some(vals=>Number.isFinite(vals[idx]))
  const covered=records.filter((_,i)=>arrays.every(values=>Number.isFinite(values[i]))).length
  if(stepK)box.append(node('small','Interactive values use '+stepK+' K increments. Article figures use the original measurements.'))
  box.append(node('small',missing?(delta?'No qualifying pair for this capture.':'No valid reading for this capture.'):delta?roof?'Roof mean minus the local median within a 200 m square. At least 80% coverage in each sample. Dashed lines span over seven days.':'At least 80% coverage per area. Dashed lines span over seven days.':covered+' of '+records.length+' images with data for all areas. Open circles indicate partial coverage. Dashed lines span more than seven days.'))
  host.replaceChildren(box)
 }
 function fillMini(host,slot){
  const items=studyItems(areaGroups[slot]).filter(p=>p.sampleable)
  if(!items.length){host.textContent='No matching location available.';return}
  host.textContent='Loading measurements…'
  const generation=host.sequence=(host.sequence||0)+1
  Promise.all(items.map(measurePlace)).then(data=>{
   if(!host.isConnected||host.sequence!==generation)return
   const article=!!host.closest('.facility-step')
   if(article){
    const choices=records.map((s,i)=>i).filter(i=>slot>0&&roofAreas.length?items.some(item=>Number.isFinite(item.contrast[i])):data.every(row=>row[i].valid>0&&Number.isFinite(row[i].value)))
    const prior=areaFrames[slot]
    const date=choices.includes(prior?.date)?prior.date:choices.reduce((a,b)=>a<0||Math.abs(records[b].t-current().t)<Math.abs(records[a].t-current().t)?b:a,-1)
    areaFrames[slot]={host,items,data,choices,date}
    refreshArea(slot)
   }else miniPlot(host,items,data,areaNames[slot],idx)
  }).catch(()=>{if(generation===host.sequence)host.textContent='Measurements unavailable.'})
 }
 async function plotLocations(items,slot=-1){
  pauseFlight()
  items=studyItems(items)
  const wanted=items.filter(p=>p.sampleable&&!shapes.some(s=>s.place===p))
  if(wanted.length>colours.length-shapes.length){
   showChart(true);txt('hint','Remove a selection to make space for these locations.');return
  }
  for(const p of items){
   const existing=shapes.find(s=>s.place===p)
   if(existing)existing.off=false
  }
  await Promise.all(wanted.map(item=>add(item.type,item.points,{name:item.name})))
  showChart(true);update()
  if(slot>=0){
   resize()
   const target=groupView(slot,width,height)
   if(target)flyToView(target)
  }
 }


 let articleVisible=false,articleFocus=0,articleMove=0,articleZoom=1
 const facilityCanvas=q('facility-image'),areaSections=Array.from(document.querySelectorAll('.facility-step'))
 const facilityFigure=q('facility-window')
 let editOrigin=null
 function editFraming(slot,article){
  if(insideEdit())return
  editOrigin={tour:tourActive(),scroll:scrollY,view:tourActive()?routeViews[0]:captureView(),tool,options:!inspector.hidden}
  fromArticle=article;framing=slot
  pauseFlight();flat();if(compare)toggleCompare(false)
  if(!drawer.hidden)showChart(false)
  showOptions(false);closePanes()
  ensureAnnotations();choose('move')
  const editor=q('framing-bar')
  editor.hidden=false;studio.classList.add('framing')
  txt('framing-title',areaNames[slot]+' · Pan, zoom or rotate, then save.')
  txt('save-framing',q('remember').checked?'Save view':'Save for session')
  q('frame-default').disabled=!areaGroups[slot].length
  scrollTo(0,0);resize()
  const camera=groupView(slot,width,height)
  if(camera){cx=camera.cx;cy=camera.cy;metres=camera.metres;turn(camera.angle,true)}
  q('save-framing').focus({preventScroll:true})
 }
 function insideEdit(){return framing>=0}
 function finishFraming(save){
  if(!insideEdit())return
  const slot=framing
  if(save){
   saveFocus(slot)
   store()
  }
  framing=-1
  studio.classList.remove('framing');q('framing-bar').hidden=true
  articleZoom=1
  const origin=editOrigin.view
  cx=origin.cx;cy=origin.cy;metres=origin.metres;turn(origin.angle,true)
  choose(editOrigin.tool)
  if(editOrigin.tour){openingMix=1;startFlight()}
  else showOptions(editOrigin.options)
  if(fromArticle){
   scrollTo({top:editOrigin.scroll,behavior:'instant'});trackArticle()
  }else{
   flightPosition=desired=slot+1
   scrollTo({top:flightDistance()*desired/3,behavior:'instant'})
   paintFlight(desired)
  }
  editOrigin=null
 }
 function paintTour(slot){
  const story=q('flight-story')
  story.replaceChildren()
  studio.classList.toggle('at-stop',slot>=0&&!!areaGroups[slot]?.length)
  if(slot<0||!areaGroups[slot]?.length){story.hidden=true;return}
  story.hidden=false
  const step=areaSections[slot]
  const reviewed=step?.querySelector('.finding')
  const status=node('div',reviewed?'Reviewed finding':contrasts?'Preliminary findings':'Thermal context')
  status.className='spot-status'
  const copy=node('p',step?.querySelector('.area-overview')?.textContent||'')
  const check=step?.querySelector('.area-question')?.cloneNode(true)
  const graph=node('div');graph.className='spot-series'
  const actions=node('div');actions.className='place-actions'
  const adjust=button('Adjust view',()=>editFraming(slot,false))
  adjust.id='adjust-stop'
  if(slot===0&&refs.length)actions.append(waterButton())
  actions.append(adjust,button('Open graph',()=>plotLocations(areaGroups[slot],slot)))
  const link=node('a','Findings ↓');link.href='#area-'+['reactors','reprocessing','enrichment'][slot]
  actions.append(link)
  const title=node('h2',areaNames[slot])
  const copyBox=node('div');copyBox.className='spot-copy'
  copyBox.append(status,title)
  enrichmentOptions(copyBox,slot)
  copyBox.append(copy)
  if(check)copyBox.append(check)
  if(reviewed)copyBox.append(node('p',reviewed.querySelector('h2')?.textContent||''),node('p',reviewed.querySelector('.caveat')?.textContent||''))
  copyBox.append(graph)
  story.append(copyBox,actions)

  fillMini(graph,slot)
  if(!still.matches)story.animate([{opacity:.06,transform:'translateY(12px)'},{opacity:1,transform:'translateY(0)'}],{duration:380,easing:'ease-out'})
 }
 // Use the range from the pixels currently on screen, even during a
 // delayed viewport rescale. The user can also choose a diverging palette.
 function sceneKey(stamp,enabled,areaRange=null){
  const shownRange=areaRange||shown
  const difference=!areaRange&&deltaLayer()
  const before=stamp.querySelector('.scene-scale')
  if(!enabled||!areaRange&&(!image||!shown||!q('thermal').checked||!tour3D()&&+q('alpha').value===0||blockedBaseline())){
   before?.remove();return
  }
  const id=[...shownRange,difference,q('colours').value].join(':')
  if(before?.dataset.scale===id)return
  const range=before||node('span')
  range.className='scene-scale'
  range.dataset.scale=id
  const ramp=node('i')
  const palette=difference?q('difference-ramp'):document.querySelector('#analysis .scale-inputs .ramp')
  ramp.style.backgroundImage=getComputedStyle(palette).backgroundImage
  const label=value=>(difference&&value>0?'+':'')+value.toFixed(1)+' K'
  range.replaceChildren(document.createTextNode(label(shownRange[0])),ramp,document.createTextNode(label(shownRange[1])))
  if(!before)stamp.append(range)
 }
 // The reader can step between measured captures independently of the
 // analysis browser. Use qualified roof contrasts for the selected group and shared coverage for water.
 const areaFrames=[]
 function refreshArea(slot){
  const a=areaFrames[slot]
  miniPlot(a.host,a.items,a.data,areaNames[slot],a.date)
  if(slot===articleFocus)syncAreaNav()
  view()
 }
 function syncAreaNav(){
  const slot=articleFocus,a=areaFrames[slot]
  const select=q('window-date'),list=a?.choices||[]
  select.replaceChildren(...list.map(i=>new Option(local(records[i])+' · '+lightName(records[i]),String(i))))
  select.disabled=!list.length
  if(list.length)select.value=String(a.date)
  else select.append(new Option(a?'No covered images':'Checking coverage…',''))
  const n=list.indexOf(a?.date)
  q('window-prev').disabled=n<=0
  q('window-next').disabled=n<0||n===list.length-1
  const partial=n>=0&&(a.data.some(row=>row[a.date].valid<row[a.date].total)||a.items.some(item=>item.contrast&&!Number.isFinite(item.contrast[a.date])))
  txt('window-status',!a?'Checking coverage…':!list.length?'No common coverage':(n+1)+' of '+list.length+' · '+(partial?'Partial coverage':'Full coverage'))
  txt('window-title',focusTitle(slot))
 }
 function selectAreaDate(date){
  const a=areaFrames[articleFocus]
  if(!a?.choices.includes(date))return
  a.date=date
  refreshArea(articleFocus)
 }
 function areaFrame(a,s){
  if(!s)return null
  const limits=locked||(!derived()&&mode==='custom'?shown:null)||(mode==='shared'?common:s.limits)
  const palette=q('colours').value
  const key=[s.id,palette,...limits].join('/')
  if(a.frame?.key===key)return a.frame
  const frame=a.frame={key,limits,img:null,error:false}
  renderFrame(s,limits,palette,true).then(({img})=>{
   if(a.frame===frame){frame.img=img;view()}
  }).catch(()=>{frame.error=true;view()})
  return frame
 }
 function drawFacility(){
  if(!articleVisible||!facilityCanvas||!facilityCanvas.clientWidth)return
  const c=facilityCanvas.getContext('2d'),w=facilityCanvas.clientWidth,h=facilityCanvas.clientHeight
  const ratio=Math.min(2,window.devicePixelRatio||1)
  if(facilityCanvas.width!==Math.round(w*ratio)||facilityCanvas.height!==Math.round(h*ratio)){
   facilityCanvas.width=Math.round(w*ratio);facilityCanvas.height=Math.round(h*ratio)
  }
  c.setTransform(ratio,0,0,ratio,0,0)
  c.fillStyle='#102536';c.fillRect(0,0,w,h)
  const index=Math.min(1,Math.floor(articleMove)),t=smooth(keep((articleMove-index-.22)/.56,0,1))
  const a=groupView(index,w,h,'article')||captureView(),b=groupView(index+1,w,h,'article')||a
  const mx=mix(a.cx,b.cx,t),my=mix(a.cy,b.cy,t)
  const radians=(a.angle+((b.angle-a.angle+540)%360-180)*t)*Math.PI/180
  const scale=Math.exp(mix(Math.log(a.metres),Math.log(b.metres),t))
  const gap=Math.hypot(a.cx-b.cx,a.cy-b.cy)/Math.min(w,h)
  const res=(scale+Math.max(0,gap-scale)*4*t*(1-t))/articleZoom
  const r=Math.hypot(w,h)*res*.5
  c.save();c.translate(w/2,h/2);c.rotate(radians);c.scale(1/res,1/res);c.translate(-mx,-my)
  const aoi=areaFrames[articleFocus],scene=records[aoi?.date]
  const frame=areaFrame(aoi,scene)
  const extent=[mx-r,my-r,mx+r,my+r]
  backdrop(c,...extent,res)
  if(frame?.img){
   const g=scene.grid
   c.imageSmoothingEnabled=res>g.dx*.75
   c.globalAlpha=optical&&q('base').checked?(+q('alpha').value||65)/100:1
   c.drawImage(frame.img,g.x,g.y,g.w*g.dx,g.h*g.dy)
   c.globalAlpha=1
  }
  drawRoads(c,extent,res)
  q('window-roads').hidden=!roadsOn()
  const featured=studyItems(areaGroups[articleFocus])
  inkPlaces(c,res,featured,true)
  c.restore()
  labelPlaces(c,p=>{
   const [dx,dy]=rotated([p[0]-mx,p[1]-my],radians)
   return [w/2+dx/res,h/2+dy/res]
  },w,h,featured,false,false,true)
  const windowStamp=q('window-stamp')
  const description=!scene?(aoi?'No shared measurement':'Checking coverage…'):frame?.error?'Capture unavailable':!frame?.img?'Loading capture…':lightName(scene)+' · '+local(scene)+' KST'
  if(windowStamp.firstChild?.textContent!==description)windowStamp.textContent=description
  const opticalOn=!!optical&&q('base').checked
  q('window-airbus').hidden=!opticalOn
  opticalLine(windowStamp,opticalOn)
  sceneKey(windowStamp,!!frame?.img,frame?.limits)
 }
 function trackArticle(){
  if(!facilityFigure||facilityFigure.hidden)return
  const bounds=facilityFigure.getBoundingClientRect()
  articleVisible=bounds.bottom>0&&bounds.top<innerHeight
  if(!articleVisible)return
  const mobile=innerWidth<960
  const anchor=innerHeight*(mobile?.72:.51)
  // Hold a stable camera while reading. Fly only around section boundaries.
  const tops=areaSections.map(o=>o.getBoundingClientRect().top)
  const span=Math.min(innerHeight*.58,460)
  articleMove=tops.slice(1).reduce((acc,top)=>acc+keep(.5+(anchor-top)/span,0,1),0)
  const slot=Math.round(articleMove)
  if(still.matches)articleMove=slot
  if(articleFocus!==slot){articleFocus=slot;articleZoom=1;syncAreaNav()}
  areaSections.forEach((s,i)=>s.classList.toggle('reading',i===slot))
  view()
 }
 let lastStoryDate=-1
 function updateReadings(){
  if(!places.length||lastStoryDate===idx)return
  lastStoryDate=idx
  if(tourActive()&&lastStep>0)paintTour(lastStep-1)
  for(const graph of all('.focus-plot'))if(!graph.closest('.guide-pane').hidden)fillMini(graph,+graph.dataset.slot)
 }
 function initPlaces(){
  if(!annotations)return
  q('location-tools').hidden=false
  txt('place-total',places.length+' locations')
  txt('place-status',annotations.error?'Could not load the KML.':places.filter(p=>p.type==='polygon').length+' polygons · '+places.filter(p=>p.type==='point').length+' points'+(annotations.omitted?' · '+annotations.omitted+' unsupported':''))
  if(!places.length){q('show-kml').disabled=q('kml-names').disabled=true;return}
  const select=q('place-select')
  select.replaceChildren(...places.map((p,i)=>new Option(p.name,i)))
  const selected=()=>places[+select.value]
  select.onchange=()=>{pickedPlace=selected();q('place-plot').disabled=!pickedPlace.sampleable;view()}
  click('place-fit',()=>{
   pickedPlace=selected();ensureAnnotations()
   if(compact.matches)showOptions(false)
   q('terrain-width').value='0'
   const dest=fitPlaces([pickedPlace],width,height)
   dest.angle=angle;flyToView(dest)
  })
  click('place-plot',()=>plotLocations([selected()]))
  listen('show-kml','change',syncPlaces);listen('kml-names','change',syncPlaces)
  syncPlaces()
  click('frame-default',()=>{
   const dest=fitPlaces(studyItems(areaGroups[framing]),width,height)
   if(dest)flyToView(dest)
  })
  click('save-framing',()=>finishFraming(true))
  click('cancel-framing',()=>finishFraming(false))
  document.addEventListener('keydown',e=>{if(insideEdit()&&e.key==='Escape')finishFraming(false)})
  if(!areaGroups.every(a=>a.length)||areaSections.length!==3)return
  facilityFigure.hidden=false;facilityFigure.parentElement.classList.add('with-imagery')
  syncAreaNav()
  listen('window-date','change',e=>selectAreaDate(+e.target.value))
  for(const [id,d] of [['window-prev',-1],['window-next',1]]){
   click(id,()=>{
    const a=areaFrames[articleFocus]
    if(a)selectAreaDate(a.choices[a.choices.indexOf(a.date)+d])
   })
  }
  for(const [id,factor] of [['window-minus',1/1.35],['window-plus',1.35]]){
   click(id,()=>{articleZoom=keep(articleZoom*factor,.35,6);view()})
  }
  const lazy=new IntersectionObserver(events=>{
   for(const event of events)if(event.isIntersecting){
    const step=event.target,slot=+step.dataset.areaIndex
    const panel=step.querySelector('.facility-readings')
    const body=node('div');body.className='spot-series'
    const tools=node('div');tools.className='place-actions'
    if(slot===0&&refs.length)tools.append(waterButton(true))
    tools.append(button('Adjust view',()=>editFraming(slot,true)),button('Open graph',()=>{
     pauseFlight();scrollTo(0,0);flat()
     const chosen=areaFrames[slot]?.date
     if(chosen>=0){
      if(derived())switchThermalView('capture')
      setDate(chosen)
     }
     plotLocations(areaGroups[slot],slot)
    }))
    panel.replaceChildren();enrichmentOptions(panel,slot);panel.append(body,tools);panel.dataset.loaded='1';fillMini(body,slot)
    lazy.unobserve(step)
   }
  },{rootMargin:'500px'})
  for(const step of areaSections)lazy.observe(step)
  new ResizeObserver(trackArticle).observe(facilityCanvas)
  window.addEventListener('scroll',trackArticle,{passive:true})
  window.addEventListener('resize',trackArticle)
  trackArticle()
 }


 // Water sampling uses the same native-grid service as a hand-drawn polygon.
 const waterDefaults=refs.map(p=>p.points)
 const waterKey=JSON.stringify(waterDefaults)
 const waterColour=i=>['#f5b5e5','#afc6ff','#bde888','#ffa08b','#63ead4'][i]
 let waterRef=[2,2],waterOpen=false,waterIndex=1,waterSite=1,waterLoading=false,waterDrag=null
 let waterOrigin=null,waterData=[],waterHistory=[],waterMessage='',waterLast=''
 const waterPoints=()=>refs.map(p=>p.points)
 const waterChanged=()=>refs.length>0&&(JSON.stringify(waterPoints())!==waterKey||waterRef.some(i=>i!==2))
 const waterState=()=>waterChanged()?{base:waterKey,points:waterPoints(),reference:waterRef}:undefined
 const waterCopy=saved.water
 if(waterCopy?.base===waterKey&&waterCopy.points?.length===5&&waterCopy.points.every(poly=>
   Array.isArray(poly)&&poly.length>=3&&poly.length<=32&&poly.every(p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=span)))&&
   [2,3].includes(waterCopy.reference?.[0])&&[2,3,4].includes(waterCopy.reference?.[1])){
  refs.forEach((p,k)=>p.points=waterCopy.points[k])
  waterRef=waterCopy.reference.slice(0,2)
 }
 const waterOK=r=>r?.total>0&&r.valid>=r.total*.8&&Number.isFinite(r.value)
 const minusWater=(a,b)=>waterOK(a)&&waterOK(b)?Math.round((a.value-b.value)*1000)/1000:null
 function reactorSeries(items,data){
  const column=i=>data[items.indexOf(refs[i])]
  return waterRef.map((r,j)=>({name:(j?'ELWR':'5 MWe')+' − '+refs[r].name,values:records.map((_,k)=>minusWater(column(j)?.[k],column(r)?.[k]))}))
 }
 function waterSeries(items,data){
  return items.slice(1).map((p,j)=>({name:'Δ '+p.name,values:records.map((_,k)=>minusWater(data[0][k],data[j+1][k]))}))
 }
 function waterButton(article=false){
  const b=button('Edit water areas',()=>openWater(article))
  b.className='water-start'
  return b
 }
 function fitWater(){
  const polygon=refs[waterIndex]
  const [x,y]=placeCentre(polygon)
  cx=x;cy=y
  const side=Math.max(...polygon.points.map(([u,v])=>Math.hypot(u-x,v-y)))*2
  metres=keep(Math.max(103,side*2.7)/Math.max(100,Math.min(width,height)),.15,10)
  view()
 }
 function pickWater(i,fit=true){
  waterIndex=i
  if(i<2)waterSite=i
  if(i===4)waterSite=1
  waterLast=''
  q('water-select').value=String(i)
  txt('water-site',waterSite?'ELWR':'5 MWe')
  const base=q('water-base')
  base.replaceChildren(...refs.slice(2,waterSite?5:4).map((r,i)=>new Option(r.name,String(i+2))))
  base.value=String(waterRef[waterSite])
  if(fit)fitWater()
  renderWater();view()
 }
 function waterSamples(){
  const ids=waterSite?[1,2,3,4]:[0,2,3]
  return ids.map(i=>refs[i])
 }
 async function openWater(article=false){
  if(waterOpen||refs.length!==5)return
  const origin={article,scroll:scrollY,tour:tourActive(),tool,alpha:q('alpha').value,thermal:q('thermal').checked,base:q('base').checked,
   camera:tourActive()?routeViews[0]:captureView(),graph:!drawer.hidden,options:!inspector.hidden}
  waterOrigin=origin
  pauseFlight(false);stopPlay()
  if(!surface.hidden)flat()
  if(compare)toggleCompare(false)
  if(derived())switchThermalView('capture')
  if(!drawer.hidden)showChart(false)
  showOptions(false);focusMenu(false)
  waterOpen=true;waterMessage='';waterLast=''
  studio.classList.add('water-open')
  q('water-handles').hidden=q('water-panel').hidden=false
  q('water-panel').scrollTop=0
  q('base').checked=!!optical;q('thermal').checked=true
  q('water-alpha').disabled=!optical
  applyWaterOpacity(optical?26:100)
  choose('move');turn(0)
  scrollTo({top:0,behavior:'instant'})
  resize()
  if(article&&areaFrames[0]?.date>=0)setDate(areaFrames[0].date)
  pickWater(waterIndex)
  q('water-select').focus({preventScroll:true})
  if(waterData.length!==refs.length)await setWater(waterPoints(),waterRef,'initial')
 }
 function applyWaterOpacity(v){
  q('water-alpha').value=q('alpha').value=String(v)
  txt('water-opacity',v+'%');txt('alpha-out',v+'%');stampLayer();view()
 }
 function endWater(target='return'){
  if(!waterOpen||waterLoading)return
  if(target==='graph'&&waterSamples().filter(p=>!shapes.some(s=>s.place===p)).length>colours.length-shapes.length){
   txt('water-explain','The full graph has eight slots. Close the editor and remove a selection to make room for this comparison.')
   return
  }
  stopPlay()
  const origin=waterOrigin
  waterDrag=null;waterOpen=false;waterOrigin=null
  studio.classList.remove('water-open')
  q('water-panel').hidden=q('water-handles').hidden=true
  q('water-handles').replaceChildren()
  q('thermal').checked=origin.thermal;q('base').checked=origin.base
  applyWaterOpacity(origin.alpha)
  choose(origin.tool);resize()
  cx=origin.camera.cx;cy=origin.camera.cy;metres=origin.camera.metres;turn(origin.camera.angle,true)
  if(target==='graph'){
   const order=[refs[waterSite],refs[waterRef[waterSite]],...waterSamples().slice(1)]
   ensureAnnotations()
   plotLocations([...new Set(order)]).then(()=>{
    const r=shapes.find(s=>s.place===refs[waterRef[waterSite]])
    if(r&&shapes.some(s=>s.place===refs[waterSite])){
     q('metric').value='reference';q('reference').value=String(r.id);q('min-valid').value='80'
     update()
     const dest=fitPlaces([refs[waterSite],refs[waterRef[waterSite]]],width,height)
     if(dest)flyToView(dest)
    }
   })
   return
  }
  showOptions(origin.options)
  if(origin.graph)showChart(true)
  if(origin.tour&&target==='return'){
   waterOrigin=origin
   startFlight();stopFlyover();waterOrigin=null
  }
  if(target==='return'&&origin.article){
   scrollTo({top:origin.scroll,behavior:'instant'});trackArticle()
  }else if(target==='return'&&origin.tour){
   flightPosition=desired=1
   scrollTo({top:flightDistance()/3,behavior:'instant'});paintFlight(1)
  }else if(target==='return'){
   all('[data-topic]')[0].click()
  }
  update()
 }
 const waterArea=points=>Math.abs(points.reduce((sum,[x,y],j)=>{
  const [u,v]=points[(j+1)%points.length];return sum+x*v-y*u
 },0))/2
 function waterStage(points,op='change'){
  const group=waterPoints()
  group[waterIndex]=points
  return setWater(group,waterRef,op)
 }
 async function setWater(group,reference,op='change'){
  if(waterLoading)return
  const before=waterPoints(),edits=group.map((a,i)=>JSON.stringify(a)!==JSON.stringify(before[i]))
  const changed=edits.some(Boolean)||reference.join()!==waterRef.join()
  if(op!=='initial'&&!changed){view();return}
  waterLoading=true;waterMessage='Sampling all acquisitions…';renderWater()
  try{
   const fresh=await Promise.all(group.map(async(points,i)=>{
    if(!edits[i])return waterData[i]||measurePlace(refs[i])
    if(points.length<3||points.length>32||waterArea(points)<1)throw Error('geometry')
    const response=await fetch('https://yongbyon-pages-api-production.up.railway.app/study/series',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'polygon',points})})
    if(!response.ok)throw Error('sample')
    return response.json()
   }))
   if(fresh.some(row=>row.length!==records.length))throw Error('sample')
   if(op==='undo')waterHistory.pop()
   else if(changed){
    waterHistory.push({points:before,reference:waterRef,index:waterIndex,site:waterSite})
    if(waterHistory.length>50)waterHistory.shift()
   }
   waterData=fresh;waterRef=reference
   for(const [i,p] of refs.entries()){
    if(edits[i])p.points=group[i]
    resultsFor.set(p,Promise.resolve(fresh[i]))
    for(const layer of shapes.filter(s=>s.place===p)){layer.points=p.points;layer.results=fresh[i]}
   }
   waterMessage=''
   if(changed){
    drawnKey=''
    update()
    for(const host of document.querySelectorAll('#facility-readings-0 .spot-series,#guide-0 .focus-plot'))fillMini(host,0)
   }
  }catch(error){
   for(const p of refs)if(!waterData.length)resultsFor.delete(p)
   waterMessage=op==='initial'?'Samples unavailable. Reopen the editor to retry.':'Edit rejected. Check for crossed edges or a disconnected preview.'
  }finally{
   waterLoading=false;waterLast='';pickWater(waterIndex,false);view()
  }
 }
 function waterHandle(key,at,label,text,kind){
  const el=button(text,()=>{})
  el.dataset.vertex=key;el.className='water-grip '+kind
  el.title=label;el.setAttribute('aria-label',label)
  el.onpointerdown=e=>{
   if(e.button!==0||waterLoading||waterDrag)return
   e.preventDefault();e.stopPropagation()
   el.focus({preventScroll:true});el.setPointerCapture(e.pointerId)
   const source=refs[waterIndex].points.slice()
   if(kind==='insert')source.splice(key,0,at)
   waterDrag={el,src:source,pointerId:e.pointerId,x:e.clientX,y:e.clientY,points:source}
   view()
  }
  el.onpointermove=e=>{
   const d=waterDrag
   if(!d||d.el!==el||e.pointerId!==d.pointerId)return
   const [dx,dy]=rotated([(e.clientX-d.x)*metres,(e.clientY-d.y)*metres],-rotation())
   d.points=d.src.map(([x,y],j)=>key<0||j===key?[keep(x+dx,0,span),keep(y+dy,0,span)]:[x,y])
   view()
  }
  el.onpointerup=e=>{
   if(waterDrag?.el!==el||e.pointerId!==waterDrag.pointerId)return
   const points=waterDrag.points
   waterDrag=null;waterLast='';waterStage(points)
  }
  el.onpointercancel=el.onlostpointercapture=()=>{if(waterDrag?.el===el){waterDrag=null;view()}}
  el.onkeydown=e=>{
   if(waterLoading||waterDrag)return
   const move={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
   const pts=refs[waterIndex].points.slice()
   if(kind==='insert'&&(e.key==='Enter'||e.key===' '))pts.splice(key,0,at)
   else if(kind==='corner'&&['Backspace','Delete'].includes(e.key)&&pts.length>3)pts.splice(key,1)
   else if(move&&kind!=='insert'){
    const [dx,dy]=rotated(move,-rotation())
    pts.forEach(([x,y],j)=>{if(j===key||key<0)pts[j]=[x+dx,y+dy]})
   }else return
   e.preventDefault();e.stopPropagation()
   waterStage(pts).then(()=>requestAnimationFrame(()=>{
    const next=q('water-handles').querySelector('.'+(key<0?'centre':'corner')+'[data-vertex="'+key+'"]')
    next?.focus({preventScroll:true})
   }))
  }
  return el
 }
 function paintWater(){
  const layer=q('water-handles'),item=refs[waterIndex]
  const points=waterDrag?.points||item.points
  const projected=points.map(screen)
  const colour=waterColour(waterIndex)
  ctx.save()
  ctx.beginPath();projected.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath()
  ctx.fillStyle=colour+'32';ctx.fill()
  ctx.lineWidth=5;ctx.strokeStyle='#051929';ctx.stroke()
  ctx.lineWidth=2;ctx.strokeStyle=colour;ctx.stroke()
  ctx.restore()
  if(waterDrag){
   for(const el of layer.children){
    if(el.classList.contains('water-tag'))continue
    if(el!==waterDrag.el&&el.classList.contains('insert')){el.style.visibility='hidden';continue}
    const k=+el.dataset.vertex
    const adj=waterDrag.el.classList.contains('insert')&&el!==waterDrag.el&&k>=+waterDrag.el.dataset.vertex?1:0
    const [x,y]=k<0?screen(placeCentre({points})):projected[k+adj]
    el.style.left=x+'px';el.style.top=y+'px'
   }
   return
  }
  const key=[waterIndex,width,height,metres,angle,cx,cy,waterLoading,JSON.stringify(points)].join('|')
  if(key===waterLast)return
  waterLast=key
  layer.style.setProperty('--water-ink',colour)
  const controls=[]
  const handle=(k,at,title,text,kind)=>{
   const [x,y]=screen(at)
   if(x<0||x>width||y<0||y>height)return
   const el=waterHandle(k,at,title,text,kind)
   el.style.left=x+'px';el.style.top=y+'px'
   controls.push(el)
  }
  handle(-1,placeCentre(item),'Move '+item.name,'✥','centre')
  points.forEach(([x,y],k)=>{
   handle(k,[x,y],'Move vertex '+(k+1),'','corner')
   const [a,b]=points[(k+1)%points.length]
   if(points.length<32&&Math.hypot(a-x,b-y)/metres>66)handle(k+1,[(a+x)/2,(b+y)/2],'Insert after vertex '+(k+1),'+','insert')
  })
  // Offer the neighbouring area as an on-map target when there is room.
  for(const [j,other] of refs.entries()){
   if(j===waterIndex||width<560)continue
   const [x,y]=screen(placeCentre(other))
   const right=Math.max(...other.points.map(p=>screen(p)[0]))
   if(x<12||y<95||y>height-76||right>width-200||right<0)continue
   const tag=button(other.name,()=>pickWater(j))
   tag.className='water-tag'
   tag.style.setProperty('--colour',waterColour(j))
   tag.style.top=y+'px';tag.style.left=right+10+'px'
   controls.push(tag)
  }
  layer.replaceChildren(...controls)
 }
 function renderWater(){
  if(!waterOpen)return
  const item=refs[waterIndex],r=waterData[waterIndex]?.[idx]
  const selected=waterRef[waterSite]
  txt('water-feedback',waterMessage||Math.round(waterArea(item.points))+' m²  ·  '+(r?r.valid+'/'+r.total+' valid pixels  ·  '+fmt(r.value):'Loading…'))
  q('water-date').value=String(idx)
  for(const name of ['done','select','base','reset','original','fit','export','graph'])q('water-'+name).disabled=waterLoading
  q('water-undo').disabled=waterLoading||!waterHistory.length
  if(!waterData.length){
   q('water-export').disabled=q('water-graph').disabled=true
   return
  }
  const items=waterSamples()
  const data=items.map(p=>waterData[refs.indexOf(p)])
  const series=waterSeries(items,data)
  const overlap=q('water-paired').checked
  const filter=q('water-time').value
  const indices=records.map((_,i)=>i).filter(i=>(filter==='all'||records[i].filter===filter)&&(!overlap||series.every(s=>Number.isFinite(s.values[i]))))
  const table=node('table')
  const heading=node('tr')
  for(const title of ['Reference','Warmer','Median','Current'])heading.append(node('th',title))
  table.append(heading)
  for(const [j,s] of series.entries()){
   const values=indices.map(i=>s.values[i]).filter(Number.isFinite).sort((a,b)=>a-b)
   const n=values.length,k=Math.floor(n/2)
   const median=n?(values[k]+values[Math.floor((n-1)/2)])/2:null
   const tr=node('tr')
   const signed=v=>v==null?'—':(v>0?'+':'')+(Math.round((Math.abs(v)+1e-8)*100)/100*(v<0?-1:1)).toFixed(2).replace('-','−')
   const name=node('th',refs[j+2].name)
   name.style.color=waterColour(j+2)
   tr.append(name,node('td',n?values.filter(v=>v>0).length+'/'+n:'—'),node('td',signed(median)),node('td',signed(s.values[idx])))
   if(j+2===selected)tr.className='chosen-water'
   table.append(tr)
  }
  q('water-results').replaceChildren(table)
  const first=waterData[waterSite][idx],second=waterData[selected][idx]
  const delta=minusWater(first,second)
  const shifts=delta==null?[]:(first.offsets||[]).flatMap((a,k)=>{
   const b=second.offsets?.[k]
   return Number.isFinite(a)&&Number.isFinite(b)?[a-b]:[]
  })
  const values=[delta,...shifts],min=Math.min(...values),max=Math.max(...values)
  txt('water-shift',delta==null?'Insufficient coverage for the selected pair.':shifts.length?
   'One-pixel shift · '+min.toFixed(2)+' to '+max.toFixed(2)+' K ('+shifts.length+'/8 directions). '+(min<0&&max>0?'The sign changes.':''):'No valid one-pixel shifts.')
  const c=waterChanged()?' The map follows your selection. Check that the areas remain in open water.':waterSite?' C is below the weir, upstream of the channel mouth on 1 December. Local mixing may affect it.':' A and B are upstream of both outlets.'
  txt('water-explain','Warmer counts positive differences. Median and current values are in K. The current column and graph include all dates.'+c)
  const plot=q('water-chart')
  miniPlot(plot,items,data,'Water comparison',idx)
 }
 function exportWater(){
  const head=['acquisition','local_time_UTC_plus_9','filter',...refs.flatMap(p=>['K','valid','total'].map(k=>p.name+' '+k)),'5MWe-A_K','5MWe-B_K','ELWR-A_K','ELWR-B_K','ELWR-C_K','selected_5MWe','selected_ELWR','personal_geometry']
  const rows=records.map((r,i)=>{
   const cells=waterData.map(a=>a[i])
   return [r.id,new Date(r.t+32400000).toISOString().slice(0,19),r.filter,...cells.flatMap(a=>[a.value,a.valid,a.total]),
    ...[[0,2],[0,3],[1,2],[1,3],[1,4]].map(([x,y])=>minusWater(cells[x],cells[y])),...waterRef.map(j=>refs[j].name),JSON.stringify(waterPoints())!==waterKey]
  })
  if(stepK){head.push('interactive_grid_increment_K');rows.forEach(row=>row.push(stepK))}
  const a=node('a')
  a.href=URL.createObjectURL(new Blob([[head,...rows].map(row=>row.join(',')).join('\r\n')+'\r\n'],{type:'text/csv'}))
  a.download='river-comparisons.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 }
 function initWater(){
  if(refs.length!==5)return
  q('water-select').replaceChildren(...refs.map((p,i)=>new Option(p.name,String(i))))
  q('water-date').replaceChildren(...records.map((s,i)=>new Option(local(s)+' · '+lightName(s),String(i))))
  listen('water-date','change',e=>setDate(+e.target.value))
  listen('water-select','change',e=>pickWater(+e.target.value))
  listen('water-base','change',e=>{
   const next=waterRef.slice();next[waterSite]=+e.target.value
   setWater(waterPoints(),next)
  })
  listen('water-alpha','input',e=>applyWaterOpacity(e.target.value))
  listen('water-paired','change',renderWater);listen('water-time','change',renderWater)
  click('water-fit',fitWater)
  click('water-reset',()=>waterStage(waterDefaults[waterIndex]).then(fitWater))
  click('water-original',()=>setWater(waterDefaults,[2,2]).then(fitWater))
  click('water-done',()=>endWater())
  click('water-graph',()=>endWater('graph'))
  click('water-export',exportWater)
  click('water-undo',()=>{
   const last=waterHistory.at(-1)
   if(!last)return
   waterSite=last.site;waterIndex=last.index
   setWater(last.points,last.reference,'undo').then(fitWater)
  })
  document.addEventListener('keydown',e=>{
   if(!waterOpen||e.key!=='Escape')return
   e.preventDefault();e.stopPropagation()
   if(waterDrag){waterDrag=null;waterLast='';view()}else endWater()
  },true)
  document.addEventListener('click',e=>{
   if(waterOpen&&e.target.closest?.('header a, #present, a[href^="#analysis/"], [data-open-topic]'))endWater('exit')
  },true)
  const mixInputs=['mix-river','mix-add','mix-delta'].map(q)
  function showMix(){
   const [river,add,change]=mixInputs.map(el=>el.valueAsNumber)
   const output=q('mix-out')
   output.replaceChildren()
   if(![river,add,change].every(Number.isFinite)||river<=0||add<=0||change<0){
    output.textContent='Enter two positive flow rates and a non-negative temperature difference.'
    return
   }
   for(const factor of [.5,1,2]){
    const value=change/(1+factor*river/add)
    const row=node('span',factor===1?'Specified river flow':factor<1?'Half the river flow':'Twice the river flow')
    row.style.setProperty('--extent',100/(1+factor*river/add)+'%')
    row.append(node('b',value<.001&&value>0?'<0.001 K':value.toLocaleString('en-GB',{maximumSignificantDigits:3})+' K'))
    output.append(row)
   }
  }
  for(const el of mixInputs)el.oninput=showMix
  showMix()
 }


 // A single true-scale camera for the entire scroll sequence. Only the
 // imagery blend changes on entry. Interactive map preferences stay intact.
 const opener=q('flyover'),introButton=q('intro-toggle')
 const veil=document.createElement('canvas'),sheet=document.createElement('canvas')
 veil.id='tour-thermal';veil.hidden=true;veil.setAttribute('aria-hidden','true')
 opener.after(veil)
 const texture=sheet.getContext('2d',{willReadFrequently:true})
 let openingLive=false,openingFrame=0,openingMix=1,fadeStart=0,drawnKey=''
 const tour3D=()=>tourActive()&&geo.terrain&&heights&&!insideEdit()
 const canFade=()=>optical&&q('base').checked&&q('thermal').checked
 function tourOpacity(){
  if(!q('thermal').checked)return 0
  if(!canFade())return +q('alpha').value
  const level=70*openingMix
  return level>0?Math.max(1,Math.round(level)):0
 }
 function setFade(value){
  openingMix=value
  veil.style.opacity=String(value)
  veil.hidden=!tour3D()||value===0||flightPosition>0
  syncCredits()
  if(tour3D())sceneKey(q('map-date'),tourOpacity()>0)
 }
 function stopFlyover(){
  cancelAnimationFrame(openingFrame)
  openingLive=false;fadeStart=0
  setFade(1)
  introButton.textContent='Replay fade'
  view()
 }
 function playFlyover(){
  if(still.matches||!tourActive()||!canFade()||!geo.terrain||lastStep!==0)return
  cancelAnimationFrame(openingFrame)
  openingLive=true;fadeStart=0
  introButton.textContent='Skip fade'
  setFade(0);view()
  function tick(now){
   if(!openingLive||!tourActive())return
   if(!q('busy').hidden&&q('busy').textContent.startsWith('Image unavailable')){stopFlyover();return}
   if(tour3D()&&image&&!opener.hidden&&q('busy').hidden){
    if(!fadeStart)fadeStart=now
    const t=keep((now-fadeStart-750)/3550,0,1)
    setFade(smooth(t))
    if(t>=1){stopFlyover();return}
   }
   openingFrame=requestAnimationFrame(tick)
  }
  openingFrame=requestAnimationFrame(tick)
 }
 function setupFlyover(){
  if(!geo.terrain)return
  introButton.onclick=()=>openingLive?stopFlyover():playFlyover()
  window.addEventListener('keydown',e=>{if(e.key==='Escape'&&openingLive)stopFlyover()})
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&openingLive)stopFlyover()})

 }
 function opticalLine(stamp,on){
  let line=stamp.querySelector('.optical-line')
  if(!on){line?.remove();return}
  if(!line){
   line=node('span',opticalName+' · '+opticalDate)
   line.className='optical-line';stamp.append(line)
  }
 }
 function syncCredits(){
  const imagery=surface.hidden||q('drape').value==='map'
  const air=imagery&&!!optical&&(q('base').checked||mask&&+q('index-opacity').value>0&&!compare)
  const three=!!tour3D()
  const pct=three?tourOpacity():q('thermal').checked?+q('alpha').value:0
  const stamp=q('map-date')
  q('satvu-display').hidden=!imagery||!pct
  q('airbus-display').hidden=!air
  q('map-layer-credit').hidden=!imagery
  opticalLine(stamp,air&&!stamp.querySelector('strong')?.textContent.includes('Pléiades Neo'))
  stamp.classList.toggle('only-optical',three&&air&&!pct)
  let note=stamp.querySelector('.tour-info')
  if(three){
   if(!note){note=node('span');note.className='tour-info';stamp.append(note)}
   const value='3D · True scale'+(pct?'  /  Thermal '+pct+'%':'  /  Optical')
   if(note.textContent!==value)note.textContent=value
  }else note?.remove()
 }
 function drawTour(){
  if(!tour3D()){
   opener.hidden=veil.hidden=true;studio.classList.remove('in-flight')
   drawnKey='';return false
  }
  studio.classList.add('in-flight')
  opener.hidden=false
  const entry=flightPosition===0&&canFade()
  introButton.hidden=!entry||still.matches
  veil.hidden=!entry||!openingLive
  const moving=Math.abs(flightPosition-desired)>.001
  const key=[openingLive,width,height,cx,cy,angle,metres,tileRevision,image?.src,lastStep,entry,entry?0:tourOpacity(),moving,kmlOn(),q('base').checked,!!roadsOn()].join('|')
  if(key===drawnKey)return true
  drawnKey=key
  const tilt=47-9*smooth(keep(flightPosition,0,1))
  const swath=width*metres
  const size=Math.hypot(swath,height*metres/Math.cos(tilt*Math.PI/180))*1.07
  const n=moving?1024:Math.min(2560,Math.max(1536,Math.round(size/metres)))
  if(sheet.width!==n)sheet.width=sheet.height=n
  function render(target,alpha){
   const patch=([left,top],side)=>{
    const c=texture
    c.resetTransform();c.clearRect(0,0,n,n);c.scale(n/side,n/side);c.translate(-left,-top)
    const extent=[left,top,left+side,top+side]
    rasters(c,extent,side/n,alpha)
    drawRoads(c,extent,side/n)
    inkPlaces(c,side/n,focusItems())
    return c.getImageData(0,0,n,n)
   }
   const result=drawTerrain(target,heights,geo.terrain,span,[cx,cy],size,rotation(),tilt,1,null,patch,false,0,swath,[cx,cy],!moving)
   if(!result)return
   const c=target.getContext('2d')
   c.save();c.scale(result.ratio,result.ratio)
   labelPlaces(c,result.locate,width,height,focusItems(),true,false)
   c.restore()
  }
  render(opener,entry&&openingLive?0:tourOpacity())
  if(entry&&openingLive)render(veil,70)
  return true
 }

 // Workspace layout. All tools keep their original elements and state.
 const studio=q('analysis'),inspector=q('inspector'),drawer=q('series')
 const compact=matchMedia('(max-width: 950px)')
 const still=matchMedia('(prefers-reduced-motion: reduce)')
 const expand=(id,on)=>q(id).setAttribute('aria-expanded',String(on))
 const presenting=()=>document.body.classList.contains('presenting')
 function showOptions(on){
  if(on&&compact.matches&&!drawer.hidden)showChart(false)
  inspector.hidden=!on
  expand('dock-options',on)
  studio.classList.toggle('has-options',on)
  if(!on)closePanes()
 }
 function closePanes(){
  for(const toggle of panes){
   q(toggle.getAttribute('aria-controls')).hidden=true
   toggle.setAttribute('aria-expanded','false')
  }
 }
 function showChart(on){
  if(on){
   pauseFlight();detailMode(true)
   if(compact.matches)showOptions(false)
  }
  drawer.hidden=!on
  studio.classList.toggle('has-chart',on)
  expand('dock-chart',on)
  if(!on){studio.classList.remove('chart-large');flag(q('grow-chart'),false);q('grow-chart').setAttribute('aria-label','Expand graph')}
  else{drawer.scrollTop=0;chart()}
 }
 function setupChartDivider(){
  const grip=q('chart-size')
  let dragging=null
  function reflect(){
   const value=Math.round(drawer.clientHeight/innerHeight*100)
   if(drawer.hidden||studio.classList.contains('chart-large'))return
   grip.setAttribute('aria-valuenow',String(keep(value,20,60)))
   grip.setAttribute('aria-valuetext',value+'% of the window')
  }
  function change(p){
   studio.style.setProperty('--plot-size',keep(p,20,60)+'dvh')
   reflect()
  }
  grip.onpointerdown=e=>{
   if(e.button!==0)return
   grip.setPointerCapture(e.pointerId)
   dragging={y:e.clientY,h:drawer.clientHeight}
   e.preventDefault()
  }
  grip.onpointermove=e=>{
   if(dragging)change((dragging.h+dragging.y-e.clientY)/innerHeight*100)
  }
  grip.onlostpointercapture=()=>{dragging=null}
  grip.ondblclick=()=>studio.style.removeProperty('--plot-size')
  grip.onkeydown=e=>{
   const current=+grip.getAttribute('aria-valuenow')
   const next={ArrowDown:current-5,ArrowUp:current+5,Home:20,End:60}[e.key]
   if(next==null)return
   e.preventDefault();e.stopPropagation();change(next)
  }
  new ResizeObserver(reflect).observe(drawer)
 }
 function focusMenu(on){
  studio.classList.toggle('show-topics',on)
  expand('focus-switch',on)
 }
 function showInPanel(el){
  showOptions(true)
  requestAnimationFrame(()=>{
   const offset=el.getBoundingClientRect().top-inspector.getBoundingClientRect().top
   inspector.scrollTop+=offset-52
  })
 }
 function mapRoute(el){
  if(!studio.contains(el))return
  studio.scrollIntoView({block:'start'})
  if(studio.classList.contains('reader-map'))detailMode(true)
  if(drawer.contains(el)){
   showChart(true)
   if(el!==drawer)requestAnimationFrame(()=>{drawer.scrollTop+=el.getBoundingClientRect().top-drawer.getBoundingClientRect().top-54})
  }else if(inspector.contains(el)){
   showInPanel(el)
  }
 }
 function setExpandedScreen(on){
  document.body.classList.toggle('map-expanded',on)
  flag(q('map-full'),on)
  const title=on?'Exit full screen':'Full screen'
  q('map-full').title=title;q('map-full').setAttribute('aria-label',title)
 }
 async function toggleScreen(){
  const on=!document.body.classList.contains('map-expanded')
  setExpandedScreen(on)
  try{
   if(on&&document.fullscreenEnabled&&!document.fullscreenElement)await document.documentElement.requestFullscreen()
   else if(!on&&document.fullscreenElement)await document.exitFullscreen()
  }catch{ /* The edge-to-edge layout also works in embedded browsers. */ }
 }
 function cinematic(on){
  studio.classList.toggle('cinematic',on)
  if(on){showOptions(false);focusMenu(false)}
  expand('tool-switch',!on)
  q('tool-switch').querySelector('span').textContent=on?'Explore':'Tour'
  q('tool-switch').title=on?'Explore map tools':'Tour the imagery'
  q('tool-switch').setAttribute('aria-label',q('tool-switch').title)
 }
 function detailMode(on){
  const was=studio.classList.contains('reader-map')
  studio.classList.toggle('reader-map',!on)
  flag(q('analysis-tools'),on)
  txt('analysis-tools',on?'Simple view':'Analysis tools')
  if(!on){
   if(!drawer.hidden)showChart(false)
   if(compare)toggleCompare(false)
   if(!surface.hidden)flat()
   if(coverageOn())q('grid-toggle').click()
   if(derived())switchThermalView('capture')
   choose('move');closePanes()
  }else if(was&&surface.hidden&&!insideEdit()&&tool==='move')choose('point')
  for(const opt of q('when').options){
   const rec=records[+opt.value]
   if(rec)opt.textContent=on?rec.stamp:local(rec)+' KST'
  }
 }
 function initWorkspace(){
  initWater();initPlaces()
  inspector.insertBefore(q('location-tools'),inspector.querySelector('.range-label'))
  detailMode(/^#(series|sampling|sample-table|analysis\/)/.test(location.hash))
  for(const [slot,step] of areaSections.entries()){
   const intro=q('guide-'+slot).querySelector('.guide-intro')
   const explanation=node('div')
   explanation.className='focus-summary'
   for(const name of ['area-overview','area-question']){
    const source=step.querySelector('.'+name)
    if(source)explanation.append(source.cloneNode(true))
   }
   if(areaGroups[slot]?.length){
    const graph=node('div');graph.className='focus-plot';graph.dataset.slot=String(slot)
    enrichmentOptions(explanation,slot)
    if(slot===0&&refs.length)explanation.prepend(waterButton())
    explanation.append(graph,button('Open graph',()=>plotLocations(areaGroups[slot],slot)))
    if(slot===0&&refs.length)explanation.append(button('Include upstream B',()=>plotLocations([...new Set([...studyItems(areaGroups[0]),refs[3]])],0)))
   }
   intro.querySelector('h2').textContent=areaNames[slot]
   intro.querySelector('h2').after(explanation)
  }
  click('analysis-tools',()=>{
   detailMode(studio.classList.contains('reader-map'))
   inspector.scrollTop=0
  })
  studio.addEventListener('click',e=>{
   if((e.target.closest('#relief')&&surface.hidden||e.target.closest('#manage-views'))&&studio.classList.contains('reader-map'))detailMode(true)
  },true)
  studio.querySelector('.focus-top').append(q('map-full'))
  function revealTools(){
   if(!tourActive())return
   pauseFlight();showOptions(!compact.matches)
  }
  q('present').addEventListener('click',revealTools,true)

  click('tool-switch',()=>{
   if(studio.classList.contains('cinematic'))revealTools()
   else{scrollTo(0,0);startFlight()}
  })
  const first=records[0].date.split(' '),end=records.at(-1).date.split(' ')
  txt('flight-kicker','SatVu HotSat-2  /  '+records.length+' captures  /  '+first.slice(1,first[2]===end[2]?2:3).join(' ')+'–'+end.slice(1).join(' '))
  q('inspector-extra').append(...all('.guide-pane'),q('my-views'))
  q('inspector-extra').after(surface)
  setupChartDivider()
  const firstTour=!still.matches&&(!location.hash||location.hash==='#analysis')
  cinematic(firstTour);showOptions(!firstTour&&!compact.matches)
  compact.addEventListener('change',()=>{if(waterOpen)return;focusMenu(false);showOptions(!tourActive()&&!compact.matches)})
  click('dock-options',()=>{if(tourActive())pauseFlight();showOptions(inspector.hidden)})
  click('close-options',()=>{showOptions(false);q('dock-options').focus({preventScroll:true})})
  click('dock-chart',()=>showChart(drawer.hidden))
  click('close-chart',()=>{showChart(false);q('dock-chart').focus({preventScroll:true})})
  click('grow-chart',()=>{
   const large=studio.classList.toggle('chart-large')
   flag(q('grow-chart'),large);drawer.scrollTop=0
   q('grow-chart').setAttribute('aria-label',large?'Shrink graph':'Expand graph')
  })
  click('plot-link',e=>{e.preventDefault();showChart(true)})
  click('focus-switch',()=>focusMenu(!studio.classList.contains('show-topics')))
  for(const btn of panes)btn.addEventListener('click',()=>{
   focusMenu(false);showOptions(true);inspector.scrollTop=0
  })
  click('relief',()=>{
   if(!surface.hidden&&!compact.matches)showInPanel(surface)
   if(surface.hidden)inspector.scrollTop=0
  })
  click('open-terrain',()=>{if(compact.matches)showOptions(false)})
  for(const id of ['map-draw','chart-draw','identify','match-position','map-area-fit','chart-area-fit','map-mask','chart-mask']){
   click(id,()=>{if(compact.matches){showOptions(false);showChart(false)}})
  }
  click('map-full',toggleScreen)
  document.addEventListener('fullscreenchange',()=>{
   if(!document.fullscreenElement)setExpandedScreen(false)
  })
  document.addEventListener('keydown',e=>{
   if(e.key!=='Escape'||e.defaultPrevented||presenting()||document.querySelector('dialog[open]'))return
   if(document.body.classList.contains('map-expanded'))toggleScreen()
   else if(studio.classList.contains('show-topics'))focusMenu(false)
   else if(!drawer.hidden)showChart(false)
   else if(compact.matches&&!inspector.hidden)showOptions(false)
  })
  document.addEventListener('click',e=>{
   if(!q('focus-choices').contains(e.target)&&!q('focus-switch').contains(e.target))focusMenu(false)
   if(document.body.classList.contains('map-expanded')&&e.target.closest('a[href^="#"],#present')&&!e.target.closest('#plot-link'))toggleScreen()
  })
  studio.addEventListener('study-route',e=>mapRoute(e.target))
  const id=location.hash.slice(1).split('/')[0]
  if(['series','sampling','sample-table'].includes(id))mapRoute(q(id))
  resize()
  setupFlight();setupFlyover()
 }

 // Scroll position is the only timeline. It never advances dates or changes a
 // display range, and never derives a destination from temperature or labels.
 let tour=false,routeViews=[],lastStep=-1,flightFrame=0,flightPosition=0,desired=0
 let travelFrame=0,flightTime=0
 const tourActive=()=>tour&&!presenting()
 const captureView=()=>({cx,cy,metres,angle})
 const mix=(a,b,t)=>a+(b-a)*t
 const smooth=t=>t*t*(3-2*t)
 function moveCamera(a,b,t){
  cx=mix(a.cx,b.cx,t);cy=mix(a.cy,b.cy,t)
  // Interpolate zoom in log space, widening the view on long pans.
  const length=Math.hypot(b.cx-a.cx,b.cy-a.cy)
  const gap=length/Math.max(1,Math.min(width,height))
  const scale=Math.exp(mix(Math.log(a.metres),Math.log(b.metres),t))
  metres=scale+Math.max(0,gap*1.1-scale)*4*t*(1-t)
  const rotation=a.angle+((b.angle-a.angle+540)%360-180)*t
  if(angle!==rotation)turn(rotation,true)
  else view()
 }
 function flyToView(target){
  pauseFlight()
  const origin=captureView(),started=performance.now()
  function frame(now){
   const t=still.matches?1:keep((now-started)/850,0,1)
   moveCamera(origin,target,smooth(t))
   if(t<1)travelFrame=requestAnimationFrame(frame)
   else{travelFrame=0;store()}
  }
  frame(started)
 }
 function makeRoute(){
  const start=captureView()
  const unit=Math.min(width,height)*metres
  // Relative crops keep the guided views useful with a different image or AOI.
  const details=[
   [-.18,-.16,1.8,'A closer look','Compare the texture of the optical image with the broader thermal patterns.'],
   [.075,.055,3.2,'Across the image','Vary thermal opacity to compare boundaries in the two layers.'],
   [.045,.13,6.1,'At pixel scale','Zooming enlarges each measurement. Check Coverage to see the native cell size.']
  ]
  routeViews=[{...start,title:still.matches?'Explore the image':'Scroll to explore',detail:''}]
  const named=bookmarks.filter(b=>b.slot==null)
  for(const [i,[x,y,z,title,detail]] of details.entries()){
   const target=groupView(i,width,height,'story')
   if(target){routeViews.push(target);continue}
   const saved=named.shift()
   const [dx,dy]=rotated([unit*x,unit*y],-rotation())
   routeViews.push(saved?{...saved,title:saved.name,detail:'Saved view · Your own map extent.'}:
    {cx:keep(cx+dx,0,span),cy:keep(cy+dy,0,span),metres:Math.max(.15,metres/z),angle,title,detail})
  }
  lastStep=-1
  all('[data-stop]').forEach((el,i)=>{
   el.title=routeViews[i].title
   el.setAttribute('aria-label','View '+(i+1)+' · '+el.title)
  })
 }
 function paintFlight(position){
  const value=keep(position,0,3),i=Math.min(2,Math.floor(value))
  const t=smooth(keep((value-i-.07)/.86,0,1))
  moveCamera(routeViews[i],routeViews[i+1],t)
  const step=Math.round(value)
  if(lastStep===step)return
  lastStep=step
  paintTour(step-1)
  txt('flight-part','0'+(step+1)+' / 04')
  txt('flight-title',routeViews[step].title)
  txt('flight-detail',routeViews[step].detail)
  if(!still.matches)for(const id of ['flight-title','flight-detail']){
   q(id).animate([{opacity:0,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}],{duration:260,easing:'ease-out'})
  }
  q('flight-next').setAttribute('aria-label',routeViews[step].title+' · '+(step===3?'Continue to key facility findings':'Go to view '+(step+2)))
  for(const el of all('[data-stop]'))el.setAttribute('aria-current',String(+el.dataset.stop===step))
 }
 function stepFlight(now){
  flightFrame=0
  if(!tourActive())return
  const dt=keep(now-flightTime,8,50);flightTime=now
  flightPosition=mix(flightPosition,desired,1-Math.exp(-dt/92))
  if(still.matches||Math.abs(desired-flightPosition)<.001)flightPosition=desired
  paintFlight(flightPosition)
  if(flightPosition!==desired)flightFrame=requestAnimationFrame(stepFlight)
 }
 function flightDistance(){
  return Math.max(0,studio.offsetHeight-studio.querySelector('.lab-width').offsetHeight)
 }
 function readFlight(){
  if(!tourActive())return
  const end=flightDistance()
  if(!end)return
  const progress=keep(scrollY/end*3,0,3)
  if(progress>0&&openingLive)stopFlyover()
  const next=still.matches?Math.round(progress):progress
  if(Math.abs(desired-next)<.0001)return
  desired=next
  if(!flightFrame)flightFrame=requestAnimationFrame(stepFlight)
 }
 function jumpToStop(i){
  if(i===4){q('skip-flight').click();return}
  if(!tourActive())return
  scrollTo({top:flightDistance()*i/3,behavior:still.matches?'instant':'smooth'})
 }
 function pauseFlight(recenter=true){
  stopFlyover();cancelAnimationFrame(travelFrame);travelFrame=0
  if(!tour)return
  cancelAnimationFrame(flightFrame);flightFrame=0
  const previous=flightDistance(),top=window.scrollY
  const target=recenter&&lastStep>0&&Math.abs(flightPosition-lastStep)<.22&&routeViews[lastStep]?
   groupView(lastStep-1,width,height):null
  if(target){cx=target.cx;cy=target.cy}
  opener.hidden=veil.hidden=true
  studio.classList.remove('in-flight')
  tour=false;studio.classList.remove('touring','at-stop')
  cinematic(false);q('flight-story').hidden=true
  q('flight-story').replaceChildren()
  view()
  q('flight').hidden=true
  if(top&&!presenting())scrollTo(0,Math.max(0,top-previous))
 }
 function startFlight(){
  if(presenting())return
  if(!width||!height){requestAnimationFrame(()=>{resize();if(width&&height)startFlight()});return}
  cancelAnimationFrame(travelFrame)
  stopPlay()
  if(compare)toggleCompare(false)
  if(!drawer.hidden)showChart(false)
  if(compact.matches)showOptions(false)
  if(!surface.hidden){flat();manualOrbit()}
  if(drawing.length||drawingReference)choose('move')
  if(geo.terrain)getHeights().then(ready=>{if(ready)view()})
  routeViews=[]
  tour=true;studio.classList.add('touring')
  cinematic(true);resize()
  q('flight').hidden=false
  flightPosition=desired=0
  makeRoute();paintFlight(0)
  if(geo.terrain&&!editOrigin&&!waterOrigin)playFlyover()
  readFlight()
 }
 function setupFlight(){
  q('flight').hidden=true
  if(studio.classList.contains('cinematic')&&drawer.hidden)startFlight()
  else cinematic(false)
  for(const el of all('[data-stop]'))el.onclick=()=>jumpToStop(+el.dataset.stop)
  click('flight-next',()=>jumpToStop(lastStep+1))
  click('flight-pause',pauseFlight)
  window.addEventListener('scroll',readFlight,{passive:true})
  window.addEventListener('resize',readFlight)
  still.addEventListener('change',()=>{if(still.matches)pauseFlight()})
  // Give manual interaction immediate priority. Native scrolling continues
  // over the canvas during the tour, including a one-finger vertical swipe.
  studio.addEventListener('click',e=>{
   if(e.target.closest('[data-tool],#map-in,#map-out,#map-fit,#outside,#turn-back,#turn-next,#turn-north,#relief,#compare-live,#sequence-play,#identify,#match-position,#match-view,#map-draw,#chart-draw,#map-area-fit,#chart-area-fit,[data-topic],#manage-views,[data-focus-slot]'))pauseFlight()
  },true)
  canvas.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch'||pointers.size){if(tourActive())choose('move');pauseFlight(false)}},true)
  canvas.addEventListener('pointerup',()=>{if(start){if(tourActive())choose('move');pauseFlight(false)}},true)
  canvas.addEventListener('pointermove',e=>{if(start&&Math.abs(pointer(e)[0]-start.at[0])>6)pauseFlight(false)},true)
  canvas.addEventListener('wheel',e=>{if(e.ctrlKey)pauseFlight()},{capture:true,passive:true})
  q('atlas').addEventListener('keydown',e=>{if(e.target===q('atlas')&&e.key!=='Tab')pauseFlight()},true)
 }


 showViews()
 setScope('all')
 new ResizeObserver(resize).observe(canvas)
 new ResizeObserver(chart).observe(q('trend'))
 for(const label of labels)if(label.geometry?.id)nextId=Math.max(nextId,label.geometry.id+1)
 resize();choose('point');labelList();linkToStudy();syncReference();setDate(idx);table();initWorkspace();loadRoads()
 for(const s of saved.shapes||[])add(s.type,s.points,s)
})().catch(error=>{
 const status=document.getElementById('busy')
 if(status){status.hidden=false;status.textContent='Cannot prepare the map. Reopen the local preview.'}
 console.error(error)
})
