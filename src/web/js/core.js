"use strict";

"use strict";

const P={
  contacts:'whatbb_contacts', history:'whatbb_history', pager:'whatbb_pager_messages_json',
  cfg:'whatbb_web_cfg_v3'
};
const jload=(k,d)=>{try{return JSON.parse(localStorage.getItem(k)||'null')||d;}catch(e){return d;}};
const jsaveRaw=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}};
const jsave=(k,v,isCfg)=>{jsaveRaw(k,v);schedulePush(!!isCfg);};
let contacts=jload(P.contacts,[]), history=jload(P.history,[]), pagerMessages=jload(P.pager,[]);
let tvCustom=jload('whatbb_tv_custom',[]), photos=jload('whatbb_photos',[]), filmShots=0;
const defaults={url:'wss://whatbb.live/whatbb/ws',id:'',token:'',accessKey:'',mode:'on',
                volume:90,auto:true,target:'',power:'on',dialMode:'direct',
                loginDone:false,installationKey:'',profileUid:'',freshInstall:false};

const setDefaults={effects:true,sfx:true,pttEndTone:'CLASSIC',voiceFilter:false,
  lcdTheme:'RETRO_GREEN',lcd_theme:'RETRO_GREEN',
  active_cloud_theme_id:'',personal_v2_active_theme:'',whatbb_theme:'',
  theme_pilot:null,theme_scores:null,theme_pager_sounds:null,
  pager_theme_id:'',pager_sound:'',pager_vibrate:false,
  keySound:true,voiceBroadcast:false,micBoost:true,themePagerSfx:false,
  fmTimerKind:'RADIO',fmTimerDay:'TODAY',fmTimerMin:30,fmTimer:null,
  pagerSound:true,browserNotify:true,
  ttsVoice:'zh-CN-XiaoxiaoNeural',
  statusTag:'',gender:'HIDDEN',showRegion:false,myRegion:'',
  showFunBtn:true,funSlot:'RETRO_CAMERA',
  hwKeys:false,hidePtt:false,pttKeyMode:'HOLD',keyMap:{},adminUnlocked:false,
  tvVolume:80,tvMuted:false};
let cfg=Object.assign({},defaults,jload(P.cfg,{}));
cfg.settings=Object.assign({},setDefaults,cfg.settings||{});
const S=()=>cfg.settings;
function rnd(n){const a=new Uint8Array(n);crypto.getRandomValues(a);return [...a].map(x=>x.toString(16).padStart(2,'0')).join('');}
if(!cfg.token)cfg.token=rnd(8);
if(!cfg.installationKey)cfg.installationKey=rnd(8);
const saveCfg=()=>jsave(P.cfg,cfg,true);
if(typeof cfg.url==='string'&&cfg.url.indexOf('yuyi.janson.work')>=0){cfg.url=cfg.url.split('yuyi.janson.work').join('whatbb.live');saveCfg();}
const $=id=>document.getElementById(id);
const ICO_PATHS={
  back:'<path d="M15 18l-6-6 6-6"/>',
  close:'<path d="M18 6L6 18M6 6l12 12"/>',
  clear:'<path d="M18 6L6 18M6 6l12 12"/>',
  minus:'<path d="M5 12h14"/>',
  plus:'<path d="M5 12h14M12 5v14"/>',
  mic:'<rect x="9" y="2" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/>',
  refresh:'<path d="M20.5 11a8.5 8.5 0 1 0-2.2 6"/><path d="M20.5 4v7h-7"/>',
  power:'<path d="M12 3v9"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  check:'<path d="M4 12l5 5L20 6"/>',
  exit:'<path d="M10 4H5v16h5"/><path d="M14 8l4 4-4 4M8 12h10"/>',
  radiation:'<circle cx="12" cy="12" r="2.2"/><path d="M12 2.5a9.5 9.5 0 0 1 8.2 4.8l-7 4.1M12 21.5A9.5 9.5 0 0 1 3.8 16.7l7-4.1M20.2 16.7A9.5 9.5 0 0 1 12 21.5"/><path d="M3.8 7.3A9.5 9.5 0 0 1 12 2.5"/>',
  play:'<path d="M7 4l13 8-13 8z"/>',
  prev:'<path d="M17 4L6 12l11 8z"/>',
  stop:'<rect x="5" y="5" width="14" height="14" rx="1" fill="currentColor" stroke="none"/>',
  mute:'<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M17 9l4 6M21 9l-4 6"/>',
  volume:'<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12"/>',
  mail:'<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 8l9 6 9-6"/>',
  flash:'<path d="M13 2L5 13h6l-1 9 8-11h-6z"/>',
  snow:'<path d="M12 2v20M4 6l16 12M20 6L4 18"/>',
  umbrella:'<path d="M12 3a9 9 0 0 1 9 9H3a9 9 0 0 1 9-9z"/><path d="M12 12v7a2 2 0 0 0 4 0"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19"/>',
  hand:'<path d="M8 13V6a1.5 1.5 0 0 1 3 0v5-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v5-2a1.5 1.5 0 0 1 3 0v4a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6v-2"/>',
  pen:'<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>',
  star:'<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.2-.9z"/>',
  dot:'<circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>',
  circle:'<circle cx="12" cy="12" r="7"/>',
  busy:'<path d="M12 2l10 10-10 10L2 12z"/><circle cx="12" cy="12" r="2"/>',
  half:'<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none"/>',
  up:'<path d="M12 20V4M6 10l6-6 6 6"/>',
  down:'<path d="M12 4v16M6 14l6 6 6-6"/>',
  right:'<path d="M4 12h16M14 6l6 6-6 6"/>',
  ccd:'<rect x="3" y="6" width="18" height="13" rx="2"/><circle cx="12" cy="12.5" r="3.5"/><path d="M7 6l1-2h8l1 2"/>',
  rangefinder:'<rect x="3" y="7" width="18" height="11" rx="2"/><circle cx="9" cy="12.5" r="2.5"/><circle cx="16" cy="12" r="1.5"/>',
  instant:'<rect x="5" y="4" width="14" height="16" rx="1"/><rect x="7" y="7" width="10" height="9"/>',
  dotcam:'<rect x="4" y="6" width="16" height="12" rx="1"/><path d="M7 10h10M7 14h10"/>',
  vhs:'<rect x="2" y="7" width="20" height="11" rx="2"/><circle cx="8" cy="12.5" r="2"/><circle cx="16" cy="12.5" r="2"/>'
};
const ICON_CHARS={
  '☢':'radiation','▶':'play','◀':'prev','■':'stop','🔇':'mute','🔊':'volume','✉':'mail',
  '⚡':'flash','❄':'snow','☂':'umbrella','☀':'sun','✋':'hand','✍':'pen','★':'star',
  '✓':'check','●':'dot','○':'circle','◈':'busy','◐':'half','↑':'up','↓':'down','→':'right',
  '▣':'ccd','◎':'rangefinder','▤':'instant','▦':'dotcam','▷':'vhs'
};
function svgIco(name){
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '+
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICO_PATHS[name]||'')+'</svg>';
}
function ico(name){
  return '<svg class="isvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '+
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICO_PATHS[name]||'')+'</svg>';
}
const ICON_RE=/[☢▶◀■🔇🔊✉⚡❄☂☀✋✍★✓●○◈◐↑↓→▣◎▤▦▷]/gu;
const iconize=s=>String(s==null?'':s).replace(ICON_RE,c=>ico(ICON_CHARS[c]));
function iconizeStatic(root){
  const w=document.createTreeWalker(root||document.body,NodeFilter.SHOW_TEXT);
  const ns=[];while(w.nextNode())ns.push(w.currentNode);
  ns.forEach(n=>{
    if(!n.nodeValue||!n.nodeValue.match(ICON_RE))return;
    const s=document.createElement('span');s.innerHTML=iconize(esc(n.nodeValue));
    n.replaceWith(...s.childNodes);
  });
}

