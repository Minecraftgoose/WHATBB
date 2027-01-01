"use strict";
function handleBinary(b){
  if(state==='TX'||b.length<PKT-2||b[0]!==1)return;
  const pcm=ADPCM.decode(b);
  if(playNode){playNode.port.postMessage(pcm.buffer,[pcm.buffer]);rxWarned=false;}
  else if(!rxWarned){rxWarned=true;logx('接收音频未就绪 · 点击页面任意处启用声音','w');}
  let peak=0;for(let i=0;i<pcm.length;i+=8){const v=Math.abs(pcm[i]);if(v>peak)peak=v;}
  pulse('vuRx',Math.min(100,peak/32768*140));
}
function recordHistory(id,isCh){
  if(!id)return;
  history=history.filter(x=>!(x.id===id&&x.isChannel===isCh));
  history.unshift({id,isChannel:isCh});history=history.slice(0,30);jsave(P.history,history);
}

let audioReady=null;
async function initAudio(){
  if(audioReady){await audioReady;return audioCtx.resume();}
  audioCtx=new (window.AudioContext||window.webkitAudioContext)({sampleRate:16000,latencyHint:'interactive'});
  audioCtx.resume();
  audioReady=(async()=>{
    const mk=code=>URL.createObjectURL(new Blob([code],{type:'application/javascript'}));
    await audioCtx.audioWorklet.addModule(mk(CAP_CODE));
    await audioCtx.audioWorklet.addModule(mk(PLAY_CODE));
    playNode=new AudioWorkletNode(audioCtx,'whatbb-playback');
    gain=audioCtx.createGain();gain.gain.value=cfg.volume/100;
    playNode.connect(gain).connect(audioCtx.destination);
  })();
  try{await audioReady;}catch(e){audioReady=null;throw e;}
  return audioCtx.resume();
}
async function startCapture(){
  try{
    await initAudio();
    if(!micStream)micStream=await navigator.mediaDevices.getUserMedia({
      audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:!!S().micBoost}});
    if(capNode)return;
    const src=audioCtx.createMediaStreamSource(micStream);
    capNode=new AudioWorkletNode(audioCtx,'whatbb-capture');
    window.__capNode=capNode;
    capNode.port.postMessage({filter:!!S().voiceFilter});
    capNode.port.onmessage=e=>{
      if(state!=='TX'||!ws||ws.readyState!==1)return;
      const pcm=new Int16Array(e.data),pkt=ADPCM.encode(pcm);
      sendRawBin(pkt,'麦克风 ADPCM');
      let peak=0;for(let i=0;i<pcm.length;i+=8){const v=Math.abs(pcm[i]);if(v>peak)peak=v;}
      pulse('vuTx',Math.min(100,peak/32768*140));
    };
    src.connect(capNode);capNode.connect(audioCtx.destination);
  }catch(e){logx('麦克风启动失败，请检查权限或占用','e');stopCapture();state='IDLE';updateUI();}
}
function stopCapture(){if(capNode){try{capNode.disconnect();}catch(e){}capNode.port.onmessage=null;capNode=null;}encIndex=0;}
function flushPlay(){if(playNode)playNode.port.postMessage('flush');}
const vuTimers={};
function pulse(id,v){const el=$(id);el.style.width=v+'%';clearTimeout(vuTimers[id]);
  vuTimers[id]=setTimeout(()=>{el.style.width='0%';},120);}

