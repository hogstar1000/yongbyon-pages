// Progressive enhancement. Manuscript text is always escaped during generation.
const $=(s       ,p    =document)    =>p.querySelector(s)
const all=(s       ,p    =document)      =>Array.from(p.querySelectorAll(s))
const byId=(id       )=>document.getElementById(id)
const {scenes,items,palette}=JSON.parse($('#data').textContent)
const state={chapter:'opening',figure:'',scene:scenes[0],scale:'local',month:'all',comparison:'pair',step:-1,from:''}
const press=(el    ,value        )=>el.setAttribute('aria-pressed',String(value))
const act=(selector       ,fn         )=>all(selector).forEach(b=>b.onclick=()=>fn(b))
const method=byId('water-method')                          
if(method)method.onchange=()=>{
 for(const panel of all('[data-method]'))panel.hidden=panel.dataset.method!==method.value
}
const menu=$('#chapters')
let messageTimer       
function notify(text       ){
 $('#status').textContent=text
 clearTimeout(messageTimer)
 messageTimer=window.setTimeout(()=>$('#status').textContent='',2500)
}
document.addEventListener('error',e=>{
 if(e.target instanceof HTMLImageElement){
  e.target.alt='Image unavailable. Rebuild the local preview or reload.'
  notify('An image could not load. The dates and captions are still available.')
 }
},true)
function anchor(){
 const compare=state.comparison==='dates'?'compare-'+$('#panel-1').value:''
 return ['viewer',state.scene.id,state.scale,state.from,compare].filter(Boolean).join('/')
}
function link(hash       ){
 history.pushState(null,'','#'+hash)
}
act('.copy',async b=>{
 const url=location.href.split('#')[0]+'#'+(b.dataset.copy||$('#plates')?.dataset.link||anchor())
 try{await navigator.clipboard.writeText(url);notify('Link copied')}catch{window.prompt('Copy this link',url)}
})
document.addEventListener('click',e=>{
 if(!(e.target           ).closest('#chapters summary'))menu.open=false
})
for(const quiz of all('.quiz')){
 const reset=$('.reset',quiz),reply=$('.explanation',quiz)
 for(const b of all('[data-why]',quiz)) b.onclick=()=>{
  $('.feedback',quiz).textContent=b.dataset.why
  quiz.classList.add('answered')
  reply.focus({preventScroll:true})
  const target=innerWidth>700&&innerHeight>700?($('.pair',quiz)||$('.ends',quiz)):($('.legends',quiz)||$('.ends',quiz))
  target.scrollIntoView({block:'start'})
 }
 reset.onclick=()=>{
  quiz.classList.remove('answered')
  $('.feedback',quiz).textContent=''
  $('.choices button',quiz).focus({preventScroll:true})
  ;($('.compare',quiz)||quiz).scrollIntoView({block:'start'})
 }
}
for(const figure of all('.compare')){
 const sw=$('.switch',figure),slider=$('input',figure)
 const label=sw.innerHTML
 slider.oninput=()=>{
  $('.pair',figure).style.setProperty('--split',slider.value+'%')
  slider.setAttribute('aria-valuetext',slider.value+' percent left view')
 }
 sw.onclick=()=>{
  const active=figure.classList.toggle('swiping')
  figure.dataset.view=active?'swipe':'pair'
  press(sw,active)
  sw.innerHTML=active?'Side by side':label
  if(active){slider.focus({preventScroll:true});slider.scrollIntoView({block:'nearest'})}
 }
}
function layer(b    ){
 const key=b.dataset.layer
 $('.diagram').dataset.active=key
 all('[data-layer]').forEach(x=>press(x,x===b))
 all('[data-panel]').forEach(x=>x.hidden=x.dataset.panel!==key)
}
act('[data-layer]',layer)
if($('[data-layer]'))layer($('[data-layer]'))
const [lower,upper]=all('.limits input')
function paint(){
 const lo=+lower.value,hi=+upper.value
 lower.max=hi-5
 upper.min=lo+5
 $('#lo').textContent=lo
 $('#hi').textContent=hi
 let a=0,b=0
 for(const cell of all('.grid span')){
  const n=+cell.textContent
  if(n<lo)a++
  if(n>hi)b++
  const t=Math.max(0,Math.min(1,(n-lo)/(hi-lo)))*3,k=Math.min(2,Math.floor(t))
  const rgb=[1,3,5].map(i=>{
   const channel=(p       )=>parseInt(palette[p].slice(i,i+2),16)
   return Math.round(channel(k)+(channel(k+1)-channel(k))*(t-k))
  })
  cell.style.backgroundColor='rgb('+rgb.join(',')+')'
  const [r,g,blue]=rgb.map(c=>c<11?c/3294:((c/255+.055)/1.055)**2.4)
  cell.style.color=(.2126*r+.7152*g+.0722*blue)>.179?'black':'white'
 }
 $('#clipping').textContent=a+' below · '+b+' above'
}
if(lower&&upper){
lower.oninput=upper.oninput=paint
$('#reset-grid').onclick=()=>{lower.value=0;upper.value=100;paint()}
paint()
}
const glossary=$('#definition')
let opener    
function define(id       ){
 const term=byId('term-'+id)
 if(!term)return
 $('#entry').textContent=term.textContent
 $('p',glossary).textContent=term.nextElementSibling .textContent
 all('[data-term]').forEach(b=>press(b,b.dataset.term===id))
 if(!glossary.open)glossary.showModal()
}
all('a.term').forEach(t=>t.onclick=(e      )=>{e.preventDefault();opener=t;define(t.hash.slice(6))})
act('[data-term]',b=>define(b.dataset.term))
if(glossary)glossary.onclose=()=>opener?.focus({preventScroll:true})
if($('#technical'))$('#technical').onchange=e=>all('#methods details').forEach(d=>d.open=e.target.checked)
function chapter(){
 let id=$('main>section')?.id||'opening'
 for(const s of all('main>section'))if(s.getBoundingClientRect().top<=innerHeight*.38)id=s.id
 state.chapter=id
 all('.menu a').forEach(a=>a.hash==='#'+id?a.setAttribute('aria-current','location'):a.removeAttribute('aria-current'))
 const length=document.documentElement.scrollHeight-innerHeight
 $('.progress').style.width=(length?100*scrollY/length:0)+'%'
 $('header').classList.toggle('scrolled',scrollY>40)
}
const steps=all('.step')
function showStep(i       ){
 if(!steps[i]||$('#still').dataset.step===String(i))return
 const source=steps[i].querySelector('figure')
 $('#still').replaceChildren(source.cloneNode(true))
 $('#still').dataset.step=i
 all('[data-step]').forEach((b,j)=>press(b,i===j))
}
const observer=new IntersectionObserver(entries=>{
 if(state.step>=0)return
 for(const e of entries)if(e.isIntersecting)showStep(steps.indexOf(e.target))
},{rootMargin:'-44% 0px -44% 0px'})
steps.forEach(s=>observer.observe(s))
act('[data-step]',b=>{
 const i=+b.dataset.step
 steps[i].scrollIntoView({block:'center'})
 showStep(i)
})
window.addEventListener('scroll',chapter,{passive:true})
const marks=all('.mark')
function plot(){
 const width=$('.plot').clientWidth
 if(!width)return
 const selected=all('.checks input:checked').map(i=>i.value)
 const rows         =[]
 for(const m of marks){
  m.hidden=!selected.includes(m.dataset.series)
  if(m.hidden)continue
  const x=parseFloat(m.style.left)*width/100
  let row=0
  while(rows[row]!=null&&x-rows[row]<32)row++
  rows[row]=x
  m.style.bottom=row*34+4+'px'
 }
 $('.plot').style.height=Math.max(106,rows.length*34+12)+'px'
}
function point(m    ){
 $('#tooltip').textContent=m?m.getAttribute('aria-label'):'Select a series to display its captures.'
 if($('#chart-go')){
  $('#chart-go').hidden=!m
  if(m)$('#chart-go').href=$('#analysis')?'#analysis/'+scenes[m.dataset.index].id:'#viewer/'+scenes[m.dataset.index].id+'/'+state.scale+(state.from?'/'+state.from:'')
 }
}
all('.checks input').forEach(box=>box.onchange=()=>{plot();point(marks.find(m=>!m.hidden))})
for(const m of marks){
 m.onfocus=m.onpointerenter=()=>point(m)
 m.onclick=()=>{
  point(m)
  if($('#viewer'))select(scenes[m.dataset.index],state.scale,false)
 }
}
const viewport=$('#viewport'),frame=$('.frame'),picture=$('.transform img')
let z=1,x=0,y=0,drag    
function transform(){
 if(!viewport)return
 const source=state.scene.main,ratio=source.width/source.height
 const w=Math.min(viewport.clientWidth,viewport.clientHeight*ratio)
 frame.style.width=w+'px';frame.style.height=w/ratio+'px'
 const bound=(v       ,limit       )=>Math.sign(v)*Math.min(Math.abs(v),Math.max(0,limit/2))
 x=bound(x,z*w-viewport.clientWidth)
 y=bound(y,z*w/ratio-viewport.clientHeight)
 $('.transform').style.transform='translate('+x+'px,'+y+'px) scale('+z+')'
 $('.pins').style.setProperty('--inverse',1/z)
 viewport.style.cursor=z>1?'grab':'auto'
 viewport.style.touchAction=z>1?'none':'pan-y'
 $('#minus').disabled=z===1
 $('#plus').disabled=z>=5
 const s=state.scene,key=state.scale==='shared'?'shared':'main'
 const path=z>1?s[key].detail:s[key].url
 if(picture.getAttribute('src')!==path)picture.src=path
}
function zoom(n       ){
 z=Math.max(1,Math.min(5,n))
 if(z===1)x=y=0
 transform()
}
function filters(month       ){
 state.month=month
 all('[data-month]').forEach(b=>press(b,b.dataset.month===month))
 const list=scenes.filter(s=>month==='all'||s.key.startsWith(month))
 $('#capture').replaceChildren(...list.map(s=>new Option(s.stamp,s.id)))
 return list
}
function select(s    ,scale='local',push=false){
 if(!viewport||!s)return
 if(state.month!=='all'&&!s.key.startsWith(state.month))filters('all')
 const changed=state.scene.id!==s.id
 state.scene=s
 state.figure='viewer'
 state.scale=scale==='shared'&&s.shared?'shared':'local'
 const view=state.scale==='shared'?s.shared:s.main
 $('#capture').value=s.id
 $('#prev').disabled=$('#capture').selectedIndex===0
 $('#next').disabled=$('#capture').selectedIndex===$('#capture').length-1
 picture.alt=s.alt
 $('#date').textContent=s.date
 $('#clock').textContent=s.clock+' · '+s.filter+' filter'
 $('#caption').textContent=s.credit+' · '+s.stamp
 $('#quality').textContent=s.coverage+'% retained. '+s.quality
 $('#scale-note').textContent=state.scale==='local'?'Colours are scaled separately for each image.':'One scale across calibrated images. Footprints and viewing conditions differ.'
 $('#legend').innerHTML=view.legend
 all('[data-scale]').forEach(b=>{press(b,b.dataset.scale===state.scale);b.disabled=b.dataset.scale==='shared'&&!s.shared})
 marks.forEach((m,i)=>i===scenes.indexOf(s)?m.setAttribute('aria-current','true'):m.removeAttribute('aria-current'))
 point(marks[scenes.indexOf(s)])
 const notes=s.annotations||[]
 $('#annotations').hidden=!notes.length
 $('#detail').hidden=!s.crop
 if(changed||!$('.pins').childElementCount){
  $('.pins').replaceChildren()
  $('#annotations ol').replaceChildren()
  press($('#toggle-pins'),false)
  $('.pins').hidden=$('#annotations ol').hidden=true
  notes.forEach((note,i)=>{
   const pin=document.createElement('i'),li=document.createElement('li')
   pin.textContent=String(i+1)
   pin.style.left=note.x*100+'%';pin.style.top=note.y*100+'%'
   li.textContent=note.label
   $('.pins').append(pin);$('#annotations ol').append(li)
  })
 }
 $('#return').hidden=!state.from
 $('#return').href='#'+state.from
 zoom(changed?1:z)
 if($('#compare-dates'))panels()
 if(push&&state.step<0)link(anchor())
}
if(viewport){
 select(scenes[0])
 $('#capture').onchange=e=>select(scenes.find(s=>s.id===e.target.value),state.scale,true)
 act('[data-month]',b=>select(filters(b.dataset.month)[0],state.scale,true))
 act('[data-scale]',b=>select(state.scene,b.dataset.scale,true))
 act('#prev,#next',b=>{
  const list=$('#capture')
  list.selectedIndex+=b.id==='next'?1:-1
  list.dispatchEvent(new Event('change'))
 })
 act('#plus,#minus,#restore',b=>zoom(b.id==='restore'?1:z+(b.id==='plus'?1:-1)))
 act('#toggle-pins',b=>{
  const hidden=!$('.pins').hidden
  $('.pins').hidden=$('#annotations ol').hidden=hidden
  press(b,!hidden)
 })
 act('#detail',()=>{
  const crop=state.scene.crop
  z=crop.zoom
  x=(.5-crop.x)*z*frame.clientWidth
  y=(.5-crop.y)*z*frame.clientHeight
  transform()
 })
 viewport.onkeydown=e=>{
  const move={ArrowRight:[-45,0],ArrowLeft:[45,0],ArrowUp:[0,45],ArrowDown:[0,-45]}[e.key]
  if(move&&z>1){x+=move[0];y+=move[1];transform()}
  else if(['+','=','-','0'].includes(e.key))zoom(e.key==='0'?1:z+(e.key==='-'?-1:1))
  else return
  e.preventDefault();e.stopPropagation()
 }
 viewport.onpointerdown=e=>{
  if(z===1)return
  e.preventDefault();viewport.setPointerCapture(e.pointerId)
  drag={x:e.clientX-x,y:e.clientY-y}
 }
 viewport.onpointermove=e=>{if(drag){x=e.clientX-drag.x;y=e.clientY-drag.y;transform()}}
 viewport.onlostpointercapture=()=>drag=null
 new ResizeObserver(transform).observe(viewport)
}
const slides=all('[data-slide]').filter(el=>!el.closest('.appendix')&&!el.parentElement.closest('[data-slide]')).flatMap(s=>s.id==='sequence'?steps:[s])
let restore    
function slide(n       ){
 n=Math.max(0,Math.min(n,slides.length-1))
 state.step=n
 const el=slides[n]
 all('main>section').forEach(s=>s.classList.toggle('on',s===el||s.contains(el)))
 slides.forEach(s=>s.classList.toggle('current',s===el))
 $('#count').textContent=(n+1)+' / '+slides.length
 $('#back').disabled=n===0
 $('#forward').disabled=n===slides.length-1
 el.tabIndex=-1
 el.focus({preventScroll:true})
 plot();transform();scrollTo(0,0)
}
function leave(returnToPlace=true){
 if(state.step<0)return
 state.step=-1
 document.body.classList.remove('presenting')
 $('#controls').hidden=true
 all('.quiz').forEach((q,i)=>{
  q.classList.toggle('answered',restore.answers[i][0])
  $('.feedback',q).textContent=restore.answers[i][1]
 })
 all('details').forEach((d,i)=>d.open=restore.opened[i])
 all('.compare').forEach((f,i)=>{if(f.classList.contains('swiping')!==restore.swipe[i])$('.switch',f).click()})
 if(document.fullscreenElement)document.exitFullscreen()
 plot();transform()
 if(!returnToPlace)return
 restore.focus?.focus({preventScroll:true})
 scrollTo(0,restore.y)
 requestAnimationFrame(()=>scrollTo(0,restore.y))
}
$('#present').onclick=()=>{
 restore={y:scrollY,focus:document.activeElement,answers:all('.quiz').map(q=>[q.classList.contains('answered'),$('.feedback',q).textContent]),opened:all('details').map(d=>d.open),swipe:all('.compare').map(f=>f.classList.contains('swiping'))}
 all('.quiz').forEach(q=>q.classList.remove('answered'))
 document.body.classList.add('presenting')
 $('#controls').hidden=false
 slide(0)
}
$('#back').onclick=()=>slide(state.step-1)
$('#forward').onclick=()=>slide(state.step+1)
$('#leave').onclick=leave
$('#full').hidden=!document.fullscreenEnabled
$('#full').onclick=async()=>{
 try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{notify('Fullscreen is unavailable.')}
}
document.addEventListener('keydown',e=>{
 if($('dialog[open]'))return
 if(e.key==='Escape'){
  if(menu.open){menu.open=false;$('summary',menu).focus()}else leave()
  return
 }
 if(state.step<0||['INPUT','SELECT'].includes((e.target           ).tagName))return
 const next={ArrowLeft:state.step-1,ArrowRight:state.step+1,Home:0,End:slides.length-1}[e.key]
 if(next!=null){e.preventDefault();slide(next)}
})
function route(){
 const [id,key,scale,from,other]=location.hash.slice(1).split('/')
 if(!id)return
 const el=byId(id)
 if(!el||!el.closest('main'))return
 if(state.step>=0&&el.closest('.appendix'))leave(false)
 let container=el.parentElement
 while(container){
  if(container instanceof HTMLDetailsElement)container.open=true
  container=container.parentElement
 }
 if(id==='viewer'&&$('#plates')){
  el.dispatchEvent(new CustomEvent('plate-route'))
 }else if(id==='viewer'&&key){
  state.from=items.some(f=>f.id===from)?from:''
  const second=scenes.find(s=>'compare-'+s.id===(other||from))
  state.comparison=second?'dates':'pair'
  if(second)$('#panel-1').value=second.id
  select(scenes.find(s=>s.id===key)||scenes[0],scale)
  if(second){$('#panels').scrollIntoView();return}
 }
 if(el instanceof HTMLDetailsElement)el.open=true
 if(el.id!=='analysis'&&el.closest('#analysis')){
  el.dispatchEvent(new CustomEvent('study-route',{bubbles:true}))
  return
 }
 if(state.step>=0){
  const n=slides.findIndex(s=>s===el||s.contains(el))
  if(n>=0)slide(n)
  else leave()
 }
 el.scrollIntoView({block:'start'})
 el.tabIndex=-1
 el.focus({preventScroll:true})
}
document.addEventListener('click',e=>{
 const a=(e.target           ).closest('a[href^="#"]')                          
 if(a&&a.hash===location.hash&&!e.defaultPrevented&&!e.ctrlKey&&!e.metaKey){
  e.preventDefault();route()
 }
})
act('[data-open-topic]',button=>{
 if(state.step>=0)leave(false)
 const toggle=$('[data-topic="'+button.dataset.openTopic+'"]')
 if(!toggle)return
 $('#analysis').scrollIntoView({block:'start'})
 if(toggle.getAttribute('aria-expanded')!=='true')toggle.click()
 toggle.focus({preventScroll:true})
})
window.addEventListener('hashchange',route)
document.body.classList.add('ready')
new ResizeObserver(plot).observe($('.plot'))
window.addEventListener('resize',()=>{plot();transform()})
document.fonts.ready.then(()=>{chapter();plot();transform();route()})