let remoteOK=false,pushTimer=null,pushCfg=false;
let pushFailNoticed=false,pushPendingCfg=false;
function snapConfig(){const o=Object.assign({},cfg);delete o.url;return o;}
function stateSnapshot(includeCfg){
  return JSON.stringify({config:includeCfg?snapConfig():null,contacts,history,pagerMessages,tvChannels:tvCustom,photos,
    camRoll:camRoll||{},camPapers:camPapers||{},camTapes:camClips||[]});
}
// 后台标签页的空闲 HTTP 连接会被浏览器回收；POST 不会自动重试，
// 故不带 keepalive（它有 64KB 在飞配额且冻结时会被取消），失败时短重试。
function statePost(){
  return fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},
    body:stateSnapshot(pushPendingCfg),cache:'no-store'}).then(r=>{
      if(!r.ok)throw new Error('HTTP '+r.status);return r;});
}
function pushRetry(n){
  statePost().then(()=>{
    pushPendingCfg=false;pushFailNoticed=false;
    if(n>0){traceAdd('!','API_OK','/api/state POST 重试成功');
      console.log('%c[WHATBB 本地状态已重新保存]','color:#b7ce8a');
      logx('本地状态保存已恢复','g');}
  }).catch(e=>{
    if(n<2){setTimeout(()=>pushRetry(n+1),n===0?150:500);return;}
    traceAdd('!','API_ERROR','/api/state POST '+String(e));
    if(pushFailNoticed)return;pushFailNoticed=true;
    console.error('[WHATBB 本地状态保存失败]',e);
    logx('本地状态暂不可达 · 改动已暂存在本机，切回页面后自动补存','w');
  });
}
function pushRemote(includeCfg){
  if(!remoteOK)return;
  pushPendingCfg=pushPendingCfg||!!includeCfg;
  try{pushRetry(0);}catch(e){traceAdd('!','API_ERROR','/api/state POST '+String(e));
    console.error('[WHATBB 本地状态保存失败]',e);}
}
// 从后台切回时补存一次；页面关闭时用 beacon 替代原 keepalive 的意图
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&pushFailNoticed&&remoteOK)pushRetry(0);
});
window.addEventListener('pagehide',()=>{
  if(!remoteOK)return;
  try{const b=new Blob([stateSnapshot(pushPendingCfg||true)],{type:'application/json'});
    if(navigator.sendBeacon)navigator.sendBeacon('/api/state',b);}catch(e){}
});
function schedulePush(isCfg){if(!remoteOK)return;pushCfg=pushCfg||!!isCfg;
  clearTimeout(pushTimer);pushTimer=setTimeout(()=>{const c=pushCfg;pushCfg=false;pushRemote(c);},180);}
function flushRemote(includeCfg){clearTimeout(pushTimer);pushCfg=false;pushRemote(!!includeCfg);}
async function pullRemote(){
  try{
    const r=await fetch('/api/state',{cache:'no-store'});
    if(!r.ok){traceAdd('!','API_ERROR','/api/state GET HTTP '+r.status);
      console.error('[WHATBB 本地状态读取失败] HTTP',r.status);return;}
    const s=await r.json();remoteOK=true;
    const hadConfig=!!s.config;
    if(s.config){
      cfg=Object.assign({},defaults,cfg,{
        id:s.config.id||cfg.id,token:s.config.token||cfg.token,
        accessKey:s.config.access_key||'',mode:s.config.mode||'on',
        power:s.config.power||'on',target:s.config.target||'',
        dialMode:s.config.dial_mode||s.config.dialMode||cfg.dialMode||'direct',
        auto:!!s.config.auto,volume:s.config.volume||90,
        loginDone:!!s.config.login_done,
        installationKey:s.config.installation_key||cfg.installationKey||'',
        profileUid:s.config.profile_uid||'',
        freshInstall:!!s.config.fresh_install,
        settings:Object.assign({},setDefaults,cfg.settings||{},s.config.settings||{})});
    }
    if(Array.isArray(s.contacts))contacts=s.contacts;
    if(Array.isArray(s.history))history=s.history;
    if(Array.isArray(s.pagerMessages))pagerMessages=s.pagerMessages;
    if(Array.isArray(s.tvChannels))tvCustom=s.tvChannels;
    if(Array.isArray(s.photos))photos=s.photos;
    filmShots=photos.length%36;
    if(s.camRoll&&s.camRoll.phase)camRoll=s.camRoll;
    if(s.camPapers&&s.camPapers.stack)camPapers=s.camPapers;
    if(Array.isArray(s.camTapes))camClips=s.camTapes;
    jsaveRaw(P.cfg,cfg);jsaveRaw(P.contacts,contacts);
    jsaveRaw(P.history,history);jsaveRaw(P.pager,pagerMessages);
    jsaveRaw('whatbb_tv_custom',tvCustom);jsaveRaw('whatbb_photos',photos);
    jsaveRaw('whatbb_cam_roll',camRoll||{});jsaveRaw('whatbb_cam_papers',camPapers||{});
    jsaveRaw('whatbb_cam_tapes',camClips||[]);
    if(s.configDir)$('cfgDirNote').textContent='配置目录：'+s.configDir;
    return hadConfig;
  }catch(e){traceAdd('!','API_ERROR','/api/state GET '+String(e));
    console.error('[WHATBB 本地状态读取失败]',e);return false;}
}

function uuid(){return (crypto.randomUUID?crypto.randomUUID():
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:(r&3|8)).toString(16);}));}

const INDEX_TABLE=[-1,-1,-1,-1,2,4,6,8,-1,-1,-1,-1,2,4,6,8];
const STEP_TABLE=[7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,
  73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,
  724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,
  4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,18500,20350,
  22385,24623,27086,29794,32767];
const FRAME=640,PKT=6+FRAME/2;
const clamp=(v,a,b)=>v<a?a:(v>b?b:v);
let encIndex=0;
const ADPCM={
  encode(pcm){
    const out=new Uint8Array(PKT);let predictor=pcm[0],index=clamp(encIndex,0,88);
    out[0]=1;out[1]=(FRAME>>8)&255;out[2]=FRAME&255;
    out[3]=(predictor>>8)&255;out[4]=predictor&255;out[5]=index;
    let low=0,half=false,p=6;
    for(let i=1;i<FRAME;i++){
      let d=pcm[i]-predictor,n=0;
      if(d<0){n=8;d=-d;}
      const step=STEP_TABLE[index];let diff=step>>3;
      if(d>=step){n|=4;d-=step;diff+=step;}
      if(d>=step>>1){n|=2;d-=step>>1;diff+=step>>1;}
      if(d>=step>>2){n|=1;diff+=step>>2;}
      predictor=clamp(predictor+((n&8)?-diff:diff),-32768,32767);
      index=clamp(index+INDEX_TABLE[n],0,88);
      if(!half){low=n&15;half=true;}else{out[p++]=(low|((n&15)<<4))&255;half=false;}
    }
    if(half)out[p++]=low&15;
    encIndex=index;return out;
  },
  decode(pkt){
    const n=(pkt.length-6)*2,out=new Int16Array(n);
    if(n<=0)return out;
    let predictor=(pkt[3]<<8)|pkt[4];if(predictor>32767)predictor-=65536;
    let index=clamp(pkt[5],0,88),k=1;out[0]=predictor;
    for(let j=6;j<pkt.length&&k<n;j++){
      const b=pkt[j];
      for(const nib of [b&15,b>>4]){
        if(k>=n)break;
        const step=STEP_TABLE[index];let diff=step>>3;
        if(nib&4)diff+=step;if(nib&2)diff+=step>>1;if(nib&1)diff+=step>>2;
        predictor=clamp(predictor+((nib&8)?-diff:diff),-32768,32767);
        index=clamp(index+INDEX_TABLE[nib],0,88);
        out[k++]=predictor;
      }
    }
    return out;
  }
};
const CAP_CODE=`class WhatBBCapture extends AudioWorkletProcessor{
  constructor(){super();this.buf=new Int16Array(640);this.n=0;this.filter=false;
    const sr=16000,Q=0.7071;

    const mk=(f,isHP)=>{const w=2*Math.PI*f/sr,c=Math.cos(w),al=Math.sin(w)/(2*Q);
      const b0=isHP?(1+c)/2:(1-c)/2,b1=isHP?-(1+c):(1-c),b2=b0,a0=1+al,a1=-2*c,a2=1-al;
      return {b0:b0/a0,b1:b1/a0,b2:b2/a0,a1:a1/a0,a2:a2/a0,x1:0,x2:0,y1:0,y2:0};};
    this.hp=mk(300,true);this.lp=mk(3400,false);
    this.port.onmessage=e=>{if(e.data&&typeof e.data.filter==='boolean')this.filter=e.data.filter;};}
  biquad(s,v){const y=s.b0*v+s.b1*s.x1+s.b2*s.x2-s.a1*s.y1-s.a2*s.y2;
    s.x2=s.x1;s.x1=v;s.y2=s.y1;s.y1=y;return y;}
  process(inputs){const ch=inputs[0]&&inputs[0][0];
    if(ch){for(let i=0;i<ch.length;i++){let v=Math.max(-1,Math.min(1,ch[i]));
      if(this.filter)v=this.biquad(this.lp,this.biquad(this.hp,v));
      this.buf[this.n++]=v<0?v*32768:v*32767;
      if(this.n===640){const b=new Int16Array(this.buf);this.port.postMessage(b.buffer,[b.buffer]);this.n=0;}}}
    return true;}}registerProcessor('whatbb-capture',WhatBBCapture);`;
