const slow=document.getElementById('offline-note'),busy=document.getElementById('busy')
 let timer
 function watch(){
  clearTimeout(timer)
  slow.hidden=true
  if(!busy.hidden)timer=setTimeout(()=>{slow.hidden=false},9000)
 }
 new MutationObserver(watch).observe(busy,{attributes:true,childList:true})
 watch()
 window.addEventListener('unhandledrejection',()=>{slow.hidden=false})