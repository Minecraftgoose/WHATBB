"use strict";
let radioList=[],radioFilter='推荐',radioQuery='',radioCur=null,radioPlaying=false,radioHls=null,radioOpen=false,radioPausedByPtt=false;
const radioTags=['推荐','全部','新闻综合','交通生活','音乐文艺','电视伴音','有声专题','自然氛围','音乐情感'];
const radioFallback=[{id:'whatbb_official_radio',freq:99.9,freq_display:'WHAT BB',name:'WHAT BB官方电台',tag:'音乐情感',url:'https://whatbb.live/whatbb/radio/live.mp3',recommended:true}];
async function loadRadio(){try{const r=await fetch('/api/radio');radioList=await r.json();}catch(e){radioList=radioFallback;}
  if(!Array.isArray(radioList)||!radioList.length)radioList=radioFallback;}
function radioFiltered(){
  const q=radioQuery.trim().toLowerCase();
  return radioList.filter(x=>{
    if(radioFilter==='推荐'&&!x.recommended)return false;
    if(radioFilter!=='推荐'&&radioFilter!=='全部'&&x.tag!==radioFilter)return false;
    if(q&&!(String(x.name)+' '+String(x.freq_display)+' '+String(x.tag)+' '+String(x.freq)).toLowerCase().includes(q))return false;
    return true;});
}
function radioVolume(){const v=Number(S().radioVolume);return isNaN(v)?80:Math.max(0,Math.min(100,v));}
function renderRadioNow(){
  const n=$('rdNow'),f=$('rdFreq'),s=$('rdState');if(!n)return;
  if(radioCur){n.innerHTML=iconize(esc((radioPlaying?'▶ ':'')+radioCur.name));f.textContent=radioCur.freq_display||'FM';}
  else{n.textContent='未收听 · 点下方列表选台';f.textContent='FM --';}
  if(s)s.textContent=radioPlaying?(radioPausedByPtt?'已为发射让路':'正在收听'):'待机';
}
function renderRadioList(){
  const tags=$('rdTags'),box=$('rdList');if(!tags||!box)return;
  tags.innerHTML=radioTags.map(t=>'<button data-t="'+esc(t)+'" class="'+(radioFilter===t?'act':'')+'">'+esc(t)+'</button>').join('');
  [...tags.children].forEach(b=>b.onclick=()=>{radioFilter=b.dataset.t;renderRadioList();renderRadioNow();});
  const l=radioFiltered(),show=l.slice(0,200);
  box.innerHTML=show.map(x=>'<div class="rd-item'+(radioCur&&radioCur.id===x.id?' act':'')+'" data-id="'+esc(x.id)+'">'+
    '<span class="fr">'+esc(x.freq_display||'')+'</span><span class="nm">'+esc(x.name||'')+'</span><span class="tg">'+esc(x.tag||'')+'</span></div>').join('')+
    (show.length?'':'<div class="rd-tip" style="padding:10px">没有匹配的电台，换个关键词试试</div>');
  [...box.querySelectorAll('.rd-item')].forEach(e=>e.onclick=()=>playRadio(l.find(x=>x.id===e.dataset.id)));
  const tip=$('rdTip');if(tip)tip.textContent='共 '+l.length+' 个电台'+(l.length>200?'，仅显示前 200 个，请搜索缩小范围':'')+' · 点列表选台，返回对讲即停播';
}
function stopRadio(){
  const a=$('radioAudio');
  try{a.pause();}catch(e){}
  if(radioHls){try{radioHls.destroy();}catch(e){}radioHls=null;}
  try{a.removeAttribute('src');a.load();}catch(e){}
  radioPlaying=false;radioCur=null;radioPausedByPtt=false;
  renderRadioNow();updateUI();
}
function playRadio(st){
  if(!st||!st.url)return;
  if(tvOpen)closeTV();
  if(camOpen)closeCamera();
  const a=$('radioAudio');
  try{a.pause();}catch(e){}
  if(radioHls){try{radioHls.destroy();}catch(e){}radioHls=null;}
  try{a.removeAttribute('src');a.load();}catch(e){}
  radioCur=st;radioPlaying=true;radioPausedByPtt=false;
  a.volume=radioVolume()/100;
  const proxied='/api/radio/proxy?u='+encodeURIComponent(st.url);
  if(/\.m3u8(\?|#|$)/i.test(st.url)){
    if(typeof Hls==='undefined'||!Hls.isSupported()){logx('当前浏览器不支持 HLS 电台流','e');radioPlaying=false;radioCur=null;}
    else{
      radioHls=new Hls({enableWorker:false,lowLatencyMode:false,maxBufferLength:15});
      radioHls.loadSource(proxied);radioHls.attachMedia(a);
      radioHls.on(Hls.Events.MANIFEST_PARSED,()=>{a.play().catch(()=>{});});
      radioHls.on(Hls.Events.ERROR,(ev,d)=>{if(d&&d.fatal){logx('电台流加载失败 · '+String(d.details||''),'e');radioPlaying=false;renderRadioNow();updateUI();}});
    }
  }else{a.src=proxied;a.play().catch(()=>{});}
  sfxTone('key');logx('电台收听 · '+st.name+' ('+st.freq_display+')','g');
  renderRadioNow();renderRadioList();updateUI();
}
function radioStep(d){
  const l=radioFiltered();if(!l.length)return;
  let i=radioCur?l.findIndex(x=>x.id===radioCur.id):-1;
  i=(i+d+l.length)%l.length;playRadio(l[i]);
}
function openRadio(){
  closeModal();closeDrawer();
  if(tvOpen)closeTV();
  if(camOpen)closeCamera();
  radioOpen=true;
  document.querySelector('.rig').dataset.radio='on';
  camMarkFn();
  $('rdBack').onclick=closeRadio;
  $('rdSong').onclick=()=>{logx('官方电台 DJ 511314 · 主播小夏会读出点歌与寄语','g');openCompose('511314');};
  $('rdStop').onclick=stopRadio;
  $('rdPrev').onclick=()=>radioStep(-1);
  $('rdNext').onclick=()=>radioStep(1);
  $('rdVol').value=radioVolume();$('rdVolVal').textContent=radioVolume()+'%';
  $('rdVol').oninput=e=>{const v=Number(e.target.value);$('radioAudio').volume=v/100;$('rdVolVal').textContent=v+'%';};
  $('rdVol').onchange=e=>{S().radioVolume=Number(e.target.value);saveCfg();flushRemote(true);};
  $('rdSearch').value=radioQuery;
  $('rdSearch').oninput=e=>{radioQuery=e.target.value;renderRadioList();};
  $('rdCustom').value=S().radioCustom||'';
  $('rdPlayCustom').onclick=()=>{
    const u=$('rdCustom').value.trim();
    if(!/^https?:\/\//i.test(u)){logx('自定义源需以 http:// 或 https:// 开头','w');return;}
    setPref('radioCustom',u);
    playRadio({id:'custom',name:'自定义源',freq_display:'USER',tag:'自定义',url:u});
  };
  $('rdClearCustom').onclick=()=>{setPref('radioCustom','');$('rdCustom').value='';};
  $('rdCount').textContent=radioList.length||615;
  renderRadioNow();renderRadioList();
  logx('FM 网络收音机 · 615 个秒开电台','g');
}
function closeRadio(){
  radioOpen=false;delete document.querySelector('.rig').dataset.radio;
  stopRadio();camMarkFn();fitKeys();logx('已返回对讲待机','g');updateUI();
}
$('fnRadio').onclick=async()=>{if(radioOpen){closeRadio();return;}
  if(!radioList.length)await loadRadio();openRadio();};

let tvList=[],tvFilter='全部',tvQuery='',tvCur=null,tvPlaying=false,tvHls=null,tvOpen=false,tvPausedByPtt=false;
function tvVolume(){const v=Number(S().tvVolume);return isNaN(v)?80:Math.max(0,Math.min(100,v));}
function tvApplyVolume(){const v=tvVid();if(!v)return;
  v.volume=tvVolume()/100;v.muted=!!S().tvMuted;}
function tvTryPlay(v){if(!v)return;
  const p=v.play();if(!p||!p.catch)return;
  p.catch(e=>{if(e&&e.name==='NotAllowedError'&&!v.muted){
    S().tvMuted=true;saveCfg();flushRemote(true);renderTVVol();
    v.play().catch(()=>{});
    logx('浏览器拦截自动播放有声视频 · 点「取消静音」即可出声','w');}});}
function renderTVVol(){const r=$('tvVol'),val=$('tvVolVal'),m=$('tvMute'),n=tvVolume(),muted=!!S().tvMuted;
  if(r)r.value=n;if(val)val.textContent=n+'%'+(muted?' · 静音':'');
  if(m){m.innerHTML=iconize(esc(muted?'🔇 取消静音':'🔊 静音'));m.classList.toggle('act',muted);}
  tvApplyVolume();}
function tvFullEl(){return $('tvPanel').classList.contains('tv-webfull');}
function tvExitFull(){const el=$('tvPanel');
  if(!el.classList.contains('tv-webfull'))return;
  el.classList.remove('tv-webfull');document.documentElement.classList.remove('tv-webfull');
  renderTVFull();logx('已退出网页全屏','g');}
function tvToggleFull(){const el=$('tvPanel');
  if(tvFullEl()){tvExitFull();return;}
  el.classList.add('tv-webfull');document.documentElement.classList.add('tv-webfull');
  try{if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();}catch(e){}
  renderTVFull();logx('视频画面已铺满网页 · Esc 或点「退出全屏」返回','g');}
function renderTVFull(){const b=$('tvFullBtn');if(b)b.textContent=tvFullEl()?'退出全屏':'网页全屏';}
async function loadTV(){try{const r=await fetch('/api/tv');tvList=await r.json();}catch(e){tvList=[];}
  if(!Array.isArray(tvList))tvList=[];}
function tvAll(){return tvList.concat(tvCustom);}
function tvGroups(){return ['全部',...[...new Set(tvAll().map(x=>x.group||'自定义'))].slice(0,12)];}
function tvFiltered(){const q=tvQuery.trim().toLowerCase();
  return tvAll().filter(x=>(tvFilter==='全部'||(x.group||'自定义')===tvFilter)&&
    (!q||(String(x.name)+' '+String(x.channel_label||'')+' '+String(x.group||'')).toLowerCase().includes(q)));}
function tvProxy(u,ua){return '/api/radio/proxy?u='+encodeURIComponent(u)+(ua?'&ua='+encodeURIComponent(ua):'');}
function tvVid(){return $('tvScreen');}
function stopTV(){const v=tvVid();if(v){try{v.pause();}catch(e){}
  try{v.removeAttribute('src');v.load();}catch(e){}}
  if(tvHls){try{tvHls.destroy();}catch(e){}tvHls=null;}
  tvPlaying=false;tvPausedByPtt=false;renderTVNow();updateUI();}
function renderTVNow(){const n=$('tvNow'),f=$('tvOff'),p=$('tvPower');if(!n)return;
  const label=tvCur?(tvCur.name||'自定义直播源')+'  '+(tvCur.channel_label||''):'TV STANDBY';
  n.innerHTML=iconize(esc(tvPlaying?'▶ '+label:label));
  if(f)f.textContent=tvPlaying?'':(tvCur?'已关机 · 点「开机」或播放键开机':'TV STANDBY · 点电源或播放键开机');
  if(p){p.textContent=tvPlaying?'关机':'开机';p.classList.toggle('act',!tvPlaying);}}
function tvPower(){
  if(tvPlaying){stopTV();logx('电视已关机 · TV STANDBY','w');return;}
  const l=tvFiltered(),ch=(tvCur&&l.some(x=>x.url===tvCur.url))?tvCur:(l[0]||tvAll()[0]);
  if(ch)playTV(ch);
  else logx('暂无电视频道，请先导入直播源','w');}
function renderTVList(){const g=$('tvTags'),box=$('tvList');if(!g||!box)return;
  g.innerHTML=tvGroups().map(t=>'<button data-t="'+esc(t)+'" class="'+(tvFilter===t?'act':'')+'">'+esc(t)+'</button>').join('');
  [...g.children].forEach(b=>b.onclick=()=>{tvFilter=b.dataset.t;renderTVList();});
  const l=tvFiltered(),show=l.slice(0,120);
  box.innerHTML=show.map((x,i)=>'<div class="tv-item'+(tvCur&&tvCur.url===x.url?' act':'')+'" data-i="'+i+'">'+
    '<span class="ch">'+esc(x.channel_label||'CH')+'</span><span class="nm">'+esc(x.name||'')+'</span>'+
    '<span class="gp">'+esc(x.group||'自定义')+'</span></div>').join('')+
    (show.length?'':'<div class="rd-tip" style="padding:10px">未找到匹配的电台，试试换个关键词</div>');
  [...box.querySelectorAll('.tv-item')].forEach(e=>e.onclick=()=>playTV(l[Number(e.dataset.i)]));
  const tip=$('tvTip');if(tip)tip.textContent='共 '+l.length+' 个电视频道 · 支持本地直播源';}
function playTV(ch){if(!ch||!ch.url)return;
  if(radioOpen)closeRadio();
  const v=tvVid();if(v){try{v.pause();}catch(e){}
    try{v.removeAttribute('src');v.load();}catch(e){}tvApplyVolume();}
  if(tvHls){try{tvHls.destroy();}catch(e){}tvHls=null;}
  tvCur=ch;tvPlaying=true;tvPausedByPtt=false;
  const src=tvProxy(ch.url,ch.user_agent||'');
  if(/\.m3u8(\?|#|$)/i.test(ch.url)||/\.php|\/live\//i.test(ch.url)){
    if(typeof Hls==='undefined'||!Hls.isSupported()){logx('该直播源格式暂不支持，请切换其他频道','e');tvPlaying=false;tvCur=null;}
    else{tvHls=new Hls({enableWorker:false,lowLatencyMode:false,maxBufferLength:15});
      tvHls.loadSource(src);tvHls.attachMedia(v);
      tvHls.on(Hls.Events.MANIFEST_PARSED,()=>{tvTryPlay(v);});
      tvHls.on(Hls.Events.ERROR,(ev,d)=>{if(d&&d.fatal){logx('信号弱或直播源暂不可达 · '+String(d.details||''),'e');
        tvPlaying=false;renderTVNow();updateUI();}});}}
  else if(v){v.src=src;tvTryPlay(v);}
  sfxTone('key');logx('打开电视机 · '+(ch.name||'自定义')+' ('+(ch.channel_label||'CH')+')','g');
  renderTVNow();renderTVList();updateUI();}
function tvStep(d){const l=tvFiltered();if(!l.length)return;
  let i=tvCur?l.findIndex(x=>x.url===tvCur.url):-1;i=(i+d+l.length)%l.length;playTV(l[i]);}
function parseTVSource(text){const out=[],lines=String(text||'').split(/\r?\n/);let name='';
  for(const raw of lines){const ln=raw.trim();if(!ln)continue;
    if(ln.startsWith('#EXTINF')){const m=ln.match(/tvg-name="([^"]+)"/)||ln.match(/,(.+)$/);
      name=m?(m[1]||'').trim():'';continue;}
    if(ln.startsWith('#'))continue;
    if(/^https?:\/\//i.test(ln)){out.push({id:'custom_'+out.length+'_'+Date.now(),
      channel_label:'CH '+(out.length+1),name:name||('导入频道 '+(out.length+1)),
      group:'自定义',url:ln,user_agent:''});name='';}
    else if(ln.includes(',')&&/^https?:\/\//i.test(ln.split(',').pop().trim())){
      const p=ln.split(',');out.push({id:'custom_'+out.length+'_'+Date.now(),
        channel_label:'CH '+(out.length+1),name:p[0].trim()||('导入频道 '+(out.length+1)),
        group:'自定义',url:p.slice(1).join(',').trim(),user_agent:''});}}
  return out;}