const PLAY_CODE=`class WhatBBPlayback extends AudioWorkletProcessor{
  constructor(){super();this.q=[];this.cur=null;this.i=0;
    this.port.onmessage=e=>{if(e.data==='flush'){this.q.length=0;this.cur=null;this.i=0;return;}
      const a=new Int16Array(e.data);if(this.q.length>6)this.q.shift();this.q.push(a);};}
  process(inputs,outputs){const out=outputs[0][0];
    for(let i=0;i<out.length;i++){
      if(!this.cur){this.cur=this.q.shift()||null;this.i=0;}
      if(this.cur){out[i]=this.cur[this.i++]/32768;if(this.i>=this.cur.length)this.cur=null;}
      else out[i]=0;}return true;}}
registerProcessor('whatbb-playback',WhatBBPlayback);`;

let ws=null,connected=false,state='IDLE',audioCtx=null,capNode=null,playNode=null,gain=null,micStream=null;
let lastPong=0,reconnectTimer=null,retry=0,manualClose=false,pttTimer=null;
let buffer='',mode='direct',deckView='keypad',bankTab='saved';
let onlineCount=null,myRegion='';
let plazaUsers=[],activeChannels=[],peerStatuses={},channelCounts={},peerProfiles={};
let channelRole='',channelMembers=[],myChannels=[],channelPending=0,channelMuted=false;
let pendingOutgoingPagers={};
const dot=$('led'),bars=[...$('bars').children];let logEl=$('log');
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const TRACE_CAP=4000;
const traceLog=[];
function traceAdd(d,k,v){
  const r={t:new Date().toISOString(),d,k,v:String(v)};
  traceLog.push(r);if(traceLog.length>TRACE_CAP)traceLog.shift();
  return r;
}
window.WHATBB_TRACE=traceLog;
window.WHATBB_TRACE_TEXT=()=>traceLog.map(x=>x.t+' '+x.d+' '+x.k+' '+x.v).join('\n');
console.log('%c[WHATBB 抓包已开启] 下行原始帧 / 上行帧 / 报错全部打印；导出完整会话：copy(WHATBB_TRACE_TEXT())','color:#b7ce8a;font-weight:bold');

function logx(msg,cls=''){
  if(cls==='e'||cls==='w'){
    const s=String(msg);
    traceAdd('!',cls==='e'?'ERROR':'WARN',s);
    (cls==='e'?console.error:console.warn)('[WHATBB '+(cls==='e'?'错误':'警告')+']',s);
  }
  if(!logEl)logEl=$('log');if(!logEl)return;
  const d=document.createElement('div');
  d.innerHTML='<span class="t">'+new Date().toLocaleTimeString('zh-CN',{hour12:false})+'</span><span class="'+cls+'">'+iconize(esc(msg))+'</span>';
  logEl.prepend(d);while(logEl.children.length>60)logEl.lastChild.remove();
  if(typeof camLog==='function')camLog(msg,cls);
}
const unreadCount=()=>pagerMessages.filter(m=>m.isIncoming&&!m.isRead).length;
const contactName=id=>{const c=contacts.find(x=>x.id===id);return c&&c.name?c.name:'';};
const statusText=st=>({online:'● 在线',offline:'○ 离线',busy:'◈ 通话中',muted:'◐ 静音免打扰'}[st]||'· 查询中');
const normStatus=v=>{
  if(v&&typeof v==='object')return v.is_muted||v.muted?'muted':String(v.status||v.state||'online');
  return v==null?'online':String(v);
};
function targetInfo(){
  const t=buffer;

  if(mode==='channel'){
    if(/^\d{4,5}$/.test(t))return{kind:'channel',label:'CH '+t,value:t};
    return{kind:'',label:'',value:t};
  }
  if(/^\d{6}$/.test(t))return{kind:'single',label:'单呼 '+t,value:t};
  return{kind:'',label:'',value:t};
}

function fmtMain(ti){
  const v=ti.value||'------';
  return ti.kind==='channel'?'CH '+v:ti.kind==='single'?v.replace(/(\d{3})(\d{3})/,'$1 $2'):v;
}

