"use strict";
function waitVoices(){
  return new Promise(res=>{
    const vs=()=>speechSynthesis.getVoices();
    if(vs().length)return res(vs());
    let done=false;const fin=()=>{if(done)return;done=true;speechSynthesis.removeEventListener('voiceschanged',fin);res(vs());};
    speechSynthesis.addEventListener('voiceschanged',fin);
    setTimeout(fin,800);
  });
}
const WS_VOICE_PAT={
  'zh-CN-XiaoxiaoNeural':/Xiaoxiao.*Online \(Natural\)/i,
  'zh-CN-YunxiNeural':/Yunxi.*Online \(Natural\)/i,
  'zh-CN-XiaoyiNeural':/Xiaoyi.*Online \(Natural\)/i,
  'zh-CN-YunjianNeural':/Yunjian.*Online \(Natural\)/i,
  'zh-CN-YunxiaNeural':/Yunxia.*Online \(Natural\)/i,
  'zh-CN-liaoning-XiaobeiNeural':/Xiaobei.*Online \(Natural\)|Liaoning/i
};
async function webSpeechSpeak(text){
  if(!('speechSynthesis' in window))return false;
  const all=await waitVoices();
  const want=S().ttsVoice||'zh-CN-XiaoxiaoNeural';
  const pat=WS_VOICE_PAT[want];
  let v=pat?all.find(x=>/zh/i.test(x.lang)&&pat.test(x.name)):null;
  const exact=!!v;
  if(!v)v=all.find(x=>/zh/i.test(x.lang)&&/Online \(Natural\)|Natural/i.test(x.name))
     ||all.find(x=>/zh-CN/i.test(x.lang));
  if(!v)return false;
  speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(text);
  try{u.voice=v;}catch(e){}
  u.lang=v.lang||'zh-CN';u.rate=.9;u.pitch=1;
  u.onerror=e=>logx('浏览器语音播报失败 · '+(e.error||''),'w');
  speechSynthesis.speak(u);
  logx((exact?'已回退浏览器语音 · ':'当前音色无浏览器在线版 · 已用 ')+v.name,'g');
  return true;
}
async function speakChannel(id,name,force){
  if(!force&&!S().voiceBroadcast)return;
  ttsStop();try{speechSynthesis&&speechSynthesis.cancel();}catch(e){}
  const text='频道 '+String(id).split('').join(' ')+(name?'，'+name:'');
  ttsBlocked=false;ttsPending=null;
  if(await edgeSpeak(text))return;
  if(await webSpeechSpeak(text))return;
  if(ttsBlocked){ttsPending=text;logx('播报已挂起 · 点击页面任意处后重试','w');return;}
  logx('无法播报，请在系统文字转语音设置中安装离线语音包','w');
}

function askNotify(){
  if(!('Notification' in window)){logx('当前浏览器不支持通知','w');return;}
  if(Notification.permission==='default')Notification.requestPermission().then(p=>{
    if(p==='granted')logx('WHAT BB 寻呼机来信提醒 · 已开启','g');
    else if(p==='denied')logx('请在浏览器设置中允许通知','w');
  });
  else if(Notification.permission==='denied')logx('请在浏览器设置中允许通知','w');
  else logx('WHAT BB 寻呼机来信提醒 · 已开启','g');
}
function browserNotify(body){
  if(!S().browserNotify||!('Notification' in window)||Notification.permission!=='granted')return;
  try{
    const n=new Notification('WHAT BB 寻呼机来信提醒',
      {body,icon:'/favicon.png',tag:'whatbb-pager',silent:true});
    n.onclick=()=>{window.focus();try{openInbox();}catch(e){}n.close();};
  }catch(e){}
}
function pagerAlert(from,text,isBc){
  if(state!=='IDLE'||cfg.power==='off'||cfg.mode==='mute')return;
  if(S().pagerSound){
    if(S().themePagerSfx&&typeof themePlayPagerSound==='function'&&themePlayPagerSound()){}
    else sfxTone(S().themePagerSfx?'pagerTheme':'pager');
  }
  browserNotify(isBc?'✉ 系统广播 · '+text.slice(0,80):'✉ BB 传呼 · 来自 '+from+'：'+text.slice(0,80));
}
buildSetGroups();buildSetPages();

function openDrawer(){drawerOpen=true;$('drawer').classList.add('open');$('mask').classList.add('open');
  showSetPage('HOME');fillForm();}
