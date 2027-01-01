"use strict";
const TONE_NAME={CLASSIC:'经典手台',MOTOROLA_MDC:'摩托 TRBO',MOTOROLA_ASTRO:'摩托 ASTRO'};

const SKIN_LIST=[['RETRO_GREEN','黑钛·复古绿'],['AMBER_GLOW','黑钛·琥珀黄'],
  ['CERAMIC_BLUE','白质·千禧蓝'],['CERAMIC_PINK','白质·千禧粉']];
const SKIN_NAME=Object.fromEntries(SKIN_LIST);
const STATUS_PRESETS=[['呼我',''],['BB我',''],['摸鱼',''],['搬砖',''],['开车',''],
  ['出差',''],['干饭',''],['勿扰',''],['下雪了','❄ '],['下雨了','☂ '],['天晴了','☀ ']];
const FUN_SLOTS=[['RETRO_CAMERA','复古胶片相机','四台复古相机与 VHS-89 录像机'],
  ['RETRO_TV','复古电视机','支持本地直播源']];
const FUN_NAME=Object.fromEntries(FUN_SLOTS.map(x=>[x[0],x[1]]));
const KEY_SLOTS=[['PTT','PTT 发射'],['CHANNEL','频道键'],['VOL_UP','音量加'],['VOL_DOWN','音量减']];
const KEY_NAME=Object.fromEntries(KEY_SLOTS);
const SET_GROUPS=[
  {g:'使用偏好',items:[
    ['PROFILE','呼号设置','本机 6 位号码'],
    ['SOUND','对讲与声音','对讲与 BB 机音效'],
    ['SKIN','外观与主题','机身主题皮肤']]},
  {g:'功能',items:[
    ['PAGER','BB 机与消息','新消息提示音'],
    ['FMTIMER','FM 与关机定时','未开启']]},
  {g:'WHAT BB 实验室',items:[
    ['FUN','复古娱乐','切换右侧复古娱乐模块']]},
  {g:'系统',items:[
    ['KEYS','实体按键映射','启用实体按键'],
    ['NETWORK','后台运行与连接','刷新重连对讲频道']]},
  {g:'',items:[
    ['ABOUT','关于 WHAT BB','当前版本 __WHATBB_VERSION__']]}
];
const SET_TITLES={PROFILE:'呼号设置',SOUND:'对讲与声音',SKIN:'外观与主题',
  PAGER:'BB 机与消息',FMTIMER:'FM 与关机定时',FUN:'复古娱乐',KEYS:'实体按键映射',
  NETWORK:'后台运行与连接',ABOUT:'关于 WHAT BB'};
let setPageNow='HOME',setMore=true,drawerOpen=false,pendingSuggestedId='';

const setRow=(title,sub,ctrl)=>'<div class="setrow'+(ctrl&&ctrl.indexOf('seg3')>=0?' segrow':'')+'"><div class="tx">'+title+
  (sub?'<span class="sb">'+sub+'</span>':'')+'</div>'+(ctrl||'')+'</div>';
const setRowWide=(title,sub,ctrl)=>setRow(title,sub,ctrl).replace('class="setrow"','class="setrow widerow"');
const setSw=(k,on)=>'<label class="sw2"><input type="checkbox" data-set="'+k+'"'+(on?' checked':'')+'><i></i></label>';
const setSeg=(k,opts,cur)=>'<div class="seg3">'+opts.map(o=>'<button data-seg="'+k+'" data-v="'+o[0]+'"'+
  (cur===o[0]?' class="act"':'')+'>'+o[1]+'</button>').join('')+'</div>';
const setPage=(id,inner)=>'<div class="setpage" id="pg_'+id+'" data-page="'+id+'">'+
  '<div class="setgroup">'+SET_TITLES[id]+'</div>'+inner+'</div>';