function setPower(p){
  cfg.power=p;cfg.mode=(p==='mute')?'mute':'on';saveCfg();
  $('pwr').dataset.p=p;
  [...$('pwr').querySelectorAll('.lbl')].forEach(e=>e.classList.toggle('act',e.dataset.v===p));
  if(p==='off'){disconnect();logx('已关机','w');}
  else if(connected)send({type:'set_mode',mode:cfg.mode});
  else connect();
  updateUI();
}
function updateUI(){
  if(radioPausedByPtt&&state!=='TX'){radioPausedByPtt=false;
    if(radioPlaying){try{$('radioAudio').play().catch(()=>{});}catch(e){}}
    renderRadioNow();}
  if(tvPausedByPtt&&state!=='TX'){tvPausedByPtt=false;
    if(tvPlaying){const v=tvVid();if(v)try{v.play().catch(()=>{});}catch(e){}}}
  const ti=targetInfo(),p=cfg.power,un=unreadCount();
  const n=connected?(state==='TX'?4:state==='RX'?3:2):(p==='off'?0:1);
  bars.forEach((b,i)=>b.classList.toggle('act',i<n));
  let lc='',lt='STBY';
  if(p==='off'){lt='OFF';}
  else if(state==='TX'){lc='tx';lt='TX';}
  else if(state==='RX'){lc='rx';lt='RX';}
  else if(!connected){lc='wait';lt='CONN';}
  else if(cfg.mode==='mute'){lc='wait';lt='MUTE';}
  else if(un){lt='BB';}
  else {lc='rx';lt='STBY';}
  dot.className='led '+lc;$('ledTag').textContent=lt;
  $('lcd').className='lcd'+(p==='off'?' off':'');
  const smap={'off':'POWER OFF','tx':'TX 发射中','rx':'RX 接收中','mute':'MUTE 静音',
              'on':'ONLINE 待机','conn':'CONNECTING...'};
  const sk=p==='off'?'off':state==='TX'?'tx':state==='RX'?'rx':!connected?'conn':cfg.mode==='mute'?'mute':'on';
  $('stStatus').textContent=smap[sk];
  $('stMyId').textContent=cfg.id||'------';
  $('stOnline').textContent='在线 '+(onlineCount==null?'--':onlineCount)+(myRegion?' · '+myRegion:'');
  let main,sub,foot;
  if(state==='TX'){main=fmtMain(ti);sub='正在发射 · 松开 PTT 结束';foot='REAL-TIME TRANSMITTING';}
  else if(state==='RX'){main=fmtMain(ti);sub='正在接收 · 等待对方松麦';foot='AUTO PLAYBACK ACTIVE';}
  else if(state==='WAIT'){main=fmtMain(ti);sub='正在呼叫 · 等待接通';foot='HOLD TO TALK · 按住即讲';}
  else if(p==='off'){main='--- ---';sub='拨动顶部开关开机进入待机';foot='请打开顶部电源';}
  else if(!connected){main='--- ---';sub='正在连接中转服务器';foot='等待连接';}
  else if(!ti.kind){

    const cap=mode==='channel'?4:6;
    const full=(buffer+'______').slice(0,mode==='channel'?5:6);
    main=mode==='channel'?'CH '+full:full.replace(/^(\d{3})/,'$1 ');
    sub=buffer.length
      ? '已输入 '+buffer.length+' 位 · 还差 '+(cap-buffer.length)+' 位'
      : (mode==='channel'?'输入 4 位公频或 5 位专频':'输入 6 位对讲呼号');
    foot=buffer.length?'继续拨号 · 输满后按住 PTT':'准备就绪 · 输入6位号按住即讲';
  } else {
    main=fmtMain(ti);
    const st=peerStatuses[ti.value];
    sub=ti.kind==='channel'?'已加入 · 按住 PTT 群讲'
      :st==='offline'?'对方离线 · 可发送 BB'
      :st==='muted'?'对方已开启静音免打扰'
      :st==='busy'?'对方通话中 · 请稍后呼叫'
      :'按住 PTT 发起单呼';
    foot='HOLD TO TALK · 无需对方同意直接播放';
  }
  $('stMain').innerHTML=esc(main)+(state==='IDLE'&&buffer.length>0&&
    buffer.length<(mode==='channel'?5:6)?'<span class="cursor">▌</span>':'');
  if(ti.kind==='channel'&&joinedChannel===ti.value&&state==='IDLE'&&connected&&p!=='off'){
    sub='已加入 CH '+ti.value+(channelRole?' · '+channelRole:'')+
      (channelMembers.length?' · 在线成员 '+channelMembers.length:'');
    foot=channelMuted?'已被禁言 · 当前频道仅可收听':'已加入 · 按住 PTT 群讲';
  }
  if(tvPlaying&&state==='IDLE'&&p!=='off'&&connected){
    sub='电视直播中 · '+(tvCur?tvCur.name:'自定义直播源');
    foot='RETRO TV · 按住 PTT 自动让路，点「电视」换台';
  }else if(radioPlaying&&state==='IDLE'&&p!=='off'&&connected){
    sub='电台收听中 · '+(radioCur?radioCur.name:'自定义源');
    foot='FM RADIO · 点「电台」切台，按住 PTT 自动让路';
  }
  if(un&&p!=='off'&&state==='IDLE'&&connected)foot=un+' 条未读 · '+foot;
  $('stSub').textContent=sub;$('stFoot').textContent=foot;
  $('footMode').textContent=ti.kind==='channel'?'MULTI-USER CHANNEL':'DIRECT · 1V1';
  document.querySelectorAll('.lcd-mode .seg').forEach(b=>b.classList.toggle('act',b.dataset.mode===mode));
  $('btnSaveTarget').textContent=mode==='channel'?'存台':'存号';
  $('btnChannelManage').style.display=mode==='channel'?'':'none';
  const ca=$('btnChannelAdmin');
  if(ca)ca.style.display=(mode==='channel'&&joinedChannel&&chCanManage())?'':'none';
  const pt=$('ptt'),t=$('pttTitle'),u=$('pttSub');
  pt.disabled=!connected||state==='RX'||p==='off';

  pt.classList.toggle('down',state==='TX');
  if(p==='off'){t.textContent='已关机';u.textContent='请拨动顶部开关至「待机」';}
  else if(state==='TX'){t.textContent='发射中 · 松开结束';u.textContent='REAL-TIME TRANSMITTING';}
  else if(state==='RX'){t.textContent='正在接收发言…';u.textContent='AUTO PLAYBACK ACTIVE';}
  else if(state==='WAIT'){t.textContent='正在呼叫…';u.textContent='等待确认 · 松开取消';}
  else if(!connected){t.textContent='按住说话 · PTT';u.textContent='PTT · 暂不可发射';}
  else if(ti.kind==='channel'){t.textContent='按住群讲 · PTT';u.textContent='同频道多人实时群讲';}
  else {t.textContent='按住说话 · PTT';u.textContent='HOLD TO TALK · 按住即讲';}
  $('unread').style.display=un?'inline-block':'none';
  if(un>9)$('unread').textContent='9+';else $('unread').textContent=String(un);
  ['fnContacts','fnPlaza'].forEach(id=>$(id).classList.toggle('act',deckView==='bank'&&
    ((id==='fnContacts'&&!isPlazaTab())||(id==='fnPlaza'&&isPlazaTab()))));
  $('modeNote').textContent=connected?'当前：已连上真实中继':'当前：未连接';
}

let flashSubTimer=null;
function flashSub(msg,ms=2400){
  const el=$('stSub');if(!el)return;
  clearTimeout(flashSubTimer);el.textContent=msg;
  flashSubTimer=setTimeout(()=>{if(el.textContent===msg)updateUI();},ms);
}

function send(o){
  const s=JSON.stringify(o);
  if(ws&&ws.readyState===1){
    ws.send(s);traceAdd('→','WS',s);
    console.log('%c[WHATBB → 服务端原始]','color:#ffb27a;font-weight:bold',s);
    return true;
  }
  traceAdd('!','SEND_DROP','未连接，上行被丢弃 '+s);
  console.warn('[WHATBB 上行被丢弃 · 未连接]',s);
  return false;
}
let txBinFrames=0,txBinBytes=0,txBinAt=0,txBinHead='';
window.WHATBB_RAW_BIN=false;
function sendRawBin(u,tag){
  try{
    ws.send(u);
    txBinFrames++;txBinBytes+=u.length;
    if(!txBinHead)txBinHead=rawHex(u,16);
    if(window.WHATBB_RAW_BIN){console.log('[WHATBB → 二进制]',u.length,u);return;}
    const now=Date.now();
    if(now-txBinAt>=1000){
      txBinAt=now;
      if(txBinFrames)console.log('[WHATBB → 二进制汇总] '+txBinFrames+' 帧 / '+txBinBytes+
        ' 字节 · 首帧头 '+txBinHead+' · 逐帧打印：控制台执行 WHATBB_RAW_BIN=true');
      txBinFrames=0;txBinBytes=0;txBinHead='';
    }
  }catch(err){
    traceAdd('!','SEND_DROP',(tag||'二进制')+' 发送失败 '+String(err));
    console.error('[WHATBB 二进制上行失败]',tag||'',err);
  }
}
function registerMsg(){
  const o={type:'register',id:cfg.id,token:cfg.token,supports_ch5:true,
           is_fresh_install:!!cfg.freshInstall,
           installation_key:String(cfg.installationKey||''),
           profile_uid:String(cfg.profileUid||''),
           device_name:String(navigator.platform||'Web'),
           legacy_token:String(cfg.token||''),
           mode:cfg.mode,status_tag:S().statusTag||'',gender:S().gender||'HIDDEN',
           show_region:!!S().showRegion,last_broadcast_seq:lastBroadcastSeq};
  if(cfg.accessKey)o.access_key=cfg.accessKey;
  return o;
}
function newLocalId(){return String(100000+Math.floor(Math.random()*899999));}
function profileMsg(){return{type:'set_profile',status_tag:S().statusTag||'',gender:S().gender||'HIDDEN',
  show_region:!!S().showRegion};}
