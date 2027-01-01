"use strict";
let deviceList=[],deviceQrTicket=null,deviceReview=null,deviceCountdown=0,deviceTimers={};
let DEV_WAIT_MS=8000,devQrExpire=0,devQrTick=null;
const DEV_MAX=3,DEV_COOL_DAYS=7,DEV_COOLDOWN_DAYS=90,DEV_QR_TTL=120000;

function devHomeId(){return String(S().homeId||'');}
function devLoggedIn(){return !!S().deviceLoggedIn;}
function devReleaseAt(){return Number(S().releaseAt)||0;}
function devNextReleaseAt(){return Number(S().nextReleaseAt)||0;}
function devPendingRelease(){const t=devReleaseAt();return !!t&&t>Date.now();}
function devRestDays(t){return Math.max(0,Math.ceil((t-Date.now())/86400000));}
function devShort(tok){const s=String(tok||'');return s.length>10?s.slice(0,6)+'…'+s.slice(-4):(s||'—');}

function devFrame(t,extra){return Object.assign({type:t,id:String(cfg.id||''),
  token:String(cfg.token||''),device_token:String(cfg.token||''),
  device_name:String(navigator.platform||'Web'),
  key:String(cfg.installationKey||''),installation_key:String(cfg.installationKey||'')},extra||{});}
function devSendState(){if(!connected){logx('当前离线，无法获取已绑定设备','w');return false;}
  return send(devFrame('device_state'));}
function devSyncNote(t){const e=$('dvSync');if(e)e.textContent=t;}
function devClearWait(k){if(deviceTimers[k]){clearTimeout(deviceTimers[k]);clearInterval(deviceTimers[k]);delete deviceTimers[k];}}
function devClearAllWait(){for(const k in deviceTimers)devClearWait(k);}
function devWait(k,sel,text,ms,fallback,onTimeout){
  devClearWait(k);const el=$(sel);if(el)el.textContent=text;
  deviceTimers[k]=setTimeout(()=>{
    delete deviceTimers[k];const e=$(sel);
    if(e&&e.textContent===text)e.textContent=fallback;
    if(onTimeout)onTimeout();
    logx(fallback,'w');
  },ms);
}

function devReleaseLine(){
  if(devPendingRelease())return '原号释放申请中 · 冷静期还剩 '+devRestDays(devReleaseAt())+' 天，期间可随时撤销';
  const n=devNextReleaseAt();
  if(n>Date.now())return '本机每 90 天只能释放一次 · 还需 '+devRestDays(n)+' 天可再次申请';
  return devLoggedIn()?'副设备原有号码自动保留，退出登录后即可恢复':'本机没有独立号码可申请释放';
}