for(const dot of all('.points a')){
 dot.onfocus=dot.onpointerenter=()=>$('#reading').textContent=dot.getAttribute('aria-label')
 dot.addEventListener('touchstart',()=>dot.focus(),{passive:true})
}
for(const box of all('[data-series-id]')){
 box.onchange=()=>all('.points a').filter(d=>d.dataset.group===box.dataset.seriesId).forEach(d=>d.hidden=!box.checked)
}
window.addEventListener('beforeprint',()=>{all('details:not([open])').forEach(el=>{if(el!==menu&&!el.closest('#examples')){el.dataset.close='1';el.open=true}})})
window.addEventListener('afterprint',()=>{all('[data-close]').forEach(el=>{el.open=false;delete el.dataset.close})})
function panels(){
 const open=state.comparison==='dates'
 $('#panels').hidden=!open
 $('#compare-dates').setAttribute('aria-expanded',String(open))
 if(!open)return
 const first=state.scene
 $('#panel-0').value=first.id
 const other=$('#panel-1')
 if(other.value===first.id)other.value=scenes.find(s=>s.id!==first.id).id
 all('#panel-1 option').forEach(o=>o.disabled=o.value===first.id)
 const second=scenes.find(s=>s.id===other.value)
 const eligible=first.shared&&second.shared
 const shared=eligible&&state.scale==='shared'
 all('[data-both]').forEach(b=>{
  press(b,b.dataset.both===(shared?'shared':'local'))
  b.disabled=b.dataset.both==='shared'&&!eligible
 })
 all('.independent figure').forEach((el,i)=>{
  const s=i?second:first
  const v=shared?s.shared:s.main
  const img=$('img',el)
  img.src=v.url;img.alt=s.alt
  const caption=$('figcaption',el)
  caption.textContent=s.stamp+' · '+s.filter+' filter · '+s.coverage+'% retained · '+s.credit
  caption.insertAdjacentHTML('beforeend',v.legend)
 })
 $('#panel-note').textContent=(shared?'Both panels use the same display limits.':'Colours are scaled separately for each image.')+' '+first.quality+(second.quality===first.quality?'':' '+second.quality)
}
act('#compare-dates,#close-dates',b=>{
 const open=b.id==='compare-dates'&&state.comparison!=='dates'
 state.comparison=open?'dates':'pair'
 panels()
 if(state.step<0)link(anchor())
 const el=$(open?'#panels':'#viewer')
 el.tabIndex=-1
 el.focus({preventScroll:true});el.scrollIntoView()
})
act('[data-both]',b=>select(state.scene,b.dataset.both,true))
all('.independent select').forEach((el,i)=>el.onchange=()=>{
 select(i?state.scene:scenes.find(s=>s.id===el.value),state.scale,true)
})