let joinedChannel='',chPasscode='',chRequests=[];
function joinChannel(ch,pass){
  if(pass!=null)chPasscode=String(pass);
  const o={type:'channel_join',channel:ch};
  if(chPasscode)o.passcode=chPasscode;
  send(o);
}
function syncChannel(){
  const ti=targetInfo(),want=ti.kind==='channel'?ti.value:'';
  if(want===joinedChannel)return;
  if(joinedChannel&&connected)send({type:'channel_leave',channel:joinedChannel});
  joinedChannel=want;channelRole='';channelMembers=[];chPasscode='';chAdminReset();
  if(want&&connected){joinChannel(want);
    send({type:'channel_query_detail',channel:want});
    send({type:'query_status',ids:[]});logx('正在加入频道 CH '+want,'g');}
  else if(joinedChannel&&!want)logx('已退出频道 · 输入4位/5位频道号入频','w');
}
function chMine(ch){return myChannels.find(x=>String(typeof x==='object'?(x.channel||x.id):x)===ch)||null;}
function openChannelJoinAuth(ch,detail){
  ch=String(ch||joinedChannel||buffer||'');
  if(!ch)return;
  const d=detail||{},mine=chMine(ch);
  const wrong=!!d.wrong_passcode;
  openModal('<h2>加入专属频道 · CH '+esc(ch)+' <button class="x ico" id="cjClose" title="关闭" aria-label="关闭">'+svgIco('close')+'</button></h2>'+
    '<div class="mstate">'+(wrong?'口令错误 · 输入正确口令可直接加入频道':'已启用口令进入，请填写口令')+'</div>'+
    '<input class="minput" id="cjPass" maxlength="16" placeholder="输入进入口令" value="'+esc(chPasscode)+'">'+
    '<div class="mstate" id="cjState">输入正确口令可直接加入频道</div>'+
    '<div class="mrow"><button class="mbtn act" id="cjOk">验证口令并进入</button></div>'+
    (d.require_approval?'<div class="mstate">可与口令同时开启：有口令直进，无口令可申请审核</div>':'')+
    '<div class="hr"></div>'+
    '<div class="mstate">—— 或没有口令，直接向创建者 / 管理员申请 ——</div>'+
    '<input class="minput" id="cjNote" maxlength="32" placeholder="申请备注（选填，如：老王车队）">'+
    '<div class="mrow"><button class="mbtn" id="cjReq">申请创建者 / 管理员同意进入</button>'+
    (mine?'<button class="mbtn" id="cjEdit">编辑 5 位频道 · CH '+esc(ch)+'</button>':'')+
    '<button class="mbtn" id="cjCancel">取消</button></div>',true);
  $('cjClose').onclick=$('cjCancel').onclick=closeModal;
  const submit=()=>{
    const v=$('cjPass').value.trim();
    if(!v){$('cjState').textContent='请输入进入口令';return;}
    if(!connected){$('cjState').textContent='当前离线，无法进入频道';logx('当前离线，无法进入频道','e');return;}
    chPasscode=v;closeModal();joinChannel(ch,v);
    logx('正在加入 · 等待频道确认','w');
  };
  $('cjOk').onclick=submit;
  $('cjPass').onkeydown=e=>{if(e.code==='Enter'){e.preventDefault();submit();}};
  $('cjReq').onclick=()=>{
    if(!connected){logx('当前离线，无法申请加入','e');return;}
    send({type:'channel_join_request',channel:ch,note:$('cjNote').value.trim()});
    logx('已申请加入 · 等待审核','g');closeModal();
  };
  const ed=$('cjEdit');if(ed)ed.onclick=()=>openChannelEdit(ch);
}
function openChannelEdit(ch){
  ch=String(ch||buffer||joinedChannel||'');
  const mine=chMine(ch),edit=!!mine;
  const req=chRequests.filter(x=>x.channel===ch);
  openModal('<h2>'+(edit?'编辑 5 位频道 · CH '+esc(ch):'创建 5 位专属频道')+
    ' <button class="x ico" id="cmClose" title="关闭" aria-label="关闭">'+svgIco('close')+'</button></h2>'+
    '<label class="mlabel">5 位频道号</label>'+
    '<input class="minput" id="cmCh" inputmode="numeric" maxlength="5" placeholder="请输入 5 位频道号" value="'+esc(ch)+'"'+(edit?' readonly':'')+'>'+
    '<label class="mlabel">频道名称</label>'+
    '<input class="minput" id="cmName" maxlength="20" placeholder="请输入频道名称" value="'+esc(mine&&mine.name||'')+'">'+
    '<label class="mlabel">'+(edit?'新口令（留空保持原口令不变）':'设置进入口令（如 1234）')+'</label>'+
    '<input class="minput" id="cmPass" maxlength="16" placeholder="设置进入口令（如 1234）">'+
    '<div class="mrow"><label class="mstate" style="flex:1">启用「口令进入」'+
      '<span class="sb">有口令直进</span></label>'+
      '<label class="sw2"><input type="checkbox" id="cmUsePass"'+(mine&&(mine.has_password||mine.has_passcode)?' checked':'')+'><i></i></label></div>'+
    '<div class="mrow"><label class="mstate" style="flex:1">启用「创建者 / 管理员同意进入」'+
      '<span class="sb">可与口令同时开启：有口令直进，无口令可申请审核</span></label>'+
      '<label class="sw2"><input type="checkbox" id="cmApprove"'+(mine&&mine.require_approval?' checked':'')+'><i></i></label></div>'+
    '<div class="mrow"><label class="mstate" style="flex:1">在「在线频道」中公开显示</label>'+
      '<label class="sw2"><input type="checkbox" id="cmPublic"'+(mine&&mine.is_public?' checked':'')+'><i></i></label></div>'+
    (req.length?'<div class="mstate">✋ 待审核入群申请 ('+req.length+')</div>'+
      req.map((x,i)=>'<div class="mrow"><span class="mstate" style="flex:1">'+esc(x.note||x.target_id||x.target_token||'申请加入 CH '+ch)+
        '</span><button class="mbtn" data-ri="'+i+'" data-ra="1">同意</button>'+
        '<button class="mbtn" data-ri="'+i+'" data-ra="0">拒绝</button></div>').join(''):'')+
    '<div class="mstate" id="cmState">校验并保存</div>'+
    '<div class="mrow"><button class="mbtn act" id="cmOk">保存设置</button>'+
    (edit?'<button class="mbtn" id="cmDel">解散此 5 位频道</button>':'')+
    '<button class="mbtn" id="cmCancel">取消</button></div>',true);
  $('cmClose').onclick=$('cmCancel').onclick=closeModal;
  $('cmOk').onclick=()=>{
    const num=$('cmCh').value.replace(/\D/g,''),name=$('cmName').value.trim(),pass=$('cmPass').value.trim();
    const st=$('cmState'),own=!!chMine(num);
    if(!/^\d{5}$/.test(num)){st.textContent='请输入完整的 5 位频道号';return;}
    if(!name){st.textContent='请输入频道名称';return;}
    if($('cmUsePass').checked&&!pass&&!own){st.textContent='设置进入口令（如 1234）';return;}
    if(!connected){st.textContent='当前离线，无法保存频道设置';return;}
    const o=own?{type:'channel_update',channel:num}:{type:'channel_create',channel:num};
    o.name=name;o.is_public=$('cmPublic').checked;o.require_approval=$('cmApprove').checked;
    if(own){o.keep_passcode=!pass;if(pass)o.passcode=pass;}
    else if($('cmUsePass').checked&&pass)o.passcode=pass;
    if(!send(o)){st.textContent='当前离线，无法连接中继频道...';return;}
    st.textContent=own?'正在提交频道设置...':'正在创建 5 位专频...';
    logx(st.textContent,'w');flashSub(st.textContent);
    setTimeout(()=>{if($('cmState')===st)closeModal();},600);
  };
  const del=$('cmDel');if(del)del.onclick=()=>{
    if(!connected){logx('当前离线，无法解散频道','e');return;}
    send({type:'channel_delete',channel:ch});closeModal();
  };
  document.querySelectorAll('#modal [data-ri]').forEach(b=>b.onclick=()=>{
    const x=req[Number(b.dataset.ri)];if(!x)return;
    send({type:'channel_review_request',channel:ch,target_id:x.target_id||'',
      target_token:x.target_token||'',approve:b.dataset.ra==='1'});
    logx(b.dataset.ra==='1'?'创建者 / 管理员同意进入':'加入申请被拒绝','g');
    chRequests=chRequests.filter(y=>y!==x);closeModal();
  });
}
$('btnChannelManage').onclick=()=>openChannelEdit(buffer||joinedChannel);
$('btnChannelAdmin').onclick=()=>openChannelAdmin(joinedChannel||buffer);
const RAW_CAP=3000;
const rawFrames=[];
let rawBinFrames=0,rawBinBytes=0,rawBinAt=0,rawBinHead='';
function rawHex(u,n){let s='';for(let i=0;i<Math.min(n,u.length);i++)
  s+=u[i].toString(16).padStart(2,'0');return s||'—';}
