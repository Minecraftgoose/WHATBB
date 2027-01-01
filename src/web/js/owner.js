"use strict";
let chAdmins=[],chBanned=[],chMutedIds=[],chOwnerId='',chMaxAdmins=0,
    chPendingReqs=[],chDetail={};

function chAdminReset(){
  chAdmins=[];chBanned=[];chMutedIds=[];chOwnerId='';chMaxAdmins=0;
  chPendingReqs=[];chDetail={};chRequests=[];
}
function chAddPending(o){
  const x={id:String(o.target_id||o.from_id||o.id||''),
    token:String(o.target_token||o.token||o.from_token||''),
    note:String(o.note||''),channel:String(o.channel||'')};
  if(!x.id)return;
  const exists=y=>String(y.id||y.target_id||'')===x.id&&String(y.token||y.target_token||'')===x.token;
  if(!chPendingReqs.some(exists))chPendingReqs.push(x);
  if(!chRequests.some(exists))chRequests.push({channel:x.channel,target_id:x.id,
    target_token:x.token,note:x.note});
}
function chPendingList(ch){
  const seen=new Set(),out=[];
  for(const x of [...chPendingReqs,...chRequests.filter(y=>String(y.channel||'')===String(ch))]){
    const k=String(x.id||x.target_id||x.from_id||'')+'|'+String(x.token||x.target_token||'');
    if(!k||seen.has(k))continue;seen.add(k);out.push(x);
  }
  return out;
}
function chRoleLower(){return String(channelRole||'').toLowerCase();}
function chIsOwner(){
  const r=chRoleLower();
  return !!(/owner|creator|创建者/.test(r)||(chOwnerId&&String(chOwnerId)===String(cfg.id)));
}
function chIsAdmin(){return /admin|管理员/.test(chRoleLower())||chIsOwner()||
  chAdmins.some(x=>String(typeof x==='object'?(x.id||x.target_id||x.token):x)===String(cfg.id));}
function chCanManage(){return chIsAdmin();}
function chAdminCount(){return chAdmins.length;}
function chIdOf(m){return String((m&&(m.id||m.target_id||m.target_token||m.token))||'');}
function chTokOf(m){return String((m&&(m.token||m.target_token||m.device_token))||'');}
function chIsSelf(m){return !!chIdOf(m)&&chIdOf(m)===String(cfg.id);}
function chIsAdminMember(m){
  const id=chIdOf(m),tok=chTokOf(m);
  return chAdmins.some(x=>{
    if(typeof x==='object')return String(x.id||x.target_id||'')===id||(tok&&String(x.token||x.target_token||'')===tok);
    return String(x)===id||(tok&&String(x)===tok);})||
    String(m&&(m.role||m.my_role)||'').toLowerCase().match(/admin|owner|creator|管理员|创建者/);
}
function chIsMutedMember(m){return !!(m&&(m.is_muted||m.muted||m.is_self_muted))||
  chMutedIds.some(x=>String(typeof x==='object'?(x.id||x.target_id||x.token):x)===chIdOf(m));}

function chSyncDetail(o){
  if(o.owner_id!=null)chOwnerId=String(o.owner_id);
  if(o.max_admins!=null)chMaxAdmins=Number(o.max_admins)||0;
  if(Array.isArray(o.admins))chAdmins=o.admins;
  else if(o.admin_ids)chAdmins=Array.isArray(o.admin_ids)?o.admin_ids:Object.keys(o.admin_ids);
  if(Array.isArray(o.banned))chBanned=o.banned;
  if(Array.isArray(o.muted))chMutedIds=o.muted;
  if(Array.isArray(o.pending_requests))chPendingReqs=o.pending_requests;
  chDetail=Object.assign({},chDetail,o);
}