function devOpen(){
  devClearAllWait();if(devQrTick){clearInterval(devQrTick);devQrTick=null;}
  const mine=devLoggedIn(),rel=devPendingRelease(),canRel=devNextReleaseAt()<=Date.now();
  const h='<h2>登录设备管理 <button class="x ico" id="dvClose" title="返回" aria-label="返回">'+svgIco('back')+'</button></h2>'+
    '<div class="sub">DEVICE ACCESS   /   最多绑定 '+DEV_MAX+' 台设备</div>'+
    '<div class="mstate" id="dvCount">已绑定 '+(deviceList.length||0)+' 台设备。<span id="dvSync"> · 正在向服务器获取设备列表...</span></div>'+
    '<div class="dev-list" id="dvList"></div>'+
    '<div class="mrow"><button class="mbtn" id="dvQr">显示二维码，登录其他 BB 号</button>'+
      '<button class="mbtn act" id="dvScan">扫一扫，授权其他设备</button></div>'+
    '<div class="mrow"><button class="mbtn" id="dvQrRefresh">刷新二维码</button>'+
      '<button class="mbtn" id="dvRefresh">刷新设备列表</button></div>'+
    '<div class="mstate" id="dvQrBox"></div>'+
    '<div class="mstate" id="dvState"></div>'+
    '<div class="hr"></div>'+
    '<div class="mlabel">登录已有 BB 号</div>'+
    '<div class="mrow"><input class="minput" id="dvId" inputmode="numeric" maxlength="6" placeholder="输入 6 位号码">'+
      '<button class="mbtn" id="dvLogin">登录</button></div>'+
    (mine?'<div class="mrow"><button class="mbtn" id="dvResume">退出登录 · 恢复原号 '+esc(devHomeId())+'</button></div>':'')+
    '<div class="hr"></div>'+
    '<div class="mlabel">让闲置的号码重新回到频道</div>'+
    '<div class="mstate" id="dvRelLine">'+esc(devReleaseLine())+'</div>'+
    '<div class="mrow">'+
      (rel?'<button class="mbtn" id="dvCancelRel">撤销申请</button>'
        :'<button class="mbtn'+(mine&&canRel?' act':'')+'" id="dvRelease"'+((mine&&canRel)?'':' disabled')+'>申请释放原号</button>')+
      '<button class="mbtn" id="dvClose2">关闭</button></div>'+
    '<div class="mstate">号码正式释放后将无法恢复，原号的主题权益和本地记录不会转移，请谨慎操作。</div>'+
    '<div class="mstate">多台设备同时在线时均可实时接收 BB 消息；每台设备独立保存历史消息和已读状态，副设备离线期间的消息不会在上线后自动补发。</div>';
  openModal(h,true);
  devRenderList();
  $('dvClose').onclick=$('dvClose2').onclick=closeModal;
  const askQr=()=>{
    if(!connected){devState('当前离线，无法获取登录二维码');return;}
    $('dvQrBox').innerHTML='<span class="mstate" id="dvQrText">正在获取二维码...</span>';
    send(devFrame('device_qr'));
    devWait('qr','dvQrText','正在获取二维码...',DEV_WAIT_MS,
      '服务端暂未响应二维码请求，请点「刷新二维码」重试');
  };
  $('dvQr').onclick=askQr;
  $('dvQrRefresh').onclick=askQr;
  $('dvScan').onclick=devOpenScan;
  const refresh=()=>{
    devClearWait('state');
    devSyncNote(' · 正在向服务器获取设备列表...');
    if(devSendState()===false){devSyncNote(' · 离线，显示本地记录');return;}
    devWait('state','dvSync',' · 正在向服务器获取设备列表...',DEV_WAIT_MS,
      ' · 服务端暂未返回，点「重新检查」重试',null);
  };
  $('dvRefresh').onclick=refresh;
  $('dvLogin').onclick=()=>{
    const id=$('dvId').value.replace(/\D/g,'');
    if(id.length!==6){devState('请输入完整的 6 位号码');return;}
    if(!connected){devState('当前离线，无法登录已有 BB 号');return;}
    if(!devHomeId()){S().homeId=String(cfg.id||'');}
    send(devFrame('device_entry',{id}));
    devWait('action','dvState','正在向服务器提交登录 ...',DEV_WAIT_MS,'服务端暂未响应登录请求，请稍后重试');
  };
  const r=$('dvResume');if(r)r.onclick=()=>{
    send(devFrame('device_resume'));
    devWait('action','dvState','正在恢复副设备原号 ...',DEV_WAIT_MS,'服务端暂未响应，请稍后重试');
  };
  const rel2=$('dvRelease');if(rel2)rel2.onclick=()=>{
    if(!connected){devState('当前离线，无法申请释放');return;}
    send(devFrame('release_home'));
    devWait('action','dvState','正在向服务器提交释放申请 ...',DEV_WAIT_MS,'服务端暂未响应释放申请，请稍后重试');
  };
  const cr=$('dvCancelRel');if(cr)cr.onclick=()=>{
    send(devFrame('cancel_release'));
    devWait('action','dvState','正在撤销释放申请 ...',DEV_WAIT_MS,'服务端暂未响应，请稍后重试');
  };
  refresh();
  clearInterval(deviceCountdown);
  deviceCountdown=setInterval(()=>{if(!$('dvRelLine')){clearInterval(deviceCountdown);return;}
    $('dvRelLine').textContent=devReleaseLine();},30000);
}
function devState(t){const e=$('dvState')||$('dvRelLine');if(e)e.textContent=t;logx(t,'g');}
function devRenderList(){
  const box=$('dvList');if(!box)return;
  const cnt=$('dvCount');
  if(cnt){const keep=$('dvSync')?$('dvSync').textContent:'';
    cnt.innerHTML=iconize(esc('已绑定 '+deviceList.length+' 台设备。'))+'<span id="dvSync"></span>';
    devSyncNote(keep);}
  box.innerHTML=deviceList.length?deviceList.map((d,i)=>{
    const name=esc(d.device_name||d.name||'未命名设备'),tok=esc(devShort(d.device_token||d.token));
    const self=d.is_self||d.self||d.device_token===cfg.token;
    return '<div class="dev-row"><div class="tx"><span class="nm">'+name+(self?' · 本设备':'')+'</span>'+
      '<span class="sb">'+tok+' · '+(d.status||'online')+'</span></div>'+
      (self?'':'<button class="bk ico" data-rm="'+i+'" title="移除" aria-label="移除">'+svgIco('trash')+'</button>')+'</div>';
  }).join(''):'<div class="mstate">暂无已绑定设备记录 · 服务端下发后显示，或点「重新检查」重试</div>';
  [...box.querySelectorAll('[data-rm]')].forEach(b=>b.onclick=()=>{
    const d=deviceList[+b.dataset.rm];if(!d)return;
    if(!connected){devState('当前离线，无法移除设备');return;}
    send(devFrame('device_unlinked',{device_token:d.device_token||d.token||''}));
    devWait('action','dvState','正在向服务器提交移除设备 ...',DEV_WAIT_MS,'服务端暂未响应移除请求，请稍后重试');
  });
}
function devOpenScan(){
  const h='<h2>扫一扫，授权其他设备 <button class="x ico" id="dsClose" title="取消" aria-label="取消">'+svgIco('close')+'</button></h2>'+
    '<div class="sub">DEVICE LINK   /   请核对两台设备上的数字</div>'+
    '<div class="mstate">在副设备上显示登录二维码，主设备核对数字后双方确认即可。Web 端无摄像头扫码时用核对数字代替。</div>'+
    '<div class="mlabel">对方设备显示的确认数字</div>'+
    '<input class="minput" id="dsCode" inputmode="numeric" maxlength="8" placeholder="输入核对数字">'+
    '<div class="mstate" id="dsState">等待确认 ...</div>'+
    '<div class="mrow"><button class="mbtn act" id="dsConfirm">确认授权</button>'+
      '<button class="mbtn" id="dsCancel">取消</button></div>';
  openModal(h,true);
  $('dsClose').onclick=$('dsCancel').onclick=closeModal;
  $('dsConfirm').onclick=()=>{
    const c=$('dsCode').value.replace(/\D/g,'');
    if(!c){$('dsState').textContent='请先输入对方设备上显示的数字';return;}
    if(!connected){$('dsState').textContent='当前离线，无法提交授权';return;}
    send(devFrame('device_confirm',{confirm_code:c}));
    devWait('confirm','dsState','已提交，等待另一台设备确认 ...',DEV_WAIT_MS,'服务端暂未响应，请核对数字后重试');
  };
}
function devReviewShow(o){
  deviceReview=o;
  const code=o.confirm_code||o.code||'',name=esc(o.device_name||o.name||'其他设备');
  const h='<h2>设备授权确认 <button class="x ico" id="drClose" title="取消" aria-label="取消">'+svgIco('close')+'</button></h2>'+
    '<div class="sub">DEVICE REVIEW   /   请核对两台设备上的数字</div>'+
    '<div class="mstate">'+name+' 请求绑定当前 BB 号</div>'+
    '<div class="dev-code">'+esc(String(code))+'</div>'+
    '<div class="mstate" id="drTimer">请核对两台设备上的数字一致后再确认；超时未确认将自动取消。</div>'+
    '<div class="mrow"><button class="mbtn act" id="drYes">确认绑定</button>'+
      '<button class="mbtn" id="drNo">拒绝</button></div>';
  openModal(h,true);
  const sec=Math.max(5,Number(o.confirm_timeout_sec)||60);let left=sec;
  const tick=()=>{const e=$('drTimer');if(!e){devClearWait('review');return;}
    e.textContent='请核对两台设备上的数字一致后再确认 · '+left+' 秒后自动取消';
    if(left--<=0){devClearWait('review');closeModal();send(devFrame('device_confirm',{confirm:false,confirm_code:code}));
      logx('已超时 · 超时未确认将自动取消','w');}};
  tick();deviceTimers.review=setInterval(tick,1000);
  $('drClose').onclick=$('drNo').onclick=()=>{devClearWait('review');
    send(devFrame('device_confirm',{confirm:false,confirm_code:code}));closeModal();};
  $('drYes').onclick=()=>{devClearWait('review');
    send(devFrame('device_confirm',{confirm:true,confirm_code:code}));closeModal();
    logx('已确认设备绑定','g');devSendState();};
}

