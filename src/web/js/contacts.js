"use strict";
function isPlazaTab(){return bankTab==='plaza'||bankTab==='active'||bankTab==='custom';}
function renderBankTabs(){

  const tabs=isPlazaTab()?[['plaza','寻呼台'],['active','公频·4位'],['custom','专频·5位']]
                         :[['saved','已存号'],['saved_ch','已存台'],['history','寻呼历史']];
  $('bankTabs').innerHTML=tabs.map(x=>'<button data-tab="'+x[0]+'" class="'+(bankTab===x[0]?'act':'')+'">'+x[1]+'</button>').join('');
  [...$('bankTabs').children].forEach(b=>b.onclick=()=>{bankTab=b.dataset.tab;renderBank();});
}
function tile(o){
  const name=o.name?esc(o.name):'',st=o.status||'',dot=st==='online'?'on':st==='busy'?'busy':st==='muted'?'mute':'';
  return '<div class="tile" data-id="'+esc(o.id)+'" data-kind="'+esc(o.kind||'contact')+'">'+
    '<span class="dot '+dot+'"></span>'+
    '<span class="num">'+(o.isChannel?'CH ':'')+esc(o.id)+'</span>'+
    '<span class="nm">'+name+'</span>'+
    (o.statusText?'<span class="st">'+esc(o.statusText)+'</span>':'')+
    '<button class="act" data-act="'+esc(o.act||'edit')+'">'+esc(o.actLabel||'存号/编辑')+'</button></div>';
}
function renderBank(){
  renderBankTabs();
  const list=$('bankList'),foot=$('bankFoot');let html='',footText='';
  if(bankTab==='saved'){
    $('bankTitle').textContent='联系人';
    const items=contacts.filter(c=>!c.isChannel);
    html=items.length?items.map(c=>tile({id:c.id,name:c.name,actLabel:'已存号，点击编辑'})).join('')
      :'<div class="bank-empty">暂无已存号<br>输入 6 位号码点「存号」，也可以从历史记录保存</div>';
    footText='输入 6 位号码点绿屏「存号」，或在广场/历史点右侧图标手动保存';
  } else if(bankTab==='saved_ch'){
    $('bankTitle').textContent='联系人';
    const items=contacts.filter(c=>c.isChannel);
    html=items.length?items.map(c=>tile({id:c.id,name:c.name,isChannel:true,actLabel:'已存台，点击编辑'})).join('')
      :'<div class="bank-empty">暂无已存台<br>切到「频道·4位」输满 4 位频道号后，点绿屏「存台」手动保存</div>';
    footText='切到「频道·4位」输满 4 位频道号后，点绿屏「存台」手动保存';
  } else if(bankTab==='history'){
    $('bankTitle').textContent='联系人';
    html=history.length?history.map(h=>tile({id:h.id,name:contactName(h.id),isChannel:h.isChannel,
      status:peerStatuses[h.id],statusText:statusText(peerStatuses[h.id]),actLabel:'存号/编辑'})).join('')
      :'<div class="bank-empty">暂无寻呼历史<br>对讲呼叫或收发 BB 消息后会自动记录在此</div>';
    footText='对讲呼叫或收发 BB 消息后会自动记录在此';
  } else if(bankTab==='plaza'){
    $('bankTitle').textContent='寻呼台';
    html=plazaUsers.length?plazaUsers.map(u=>tile({id:u.id||'',name:u.name||contactName(u.id)||'',
      status:u.status||peerStatuses[u.id],statusText:statusText(u.status||peerStatuses[u.id]),
      actLabel:'存号/编辑',kind:'plaza'})).join('')
      :'<div class="bank-empty">寻呼广场暂无其他在线台友</div>';
    footText='刷新';
  } else if(bankTab==='active'){
    $('bankTitle').textContent='寻呼台';
    const chs=activeChannels.filter(c=>String((c.channel||c.id||'')).length===4);
    html=chs.length?chs.map(c=>tile({id:String(c.channel||c.id),name:c.name||'',isChannel:true,
      statusText:(c.member_count!=null?c.member_count+' 人在线':''),actLabel:'存台'})).join('')
      :'<div class="bank-empty">当前暂无活跃 4 位公共频道<br>切到「频道·4/5位」输入任意 4 位数字即可开启公共聊天</div>';
    footText='公频·4位';
  } else {
    $('bankTitle').textContent='寻呼台';
    const chs=activeChannels.filter(c=>String((c.channel||c.id||'')).length===5);
    html=chs.length?chs.map(c=>tile({id:String(c.channel||c.id),name:c.name||'',isChannel:true,
      statusText:(c.member_count!=null?c.member_count+' 人在线':''),actLabel:'存台'})).join('')
      :'<div class="bank-empty">暂无公开 5 位专属频道</div>';
    footText='专频·5位';
  }
  list.innerHTML=iconize(html);foot.textContent=footText;
  [...list.querySelectorAll('.tile')].forEach(el=>{
    const id=el.dataset.id;
    el.onclick=e=>{
      if(e.target.closest('.act'))return;
      if(!id)return;
      selectTarget(id,el.dataset.kind==='plaza'?peerStatuses[id]:'');
    };
    const a=el.querySelector('.act');
    if(a)a.onclick=e=>{e.stopPropagation();openContactEdit(id,/^\d{4,5}$/.test(id));};
  });
}
function selectTarget(id,st){
  const isCh=/^\d{4,5}$/.test(id);
  mode=isCh?'channel':'direct';buffer=id;cfg.target=id;cfg.dialMode=mode;saveCfg();syncChannel();
  showDeck('keypad');updateUI();
  logx('在线台友快选（点击自动填号） · '+id,'g');
  if(!isCh)send({type:'query_status',ids:[id]});
}
$('bankRefresh').onclick=()=>{send({type:'query_plaza'});send({type:'query_status',ids:contacts.map(c=>c.id)});
  logx('刷新','g');};
$('fnContacts').onclick=()=>{if(deckView==='bank'&&!isPlazaTab())showDeck('keypad');
  else showDeck('bank','saved');};
$('fnPlaza').onclick=()=>{if(deckView==='bank'&&isPlazaTab())showDeck('keypad');
  else{showDeck('bank','plaza');send({type:'query_plaza'});}};

function openModal(html,dark){const m=$('modal');m.className='modal'+(dark?' dark':'')+' open';m.innerHTML=iconize(html);
  keyDetectOpen=false;keyWaiting=false;keyPending=null;
  $('mask').classList.add('open');}
function closeModal(){$('modal').classList.remove('open');$('mask').classList.remove('open');
  keyDetectOpen=false;keyWaiting=false;keyPending=null;
}
$('mask').onclick=()=>{closeModal();closeDrawer();};
