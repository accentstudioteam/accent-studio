/* Counts a visit, only for people who pressed "Accept all" on the current notice.
   It keeps a random number in this browser. It never reads a name, an email or anything typed. */
(function(){
  var URL_='https://uazcoxinsnkjjogfovlg.supabase.co/functions/v1/visit',NOTICE='2';
  var page=document.documentElement.dataset.visit||(document.currentScript&&document.currentScript.dataset.page);
  if(!page)return;
  var on=false,secs=0,sections={},actions={},sent=0,last=Date.now(),view,me,cur;
  function get(k){try{return localStorage.getItem(k);}catch(e){return null;}}
  function put(k,v){try{localStorage.setItem(k,v);}catch(e){}}
  function id(){return crypto.randomUUID?crypto.randomUUID():'10000000-1000-4000-8000-100000000000'.replace(/[018]/g,function(c){return(+c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>+c/4).toString(16);});}
  function allowed(){return get('as-consent')==='all'&&get('as-consent-notice')===NOTICE&&get('as-own')!=='1';}
  /* a visit ends after 30 minutes without activity; a second tab shares the same visit */
  function visit(){var p=(get('as-visit')||'').split('|'),n=Date.now();var v=p[0]&&n-(+p[1])<1800000?p[0]:id();put('as-visit',v+'|'+n);return v;}
  function where(){
    var mid=innerHeight/2,list=document.querySelectorAll(page==='bank'?'#ref>section[id]':'section[id]'),name=page==='bank'?'film':'top';
    for(var i=0;i<list.length;i++){var r=list[i].getBoundingClientRect();if(r.height&&r.top<=mid)name=list[i].id;}
    return name;
  }
  function send(){
    if(!on||secs===sent)return;
    if(!allowed()){on=false;return;}
    sent=secs;
    var ref='';try{var u=new URL(document.referrer);if(u.host!==location.host)ref=u.hostname;}catch(e){}
    var body=JSON.stringify({visitor:me,visit:cur,view:view,page:page,seconds:secs,sections:sections,actions:actions,referrer:ref});
    try{if(!(navigator.sendBeacon&&navigator.sendBeacon(URL_,body)))fetch(URL_,{method:'POST',body:body,keepalive:true}).catch(function(){});}catch(e){}
  }
  function did(k){if(on)actions[k]=(actions[k]||0)+1;}
  function begin(){
    if(on||!allowed())return;
    on=true;view=id();cur=null;secs=sent=0;sections={};actions={};me=get('as-visitor');if(!me){me=id();put('as-visitor',me);}
  }
  /* one tick a second, only while the page is on screen and somebody was active in the last two minutes */
  setInterval(function(){
    if(!on||document.hidden||Date.now()-last>120000)return;
    /* back after a long break: this is a new visit, so its counts start again */
    var v=visit();if(v!==cur){if(cur){view=id();secs=sent=0;sections={};actions={};}cur=v;}
    secs++;var w=where();sections[w]=(sections[w]||0)+1;
    if(secs===3||secs%20===0)send();
  },1000);
  ['scroll','pointerdown','pointermove','keydown','touchstart'].forEach(function(e){addEventListener(e,function(){last=Date.now();},{passive:true});});
  addEventListener('visibilitychange',function(){if(document.hidden)send();});
  addEventListener('pagehide',send);
  addEventListener('submit',function(){did('form');},true);
  addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(a&&/\.pdf($|\?)/i.test(a.href))did('pdf');},true);
  addEventListener('change',function(e){if(e.target.type==='range')did('calculator');},true);
  var play=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(){if(!this.muted){did('clip');last=Date.now();}return play.apply(this,arguments);};
  addEventListener('as-consent',function(){
    if(allowed())begin();else{on=false;try{['as-visitor','as-visit'].forEach(function(k){localStorage.removeItem(k);});}catch(e){}}
  });
  begin();
})();