function devQrTtl(o){
  const v=Number(o.expires_in!=null?o.expires_in:o.ttl!=null?o.ttl:o.confirm_timeout_sec);
  let ms=v>0?(v<1000?v*1000:v):DEV_QR_TTL;
  if(Number(o.expires_at)>0)ms=Math.max(1000,Number(o.expires_at)-Date.now());
  return Math.min(ms,DEV_QR_TTL);
}
function devQrCountdown(){
  if(devQrTick){clearInterval(devQrTick);devQrTick=null;}
  const tick=()=>{
    const e=$('dvQrExp');if(!e){clearInterval(devQrTick);devQrTick=null;return;}
    const left=Math.max(0,devQrExpire-Date.now());
    const mm=String(Math.floor(left/60000)).padStart(2,'0'),ss=String(Math.floor(left%60000/1000)).padStart(2,'0');
    e.textContent='有效期 2 分钟 · '+mm+':'+ss+' 后失效';
    if(left<=0){clearInterval(devQrTick);devQrTick=null;e.textContent='二维码已失效';
      const b=$('dvQrConfirm');if(b)b.disabled=true;
      logx('二维码已失效','w');}
  };
  tick();devQrTick=setInterval(tick,1000);
}
function devQrRender(o){
  deviceQrTicket=o;
  const txt=String(o.qr||o.device_qr||o.qr_content||o.link||'');
  const code=String(o.confirm_code||o.code||'');
  const box=$('dvQrBox');if(!box)return;
  if(!txt){
    box.innerHTML='<div class="mstate" id="dvQrText">二维码已过期，请刷新</div>'+
      '<div class="mstate">服务端暂未下发登录二维码 · 点「刷新二维码」重试</div>';
    logx('二维码已过期，请刷新','w');return;
  }
  box.innerHTML='<div class="dev-qr"><canvas id="dvQrCanvas"></canvas></div>'+
    '<div class="mstate">'+esc(txt.slice(0,80))+'</div>'+
    (code?'<div class="mstate">核对码 · '+esc(code)+'</div>':'')+
    '<div class="mstate" id="dvQrExp">有效期 2 分钟</div>'+
    '<div class="mstate">请用主设备扫码并核对数字</div>';
  if(!qrDraw($('dvQrCanvas'),txt)){
    box.innerHTML='<div class="mstate">二维码内容过长，请刷新二维码重试</div>';return;
  }
  devQrExpire=Date.now()+devQrTtl(o);devQrCountdown();
  const b=$('dvQrConfirm');if(b)b.disabled=false;
  logx('已获取登录二维码','g');
}

