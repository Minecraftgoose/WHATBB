"use strict";
function pmMicOK(){return !!(micStream&&micStream.getAudioTracks().length&&micStream.getAudioTracks()[0].readyState==='live');}
function pmCamOK(){return !!(camStream&&camStream.getVideoTracks().length&&camStream.getVideoTracks()[0].readyState==='live');}
function pmNotifyOK(){return 'Notification' in window&&Notification.permission==='granted';}
function pmAudioOK(){return !!(playNode&&audioCtx&&audioCtx.state==='running');}
function pmSet(id,ok,txt,bad){const e=$(id);if(!e)return;e.textContent=txt;e.className='pm-s'+(ok?' ok':bad?' bad':'');}
async function pmQuery(name){
  if(!navigator.permissions||!navigator.permissions.query)return '';
  try{return (await navigator.permissions.query({name})).state;}catch(e){return '';}
}
async function pmRefresh(){
  const denied='已拒绝 · 请到浏览器设置中允许',wait='待授权';
  const micQ=await pmQuery('microphone'),camQ=await pmQuery('camera');
  const micOK=pmMicOK()||micQ==='granted',camOK=pmCamOK()||camQ==='granted';
  const st=(ok,q)=>ok==='stream'?'已授权':q==='granted'?'已允许':q==='denied'?denied:wait;
  pmSet('pmMic',micOK,st(pmMicOK()?'stream':'',micQ),micQ==='denied');
  pmSet('pmCam',camOK,st(pmCamOK()?'stream':'',camQ),camQ==='denied');
  if(!('Notification' in window))pmSet('pmNotify',false,'不支持',true);
  else if(Notification.permission==='denied')pmSet('pmNotify',false,denied,true);
  else pmSet('pmNotify',pmNotifyOK(),pmNotifyOK()?'已授权':wait,false);
  pmSet('pmAudio',pmAudioOK(),pmAudioOK()?'已就绪':'待启用',false);
  const n=[micOK,camOK,pmNotifyOK(),pmAudioOK()].filter(Boolean).length;
  const btn=$('pmAll');
  if(btn){btn.textContent=n===4?'全部已授权':'一键授权全部 ('+(4-n)+' 项待授权)';btn.disabled=n===4;}
  return n;
}
function pmBindCam(){
  if(!camSrcVideo){camSrcVideo=document.createElement('video');camSrcVideo.playsInline=true;camSrcVideo.muted=true;}
  camSrcVideo.srcObject=camStream;camSrcVideo.play().catch(()=>{});
}
async function pmGrantAll(){
  const btn=$('pmAll'),st=$('pmState');if(!btn)return;
  btn.disabled=true;st.textContent='正在一次性申请麦克风 / 摄像头 / 通知 / 声音...';
  const np=('Notification' in window&&Notification.permission==='default')?
    Notification.requestPermission().catch(()=>'denied'):Promise.resolve('unsupported');
  const ap=initAudio().catch(()=>null);
  warmAudio();unlockTTS();
  const md=navigator.mediaDevices&&navigator.mediaDevices.getUserMedia;
  if(md&&!pmMicOK()){
    st.textContent='正在申请麦克风 · 按住 PTT 发射语音';
    try{
      const m=await md.call(navigator.mediaDevices,{audio:{channelCount:1,echoCancellation:true,
        noiseSuppression:true,autoGainControl:!!S().micBoost}});
      if(micStream)micStream.getTracks().forEach(t=>t.stop());
      micStream=new MediaStream(m.getAudioTracks());
    }catch(e){logx('麦克风授权失败 · '+(e.name||''),'e');}
  }
  if(md&&!pmCamOK()){
    st.textContent='正在申请摄像头 · 复古相机取景 / 拍照';
    try{
      const m=await md.call(navigator.mediaDevices,{video:{facingMode:'environment',width:{ideal:1280}}});
      if(camStream)camStream.getTracks().forEach(t=>t.stop());
      camStream=new MediaStream(m.getVideoTracks());pmBindCam();
    }catch(e){logx('摄像头授权失败 · 仍可在相册柜导入照片冲印','w');}
  }
  st.textContent='正在完成通知与声音播放...';
  await Promise.all([Promise.race([np,new Promise(r=>setTimeout(()=>r('timeout'),2000))]),ap]);
  const n=await pmRefresh();
  st.textContent=n===4?'全部就绪 · 可以开始对讲':'已完成 '+n+'/4 · 被拒绝的项目请到浏览器设置中允许后点「重新检查」';
  if(n!==4)btn.disabled=false;
  logx(n===4?'开机授权完成 · 麦克风 / 摄像头 / 通知 / 声音全部就绪':'开机授权完成 '+n+'/4','g');
}
function openPermDialog(){
  openModal('<h2>开机授权 <button class="x ico" id="pmClose" title="稍后" aria-label="稍后">'+svgIco('close')+'</button></h2>'+
    '<div class="sub">每次打开都会检查 · 请在下方一次性允许所需权限</div>'+
    '<div class="perm-list">'+
      '<div class="perm-row"><span class="pm-t">麦克风 <span class="pm-s" id="pmMic">检查中</span></span>'+
        '<span class="pm-d">按住 PTT 发射语音</span></div>'+
      '<div class="perm-row"><span class="pm-t">摄像头 <span class="pm-s" id="pmCam">检查中</span></span>'+
        '<span class="pm-d">复古相机取景 / 拍照</span></div>'+
      '<div class="perm-row"><span class="pm-t">浏览器通知 <span class="pm-s" id="pmNotify">检查中</span></span>'+
        '<span class="pm-d">BB 传呼来信提醒</span></div>'+
      '<div class="perm-row"><span class="pm-t">声音播放 <span class="pm-s" id="pmAudio">检查中</span></span>'+
        '<span class="pm-d">对讲接收 / 频道播报</span></div>'+
    '</div>'+
    '<div class="mstate" id="pmState">点击下方按钮，一次性申请四项权限，浏览器会依次弹出授权提示</div>'+
    '<div class="mrow"><button class="mbtn act" id="pmAll">一键授权全部</button>'+
      '<button class="mbtn" id="pmRecheck">重新检查</button>'+
      '<button class="mbtn" id="pmGo">进入对讲</button></div>',true);
  $('pmClose').onclick=closeModal;
  $('pmGo').onclick=async()=>{
    const n=await pmRefresh();
    if(n<4){const s='尚有 '+(4-n)+' 项未授权 · 稍后可在设置或重新打开页面时补授权';
      if($('pmState'))$('pmState').textContent=s;logx(s,'w');}
    closeModal();
  };
  $('pmAll').onclick=pmGrantAll;
  $('pmRecheck').onclick=async()=>{
    const n=await pmRefresh();
    $('pmState').textContent=n===4?'全部就绪 · 可以开始对讲':'已完成 '+n+'/4 · 被拒绝的项目请到浏览器设置中允许';
  };
  pmRefresh();
}