function startPtt(){
  if(!connected||state==='TX'||state==='RX'||cfg.power==='off')return;
  const ti=targetInfo();
  if(!ti.kind){logx(mode==='channel'?'请输入频道号':'请输入对方号码','w');return;}
  syncChannel();
  if(radioPlaying&&!$('radioAudio').paused){try{$('radioAudio').pause();}catch(e){}radioPausedByPtt=true;renderRadioNow();}
  if(tvPlaying){const v=tvVid();if(v&&!v.paused){try{v.pause();}catch(e){}tvPausedByPtt=true;}}
  readForm();state='TX';encIndex=0;updateUI();
  if(ti.kind==='channel')send({type:'channel_ptt_start',channel:ti.value});
  else send({type:'ptt_start',to:ti.value});
  logx('▶ 发起对讲 · '+ti.label);sfxTone('down');startCapture();
  clearTimeout(pttTimer);pttTimer=setTimeout(()=>{if(state==='TX'){logx('单次发射达到 60 秒上限，已自动松麦','w');stopPtt();}},60000);
  $('ptt').classList.add('down');
}
function stopPtt(){
  if(state!=='TX')return;
  clearTimeout(pttTimer);const ti=targetInfo();stopCapture();
  sendSfxTail(S().pttEndTone);
  if(ti.kind==='channel')send({type:'channel_ptt_stop',channel:ti.value});
  else send({type:'ptt_stop',to:ti.value});
  state='IDLE';updateUI();$('ptt').classList.remove('down');

  if(S().pttEndTone!=='MOTOROLA_MDC')sfxTone('up');
  logx('发射完毕 · 在线待机');
}
const ptt=$('ptt');
ptt.addEventListener('pointerdown',e=>{e.preventDefault();ptt.setPointerCapture(e.pointerId);startPtt();});
ptt.addEventListener('pointerup',e=>{e.preventDefault();stopPtt();});
ptt.addEventListener('pointercancel',stopPtt);
ptt.addEventListener('lostpointercapture',stopPtt);
document.addEventListener('keydown',e=>{
  if(firstLoginPending){
    if(e.code==='Escape'&&firstLoginPage==='LINK'){e.preventDefault();flTimerStop();devClearWait('flqr');flRender('CHOICE');}
    return;
  }
  if(keyCapture(e))return;
  if(hwKeyAction(e,true))return;
  if(hwKeyOther(e))return;
  if((tvOpen||radioOpen||camOpen)&&(/^Digit[0-9]$/.test(e.code)||/^Numpad[0-9]$/.test(e.code)||e.code==='Backspace'))return;
  if(e.code==='Space'&&!e.repeat){const tag=(e.target.tagName||'').toLowerCase();
    if(['input','textarea','select'].includes(tag))return;
    e.preventDefault();startPtt();$('ptt').classList.add('down');}
  else if(/^Digit[0-9]$/.test(e.code)||/^Numpad[0-9]$/.test(e.code)){
    if(['input','textarea'].includes((e.target.tagName||'').toLowerCase()))return;
    digit(e.code.slice(-1));
  } else if(e.code==='Backspace'){if(!['input','textarea'].includes((e.target.tagName||'').toLowerCase()))digit('DEL');}
  else if(e.code==='Escape'){
    const hadModal=$('modal').classList.contains('open');
    closeModal();closeDrawer();
    if(hadModal)return;
    if(tvFullEl())tvExitFull();
    else if(tvOpen)closeTV();
    else if(camOpen)closeCamera();
    else if(radioOpen)closeRadio();}
});
document.addEventListener('keyup',e=>{
  if(hwKeyAction(e,false))return;
  if(e.code==='Space'){e.preventDefault();stopPtt();$('ptt').classList.remove('down');}});
window.addEventListener('blur',()=>{if(state==='TX')stopPtt();});

function digit(d){
  sfxTone('key');
  if(d==='C')buffer='';
  else if(d==='DEL')buffer=buffer.slice(0,-1);
  else{const cap=mode==='channel'?5:6;if(buffer.length<cap)buffer+=d;}
  if(mode==='channel'&&(buffer.length===4||buffer.length===5)){
    sfxTone('channel');const c=activeChannels.find(x=>String(x.channel||x.id)===buffer);
    speakChannel(buffer,c&&c.name||'');
  }
  cfg.target=buffer;saveCfg();syncChannel();updateUI();
  const el=document.querySelector('.key[data-d="'+d+'"]');
  if(el){el.classList.add('down');setTimeout(()=>el.classList.remove('down'),90);}
}
$('keybed').addEventListener('pointerdown',e=>{const k=e.target.closest('.key');if(!k)return;e.preventDefault();digit(k.dataset.d);});
document.querySelectorAll('.lcd-mode .seg').forEach(b=>b.onclick=()=>{
  mode=b.dataset.mode;buffer='';cfg.target='';cfg.dialMode=mode;saveCfg();syncChannel();updateUI();});
$('btnSaveTarget').onclick=()=>{
  const ti=targetInfo();
  if(!ti.kind){logx(mode==='channel'?'切到「频道·4位」输满 4 位频道号后，点绿屏「存台」手动保存'
                              :'输入 6 位号码点「存号」，也可以从历史记录保存','w');return;}
  openContactEdit(ti.value,ti.kind==='channel');
};
$('btnCopy').onclick=()=>{navigator.clipboard&&navigator.clipboard.writeText(cfg.id);logx('复制','g');};

function showDeck(view,tab){
  deckView=view;
  if(view==='bank')bankTab=tab||bankTab;
  $('keybed').style.display=view==='bank'?'none':'flex';
  $('bank').style.display=view==='bank'?'flex':'none';
  $('fnContacts').classList.toggle('act',view==='bank'&&!isPlazaTab());
  $('fnPlaza').classList.toggle('act',view==='bank'&&isPlazaTab());
  if(view==='bank')renderBank();else renderBankTabs();
}