function devHandle(o){
  if(firstLoginPending){firstLoginHandle(o);return;}
  const t=o.type||'';
  switch(t){
    case 'device_state':
      devClearWait('state');devClearWait('action');
      deviceList=Array.isArray(o.devices)?o.devices:[];
      if(o.device_token&&cfg.token!==o.device_token){cfg.token=String(o.device_token);saveCfg();}
      if(o.can_release!=null&&o.next_release_at)S().nextReleaseAt=Number(o.next_release_at)||0;
      if(o.release_at!=null){S().releaseAt=Number(o.release_at)||0;saveCfg();}
      devSyncNote(' · 已同步');
      devRenderList();devState('设备列表已同步');
      if($('dvRelLine'))$('dvRelLine').textContent=devReleaseLine();break;
    case 'device_qr':{
      devClearWait('qr');devQrRender(o);break;}
    case 'device_review':devClearWait('confirm');devReviewShow(o);break;
    case 'device_joined':case 'device_link':case 'device_confirm':
      devClearWait('confirm');devClearWait('action');devClearWait('review');
      logx(o.message||'设备授权已确认','g');devState(o.message||'设备授权已确认');devSendState();break;
    case 'device_unlinked':
      devClearWait('action');logx(o.message||'已移除已绑定设备','g');
      devState(o.message||'已移除已绑定设备');devSendState();break;
    case 'device_error':
      devClearWait('action');devClearWait('qr');devClearWait('state');
      if(devQrTick){clearInterval(devQrTick);devQrTick=null;}
      logx('设备操作失败 · '+(o.reason||o.message||'请稍后再试'),'e');
      devState('设备操作失败 · '+(o.reason||o.message||''));devSyncNote(' · 服务端返回错误');break;
    case 'device_entry':case 'id_confirmed_by_server':{
      const id=String(o.id||o.confirmed_id||'');
      if(id){if(!devHomeId())S().homeId=String(cfg.id||'');
        cfg.id=id;S().deviceLoggedIn=true;saveCfg();fillForm();updateUI();}
      logx('登录已有 BB 号 '+(id||'')+' 成功','g');devSendState();
      if($('dvClose'))devOpen();break;}
    case 'device_resume':{
      const home=devHomeId();
      if(home){cfg.id=home;S().deviceLoggedIn=false;saveCfg();fillForm();updateUI();}
      logx('已退出登录，恢复原号 '+(home||''),'g');if($('dvClose'))devOpen();break;}
    case 'release_home':case 'released_home':{
      const at=Number(o.release_at)||Date.now()+DEV_COOL_DAYS*86400000;
      S().releaseAt=at;saveCfg();
      logx('原号释放申请已提交 · 冷静期 7 天，期间可随时撤销','g');
      if($('dvClose'))devOpen();break;}
    case 'cancel_release':case 'home_released':{
      S().releaseAt=0;
      if(t==='home_released')S().nextReleaseAt=Date.now()+DEV_COOLDOWN_DAYS*86400000;
      saveCfg();
      logx(t==='cancel_release'?'已撤销原号释放申请，退出登录或被移除将自动恢复原号':'原号已正式释放，90 天内不能再次申请','g');
      if($('dvClose'))devOpen();break;}
    default:break;
  }
}