function chAction(type,extra){
  if(!connected){chAdminState('当前离线，无法执行频道管理操作');return false;}
  const o=Object.assign({type,channel:String(joinedChannel||chDetail.channel||'')},extra||{});
  if(!o.channel){chAdminState('请先加入 5 位频道');return false;}
  return send(o);
}
function chAdminState(t){
  const e=$('caState');if(e)e.textContent=t;
  logx(t,'g');
}
function chMemberRow(m,i){
  const id=chIdOf(m)||'------',tok=chTokOf(m),self=chIsSelf(m),
        adm=chIsAdminMember(m),mut=chIsMutedMember(m),
        owner=chOwnerId&&chOwnerId===id,
        st=String((m&&(m.status||m.online))||'');
  const tag=owner?'创建者':adm?'频道管理员':'成员';
  const meta=(peerProfiles[id]&&peerProfiles[id].status_tag)||(m&&m.status_tag)||'';
  const region=(m&&(m.region||m.my_region))||'';
  const btns=chCanManage()&&!self?[
    '<button class="bk ico" data-ca="mute" data-i="'+i+'" title="'+(mut?'解除禁言':'禁言')+'" aria-label="'+(mut?'解除禁言':'禁言')+'">'+
      svgIco(mut?'volume':'mute')+'</button>',
    '<button class="bk ico" data-ca="admin" data-i="'+i+'" title="'+(adm?'撤销频道管理员':'设为频道管理员')+'" aria-label="'+(adm?'撤销频道管理员':'设为频道管理员')+'">'+
      svgIco(adm?'minus':'star')+'</button>',
    '<button class="bk ico" data-ca="kick" data-i="'+i+'" title="踢出成员" aria-label="踢出成员">'+svgIco('exit')+'</button>'
  ].join(''):'';
  return '<div class="ca-row'+(self?' self':'')+'">'+
    '<div class="ca-tx"><span class="ca-id">'+esc(id)+'</span>'+
      '<span class="ca-tag'+(adm||owner?' hot':'')+'">'+esc(tag)+'</span>'+
      (mut?'<span class="ca-tag warn">已禁言 · 仅收听</span>':'')+
      '<span class="ca-sb">'+esc([st==='offline'?'离线':'在线',meta,region].filter(Boolean).join(' · '))+'</span></div>'+
    (btns?'<div class="ca-ops" data-id="'+esc(id)+'" data-tok="'+esc(tok)+'">'+btns+'</div>':'')+'</div>';
}
function chPendingRow(x,i){
  return '<div class="ca-row"><div class="ca-tx"><span class="ca-id">'+
    esc(String(x.id||x.target_id||x.from_id||'------'))+'</span>'+
    '<span class="ca-sb">'+esc(String(x.note||'申请加入 CH '+(joinedChannel||''))) +'</span></div>'+
    '<div class="ca-ops">'+
      '<button class="bk ico" data-cr="1" data-i="'+i+'" title="同意" aria-label="同意">'+svgIco('check')+'</button>'+
      '<button class="bk ico" data-cr="0" data-i="'+i+'" title="拒绝" aria-label="拒绝">'+svgIco('close')+'</button>'+
    '</div></div>';
}
function chBannedRow(x,i){
  const id=String(typeof x==='object'?(x.id||x.target_id||x.token):x);
  const tok=String(typeof x==='object'?(x.token||x.target_token||''):'');
  return '<div class="ca-row"><div class="ca-tx"><span class="ca-id">'+esc(id||'------')+'</span>'+
    '<span class="ca-tag warn">已禁言</span></div>'+
    '<div class="ca-ops"><button class="bk ico" data-cb="'+i+'" title="解除禁言" aria-label="解除禁言">'+svgIco('volume')+'</button>'+
    '<span class="ca-hidden" data-bid="'+esc(id)+'" data-btok="'+esc(tok)+'"></span></div></div>';
}
function openChannelAdmin(ch){
  ch=String(ch||joinedChannel||buffer||'');
  if(!ch){logx('请先输入 5 位频道号','w');return;}
  const can=chCanManage(),cnt=channelMembers.length,req=chPendingList(ch);
  const mine=chMine(ch),d=chDetail;
  openModal('<h2>频道在线成员 · CH '+esc(ch)+
    ' <button class="x ico" id="caClose" title="关闭" aria-label="关闭">'+svgIco('close')+'</button></h2>'+
    '<div class="sub">CHANNEL CONTROL   /   '+esc(can?(chIsOwner()?'你是创建者':'你是频道管理员'):'频道成员')+'</div>'+
    '<div class="mstate" id="caInfo">频道属性 · '+esc(d.name||(mine&&mine.name)||'未命名')+
      ' · '+esc(cnt)+' 人在线 · 频道管理员 ('+chAdminCount()+(chMaxAdmins?'/'+chMaxAdmins:'')+')'+
      (chOwnerId?' · 创建者 '+esc(chOwnerId):'')+'</div>'+
    '<div class="mrow"><button class="mbtn" id="caRefresh">刷新成员</button>'+
      (can?'<button class="mbtn" id="caEdit">编辑频道</button>':'')+
      (chIsOwner()?'<button class="mbtn" id="caDelete">解散此 5 位频道</button>':'')+'</div>'+
    '<div class="hr"></div><div class="mlabel">频道在线成员</div>'+
    '<div class="ca-list" id="caList">'+
      (cnt?channelMembers.map(chMemberRow).join(''):'<div class="mstate">当前频道暂无在线成员</div>')+'</div>'+
    (chBanned.length?'<div class="mlabel">已禁言名单 ('+chBanned.length+')</div>'+
      '<div class="ca-list">'+chBanned.map(chBannedRow).join('')+'</div>':'')+
    (req.length?'<div class="mlabel">待审核入群申请 ('+req.length+')</div>'+
      '<div class="ca-list">'+req.map(chPendingRow).join('')+'</div>':'')+
    '<div class="mstate" id="caState">'+(can?'':'当前频道仅创建者 / 管理员可管理成员')+'</div>'+
    '<div class="mrow"><button class="mbtn" id="caBack">关闭</button></div>',true);
  $('caClose').onclick=$('caBack').onclick=closeModal;
  $('caRefresh').onclick=()=>{
    if(!connected){chAdminState('当前离线，无法刷新成员');return;}
    send({type:'channel_query_detail',channel:ch});
    chAdminState('正在获取频道成员...');
  };
  const ed=$('caEdit');if(ed)ed.onclick=()=>openChannelEdit(ch);
  const dl=$('caDelete');if(dl)dl.onclick=()=>{
    if(!connected){chAdminState('当前离线，无法解散频道');return;}
    openModal('<h2>确认解散 <button class="x ico" id="cdClose" title="取消" aria-label="取消">'+svgIco('close')+'</button></h2>'+
      '<div class="mstate">解散 CH '+esc(ch)+' 后所有成员将被移出，此操作无法撤销。</div>'+
      '<div class="mrow"><button class="mbtn act" id="cdOk">确认解散</button>'+
      '<button class="mbtn" id="cdCancel">取消</button></div>',true);
    $('cdClose').onclick=$('cdCancel').onclick=()=>openChannelAdmin(ch);
    $('cdOk').onclick=()=>{send({type:'channel_delete',channel:ch});closeModal();
      logx('正在解散频道 CH '+ch,'w');};
  };
  document.querySelectorAll('#caList [data-ca]').forEach(b=>b.onclick=()=>{
    const m=channelMembers[Number(b.dataset.i)];if(!m)return;
    const id=chIdOf(m),tok=chTokOf(m),act=b.dataset.ca;
    if(act==='kick')return chKickAsk(id);
    if(act==='mute'){
      chAction('channel_mute',{target_id:id,target_token:tok,muted:!chIsMutedMember(m)});
      chAdminState((chIsMutedMember(m)?'正在解除禁言 · ':'正在禁言 · ')+id);
    }else if(act==='admin'){
      chAction('channel_set_admin',{target_id:id,target_token:tok,is_admin:!chIsAdminMember(m)});
      chAdminState((chIsAdminMember(m)?'正在撤销频道管理员 · ':'正在设为频道管理员 · ')+id);
    }
  });
  document.querySelectorAll('#modal [data-cr]').forEach(b=>b.onclick=()=>{
    const x=req[Number(b.dataset.i)];if(!x)return;
    const id=String(x.id||x.target_id||x.from_id||''),
          tok=String(x.token||x.target_token||x.from_token||'');
    send({type:'channel_review_request',channel:ch,target_id:id,target_token:tok,
      approve:b.dataset.cr==='1'});
    chAdminState(b.dataset.cr==='1'?'创建者 / 管理员同意进入':'加入申请被拒绝');
    chPendingReqs=chPendingReqs.filter(y=>y!==x);
    chRequests=chRequests.filter(y=>y!==x);
    const row=b.closest('.ca-row');if(row)row.remove();
    document.querySelectorAll('#modal [data-cr]').forEach(z=>{
      const e=z.closest('.ca-row');if(!e)return;
      const i=Number(z.dataset.i);z.dataset.i=String(i>0?i-1:0);});
  });
  document.querySelectorAll('#modal [data-cb]').forEach(b=>b.onclick=()=>{
    const x=chBanned[Number(b.dataset.cb)];if(x==null)return;
    const id=String(typeof x==='object'?(x.id||x.target_id||x.token):x),
          tok=String(typeof x==='object'?(x.token||x.target_token||''):'');
    chAction('channel_unban',{target_id:id,target_token:tok});
    chAdminState('正在解除禁言 · '+id);
  });
}
function chKickAsk(id){
  openModal('<h2>踢出成员 · '+esc(id)+' <button class="x ico" id="ckClose" title="取消" aria-label="取消">'+svgIco('close')+'</button></h2>'+
    '<div class="sub">CHANNEL KICK   /   请选择移出方式</div>'+
    '<div class="mstate">请选择移出方式：</div>'+
    '<div class="mrow"><button class="mbtn" id="ckTemp">踢出（10 分钟后可再次申请进入）</button></div>'+
    '<div class="mrow"><button class="mbtn act" id="ckPerm">踢出</button>'+
      '<button class="mbtn" id="ckCancel">取消</button></div>',true);
  const back=()=>openChannelAdmin(joinedChannel);
  $('ckClose').onclick=$('ckCancel').onclick=back;
  const go=perm=>{
    if(!perm&&!connected){chAdminState('当前离线，无法移出成员');openChannelAdmin(joinedChannel);return;}
    if(perm&&!connected){chAdminState('当前离线，无法移出成员');openChannelAdmin(joinedChannel);return;}
    chAction('channel_kick',{target_id:id,permanent:!!perm});
    back();chAdminState('已提交移出 · '+id+(perm?' · 永久踢出':' · 10 分钟后可再次申请进入'));
  };
  $('ckTemp').onclick=()=>go(false);
  $('ckPerm').onclick=()=>go(true);
}
function refreshChannelAdminLive(){
  const m=$('modal');
  if(!m||!m.classList.contains('open')||!$('caList'))return;
  openChannelAdmin(joinedChannel);
}
