"use strict";
/* ==========================================================================
   WHAT BB · 主题中心 / 云端主题库（Web）
   - 内置四套皮肤 + 云端 pure_v2 主题包
   - WS 协议（1.7.0 实证）：只有 theme_assets（sync/authorize/claim/redeem）
     与 theme_assets_result；其余主题本地状态不是 WS 帧
   - 下载：authorize 取 ticket → GET /api/theme-package（Bearer ticket + X-WhatBB-Pack）
   - 下载 → sha256 校验 → ZIP 解析 theme.json → 应用配色
   ========================================================================== */
const CLOUD_THEMES_MANIFEST_URL='https://whatbb.live/whatbb/themes/v2/manifest.json';
const CLOUD_THEME_PACKAGE_URL='https://whatbb.live/whatbb/theme-package';
const THEME_MANIFEST_PROXY='/api/theme-manifest';
const THEME_PACKAGE_PROXY='/api/theme-package';
const THEME_LIB_KEY='whatbb_themes';
const THEME_FAV_KEY='whatbb_theme_favs';
const THEME_PREVIEW_ID=(()=>{try{return new URLSearchParams(location.search).get('preview_theme')||'';}catch(e){return '';}})();
const THEME_LAB=(()=>{try{return new URLSearchParams(location.search).get('theme_lab')==='1';}catch(e){return false;}})();
const THEME_PREVIEW_OVERRIDE=THEME_PREVIEW_ID;
const THEME_BUILTIN=[
  ['RETRO_GREEN','黑钛·复古绿','经典军绿 LCD · 黑钛机身','#23272d','#b3ca85','#f34b10'],
  ['AMBER_GLOW','黑钛·琥珀黄','琥珀背光 · 暖黄刻度','#23272d','#E3A94D','#E89E16'],
  ['CERAMIC_BLUE','白质·千禧蓝','陶瓷白机身 · 千禧蓝 LCD','#E5E2DA','#AED3FA','#1B7CE8'],
  ['CERAMIC_PINK','白质·千禧粉','陶瓷白机身 · 千禧粉 LCD','#E5E2DA','#F4B1C9','#E84F86']
];
const THEME_FILTERS=[
  ['all','全部'],['downloaded','已下载'],['undownloaded','未下载'],
  ['updates','可更新'],['favorites','收藏'],['limited','限时']
];

let themeManifest={schema_version:0,updated_at:'',themes:[]};
let themeManifestLoading=false,themeManifestErr='',themeManifestAt=0;
let cloudThemes={};           // id -> {id,version,sha256,installedAt,meta,theme}
let themeOwned={};            // id -> {theme,acquired,expires,source}（来自 sync assets[]）
let themeCampaigns=[];        // sync campaigns[]（精确协议字段）
let themeClaims={};           // id / campaign id -> local claim receipt
let themeServerOffset=0;      // server_ms - Date.now()
let themeInventoryRaw=null;
let themeInventoryAt=0,themeInventoryBusy=false;
let themeSyncPromise=null;
let themeRuntime={};          // id -> {state,msg,progress}
let themePending={};          // request_id -> {action,resolve,reject,timer}
let themeFavorites={};        // id -> true（本地收藏，非 WS 协议）
let themeModalOpen=false,themeDetailId='',themeFilter='all',themeSearch='';
let themePagerSounds={};      // id -> sounds payload
let themePilotState=null,themeScoresState=null;
let themeRedeemBusy=false;
let themeBooted=false;

