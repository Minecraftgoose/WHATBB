"use strict";
let firstLoginPending=false,firstLoginPage='CHOICE',firstLoginTicket=null,
    firstLoginExpire=0,firstLoginTick=null;
const FL_QR_TTL=120000;

function flFrame(t,extra){return Object.assign(devFrame(t),{
  token:String(cfg.token||''),installation_key:String(cfg.installationKey||''),
  key:String(cfg.installationKey||''),device_name:String(navigator.platform||'Web')},extra||{});}

function flState(t){const e=$('flState');if(e)e.textContent=t;logx(t,'g');}
function flTimerStop(){if(firstLoginTick){clearInterval(firstLoginTick);firstLoginTick=null;}}

function flHead(){
  return '<div class="fl-head"><div class="fl-brand">'+ico('radiation')+'<b>WHAT BB</b></div>'+
    '<div class="fl-legend">UHF · FM · BB</div>'+
    '<div class="fl-mode">LINK&nbsp;&nbsp;SETUP</div><div class="fl-sn">BB-01</div></div>'+
    '<div class="fl-title"><span>首次开机</span><span>请选择 BB 号的使用方式</span></div>';
}
function flChoice(){
  return '<div class="fl-opts">'+
    '<button class="fl-opt act" id="flNew"><span class="fi">'+svgIco('plus')+'</span>'+
      '<span class="ft">获取新 BB 号</span><span class="fs">在本机使用独立号码</span></button>'+
    '<button class="fl-opt" id="flExisting"><span class="fi">'+svgIco('right')+'</span>'+
      '<span class="ft">登录已有 BB 号</span><span class="fs">作为副设备使用 · 由主设备扫码授权</span></button>'+
    '</div><div class="fl-note">请连接支持多端登录的服务器。作为副设备时，本机原号将保留，退出后自动恢复。</div>'+
    '<div class="fl-note">每个 BB 号最多绑定 '+DEV_MAX+' 台，离线设备仍占名额。</div>';
}
function flLink(){
  return '<div class="fl-back"><button class="bk ico" id="flBack" title="返回" aria-label="返回">'+svgIco('back')+'</button>'+
      '<span>由主设备扫码授权</span></div>'+
    '<div class="fl-qrbox" id="flQrBox"><div class="mstate" id="flQrText">正在连接…</div></div>'+
    '<div class="fl-code">核对码 <b id="flCode">------</b></div>'+
    '<div class="fl-exp" id="flExp">有效期 2 分钟</div>'+
    '<div class="fl-note">请用主设备扫码并核对数字 · 确认这是你的 BB 号</div>'+
    '<div class="mrow"><button class="mbtn" id="flQrRefresh">刷新二维码</button>'+
      '<button class="mbtn act" id="flConfirm" disabled>确认登录</button></div>'+
    '<div class="hr"></div><div class="mlabel">登录已有 BB 号</div>'+
    '<div class="mrow"><input class="minput" id="flId" inputmode="numeric" maxlength="6" placeholder="输入 6 位号码">'+
      '<button class="mbtn" id="flEntry">登录</button></div>';
}
function flRender(page){
  firstLoginPage=page||'CHOICE';
  const el=$('firstLogin');if(!el)return;
  el.innerHTML='<div class="fl-card">'+flHead()+'<div class="fl-body" id="flBody">'+
    (firstLoginPage==='LINK'?flLink():flChoice())+'</div><div class="mstate" id="flState"></div></div>';
  el.classList.add('open');
  if(firstLoginPage==='LINK'){
    $('flBack').onclick=()=>{flTimerStop();devClearWait('flqr');flRender('CHOICE');};
    $('flQrRefresh').onclick=flAskQr;
    $('flConfirm').onclick=flConfirm;
    $('flEntry').onclick=flEntry;
    $('flId').onkeydown=e=>{if(e.code==='Enter'){e.preventDefault();flEntry();}};
    flAskQr();
  }else{
    $('flNew').onclick=flGetNewId;
    $('flExisting').onclick=()=>flRender('LINK');
  }
}
function openFirstLogin(){
  firstLoginPending=true;
  flRender('CHOICE');
  flState(connected?'请选择 BB 号的使用方式':'正在连接…');
}
function firstLoginOnSocket(){
  if(!firstLoginPending)return;
  devClearWait('flqr');flState('请选择 BB 号的使用方式');
  if(firstLoginPage==='LINK')flAskQr();
}
function closeFirstLogin(){
  flTimerStop();devClearWait('flqr');
  const e=$('firstLogin');if(e)e.classList.remove('open');
}
function flGetNewId(){
  cfg.id=newLocalId();
  firstLoginDone(false);
}
function firstLoginDone(secondary){
  firstLoginPending=false;
  cfg.loginDone=true;
  cfg.freshInstall=!secondary;
  if(!cfg.id)cfg.id=newLocalId();
  saveCfg();flushRemote(true);
  closeFirstLogin();fillForm();updateUI();
  if(connected)send(registerMsg());
  logx(secondary?'登录已有 BB 号 '+cfg.id+' 成功':'已获取新 BB 号 '+cfg.id,'g');
  openPermDialog();
}
function flAskQr(){
  flTimerStop();
  const box=$('flQrBox');if(!box)return;
  box.innerHTML='<div class="mstate" id="flQrText">正在连接…</div>';
  const b=$('flConfirm');if(b)b.disabled=true;
  const c=$('flCode');if(c)c.textContent='------';
  const x=$('flExp');if(x)x.textContent='有效期 2 分钟';
  if(!connected){flState('正在连接… 请稍候');return;}
  send(flFrame('device_qr'));
  devWait('flqr','flQrText','正在连接…',DEV_WAIT_MS,'二维码已过期，请刷新');
}
function flExpiryTick(){
  const tick=()=>{
    const e=$('flExp');if(!e){flTimerStop();return;}
    const left=Math.max(0,firstLoginExpire-Date.now());
    const mm=String(Math.floor(left/60000)).padStart(2,'0'),ss=String(Math.floor(left%60000/1000)).padStart(2,'0');
    e.textContent='有效期 2 分钟 · '+mm+':'+ss+' 后失效';
    if(left<=0){flTimerStop();e.textContent='二维码已失效';
      const b=$('flConfirm');if(b)b.disabled=true;
      const q=$('flQrBox');if(q)q.innerHTML='<div class="mstate">二维码已失效</div>';
      flState('二维码已过期，请刷新');logx('二维码已失效','w');}
  };
  tick();firstLoginTick=setInterval(tick,1000);
}
function flQrShow(o){
  devClearWait('flqr');flTimerStop();
  const txt=String(o.qr||o.device_qr||o.qr_content||o.link||'');
  const code=String(o.confirm_code||o.code||'');
  firstLoginTicket={qr:txt,code,link_uid:String(o.link_uid||'')};
  const box=$('flQrBox');if(!box)return;
  if(!txt){box.innerHTML='<div class="mstate">二维码已过期，请刷新</div>';
    flState('服务端暂未下发登录二维码 · 点「刷新二维码」重试');return;}
  box.innerHTML='<div class="dev-qr"><canvas id="flQrCanvas"></canvas></div>'+
    '<div class="mstate">'+esc(txt.slice(0,80))+'</div>';
  if(!qrDraw($('flQrCanvas'),txt)){
    box.innerHTML='<div class="mstate">二维码内容过长，请刷新二维码重试</div>';return;}
  const c=$('flCode');if(c)c.textContent=code||'------';
  const v=Number(o.expires_in!=null?o.expires_in:o.ttl!=null?o.ttl:o.confirm_timeout_sec);
  let ms=v>0?(v<1000?v*1000:v):FL_QR_TTL;
  if(Number(o.expires_at)>0)ms=Math.max(1000,Number(o.expires_at)-Date.now());
  firstLoginExpire=Date.now()+Math.min(ms,FL_QR_TTL);
  flExpiryTick();
  const b=$('flConfirm');if(b)b.disabled=false;
  flState('请用主设备扫码并核对数字');
  logx('已获取登录二维码','g');
}
function flConfirm(){
  const t=firstLoginTicket;
  if(!t||!t.qr){flState('二维码已过期，请刷新');return;}
  if(!connected){flState('当前离线，无法提交授权');return;}
  send(flFrame('device_confirm',{key:String(cfg.installationKey||''),code:t.code,active:true}));
  flState('等待另一台设备确认登录…');
  devWait('flconfirm','flState','等待另一台设备确认登录…',DEV_WAIT_MS,
    '服务端暂未响应，请核对数字后重试');
}
function flEntry(){
  const id=String(($('flId')||{}).value||'').replace(/\D/g,'');
  if(id.length!==6){flState('请输入完整的 6 位数字号码');return;}
  if(!connected){flState('当前离线，无法登录已有 BB 号');return;}
  if(!S().homeId)S().homeId=String(cfg.id||'');
  send(flFrame('device_entry',{id}));
  flState('正在向服务器校验号码是否冲突...');
  devWait('flaction','flState','正在向服务器校验号码是否冲突...',DEV_WAIT_MS,
    '连接已断开，请重试');
}
function flJoined(o){
  devClearWait('flconfirm');devClearWait('flaction');
  const id=String(o.id||o.confirmed_id||'');
  if(o.link_uid)cfg.profileUid=String(o.link_uid);
  if(o.installation_key)cfg.installationKey=String(o.installation_key);
  if(o.token)cfg.token=String(o.token);
  if(!id){flState('服务端未返回 BB 号，请重试');return;}
  cfg.id=id;S().deviceLoggedIn=true;
  send(devFrame('device_link',{action:'accept',key:String(cfg.installationKey||'')}));
  firstLoginDone(true);
}
function firstLoginHandle(o){
  const t=o.type||'';
  switch(t){
    case 'device_qr':flQrShow(o);break;
    case 'device_joined':case 'device_entry':case 'id_confirmed_by_server':
      flJoined(o);break;
    case 'device_link':case 'device_confirm':
      if(o.active){devClearWait('flconfirm');flState('确认这是你的 BB 号 · 正在获取呼号…');}
      else flState(o.message||'等待另一台设备确认登录…');
      break;
    case 'device_review':flState('请核对两台设备上的数字');break;
    case 'device_error':
      devClearWait('flconfirm');devClearWait('flaction');devClearWait('flqr');flTimerStop();
      flState('设备操作失败 · '+(o.reason||o.message||'请稍后再试'));break;
    case 'device_state':case 'device_unlinked':case 'release_home':
    case 'cancel_release':case 'released_home':case 'home_released':break;
    default:break;
  }
}