function addTVSource(items){if(!items.length){logx('未识别到有效的 http:// 或 https:// 电台源','e');return;}
  let n=0;for(const x of items){if(tvCustom.some(c=>c.url===x.url))continue;tvCustom.push(x);n++;}
  jsave('whatbb_tv_custom',tvCustom);flushRemote(false);
  logx((n?n+' 个有效直播频道，点下方「保存并播放」即可导入':'这些直播源已经存在，未重复添加'),'g');
  renderTVList();}
async function openTV(){
  if(!tvList.length)await loadTV();
  closeModal();closeDrawer();
  if(radioOpen)closeRadio();
  tvOpen=true;
  document.querySelector('.rig').dataset.tv='on';
  camMarkFn();
  $('tvSearch').value=tvQuery;
  renderTVNow();renderTVList();renderTVVol();renderTVFull();
  logx('复古电视机','g');
}
function closeTV(){
  if(tvFullEl())tvExitFull();
  tvOpen=false;delete document.querySelector('.rig').dataset.tv;
  stopTV();tvCur=null;renderTVNow();renderTVList();camMarkFn();fitKeys();
  logx('已返回对讲待机','g');updateUI();
}
$('tvBack').onclick=closeTV;
$('tvPower').onclick=tvPower;
$('tvFullBtn').onclick=tvToggleFull;
$('tvMute').onclick=()=>{S().tvMuted=!S().tvMuted;saveCfg();flushRemote(true);renderTVVol();
  logx(S().tvMuted?'电视已静音':'电视声音已开启 · 音量 '+tvVolume()+'%','g');};