/* --- QR Code: byte mode, ECC-L, version 1..10 --- */
function devN3(a){return !a[1]&&a[4]&&!a[5]&&a[6]&&!a[9]&&
  ((a[0]&&a[2]&&a[3]&&!a[7]&&!a[8]&&!a[10])||
   (!a[0]&&!a[2]&&!a[3]&&a[7]&&a[8]&&a[10]));}
const QR_EC=[-1,7,10,15,20,26,18,20,24,30,18];
const QR_BL=[-1,1,1,1,1,1,2,2,2,2,4];
function qrMul(x,y){let z=0;for(let i=7;i>=0;i--){z=(z<<1)^(((z>>>7)&1)*0x11d);z^=((y>>>i)&1)*x;}return z&0xff;}
function qrDivisor(deg){const r=new Array(deg).fill(0);r[deg-1]=1;let root=1;
  for(let i=0;i<deg;i++){for(let j=0;j<deg;j++){r[j]=qrMul(r[j],root);if(j+1<deg)r[j]^=r[j+1];}root=qrMul(root,2);}
  return r;}
function qrRemainder(data,div){const res=new Array(div.length).fill(0);
  for(const b of data){const f=b^res.shift();res.push(0);
    for(let i=0;i<div.length;i++)res[i]^=qrMul(div[i],f);}
  return res;}
