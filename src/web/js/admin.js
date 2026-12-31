"use strict";
let adminIds=[],adminScopes=[],adminMax=0,adminAuthPending=false,adminReassignPending=false,broadcastPending=false,lastBroadcastSeq=0,adminDirectOn=false;
function adminFeedback(txt,kind){
  const n=$('avState');if(n){n.textContent=txt;n.className='mstate'+(kind?' '+kind:'');}
  const r=$('arState');if(r){r.textContent=txt;r.className='mstate'+(kind?' '+kind:'');}
  const b=$('bcState');if(b){b.textContent=txt;b.className='mstate'+(kind?' '+kind:'');}
}
function adminVerify(){
  if(!connected){logx('当前离线，无法验证管理员权限','e');return;}
  openModal('<h2>管理员模式验证 <button class="x ico" id="avClose" title="关闭" aria-label="关闭">'+svgIco('close')+'</button></h2>'+
    '<div class="mstate">请输入管理员密码</div>'+
    '<div class="mrow"><input class="fld2" id="avPass" maxlength="32" placeholder="请输入管理员密码" value="'+esc(S().adminPass||'')+'"></div>'+
    '<div class="mstate" id="avState">待验证</div>'+
    '<div class="mrow"><button class="mbtn act" id="avOk">验证解锁</button>'+
    '<button class="mbtn" id="avCancel">取消</button></div>',true);
  $('avClose').onclick=$('avCancel').onclick=closeModal;
  const submit=()=>{
    const v=$('avPass').value.trim();
    if(!v){adminFeedback('请输入管理员密码');return;}
    if(adminAuthPending){adminFeedback('正在向服务器校验管理员权限...','w');return;}
    if(!connected){adminFeedback('当前离线，无法验证管理员权限');logx('当前离线，无法验证管理员权限','e');return;}
    S().adminPass=v;setPref('adminPass',v);
    adminAuthPending=true;
    adminFeedback('正在向服务器校验管理员权限...');
    logx('正在向服务器校验管理员权限...','w');
    send({type:'admin_auth',password:v});
  };
  $('avOk').onclick=submit;
  $('avPass').onkeydown=e=>{if(e.code==='Enter'){e.preventDefault();submit();}};
}
function openAdminReassign(){
  if(!S().adminUnlocked){logx('请先在设置页验证管理员身份','w');return;}
  openModal('<h2>管理员强制改号 <button class="x ico" id="arClose" title="关闭" aria-label="关闭">'+svgIco('close')+'</button></h2>'+
    '<div class="mstate">在线设备立即生效并自动切换；离线设备将自动挂起，下次上线瞬间自动变更（同时自动迁移 5 位专频管理权限）。</div>'+
    '<label class="mlabel">当前 6 位呼号（要修改的设备）</label>'+
    '<input class="minput" id="arFrom" inputmode="numeric" maxlength="6" placeholder="例如 392817">'+
    '<label class="mlabel">目标 6 位新号（要恢复或改成的号）</label>'+
    '<input class="minput" id="arTo" inputmode="numeric" maxlength="6" placeholder="例如 666888" value="'+esc(String(cfg.id||''))+'">'+
    '<div class="mrow"><label class="mstate" style="flex:1">强制释放/接管已被占用的目标号'+
      '<span class="sb">在线 / 离线均支持</span></label>'+
      '<label class="sw2"><input type="checkbox" id="arForce"><i></i></label></div>'+
    '<div class="mstate" id="arState">校验并保存</div>'+
    '<div class="mrow"><button class="mbtn act" id="arOk">执行强制改号</button>'+
    '<button class="mbtn" id="arCancel">取消</button></div>',true);
  $('arClose').onclick=$('arCancel').onclick=closeModal;
  $('arOk').onclick=()=>{
    const from=$('arFrom').value.replace(/\D/g,''),to=$('arTo').value.replace(/\D/g,'');
    if(!/^\d{6}$/.test(from)||!/^\d{6}$/.test(to)){adminFeedback('请输入完整的 6 位数字号码');return;}
    if(from===to){adminFeedback('原号与目标号不能相同');return;}
    if(!connected){adminFeedback('当前离线，无法执行强制改号');logx('当前离线，无法执行强制改号','e');return;}
    if(adminReassignPending){adminFeedback('执行中...');return;}
    adminReassignPending=true;
    adminFeedback('执行中...');
    logx('正在向服务器提交强制改号...','w');
    send({type:'admin_reassign_id',from_id:from,to_id:to,force_release:!!$('arForce').checked,
      password:S().adminPass||''});
  };
}
function sendAdminBroadcast(text,ttl){
  if(!S().adminUnlocked){logx('请先验证管理员身份','w');return false;}
  if(!connected){logx('当前离线，无法发射全员广播','e');adminFeedback('当前离线，无法发射全员广播');return false;}
  if(!text){logx('全员广播内容不能为空','w');return false;}
  broadcastPending=true;
  const m={type:'admin_broadcast',password:S().adminPass||'',text,msg_id:uuid()};
  if(ttl!=null&&ttl!=='')m.ttl_days=Number(ttl);
  send(m);logx('全员发射 · 发射全员 BB 广播','w');
  return true;
}
function adminLock(reason){
  adminAuthPending=false;adminReassignPending=false;broadcastPending=false;
  if(S().adminUnlocked)setPref('adminUnlocked',false);
  if(reason)logx(reason,'e');
  refreshSetValues();
}
function keyCapture(e){
  if(!keyDetectOpen&&!keyWaiting)return false;
  e.preventDefault();
  if(e.repeat)return true;
  const code=e.code||e.key;
  if(keyDetectOpen){
    keyLog.push(KEY_NAME[keyBindSlot]+' · '+code);
    const s=$('kdState'),l=$('kdList');
    if(s)s.textContent='该键已绑定「'+code+'」。确认后会解除原绑定。';
    if(l)l.textContent=keyLog.join('\n');
    return true;
  }
  keyPending=code;
  const s=$('kdState');if(s)s.textContent='该键已绑定「'+code+'」。确认后会解除原绑定。';
  return true;
}
function hwKeyAction(e,down){
  if(!S().hwKeys)return false;
  const km=S().keyMap||{};
  if(!km.PTT||e.code!==km.PTT)return false;
  if(!e.repeat){
    if(S().pttKeyMode==='TOGGLE'){if(down)(state==='TX'?stopPtt():startPtt());}
    else if(down)startPtt();else stopPtt();
  }
  return true;
}
function hwKeyOther(e){
  if(!S().hwKeys)return false;
  const km=S().keyMap||{};
  if(km.CHANNEL&&e.code===km.CHANNEL){
    const chs=activeChannels.filter(c=>String(c.channel||c.id||'').length===4);
    if(chs.length){const cur=chs.findIndex(c=>String(c.channel||c.id)===buffer);
      buffer=String(chs[(cur+1)%chs.length].channel||chs[(cur+1)%chs.length].id);
      mode='channel';cfg.dialMode=mode;cfg.target=buffer;saveCfg();syncChannel();updateUI();sfxTone('channel');}
    else logx('频道键按「已存台」顺序循环。','w');
    return true;}
  if((km.VOL_UP&&e.code===km.VOL_UP)||(km.VOL_DOWN&&e.code===km.VOL_DOWN)){
    cfg.volume=clamp(cfg.volume+(e.code===km.VOL_UP?5:-5),0,100);
    if(gain)gain.gain.value=cfg.volume/100;
    saveCfg();updateUI();return true;}
  return false;
}
