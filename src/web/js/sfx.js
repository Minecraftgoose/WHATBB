"use strict";
const SR=16000;
const sfxCache={};
function pcmNew(dur,samples){const n=samples||Math.max(1,Math.round(dur*SR));return new Float32Array(n);}
function pcmEnv(i,n,a,r){const t=i/n;return Math.max(0,Math.min(1,t/(a||.08),(1-t)/(r||.35)));}
function pcmTone(buf,f,g,decay,from,to,phase){
  const n=buf.length,a=Math.floor((from||0)*n),b=Math.min(n,Math.ceil((to==null?1:to)*n));
  for(let i=a;i<b;i++){
    const t=(i-a)/SR,e=Math.exp(-(decay||0)*t)*pcmEnv(i,n,.06,.3);
    buf[i]+=g*e*Math.sin(2*Math.PI*f*t+(phase||0));
  }
}
function pcmNoise(buf,g,from,to){
  const n=buf.length,a=Math.floor((from||0)*n),b=Math.min(n,Math.ceil((to==null?1:to)*n));
  for(let i=a;i<b;i++)buf[i]+=g*(Math.random()*2-1)*pcmEnv(i,n,.06,.3);
}
function pcmFinish(buf,scale){const o=new Int16Array(buf.length);
  for(let i=0;i<buf.length;i++)o[i]=clamp(Math.round(buf[i]*scale),-32768,32767);return o;}

function sfxStart(tone){
  const k='start_'+tone;
  if(sfxCache[k])return sfxCache[k];
  let b,scale=28000;
  if(tone==='MOTOROLA_MDC'){
    b=pcmNew(.04);pcmTone(b,1800,.62,0,0,1);pcmNoise(b,.07,0,.42);pcmTone(b,1200,.28,0,.5,1);
  }else if(tone==='MOTOROLA_ASTRO'){
    b=pcmNew(.155);pcmTone(b,910,.88,3.2);pcmTone(b,1820,.11,6,.15,.8);pcmNoise(b,.08,0,.42);
  }else{
    b=pcmNew(.085);pcmTone(b,1150,.78,90);pcmNoise(b,.02,0,.35);
    pcmTone(b,2300,.16,120,.4,1);pcmTone(b,575,.38,60,0,1);
  }
  return sfxCache[k]=pcmFinish(b,scale);
}

function mdcCrc16(bits){

  let crc=0xffff;
  for(let p=0;p<bits.length;p+=8){
    let byte=0;for(let j=0;j<8&&p+j<bits.length;j++)byte=(byte<<1)|(bits[p+j]?1:0);
    crc^=byte;
    for(let k=0;k<8;k++){const m=crc&1;crc>>=1;if(m)crc^=0x8408;}
  }
  return crc&0xffff;
}
function mdcBits(radioId){
  const id=(String(radioId||'').replace(/\D/g,'')+'000000').slice(-6);

  const sync=[1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,0];
  const op=0x6f, unit=parseInt(id.slice(-4),10)||0, arg=parseInt(id.slice(0,2),10)||0;
  const data=[];
  const push=(v,n)=>{for(let i=n-1;i>=0;i--)data.push((v>>i)&1);};
  push(op,8);push(unit,16);push(arg,8);push(0x00,8);
  const crc=mdcCrc16(data);
  return sync.concat(data,[(crc>>8)&255,crc&255].flatMap(v=>{const a=[];for(let i=7;i>=0;i--)a.push((v>>i)&1);return a;}));
}