function buildSetGroups(){
  $('setGroups').innerHTML=SET_GROUPS.map((g,gi)=>
    '<div data-gi="'+gi+'">'+(g.g?'<div class="setgroup">'+g.g+'</div>':'')+'<div class="setlist">'+
    g.items.map(it=>'<div class="setitem" data-page="'+it[0]+'"><span class="ic">·</span>'+
      '<span class="tx">'+it[1]+'<span class="sb">'+it[2]+'</span></span>'+
      '<span class="val" data-val="'+it[0]+'"></span><span class="ar">›</span></div>').join('')+
    '</div></div>').join('');
  [...$('setGroups').querySelectorAll('.setitem')].forEach(el=>el.onclick=()=>showSetPage(el.dataset.page));
}
function buildSetPages(){
  const P_=[];

  P_.push(setPage('PROFILE',
    '<div class="sethead"><div class="l1">WHAT BB   /   呼号设置</div>'+
    '<div class="l2"><span id="headId2">--- ---</span><span id="headStatus2">未设状态</span></div></div>'+
    '<div class="setlist">'+
      setRow('本机 6 位号码','修改号码','<input class="fld2" id="cfgId" inputmode="numeric" maxlength="6">')+
      '<div class="setrow"><div class="tx">我的状态 · 台友可见'+
        '<span class="sb" id="statusNow">当前：未设置</span></div>'+
        '<button class="bk ico" id="btnClearStatus" title="清除状态" aria-label="清除状态" style="display:none">'+svgIco('clear')+'</button></div>'+
      '<div class="setchips" id="statusChips"></div>'+
      setRow('性别标识','不展示 / ♂ 男 / ♀ 女',
        setSeg('gender',[['HIDDEN','不展示'],['MALE','♂ 男'],['FEMALE','♀ 女']],S().gender))+
      setRow('展示我的归属地','<span id="regionSub"></span>',setSw('showRegion',S().showRegion))+
    '</div>'+
    '<p class="setstat">呼号统一由系统随机分配，已关闭自助改号与随机摇号功能。</p>'+
    '<button class="btn" id="btnSave">保存设置</button>'+
    '<button class="btn" id="btnDeviceManage">登录设备管理</button>'+
    '<button class="btn" id="btnUseSuggested" style="display:none">采用服务端建议号</button>'+
    '<p class="note" id="cfgDirNote"></p>'));

  P_.push(setPage('SOUND',
    '<div class="setlist">'+
      setRow('对讲与 BB 机音效','按麦、松麦、BB 寻呼及电视桌台互动音效',setSw('sfx',S().sfx))+
      setRow('麦克风增强','自动提高轻声说话时的音量，减少大声时的破音。更改后下次按麦生效。',setSw('micBoost',S().micBoost))+
      setRow('发射提示音风格','切换按麦起始音与松麦尾音；摩托模式自带经典许可起始音，松麦将 MDC-1200 蛙叫随语音发给对方（点击试听完整效果）',
        setSeg('pttEndTone',[['CLASSIC','经典手台'],['MOTOROLA_MDC','摩托 TRBO'],['MOTOROLA_ASTRO','摩托 ASTRO']],S().pttEndTone))+
      setRow('手台人声滤波','300Hz–3400Hz 模拟真实对讲机清晰人声',setSw('voiceFilter',S().voiceFilter))+
      setRow('按键反馈音','跟随电台总音效开关',setSw('keySound',S().keySound))+
      setRow('频道语音播报','切台成功后用 Edge 神经语音读出号码和名称',
        setSw('voiceBroadcast',S().voiceBroadcast))+
      setRow('播报语音','Microsoft Edge 大声朗读的同款在线神经语音',
        setSeg('ttsVoice',TTS_VOICES,S().ttsVoice))+
    '</div><button class="btn" id="btnTryTone">点击试听完整效果</button>'+
    '<button class="btn" id="btnTryBroadcast">试听播报</button>'));

  P_.push(setPage('SKIN',
    '<div id="themeCenterMount"></div>'+
    '<div class="setlist">'+
      setRow('主题动效','LCD 装饰、天气和满屏粒子，不影响对讲提示',setSw('effects',S().effects))+
      setRow('BB 消息主题音效','收发 BB 消息时使用主题专属提示音。关闭后使用 WHAT BB 内置提示音。',setSw('themePagerSfx',S().themePagerSfx))+
    '</div>'));

  P_.push(setPage('PAGER',
    '<div class="setlist">'+
      setRow('新消息提示音','收到 BB 消息时播放寻呼音',setSw('pagerSound',S().pagerSound))+
      setRow('WHAT BB 寻呼机来信提醒','后台收到 BB 机消息时弹出横幅提醒（配合复古嘀嘀声）',
        setSw('browserNotify',S().browserNotify))+
    '</div><p class="setstat" id="pagerSfxNote">仅在电台待机时提醒。静音或关机时保持安静。</p>'+
    '<button class="btn" id="btnAskNotify">授权浏览器通知</button>'));

  P_.push(setPage('FMTIMER',
    '<div class="setlist">'+
      setRow('FM 与关机定时','定时启动播放当前电台。仅待机或静音时生效，通话、电视播放或关机时跳过。定时关机只关闭 WHAT BB。系统限制后台运行时，任务可能延迟或跳过。','')+
      setRow('定时','单次倒计时 · 点选即开启',
        setSeg('fmTimerKind',[['RADIO','启动 FM'],['OFF','定时关机']],S().fmTimerKind))+
      '<div class="setrow"><div class="tx">倒计时<span class="sb" id="fmTimerMin">30 分钟</span></div>'+
        '<button class="bk ico" id="btnFmMinus" title="减少分钟" aria-label="减少分钟">'+svgIco('minus')+'</button>'+
        '<button class="bk ico" id="btnFmPlus" title="增加分钟" aria-label="增加分钟">'+svgIco('plus')+'</button></div>'+
      setRow('重复','',setSeg('fmTimerDay',[['TODAY','今天'],['TOMORROW','明天'],['DAILY','每天重复']],S().fmTimerDay))+
      '<p class="setstat" id="fmTimerState">未开启</p>'+
    '</div>'+
    '<button class="btn primary" id="btnFmTimerOn">开启定时</button>'+
    '<button class="btn" id="btnFmTimerOff">取消定时</button>'+
    '<button class="btn" id="btnFmTimerSave">保存修改</button>'));

  P_.push(setPage('NETWORK',
    '<div class="setlist">'+
      setRow('断线自动重连','','<label class="sw2"><input type="checkbox" id="cfgAuto"><i></i></label>')+
      setRow('麦克风已授权','授权麦克风','<button class="bk" id="btnMic">授权麦克风</button>')+
      setRowWide('中转服务器地址','','<input class="fld2 wide" id="cfgUrl" spellcheck="false">')+
      setRowWide('设备 token','','<input class="fld2 wide" id="cfgToken" spellcheck="false">')+
      setRowWide('access_key','','<input class="fld2 wide" id="cfgKey" spellcheck="false">')+
    '</div>'+
    '<button class="btn primary" id="btnConn">刷新重连对讲频道</button>'+
    '<button class="btn" id="btnDisc">断开</button>'+
    '<button class="btn danger" id="btnQuit">退出服务（关闭程序）</button>'+
    '<p class="note" id="modeNote"></p>'+
    '<div class="setgroup">查看后台运行诊断（连接 / 心跳 / 锁状态）</div>'+
    '<div class="setlog log" id="log"></div>'));

  P_.push(setPage('ABOUT',
    '<div class="sethead"><div class="l1">关于 WHAT BB</div>'+
    '<div class="l2"><span>当前版本 __WHATBB_VERSION__</span><span class="beta">BETA</span></div>'+
    '<div class="l3"><span>WHAT BB 实验室</span><span>UHF·FM·BB</span></div></div>'+
    '<div class="setlist">'+setRow('检查更新','支持应用内一键检测并下载新版',
      '<button class="bk ico" id="btnUpdate" title="检查更新" aria-label="检查更新">'+svgIco('refresh')+'</button>')+
      '<div class="setrow" id="adminRow" style="display:none"><div class="tx">管理员模式已开启'+
        '<span class="sb" id="adminInfo">管理员改号</span></div>'+
        '<button class="bk" id="btnAdminChange">管理员改号</button>'+
        '<button class="bk ico" id="btnAdminExit" title="退出管理" aria-label="退出管理">'+svgIco('exit')+'</button></div>'+
      '<div class="setrow"><div class="tx">电台直读上麦（511314）'+
        '<span class="sb" id="adminDirect">管理员直读上麦：关闭（正常点歌/互动）</span></div>'+
        '<button class="bk ico" id="btnAdminDirect" title="直读开" aria-label="直读开" style="display:none">'+svgIco('mic')+'</button></div>'+
      '<p class="setstat" id="adminDirectTip" style="display:none">点此开启</p>'+
      '<div class="setrow"><div class="tx">WHAT BB 官网'+
        '<span class="sb">APP 备案号 · 皖ICP备14019639号-6A</span></div>'+
        '<button class="bk" id="btnOfficialSite">在浏览器中打开</button></div>'+
    '</div>'+
    '<button class="btn" id="btnAdminVerify">管理员模式验证</button>'+
    '<p class="setstat" id="updateNote">点击检查更新，从 GitHub 获取最新版本</p>'+
    '<p class="setstat">熟悉的呼号，熟悉的声音。无论在哪一台设备上，按下 PTT。<br>这里是 WHAT BB，收到请回答。</p>'));

  P_.push(setPage('FUN',
    '<div class="setlist">'+
      setRow('功能栏显示复古娱乐按钮','切换右侧复古娱乐模块',setSw('showFunBtn',S().showFunBtn))+
      '<div class="setlist" id="funSlots"></div>'+
      '<div class="setrow"><div class="tx">下方选择默认功能，长按机身快捷键也可以切换。'+
        '<span class="sb">点按即可打开并设为默认；随时长按功能栏按钮或在「设置 → 复古娱乐」中更换。</span></div></div>'+
    '</div>'+
    '<button class="btn" id="btnFunOpen">打开 · <span id="funOpenName"></span></button>'+
    '<p class="setstat" id="funNote"></p>'));

  P_.push(setPage('KEYS',
    '<div class="setlist">'+
      setRow('启用实体按键','仅在前台电台界面响应。设置、输入、锁屏和后台暂停映射。',setSw('hwKeys',S().hwKeys))+
      setRow('隐藏屏幕 PTT 键','',setSw('hidePtt',S().hidePtt))+
      setRow('PTT 操作方式','仅影响实体 PTT。单次最多 60 秒，离开电台界面自动结束。',
        setSeg('pttKeyMode',[['HOLD','按住'],['TOGGLE','切换']],S().pttKeyMode))+
      setRow('按键反馈音','跟随电台总音效开关',setSw('keySound',S().keySound))+
    '</div>'+
    '<button class="btn" id="btnTryBroadcast2">试听播报</button>'+
    '<div class="setgroup">按键检测工具</div>'+
    '<div class="setstat" id="keyMapList"></div>'+
    '<button class="btn" id="btnKeyDetect">按键检测工具</button>'+
    '<button class="btn" id="btnKeyBind">改绑到当前功能</button>'+
    '<button class="btn" id="btnKeyConfirm">确认绑定</button>'+
    '<button class="btn" id="btnKeyRedetect">重新识别</button>'+
    '<button class="btn" id="btnKeyUnbind">解除当前绑定</button>'+
    '<button class="btn" id="btnKeyReset">重置按键映射</button>'+
    '<p class="setstat">建议先检测设备的 PTT 键和频道键。若按下后没有反应，系统可能未向应用传递该按键。</p>'+
    '<p class="setstat">仅支持系统能交给应用的按键。返回、主页和电源键不可绑定。</p>'+
    '<p class="setstat">先点下方功能，再按设备上的键。音量键绑定后会替代原来的调音操作。</p>'+
    '<p class="setstat">频道键按「已存台」顺序循环。</p>'+
    '<p class="setstat">电台界面仅用实体键发射。关闭映射或解除绑定后自动恢复。</p>'+
    '<p class="setstat">请先启用实体按键并绑定 PTT。</p>'));
  $('setPages').innerHTML=iconize(P_.join(''));
  logEl=$('log');
}
function showSetPage(id){
  setPageNow=id;
  $('setHome').classList.toggle('act',id==='HOME');
  [...$('setPages').children].forEach(p=>p.classList.toggle('act',p.dataset.page===id));
  $('setTitle').textContent=id==='HOME'?'设置':'WHAT BB   /   '+SET_TITLES[id];
  document.querySelector('.setbody').scrollTo(0,0);
  refreshSetValues();
  if(typeof renderSkinPageLive==='function')renderSkinPageLive();
}
function refreshSetValues(){
  $('headId').textContent=cfg.id||'--- ---';
  $('headStatus').textContent=S().statusTag||'未设状态';
  const h2=$('headId2'),hs=$('headStatus2');
  if(h2)h2.textContent=cfg.id||'--- ---';if(hs)hs.textContent=S().statusTag||'未设状态';
  const vals={PROFILE:cfg.id,
    SOUND:S().sfx?('已开启 · '+TONE_NAME[S().pttEndTone]):'关闭',SKIN:SKIN_NAME[S().lcdTheme]||'黑钛·复古绿',
    PAGER:S().pagerSound?'已开启':'关闭',FUN:FUN_NAME[S().funSlot]||'复古胶片相机',
    FMTIMER:fmTimerStateText(),KEYS:Object.keys(S().keyMap||{}).length?('已绑定 '+Object.keys(S().keyMap).length+' 个'):'未设置',
    NETWORK:connected?'已连接':'未连接',ABOUT:'__WHATBB_VERSION__'};
  document.querySelectorAll('[data-val]').forEach(e=>e.textContent=vals[e.dataset.val]||'');
  const pn=$('pagerSfxNote');
  if(pn)pn.textContent=S().sfx?'仅在电台待机时提醒。静音或关机时保持安静。':'对讲与声音中的总音效已关闭';
  const st=S().statusTag||'';
  const sn=$('statusNow');if(sn){sn.textContent='当前：'+(st||'未设置');
    sn.style.color=statusTagColor(st);}
  const cb=$('btnClearStatus');if(cb)cb.style.display=st?'':'none';
  const rs=$('regionSub');
  if(rs){const rg=myRegion||S().myRegion||'';
    rs.textContent=S().showRegion
      ?(rg?'已开启 · 发言屏、BB消息与频道列表展示「'+rg+'」（广场不显示）':'识别中...')
      :(rg?'默认关闭 · 开启后将展示「'+rg+'」':'默认关闭 · 仅在开启后于发言屏、BB消息与频道列表展示');}
  const ar=$('adminRow');if(ar)ar.style.display=S().adminUnlocked?'':'none';
  const ai=$('adminInfo');
  if(ai)ai.textContent='管理员改号'+(adminIds.length?' · 管理员 '+adminIds.length+(adminMax?'/'+adminMax:''):'')+
    (adminScopes.length?' · 你是频道管理员'+(adminScopes.length?' ('+adminScopes.join(',')+')':''):'');
  const ad=$('adminDirect');
  if(ad)ad.textContent=adminDirectOn?'管理员直读上麦：已开启（小夏原话直读）'
    :'管理员直读上麦：关闭（正常点歌/互动）';
  const abd=$('btnAdminDirect'),adt=$('adminDirectTip');
  if(abd)abd.style.display=S().adminUnlocked?'':'none';
  if(adt)adt.style.display=S().adminUnlocked?'':'none';
  const av=$('btnAdminVerify');if(av)av.style.display=S().adminUnlocked?'none':'';
  const fo=$('funOpenName');if(fo)fo.textContent=FUN_NAME[S().funSlot]||'';
  $('btnSetMore').textContent=setMore?'收起更多设置':'显示全部设置';
  renderStatusChips();renderFunSlots();renderKeyMap();applyKeysVisual();
  SET_GROUPS.forEach((g,gi)=>{
    const el=$('setGroups').querySelector('[data-gi="'+gi+'"]');
    if(el)el.style.display=(!setMore&&gi>0)?'none':'';
  });
  const ub=$('btnUpdate');if(ub)ub.disabled=false;
  const fm=$('fmTimerState');if(fm)fm.textContent=fmTimerStateText();
  const fmn=$('fmTimerMin');if(fmn)fmn.textContent=(Number(S().fmTimerMin)||30)+' 分钟';
}
function syncSegUI(){
  document.querySelectorAll('[data-seg]').forEach(e=>e.classList.toggle('act',e.dataset.v===S()[e.dataset.seg]));
}
function setPref(k,v){S()[k]=v;saveCfg();syncSegUI();applySetVisual();refreshSetValues();
  flushRemote(true);
  if(['statusTag','gender','showRegion'].includes(k)&&connected){send(profileMsg());
    logx('我的资料已同步 · '+[S().statusTag||'未设状态',S().gender,
      S().showRegion?'展示归属地':'不展示归属地'].join(' / '),'g');}
  if(k==='pttEndTone'){sfxTone('down');logx('发射提示音风格 · '+TONE_NAME[v],'g');}
  if(k==='ttsVoice')logx('播报语音 · '+TTS_NAME[v],'g');
  if(k==='lcdTheme'){
    S().active_cloud_theme_id='';S().personal_v2_active_theme='';S().lcd_theme=v;
    saveCfg();if(typeof themeApplyVisual==='function')themeApplyVisual();
    sfxTone('key');logx('机身主题皮肤 · '+SKIN_NAME[v],'g');
  }
  if(k==='browserNotify'&&v)askNotify();
  if(k==='keySound'&&v)sfxTone('key');
  if(k==='micBoost'){stopCapture();
    if(micStream){try{micStream.getTracks().forEach(t=>t.stop());}catch(e){}micStream=null;}
    logx('麦克风增强 · '+(v?'已开启':'已关闭')+'，下次按麦生效','g');}
  if(k==='themePagerSfx')logx('BB 消息主题音效 · '+(v?'主题专属提示音':'WHAT BB 内置提示音'),'g');
  if(k==='fmTimerMin')logx('定时 · '+(Number(v)||30)+' 分钟','g');}