/* ---------- basic helpers ---------- */
function thEsc(v){return String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function thNum(v,d){const n=Number(v);return isFinite(n)?n:(d||0);}
function thHex(v){
  if(typeof v!=='string')return '';
  const s=v.trim();
  if(/^#[0-9a-f]{3}$/i.test(s))return '#'+s[1]+s[1]+s[2]+s[2]+s[3]+s[3];
  if(/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(s))return s.slice(0,7);
  if(/^#[0-9a-f]{8}$/i.test(s))return s.slice(0,7);
  const m=s.match(/^rgba?\((\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if(m)return '#'+[1,2,3].map(i=>Math.max(0,Math.min(255,+m[i])).toString(16).padStart(2,'0')).join('');
  return '';
}
function thRgb(hex){
  const h=thHex(hex)||'#23272d';
  return [parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
}
function thRgba(hex,a){const c=thRgb(hex);return 'rgba('+c[0]+','+c[1]+','+c[2]+','+a+')';}
function thMix(a,b,p){
  const x=thRgb(a),y=thRgb(b),t=Math.max(0,Math.min(1,p));
  return '#'+x.map((v,i)=>Math.round(v+(y[i]-v)*t).toString(16).padStart(2,'0')).join('');
}
function thLum(hex){const c=thRgb(hex);return (c[0]*.299+c[1]*.587+c[2]*.114)/255;}
function thDateText(ms){
  if(!ms)return '';
  const d=new Date(Number(ms)<1e12?Number(ms)*1000:Number(ms));
  if(isNaN(d.getTime()))return '';
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')+
    ' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
}
function thDeep(obj,path){
  if(!obj)return undefined;
  let cur=obj;
  for(const part of String(path).split('.')){
    if(cur==null)return undefined;
    cur=cur[part];
  }
  if(cur&&typeof cur==='object'){
    for(const k of ['hex','color','value','base','main','bg','text','ink','background']){
      if(typeof cur[k]==='string')return cur[k];
    }
  }
  return cur;
}
function thPickColor(){
  for(let i=0;i<arguments.length;i++){
    const v=arguments[i];
    const h=thHex(typeof v==='string'?v:thDeep(v,'color'));
    if(h)return h;
  }
  return '';
}
function themePickField(o,keys,depth){
  if(!o||typeof o!=='object'||(depth||0)>4)return '';
  for(const k of keys){
    const v=o[k];
    if(typeof v==='string'&&v)return v;
    if(typeof v==='number'&&isFinite(v))return String(v);
  }
  for(const k of ['inventory','snapshot','result','data','asset','asset_result','authorization','receipt','package','items','entries']){
    const v=o[k];
    if(v&&typeof v==='object'&&!Array.isArray(v)){
      const r=themePickField(v,keys,(depth||0)+1);
      if(r)return r;
    }
  }
  return '';
}
function thLog(msg,cls){try{if(typeof logx==='function')logx(msg,cls||'');}catch(e){}}

/* ---------- local library persistence ---------- */
function themeLibLoad(){
  try{
    const raw=localStorage.getItem(THEME_LIB_KEY);
    const o=raw?JSON.parse(raw):{};
    cloudThemes=(o&&typeof o==='object'&&!Array.isArray(o))?o:{};
  }catch(e){cloudThemes={};}
  Object.keys(cloudThemes).forEach(id=>{
    const e=cloudThemes[id];
    if(!e||typeof e!=='object'||!e.theme){delete cloudThemes[id];return;}
    e.id=id;e.version=thNum(e.version,e.meta&&e.meta.version||1);
  });
}
function themeLibSave(){
  try{localStorage.setItem(THEME_LIB_KEY,JSON.stringify(cloudThemes));}
  catch(e){thLog('主题库本机存储空间不足，已下载主题仅在本次运行可用','w');}
}
function themeFavLoad(){
  try{
    const raw=localStorage.getItem(THEME_FAV_KEY);
    const arr=raw?JSON.parse(raw):[];
    themeFavorites={};
    if(Array.isArray(arr))arr.forEach(id=>{if(id)themeFavorites[String(id)]=true;});
  }catch(e){themeFavorites={};}
}
function themeFavSave(){
  try{localStorage.setItem(THEME_FAV_KEY,JSON.stringify(Object.keys(themeFavorites)));}catch(e){}
}
function themeIsFavorite(id){return !!themeFavorites[id];}
function themeMirrorKeys(){
  try{
    const S_=S();
    localStorage.setItem('active_cloud_theme_id',S_.active_cloud_theme_id||'');
    localStorage.setItem('personal_v2_active_theme',S_.personal_v2_active_theme||'');
    localStorage.setItem('lcd_theme',S_.lcd_theme||'');
    localStorage.setItem('whatbb_theme',S_.active_cloud_theme_id||'');
    localStorage.setItem('pager_theme_id',S_.pager_theme_id||'');
    localStorage.setItem('pager_sound',S_.pager_sound||'');
    localStorage.setItem('pager_vibrate',S_.pager_vibrate?'1':'0');
    if(S_.theme_pager_sounds)localStorage.setItem('theme_pager_sounds',JSON.stringify(S_.theme_pager_sounds));
    if(S_.theme_pilot)localStorage.setItem('theme_pilot',JSON.stringify(S_.theme_pilot));
    if(S_.theme_scores)localStorage.setItem('theme_scores',JSON.stringify(S_.theme_scores));
  }catch(e){}
}
function themeRuntimeSet(id,patch){
  themeRuntime[id]=Object.assign(themeRuntime[id]||{},patch||{});
  themeRenderLive();
}
function themeRuntimeClear(id){delete themeRuntime[id];themeRenderLive();}

/* ---------- manifest normalize ---------- */
function themeNormManifestTheme(t){
  if(!t||typeof t!=='object')return null;
  const id=String(t.id||t.theme_id||t.themeId||t.slug||'').trim();
  if(!id)return null;
  const dlRaw=t.download_deadline!=null?t.download_deadline:
    (t.downloadDeadlineMs!=null?t.downloadDeadlineMs:
      (t.deadlineMs!=null?t.deadlineMs:(t.deadline_ms!=null?t.deadline_ms:t.deadline)));
  const campaign=(t.campaign&&typeof t.campaign==='object')?t.campaign:
    (t.campaign?{id:String(t.campaign)}:null);
  const camDl=campaign&&(campaign.downloadDeadlineMs!=null?campaign.downloadDeadlineMs:
    (campaign.deadlineMs!=null?campaign.deadlineMs:(campaign.deadline!=null?campaign.deadline:0)));
  const dl=dlRaw!=null?dlRaw:(camDl||0);
  const tags=Array.isArray(t.tags)?t.tags.map(String):[];
  if(t.tag&&!tags.some(x=>x===String(t.tag)))tags.push(String(t.tag));
  const out={
    id,
    name:String(t.name||t.title||t.theme_name||id),
    subtitle:String(t.subtitle||t.sub||t.tagline||''),
    badge:String(t.badge||t.label||t.tag||''),
    tag:String(t.tag||''),
    description:String(t.description||t.desc||''),
    version:thNum(t.version,1),
    pack_format:String(t.pack_format||t.packFormat||''),
    category:String(t.category||''),
    visible:t.visible!==false,
    download_deadline:thNum(dl,0),
    downloadDeadlineMs:thNum(dl,0),
    deadline:thNum(t.deadline,0),
    deadlineMs:thNum(t.deadlineMs!=null?t.deadlineMs:t.deadline_ms,0),
    campaign,
    eligible:t.eligible!=null?!!t.eligible:true,
    sha256:String(t.sha256||t.sha||'').toLowerCase(),
    size_bytes:thNum(t.size_bytes!=null?t.size_bytes:t.sizeBytes,0),
    size_text:String(t.size_text||t.sizeText||''),
    package_url:String(t.package_url||t.packageUrl||THEME_PACKAGE_PROXY),
    preview_url:String(t.preview_url||t.previewUrl||''),
    preview_path:String(t.previewPath||t.preview_path||''),
    preview_size:thNum(t.previewSize||t.preview_size,0),
    swatch:(t.swatch&&typeof t.swatch==='object')?t.swatch:{},
    theme:t.theme||null,
    design:t.design||null,
    score:thNum(t.score,0),
    tags,
    requires:t.requires||t.require||null,
    favorite:!!(t.favorite||t.favourite||t.starred),
    claimed:!!(t.claimed||(t.claimable&&t.is_claimed)),
    limited:!!(t.limited||campaign||t.campaign_id||dl)
  };
  return out;
}
function themeNormManifest(data){
  const out={schema_version:0,updated_at:'',themes:[]};
  if(!data)return out;
  const pickList=v=>Array.isArray(v)?v:(v&&typeof v==='object'?Object.values(v):[]);
  const src=Array.isArray(data)?data:
    (data.themes?pickList(data.themes):
      (data.items?pickList(data.items):
        (data.entries?pickList(data.entries):[])));
  out.schema_version=thNum(data.schema_version,0);
  out.updated_at=String(data.updated_at||data.updatedAt||'');
  src.forEach(t=>{const n=themeNormManifestTheme(t);if(n)out.themes.push(n);});
  if(data.campaigns&&typeof data.campaigns==='object'){
    const list=pickList(data.campaigns);
    list.forEach(c=>{
      if(!c||typeof c!=='object')return;
      const id=String(c.theme_id||c.themeId||c.id||'');
      if(!id)return;
      themeClaims[id]=Object.assign({},themeClaims[id]||{},c);
    });
  }
  return out;
}
function themeMergeManifest(list,replace){
  if(!Array.isArray(list))return;
  const map={};
  if(!replace)themeManifest.themes.forEach(t=>{map[t.id]=t;});
  list.forEach(t=>{
    const n=themeNormManifestTheme(t);if(!n)return;
    map[n.id]=Object.assign({},map[n.id]||{},n);
  });
  themeManifest.themes=Object.values(map);
}
async function themeFetchWithTimeout(url,opt,ms){
  const ctl=new AbortController();
  const timer=setTimeout(()=>{try{ctl.abort();}catch(e){}},ms||14000);
  try{
    return await fetch(url,Object.assign({cache:'no-store',signal:ctl.signal},opt||{}));
  }catch(e){
    if(e&&(e.name==='AbortError'||e.code===20))throw {message:'主题服务响应超时'};
    throw {message:'暂时无法连接主题库，已下载主题仍可使用'};
  }finally{clearTimeout(timer);}
}
async function themeRefreshManifest(force){
  if(themeManifestLoading)return;
  if(!force&&themeManifestAt&&Date.now()-themeManifestAt<60000)return;
  themeManifestLoading=true;themeManifestErr='';
  themeRenderLive();
  try{
    const r=await themeFetchWithTimeout(THEME_MANIFEST_PROXY,{headers:{'Accept':'application/json'}},14000);
    if(!r.ok)throw {message:'主题商店响应 HTTP '+r.status};
    const data=await r.json();
    const m=themeNormManifest(data);
    if(!m.themes.length&&themeManifest.themes.length){
      themeManifestErr='主题库返回为空，已显示本机缓存';
    }else{
      const had={};themeManifest.themes.forEach(t=>{had[t.id]=t;});
      m.themes=m.themes.map(t=>Object.assign({},had[t.id]||{},t));
      themeManifest=m;
    }
    themeManifestAt=Date.now();
  }catch(e){
    themeManifestErr=(e&&e.message)||'暂时无法连接主题库，已下载主题仍可使用';
    if(!themeManifest.themes.length)thLog(themeManifestErr,'w');
  }finally{
    themeManifestLoading=false;
    themeRenderLive();
  }
}

/* ---------- inventory normalize (1.7.0 exact schema) ---------- */
function themeNormAsset(x){
  if(!x||typeof x!=='object')return null;
  const id=String(x.theme||x.theme_id||x.themeId||x.id||'').trim();
  if(!id)return null;
  const expires=thNum(x.expires,0);
  const acquired=thNum(x.acquired,0);
  return {
    id:themeSafeId(id),theme:themeSafeId(id),acquired,expires,
    source:String(x.source||''),raw:x,
    owned:expires<=0||Date.now()+themeServerOffset<expires
  };
}
function themeAssetActive(asset,now){
  if(!asset)return false;
  const t=now==null?Date.now()+themeServerOffset:now;
  const exp=thNum(asset.expires,0);
  return exp<=0||t<exp;
}
function themeNormCampaign(x){
  if(!x||typeof x!=='object')return null;
  const rawId=x.id!=null?x.id:(x.campaign!=null?x.campaign:x.campaign_id);
  if(rawId==null||rawId==='')return null;
  const id=Number(rawId);
  if(!isFinite(id))return null;
  const theme=String(x.theme||x.theme_id||x.themeId||'').trim();
  if(!theme)return null;
  return {
    id,theme:themeSafeId(theme),mode:String(x.mode||'claim'),
    starts:thNum(x.starts!=null?x.starts:x.start,0),
    ends:thNum(x.ends!=null?x.ends:x.end,0),
    days:thNum(x.days,0),quota:thNum(x.quota,0),claimed:thNum(x.claimed,0),
    serial:x.serial==null?null:thNum(x.serial,0),raw:x
  };
}
function themeNormInventory(o){
  const root=o&&typeof o==='object'?o:{};
  const inv=(root.snapshot&&typeof root.snapshot==='object'&&!Array.isArray(root.snapshot))?root.snapshot:
    ((root.inventory&&typeof root.inventory==='object'&&!Array.isArray(root.inventory))?root.inventory:
      ((root.result&&typeof root.result==='object'&&!Array.isArray(root.result))?root.result:root));
  const assetsSrc=Array.isArray(inv.assets)?inv.assets:(Array.isArray(root.assets)?root.assets:null);
  const campsSrc=Array.isArray(inv.campaigns)?inv.campaigns:(Array.isArray(root.campaigns)?root.campaigns:null);
  const owned={},campaigns=[];
  if(assetsSrc)assetsSrc.forEach(x=>{
    const a=themeNormAsset(x);
    if(a)owned[a.id]=a;
  });
  if(campsSrc)campsSrc.forEach(x=>{
    const c=themeNormCampaign(x);
    if(c)campaigns.push(c);
  });
  const serverMs=thNum(inv.server_ms!=null?inv.server_ms:root.server_ms,0);
  return {
    hasAssets:!!assetsSrc,hasCampaigns:!!campsSrc,
    owned,campaigns,serverMs,
    raw:inv
  };
}
function themeCampaignFor(id){
  let best=null;
  for(const c of themeCampaigns){
    if(!c||c.theme!==id)continue;
    if(c.mode&&c.mode!=='claim')continue;
    if(!best||thNum(c.ends,0)>thNum(best.ends,0))best=c;
  }
  return best;
}
function themeCampaignById(id){
  for(const c of themeCampaigns){
    if(c&&String(c.id)===String(id))return c;
  }
  return null;
}
function themeInventoryApply(o){
  if(!o||typeof o!=='object')return;
  const inv=themeNormInventory(o);
  if(inv.serverMs)themeServerOffset=inv.serverMs-Date.now();
  if(inv.hasAssets){
    themeOwned={};
    Object.keys(inv.owned).forEach(id=>{
      const a=inv.owned[id];
      a.owned=themeAssetActive(a);
      themeOwned[id]=a;
    });
  }
  if(inv.hasCampaigns){
    themeCampaigns=inv.campaigns;
    const cmap={};
    themeCampaigns.forEach(c=>{
      cmap[c.id]=Object.assign({},cmap[c.id]||{},{id:c.id,theme:c.theme,mode:c.mode,starts:c.starts,ends:c.ends,quota:c.quota,claimed:c.claimed,serial:c.serial,campaign_id:c.id});
      cmap[c.theme]=Object.assign({},cmap[c.theme]||{},{id:c.id,theme:c.theme,mode:c.mode,starts:c.starts,ends:c.ends,quota:c.quota,claimed:c.claimed,serial:c.serial,campaign_id:c.id});
    });
    themeClaims=Object.assign({},cmap,themeClaims);
  }
  // claim/redeem receipt: {asset:{theme,acquired,expires,source},campaign,serial}
  if(o.asset&&typeof o.asset==='object'&&!Array.isArray(o.asset)){
    const a=themeNormAsset(o.asset);
    if(a){
      a.owned=themeAssetActive(a);
      themeOwned[a.id]=Object.assign({},themeOwned[a.id]||{},a);
      const rec={claimed:true,campaign_id:o.campaign!=null?o.campaign:null,serial:o.serial!=null?o.serial:null,claimed_at:Date.now()};
      themeClaims[a.id]=Object.assign({},themeClaims[a.id]||{},rec);
      if(o.campaign!=null){
        themeClaims[o.campaign]=Object.assign({},themeClaims[o.campaign]||{},rec,{id:o.campaign,theme:a.id});
        const camp=themeCampaigns.find(c=>String(c.id)===String(o.campaign));
        if(camp){camp.claimed=thNum(camp.claimed,0)+1;camp.serial=rec.serial;}
      }
    }
  }
  themeInventoryRaw=inv.raw;
  themeInventoryAt=Date.now();
  if(o&&typeof o==='object'){
    const cand=o.manifest||o.themes||(o.data&&(o.data.manifest||o.data.themes));
    if(Array.isArray(cand)&&cand.length){
      themeMergeManifest(cand,false);
      themeManifestAt=Date.now();
    }
  }
  themeRenderLive();
}
function themeAssetAllowed(id,now){
  return themeAssetActive(themeOwned[id],now);
}

/* ---------- WS protocol (theme_assets only) ---------- */
function themeWsReady(){try{return !!(typeof connected!=='undefined'&&connected&&ws&&ws.readyState===1);}catch(e){return false;}}
function themeUuid(){
  try{
    if(window.crypto&&typeof crypto.randomUUID==='function')return crypto.randomUUID();
  }catch(e){}
  const b=new Uint8Array(16);
  if(window.crypto&&crypto.getRandomValues)crypto.getRandomValues(b);
  else for(let i=0;i<16;i++)b[i]=Math.floor(Math.random()*256);
  b[6]=(b[6]&0x0f)|0x40;b[8]=(b[8]&0x3f)|0x80;
  const h=[...b].map(x=>x.toString(16).padStart(2,'0')).join('');
  return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}
// 唯一发帧入口：{type:"theme_assets", action:"sync|authorize|claim|redeem", request_id:uuid, ...body}
function themeWsRequest(action,body,waitMs){
  return new Promise((resolve,reject)=>{
    if(!themeWsReady()){
      reject({message:'暂时无法连接主题库，已下载主题仍可使用',code:'offline'});
      return;
    }
    const rid=themeUuid();
    const timer=setTimeout(()=>{
      delete themePending[rid];
      reject({message:'主题服务响应超时',code:'timeout'});
    },waitMs||14000);
    themePending[rid]={resolve,reject,timer,action:action,type:'theme_assets_result'};
    try{
      const frame=Object.assign({},body||{},{type:'theme_assets',action:action,request_id:rid});
      if(typeof send==='function'){
        if(!send(frame))throw {code:'offline'};
      }else ws.send(JSON.stringify(frame));
    }catch(e){
      clearTimeout(timer);delete themePending[rid];
      reject({message:'暂时无法连接主题库，已下载主题仍可使用',code:'offline'});
    }
  });
}
function themeSync(extra,waitMs){
  if(themeSyncPromise)return themeSyncPromise;
  themeInventoryBusy=true;
  const p=themeWsRequest('sync',{},waitMs||8000).catch(e=>{
    themeInventoryBusy=false;
    throw e;
  }).then(r=>{
    themeInventoryBusy=false;
    themeRenderLive();
    return r;
  });
  themeSyncPromise=p;
  const clear=()=>{if(themeSyncPromise===p)themeSyncPromise=null;};
  p.then(clear,clear);
  return p;
}
function themeWsAction(action,payload,waitMs){
  return themeWsRequest(action,payload||{},waitMs);
}
// registered 后由客户端本地初始化 + 第一次 sync（没有 theme_inventory 注册帧）
function themeOnRegistered(reg){
  if(!themeBooted)return;
  if(reg&&reg.theme_assets===false){
    themeInventoryBusy=false;
    return;
  }
  themeInventoryBusy=true;
  themeRenderLive();
  themeSync(null,8000).catch(e=>{
    if(e&&e.code!=='offline')thLog((e&&e.message)||themeErrorText(e&&e.payload),'w');
  }).finally(()=>{
    themeInventoryBusy=false;
    themeRenderLive();
  });
}
function themeHandleFrame(type,o){
  if(!o||typeof o!=='object')o={};
  if(type==='theme_inventory')return;
  if(type==='theme_assets_result'||type==='theme_assets'){
    const rid=String(o.request_id||'');
    const pend=rid&&themePending[rid];
    if(pend){
      clearTimeout(pend.timer);delete themePending[rid];
      if(o.ok===false||o.error||o.success===false){
        const msg=themeErrorText(o);
        if(msg.indexOf('权限')>=0||msg.indexOf('账号')>=0)thLog('账号或主题权限已变化','w');
        pend.reject({message:msg,payload:o});
      }else pend.resolve(o);
    }
    // 精确 sync 响应：{ok,server_ms,assets[],campaigns[]}
    if(Array.isArray(o.assets)||Array.isArray(o.campaigns)||o.server_ms!=null)themeInventoryApply(o);
    else if(o.asset&&typeof o.asset==='object'&&o.asset.theme)themeInventoryApply(o);
    themeRenderLive();
    return;
  }
  if(type==='theme_pilot'){
    themePilotState=o;
    try{S().theme_pilot=themeNormPilot(o);saveCfg();themeMirrorKeys();}catch(e){}
    themeRenderLive();
    return;
  }
  if(type==='theme_scores'){
    themeScoresState=o;
    try{S().theme_scores=themeNormScores(o);saveCfg();themeMirrorKeys();}catch(e){}
    themeRenderLive();
    return;
  }
  if(type==='theme_pager_sounds'){
    themePagerSoundsApply(o);
    return;
  }
}
function themeErrorText(o){
  const r=o||{};
  const raw=r.error&&typeof r.error==='object'?r.error:(r.error||r.message||r.reason||r.err||'');
  const code=String(r.code||r.error_code||(r.error&&typeof r.error==='object'?r.error.code:'')||'');
  const map={
    timeout:'主题服务响应超时',
    http:'主题商店响应 HTTP',
    unauthorized:'账号或主题权限已变化',
    forbidden:'账号或主题权限已变化',
    permission:'账号或主题权限已变化',
    invalid_code:'兑换码无效，仅支持 20 位数字和字母 A–F',
    code_used:'该兑换码已被使用',
    claim_expired:'该限定皮肤已过下载截止时间',
    deadline:'该限定皮肤已过下载截止时间',
    already_claimed:'本期已领取',
    not_available:'暂不可领取',
    not_claimed:'暂不可领取',
    invalid_package:'主题包完整性校验失败',
    checksum:'主题包完整性校验失败',
    checksum_missing:'缺少主题包校验信息',
    invalid_path:'主题包包含非法路径',
    duplicate_file:'存在重复文件',
    invalid_config:'配置无效或已损坏',
    install_failed:'主题安装校验失败'
  };
  if(typeof raw==='string'&&raw){
    const low=raw.toLowerCase();
    if(map[low])return map[low];
    if(raw.indexOf('http')>=0||raw.indexOf('HTTP')>=0)return /HTTP\s*\d+/i.test(raw)?('主题商店响应 HTTP '+raw.match(/HTTP\s*(\d+)/i)[1]):raw;
    return raw;
  }
  if(code&&map[code.toLowerCase()])return map[code.toLowerCase()];
  if(r.http_status)return '主题商店响应 HTTP '+r.http_status;
  if(code)return '主题请求失败 ('+code+')';
  return '主题请求失败，请稍后重试';
}
function themeNormPilot(o){
  if(!o||typeof o!=='object')return null;
  const out={};
  ['theme_id','themeId','active_theme_id','enabled','pilot','assistant','assistant_name','name','mood','state','updated_at']
    .forEach(k=>{if(o[k]!=null)out[k]=o[k];});
  if(o.data&&typeof o.data==='object')Object.assign(out,o.data);
  return out;
}
function themeNormScores(o){
  if(!o||typeof o!=='object')return null;
  const out={};
  ['theme_id','themeId','score','scores','rank','levels','progress','campaign_id','updated_at']
    .forEach(k=>{if(o[k]!=null)out[k]=o[k];});
  if(o.data&&typeof o.data==='object')Object.assign(out,o.data);
  return out;
}
function themePagerSoundsApply(o){
  if(!o||typeof o!=='object')return;
  const id=String(o.theme_id||o.themeId||o.pager_theme_id||o.pagerThemeId||o.id||'');
  const sounds=o.sounds||o.pager_sounds||o.pagerSounds||o.theme_pager_sounds||o.items||o.data||o;
  const clean={};
  const scan=v=>{
    if(!v)return;
    if(Array.isArray(v)){v.forEach(scan);return;}
    if(typeof v==='string'){
      if(/^(https?:|data:|\/)/.test(v))clean.default=clean.default||v;
      return;
    }
    if(typeof v!=='object')return;
    for(const k of ['url','src','data','audio','base64','pager','pager_sound','pagerSound','pagerSfx','melodySound','melody_sound','incoming','sent']){
      const val=v[k];
      if(typeof val==='string'&&val){
        if(k==='base64'||k==='data'||(/^[A-Za-z0-9+/=]{24,}$/.test(val)&&val.indexOf('data:')!==0))
          clean[k]=val.indexOf('data:')===0?val:('data:audio/mpeg;base64,'+val);
        else clean[k]=val;
      }
    }
    if(Array.isArray(v.items))scan(v.items);
  };
  scan(sounds);
  const key=id||'_global';
  themePagerSounds[key]=Object.assign({},themePagerSounds[key]||{},clean);
  try{
    const S_=S();
    S_.theme_pager_sounds=Object.assign({},S_.theme_pager_sounds||{});
    S_.theme_pager_sounds[key]=themePagerSounds[key];
    if(id){S_.pager_theme_id=id;}
    if(o.pager_sound!=null)S_.pager_sound=String(o.pager_sound);
    else if(clean.pager_sound)S_.pager_sound=clean.pager_sound;
    else if(clean.default)S_.pager_sound=clean.default;
    if(o.pager_vibrate!=null)S_.pager_vibrate=!!o.pager_vibrate;
    saveCfg();
    themeMirrorKeys();
  }catch(e){}
  if(cloudThemes[id]&&Object.keys(clean).length)themeRenderLive();
}
function themePlayPagerSound(){
  if(!S().sfx||!S().themePagerSfx)return false;
  const id=S().active_cloud_theme_id||'';
  const srcs=[];const add=v=>{if(typeof v==='string'&&v)srcs.push(v);};
  const pack=themePagerSounds[id]||themePagerSounds['_global'];
  if(pack){add(pack.incoming);add(pack.pager);add(pack.default);}
  const th=id&&cloudThemes[id]&&cloudThemes[id].theme;
  if(th){
    const snd=th.sounds||th.pager_sounds||th.pagerSounds||(th.audio&&th.audio.pager);
    if(typeof snd==='string')add(snd);
    else if(snd&&typeof snd==='object'){add(snd.incoming);add(snd.pager);add(snd.url);add(snd.src);}
  }
  for(const src of srcs){
    try{
      const a=new Audio(src);a.volume=Math.max(0,Math.min(1,(Number(cfg.volume)||90)/100));
      const p=a.play();if(p&&p.catch)p.catch(()=>{});return true;
    }catch(e){}
  }
  return false;
}

/* ---------- cloud theme apply / palette ---------- */
const THEME_CLOUD_VARS=[
  '--chassis-dark','--chassis','--chassis-light','--bezel','--metal','--screw',
  '--key-bg','--key-top','--key-bottom','--key-pressed','--key-text','--key-sub','--key-border',
  '--body-bg1','--body-bg2','--rig-border','--bg','--bg-elev','--bg-card','--bg-well',
  '--plate-top','--plate-mid','--plate-bottom','--plate-border','--plate-text','--plate-legend',
  '--bezel-top','--bezel-bottom','--bezel-border',
  '--lcd-bg','--lcd-bg-active','--lcd-ink','--lcd-muted','--lcd-edge','--lcd-glow',
  '--off-bg','--off-ink',
  '--panel-top','--panel-bottom','--panel-border','--panel-text','--panel-dim',
  '--ctrl-bg','--ctrl-border','--tile-top','--tile-bottom','--tile-border','--tile-text','--tile-dim',
  '--list-bg','--list-border','--list-line','--input-bg','--input-border','--input-text',
  '--btn-text','--drawer-top','--drawer-bottom','--drawer-text','--hover-bg','--ok-text',
  '--accent-top','--accent-bottom','--accent-border','--accent-text',
  '--line','--line-strong','--ink','--ink-2','--ink-3',
  '--orange','--orange-hi','--orange-deep','--orange-top','--orange-mid','--orange-bottom'
];
function themeExtractPalette(theme,swatch){
  const p=(theme&&(theme.palette||theme.colors||theme.color))||{};
  const s=(theme&&(theme.surfaces||theme.surface||theme.ui))||{};
  const w=swatch||{};
  const pick=function(){
    for(let i=0;i<arguments.length;i++){
      const k=arguments[i];
      const vals=[thDeep(p,k),thDeep(s,k),thDeep(w,k)];
      if(k==='chassis'||k==='bezel'||k==='lcd'||k==='ptt'||k==='accent'||k==='border'){
        vals.push(thDeep(w,k));
      }
      for(const v of vals){
        const c=thHex(typeof v==='string'?v:v);
        if(c)return c;
      }
    }
    return '';
  };
  const chassis=pick('chassis','case','body','shell','frame')||'#23272d';
  const border=pick('border','edge','plate','rim')||thMix(chassis,'#ffffff',.16);
  const lcd=pick('lcd','lcd.bg','lcd.background','screen','display','lcd_color')||'#b3ca85';
  const lcdInk=pick('lcd.ink','lcd.fg','lcd.foreground','lcdInk','lcdText','ink')||(thLum(lcd)>.5?'#142110':'#e8efe2');
  const accent=pick('accent','highlight','primary','orange','led')||'#f34b10';
  const ptt=pick('ptt','pttColor','power')||accent;
  const panel=pick('panel','panel.bg','card','drawer')||(thLum(chassis)>.5?thMix(chassis,'#ffffff',.5):thMix(chassis,'#000000',.28));
  const bg=pick('background','bg','backdrop','body')||(thLum(chassis)>.5?thMix(chassis,'#ffffff',.35):thMix(chassis,'#000000',.55));
  const dark=thLum(chassis)<.55;
  const ink=dark?'#f3efe6':'#20242a';
  const dim=dark?thMix(chassis,'#ffffff',.62):thMix(chassis,'#000000',.55);
  return {chassis,border,lcd,lcdInk,accent,ptt,panel,bg,dark,ink,dim,
    lcdActive:thMix(lcd,'#ffffff',.12),lcdEdge:thMix(lcd,'#000000',.18),
    lcdMuted:thMix(lcdInk,lcd,.38)};
}
function themeSetCloudVars(pal){
  const r=document.documentElement.style;
  const dark=pal.dark;
  const chassis=pal.chassis,lcd=pal.lcd,accent=pal.accent;
  const set=(k,v)=>{if(v)r.setProperty(k,v);};
  set('--chassis',chassis);
  set('--chassis-dark',thMix(chassis,'#000000',dark?.4:.18));
  set('--chassis-light',thMix(chassis,'#ffffff',dark?.2:.4));
  set('--bezel',pal.border);
  set('--metal',thMix(pal.border,'#ffffff',.12));
  set('--screw',thMix(pal.border,'#ffffff',.28));
  set('--key-bg',dark?thMix(chassis,'#ffffff',.08):thMix(chassis,'#ffffff',.35));
  set('--key-top',dark?thMix(chassis,'#ffffff',.15):thMix(chassis,'#ffffff',.75));
  set('--key-bottom',dark?thMix(chassis,'#000000',.22):thMix(chassis,'#000000',.12));
  set('--key-pressed',dark?thMix(chassis,'#000000',.4):thMix(chassis,'#000000',.22));
  set('--key-text',pal.ink);
  set('--key-sub',pal.dim);
  set('--key-border',thRgba(pal.border,.65));
  set('--body-bg1',pal.bg);
  set('--body-bg2',thMix(pal.bg,'#000000',.72));
  set('--rig-border',pal.border);
  set('--bg',pal.bg);
  set('--bg-elev',thMix(pal.bg,'#ffffff',dark?.08:.4));
  set('--bg-card',pal.panel);
  set('--bg-well',thMix(pal.bg,'#000000',.3));
  set('--plate-top',thMix(chassis,'#ffffff',dark?.16:.55));
  set('--plate-mid',chassis);
  set('--plate-bottom',thMix(chassis,'#000000',dark?.25:.12));
  set('--plate-border',thRgba(pal.border,.7));
  set('--plate-text',pal.ink);
  set('--plate-legend',pal.dim);
  set('--bezel-top',thMix(pal.border,'#000000',.5));
  set('--bezel-bottom',pal.border);
  set('--bezel-border',thRgba(pal.border,.8));
  set('--lcd-bg',lcd);
  set('--lcd-bg-active',pal.lcdActive);
  set('--lcd-ink',pal.lcdInk);
  set('--lcd-muted',pal.lcdMuted);
  set('--lcd-edge',pal.lcdEdge);
  set('--lcd-glow',thRgba(pal.lcdEdge,.42));
  set('--off-bg',thMix(lcd,'#000000',.55));
  set('--off-ink',thMix(lcd,'#ffffff',.25));
  set('--panel-top',thMix(pal.panel,'#ffffff',dark?.1:.4));
  set('--panel-bottom',thMix(pal.panel,'#000000',dark?.28:.12));
  set('--panel-border',thRgba(pal.border,.6));
  set('--panel-text',pal.ink);
  set('--panel-dim',pal.dim);
  set('--ctrl-bg',thMix(pal.panel,dark?'#ffffff':'#000000',dark?.06:.05));
  set('--ctrl-border',thRgba(pal.border,.55));
  set('--tile-top',thMix(pal.panel,'#ffffff',dark?.07:.4));
  set('--tile-bottom',thMix(pal.panel,'#000000',dark?.2:.08));
  set('--tile-border',thRgba(pal.border,.45));
  set('--tile-text',pal.ink);
  set('--tile-dim',thMix(pal.ink,pal.panel,.32));
  set('--list-bg',thMix(pal.panel,'#000000',dark?.25:.04));
  set('--list-border',thRgba(pal.border,.45));
  set('--list-line',thRgba(pal.border,.28));
  set('--input-bg',thMix(pal.panel,'#000000',dark?.42:.02));
  set('--input-border',thRgba(pal.border,.6));
  set('--input-text',pal.ink);
  set('--btn-text',pal.ink);
  set('--drawer-top',thMix(pal.panel,'#ffffff',dark?.08:.35));
  set('--drawer-bottom',thMix(pal.panel,'#000000',dark?.22:.06));
  set('--drawer-text',pal.ink);
  set('--hover-bg',thMix(pal.panel,'#ffffff',dark?.12:.5));
  set('--ok-text',thMix(accent,'#ffffff',.25));
  set('--accent-top',thRgba(accent,.26));
  set('--accent-bottom',thRgba(accent,.11));
  set('--accent-border',accent);
  set('--accent-text',dark?thMix(accent,'#ffffff',.55):thMix(accent,'#000000',.35));
  set('--line',thRgba(pal.border,.35));
  set('--line-strong',thRgba(pal.border,.7));
  set('--ink',pal.ink);
  set('--ink-2',thMix(pal.ink,pal.panel,.3));
  set('--ink-3',pal.dim);
  set('--orange',accent);
  set('--orange-hi',thMix(accent,'#ffffff',.25));
  set('--orange-deep',thMix(accent,'#000000',.3));
  set('--orange-top',thMix(accent,'#ffffff',.25));
  set('--orange-mid',accent);
  set('--orange-bottom',thMix(accent,'#000000',.3));
}
function themeClearCloudVars(){
  const r=document.documentElement.style;
  THEME_CLOUD_VARS.forEach(k=>r.removeProperty(k));
}
function themeApplyVisual(){
  const root=document.documentElement;
  const S_=S();
  const id=S_.active_cloud_theme_id||'';
  const entry=id&&cloudThemes[id];
  if(entry&&entry.theme){
    const pal=themeExtractPalette(entry.theme,Object.assign({},entry.meta&&entry.meta.swatch||{},themeOwned[id]&&themeOwned[id].swatch||{}));
    themeSetCloudVars(pal);
    root.dataset.skin='CLOUD';
    root.dataset.cloudTheme=id;
    root.dataset.cloudThemeName=entry.meta&&entry.meta.name||id;
  }else{
    themeClearCloudVars();
    delete root.dataset.cloudTheme;
    delete root.dataset.cloudThemeName;
    root.dataset.skin=(S_.lcdTheme||S_.lcd_theme||'RETRO_GREEN');
  }
}
function themePersistActive(id,opt){
  const o=opt||{};
  const S_=S();
  id=id?String(id):'';
  if(id){
    S_.active_cloud_theme_id=id;
    S_.personal_v2_active_theme=id;
    S_.lcd_theme='CLOUD:'+id;
  }else{
    const prev=S_.active_cloud_theme_id||'';
    S_.active_cloud_theme_id='';
    S_.personal_v2_active_theme='';
    if(!S_.lcd_theme||S_.lcd_theme==='CLOUD:'+prev||String(S_.lcd_theme).indexOf('CLOUD:')===0)
      S_.lcd_theme=S_.lcdTheme||'RETRO_GREEN';
  }
  try{saveCfg();themeMirrorKeys();}catch(e){}
  if(!o.silent){
    try{flushRemote(true);}catch(e){}
  }
  if(typeof applySetVisual==='function')applySetVisual();
  else themeApplyVisual();
  themeRenderLive();
}
function themeStatusMeta(id){
  const all=themeListAll();
  const t=all.find(x=>x.id===id)||{id};
  const now=Date.now()+themeServerOffset;
  const d=t.download_deadline||t.downloadDeadlineMs||0;
  const deadline=Number(d)<1e12&&d?Number(d)*1000:Number(d);
  const expired=!!(deadline&&now>deadline);
  const rt=themeRuntime[id]||{};
  const installed=!!cloudThemes[id];
  const installedVer=installed?thNum(cloudThemes[id].version,0):0;
  const canUpdate=installed&&thNum(t.version,0)>installedVer;
  const active=(S().active_cloud_theme_id||'')===id;
  const asset=themeOwned[id]||null;
  const owned=themeAssetActive(asset,now);
  const camp=themeCampaignFor(id);
  const campId=camp?camp.id:(t.campaign&&(t.campaign.id||t.campaign.campaign_id)||t.campaign_id||'');
  const claim=themeClaims[id]||(campId&&themeClaims[campId])||{};
  const claimed=!!(claim.claimed||claim.received||(owned&&asset&&asset.source!==''));
  const eligible=!!camp&&(t.eligible!==false)&&(claim.eligible!==false)&&!claim.expired;
  const campStarted=!!camp&&(thNum(camp.starts,0)<=0||now>=thNum(camp.starts,0));
  const campEnded=!!camp&&thNum(camp.ends,0)>0&&now>thNum(camp.ends,0);
  const campQuotaOk=!!camp&&(!thNum(camp.quota,0)||thNum(camp.claimed,0)<thNum(camp.quota,0));
  const claimable=!!camp&&camp.mode!=='redeem'&&eligible&&campStarted&&!campEnded&&campQuotaOk&&!owned&&!installed&&!expired;
  return {t,now,deadline,expired,rt,installed,installedVer,canUpdate,active,owned,claimed,claimable,campId,claim,camp,asset};
}
function themeCardStateText(id){
  const s=themeStatusMeta(id);
  const arr=[];
  if(s.active)arr.push(['on','已在使用']);
  else if(s.rt.state==='downloading')arr.push(['busy','下载中']);
  else if(s.rt.state==='verifying')arr.push(['busy','校验中']);
  else if(s.rt.state==='installing')arr.push(['busy','安装中']);
  else if(s.rt.state==='error')arr.push(['bad','失败']);
  else if(s.installed)arr.push(['ok','已下载']);
  else arr.push(['dim','未下载']);
  if(s.canUpdate)arr.push(['warn','可更新']);
  if(s.t.favorite)arr.push(['fav','已收藏']);
  if(s.t.limited){
    if(s.claimed)arr.push(['ok','本期已领取']);
    else if(s.expired)arr.push(['dim','已过下载截止时间']);
    else if(s.claimable)arr.push(['warn','限时可领取']);
  }
  return arr;
}

/* ---------- theme list merge / filter ---------- */
function themeListAll(){
  const map={};
  const merge=(id,src)=>{
    if(!id)return;
    map[id]=Object.assign({},map[id]||{},src||{});
  };
  const midpoint=themeManifest.themes||[];
  midpoint.forEach(t=>{
    const n=themeNormManifestTheme(t);if(!n)return;
    merge(n.id,n);
  });
  Object.keys(themeOwned).forEach(id=>{
    const x=themeOwned[id]||{};
    merge(id,{
      id,name:x.name||'',subtitle:x.subtitle||'',badge:x.badge||'',description:x.description||'',
      version:thNum(x.version,0),preview_url:x.preview_url||'',package_url:x.package_url||'',
      sha256:x.sha256||'',swatch:x.swatch||{},owned:!!x.owned,favorite:!!x.favorite,
      claimed:!!x.claimed,limited:!!x.limited,download_deadline:x.download_deadline||0
    });
  });
  Object.keys(cloudThemes).forEach(id=>{
    const c=cloudThemes[id]||{},m=c.meta||{};
    merge(id,{
      id,name:m.name||(c.theme&&c.theme.name)||id,subtitle:m.subtitle||'',
      badge:m.badge||'',description:m.description||'',version:thNum(c.version,1),
      preview_url:m.preview_url||'',package_url:m.package_url||THEME_PACKAGE_PROXY,
      sha256:c.sha256||m.sha256||'',swatch:m.swatch||{},tags:Array.isArray(m.tags)?m.tags:[],
      category:m.category||'',visible:m.visible!==false,
      download_deadline:thNum(m.download_deadline||m.downloadDeadlineMs,0),
      limited:!!(m.limited||m.download_deadline||m.downloadDeadlineMs)
    });
  });
  const hidden=THEME_PREVIEW_OVERRIDE;
  const out=[];
  Object.keys(map).forEach(id=>{
    const t=map[id];
    if(!t.id)t.id=id;
    if(!t.name)t.name=id;
    t.id=id;
    const inst=cloudThemes[id];
    t.installed=!!inst;
    t.installedVersion=inst?thNum(inst.version,0):0;
    t.version=thNum(t.version,inst&&inst.version||1);
    t.downloaded=!!inst;
    const now=Date.now()+themeServerOffset;
    const asset=themeOwned[id]||{};
    t.owned=themeAssetActive(asset,now);
    t.inventoryAsset=asset.id?asset:null;
    t.favorite=themeIsFavorite(id);
    t.preview_url=t.preview_url||asset.preview_url||'';
    t.swatch=t.swatch&&Object.keys(t.swatch).length?t.swatch:(asset.swatch||{});
    t.package_url=t.package_url||asset.package_url||THEME_PACKAGE_PROXY;
    t.sha256=t.sha256||asset.sha256||'';
    const camp=themeCampaignFor(id);
    if(camp){
      t.campaign={id:camp.id,theme:camp.theme,mode:camp.mode,starts:camp.starts,ends:camp.ends,days:camp.days,quota:camp.quota,claimed:camp.claimed,serial:camp.serial};
      t.limited=true;
    }
    t.limited=!!(t.limited||t.download_deadline||t.downloadDeadlineMs);
    t.download_deadline=thNum(t.download_deadline||t.downloadDeadlineMs,0);
    if(THEME_PREVIEW_OVERRIDE&&id===THEME_PREVIEW_OVERRIDE)t.visible=true;
    if(t.visible===false&&!inst&&!t.owned&&!t.favorite&&!camp&&id!==THEME_PREVIEW_OVERRIDE)return;
    out.push(t);
  });
  if(THEME_PREVIEW_OVERRIDE&&!out.some(x=>x.id===THEME_PREVIEW_OVERRIDE)){
    out.push({id:THEME_PREVIEW_OVERRIDE,name:'预览主题 '+THEME_PREVIEW_OVERRIDE,visible:true,
      preview_url:'',swatch:{},installed:false,limited:false});
  }
  const order={};
  themeManifest.themes.forEach((t,i)=>{order[t.id]=i;});
  out.sort((a,b)=>{
    if(a.id===S().active_cloud_theme_id)return -1;
    if(b.id===S().active_cloud_theme_id)return 1;
    if(a.installed!==b.installed)return a.installed?-1:1;
    const oa=order[a.id]==null?9999:order[a.id],ob=order[b.id]==null?9999:order[b.id];
    return oa-ob||a.name.localeCompare(b.name,'zh-CN');
  });
  return out;
}
function themeFilteredList(){
  const q=(themeSearch||'').trim().toLowerCase();
  return themeListAll().filter(t=>{
    if(themeFilter==='downloaded'&&!t.installed)return false;
    if(themeFilter==='undownloaded'&&t.installed)return false;
    if(themeFilter==='updates'&&!(t.installed&&thNum(t.version,0)>t.installedVersion))return false;
    if(themeFilter==='favorites'&&!t.favorite)return false;
    if(themeFilter==='limited'&&!t.limited)return false;
    if(!q)return true;
    const hay=[t.id,t.name,t.subtitle,t.badge,t.description,(t.tags||[]).join(' '),t.category].join(' ').toLowerCase();
    return hay.indexOf(q)>=0;
  });
}

/* ---------- rendering: settings page ---------- */
function themeCountsText(){
  const all=themeListAll();
  const n=all.filter(t=>t.visible!==false||t.installed||t.owned||t.favorite).length;
  return n||themeManifest.themes.length;
}
function themeNoteText(){
  if(themeManifestLoading)return '正在连接云端主题商店…';
  if(themeManifestErr)return themeManifestErr;
  const all=themeListAll();
  const installed=all.filter(t=>t.installed).length;
  if(!connected)return '暂时无法连接主题库，已下载主题仍可使用'+(installed?' · 本机已下载 '+installed+' 款':'');
  if(themeInventoryBusy)return '正在同步主题库存…';
  const upd=all.filter(t=>t.installed&&thNum(t.version,0)>t.installedVersion).length;
  return (installed?'已下载 '+installed+' 款':'主题库已就绪')+(upd?' · 可更新 '+upd+' 款':'')+
    (themeInventoryAt?' · 已同步 '+(new Date(themeInventoryAt).toLocaleTimeString('zh-CN',{hour12:false}).slice(0,5)):'');
}
function themeCurrentPreviewHtml(){
  const S_=S();
  const id=S_.active_cloud_theme_id||'';
  const inst=id&&cloudThemes[id];
  if(inst&&inst.theme){
    const m=inst.meta||{};
    const pal=themeExtractPalette(inst.theme,Object.assign({},m.swatch||{},themeOwned[id]&&themeOwned[id].swatch||{}));
    return '<div class="theme-current-card cloud-active">'+
      '<div class="theme-current-head"><span class="theme-current-tag">当前主题</span>'+
      '<span class="theme-current-name">'+thEsc(m.name||inst.theme.name||id)+'</span></div>'+
      '<div class="theme-current-sub">'+thEsc(m.subtitle||'云端主题 · '+id)+'</div>'+
      '<div class="theme-swatch-row">'+
        '<i style="background:'+pal.chassis+'"></i><i style="background:'+pal.lcd+'"></i>'+
        '<i style="background:'+pal.accent+'"></i><i style="background:'+pal.panel+'"></i>'+
      '</div></div>';
  }
  const skin=S_.lcdTheme||'RETRO_GREEN';
  const b=THEME_BUILTIN.find(x=>x[0]===skin)||THEME_BUILTIN[0];
  return '<div class="theme-current-card">'+
    '<div class="theme-current-head"><span class="theme-current-tag">当前内置皮肤</span>'+
    '<span class="theme-current-name">'+thEsc(b[1])+'</span></div>'+
    '<div class="theme-current-sub">'+thEsc(b[2])+'</div>'+
    '<div class="theme-swatch-row"><i style="background:'+b[3]+'"></i><i style="background:'+b[4]+'"></i>'+
    '<i style="background:'+b[5]+'"></i></div></div>';
}
function renderSkinPage(){
  const box=$('themeCenterMount');if(!box)return;
  const S_=S();
  box.innerHTML=
    '<div class="theme-now" id="currentSkinPreview">'+themeCurrentPreviewHtml()+'</div>'+
    '<div class="mrow theme-entry-row">'+
      '<button class="mbtn act" id="btnOpenThemeCenter">主题中心 · 云端主题商店</button>'+
      '<button class="mbtn" id="btnOpenRedeem">兑换码</button>'+
      '<button class="mbtn" id="btnOpenMore">获取更多</button>'+
    '</div>'+
    '<div class="theme-meta-line"><span id="themeNote">'+thEsc(themeNoteText())+'</span>'+
      '<span id="cloudCount">云端 '+themeCountsText()+' 款</span></div>'+
    '<div class="setgroup" style="margin-top:10px">内置主题皮肤</div>'+
    '<div class="theme-builtin-grid" id="themeBuiltinGrid">'+
      THEME_BUILTIN.map(b=>{
        const sel=!S_.active_cloud_theme_id&&(S_.lcdTheme||'RETRO_GREEN')===b[0];
        return '<button class="theme-builtin-card'+(sel?' act':'')+'" data-builtin="'+b[0]+'">'+
          '<div class="theme-builtin-swatch"><i style="background:'+b[3]+'"></i><i style="background:'+b[4]+'"></i><i style="background:'+b[5]+'"></i></div>'+
          '<div class="theme-builtin-name">'+thEsc(b[1])+'</div>'+
          '<div class="theme-builtin-sub">'+thEsc(b[2])+'</div>'+
          (sel?'<div class="theme-builtin-flag">使用中</div>':'')+
        '</button>';
      }).join('')+
    '</div>'+
    '<p class="note" id="themeNoteMore">'+(THEME_LAB?'主题实验室已开启 · 分数 / 试点数据将实时同步':'云端主题安装后仅在本机生效；删除后可随时从主题库重新下载')+'</p>';
  const openBtn=$('btnOpenThemeCenter');if(openBtn)openBtn.onclick=()=>openThemeCenter();
  const redBtn=$('btnOpenRedeem');if(redBtn)redBtn.onclick=()=>openRedeemDialog();
  const moreBtn=$('btnOpenMore');if(moreBtn)moreBtn.onclick=()=>openThemeCenter('',{filter:'undownloaded',focusStore:true});
  [...box.querySelectorAll('[data-builtin]')].forEach(b=>b.onclick=()=>themeSelectBuiltin(b.dataset.builtin));
}
function themePatchBuiltinGrid(){
  const grid=$('themeBuiltinGrid');if(!grid)return;
  const S_=S();
  [...grid.querySelectorAll('[data-builtin]')].forEach(b=>{
    const sel=!S_.active_cloud_theme_id&&(S_.lcdTheme||'RETRO_GREEN')===b.dataset.builtin;
    b.classList.toggle('act',sel);
    let flag=b.querySelector('.theme-builtin-flag');
    if(sel&&!flag){
      flag=document.createElement('div');flag.className='theme-builtin-flag';flag.textContent='使用中';b.appendChild(flag);
    }else if(!sel&&flag)flag.remove();
  });
}
function themeSelectBuiltin(id){
  themePersistActive('',{silent:true});
  try{setPref('lcdTheme',id);}catch(e){
    S().lcdTheme=id;S().lcd_theme=id;
  }
  try{S().active_cloud_theme_id='';S().personal_v2_active_theme='';S().lcd_theme=id;saveCfg();flushRemote(true);}catch(e){}
  if(typeof applySetVisual==='function')applySetVisual();
  const b=THEME_BUILTIN.find(x=>x[0]===id);
  thLog('机身主题皮肤 · '+(b?b[1]:id),'g');
  themeRenderLive();
}
function renderSkinPageLive(){
  if($('themeCenterMount')&&setPageNow==='SKIN'&&(!$('themeBuiltinGrid')||!$('themeCenterMount').children.length))renderSkinPage();
  else{
    const now=$('currentSkinPreview');if(now)now.innerHTML=themeCurrentPreviewHtml();
    const note=$('themeNote');if(note)note.textContent=themeNoteText();
    const cnt=$('cloudCount');if(cnt)cnt.textContent='云端 '+themeCountsText()+' 款';
    themePatchBuiltinGrid();
  }
}

/* ---------- rendering: theme center modal ---------- */
function openThemeCenter(previewId,opts){
  const o=opts||{};
  themeModalOpen=true;
  if(o.filter&&THEME_FILTERS.some(x=>x[0]===o.filter))themeFilter=o.filter;
  if(o.search!=null)themeSearch=String(o.search);
  themeDetailId=previewId||themeDetailId||S().active_cloud_theme_id||'';
  if(!themeDetailId){const first=themeFilteredList()[0];if(first)themeDetailId=first.id;}
  openModal(themeCenterHtml(),true);
  const modal=$('modal');if(modal)modal.classList.add('theme-center-modal');
  bindThemeCenter();
  themeRenderCenterList();
  if(!o.quiet){
    if(!themeManifestAt||o.forceManifest)themeRefreshManifest(!!o.forceManifest);
    if(themeWsReady())themeSync(null,8000).catch(()=>{});
  }
  themeRenderCenterMeta();
  if(o.focusStore){
    const store=$('themeStoreList');
    if(store&&store.scrollIntoView)try{store.scrollIntoView({block:'start'});}catch(e){}
  }
}
function themeCenterHtml(){
  return '<div class="theme-center">'+
    '<div class="theme-center-head"><div><div class="theme-center-title">主题中心</div>'+
      '<div class="theme-center-sub">云端主题商店 · 主题库</div></div>'+
      '<button class="x" id="themeClose">关闭</button></div>'+
    '<div class="theme-center-top">'+
      '<div class="theme-now" id="currentSkinPreview">'+themeCurrentPreviewHtml()+'</div>'+
      '<div class="theme-center-tools">'+
        '<input class="minput" id="ThemeSearch" placeholder="搜索主题名称或标签" maxlength="40">'+
        '<div class="theme-filters" id="ThemeFilters">'+
          THEME_FILTERS.map(f=>'<button class="chip'+(themeFilter===f[0]?' act':'')+'" data-th-filter="'+f[0]+'">'+f[1]+'</button>').join('')+
        '</div>'+
        '<div class="theme-meta-line"><span id="themeNote">'+thEsc(themeNoteText())+'</span>'+
          '<span id="cloudCount">云端 '+themeCountsText()+' 款</span></div>'+
        '<div class="theme-center-actions">'+
          '<button class="mbtn act" id="themeRedeemBtn">兑换码</button>'+
          '<button class="mbtn" id="themeRefreshBtn">刷新主题库</button>'+
          '<button class="mbtn" id="themeAllBtn">'+(themeFilter==='favorites'?'全部主题':'我的收藏')+'</button>'+
        '</div>'+
      '</div>'+
    '</div>'+
    '<div class="theme-detail" id="themeDetail"></div>'+
    '<div class="theme-store" id="themeStoreList"></div>'+
    '<div class="theme-center-foot"><span id="themeFootNote">'+
      (THEME_LAB?'主题实验室 · PREVIEW_THEME_ID='+thEsc(THEME_PREVIEW_OVERRIDE||'—'):'已下载主题离线可用 · 删除本地主题后会切回内置主题')+
    '</span></div>'+
  '</div>';
}
function bindThemeCenter(){
  const close=$('themeClose');if(close)close.onclick=()=>{themeModalOpen=false;closeModal();};
  const search=$('ThemeSearch');
  if(search){
    search.value=themeSearch;
    search.oninput=()=>{themeSearch=search.value;themeRenderCenterList();};
  }
  [...document.querySelectorAll('[data-th-filter]')].forEach(b=>b.onclick=()=>{
    themeFilter=b.dataset.thFilter;
    [...document.querySelectorAll('[data-th-filter]')].forEach(x=>x.classList.toggle('act',x.dataset.thFilter===themeFilter));
    themeRenderCenterList();
  });
  const rb=$('themeRedeemBtn');if(rb)rb.onclick=()=>openRedeemDialog();
  const fb=$('themeRefreshBtn');if(fb)fb.onclick=()=>{
    if(fb.disabled)return;
    themeRefreshManifest(true);
    if(themeWsReady())themeSync(null,8000).catch(e=>thLog((e&&e.message)||'主题服务响应超时','w'));
    themeRenderCenterMeta();
  };
  const ab=$('themeAllBtn');if(ab)ab.onclick=()=>{
    themeFilter=themeFilter==='favorites'?'all':'favorites';
    [...document.querySelectorAll('[data-th-filter]')].forEach(x=>x.classList.toggle('act',x.dataset.thFilter===themeFilter));
    themeRenderCenterList();
    const store=$('themeStoreList');
    if(store&&store.scrollIntoView)try{store.scrollIntoView({block:'start'});}catch(e){}
  };
  const store=$('themeStoreList');
  if(store){
    store.onclick=e=>{
      const act=e.target.closest('[data-th-action]');
      if(act){
        e.preventDefault();e.stopPropagation();
        themeDoAction(act.dataset.thAction,act.dataset.thId);
        return;
      }
      const card=e.target.closest('[data-th-card]');
      if(card)themeOpenDetail(card.dataset.thCard);
    };
  }
  const detail=$('themeDetail');
  if(detail){
    detail.onclick=e=>{
      const act=e.target.closest('[data-th-action]');
      if(!act)return;
      e.preventDefault();e.stopPropagation();
      themeDoAction(act.dataset.thAction,act.dataset.thId);
    };
  }
}
function themeSearchInputReset(){const s=$('ThemeSearch');if(s)s.value=themeSearch;}
function themeSafeId(id){return String(id||'').replace(/[^a-zA-Z0-9_\-]/g,'_');}
function themePreviewHtml(t,compact){
  const sw=t.swatch||{};
  const c1=thHex(sw.chassis)||thHex(sw.chassisLight)||'#2a2f36';
  const c2=thHex(sw.lcd)||'#b3ca85';
  const c3=thHex(sw.accent)||thHex(sw.ptt)||'#f34b10';
  const img=t.preview_url?'<img class="theme-card-img" loading="lazy" src="'+thEsc(t.preview_url)+'" alt="" onerror="this.style.display=\'none\'">':'';
  return '<div class="theme-card-preview" style="--th-a:'+c1+';--th-b:'+c2+';--th-c:'+c3+'">'+
    '<div class="theme-card-swatch"><i></i><i></i><i></i></div>'+img+
    (compact?'':'<span class="theme-card-badge">'+thEsc(t.badge||'')+'</span>')+
  '</div>';
}
function themeCardMainAction(s){
  const rt=s.rt||{};
  const busy=rt.state==='downloading'||rt.state==='verifying'||rt.state==='installing';
  const active=s.active,inst=s.installed,canUp=s.canUpdate;
  let mainAction='下载并应用',mainKind='download';
  if(active){mainAction='已在使用';mainKind='active';}
  else if(inst&&canUp){mainAction='更新主题';mainKind='update';}
  else if(inst){mainAction='使用';mainKind='use';}
  else if(s.claimable){mainAction='限时领取';mainKind='claim';}
  else if(s.owned){mainAction='下载并应用';mainKind='download';}
  else if(s.expired){mainAction='已过下载截止时间';mainKind='expired';}
  else if(!s.owned){mainAction='未拥有';mainKind='locked';}
  return {mainAction,mainKind,busy,disabled:busy||mainKind==='active'||mainKind==='expired'||mainKind==='locked'};
}
function themeCardDynamicHtml(t){
  const s=themeStatusMeta(t.id);
  const states=themeCardStateText(t.id);
  const rt=s.rt||{};
  const ma=themeCardMainAction(s);
  const labels={active:'已在使用',download:'下载并应用',update:'更新主题',use:'使用',claim:'限时领取',expired:'已过下载截止时间',locked:'未拥有'};
  const txt=ma.busy?(rt.state==='downloading'?'下载中…':rt.state==='verifying'?'校验中…':'安装中…'):(labels[ma.mainKind]||ma.mainAction);
  return '<div class="theme-card-tags">'+
      states.map(x=>'<span class="theme-state '+x[0]+'">'+x[1]+'</span>').join('')+
      (t.size_text?'<span class="theme-state size">'+thEsc(t.size_text)+'</span>':'')+
    '</div>'+
    ((rt.state&&rt.msg)?'<div class="theme-card-msg '+(rt.state==='error'?'bad':'')+'">'+thEsc(rt.msg)+'</div>':'')+
    (t.limited&&s.deadline&&!s.expired&&!s.claimed?'<div class="theme-card-deadline">下载截止时间 '+thEsc(thDateText(s.deadline))+'</div>':'')+
    (t.limited&&s.expired&&!s.installed&&!s.claimed?'<div class="theme-card-deadline bad">该限定皮肤已过下载截止时间</div>':'')+
    ((s.camp&&!s.expired)?'<div class="theme-card-deadline">'+(s.claimable?'限时可领取 · 截止 '+thEsc(thDateText(s.camp.ends)||'未设置'):(s.owned?'本期已领取 · 编号 #'+(s.claim.serial!=null?s.claim.serial:'—'):'本期领取已结束'))+'</div>':'')+
    '<div class="theme-card-btns">'+
      '<button class="mbtn'+(ma.mainKind==='download'||ma.mainKind==='use'||ma.mainKind==='update'||ma.mainKind==='claim'?' act':'')+'" data-th-action="'+ma.mainKind+'" data-th-id="'+thEsc(t.id)+'"'+
        (ma.disabled?' disabled':'')+' title="'+(ma.mainKind==='locked'?'通过兑换码或限时领取获得该主题':'')+'">'+thEsc(txt)+'</button>'+
      '<button class="mbtn th-fav'+(t.favorite?' on':'')+'" data-th-action="'+(t.favorite?'unfavorite':'favorite')+'" data-th-id="'+thEsc(t.id)+'" title="'+(t.favorite?'取消收藏':'收藏')+'" aria-label="'+(t.favorite?'取消收藏':'收藏')+'">'+(t.favorite?'★':'☆')+'</button>'+
      (s.installed?'<button class="mbtn th-del" data-th-action="delete" data-th-id="'+thEsc(t.id)+'">删除</button>':'')+
    '</div>';
}
function themeCardHtml(t){
  const s=themeStatusMeta(t.id);
  return '<div class="cloud-card'+(themeDetailId===t.id?' sel':'')+(s.active?' active':'')+'" data-th-card="'+thEsc(t.id)+'">'+
    themePreviewHtml(t)+
    '<div class="theme-card-body">'+
      '<div class="theme-card-head"><span class="theme-card-name">'+thEsc(t.name)+'</span>'+
        (t.version?'<span class="theme-card-ver">v'+thEsc(t.version)+'</span>':'')+'</div>'+
      '<div class="theme-card-sub">'+thEsc(t.subtitle||t.description||'云端主题')+'</div>'+
      '<div class="theme-card-dyn">'+themeCardDynamicHtml(t)+'</div>'+
    '</div>'+
  '</div>';
}
function themeCardSig(t){
  const s=themeStatusMeta(t.id);
  const ma=themeCardMainAction(s);
  return [t.name,t.subtitle,t.description,t.version,t.size_text,t.favorite?1:0,
    s.active?1:0,s.installed?1:0,s.canUpdate?1:0,s.owned?1:0,s.claimable?1:0,s.claimed?1:0,
    s.expired?1:0,s.deadline,s.rt.state||'',s.rt.msg||'',s.campId,
    s.claim.serial!=null?s.claim.serial:'',ma.mainKind,ma.disabled?1:0].join('\x1f');
}
function themePatchCard(el,t){
  if(!el||!t)return;
  el.classList.toggle('sel',themeDetailId===t.id);
  const sig=themeCardSig(t);
  if(el._thSig===sig)return;
  const s=themeStatusMeta(t.id);
  el.classList.toggle('active',s.active);
  const name=el.querySelector('.theme-card-name');if(name)name.textContent=t.name;
  const ver=el.querySelector('.theme-card-ver');if(ver){if(t.version)ver.textContent='v'+t.version;else ver.textContent='';}
  const sub=el.querySelector('.theme-card-sub');if(sub)sub.textContent=t.subtitle||t.description||'云端主题';
  const dyn=el.querySelector('.theme-card-dyn');if(dyn)dyn.innerHTML=themeCardDynamicHtml(t);
  el._thSig=sig;
}
function themeDetailHtml(){
  const t=themeListAll().find(x=>x.id===themeDetailId);
  if(!t)return '<div class="theme-detail-empty">从下方主题库选择一个主题查看详情</div>';
  const s=themeStatusMeta(t.id);
  const sw=t.swatch||{};
  const c1=thHex(sw.chassis)||'#2a2f36',c2=thHex(sw.lcd)||'#b3ca85',c3=thHex(sw.accent)||'#f34b10';
  const states=themeCardStateText(t.id);
  const rt=s.rt||{};
  const ma=themeCardMainAction(s);
  const labels={active:'已在使用',download:'下载并应用',update:'更新主题',use:'使用主题',claim:'限时领取',expired:'已过下载截止时间',locked:'未拥有'};
  const txt=ma.busy?(rt.state==='downloading'?'下载中…':rt.state==='verifying'?'校验中…':'安装中…'):(labels[ma.mainKind]||ma.mainAction);
  const note=rt.msg?thEsc(rt.msg):(s.camp?(s.claimable?'限时领取 · 截止 '+thEsc(thDateText(s.camp.ends)||'未设置'):(s.owned?'已加入收藏 · 编号 #'+(s.claim.serial!=null?s.claim.serial:'—'):'本期领取已结束')):(t.limited?(s.expired?'限时下载已结束':(s.owned?'已拥有 · 可下载并应用':'限时下载 · 下载截止时间 '+thEsc(thDateText(s.deadline)||'未设置'))):(s.owned?'已拥有 · 可下载并应用':'未拥有 · 可通过兑换码或限时活动获得')));
  return '<div class="theme-detail-inner">'+
    '<div class="theme-detail-preview" style="--th-a:'+c1+';--th-b:'+c2+';--th-c:'+c3+'">'+
      (t.preview_url?'<img loading="lazy" src="'+thEsc(t.preview_url)+'" alt="" onerror="this.style.display=\'none\'">':'')+
      '<div class="theme-detail-swatch"><i></i><i></i><i></i></div>'+
      '<div class="theme-detail-chip">'+thEsc(t.badge||'主题预览')+'</div>'+
    '</div>'+
    '<div class="theme-detail-info">'+
      '<div class="theme-detail-name">'+thEsc(t.name)+'</div>'+
      '<div class="theme-detail-sub">'+thEsc(t.subtitle||'')+'</div>'+
      '<div class="theme-detail-desc">'+thEsc(t.description||'暂无主题介绍')+'</div>'+
      '<div class="theme-card-tags">'+states.map(x=>'<span class="theme-state '+x[0]+'">'+x[1]+'</span>').join('')+
        (t.size_text?'<span class="theme-state size">'+thEsc(t.size_text)+'</span>':'')+
        (t.updated_at?'<span class="theme-state size">更新 '+thEsc(t.updated_at)+'</span>':'')+
      '</div>'+
      '<div class="theme-detail-note" id="themeDetailNote">'+note+'</div>'+
      '<div class="theme-detail-btns">'+
        '<button class="mbtn act" data-th-action="'+ma.mainKind+'" data-th-id="'+thEsc(t.id)+'"'+
          (ma.disabled?' disabled':'')+'>'+thEsc(txt)+'</button>'+
        '<button class="mbtn th-fav'+(t.favorite?' on':'')+'" data-th-action="'+(t.favorite?'unfavorite':'favorite')+'" data-th-id="'+thEsc(t.id)+'">'+(t.favorite?'★ 已收藏':'☆ 收藏')+'</button>'+
        (s.installed?'<button class="mbtn" data-th-action="delete" data-th-id="'+thEsc(t.id)+'">删除本地主题</button>':'')+
        '<button class="mbtn" data-th-action="back" data-th-id="'+thEsc(t.id)+'">返回主题库</button>'+
      '</div>'+
    '</div>'+
  '</div>';
}
function themeDetailSig(){
  const t=themeListAll().find(x=>x.id===themeDetailId);
  if(!t)return 'empty|'+themeDetailId+'|'+themeFilter+'|'+themeSearch;
  const s=themeStatusMeta(t.id);
  const ma=themeCardMainAction(s);
  return [themeDetailId,t.name,t.subtitle,t.description,t.badge,t.version,t.preview_url,t.size_text,t.updated_at,
    s.active?1:0,s.installed?1:0,s.installedVer,s.canUpdate?1:0,s.owned?1:0,s.claimable?1:0,s.claimed?1:0,
    s.expired?1:0,s.deadline,s.t.favorite?1:0,s.rt.state||'',s.rt.msg||'',s.campId,ma.mainKind,ma.disabled?1:0,
    s.claim.serial!=null?s.claim.serial:''].join('\x1f');
}
function themeRenderCenterMeta(){
  const note=$('themeNote');if(note)note.textContent=themeNoteText();
  const cnt=$('cloudCount');if(cnt)cnt.textContent='云端 '+themeCountsText()+' 款';
  const rb=$('themeRefreshBtn');if(rb)rb.disabled=themeManifestLoading||themeInventoryBusy;
  const ab=$('themeAllBtn');if(ab)ab.textContent=themeFilter==='favorites'?'全部主题':'我的收藏';
  const detail=$('themeDetail');
  if(detail){
    const sig=themeDetailSig();
    if(detail.dataset.thSig!==sig){
      detail.innerHTML=themeDetailHtml();
      detail.dataset.thSig=sig;
    }
  }
  const cur=$('currentSkinPreview');if(cur)cur.innerHTML=themeCurrentPreviewHtml();
}
function themeRenderCenterList(force){
  const listEl=$('themeStoreList');if(!listEl)return;
  const list=themeFilteredList();
  const ids=list.map(t=>t.id).join('|');
  if(!list.length){
    const msg=(themeSearch.trim()||themeFilter==='all'||themeFilter==='downloaded'||themeFilter==='undownloaded'||themeFilter==='updates')?'没有符合条件的主题':
      (themeFilter==='favorites'?'还没有收藏主题':'暂无可领取的限时主题');
    if(listEl.dataset.thIds!==''||!listEl.querySelector('.theme-empty')){
      listEl.innerHTML='<div class="theme-empty">'+thEsc(msg)+'</div>';
      listEl.dataset.thIds='';
    }else{
      const e=listEl.querySelector('.theme-empty');if(e)e.textContent=msg;
    }
  }else if(force||listEl.dataset.thIds!==ids||!listEl.querySelector('[data-th-card]')){
    listEl.innerHTML=list.map(themeCardHtml).join('');
    listEl.dataset.thIds=ids;
    [...listEl.querySelectorAll('[data-th-card]')].forEach((el,i)=>{
      const t=list[i];if(t)el._thSig=themeCardSig(t);
    });
  }else{
    const els={};
    [...listEl.querySelectorAll('[data-th-card]')].forEach(el=>{els[el.dataset.thCard]=el;});
    list.forEach(t=>{if(els[t.id])themePatchCard(els[t.id],t);});
  }
  themeRenderCenterMeta();
}
function bindThemeCards(){}
function themeRenderLive(){
  if(themeModalOpen&&$('themeStoreList')){
    themeRenderCenterList(false);
  }
  renderSkinPageLive();
}
function themeOpenDetail(id){
  if(themeDetailId===id)return;
  themeDetailId=id;
  themeRenderCenterList(false);
  const d=$('themeDetail');
  if(d&&d.scrollIntoView)try{d.scrollIntoView({block:'nearest'});}catch(e){}
}

/* ---------- actions ---------- */
function themeDoAction(action,id){
  const s=themeStatusMeta(id);
  if(action==='active'||action==='locked')return;
  if(action==='use'){
    if(!s.owned&&!s.installed){
      thLog('账号或主题权限已变化','w');themeRenderLive();return;
    }
    themePersistActive(id);
    thLog('已切换到云端主题 · '+s.t.name,'g');
    try{sfxTone('key');}catch(e){}
    themeRenderLive();
    return;
  }
  if(action==='download'||action==='update'){themeDownload(id);return;}
  if(action==='claim'){themeClaim(id);return;}
  if(action==='delete'){openDeleteThemeDialog(id);return;}
  if(action==='favorite'){themeFavorite(id,true);return;}
  if(action==='unfavorite'){themeFavorite(id,false);return;}
  if(action==='back'){
    themeDetailId='';
    themeRenderCenterList(false);
    const store=$('themeStoreList');
    if(store&&store.scrollIntoView)try{store.scrollIntoView({block:'nearest'});}catch(e){}
    return;
  }
}
function themeFavorite(id,on){
  const want=on==null?!themeIsFavorite(id):!!on;
  if(want)themeFavorites[id]=true;else delete themeFavorites[id];
  themeFavSave();
  thLog(want?'已收藏主题':'已取消收藏',want?'g':'w');
  themeRenderLive();
}
async function themeClaim(id){
  const s=themeStatusMeta(id);
  if(s.expired){thLog('该限定皮肤已过下载截止时间','w');themeRenderLive();return;}
  if(!s.camp){
    const msg='暂不可领取';
    themeRuntimeSet(id,{state:'error',msg});thLog(msg,'w');return;
  }
  const campId=Number(s.camp.id);
  if(!isFinite(campId)){
    themeRuntimeSet(id,{state:'error',msg:'暂不可领取'});return;
  }
  themeRuntimeSet(id,{state:'installing',msg:'正在领取限时主题…'});
  try{
    const r=await themeWsAction('claim',{campaign:campId},15000);
    const serial=r&&r.serial!=null?r.serial:null;
    themeClaims[id]=Object.assign({},themeClaims[id]||{},{claimed:true,campaign_id:campId,serial,claimed_at:Date.now()});
    themeClaims[campId]=Object.assign({},themeClaims[campId]||{},{claimed:true,id:campId,theme:id,serial,claimed_at:Date.now()});
    if(r&&r.asset)themeInventoryApply({asset:r.asset});
    themeRuntimeSet(id,{state:'installing',msg:'领取成功，正在同步主题库存…'});
    await themeSync(null,8000).catch(()=>{});
    themeRuntimeClear(id);
    thLog('已加入收藏 · 编号 #'+(serial!=null?serial:'—'),'g');
    await themeDownload(id);
  }catch(e){
    const msg=(e&&e.payload)?themeErrorText(e.payload):((e&&e.message)||'领取失败');
    themeRuntimeSet(id,{state:'error',msg});
    thLog(msg,'e');
  }
}
function themePickPackageUrl(meta){
  const fmt=String(meta&&meta.pack_format||'pure_v2');
  if(!fmt||fmt==='pure_v2')return THEME_PACKAGE_PROXY;
  const u=String(meta&&meta.package_url||'');
  if(!u)return THEME_PACKAGE_PROXY;
  try{
    const abs=new URL(u,location.href);
    if(/^https?:$/.test(abs.protocol)&&/(^|\.)whatbb\.live$/i.test(abs.hostname)&&/\/theme-package\/?$/.test(abs.pathname))
      return THEME_PACKAGE_PROXY;
  }catch(e){}
  return u;
}
async function themeAuthorizeTheme(id,meta){
  if(!themeWsReady())throw {message:'暂时无法连接主题库，已下载主题仍可使用',code:'offline'};
  if(!themeAssetAllowed(id)){
    try{await themeSync(null,8000);}catch(e){}
    if(!themeAssetAllowed(id)){
      throw {message:'未拥有或已到期',code:'not_owned'};
    }
  }
  const r=await themeWsAction('authorize',{theme:id},12000);
  const ticket=r&&r.ticket!=null?String(r.ticket):'';
  if(!ticket)throw {message:'主题请求失败',payload:r};
  return {ticket,deadline:thNum(r.deadline,0),raw:r};
}
async function themeDownload(id){
  const meta=themeListAll().find(x=>x.id===id);
  if(!meta){thLog('未找到主题 '+id,'e');return;}
  const sha=String(meta.sha256||'').toLowerCase();
  if(!/^[a-f0-9]{64}$/.test(sha)){
    themeRuntimeSet(id,{state:'error',msg:'缺少主题包校验信息'});
    thLog('缺少主题包校验信息','e');return;
  }
  themeRuntimeSet(id,{state:'downloading',msg:'正在申请下载授权…',progress:0});
  thLog('开始下载主题 · '+meta.name,'g');
  let auth=null;
  try{
    auth=await themeAuthorizeTheme(id,meta);
  }catch(e){
    const msg=(e&&e.payload)?themeErrorText(e.payload):((e&&e.message)||'主题请求失败');
    themeRuntimeSet(id,{state:'error',msg});
    thLog(msg,'e');return;
  }
  const ticket=auth.ticket;
  const pkgUrl=themePickPackageUrl(meta);
  const packFormat=String(meta.pack_format||'pure_v2');
  try{
    themeRuntimeSet(id,{state:'downloading',msg:'正在下载并校验主题包…'});
    const headers={'Accept':'application/octet-stream','Authorization':'Bearer '+ticket,'X-WhatBB-Pack':packFormat};
    const r=await themeFetchWithTimeout(pkgUrl,{headers},60000);
    if(!r.ok){
      if(r.status===401||r.status===403)throw {message:'账号或主题权限已变化'};
      throw {message:'主题商店响应 HTTP '+r.status};
    }
    const buf=await r.arrayBuffer();
    if(!buf||buf.byteLength<22)throw {message:'主题包完整性校验失败'};
    themeRuntimeSet(id,{state:'verifying',msg:'正在下载并校验主题包…'});
    const digest=await themeSha256(buf);
    if(!digest||digest!==sha)throw {message:'主题包完整性校验失败'};
    themeRuntimeSet(id,{state:'installing',msg:'正在校验主题包内容…'});
    const themeJson=await themeExtractPackage(buf);
    if(!themeJson||typeof themeJson!=='object'||Array.isArray(themeJson))throw {message:'配置无效或已损坏'};
    if(themeJson.schema_version!=null&&thNum(themeJson.schema_version,0)>2)throw {message:'配置无效或已损坏'};
    if(themeJson.id&&String(themeJson.id)!==id)throw {message:'配置无效或已损坏'};
    if(themeJson.version!=null&&thNum(themeJson.version,0)!==thNum(meta.version,0))throw {message:'配置无效或已损坏'};
    if(!themeAssetAllowed(id))throw {message:'账号或主题权限已变化'};
    const metaClean=Object.assign({},meta);
    delete metaClean.installed;delete metaClean.downloaded;delete metaClean.installedVersion;delete metaClean.owned;
    cloudThemes[id]={
      id,version:thNum(meta.version,1),sha256:sha,installedAt:Date.now(),
      meta:metaClean,theme:themeJson
    };
    themeLibSave();
    if(themeOwned[id])themeOwned[id].owned=true;
    themeRuntimeClear(id);
    thLog('主题下载完成并应用 · '+meta.name,'g');
    if((S().active_cloud_theme_id||'')!==id)themePersistActive(id,{silent:true});
    else if(typeof applySetVisual==='function')applySetVisual();
    try{sfxTone('sent');}catch(e){}
    themeRenderLive();
  }catch(e){
    const msg=(e&&e.message)||'主题安装校验失败';
    themeRuntimeSet(id,{state:'error',msg});
    thLog(msg,'e');
  }
}
async function themeSha256(buf){
  if(window.crypto&&crypto.subtle&&crypto.subtle.digest){
    try{
      const d=await crypto.subtle.digest('SHA-256',buf);
      return [...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,'0')).join('');
    }catch(e){}
  }
  return '';
}
/* minimal ZIP reader：校验路径/重复文件，解出 /theme.json，支持 store / deflate-raw */
function themeReadZipDirectory(buf){
  const u8=buf instanceof Uint8Array?buf:new Uint8Array(buf);
  const dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
  const minEocd=Math.max(0,u8.length-65557);
  let eocd=-1;
  for(let i=u8.length-22;i>=minEocd;i--){
    if(dv.getUint32(i,true)===0x06054b50){eocd=i;break;}
  }
  if(eocd<0)throw {message:'主题包完整性校验失败'};
  const count=dv.getUint16(eocd+10,true);
  let p=dv.getUint32(eocd+16,true);
  if(!count||p<0||p>u8.length)throw {message:'主题包完整性校验失败'};
  const dec=new TextDecoder('utf-8');
  const entries=[];const seen={};
  for(let i=0;i<count;i++){
    if(p+46>u8.length||dv.getUint32(p,true)!==0x02014b50)throw {message:'主题包完整性校验失败'};
    const method=dv.getUint16(p+10,true);
    const compSize=dv.getUint32(p+20,true);
    const uncompSize=dv.getUint32(p+24,true);
    const nameLen=dv.getUint16(p+28,true);
    const extraLen=dv.getUint16(p+30,true);
    const commentLen=dv.getUint16(p+32,true);
    const localOff=dv.getUint32(p+42,true);
    if(p+46+nameLen>u8.length)throw {message:'主题包完整性校验失败'};
    const rawName=dec.decode(u8.subarray(p+46,p+46+nameLen));
    const name=rawName.replace(/\\/g,'/');
    p+=46+nameLen+extraLen+commentLen;
    if(!name||name.indexOf('\0')>=0||rawName.indexOf('\\')>=0||name[0]==='/'||
      /^[a-zA-Z]:/.test(name)||/(^|\/)\.\.?(\/|$)/.test(name)||
      !/^[A-Za-z0-9._/\-]+$/.test(name))
      throw {message:'主题包包含非法路径'};
    const key=name.replace(/\/+$/,'');
    if(seen[key])throw {message:'存在重复文件'};
    seen[key]=1;
    entries.push({name,method,compSize,uncompSize,localOff});
  }
  return {u8,dv,entries};
}
async function themeReadZipEntry(zip,e){
  const {u8,dv}=zip;
  const lo=e.localOff;
  if(lo+30>u8.length||dv.getUint32(lo,true)!==0x04034b50)throw {message:'主题包完整性校验失败'};
  const nl=dv.getUint16(lo+26,true),el=dv.getUint16(lo+28,true);
  const start=lo+30+nl+el,end=start+e.compSize;
  if(start<0||end>u8.length)throw {message:'主题包完整性校验失败'};
  const data=u8.subarray(start,end);
  if(e.method===0)return data;
  if(e.method===8){
    if(typeof DecompressionStream==='undefined')throw {message:'配置无效或已损坏'};
    try{
      const ds=new DecompressionStream('deflate-raw');
      const w=ds.writable.getWriter();
      await w.write(data);await w.close();
      const ab=await new Response(ds.readable).arrayBuffer();
      return new Uint8Array(ab);
    }catch(err){throw {message:'配置无效或已损坏'};}
  }
  throw {message:'配置无效或已损坏'};
}
async function themeExtractPackage(buf){
  const zip=themeReadZipDirectory(buf);
  let target=null;
  for(const e of zip.entries){
    if(e.name==='theme.json'||/(^|\/)theme\.json$/i.test(e.name)){
      if(!target||e.name.length<target.name.length)target=e;
    }
  }
  if(!target)throw {message:'配置无效或已损坏'};
  const bytes=await themeReadZipEntry(zip,target);
  let text='';
  try{text=new TextDecoder('utf-8').decode(bytes);}catch(e){throw {message:'配置无效或已损坏'};}
  let theme;
  try{theme=JSON.parse(text);}catch(e){throw {message:'配置无效或已损坏'};}
  if(!theme||typeof theme!=='object'||Array.isArray(theme))throw {message:'配置无效或已损坏'};
  if(theme.schema_version!=null&&thNum(theme.schema_version,0)<1)throw {message:'配置无效或已损坏'};
  if(!theme.palette&&!theme.colors&&!theme.surfaces)throw {message:'配置无效或已损坏'};
  return theme;
}

/* ---------- delete / redeem dialogs ---------- */
function themeBackFromDialog(){
  if(themeModalOpen&&!$('themeStoreList'))openThemeCenter(themeDetailId);
  else closeModal();
}
function openDeleteThemeDialog(id){
  const t=themeListAll().find(x=>x.id===id)||{id,name:id};
  const delisted=t.visible===false;
  const active=(S().active_cloud_theme_id||'')===id;
  openModal('<h2>确认删除 <button class="x ico" id="tdClose" title="关闭" aria-label="关闭">'+svgIco('close')+'</button></h2>'+
    '<div class="mstate">删除本地主题 · '+thEsc(t.name||id)+'</div>'+
    '<div class="mstate">'+(delisted?'该主题已下架，删除后将无法重新下载':'删除后可以从主题库重新下载')+'</div>'+
    (active?'<div class="mstate">删除后会切回内置主题</div>':'')+
    '<div class="mrow"><button class="mbtn act" id="tdOk">确认删除</button>'+
    '<button class="mbtn" id="tdCancel">取消</button></div>',true);
  const done=()=>themeBackFromDialog();
  $('tdClose').onclick=done;$('tdCancel').onclick=done;
  $('tdOk').onclick=()=>{
    delete cloudThemes[id];themeLibSave();
    if(S().active_cloud_theme_id===id){
      const fallback=S().lcdTheme&&S().lcdTheme!=='CLOUD:'+id?S().lcdTheme:'RETRO_GREEN';
      S().active_cloud_theme_id='';S().personal_v2_active_theme='';
      S().lcd_theme=fallback;S().lcdTheme=fallback;
      try{saveCfg();flushRemote(true);}catch(e){}
      if(typeof applySetVisual==='function')applySetVisual();
    }
    delete themeRuntime[id];
    thLog('已删除本地主题 · '+(t.name||id),'w');
    closeModal();
    if(themeModalOpen)openThemeCenter(themeDetailId,{quiet:true});
    themeRenderLive();
  };
}
function openRedeemDialog(prefill){
  const fromCenter=!!(themeModalOpen&&$('themeStoreList'));
  openModal('<div class="theme-center">'+
    '<div class="theme-center-head"><div><div class="theme-center-title">确认兑换</div>'+
      '<div class="theme-center-sub">领取永久主题 · 主题兑换码</div></div>'+
      '<button class="x" id="rdClose">关闭</button></div>'+
    '<div class="theme-redeem">'+
      '<div class="mstate">输入或粘贴兑换码</div>'+
      '<input class="minput" id="redeemCode" maxlength="48" autocomplete="off" spellcheck="false" placeholder="输入或粘贴兑换码" value="'+thEsc(prefill||'')+'">'+
      '<div class="mstate">支持带 WBB 前缀的完整兑换码<br>仅支持 20 位数字和字母 A–F</div>'+
      '<div class="mstate" id="redeemState">兑换成功后主题将加入「我的收藏」</div>'+
      '<div class="mrow"><button class="mbtn act" id="redeemGo">确认兑换</button>'+
      '<button class="mbtn" id="redeemCancel">取消</button></div>'+
    '</div></div>',true);
  const modal=$('modal');if(modal)modal.classList.add('theme-center-modal');
  const close=()=>{themeRedeemBusy=false;if(fromCenter)openThemeCenter(themeDetailId,{quiet:true});else closeModal();};
  $('rdClose').onclick=close;$('redeemCancel').onclick=close;
  $('redeemGo').onclick=()=>themeRedeemSubmit();
  const inp=$('redeemCode');
  if(inp){inp.onkeydown=e=>{if(e.code==='Enter'){e.preventDefault();themeRedeemSubmit();}};setTimeout(()=>{try{inp.focus();}catch(e){}},30);}
}
function themeNormalizeCode(v){
  let s=String(v||'').toUpperCase().replace(/[\s\-_]/g,'');
  if(s.indexOf('WBB')===0)s=s.slice(3);
  return s;
}
function themeRedeemSubmit(){
  if(themeRedeemBusy)return;
  const inp=$('redeemCode'),st=$('redeemState'),btn=$('redeemGo');
  const raw=inp?inp.value:'';
  const code=themeNormalizeCode(raw);
  if(!st)return;
  if(!/^[0-9A-F]{20}$/.test(code)){
    st.className='mstate bad';
    st.textContent='仅支持 20 位数字和字母 A–F · 支持带 WBB 前缀的完整兑换码';
    return;
  }
  if(!themeWsReady()){
    st.className='mstate bad';st.textContent='暂时无法连接主题库，已下载主题仍可使用';
    return;
  }
  themeRedeemBusy=true;if(btn)btn.disabled=true;
  st.className='mstate';st.textContent='正在连接云端主题商店…';
  const payloadCode='WBB'+code;
  themeWsAction('redeem',{code:payloadCode},16000).then(r=>{
    themeRedeemBusy=false;if(btn)btn.disabled=false;
    // 精确 Receipt：{asset:{theme,acquired,expires,source}, campaign, serial}
    const asset=(r&&r.asset&&typeof r.asset==='object'&&!Array.isArray(r.asset))?r.asset:null;
    const themeId=asset?String(asset.theme||''):'';
    const serial=r&&r.serial!=null?r.serial:null;
    if(asset){
      themeInventoryApply({asset,campaign:r.campaign!=null?r.campaign:null,serial});
      if(themeId){themeFavorites[themeId]=true;themeFavSave();}
    }
    const meta=themeId?themeListAll().find(x=>x.id===themeId):null;
    const name=meta?meta.name:themeId;
    st.className='mstate ok';
    st.textContent='领取永久主题成功'+(name?' · '+name:'')+(serial!=null?' · 编号 #'+serial:'')+' · 已加入「我的收藏」';
    thLog('兑换成功 · 领取永久主题'+(name?' '+name:''),'g');
    if(themeWsReady())themeSync(null,8000).catch(()=>{});
    themeRefreshManifest(true);
    themeRenderLive();
    try{sfxTone('sent');}catch(e){}
  }).catch(e=>{
    themeRedeemBusy=false;if(btn)btn.disabled=false;
    const msg=(e&&e.message)||themeErrorText(e&&e.payload);
    st.className='mstate bad';
    st.textContent=msg==='账号或主题权限已变化'?'账号或主题权限已变化 · 请重新连接后再试':msg;
    thLog(msg,'e');
  });
}

/* ---------- init / refresh hooks ---------- */
function themeSettingsPageHtml(){
  return '<div id="themeCenterMount"></div>';
}
function initThemes(){
  if(themeBooted)return;
  themeBooted=true;
  themeLibLoad();
  themeFavLoad();
  themeFilter=THEME_FILTERS.some(x=>x[0]===themeFilter)?themeFilter:'all';
  if(THEME_PREVIEW_OVERRIDE)themeDetailId=THEME_PREVIEW_OVERRIDE;
  if(THEME_PREVIEW_ID&&!themeManifestAt)themeRefreshManifest(false);
  if(S().theme_pilot)themePilotState=Object.assign({local:true},S().theme_pilot);
  if(S().theme_scores)themeScoresState=Object.assign({local:true},S().theme_scores);
  if(S().theme_pager_sounds&&typeof S().theme_pager_sounds==='object'){
    Object.keys(S().theme_pager_sounds).forEach(k=>{themePagerSounds[k]=S().theme_pager_sounds[k];});
  }
  if(!S().active_cloud_theme_id&&S().personal_v2_active_theme&&String(S().personal_v2_active_theme).indexOf('CLOUD:')!==0){
    S().active_cloud_theme_id=String(S().personal_v2_active_theme);
  }
  if(S().active_cloud_theme_id&&!cloudThemes[S().active_cloud_theme_id]){
    S().active_cloud_theme_id='';S().personal_v2_active_theme='';
  }
  if(typeof S().lcd_theme!=='string'||!S().lcd_theme)S().lcd_theme=S().lcdTheme||'RETRO_GREEN';
  themeApplyVisual();
  themeRefreshManifest(false);
}