function logServerRaw(e){
  if(typeof e.data==='string'){
    rawFrames.push({t:new Date().toISOString(),v:e.data});
    if(rawFrames.length>RAW_CAP)rawFrames.shift();
    traceAdd('←','WS',e.data);
    console.log('%c[WHATBB ← 服务端原始]','color:#b7ce8a;font-weight:bold',e.data);
    return;
  }
  const u=new Uint8Array(e.data);
  rawBinFrames++;rawBinBytes+=u.length;
  if(!rawBinHead)rawBinHead=rawHex(u,16);
  if(window.WHATBB_RAW_BIN){console.log('[WHATBB ← 二进制]',u.length,u);return;}
  const now=Date.now();
  if(now-rawBinAt>=1000){
    rawBinAt=now;
    if(rawBinFrames){const s=rawBinFrames+' 帧 / '+rawBinBytes+' 字节 · 首帧头 '+rawBinHead;
      traceAdd('←','BIN',s);
      console.log('[WHATBB ← 二进制汇总] '+s+' · 逐帧打印：控制台执行 WHATBB_RAW_BIN=true');}
    rawBinFrames=0;rawBinBytes=0;rawBinHead='';
  }
}
window.WHATBB_RAW=rawFrames;
window.WHATBB_RAW_TEXT=()=>rawFrames.map(x=>x.t+' '+x.v).join('\n');