function applySetVisual(){
  if(typeof themeApplyVisual==='function')themeApplyVisual();
  else document.documentElement.dataset.skin=S().lcdTheme||'RETRO_GREEN';
  document.body.classList.toggle('no-effects',!S().effects);
  if(typeof renderSkinPageLive==='function')renderSkinPageLive();
  const cap=window.__capNode;
  if(cap&&cap.port)cap.port.postMessage({filter:!!S().voiceFilter});
}
function statusTagColor(t){
  if(!t)return '#79838d';
  const p=STATUS_PRESETS.find(x=>x[0]===t);
  if(p&&p[1])return '#8ec7e8';
  return t==='勿扰'?'#e88b6a':'#d7e7a8';
}
function renderStatusChips(){
  const box=$('statusChips');if(!box)return;
  box.innerHTML=iconize(STATUS_PRESETS.map(x=>'<button class="chip'+(x[1]?' wx':'')+
    (S().statusTag===x[0]?' act':'')+'" data-st="'+x[0]+'">'+(x[1]||'')+x[0]+'</button>').join(''));
  [...box.querySelectorAll('[data-st]')].forEach(b=>b.onclick=()=>setPref('statusTag',b.dataset.st));
}
function renderFunSlots(){
  const box=$('funSlots');if(!box)return;
  box.innerHTML=FUN_SLOTS.map(x=>'<div class="setitem slot" data-slot="'+x[0]+'">'+
    '<span class="ic">·</span><span class="tx">'+x[1]+'<span class="sb">'+x[2]+'</span></span>'+
    (S().funSlot===x[0]?'<span class="val">默认</span>':'')+'<span class="ar">›</span></div>').join('');
  [...box.querySelectorAll('[data-slot]')].forEach(el=>el.onclick=()=>{
    setPref('funSlot',el.dataset.slot);logx('默认复古娱乐 · '+FUN_NAME[el.dataset.slot],'g');});
}
function applyKeysVisual(){
  document.body.classList.toggle('hide-ptt',!!S().hidePtt);
  const b=$('fnFun');if(b)b.style.display=S().showFunBtn?'':'none';
}
let keyBindSlot='PTT',keyPending=null,keyWaiting=false,keyDetectOpen=false,keyLog=[];
function renderKeyMap(){
  const el=$('keyMapList');if(!el)return;
  const km=S().keyMap||{};
  el.innerHTML=KEY_SLOTS.map(x=>'<div class="setrow" style="padding:6px 10px">'+
    '<div class="tx">'+x[1]+'</div><button class="bk" data-ks="'+x[0]+'">'+(km[x[0]]||'未设置')+'</button></div>').join('')+
    '<div class="setstat">当前功能：'+(KEY_NAME[keyBindSlot]||'PTT 发射')+'</div>';
  [...el.querySelectorAll('[data-ks]')].forEach(b=>b.onclick=()=>{keyBindSlot=b.dataset.ks;renderKeyMap();});
}
function keyModal(html,detect,wait){
  openModal('<h2>WHAT BB 按键检测 <button class="x ico" id="kdClose" title="关闭" aria-label="关闭">'+svgIco('close')+'</button></h2>'+html,true);
  keyDetectOpen=!!detect;keyWaiting=!!wait;keyPending=null;
  const c=$('kdClose');if(c)c.onclick=()=>{keyDetectOpen=false;keyWaiting=false;closeModal();};
}
function openKeyDetect(){
  keyLog=[];
  keyModal('<div class="mstate">此页不会发射或切台。按下并松开要测试的实体键。</div>'+
    '<div class="mstate">请在停车后按住同一个键 3 秒再松开，测试前先清空记录。</div>'+
    '<div class="mstate">若刚才一直按着，建议选择「重新识别」再试一次。</div>'+
    '<div class="mstate" id="kdState">等待按键…</div>'+
    '<div class="mstate" id="kdList">没有记录时，请检查设备是否允许第三方应用接收该按键。</div>'+
    '<div class="mrow"><button class="mbtn" id="kdCopy">复制检测报告</button>'+
    '<button class="mbtn" id="kdClear">清空</button></div>',true,false);
  $('kdCopy').onclick=()=>{
    const txt='WHAT BB 按键检测\n'+keyLog.join('\n');
    try{navigator.clipboard.writeText(txt);}catch(e){}
    logx('已复制设备型号和按键记录','g');};
  $('kdClear').onclick=()=>{keyLog=[];$('kdList').textContent='没有记录时，请检查设备是否允许第三方应用接收该按键。';
    $('kdState').textContent='等待按键…';};
}
function openKeyBind(){
  const km=S().keyMap||{},old=km[keyBindSlot];
  keyModal('<div class="mstate">先点下方功能，再按设备上的键。音量键绑定后会替代原来的调音操作。</div>'+
    '<div class="mstate">等待按键…</div>'+
    (old?'<div class="mstate">该键已绑定「'+old+'」。确认后会解除原绑定。</div>':'')+
    '<div class="mstate" id="kdState">等待按键…</div>'+
    '<div class="mrow"><button class="mbtn act" id="kdConfirm">确认绑定</button>'+
    '<button class="mbtn" id="kdRedetect">重新识别</button></div>',false,true);
  $('kdConfirm').onclick=confirmKeyBind;
  $('kdRedetect').onclick=openKeyBind;
}
function confirmKeyBind(){
  if(!keyPending){logx('等待按键…','w');return;}
  S().keyMap=Object.assign({},S().keyMap||{});
  S().keyMap[keyBindSlot]=keyPending;
  setPref('keyMap',S().keyMap);
  logx('该键已绑定「'+keyPending+'」。确认后会解除原绑定。','g');
  keyWaiting=false;keyPending=null;closeModal();renderKeyMap();refreshSetValues();
}
function resetKeyMap(){
  keyModal('<div class="mstate">清除全部绑定？</div>'+
    '<div class="mstate">所有实体按键将恢复系统行为，按键映射将关闭。</div>'+
    '<div class="mrow"><button class="mbtn act" id="kdYes">清除</button>'+
    '<button class="mbtn" id="kdNo">取消</button></div>',false,false);
  $('kdYes').onclick=()=>{S().keyMap={};setPref('keyMap',{});
    setPref('hwKeys',false);
    closeModal();renderKeyMap();refreshSetValues();logx('重置按键映射完成','g');};
  $('kdNo').onclick=()=>closeModal();
}

