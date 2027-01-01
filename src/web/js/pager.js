"use strict";
function fmtTime(ts){const d=new Date(ts);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');}
let inboxDir='in',inboxIdx=0,inboxSelId='';
function inboxList(){return pagerMessages.filter(m=>m.isIncoming=== (inboxDir==='in'));}
function openInbox(){
  inboxDir='in';inboxIdx=0;renderInbox();
}
function inboxVisible(){const m=$('modal');return !!m&&m.classList.contains('open')&&!!$('piList');}
function refreshInboxLive(){
  if(!inboxVisible())return;
  const st=$('piList').scrollTop,sh=$('piList').scrollHeight;
  if(inboxSelId){const i=inboxList().findIndex(x=>x.id===inboxSelId);inboxIdx=i<0?0:i;}
  renderInbox();
  const pl=$('piList');if(pl)pl.scrollTop=st+(pl.scrollHeight-sh);
}
function renderInbox(){
  const list=inboxList(),un=unreadCount();
  if(inboxIdx>=list.length)inboxIdx=Math.max(0,list.length-1);
  const m=list[inboxIdx];
  inboxSelId=m?m.id:'';
  const body=list.length?list.map((x,i)=>
    '<div class="pmsg '+(i===inboxIdx?'sel ':'')+(x.isIncoming&&!x.isRead?'unread':'')+'" data-i="'+i+'">'+
      '<div class="h"><span>'+(x.isBroadcast?'公告':x.channelId?'频道 群发':'')+' '+
        (x.isIncoming?'来自 '+(x.senderRegion?x.senderRegion+' · ':'')+esc(x.peerId):'发往 '+esc(x.peerId))+
        (x.channelId?' · CH '+esc(x.channelId):'')+'</span><span>'+fmtTime(x.timestamp)+(x.isIncoming&&!x.isRead?' · 未读':'')+'</span></div>'+
      '<div class="b">'+esc(x.text)+'</div></div>').join('')
    :'<div class="bank-empty">'+(inboxDir==='in'
      ?'【 暂无收件传呼消息 】<br>收到文字时绿屏将提示「您有一条消息待查看」'
      :'【 暂无已发传呼记录 】<br>你发出的单人传呼与频道群发将记录在此')+'</div>';
  openModal('<h2>WHAT BB · 寻呼机 <button class="x ico" id="piClose" title="返回" aria-label="返回">'+svgIco('back')+'</button></h2>'+
    '<div class="sub">RETRO NUMERIC & TEXT PAGER</div>'+
    '<div class="mrow"><button class="mbtn'+(inboxDir==='in'?' act':'')+'" id="piIn">收件</button>'+
      '<button class="mbtn'+(inboxDir==='out'?' act':'')+'" id="piOut">已发</button>'+
      '<button class="mbtn" id="piAll">全部已读</button></div>'+
    '<div class="pager-num">· '+un+' 未读 ('+list.length+') ·</div>'+
    '<div class="plist" id="piList">'+body+'</div>'+
    '<div class="mrow">'+
      (m?'<button class="mbtn" id="piReply">回传呼</button>':'')+
      '<button class="mbtn" id="piCompose">再发一条</button><button class="mbtn act" id="piSend">发传呼</button></div>'+
    '<div class="mrow"><button class="mbtn" id="piDel">删</button>'+
      '<button class="mbtn" id="piClear">'+(inboxDir==='in'?'清空收件':'清空已发')+'</button>'+
      '<button class="mbtn" id="piBack">返回对讲机</button></div>',true);
  $('piClose').onclick=$('piBack').onclick=()=>{closeModal();};
  $('piIn').onclick=()=>{inboxDir='in';inboxIdx=0;renderInbox();};
  $('piOut').onclick=()=>{inboxDir='out';inboxIdx=0;renderInbox();};
  $('piAll').onclick=()=>{pagerMessages.forEach(x=>{if(x.isIncoming)x.isRead=true;});jsave(P.pager,pagerMessages);
    updateUI();renderInbox();logx('全部已读','g');};

  const d=$('piReply');if(d)d.onclick=()=>{openCompose(m.channelId||m.peerId,!!m.channelId);};
  $('piCompose').onclick=()=>openCompose(m?m.channelId||m.peerId:'',!!(m&&m.channelId));
  $('piSend').onclick=()=>openCompose();
  $('piDel').onclick=()=>{if(!m)return;pagerMessages=pagerMessages.filter(x=>x.id!==m.id);
    jsave(P.pager,pagerMessages);updateUI();renderInbox();};
  $('piClear').onclick=()=>{pagerMessages=pagerMessages.filter(x=>x.isIncoming!==(inboxDir==='in'));
    jsave(P.pager,pagerMessages);updateUI();renderInbox();logx(inboxDir==='in'?'清空收件':'清空已发','g');};
  [...$('piList').querySelectorAll('.pmsg')].forEach(el=>el.onclick=()=>{
    const x=list[+el.dataset.i];if(!x)return;
    inboxIdx=+el.dataset.i;
    if(x.isIncoming&&!x.isRead){x.isRead=true;jsave(P.pager,pagerMessages);updateUI();}
    renderInbox();});
}
$('fnInbox').onclick=openInbox;

const QUICK=['各位台友大家好，','欢迎收听 WHAT BB 官方电台，','温馨提示：','感谢大家收听！','在吗？','回电！','收到','马上到'];
let composeTab='single',broadcastTtl=7,directAnnounceMsgId='';
const TTL_OPTS=[['1','1 天'],['3','3 天'],['7','7 天'],['0','永久']];
function composeTitle(t){
  return t==='announce'?'511314 官方电台 · 管理员直读上麦':t==='broadcast'?'管理员全员广播'
    :t==='channel'?'频道群发 BB 传呼':'发送 BB 机文字传呼';}
function composeSendLabel(t,target){
  if(t==='announce')return '上麦播报';
  if(t==='broadcast')return '全员发射';
  if(t==='channel')return '群发传呼';
  return target&&peerStatuses[target]==='offline'?'委托 007 转达':'发射传呼';}
function openCompose(prefill,isCh){
  composeTab=typeof isCh==='string'?isCh:
    (typeof isCh==='undefined'?(mode==='channel'?'channel':'single'):(isCh?'channel':'single'));
  if((composeTab==='broadcast'||composeTab==='announce')&&!S().adminUnlocked)composeTab='single';
  const t=composeTab,adm=S().adminUnlocked,noTarget=(t==='broadcast'||t==='announce');
  const ti=targetInfo();
  const start=prefill||ti.value||cfg.target||'';
  const st=peerStatuses[start];
  const stateLine=!start?'正在查询对方在线状态...'
    :st==='offline'?'对方当前离线 · 将委托 007 寻呼员离线转达'
    :st==='busy'?'对方通话中 · 可正常接收文字'
    :st==='muted'?'对方静音免打扰 · 消息静默送达'
    :st==='online'?'对方在线 · 发送后立即嘀嘀响'
    :'正在查询对方在线状态...';
  const online=plazaUsers.filter(u=>u.id&&u.status!=='offline');
  const head='<h2>'+composeTitle(t)+' <button class="x ico" id="pcClose" title="取消" aria-label="取消">'+svgIco('close')+'</button></h2>'+
    '<div class="sub">RETRO NUMERIC & TEXT PAGER</div>'+
    '<div class="mrow"><button class="mbtn'+(t==='single'?' act':'')+'" id="pcSingle">单人</button>'+
      '<button class="mbtn'+(t==='channel'?' act':'')+'" id="pcChannel">频道</button>'+
      (adm?'<button class="mbtn'+(t==='broadcast'?' act':'')+'" id="pcBroadcast">全员</button>'+
        '<button class="mbtn'+(t==='announce'?' act':'')+'" id="pcAnnounce">上麦</button>':'')+'</div>'+
    (adm&&!noTarget?'<div class="mstate">验证通过后，点击「发文字」将开放全员 BB 广播发射口。</div>':'');
  const adminBlock=adm?'<div class="setrow"><div class="tx">电台直读上麦（511314）'+
    '<span class="sb" id="pcDirect">'+(adminDirectOn?'管理员直读上麦：已开启（小夏原话直读）':'管理员直读上麦：关闭（正常点歌/互动）')+'</span></div>'+
    '<button class="bk ico" id="pcDirectOpen" title="直读开" aria-label="直读开">'+svgIco('mic')+'</button></div>'+
    '<div class="mstate" id="pcDirectTip">点此开启</div>':'';
  const ttlBlock=t==='broadcast'?'<div class="mlabel">离线用户上线补发有效期</div>'+
    '<div class="mrow" id="pcTtl">'+TTL_OPTS.map(o=>'<button class="mbtn'+(String(broadcastTtl)===o[0]?' act':'')+'" data-ttl="'+o[0]+'">'+o[1]+'</button>').join('')+'</div>':'';
  const targetBlock='<label class="mlabel" id="pcLabel"'+(noTarget?' style="display:none"':'')+'>'+
      (t==='channel'?'4 位或 5 位频道号 (同频道成员均可收到)':'对方 6 位号码')+'</label>'+
    '<input class="minput" id="pcTarget" inputmode="numeric" maxlength="6" value="'+esc(start)+'" placeholder="'+
      (t==='channel'?'输入 4 位公频或 5 位专频号':'输入 6 位数字号码')+'"'+
      (noTarget?' style="display:none"':'')+'>'+
    '<div class="mstate" id="pcState"'+(noTarget?' style="display:none"':'')+'>'+stateLine+'</div>';
  const chips=!noTarget?'<div class="sub">在线台友快选（点击自动填号）</div>'+
    '<div class="chips" id="pcChips">'+(online.length?online.slice(0,8).map(u=>
      '<button class="chip" data-id="'+esc(u.id)+'">['+esc(contactName(u.id)||u.status_tag||'')+'] '+esc(u.id)+'</button>').join('')
      :'<span class="mstate">当前频道暂无在线成员，发出可能无人收到</span>')+'</div>':'';
  const textLabel=t==='announce'?'上麦原话播报 (':t==='broadcast'?'全员广播内容 (':'传呼文字内容 (';
  const placeholder=t==='channel'?'在线设备立即嘀嘀响，离线设备上线后自动补发'
    :t==='broadcast'?'在线设备立即嘀嘀响，离线设备上线后自动补发'
    :t==='announce'?'输入想让主播小夏在官方电台原话播报的内容':'对方屏幕将直接提示「您有一条消息待查看」';
  const sub=t==='announce'?'发送后主播小夏将立即压低伴奏，原话逐字播报你输入的文字（不经 AI 改写、不触发点歌、无冷却限制）'
    :t==='channel'||t==='broadcast'?'在线设备立即嘀嘀响，离线设备上线后自动补发':'对方屏幕将直接提示「您有一条消息待查看」';
  openModal(head+adminBlock+ttlBlock+targetBlock+chips+
    '<label class="mlabel" id="pcTextLabel">'+textLabel+'0/200)</label>'+
    '<textarea class="minput" id="pcText" maxlength="200" placeholder="'+esc(placeholder)+'"></textarea>'+
    '<div class="sub">'+esc(sub)+'</div>'+
    '<div class="sub">快捷短语</div><div class="chips" id="pcQuick">'+
      QUICK.map(q=>'<button class="chip" data-q="'+esc(q)+'">'+esc(q)+'</button>').join('')+'</div>'+
    '<div class="mfoot"><button class="mbtn act" id="pcSend">'+composeSendLabel(t,start)+'</button>'+
      '<button class="mbtn" id="pcCancel">取消</button></div>',true);
  const doState=()=>{
    const v=$('pcTarget').value.replace(/\D/g,'');
    const s=peerStatuses[v];
    $('pcState').textContent=!v?'正在查询对方在线状态...'
      :t==='channel'?(channelCounts[v]!=null?'频道当前有 '+channelCounts[v]+' 人在线':'当前频道暂无在线成员，发出可能无人收到')
      :s==='offline'?'对方当前离线 · 将委托 007 寻呼员离线转达'
      :s==='busy'?'对方通话中 · 可正常接收文字'
      :s==='muted'?'对方静音免打扰 · 消息静默送达'
      :s==='online'?'对方在线 · 发送后立即嘀嘀响':'正在查询对方在线状态...';
    if(t==='single')$('pcSend').textContent=composeSendLabel(t,v);
  };
  const switchTab=n=>{const v=$('pcTarget').value;closeModal();openCompose(v,n);};
  $('pcSingle').onclick=()=>{if(t!=='single')switchTab('single');};
  $('pcChannel').onclick=()=>{if(t!=='channel')switchTab('channel');};
  const pcb=$('pcBroadcast');if(pcb)pcb.onclick=()=>{if(t!=='broadcast')switchTab('broadcast');};
  const pca=$('pcAnnounce');if(pca)pca.onclick=()=>{if(t!=='announce')switchTab('announce');};
  const pdo=$('pcDirectOpen');if(pdo)pdo.onclick=()=>switchTab('announce');
  const ttlBox=$('pcTtl');
  if(ttlBox)[...ttlBox.querySelectorAll('[data-ttl]')].forEach(b=>b.onclick=()=>{
    broadcastTtl=Number(b.dataset.ttl);
    [...ttlBox.querySelectorAll('.mbtn')].forEach(x=>x.classList.toggle('act',x===b));
    logx('离线用户上线补发有效期 · '+(TTL_OPTS.find(o=>o[0]===String(broadcastTtl))||['',''])[1],'g');});
  $('pcTarget').oninput=()=>{const v=$('pcTarget').value.replace(/\D/g,'');$('pcTarget').value=v;
    doState();if(v)send({type:'query_status',ids:[v]});};
  const lab=()=>$('pcTextLabel').textContent=textLabel+$('pcText').value.length+'/200)';
  $('pcText').oninput=lab;
  const pcBox=$('pcChips');
  if(pcBox)[...pcBox.querySelectorAll('.chip')].forEach(b=>b.onclick=()=>{
    $('pcTarget').value=b.dataset.id;doState();send({type:'query_status',ids:[b.dataset.id]});});
  const pqBox=$('pcQuick');
  if(pqBox)[...pqBox.querySelectorAll('.chip')].forEach(b=>b.onclick=()=>{
    const x=$('pcText');x.value=(x.value+b.dataset.q).slice(0,200);lab();});
  $('pcClose').onclick=$('pcCancel').onclick=closeModal;
  $('pcSend').onclick=()=>{
    const target=$('pcTarget').value.replace(/\D/g,''),text=$('pcText').value.trim();
    if(!text){logx('传呼文字内容不能为空','w');return;}
    if(!connected){logx('当前离线，无法发射','e');return;}
    if(t==='broadcast'){
      if(sendAdminBroadcast(text,broadcastTtl||undefined))closeModal();
      return;}
    if(t==='announce'){
      const mid=uuid();directAnnounceMsgId=mid;
      pendingOutgoingPagers[mid]={target:'511314',text,isChannel:false};
      send({type:'pager_send',to:'511314',text,msg_id:mid,
        admin_direct_announce:true,admin_password:S().adminPass||''});
      closeModal();logx('上麦播报 · 511314 官方电台 · 管理员直读上麦','g');return;}
    const ok=t==='channel'?/^\d{4,5}$/.test(target):/^\d{6}$/.test(target);
    if(!ok){logx(t==='channel'?'请输入完整的 4 位频道号':'请输入完整的 6 位数字号码','w');return;}
    const mid=uuid();pendingOutgoingPagers[mid]={target,text,isChannel:t==='channel'};
    if(t==='channel')send({type:'channel_pager_send',channel:target,text,msg_id:mid});
    else send({type:'pager_send',to:target,text,msg_id:mid});
    closeModal();logx(t==='channel'?'群发传呼':'发射传呼','g');
  };
  doState();
  if(start&&!noTarget&&t!=='channel')send({type:'query_status',ids:[start]});
}
$('fnCompose').onclick=()=>openCompose();