function closeDrawer(){drawerOpen=false;$('drawer').classList.remove('open');$('mask').classList.remove('open');}
function refreshSuggestedBtn(){const b=$('btnUseSuggested');
  if(!b)return;b.style.display=pendingSuggestedId?'block':'none';
  b.textContent='采用服务端建议号 '+pendingSuggestedId;}
function fillForm(){
  const set=(id,v)=>{const e=$(id);if(e)e.value=v==null?'':v;};
  set('cfgUrl',cfg.url);set('cfgId',cfg.id);set('cfgToken',cfg.token);set('cfgKey',cfg.accessKey);
  set('setStatusTag',S().statusTag||'');
  const a=$('cfgAuto');if(a)a.checked=!!cfg.auto;
  document.querySelectorAll('[data-set]').forEach(e=>e.checked=!!S()[e.dataset.set]);
  syncSegUI();
  refreshSuggestedBtn();refreshSetValues();
}
function readForm(){
  const g=id=>{const e=$(id);return e?e.value.trim():null;};
  const u=g('cfgUrl'),i=g('cfgId'),t=g('cfgToken'),k=g('cfgKey'),st=g('setStatusTag');
  if(u!==null)cfg.url=u||defaults.url;
  if(i!==null&&i)cfg.id=i;
  if(t!==null&&t)cfg.token=t;
  if(k!==null)cfg.accessKey=k;
  if(st!==null)S().statusTag=st;
  const a=$('cfgAuto');if(a)cfg.auto=a.checked;
  saveCfg();
}
function commitSet(){
  const before=[S().statusTag,S().gender,S().showRegion].join('|');
  readForm();flushRemote(true);fillForm();updateUI();applySetVisual();
  if(connected&&before!==[S().statusTag,S().gender,S().showRegion].join('|')){
    send(profileMsg());logx('我的资料已同步 · '+([S().statusTag||'未设状态',S().gender,
      S().showRegion?'展示归属地':'不展示归属地'].join(' / ')),'g');}
}
$('btnSettings').onclick=openDrawer;
$('btnSetBack').onclick=()=>{if(setPageNow==='HOME')closeDrawer();else showSetPage('HOME');};
$('btnSetMore').onclick=()=>{setMore=!setMore;refreshSetValues();};
document.addEventListener('change',e=>{
  const el=e.target;
  if(el.dataset&&el.dataset.set){setPref(el.dataset.set,el.checked);return;}
  if(['cfgUrl','cfgId','cfgToken','cfgKey','setStatusTag','cfgAuto'].includes(el.id))commitSet();
});
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-seg]');if(!b)return;
  setPref(b.dataset.seg,b.dataset.v);
});
$('btnUseSuggested').onclick=()=>{
  if(!pendingSuggestedId)return;
  cfg.id=pendingSuggestedId;pendingSuggestedId='';refreshSuggestedBtn();
  saveCfg();flushRemote(true);fillForm();updateUI();
  logx('本机号已改为 '+cfg.id+' · 正在以新号重新注册','w');
  if(connected)forceReconnect();
};
$('btnSave').onclick=()=>{
  const oldId=cfg.id;
  commitSet();logx('设置已保存','g');
  if(cfg.id!==oldId){
    logx('本机号已改为 '+cfg.id+' · 正在以新号重新注册','w');
    if(connected)forceReconnect();
  }
};
$('btnDeviceManage').onclick=()=>{closeDrawer();devOpen();};
$('btnConn').onclick=()=>{readForm();manualClose=false;if(ws){try{ws.close();}catch(e){}}
  ws=null;connected=false;connect();};
$('btnDisc').onclick=disconnect;
$('btnQuit').onclick=async()=>{
  try{await fetch('/__bye');}catch(e){}
  logx('服务已停止 · 可关闭此页面','w');
  $('modeNote').textContent='服务已停止，关闭标签页即可；重新双击 exe 可再次启动。';
};
$('btnTryTone').onclick=sfxPreview;
$('btnTryBroadcast').onclick=()=>{if(state!=='IDLE'){logx('请在待机且空闲时试听','w');return;}
  speakChannel(targetInfo().value||'1234','',true);logx('试听播报 · '+TTS_NAME(S().ttsVoice),'g');};
$('btnAskNotify').onclick=askNotify;
$('btnMic').onclick=async()=>{
  try{const s=await navigator.mediaDevices.getUserMedia({audio:true});
    s.getTracks().forEach(t=>t.stop());logx('麦克风已授权','g');$('btnMic').textContent='麦克风已授权';}
  catch(e){logx('授权麦克风失败','e');}
};