function sfxMdcTail(radioId){
  const k='mdc_'+radioId;if(sfxCache[k])return sfxCache[k];
  const n=3200,b=pcmNew(0,n),bits=mdcBits(radioId);
  const lead=240, spb=SR/1200, start=lead, end=Math.min(n-160,start+bits.length*spb);

  for(let i=0;i<start;i++)b[i]=.62*pcmEnv(i,n,.015,.24)*Math.sin(2*Math.PI*1200*i/SR);
  let phase=0;
  for(let i=start;i<n;i++){
    const bi=Math.floor((i-start)/spb);
    const bit=bi<bits.length?bits[bi]:0;
    const f=bit?1200:1800;
    phase+=2*Math.PI*f/SR;
    const seg=(i-start)/spb, fade=Math.min(1,seg/.8,(end-i)/(spb*.8));
    const amp=.52*(bi<bits.length?1:.45)*Math.max(0,fade)*pcmEnv(i,n,.015,.24);
    b[i]+=amp*Math.tanh(1.35*Math.sin(phase));

    b[i]+=.08*(Math.random()*2-1)*pcmEnv(i,n,.015,.24);
  }
  return sfxCache[k]=pcmFinish(b,29000);
}

function sfxEndClassic(){
  if(sfxCache.endc)return sfxCache.endc;
  const b=pcmNew(.185);
  pcmTone(b,1760,.7,9,0,.52);pcmTone(b,1320,.8,11,.45,1);
  pcmNoise(b,.075,0,.18);pcmTone(b,880,.24,14,.6,1);
  return sfxCache.endc=pcmFinish(b,28000);
}
function sfxEnd(tone,radioId){return tone==='MOTOROLA_MDC'?sfxMdcTail(radioId):sfxEndClassic();}

function sfxCue(name){
  const ck='c_'+(name==='pagerTheme'?'pagerTheme_'+(document.documentElement.dataset.skin||''):name);
  if(sfxCache[ck])return sfxCache[ck];
  let b,scale=28000;
  switch(name){
    case 'pagerTheme':{
      const sk=document.documentElement.dataset.skin||'RETRO_GREEN';
      const base=sk==='CERAMIC_PINK'?2900:sk==='CERAMIC_BLUE'?2700:sk==='AMBER_GLOW'?2200:2450;
      b=pcmNew(.56);
      [0,.14,.28,.42].forEach(t=>{pcmTone(b,base,.42,7,t,t+.105);pcmTone(b,base*2,.15,8,t,t+.105);});
      pcmNoise(b,.065,0,.56);break;
    }
    case 'key': b=pcmNew(.016);pcmTone(b,980,.9,60);pcmNoise(b,.22);scale=22000;break;
    case 'pager': b=pcmNew(.56);
      [0,.14,.28,.42].forEach((t,i)=>{pcmTone(b,2450,.42,7,t,t+.105);pcmTone(b,4900,.15,8,t,t+.105);});
      pcmNoise(b,.065,0,.56);break;
    case 'sent': b=pcmNew(.14);pcmTone(b,1650,.82,14,0,.55);pcmTone(b,2200,.8,16,.45,1);pcmNoise(b,.055,0,.3);scale=26000;break;
    case 'incoming': b=pcmNew(.13);pcmTone(b,1380,.7,6);pcmTone(b,1820,.36,8,.15,1);scale=28000;break;
    case 'online': b=pcmNew(.16);pcmTone(b,660,.42,8,0,.4);pcmTone(b,880,.48,8,.3,.75);pcmTone(b,1320,.52,8,.6,1);break;
    case 'offline': b=pcmNew(.22);pcmTone(b,880,.45,9,0,.4);pcmTone(b,660,.42,10,.3,.75);pcmTone(b,440,.4,11,.6,1);break;
    case 'error': case 'busy': b=pcmNew(.26);pcmTone(b,480,.85,7,0,.55);pcmTone(b,420,.85,8,.45,1);scale=26000;break;
    case 'channel': b=pcmNew(.15);pcmTone(b,523,.6,8,0,.5);pcmTone(b,784,.6,8,.5,1);break;
    default: b=pcmNew(.016);pcmTone(b,980,.9,60);scale=22000;
  }
  return sfxCache[ck]=pcmFinish(b,scale);
}

