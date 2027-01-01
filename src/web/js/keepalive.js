"use strict";

// 后台标签页保活：Edge/Chrome 的 sleeping tabs 会冻结不活动页面，
// 但正在播放媒体的标签页会被排除。用一段循环静音 WAV 占住播放状态，
// 并在页面恢复时检查连接与音频节点。
(function(){
  const KA={started:false,playing:()=>!!el&&!el.paused&&!el.ended,
    hidden:document.visibilityState==='hidden',resumes:0,freezes:0,lastEvent:'',
    audioState:()=>el?el.readyState+'/'+(el.paused?'paused':'playing'):'none'};
  window.WHATBB_KEEPALIVE=KA;
  let el=null,guardTimer=null,gestureBound=false;

  function silenceURL(){
    const rate=8000,len=rate,head=new Uint8Array(44),u=new DataView(head.buffer);
    const tag=(o,s)=>{for(let i=0;i<s.length;i++)head[o+i]=s.charCodeAt(i);};
    tag(0,'RIFF');u.setUint32(4,36+len,true);tag(8,'WAVE');tag(12,'fmt ');
    u.setUint32(16,16,true);u.setUint16(20,1,true);u.setUint16(22,1,true);
    u.setUint32(24,rate,true);u.setUint32(28,rate,true);u.setUint16(32,1,true);
    u.setUint16(34,8,true);tag(36,'data');u.setUint32(40,len,true);
    const pcm=new Uint8Array(len).fill(128); // 8bit PCM 零电平
    return URL.createObjectURL(new Blob([head,pcm],{type:'audio/wav'}));
  }
  function play(){
    if(!el)return;
    if(!el.paused)return;
    const p=el.play();
    if(p&&p.catch)p.catch(e=>{
      KA.lastEvent='play 被拒 · '+String(e&&e.name||e);
      if(!gestureBound)bindGesture();
    });
  }
  function bindGesture(){
    gestureBound=true;
    const h=()=>{play();};
    ['pointerdown','keydown','click'].forEach(t=>
      document.addEventListener(t,h,{once:true,passive:true,capture:true}));
  }
  function resumeCheck(why){
    KA.resumes++;KA.lastEvent=why;
    traceAdd('!','KEEPALIVE','恢复检查 · '+why);
    play();
    try{if(audioCtx&&audioCtx.state==='suspended')audioCtx.resume().catch(()=>{});}catch(e){}
    try{
      if(ws&&ws.readyState>1){connected=false;}
      if(!connected&&cfg.auto&&cfg.power!=='off'&&!manualClose)connect();
      else if(connected)send({type:'ping',ts:String(Date.now())});
    }catch(e){traceAdd('!','KEEPALIVE','恢复检查异常 '+String(e));}
  }
  function start(){
    if(KA.started)return;KA.started=true;
    try{
      el=new Audio(silenceURL());
      el.loop=true;el.volume=0.0001;el.preload='auto';
      el.setAttribute('aria-hidden','true');
      el.style.display='none';document.body.appendChild(el);
      play();
    }catch(e){traceAdd('!','KEEPALIVE','音频初始化失败 '+String(e));return;}
    document.addEventListener('visibilitychange',()=>{
      KA.hidden=document.visibilityState==='hidden';
      traceAdd('!','KEEPALIVE',KA.hidden?'标签页隐藏':'标签页可见');
      if(KA.hidden){play();}
      else resumeCheck('visibilitychange');
    });
    document.addEventListener('freeze',()=>{
      KA.freezes++;KA.lastEvent='freeze';
      traceAdd('!','KEEPALIVE','页面被冻结');
      play();
    });
    document.addEventListener('resume',()=>resumeCheck('lifecycle resume'));
    window.addEventListener('pageshow',e=>{if(e.persisted)resumeCheck('pageshow bfcache');});
    guardTimer=setInterval(()=>{
      play();
      try{if(audioCtx&&audioCtx.state==='suspended')audioCtx.resume().catch(()=>{});}catch(e){}
    },20000);
    console.log('%c[WHATBB 保活已启用 · 后台标签页保持连接]','color:#b7ce8a');
  }
  window.startKeepAlive=start;
})();