$('btnClearStatus').onclick=()=>setPref('statusTag','');
$('btnAdminVerify').onclick=adminVerify;
$('btnAdminExit').onclick=()=>{
  adminAuthPending=false;adminReassignPending=false;broadcastPending=false;
  setPref('adminUnlocked',false);logx('已退出管理员模式','g');refreshSetValues();};
$('btnAdminChange').onclick=()=>{
  if(!S().adminUnlocked){logx('请先在设置页验证管理员身份','w');return;}
  openAdminReassign();};
$('btnAdminDirect').onclick=()=>{
  if(!S().adminUnlocked){logx('请先在设置页验证管理员身份','w');return;}
  closeDrawer();openCompose('','announce');};
$('btnFunOpen').onclick=()=>{
  const s=S().funSlot;
  if(s==='RETRO_TV'){if(camOpen)closeCamera();openTV();}
  else{if(tvOpen)closeTV();openCamera();}
  logx('打开 · '+(FUN_NAME[s]||''),'g');};
$('fnFun').onclick=()=>{if(!funLongFired)$('btnFunOpen').click();};
let funLongTimer=null,funLongFired=false;
const funRotate=()=>{
  const i=FUN_SLOTS.findIndex(x=>x[0]===S().funSlot);
  setPref('funSlot',FUN_SLOTS[(i+1)%FUN_SLOTS.length][0]);
  logx('切换右侧复古娱乐模块 · '+FUN_NAME[S().funSlot],'g');};
$('fnFun').addEventListener('pointerdown',()=>{
  funLongFired=false;clearTimeout(funLongTimer);
  funLongTimer=setTimeout(()=>{funLongFired=true;funRotate();},600);});
['pointerup','pointerleave','pointercancel'].forEach(n=>
  $('fnFun').addEventListener(n,()=>{clearTimeout(funLongTimer);
    setTimeout(()=>{funLongFired=false;},0);}));
$('fnFun').addEventListener('contextmenu',e=>{
  e.preventDefault();funLongFired=true;clearTimeout(funLongTimer);funRotate();});
$('btnTryBroadcast2').onclick=()=>$('btnTryBroadcast').click();
$('btnKeyDetect').onclick=openKeyDetect;
$('btnKeyBind').onclick=()=>{if(!S().hwKeys){logx('请先启用实体按键并绑定 PTT。','w');return;}openKeyBind();};
$('btnKeyConfirm').onclick=confirmKeyBind;
$('btnKeyRedetect').onclick=()=>{if(keyWaiting||keyPending)openKeyBind();else logx('等待按键…','w');};
$('btnKeyUnbind').onclick=()=>{
  S().keyMap=Object.assign({},S().keyMap||{});delete S().keyMap[keyBindSlot];
  setPref('keyMap',S().keyMap);renderKeyMap();refreshSetValues();
  logx('解除当前绑定 · '+KEY_NAME[keyBindSlot],'g');};
$('btnKeyReset').onclick=resetKeyMap;
$('btnOfficialSite').onclick=()=>{
  try{const w=window.open('https://whatbb.live/','_blank');
    if(!w)logx('无法打开网页，请在浏览器中访问','w');}
  catch(e){logx('无法打开网页，请在浏览器中访问','w');}
};
$('btnFmTimerOn').onclick=fmTimerStart;
$('btnFmTimerOff').onclick=fmTimerCancel;
$('btnFmTimerSave').onclick=()=>{
  if(S().fmTimer&&S().fmTimer.on)fmTimerStart();
  else{saveCfg();flushRemote(true);logx('保存修改 · 定时','g');}
};
$('btnFmMinus').onclick=()=>setPref('fmTimerMin',Math.max(1,(Number(S().fmTimerMin)||30)-5));
$('btnFmPlus').onclick=()=>setPref('fmTimerMin',Math.min(240,(Number(S().fmTimerMin)||30)+5));
fmTimerApply();refreshSetValues();