let fmTimerHandle=null;
function fmTimerStateText(){
  const t=S().fmTimer;
  return t&&t.on?((t.day==='DAILY'?'每天重复 · ':'')+(t.kind==='OFF'?'定时关机':'启动 FM')+' · '+t.min+' 分钟'):'未开启';
}
function fmTimerClear(){if(fmTimerHandle){clearTimeout(fmTimerHandle);fmTimerHandle=null;}}
function fmTimerFire(){
  const t=S().fmTimer;if(!t||!t.on)return;
  if(t.kind==='OFF'){setPower('off');logx('定时关机 · 已关闭 WHAT BB','w');}
  else if(state==='IDLE'&&cfg.power!=='off'&&!tvPlaying){
    const st=radioCur||(radioList&&radioList[0]);
    if(st)playRadio(st);
    logx('定时启动播放当前电台 · '+(st?st.name:'无电台源'),'g');
  }
  if(t.day==='DAILY'){
    t.at=Date.now()+t.min*60000;saveCfg();flushRemote(true);
    fmTimerHandle=setTimeout(fmTimerFire,t.min*60000);
  }else{t.on=false;saveCfg();flushRemote(true);fmTimerClear();}
  refreshSetValues();
}
function fmTimerApply(){
  fmTimerClear();const t=S().fmTimer;
  if(!t||!t.on)return;
  fmTimerHandle=setTimeout(fmTimerFire,Math.max(0,t.at-Date.now()));
}
function fmTimerStart(){
  const t={on:true,kind:S().fmTimerKind,day:S().fmTimerDay,min:Number(S().fmTimerMin)||30,at:0};
  let base=Date.now();
  if(t.day==='TOMORROW'){
    const d=new Date();d.setDate(d.getDate()+1);d.setHours(0,0,0,0);base=d.getTime();
  }
  t.at=base+t.min*60000;
  S().fmTimer=t;saveCfg();flushRemote(true);fmTimerApply();refreshSetValues();
  logx((t.kind==='OFF'?'定时关机':'定时启动播放当前电台')+' · 已开启 '+t.min+' 分钟','g');
}
function fmTimerCancel(){
  S().fmTimer={on:false};saveCfg();flushRemote(true);fmTimerClear();refreshSetValues();
  logx('取消定时','g');
}