// Separate, offline reader. Only requests fixed, colour-rendered images.
;(()=>{
 const panel=$('#plates')
 const stage=$('#plate-stage'),frame=$('#plate-frame'),heat=$('#plate-heat')
 const date=$('#plate-date'),focus=$('#plate-topic'),blend=$('#blend')
 let scale='main',current=scenes.find(s=>s.id===date.value),list=scenes
 let magnification=1,cx=.51,cy=.55,width=1,height=1,drag,revision=0
 const rgb=$('#plate-rgb'),available=new Set(rgb.dataset.images.split(' '))
 const images=new Map(),world=65536
 // All positions are fractions of a display canvas. No map service is used.
 function drawTiles(){
  const z=Math.max(2,Math.min(7,Math.ceil(Math.log2(width*(devicePixelRatio||1)/512))))
  const count=2**z,visible=new Set()
  const u=stage.clientWidth/(2*width),v=stage.clientHeight/(2*width)
  for(let x=Math.floor((cx-u)*count);x<(cx+u)*count;x++){
   for(let y=Math.floor((cy-v)*count);y<(cy+v)*count;y++){
    const tile=z+'-'+x+'-'+y
    if(!available.has(tile))continue
    visible.add(tile)
    if(images.has(tile))continue
    const img=new Image()
    img.alt='';img.src='rgb-'+tile+'.webp'
    Object.assign(img.style,{left:x*100/count+'%',top:y*100/count+'%',width:100/count+'%',height:100/count+'%'})
    images.set(tile,img);rgb.append(img)
   }
  }
  for(const [key,img] of images)if(!visible.has(key)){images.delete(key);img.remove()}
 }
 const base=()=>Math.max(stage.clientWidth*1.72,stage.clientHeight*(stage.clientWidth<=550?3.14:3.48))
 const maximum=()=>Math.max(1,world/base())
 const labels=all('[data-focus]')
 const hint=$('#plate-note')
 function fit(){
  if(!stage.clientWidth||!stage.clientHeight)return
  width=height=base()*magnification
  const clamp=(n,limit)=>Math.max(limit,Math.min(1-limit,n))
  cx=clamp(cx,Math.min(.5,stage.clientWidth/(width*2)))
  cy=clamp(cy,Math.min(.5,stage.clientHeight/(height*2)))
  frame.style.width=width+'px';frame.style.height=height+'px'
  frame.style.transform='translate('+Math.round(stage.clientWidth/2-width*cx)+'px,'+Math.round(stage.clientHeight/2-height*cy)+'px)'
  stage.style.touchAction=magnification>1?'none':'pan-y'
  $('#plate-more').disabled=magnification>=maximum()
  drawTiles()
  $('#plate-less').disabled=magnification<=.4
 }
 function centre(){
  const targets=labels.filter(b=>b.dataset.focus===focus.value)
  magnification=targets.length?(focus.value==='enrichment'?1.75:3):1
  const mean=k=>targets.reduce((sum,b)=>sum+parseFloat(b.style[k])/100,0)/targets.length
  cx=targets.length?mean('left'):.51
  cy=targets.length?mean('top'):.556
  fit()
 }
 const resize=new ResizeObserver(fit)
 resize.observe(stage)
 function zoom(factor){magnification=Math.min(maximum(),Math.max(.4,magnification*factor));fit()}
 $('#fit-view').onclick=()=>{
  const {left,top,width:w,height:h}=heat.style
  cx=(parseFloat(left)+parseFloat(w)/2)/100;cy=(parseFloat(top)+parseFloat(h)/2)/100
  magnification=.98*Math.min(stage.clientWidth*100/parseFloat(w),stage.clientHeight*100/parseFloat(h))/base()
  fit()
 }
 $('#native-heat').onclick=()=>{
  magnification=current.main.width*100/parseFloat(heat.style.width)/base()
  blend.value='100';fit();opacity();updateLink()
 }
 $('#native-rgb').onclick=()=>{
  magnification=maximum()
  blend.value='0';fit();opacity();updateLink()
 }
 stage.addEventListener('wheel',e=>{
  if(!e.shiftKey)return
  e.preventDefault()
  const rect=stage.getBoundingClientRect()
  const dx=e.clientX-rect.left-rect.width/2,dy=e.clientY-rect.top-rect.height/2
  const x=cx+dx/width,y=cy+dy/height
  zoom(e.deltaY>0?.8:1.25)
  cx=x-dx/width;cy=y-dy/height;fit()
 },{passive:false})
 $('#plate-less').onclick=()=>zoom(1/1.35)
 $('#plate-more').onclick=()=>zoom(1.35)
 $('#plate-names').onclick=e=>{
  const names=$('#plate-labels')
  names.hidden=!names.hidden;press(e.currentTarget,!names.hidden)
 }
 stage.onkeydown=e=>{
  if(e.target!==stage)return
  const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[e.key]
  if(d){cx+=d[0]*65/width;cy+=d[1]*65/height;fit()}
  else if(['+','=','-'].includes(e.key))zoom(e.key==='-'?1/1.35:1.35)
  else if(e.key==='0')$('#plate-home').click()
  else return
  e.stopPropagation();e.preventDefault()
 }
 stage.onpointerdown=e=>{
  if(e.button!==0||e.target.closest('button'))return
  stage.setPointerCapture(e.pointerId)
  drag=[e.clientX,e.clientY,cx,cy]
 }
 stage.onpointermove=e=>{
  if(!drag||!stage.hasPointerCapture(e.pointerId))return
  cx=drag[2]-(e.clientX-drag[0])/width;cy=drag[3]-(e.clientY-drag[1])/height;fit()
 }
 stage.onlostpointercapture=()=>drag=null
 function updateLink(push=false){
  const hash=['viewer',current.id,focus.value,scale,blend.value].join('/')
  panel.dataset.link=hash
  if(push&&state.step<0)link(hash)
 }
 function opacity(){
  heat.style.opacity=+blend.value/100
  hint.textContent=+blend.value===0?'Optical view · 1 December 2026. Increase thermal opacity to see the selected SatVu acquisition.':(focus.value==='overview'?'Transparent areas show the optical reference where available.':'Only dates with a qualifying area comparison are listed.')+' '+(scale==='shared'?'One scale applies to all dates.':'The scale changes with each image.')
  $('#plate-percent').textContent=blend.value+'%'
  $('#plate-key').style.visibility=+blend.value?'visible':'hidden'
 }
 blend.oninput=()=>{opacity();updateLink()}
 blend.onchange=()=>updateLink(true)
 async function display(push=false){
  const ticket=++revision,s=current,view=s[scale],area=focus.value
  date.value=s.id
  $('#plate-prev').disabled=list.indexOf(s)===0
  $('#plate-next').disabled=list.indexOf(s)===list.length-1
  const findings=$('#plate-findings')
  findings.href=area==='overview'?'#facilities':'#area-'+area
  findings.textContent=area==='overview'?'Key facility findings ↓':'Facility findings ↓'
  $('#plate-time').textContent=(s.filter==='night'?'Night':'Day')+' · Pyongyang (UTC+9) · '+(list.indexOf(s)+1)+' of '+list.length
  all('[data-palette]').forEach(b=>press(b,b.dataset.palette===scale))
  labels.forEach(b=>press(b,b.dataset.focus===area))
  $('#plate-key').innerHTML=view.legend
  state.scene=s
  marks.forEach((m,i)=>scenes[i]===s?m.setAttribute('aria-current','true'):m.removeAttribute('aria-current'))
  heat.style.cssText=s.position
  updateLink(push);opacity()
  if(heat.getAttribute('src')===view.url&&heat.naturalWidth){heat.hidden=false;return}
  // Do not display the previous capture under a new time or legend.
  heat.hidden=true
  const next=new Image()
  next.src=view.url
  try{
   await next.decode()
   if(ticket!==revision)return
   heat.src=view.url;heat.alt=s.alt;heat.hidden=false
  }catch{if(ticket===revision)$('#plate-note').textContent='Thermal image unavailable. The optical reference remains visible.'}
 }
 function choose(id,s,push=true){
  focus.value=labels.some(b=>b.dataset.focus===id)?id:'overview'
  list=focus.value==='overview'?scenes:scenes.filter(v=>v.areas.includes(focus.value))
  date.replaceChildren(...list.map(v=>new Option(v.local,v.id)))
  current=list.includes(s)?s:list[0]
  centre();display(push)
 }
 focus.onchange=()=>choose(focus.value,current)
 labels.forEach(b=>b.onclick=()=>choose(b.dataset.focus,current))
 $('#plate-home').onclick=()=>{blend.value='70';scale='main';choose('overview',current)}
 date.onchange=()=>{current=list.find(s=>s.id===date.value);display(true)}
 act('#plate-prev,#plate-next',b=>{
  current=list[list.indexOf(current)+(b.id==='plate-prev'?-1:1)]
  display(true)
 })
 act('[data-palette]',b=>{scale=b.dataset.palette;display(true)})
 function restorePlate(){
  const [,id,area,k,o]=location.hash.slice(1).split('/')
  scale=k==='shared'?'shared':'main'
  blend.value=o&&/^(100|[1-9]?[05])$/.test(o)?o:'70'
  choose(area,scenes.find(s=>s.id===id)||current,false)
 }
 $('#viewer').addEventListener('plate-route',restorePlate)
 if(location.hash.startsWith('#viewer/'))restorePlate()
 else{centre();display()}
})()