function qrRaw(ver){let r=(16*ver+128)*ver+64;
  if(ver>=2){const n=Math.floor(ver/7)+2;r-=(25*n-10)*n-55;if(ver>=7)r-=36;}return r;}
function qrBits(text,ver){
  const bb=[];for(const ch of unescape(encodeURIComponent(text)))bb.push(ch.charCodeAt(0));
  const cap=(Math.floor(qrRaw(ver)/8)-QR_EC[ver]*QR_BL[ver])*8;
  const cc=ver<=9?8:16;
  if(4+cc+bb.length*8>cap)return null;
  let s='';const put=(v,n)=>{for(let i=n-1;i>=0;i--)s+=(v>>>i)&1;};
  put(4,4);put(bb.length,cc);for(const b of bb)put(b,8);
  put(0,Math.min(4,cap-s.length));while(s.length%8)s+='0';
  const d=[];for(let i=0;i<s.length;i+=8)d.push(parseInt(s.slice(i,i+8),2));
  for(let pad=0;d.length<cap/8;pad++)d.push(pad%2?0x11:0xec);
  return d;
}
function qrMatrix(text,forceMask){
  let ver=0,data=null;
  for(let v=1;v<=10;v++){const d=qrBits(text,v);if(d){ver=v;data=d;break;}}
  if(!ver)return null;
  const n=ver*4+17,blocks=QR_BL[ver],ec=QR_EC[ver];
  const rawShort=Math.floor(data.length/blocks),numLong=data.length%blocks;
  const bl=[],el=[];
  const div=qrDivisor(ec);let k=0;
  for(let i=0;i<blocks;i++){
    const len=rawShort+(i>=blocks-numLong?1:0);
    const d=data.slice(k,k+len);k+=len;
    bl.push(d);el.push(qrRemainder(d,div));
  }
  const cw=[];
  for(let i=0;i<rawShort+1;i++)for(const b of bl)if(i<b.length)cw.push(b[i]);
  for(let i=0;i<ec;i++)for(const e of el)cw.push(e[i]);
  const m=[],fn=[];
  for(let y=0;y<n;y++){m.push(new Array(n).fill(false));fn.push(new Array(n).fill(false));}
  const setF=(x,y,v)=>{if(x>=0&&x<n&&y>=0&&y<n){m[y][x]=v;fn[y][x]=true;}};
  const finder=(cx,cy)=>{for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){
    const d=Math.max(Math.abs(dx),Math.abs(dy));setF(cx+dx,cy+dy,d!==2&&d!==4);}};
  finder(3,3);finder(n-4,3);finder(3,n-4);
  const al=[];
  if(ver>=2){const num=Math.floor(ver/7)+2,
    step=ver===32?26:Math.floor((ver*4+num*2+1)/(num*2-2))*2;
    for(let i=0;i<num;i++)al.push(i===0?6:n-7-(num-1-i)*step);
    for(const y of al)for(const x of al){if(fn[y][x])continue;
      for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)setF(x+dx,y+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);}}
  for(let i=8;i<n-8;i++){if(!fn[i][6])setF(6,i,i%2===0);if(!fn[6][i])setF(i,6,i%2===0);}
  const fmtBits=(mask)=>{const d=(1<<3)|mask;let rem=d;
    for(let i=0;i<10;i++)rem=(rem<<1)^(((rem>>>9)&1)*0x537);
    return ((d<<10)|rem)^0x5412;};
  const drawFmt=mask=>{const bits=fmtBits(mask);
    for(let i=0;i<=5;i++)setF(8,i,(bits>>>i)&1);
    setF(8,7,(bits>>>6)&1);setF(8,8,(bits>>>7)&1);setF(7,8,(bits>>>8)&1);
    for(let i=9;i<15;i++)setF(14-i,8,(bits>>>i)&1);
    for(let i=0;i<8;i++)setF(n-1-i,8,(bits>>>i)&1);
    for(let i=8;i<15;i++)setF(8,n-15+i,(bits>>>i)&1);
    setF(8,n-8,true);};
  const placeholders=()=>{for(let i=0;i<=5;i++){setF(8,i,false);setF(i,8,false);}
    setF(8,7,false);setF(8,8,false);setF(7,8,false);
    for(let i=9;i<15;i++)setF(14-i,8,false);
    for(let i=0;i<8;i++)setF(n-1-i,8,false);
    for(let i=8;i<15;i++)setF(8,n-15+i,false);setF(8,n-8,true);};
  placeholders();
  if(ver>=7){let rem=ver;for(let i=0;i<12;i++)rem=((rem<<1)&0xfff)^(((rem>>>11)&1)*0x1f25);
    const bits=(ver<<12)|rem;
    for(let i=0;i<18;i++){const b=(bits>>>i)&1;
      const a=n-11+i%3,b2=Math.floor(i/3);setF(a,b2,b);setF(b2,a,b);}}
  const maskFn=(mask,x,y)=>{switch(mask){
    case 0:return (x+y)%2===0;case 1:return y%2===0;case 2:return x%3===0;
    case 3:return (x+y)%3===0;case 4:return (Math.floor(y/2)+Math.floor(x/3))%2===0;
    case 5:return x*y%2+x*y%3===0;case 6:return (x*y%2+x*y%3)%2===0;
    default:return ((x+y)%2+x*y%3)%2===0;}};
  const place=mask=>{let i=0;
    for(let right=n-1;right>=1;right-=2){
      if(right===6)right=5;
      for(let v=0;v<n;v++){
        const y=((right+1)&2)===0?n-1-v:v;
        for(let j=0;j<2;j++){const x=right-j;
          if(!fn[y][x]){const bit=i<cw.length*8?((cw[i>>>3]>>>(7-(i&7)))&1):0;
            m[y][x]=(bit!==0)^maskFn(mask,x,y);i++;}}}}
    drawFmt(mask);};
  const penalty=()=>{let p=0;
    for(let y=0;y<n;y++){let run=1;
      for(let x=1;x<n;x++){if(m[y][x]===m[y][x-1])run++;
        else{if(run>=5)p+=3+(run-5);run=1;}}
      if(run>=5)p+=3+(run-5);}
    for(let x=0;x<n;x++){let run=1;
      for(let y=1;y<n;y++){if(m[y][x]===m[y-1][x])run++;
        else{if(run>=5)p+=3+(run-5);run=1;}}
      if(run>=5)p+=3+(run-5);}
    for(let y=0;y<n-1;y++)for(let x=0;x<n-1;x++){
      const c=m[y][x];if(c===m[y][x+1]&&c===m[y+1][x]&&c===m[y+1][x+1])p+=3;}
    for(let y=0;y<n;y++)for(let x=0;x<n-10;x++){
      const a=[];for(let k=0;k<11;k++)a.push(m[y][x+k]);if(devN3(a))p+=40;}
    for(let x=0;x<n;x++)for(let y=0;y<n-10;y++){
      const a=[];for(let k=0;k<11;k++)a.push(m[y+k][x]);if(devN3(a))p+=40;}
    let dark=0;for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(m[y][x])dark++;
    p+=Math.floor(Math.abs(dark*20-n*n*10)/(n*n))*10;
    return p;};
  let best=null,bestP=Infinity;
  for(let mask=(forceMask==null?0:forceMask);mask<(forceMask==null?8:forceMask+1);mask++){
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(!fn[y][x])m[y][x]=false;
    place(mask);const pp=penalty();
    if(pp<bestP){bestP=pp;best=m.map(r=>r.slice());}
  }
  return {size:n,cells:best};
}
function qrDraw(canvas,text){
  if(!canvas)return false;
  const q=qrMatrix(String(text));if(!q)return false;
  const px=Math.max(4,Math.floor(320/q.size)),size=(q.size+12)*px;
  canvas.width=size;canvas.height=size;
  const ctx=canvas.getContext('2d'),pad=6*px;
  ctx.fillStyle='#fff';ctx.fillRect(0,0,size,size);
  ctx.fillStyle='#111';
  for(let y=0;y<q.size;y++)for(let x=0;x<q.size;x++)if(q.cells[y][x])
    ctx.fillRect(pad+x*px,pad+y*px,px,px);
  return true;
}