$('tvVol').oninput=e=>{const v=tvVid();if(v)v.volume=Number(e.target.value)/100;
  $('tvVolVal').textContent=e.target.value+'%'+(S().tvMuted?' · 静音':'');};
$('tvVol').onchange=e=>{S().tvVolume=Number(e.target.value);saveCfg();flushRemote(true);renderTVVol();};
$('tvPrev').onclick=()=>tvStep(-1);
$('tvNext').onclick=()=>tvStep(1);
$('tvImportBtn').onclick=()=>$('tvImport').classList.toggle('open');
$('tvSearch').oninput=e=>{tvQuery=e.target.value;renderTVList();};
$('tvParse').onclick=()=>addTVSource(parseTVSource($('tvText').value));
$('tvSub').onclick=async()=>{const u=$('tvSubUrl').value.trim();
  if(!/^https?:\/\//i.test(u)){logx('请输入合法的 http:// 或 https:// 直播流地址','w');return;}
  try{const r=await fetch(tvProxy(u));const t=await r.text();const n=parseTVSource(t);
    $('tvImportTip').textContent=n.length?'解析出 '+n.length+' 个有效直播频道':'未在订阅地址中解析出有效直播流';
    addTVSource(n);}catch(e){logx('订阅地址拉取失败 · 信号弱或直播源暂不可达','e');}};
$('tvClear').onclick=()=>{tvCustom=[];jsave('whatbb_tv_custom',tvCustom);flushRemote(false);
  logx('已清空本机导入频道','g');renderTVList();};
$('fnTV').onclick=()=>{if(tvOpen)closeTV();else openTV();};