let pendingUpdate=null;
$('btnUpdate').onclick=async()=>{
  const n=$('updateNote'),b=$('btnUpdate');b.disabled=true;
  try{
    if(pendingUpdate){
      n.textContent='正在下载并安装新版本...';
      const r=await fetch('/api/update/apply',{method:'POST'});
      const j=await r.json();
      n.textContent=j.message||'更新失败';
      if(j.ok){pendingUpdate=null;b.textContent='检查更新';logx(j.message,'g');}
      b.disabled=false;return;
    }
    n.textContent='正在检查最新版本...';
    const r=await fetch('/api/update',{cache:'no-store'});
    const j=await r.json();
    n.textContent=j.message||'检查更新失败';
    if(j.current)n.textContent+=' · 本机 v'+j.current;
    if(j.hasUpdate){pendingUpdate=j.latest;b.textContent='立即更新';
      n.textContent='发现新版本 v'+j.latest+'，可直接在应用内更新';
      logx('发现新版本 v'+j.latest+' · '+j.asset,'w');}
    else{pendingUpdate=null;b.textContent='检查更新';
      if(!j.dev)n.textContent='当前已是最新版本'+(j.current?' · 本机 v'+j.current:'');}
  }catch(e){n.textContent='检查更新失败，请检查网络后重试';}
  b.disabled=false;
};
$('pwr').onclick=e=>{const l=e.target.closest('.lbl');if(l){sfxTone('key');setPower(l.dataset.v);}};
let ttsUnlocked=false;
function warmAudio(){
  if(ttsUnlocked)return;ttsUnlocked=true;
  try{const a=new Audio('data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==');
    a.volume=0;a.play().catch(()=>{});}catch(e){}
}
document.addEventListener('pointerdown',e=>{
  if(e.target.closest('.fn,.seg,.key,.mbtn,.bank-tabs button'))sfxTone('key');
  initAudio().catch(()=>{});
  warmAudio();unlockTTS();
});

setInterval(()=>{const d=new Date();
  $('stClock').textContent=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
  if(connected){send({type:'ping',ts:String(Date.now())});if(Date.now()-lastPong>45000)forceReconnect();}
},15000);
setInterval(()=>{if(connected){send({type:'query_plaza'});
  if(contacts.length)send({type:'query_status',ids:contacts.map(c=>c.id)});}},60000);

function fitKeys(){
  const a=$('deckArea');if(!a)return;
  const r=a.getBoundingClientRect();
  const kg=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kg'))||14;
  const byW=(r.width-4*kg)/3,byH=(r.height-5*kg)/4;
  const ks=Math.max(24,Math.floor(Math.min(byW,byH)));
  document.documentElement.style.setProperty('--ks',ks+'px');
}
window.addEventListener('resize',()=>requestAnimationFrame(fitKeys));
window.addEventListener('orientationchange',()=>requestAnimationFrame(fitKeys));
(function viewportFit(){
  const apply=()=>{
    const vv=window.visualViewport;
    const h=vv?vv.height:window.innerHeight;
    document.documentElement.style.setProperty('--vvh',h+'px');
  };
  apply();
  window.addEventListener('resize',apply);
  if(window.visualViewport){window.visualViewport.addEventListener('resize',apply);
    window.visualViewport.addEventListener('scroll',apply);}
})();

async function boot(){
  const hadConfig=await pullRemote();
  if(!cfg.token)cfg.token=rnd(8);
  if(!cfg.installationKey)cfg.installationKey=rnd(8);
  if(!cfg.loginDone){
    cfg.id='';cfg.freshInstall=true;firstLoginPending=true;
  }else if(!cfg.id)cfg.id=newLocalId();
  mode=cfg.dialMode==='channel'?'channel':'direct';
  buffer=String(cfg.target||'');
  if(mode==='channel'&&!/^\d{4,5}$/.test(buffer))buffer='';
  if(mode==='direct'&&buffer.length>6)buffer=buffer.slice(0,6);
  if(buffer!==cfg.target){cfg.target=buffer;saveCfg();}
  (function clock(){const d=new Date();
    $('stClock').textContent=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');})();
  syncChannel();camLoadState();fillForm();updateUI();fitKeys();
  if(typeof initThemes==='function')initThemes();
  applySetVisual();logx('准备就绪 · 输入6位号按住即讲');loadRadio();loadTV();
  const qs=new URLSearchParams(location.search);
  if(qs.get('auto')==='1'){
    const port=qs.get('ws')||'8767';
    cfg.url='ws://'+(location.hostname||'127.0.0.1')+':'+port+'/whatbb/ws';
    cfg.auto=true;cfg.power='on';cfg.mode='on';
    if(!cfg.target&&mode==='direct'){cfg.target='654321';buffer='654321';}
    saveCfg();fillForm();
    $('pwr').dataset.p='on';[...$('pwr').querySelectorAll('.lbl')].forEach(e=>e.classList.toggle('act',e.dataset.v==='on'));
    updateUI();setTimeout(connect,120);
  }
  if(!hadConfig||firstLoginPending)flushRemote(true);
  iconizeStatic();
  if(firstLoginPending)openFirstLogin();
  else openPermDialog();
  startKeepAlive();
}
boot();