let sfxCtx=null;
function sfxPlay(pcm){
  if(!S().sfx)return;
  try{
    const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
    if(!sfxCtx)sfxCtx=new C({sampleRate:SR});if(sfxCtx.state==='suspended')sfxCtx.resume();
    const buf=sfxCtx.createBuffer(1,pcm.length,SR),ch=buf.getChannelData(0);
    for(let i=0;i<pcm.length;i++)ch[i]=pcm[i]/32768;
    const s=sfxCtx.createBufferSource();s.buffer=buf;
    const g=sfxCtx.createGain();g.gain.value=.85;
    s.connect(g).connect(sfxCtx.destination);s.start();
  }catch(e){}
}
function sfxTone(kind){
  if(kind==='down')return sfxPlay(sfxStart(S().pttEndTone));
  if(kind==='up')return sfxPlay(sfxEnd(S().pttEndTone,cfg.id));
  if(kind==='key'&&!S().keySound)return;
  return sfxPlay(sfxCue(kind));
}

function sendSfxTail(tone){
  if(!ws||ws.readyState!==1)return;
  if(tone!=='MOTOROLA_MDC')return;
  const pcm=sfxMdcTail(cfg.id);encIndex=0;
  for(let i=0;i+FRAME<=pcm.length;i+=FRAME){
    try{ws.send(ADPCM.encode(pcm.slice(i,i+FRAME)));}catch(e){}
  }
}

function sfxPreview(){
  const a=sfxStart(S().pttEndTone),b=sfxEnd(S().pttEndTone,cfg.id);
  const gap=new Int16Array(Math.round(.24*SR)),out=new Int16Array(a.length+gap.length+b.length);
  out.set(a,0);out.set(gap,a.length);out.set(b,a.length+gap.length);
  sfxPlay(out);
}

const TTS_VOICES=[
  ['zh-CN-XiaoxiaoNeural','晓晓'],
  ['zh-CN-YunxiNeural','云希'],
  ['zh-CN-XiaoyiNeural','晓伊'],
  ['zh-CN-YunjianNeural','云健'],
  ['zh-CN-liaoning-XiaobeiNeural','小北']];
const TTS_FULL={'zh-CN-XiaoxiaoNeural':'晓晓 · 女声','zh-CN-YunxiNeural':'云希 · 男声',
  'zh-CN-XiaoyiNeural':'晓伊 · 女声','zh-CN-YunjianNeural':'云健 · 男声',
  'zh-CN-liaoning-XiaobeiNeural':'小北 · 辽宁'};
const TTS_NAME=v=>TTS_FULL[v]||'晓晓 · 女声';
let ttsAudio=null,ttsSeq=0,ttsBlocked=false,ttsPending=null;
function ttsStop(){if(ttsAudio){try{ttsAudio.pause();ttsAudio.src='';}catch(e){}ttsAudio=null;}}
async function edgeSpeak(text){
  const seq=++ttsSeq,voice=S().ttsVoice||'zh-CN-XiaoxiaoNeural';
  try{
    const r=await fetch('/api/tts?text='+encodeURIComponent(text)+'&voice='+encodeURIComponent(voice));
    if(!r.ok){
      let why='HTTP '+r.status;
      try{const j=await r.json();if(j.err)why=j.err;}catch(e){}
      logx('在线合成不可用 · '+why,'w');
      return false;
    }
    const blob=await r.blob();
    if(seq!==ttsSeq)return true;
    ttsStop();
    const a=new Audio(URL.createObjectURL(blob));ttsAudio=a;
    const url=a.src;
    a.onended=a.onerror=()=>{try{URL.revokeObjectURL(url);}catch(e){}if(ttsAudio===a)ttsAudio=null;};
    await a.play();
    logx('◀ 正在直接播报来自 Edge 语音 · '+TTS_NAME(voice),'g');
    return true;
  }catch(e){
    if(seq!==ttsSeq)return true;
    if(e&&e.name==='NotAllowedError'){
      ttsBlocked=true;
      logx('浏览器拦截了自动播放 · 点击页面任意处后重试播报','w');
    }else logx('播报播放失败 · '+(e&&e.message||e),'w');
    return false;
  }
}
function unlockTTS(){
  if(ttsBlocked&&ttsPending){
    const t=ttsPending;ttsPending=null;ttsBlocked=false;
    setTimeout(()=>edgeSpeak(t),0);
  }
}