let closingLogged=false;
function logWsClose(how){
  if(closingLogged)return;closingLogged=true;
  traceAdd('!','WS_CLOSE',how+' · '+cfg.url);
  console.warn('[WHATBB WS 已关闭] '+how,cfg.url);
}
function connect(){
  if(ws&&(ws.readyState===0||ws.readyState===1))return;
  closingLogged=false;
  readForm();if(cfg.power==='off'){cfg.power='on';cfg.mode='on';saveCfg();$('pwr').dataset.p='on';
    [...$('pwr').querySelectorAll('.lbl')].forEach(e=>e.classList.toggle('act',e.dataset.v==='on'));}
  manualClose=false;
  if(!/^wss?:\/\//i.test(cfg.url)){logx('请先在设置中填写中转服务器地址','e');return;}
  logx(cfg.url);logx('正在连接中继频道...');updateUI();
  try{ws=new WebSocket(cfg.url);}catch(e){logx('连接失败 · 请重试','e');
    traceAdd('!','WS_ERROR','WebSocket 构造失败 '+String(e)+' · '+cfg.url);
    console.error('[WHATBB WebSocket 构造失败]',cfg.url,e);scheduleReconnect();return;}
  ws.binaryType='arraybuffer';
  ws.onopen=()=>{connected=true;retry=0;lastPong=Date.now();
    traceAdd('!','WS_OPEN',cfg.url);
    console.log('%c[WHATBB WS 已连接]','color:#b7ce8a',cfg.url);
    if(firstLoginPending){if(typeof firstLoginOnSocket==='function')firstLoginOnSocket();}
    else send(registerMsg());updateUI();};
  ws.onmessage=e=>{
    logServerRaw(e);
    if(typeof e.data==='string'){
      let o;try{o=JSON.parse(e.data);}
      catch(err){traceAdd('!','PARSE_ERROR',e.data);
        console.warn('[WHATBB 原始帧非 JSON]',e.data,err);return;}
      try{handleJson(o);}catch(err){traceAdd('!','HANDLE_ERROR',e.data+' · '+String(err));
        console.error('[WHATBB 处理原始帧异常]',o,err);}
    }else handleBinary(new Uint8Array(e.data));
  };
  ws.onerror=()=>{traceAdd('!','WS_ERROR','onerror · '+cfg.url);
    console.error('[WHATBB WS 连接错误]',cfg.url);
    logx('中继不可用 · 请检查网络或稍后重试','w');};
  ws.onclose=()=>{connected=false;state='IDLE';stopCapture();
    logWsClose('服务端/网络关闭');
    logx('中继已断开（重连中）','w');updateUI();
    adminAuthPending=false;adminReassignPending=false;broadcastPending=false;
    if(S().adminUnlocked){setPref('adminUnlocked',false);
      logx('管理员验证失效，请重新验证','w');refreshSetValues();}
    if(!manualClose)scheduleReconnect();};
}
function disconnect(){manualClose=true;clearTimeout(reconnectTimer);stopCapture();
  logWsClose('主动断开');
  if(ws){try{ws.close();}catch(e){traceAdd('!','WS_ERROR','close() 抛异常 '+String(e));
    console.error('[WHATBB WS 关闭异常]',e);}}
  ws=null;connected=false;state='IDLE';updateUI();sfxTone('offline');logx('已断开');}
function scheduleReconnect(){
  if(!cfg.auto||manualClose||cfg.power==='off')return;
  clearTimeout(reconnectTimer);const d=Math.min(15000,1000*Math.pow(2,retry++));
  reconnectTimer=setTimeout(()=>{if(!manualClose&&cfg.power!=='off')connect();},d);
}
function forceReconnect(){logx('信号波动，等待恢复...','w');
  manualClose=true;if(ws){try{ws.close();}catch(e){}}ws=null;connected=false;state='IDLE';
  manualClose=false;retry=0;connect();}
function handleJson(o){
  const t=o.type||'';
  switch(t){
    case 'registered':

      if(o.id&&!cfg.id){cfg.id=String(o.id);$('cfgId').value=cfg.id;saveCfg();}
      else if(o.id&&String(o.id)!==cfg.id){logx('服务端回包呼号 '+o.id+' 与本机 '+cfg.id+' 不同，沿用本机号','w');}
      if(o.my_region){myRegion=o.my_region;S().myRegion=o.my_region;saveCfg();}
      if(o.profile_uid)cfg.profileUid=String(o.profile_uid);
      if(cfg.freshInstall||o.profile_uid){cfg.freshInstall=false;saveCfg();}
      if(joinedChannel)joinChannel(joinedChannel);
      logx('在线待机 · 输入6位号或切频道对讲','g');sfxTone('online');
      updateUI();
      if(typeof themeOnRegistered==='function')try{themeOnRegistered();}catch(e){}
      break;
    case 'pong':lastPong=Date.now();break;
    case 'ptt_granted':if(state==='WAIT'){state='TX';updateUI();}break;
    case 'ptt_rejected':{
      const why={offline:'对方 当前离线',busy:'对方 正在通话中',muted:'对方 已开启静音免打扰',
        self:'不能呼叫本机号码',channel_busy:'频道忙 ·  正在发言',
        not_in_channel:'请先验证并进入该频道后再发言',invalid_id:'请输入完整的 6 位数字号码',
        invalid_channel:'请输入完整的 4 位或 5 位频道号'};
      const r=o.reason||'',msg='无法呼叫 · '+(why[r]||r||'未知原因');
      logx('无法呼叫 ('+(why[r]||r||'未知原因')+')','e');sfxTone('error');
      if(state!=='IDLE'){stopCapture();state='IDLE';updateUI();}
      if(r==='not_in_channel'&&joinedChannel)openChannelJoinAuth(joinedChannel,{has_passcode:true});
      flashSub(msg);break;}
    case 'ptt_interrupted':case 'audio_timeout':case 'timeout':case 'incoming_stop':
      if(t==='timeout')logx('单次发射达到 60 秒上限，已自动松麦','w');
      if(t==='audio_timeout')logx('麦克风无声音上传，已自动松麦','w');
      if(t==='ptt_interrupted'||t==='timeout'||t==='audio_timeout'){stopCapture();send({type:'ptt_stop'});state='IDLE';updateUI();}
      if(t==='incoming_stop'&&state==='RX'){flushPlay();state='IDLE';updateUI();}
      break;
    case 'incoming_start':case 'channel_incoming_start':
      if(state==='TX')break;
      flushPlay();state='RX';updateUI();sfxTone('incoming');logx('◀ 正在直接播报来自 '+(o.from||o.channel||'------')+' 的对讲','g');break;
    case 'channel_incoming_stop':if(state==='RX'){flushPlay();state='IDLE';updateUI();}break;
    case 'channel_ptt_stop':case 'ptt_stop':if(state==='TX'){stopCapture();state='IDLE';updateUI();}break;
    case 'pager_message':{
      const from=o.from||'------',text=o.text||'';
      if(!text.length)break;
      const isBc=!!o.is_broadcast||from==='ADMIN';
      const msg={id:o.msg_id||uuid(),peerId:from==='ADMIN'?'系统广播':from,
        text,timestamp:o.ts||Date.now(),isIncoming:true,isRead:false,
        channelId:o.channel||'',isBroadcast:isBc,senderRegion:o.from_region||''};
      pagerMessages.unshift(msg);jsave(P.pager,pagerMessages);
      recordHistory(isBc?'系统广播':from,!!o.channel);
      logx(isBc?'✉ 系统广播 · '+text.slice(0,40):'✉ BB 传呼 · 来自 '+from+'：'+text.slice(0,40),'g');
      pagerAlert(from,text,isBc);updateUI();if(deckView==='bank')renderBank();refreshInboxLive();break;}
    case 'pager_sent':{
      const mid=o.msg_id||'',pend=pendingOutgoingPagers[mid]||{};
      delete pendingOutgoingPagers[mid];
      const target=pend.target||o.to||o.channel||'',isCh=!!(pend.isChannel||o.channel);
      if(o.admin_direct_announce||(mid&&mid===directAnnounceMsgId)){
        adminDirectOn=true;directAnnounceMsgId='';refreshSetValues();
        logx('管理员直读上麦：已开启（小夏原话直读）','g');}
      const msg={id:mid||uuid(),peerId:target,text:pend.text||'',timestamp:o.ts||Date.now(),
        isIncoming:false,isRead:true,channelId:isCh?target:'',isBroadcast:false,senderRegion:''};
      if(msg.text){pagerMessages.unshift(msg);jsave(P.pager,pagerMessages);}
      if(target)recordHistory(target,isCh);
      const via=!!o.via_operator,cnt=o.delivered_count==null?1:o.delivered_count;
      logx(isCh?'✉ 频道 '+target+' 群传呼已送达 '+cnt+' 人'
        :via?'✉ 已委托 007 寻呼员离线转达 → '+target
        :'✉ BB 传呼已送达 '+target,'g');sfxTone('sent');
      updateUI();if(deckView==='bank')renderBank();refreshInboxLive();break;}
    case 'pager_rejected':{
      const reasons={invalid_channel:'请输入完整的 4 位频道号',invalid_id:'请输入完整的 6 位数字号码',
        admin_rate_limited:'管理员验证过于频繁，请稍后再试',
        empty_channel:'频道 '+o.channel+' 当前没有其他在线成员',
        muted:'你在频道 '+o.channel+' 已被禁言，无法发送消息'};
      delete pendingOutgoingPagers[o.msg_id||''];
      logx('BB 传呼发送失败 ('+(reasons[o.reason]||o.reason||' 当前离线，传呼未送达')+')','e');sfxTone('error');
      if(o.reason==='pager_store_full')logx('007 寻呼台暂存已满，请等对方上线查收后再发','e');
      break;}
    case 'status_result':
      if(o.statuses)for(const k in o.statuses){peerStatuses[k]=normStatus(o.statuses[k]);if(peerStatuses[k]==='offline')delete peerProfiles[k];}
      if(o.is_muted!=null&&o.id)peerStatuses[o.id]=o.is_muted?'muted':(peerStatuses[o.id]||'online');
      if(o.channel_counts)Object.assign(channelCounts,o.channel_counts);
      if(o.profiles)Object.assign(peerProfiles,o.profiles);
      updateUI();if(deckView==='bank')renderBank();break;
    case 'plaza_result':
      plazaUsers=Array.isArray(o.users)?o.users:[];
      activeChannels=Array.isArray(o.active_channels)?o.active_channels:[];
      if(o.online_count!=null)onlineCount=o.online_count;
      for(const u of plazaUsers){if(u&&u.id)peerStatuses[u.id]=(u.is_muted||u.muted)?'muted':normStatus(u.status||'online');}
      updateUI();if(deckView==='bank')renderBank();break;
    case 'channel_state':case 'channel_detail':{
      if(o.channel)channelCounts[o.channel]=o.member_count==null?1:o.member_count;
      if(o.member_count!=null)onlineCount=o.member_count;
      channelRole=o.my_role||'';channelPending=o.pending_count||0;channelMuted=!!(o.is_self_muted||o.muted);
      channelMembers=Array.isArray(o.members)?o.members:channelMembers;
      chSyncDetail(o);
      if(Array.isArray(o.pending_requests))for(const x of o.pending_requests)
        chAddPending({channel:o.channel||joinedChannel,
          target_id:x.id||x.target_id||x.from_id,target_token:x.token||x.target_token,note:x.note});
      if(channelRole)logx('频道 CH '+(o.channel||joinedChannel)+' · '+channelRole+
        (channelMembers.length?' · 在线成员 '+channelMembers.length:'')+
        (channelPending?' · 待审核入群申请 '+channelPending:''),'g');
      if(channelMembers.length)for(const m of channelMembers){if(m&&m.id)peerStatuses[m.id]=
        (m.is_muted||m.muted||m.is_self_muted)?'muted':(m.online===false||m.status==='offline'?'offline':normStatus(m.status||'online'));
        if(m&&m.id&&m.status_tag)peerProfiles[m.id]=Object.assign({},peerProfiles[m.id],{status_tag:m.status_tag});}
      if(t==='channel_detail'&&!channelRole&&(o.has_passcode||o.has_password||o.require_approval||o.wrong_passcode))
        openChannelJoinAuth(o.channel||joinedChannel,o);
      updateUI();if(deckView==='bank')renderBank();refreshChannelAdminLive();break;}
    case 'channel_busy':logx('频道忙 · '+(o.speaker||'')+' 正在发言','w');break;
    case 'offline':logx('对方 当前离线','w');break;
    case 'invalid_id':logx('请输入完整的 6 位数字号码','w');break;
    case 'invalid_channel':logx('请输入完整的 4 位或 5 位频道号','w');break;
    case 'id_conflict':

      pendingSuggestedId=o.suggested_id?String(o.suggested_id):'';
      logx('该号码已被其他设备占用，请换一个'+(pendingSuggestedId?'（服务端建议 '+pendingSuggestedId+'，未自动改号）':''),'e');
      if(drawerOpen)refreshSuggestedBtn();break;
    case 'id_change_rejected':logx(o.conflict?'该号码已被其他设备占用，请换一个':'号码必须是 6 位纯数字','e');break;
    case 'unauthorized':logx('访问密钥不正确，请检查设置','e');break;
    case 'error':sfxTone('error');logx('服务器错误'+(o.code?' ('+o.code+')':'')+(o.message?'：'+o.message:''),'e');break;
    case 'app_update':logx('发现新版本，建议立即更新体验','w');break;
    case 'profile_updated':logx('我的资料已同步','g');if(o.status_tag)S().statusTag=o.status_tag;
      saveCfg();updateUI();break;
    case 'status_tag':if(o.status_tag){S().statusTag=o.status_tag;saveCfg();updateUI();}break;
    case 'statuses':if(o.statuses)for(const k in o.statuses)peerStatuses[k]=normStatus(o.statuses[k]);updateUI();
      if(deckView==='bank')renderBank();break;
    case 'profiles':if(o.profiles)Object.assign(peerProfiles,o.profiles);updateUI();
      if(deckView==='bank')renderBank();break;
    case 'my_channels':myChannels=Array.isArray(o.channels)?o.channels:[];
      logx('我创建 / 管理的 5 位频道 '+myChannels.length+' 个','g');updateUI();break;
    case 'channel_counts':if(o.channel_counts||o.counts)Object.assign(channelCounts,o.channel_counts||o.counts);
      updateUI();if(deckView==='bank')renderBank();break;
    case 'channel_create_result':case 'channel_delete_result':case 'channel_update_result':case 'channel_action_result':{
      const ok=!!(o.ok||o.success),msg=o.message||'';
      const rs=(t==='channel_create_result'?'创建频道':t==='channel_delete_result'?'解散频道':
        t==='channel_update_result'?'更新频道':'频道操作')+(ok?'成功':'失败')+(msg?' · '+msg:'');
      logx(rs,ok?'g':'e');flashSub(rs);
      if(ok&&t==='channel_create_result'&&o.channel){joinedChannel=String(o.channel);
        buffer=joinedChannel;cfg.target=buffer;mode='channel';cfg.dialMode=mode;saveCfg();
        flashSub('已创建并进入 5 位专频 CH '+joinedChannel);
        joinChannel(joinedChannel);}
      if(ok&&joinedChannel&&connected){send({type:'channel_query_detail',channel:joinedChannel});
        if($('caState'))$('caState').textContent=rs;}
      if(!ok&&$('caState'))$('caState').textContent=rs;
      break;}
    case 'channel_admin_changed':case 'channel_member_muted':case 'channel_member_kicked':
    case 'channel_unbanned':case 'channel_kick':case 'channel_mute':
    case 'channel_set_admin':case 'channel_unban':{
      const txt={channel_admin_changed:'频道管理员已变更',channel_member_muted:'成员禁言状态已更新',
        channel_member_kicked:'成员已被移出频道',channel_unbanned:'已解除禁言',
        channel_kick:'成员已被移出频道',channel_mute:'成员禁言状态已更新',
        channel_set_admin:'频道管理员已变更',channel_unban:'已解除禁言'};
      logx(o.message||txt[t]||'频道管理操作完成','g');
      if($('caState'))$('caState').textContent=o.message||txt[t]||'频道管理操作完成';
      if(joinedChannel&&connected)send({type:'channel_query_detail',channel:joinedChannel});
      break;}
    case 'channel_left':logx('已退出频道 · 输入4位/5位频道号入频','w');channelRole='';channelMembers=[];
      chAdminReset();if(o.channel===joinedChannel)joinedChannel='';updateUI();break;
    case 'channel_kicked':logx('你已被移出频道 '+(o.channel||''),'e');channelRole='';channelMembers=[];
      chAdminReset();joinedChannel='';updateUI();break;
    case 'channel_muted_notice':channelMuted=!!o.muted;
      logx(channelMuted?'已被禁言 · 当前频道仅可收听':'已解除禁言','w');updateUI();break;
    case 'empty_channel':case 'not_in_channel':case 'pending':{
      const msgs={empty_channel:'当前频道暂无在线成员，发出可能无人收到',
        not_in_channel:'尚未加入 · 请重新选择频道',
        pending:'入群申请已提交，等待创建者或管理员审核同意后将自动进入'};
      logx(msgs[t],'w');break;}
    case 'wrong_passcode':logx('口令错误 · 输入正确口令可直接加入频道','e');
      openChannelJoinAuth(o.channel||joinedChannel,{wrong_passcode:true,has_passcode:true});break;
    case 'channel_join_request_sent':logx('已申请加入 · 等待审核','g');break;
    case 'channel_join_request_notice':logx('申请加入 CH '+(o.channel||'')+' · 待审核入群申请','g');
      chAddPending(o);
      channelPending++;updateUI();refreshChannelAdminLive();break;
    case 'channel_join_reviewed':logx(o.approve?'创建者 / 管理员同意进入':'加入申请被拒绝',o.approve?'g':'e');
      if(o.approve&&o.channel){joinedChannel=String(o.channel);joinChannel(joinedChannel);}
      break;
    case 'channel_join_rejected':logx('加入申请被拒绝','e');break;
    case 'talk_state_sync':case 'talk_state_result':
      if(o.state==='idle'&&state==='RX'){flushPlay();state='IDLE';updateUI();}break;
    case 'admin_auth_result':{
      adminAuthPending=false;
      if(o.admin_ids)adminIds=Array.isArray(o.admin_ids)?o.admin_ids:Object.keys(o.admin_ids);
      if(o.admins)adminIds=Array.isArray(o.admins)?o.admins:adminIds;
      if(o.max_admins!=null)adminMax=o.max_admins;
      if(o.ch4_admin_scopes)adminScopes=Array.isArray(o.ch4_admin_scopes)?o.ch4_admin_scopes:Object.keys(o.ch4_admin_scopes);
      if(o.extra_direct_announce!=null)adminDirectOn=!!o.extra_direct_announce;
      const ok=!!(o.ok||o.success||o.is_admin||o.admin);
      if(ok){
        setPref('adminUnlocked',true);
        adminFeedback('管理员模式已开启');
        closeModal();logx('管理员模式已开启','g');sfxTone('online');
        const n=$('updateNote');if(n)n.textContent='管理员模式已开启 · 点击「发文字」将开放全员 BB 广播发射口。';
      }else{
        adminFeedback('管理员密码错误');
        logx('管理员密码错误'+(o.reason?' ('+o.reason+')':'')+' · 管理员密码验证失败，请重新在设置中解锁','e');
        sfxTone('error');
      }
      refreshSetValues();break;}
    case 'admin_reassign_result':{
      adminReassignPending=false;
      const ok=!!(o.ok||o.success||o.status==='success');
      const from=o.from_id||'',to=o.to_id||'';
      if(ok){
        adminFeedback('改号成功'+(from&&to?' · '+from+' → '+to:''));
        logx('改号成功'+(from&&to?' · '+from+' → '+to:''),'g');sfxTone('sent');
        if(to&&from&&String(cfg.id)===String(from)){cfg.id=String(to);saveCfg();updateUI();}
      }else{
        adminFeedback('改号失败'+(o.reason?' ('+o.reason+')':''));
        logx('改号失败'+(o.reason?' ('+o.reason+')':''),'e');sfxTone('error');
      }
      break;}
    case 'admin_broadcast_sent':{
      broadcastPending=false;
      const seq=o.broadcast_seq||o.seq;
      if(seq!=null)lastBroadcastSeq=seq;
      adminFeedback('全员广播 #'+(seq==null?'':seq)+' 已发送');
      const un=$('updateNote');if(un)un.textContent='全员广播 #'+(seq==null?'':seq)+' 已发送';
      logx('全员广播 #'+(seq==null?'':seq)+' 发射全员 BB 广播 成功','g');sfxTone('sent');
      break;}
    case 'admin_broadcast_rejected':{
      broadcastPending=false;
      const r=o.reason||'';
      adminFeedback('广播发送失败 ('+r+')');
      const un=$('updateNote');if(un)un.textContent='广播发送失败 ('+r+')';
      logx('广播发送失败 ('+r+')','e');sfxTone('error');
      break;}
    case 'admin_rate_limited':
      adminAuthPending=false;broadcastPending=false;
      adminFeedback('管理员验证过于频繁，请稍后再试');
      logx('管理员验证过于频繁，请稍后再试','w');break;
    case 'admin_unauthorized':
      adminLock('管理员验证失效，请重新验证');break;
    case 'admin_password':
      if(o.password){S().adminPass=String(o.password);saveCfg();}
      logx('管理员口令已更新','g');break;
    case 'admin_direct_announce':case 'system_broadcast':{
      const from=o.from||'ADMIN',text=o.text||o.content||'';
      if(o.extra_direct_announce!=null||o.direct_announce!=null)adminDirectOn=!!(o.extra_direct_announce||o.direct_announce);
      if(o.direct_announce===true||o.direct_announce==='on')adminDirectOn=true;
      if(o.direct_announce===false||o.direct_announce==='off')adminDirectOn=false;
      refreshSetValues();
      const seq=o.broadcast_seq||o.seq||0;
      if(seq&&seq<=lastBroadcastSeq)break;
      if(seq)lastBroadcastSeq=seq;
      if(!text.length)break;
      const msg={id:o.msg_id||uuid(),peerId:'系统广播',text,timestamp:o.ts||Date.now(),
        isIncoming:true,isRead:false,channelId:'',isBroadcast:true,senderRegion:''};
      pagerMessages.unshift(msg);jsave(P.pager,pagerMessages);
      recordHistory('系统广播',false);
      logx('✉ 系统广播 · '+text.slice(0,40),'g');
      pagerAlert('ADMIN',text,true);updateUI();if(deckView==='bank')renderBank();refreshInboxLive();break;}
    case 'theme_assets':case 'theme_assets_result':
      if(typeof themeHandleFrame==='function')themeHandleFrame(t,o);
      break;
    default:devHandle(o);break;
  }
}
let rxWarned=false;
