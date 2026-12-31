"use strict";
const GL_VS="attribute vec2 aPos; attribute vec2 aUv; uniform float uFlipY; varying vec2 vUv; void main() { gl_Position = vec4(aPos.x, aPos.y * uFlipY, 0.0, 1.0); vUv = aUv; }";
const GL_FS="#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nuniform sampler2D uTex; uniform sampler2D uStamp; uniform sampler2D uPrevious; uniform float uHistoryMix; uniform vec4 uSrcRect; uniform float uMirror; uniform vec2 uTexel; uniform vec2 uOut; uniform int uMode; uniform int uTape; uniform vec4 uTone; uniform vec3 uShadowTint; uniform vec3 uLightTint; uniform vec4 uFx; uniform float uMono; uniform float uSeed; uniform float uLeak; uniform float uLcd; uniform vec4 uDot; uniform vec2 uDotAdj; uniform vec3 uPaper; uniform vec3 uInk; uniform float uHasStamp; varying vec2 vUv; vec2 srcUv(vec2 o) { float x = uMirror > 0.5 ? 1.0 - o.x : o.x; return uSrcRect.xy + vec2(x, o.y) * uSrcRect.zw; } vec3 fetch(vec2 o) { return texture2D(uTex, clamp(srcUv(o), vec2(0.0005), vec2(0.9995))).rgb; } float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); } float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32 + uSeed); return fract(p.x * p.y); } float vnoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = hash(i); float b = hash(i + vec2(1.0, 0.0)); float c = hash(i + vec2(0.0, 1.0)); float d = hash(i + vec2(1.0, 1.0)); return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); } float bayer4(vec2 p) { vec2 q = mod(floor(p), 4.0); float i = q.y * 4.0 + q.x; if (i < 0.5) return 0.0; if (i < 1.5) return 8.0; if (i < 2.5) return 2.0; if (i < 3.5) return 10.0; if (i < 4.5) return 12.0; if (i < 5.5) return 4.0; if (i < 6.5) return 14.0; if (i < 7.5) return 6.0; if (i < 8.5) return 3.0; if (i < 9.5) return 11.0; if (i < 10.5) return 1.0; if (i < 11.5) return 9.0; if (i < 12.5) return 15.0; if (i < 13.5) return 7.0; if (i < 14.5) return 13.0; return 5.0; } vec3 dotMatrix(vec2 uv) { vec2 grid = uDot.xy; vec2 cell = floor(uv * grid); vec2 c = (cell + 0.5) / grid; vec2 h = 0.25 / grid; vec3 s = fetch(c + vec2(-h.x, -h.y)) + fetch(c + vec2(h.x, -h.y)) + fetch(c + vec2(-h.x, h.y)) + fetch(c + vec2(h.x, h.y)); float l = luma(s * 0.25); l = (l - 0.5) * (1.0 + uDotAdj.y * 0.9) + 0.5 + uDotAdj.x * 0.35; float levels = max(uDot.z, 2.0); float d = (bayer4(cell) + 0.5) / 16.0 - 0.5; float q = floor(clamp(l, 0.0, 1.0) * (levels - 1.0) + 0.5 + d) / (levels - 1.0); vec3 col = mix(uInk, uPaper, q); vec2 f = fract(uv * grid); float gap = uDot.w; float on = step(gap, f.x) * step(gap, f.y); return mix(uPaper * 0.86, col, on); } vec3 film(vec2 uv) { vec3 col = fetch(uv); float shortSide = min(uOut.x, uOut.y); vec2 aspect = uOut / shortSide; float hal = uFx.y; float blm = uFx.z; vec3 glow = vec3(0.0); if (hal + blm > 0.001) { float r = 0.012; vec2 rr = vec2(r) / aspect; for (int i = 0; i < 8; i++) { float a = float(i) * 0.785398; vec2 o = vec2(cos(a), sin(a)) * rr; vec3 s1 = fetch(uv + o); vec3 s2 = fetch(uv + o * 2.2); glow += max(s1 - 0.72, 0.0) + max(s2 - 0.72, 0.0) * 0.6; } glow /= 12.8; } float l = luma(col); vec3 c = (col - 0.5) * uTone.x + 0.5; c = c + uTone.y * (1.0 - c) * (1.0 - l); float lc = luma(c); c = mix(vec3(lc), c, uTone.z); if (uMono > 0.5) c = vec3(lc); float sh = 1.0 - smoothstep(0.0, 0.55, lc); float hi = smoothstep(0.45, 1.0, lc); c += uShadowTint * sh * 1.6 + uLightTint * hi * 1.6; vec3 halCol = uMono > 0.5 ? vec3(0.0) : vec3(1.0, 0.32, 0.12); c += halCol * luma(glow) * hal * 2.4; c += vec3(luma(glow)) * blm * 1.6; c = c * (1.0 - uTone.w) + uTone.w; vec2 dv = (uv - 0.5) * aspect; float vig = 1.0 - smoothstep(0.35, 1.05, length(dv)) * uFx.w; c *= vig; if (uLeak > 0.0) { float e = exp(-pow(abs(uv.x - 0.03) * 5.0, 2.0)) * (0.55 + 0.45 * sin(uv.y * 3.1416)); float k = exp(-length((uv - vec2(0.97, 0.12)) * aspect) * 4.0); c += uLeak * (vec3(0.95, 0.24, 0.08) * e * 0.38 + vec3(1.0, 0.52, 0.20) * k * 0.26); } if (uHasStamp > 0.5) { vec4 st = texture2D(uStamp, uv); c += st.rgb; } float g = uFx.x; if (g > 0.0001) { vec2 gp = uv * aspect * 520.0; float n = vnoise(gp) + vnoise(gp * 2.07 + 17.0) * 0.5 - 0.75; float mid = 1.0 - abs(lc - 0.5) * 1.3; c += vec3(n) * g * (0.55 + mid); if (uMono < 0.5) { float cn = vnoise(gp * 0.7 + 91.0) - 0.5; float cm = vnoise(gp * 0.7 + 33.0) - 0.5; c += vec3(cn, -cn * 0.5 + cm * 0.3, cm) * g * 0.35; } } return clamp(c, 0.0, 1.0); } vec3 optical(vec2 uv) { vec3 col = fetch(uv); vec2 aspect = uOut / min(uOut.x, uOut.y); float vig = 1.0 - smoothstep(0.55, 1.15, length((uv - 0.5) * aspect)) * 0.35; return col * vig; } vec3 video(vec2 uv) { float row=floor(uv.y*480.0); float worn=uTape==4?1.0:0.0; float head=smoothstep(.971,.996,uv.y); float dropout=step(.995-worn*.022,hash(vec2(row,3.0))); float jitter=(hash(vec2(row,2.0))-.5)*(.0014+worn*.005+head*.027+dropout*.019); vec2 q=vec2(uv.x+jitter,(row+.5)/480.0); vec2 d=vec2(.0026,0.0); vec3 a=fetch(q); vec3 b=fetch(q-d); vec3 c=fetch(q+d); float y=luma(.5*a+.25*(b+c)); vec3 smear=.35*b+.3*fetch(q-2.0*d)+.2*a+.15*fetch(q-4.0*d); vec3 col=vec3(y)+(smear-luma(smear))*.86; col+=max(vec3(0.0),fetch(q-6.0*d)-.77)*.15; float glow=smoothstep(.74,1.0,luma(fetch(q-3.0*d)+fetch(q+3.0*d))*.5); if(uTape==0) col=col*vec3(1.038,1.005,.938)+vec3(.03,.02,.012)+glow*vec3(.05,.045,.032); if(uTape==1) col+=glow*vec3(.018,.055,.074); if(uTape==2) col+=glow*vec3(.049,.042,.021); if(uTape==1) col=(col-.4)*1.14+vec3(.34,.43,.44); if(uTape==2) col=col*vec3(.92,.91,.84)+vec3(.104,.092,.103); if(uTape==3) col=(col-.45)*1.22+vec3(.43,.46,.49); if(uTape==4) col=mix(col,vec3(y),.36)*.91+.052; col*=.99+.01*cos(row*3.141593); col+=(hash(floor(uv*vec2(420.,480.)))-.5)*(.054+.083*worn+.25*head+dropout*.46); col*=1.0-.22*dot(uv-.5,uv-.5); if(uHistoryMix>.5){ vec3 prev=texture2D(uPrevious,uv).rgb; float decay=uTape==3?.045:(uTape==4?.28:.135); float trail=smoothstep(.12,.76,luma(prev)-luma(col)); col=mix(col,prev,decay+.18*trail); } return col; } void main() { vec2 uv = vUv; vec3 col; if (uMode == 4) { col=texture2D(uTex,uv).rgb; if(uHasStamp>.5){ vec4 s=texture2D(uStamp,uv); col=col*(1.0-s.a)+s.rgb; } } else if (uMode == 3) { col=video(uv); } else if (uMode == 2) { col = dotMatrix(uv); } else if (uMode == 1) { col = optical(uv); } else { if (uLcd > 0.5) { vec2 cells = vec2(uLcd, uLcd * uOut.y / uOut.x); vec2 q = (floor(uv * cells) + 0.5) / cells; col = film(q); float sub = fract(uv.x * cells.x * 3.0); vec3 mask = sub < 0.333 ? vec3(1.0, 0.78, 0.78) : (sub < 0.666 ? vec3(0.78, 1.0, 0.78) : vec3(0.78, 0.78, 1.0)); float row = fract(uv.y * cells.y); col *= mask * (0.86 + 0.14 * step(0.12, row)); col = pow(col, vec3(0.92)) * 1.08; } else { col = film(uv); } } gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0); }";
const FILM_STOCKS=[
{id:'CCD_CLEAR',code:'CCD',name:'千禧通透',iso:'ISO 100',desc:'冷白通透 · 高光微溢',body:'CAM98',mode:0,tone:[1.19,.006,1.04,.012],fx:[.010,.140,.160,.28],shadow:[.004,.010,.028],light:[.026,.018,.004],lcd:320,leak:0},
{id:'CCD_WARM',code:'WARM',name:'日落暖阳',iso:'ISO 100',desc:'暖橙高光 · 胶感肤色',body:'CAM98',mode:0,tone:[1.10,.020,1.10,.022],fx:[.030,.080,.180,.30],shadow:[.020,.008,.002],light:[.040,.020,.002],lcd:320,leak:0},
{id:'CCD_FLASH',code:'FLASH',name:'派对直闪',iso:'ISO 400',desc:'冷白直闪 · 深暗角',body:'CAM98',mode:0,tone:[1.28,.004,1.04,.026],fx:[.020,.200,.440,.52],shadow:[.002,.006,.020],light:[.030,.026,.020],lcd:280,leak:0},
{id:'CCD_MONO',code:'MONO',name:'数码黑白',iso:'ISO 200',desc:'干净灰阶 · 柔和反差',body:'CAM98',mode:0,tone:[1.14,.020,1.0,.018],fx:[.050,.160,.10,.26],mono:1,lcd:300,leak:0},
{id:'GOLD_200',code:'GOLD',name:'暖金 200',iso:'ISO 200',desc:'金黄高光 · 怀旧日常',body:'FILM35',mode:1,tone:[1.12,.030,1.12,.048],fx:[.220,.240,.020,.30],shadow:[.022,.008,.000],light:[.046,.026,.004],leak:.18},
{id:'SUPERIA_400',code:'SUPERIA',name:'青绿 400',iso:'ISO 400',desc:'日系青绿 · 清透街拍',body:'FILM35',mode:1,tone:[1.08,.040,.96,.052],fx:[.160,.040,.200,.026],shadow:[.000,.016,.020],light:[.018,.026,.010],leak:.12},
{id:'PORTRA_160',code:'PORTRAIT',name:'人像 160',iso:'ISO 160',desc:'奶油肤色 · 细腻低反差',body:'FILM35',mode:1,tone:[.98,.046,.90,.034],fx:[.140,.060,.160,.030],shadow:[.018,.008,.012],light:[.036,.022,.014],leak:.08},
{id:'CINE_800',code:'CINE',name:'霓虹 800',iso:'ISO 800',desc:'钨丝暖光 · 青蓝暗部 · 红晕',body:'FILM35',mode:1,tone:[1.20,.020,1.10,.070],fx:[.530,.100,.300,.014],shadow:[.000,.014,.044],light:[.048,.012,.004],leak:.42},
{id:'TRIX_400',code:'TRI-X',name:'黑白 400',iso:'ISO 400',desc:'高反差 · 纪实粗颗粒',body:'FILM35',mode:1,tone:[1.34,.022,1.0,.085],fx:[.030,.280,.040,.42],mono:1,leak:.06},
{id:'INSTANT_COLOR',code:'COLOR',name:'经典彩色相纸',iso:'600',desc:'柔和反差 · 青色暗部',body:'INSTANT',mode:0,tone:[1.01,.048,.92,.030],fx:[.080,.120,.300,.060],shadow:[.000,.018,.024],light:[.030,.022,.010],leak:.10},
{id:'INSTANT_VINTAGE',code:'VINTAGE',name:'褪色旧相纸',iso:'SX-70',desc:'低饱和 · 暖黄褪色',body:'INSTANT',mode:0,tone:[.94,.074,.77,.036],fx:[.060,.140,.340,.064],shadow:[.026,.014,.000],light:[.048,.034,.008],leak:.36},
{id:'INSTANT_MONO',code:'B&W',name:'黑白相纸',iso:'600',desc:'银盐灰阶 · 柔边',body:'INSTANT',mode:0,tone:[1.06,.060,1.0,.034],fx:[.100,.320,.080,.20],mono:1,leak:0},
{id:'DOT',code:'DOT',name:'4 阶点阵',iso:'4 TONES',desc:'128×112 有序抖动',body:'PIXEL',mode:2,tone:[1,0,1,0],fx:[0,0,0,0],dot:[128,112,4,.12],paper:[.93,.94,.86],ink:[.08,.11,.09]}];
const CAM_BODIES=[
{id:'CAM98',title:'CAM-98',name:'千禧 CCD 卡片机',desc:'液晶取景 · 石英日期',icon:'▣',tag:'2.0 MEGA PIXELS',note:'机内 LCD 取景 · 菜单键操作 · 石英日期印'},
{id:'FILM35',title:'FILM-35',name:'旁轴胶片机',desc:'手动过片 · 整卷冲洗',icon:'◎',tag:'35mm RANGEFINDER',note:'光学取景盲拍 · 过片倒片 · 冲洗出接触印样'},
{id:'INSTANT',title:'INSTANT',name:'即影即有',desc:'吐片显影 · 手写题字',icon:'▤',tag:'INSTANT FILM CAMERA',note:'相纸吐片 · 慢慢显影 · 手写题字'},
{id:'PIXEL',title:'PIXEL',name:'点阵相机',desc:'四阶点阵 · 热敏小票',icon:'▦',tag:'DOT MATRIX · 4 TONES',note:'4 阶点阵屏 · BB 热敏打印 · LCD 铭牌'},
{id:'VHS',title:'VHS-89',name:'家用录像机',desc:'磁带录像 · 回放',icon:'▷',tag:'VHS-C',note:'磁带录像 · 时光水印 · 机内回放'}];
const TAPES=[{id:'HOME',name:'暖调家庭录像',label:'HOME 89',tape:0},{id:'TOKYO',name:'青绿霓虹',label:'TOKYO 95',tape:1},
{id:'SUMMER',name:'褪色夏日',label:'SUMMER 92',tape:2},{id:'NEWS',name:'冷调纪实',label:'TV NEWS',tape:3},
{id:'WORN',name:'老化磁带',label:'DAMAGED',tape:4}];
const FINISHES=['VIEWER','DIGITAL','SIGNAL','PAGER','POST','RAINBOW','DATE','BORDER','FILM','PAPER','LCD','SLIP','CLEAN'];
const FINISH_NAMES={VIEWER:'98 看图窗口',DIGITAL:'数码冲印中心',SIGNAL:'极简 BB',PAGER:'BB 留言',POST:'私人邮戳',
RAINBOW:'限定彩虹',DATE:'石英印',BORDER:'冲印白边',FILM:'齿孔底片',PAPER:'相纸',LCD:'寻呼机',SLIP:'寻呼回执',CLEAN:'净片'};
const FLASHES=[['AUTO','⚡A 自动'],['ON','⚡ 强制'],['OFF','⚡× 关闭']];
const PAPERS=[['WHITE','经典白','#f4f1e8'],['CREAM','奶油','#efe1bf'],['BLACK','黑边','#20242a'],['SKY','天空蓝','#bcd6e6']];
const SEALS=[['RED','朱红','#b73a2c'],['BLUE','深蓝','#2d4c86'],['BLACK','黑墨','#2b2723']];
const STAMPS=[['OFF','不印日期'],['DATE','日期'],['DT','日期+时间'],['ID','日期+本机号']];
let camLogText='',camLogCls='';
function camLog(msg,cls){
  camLogText=String(msg||'');camLogCls=cls||'';
  const e=$('camLog');if(e){e.innerHTML=iconize(esc(camLogText));e.className='cam-log '+camLogCls;}
}
let camStream=null,camOpen=false,camBody='',camStock='',camFinish='BORDER',camFlash='AUTO',camStampMode='DATE',
camPaper='WHITE',camSeal='RED',camTape='HOME',camMirror=0,camDotAdj=[0,0],camView='shelf',
camRoll=null,camPapers=null,camClips=null,camDevTimer=null,camRaf=0,camRec=null,camRecChunks=[],camRecAt=0,
camPen=false,camPenStrokes=[],camCapTarget=-1,camBoot=0,camDev=null,camPhotoIndex=-1;
class FilmProgram{
constructor(canvas){
  this.c=canvas;this.gl=canvas.getContext('webgl',{preserveDrawingBuffer:true,alpha:false});
  const gl=this.gl;if(!gl)return;
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);
    if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o;};
  this.p=gl.createProgram();gl.attachShader(this.p,sh(gl.VERTEX_SHADER,GL_VS));
  gl.attachShader(this.p,sh(gl.FRAGMENT_SHADER,GL_FS));gl.linkProgram(this.p);
  if(!gl.getProgramParameter(this.p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(this.p));
  gl.useProgram(this.p);
  this.u={};for(const n of ['uFlipY','uSrcRect','uMirror','uTexel','uOut','uMode','uTape','uTone','uShadowTint',
    'uLightTint','uFx','uMono','uSeed','uLeak','uLcd','uDot','uDotAdj','uPaper','uInk','uHasStamp','uHistoryMix',
    'uTex','uStamp','uPrevious'])this.u[n]=gl.getUniformLocation(this.p,n);
  const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,0,1,1,-1,1,1,-1,1,0,0,1,1,1,0]),gl.STATIC_DRAW);
  const a=gl.getAttribLocation(this.p,'aPos'),b=gl.getAttribLocation(this.p,'aUv');
  gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,16,0);
  gl.enableVertexAttribArray(b);gl.vertexAttribPointer(b,2,gl.FLOAT,false,16,8);
  this.tex=gl.createTexture();this.stamp=gl.createTexture();this.prev=gl.createTexture();
  for(const [i,t] of [[0,this.tex],[1,this.stamp],[2,this.prev]]){
    gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    if(i)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));
  }
  gl.uniform1i(this.u.uTex,0);gl.uniform1i(this.u.uStamp,1);gl.uniform1i(this.u.uPrevious,2);
  gl.uniform1f(this.u.uFlipY,1);gl.uniform4f(this.u.uSrcRect,0,0,1,1);
  gl.uniform1f(this.u.uHistoryMix,0);
  this.stampCanvas=document.createElement('canvas');this.stampCanvas.width=512;this.stampCanvas.height=384;
}
setStamp(on){
  const gl=this.gl,c=this.stampCanvas,x=c.getContext('2d');
  x.clearRect(0,0,c.width,c.height);
  if(on){const d=new Date(),t=camStampMode==='DT'?`${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
    :camStampMode==='ID'?`${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')} ${cfg.id}`
    :`${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')}`;
    x.font='bold 25px ui-monospace,monospace';x.fillStyle='rgba(255,150,70,.92)';
    x.shadowColor='rgba(255,120,40,.9)';x.shadowBlur=12;x.textAlign='right';
    x.fillText(t,c.width-18,c.height-20);}
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.stamp);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);
  gl.uniform1f(this.u.uHasStamp,on?1:0);
}
draw(src,p){
  const gl=this.gl;if(!gl||!src)return;
  const w=this.c.width,h=this.c.height;gl.viewport(0,0,w,h);gl.useProgram(this.p);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
  try{gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);}catch(e){return;}
  gl.uniform2f(this.u.uTexel,1/(src.videoWidth||src.width||w),1/(src.videoHeight||src.height||h));
  gl.uniform2f(this.u.uOut,w,h);gl.uniform1f(this.u.uMirror,p.mirror||0);
  gl.uniform1i(this.u.uMode,p.mode||0);gl.uniform1i(this.u.uTape,p.tape||0);
  gl.uniform4f(this.u.uTone,...(p.tone||[1,0,1,0]));
  gl.uniform3f(this.u.uShadowTint,...(p.shadow||[0,0,0]));
  gl.uniform3f(this.u.uLightTint,...(p.light||[0,0,0]));
  gl.uniform4f(this.u.uFx,...(p.fx||[0,0,0,0]));
  gl.uniform1f(this.u.uMono,p.mono||0);gl.uniform1f(this.u.uSeed,p.seed==null?Math.random()*90:p.seed);
  gl.uniform1f(this.u.uLeak,p.leak||0);gl.uniform1f(this.u.uLcd,p.lcd||0);
  gl.uniform4f(this.u.uDot,...(p.dot||[128,112,4,.12]));
  gl.uniform2f(this.u.uDotAdj,...(p.dotAdj||[0,0]));
  gl.uniform3f(this.u.uPaper,...(p.paper||[.93,.94,.86]));
  gl.uniform3f(this.u.uInk,...(p.ink||[.08,.11,.09]));
  this.setStamp(!!p.stamp);
  gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
}}
function stockById(id){return FILM_STOCKS.find(x=>x.id===id)||FILM_STOCKS[0];}
function bodyById(id){return CAM_BODIES.find(x=>x.id===id)||CAM_BODIES[0];}
function tapeById(id){return TAPES.find(x=>x.id===id)||TAPES[0];}
function camParams(st){
  const s=stockById(st||camStock),p={mode:s.mode,tone:s.tone,fx:s.fx,shadow:s.shadow,light:s.light,
    mono:s.mono||0,lcd:s.lcd||0,leak:s.leak||0,dot:s.dot,dotAdj:camDotAdj,paper:s.paper,ink:s.ink,
    mirror:camMirror,seed:Math.random()*90,
    stamp:camBody==='CAM98'&&camStampMode!=='OFF'};
  if(camBody==='VHS'){p.mode=3;p.tape=tapeById(camTape).tape;p.lcd=0;}
  if(camBody==='CAM98'&&camFlash==='ON'){p.fx=[s.fx[0],s.fx[1],Math.min(1,s.fx[2]+.35),Math.min(1,s.fx[3]+.25)];}
  return p;
}
let camGL=null,camOut=null,camSrcVideo=null,camPreviewGL=null;
function camEnsureGL(){
  if(camGL)return camGL;
  camOut=document.createElement('canvas');camOut.width=800;camOut.height=600;
  try{camGL=new FilmProgram(camOut);}catch(e){logx('相机滤镜初始化失败：'+e.message,'w');camGL=null;}
  return camGL;
}
function camEnsurePreviewGL(){
  const pv=$('camPreview');if(!pv)return null;
  if(!camPreviewGL||camPreviewGL.c!==pv){
    pv.width=640;pv.height=480;
    try{camPreviewGL=new FilmProgram(pv);}catch(e){camPreviewGL=null;}
  }
  return camPreviewGL;
}
function camEnsureStream(){
  if(camStream)return;
  if(!camSrcVideo){camSrcVideo=document.createElement('video');camSrcVideo.playsInline=true;camSrcVideo.muted=true;}
  navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:1280}},audio:camBody==='VHS'}).
    then(s=>{camStream=s;camSrcVideo.srcObject=s;camSrcVideo.play().catch(()=>{});camLoop();}).
    catch(()=>logx('未授予相机权限：仍可在相册柜导入照片冲印','w'));
}
function camLoop(){
  cancelAnimationFrame(camRaf);
  const tick=()=>{
    if(!camOpen)return;
    const pg=camEnsurePreviewGL();
    if(pg&&camSrcVideo&&camSrcVideo.readyState>=2){
      try{pg.draw(camSrcVideo,camParams());}catch(e){}
    }
    if(camRec&&camRec.state==='recording')camRecFrame();
    camRaf=requestAnimationFrame(tick);
  };
  camRaf=requestAnimationFrame(tick);
}
function camShotToCanvas(w,h,p){
  const gl=camEnsureGL();if(!gl||!camSrcVideo||camSrcVideo.readyState<2)return null;
  camOut.width=w;camOut.height=h;camGL.c=camOut;
  camGL.draw(camSrcVideo,p||camParams());
  return camOut;
}
function camCue(name){
  if(!S().sfx)return;
  const P={advance:[.09,760,.6,.28],advanceTick:[.04,1200,.4,.3],ccdBeep:[.07,1760,.5,.02],
    ccdShutter:[.10,980,.7,.28],chipBlip:[.05,2200,.4,.02],chipOk:[.14,1320,.6,.02],
    chipShutter:[.08,1540,.7,.2],eject:[.24,420,.5,.5],load:[.18,660,.5,.3],
    instShutter:[.12,880,.7,.3],leaf:[.075,1320,.8,.35],menuTick:[.03,1500,.4,.05],
    pack:[.20,540,.6,.4],powerOn:[.22,880,.5,.05],rewind:[.42,300,.35,.65],
    locked:[.12,300,.7,.1],thermal:[.36,600,.3,.45]};
  const q=P[name]||P.menuTick,b=pcmNew(q[0]);
  pcmTone(b,q[1],q[2],30);pcmNoise(b,q[3],0,q[0]);
  sfxPlay(pcmFinish(b,24000));
}

function camDateText(){
  const d=new Date(),y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),dd=String(d.getDate()).padStart(2,'0');
  if(camStampMode==='DT')return `${y}.${m}.${dd} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
  if(camStampMode==='ID')return `${y}.${m}.${dd} ${cfg.id}`;
  return `${y}.${m}.${dd}`;
}
function applyFinish(src,o){
  const w=src.width||800,h=src.height||600,c=document.createElement('canvas');c.width=w;c.height=h;
  const x=c.getContext('2d');x.drawImage(src,0,0,w,h);
  const q=(s)=>Math.round(h*s/600),pad=q(22),f=q(13),tf=q(11);
  x.textBaseline='alphabetic';
  const F=o.finish||'CLEAN';
  if(F==='BORDER'){x.fillStyle='#f5f2e9';x.fillRect(0,0,w,pad/2);x.fillRect(0,h-pad/2,w,pad/2);
    x.fillRect(0,0,pad/2,h);x.fillRect(w-pad/2,0,pad/2,h);
    x.fillStyle='#8a8578';x.font=`${tf}px ui-monospace,monospace`;x.textAlign='right';
    x.fillText('WHAT BB  '+(o.stock||''),w-pad,h-pad);}
  else if(F==='PAPER'){x.fillStyle='#f4f1e8';x.fillRect(0,0,w,pad);x.fillRect(0,h-pad*2,w,pad*2);
    x.fillRect(0,0,pad,h);x.fillRect(w-pad,0,pad,h);
    x.fillStyle='#3a3128';x.font=`${tf}px ui-monospace,monospace`;x.textAlign='left';
    x.fillText('INSTANT   /   '+camDateText(),pad*1.5,pad*1.2);}
  else if(F==='VIEWER'){x.fillStyle='#1b3c78';x.fillRect(0,0,w,q(30));
    x.fillStyle='#e9edf1';x.font=`bold ${tf}px sans-serif`;x.textAlign='left';
    x.fillText('WHAT BB  ·  98 看图窗口',pad,q(21));
    x.strokeStyle='#1b3c78';x.lineWidth=q(5);x.strokeRect(2,2,w-4,h-4);
    x.fillStyle='#1b3c78';x.fillRect(0,h-q(28),w,q(28));
    x.fillStyle='#dfe7f2';x.textAlign='center';x.fillText('DSC-'+String(o.no||1).padStart(4,'0')+'   ·   2M',w/2,h-q(9));}
  else if(F==='DIGITAL'){x.fillStyle='#101418';x.fillRect(0,0,w,q(62));
    x.fillStyle='#a7d96c';x.font=`bold ${q(17)}px ui-monospace,monospace`;x.textAlign='left';
    x.fillText('WHAT BB',pad,q(24));x.font=`${tf}px ui-monospace,monospace`;
    x.fillText('PHOTO LAB',pad,q(40));x.textAlign='right';
    x.fillText('FILM DEVELOPING SERVICE',w-pad,q(40));
    x.fillStyle='#8f99a3';x.fillText('ROLL NO. '+(o.roll||1)+'   ·   DATE '+camDateText()+'   ·   35MM / PROCESS',w-pad,q(56));
    x.strokeStyle='#101418';x.lineWidth=q(3);x.strokeRect(1,1,w-2,h-2);}
  else if(F==='SIGNAL'){x.fillStyle='#0d1a10';x.fillRect(0,h-q(28),w,q(28));
    x.fillStyle='#a7d96c';x.font=`${tf}px ui-monospace,monospace`;x.textAlign='left';
    x.fillText('WHAT BB  /  SIGNAL  ·  '+(o.stock||''),pad,h-q(9));
    for(let i=0;i<12;i++){x.fillStyle='#a7d96c';x.globalAlpha=.2+i*.06;x.fillRect(w-pad-(12-i)*q(9),h-q(22),q(6),q(14));}
    x.globalAlpha=1;}
  else if(F==='PAGER'){x.fillStyle='#f6f2e6';x.fillRect(0,h-q(74),w,q(74));
    x.strokeStyle='#b7ad96';x.setLineDash([q(7),q(5)]);x.beginPath();x.moveTo(0,h-q(74));x.lineTo(w,h-q(74));x.stroke();x.setLineDash([]);
    x.fillStyle='#2b2723';x.font=`bold ${tf}px ui-monospace,monospace`;x.textAlign='left';
    x.fillText('FROM  WHAT BB',pad,h-q(52));x.font=`${tf}px ui-monospace,monospace`;
    x.fillText('No. '+String(o.no||1).padStart(4,'0')+'   '+(o.message||'BB 留言'),pad,h-q(30));
    x.fillText(camDateText(),pad,h-q(11));}
  else if(F==='POST'){x.strokeStyle=o.sealColor||'#b73a2c';x.lineWidth=q(3);
    x.beginPath();x.arc(w-pad*2,h-pad*2,q(52),0,7);x.stroke();
    x.beginPath();x.arc(w-pad*2,h-pad*2,q(43),0,7);x.stroke();
    x.fillStyle=o.sealColor||'#b73a2c';x.font=`bold ${tf}px ui-monospace,monospace`;x.textAlign='center';
    x.fillText('WHAT BB',w-pad*2,h-pad*2-q(6));x.fillText(camDateText(),w-pad*2,h-pad*2+q(12));}
  else if(F==='RAINBOW'){
    const cs=['#e8564a','#e8a24a','#e8dc4a','#5fbf6b','#4a8fd8','#8b62c9'];
    cs.forEach((v,i)=>{x.fillStyle=v;x.fillRect(i*w/6,0,w/6,q(9));x.fillRect(i*w/6,h-q(9),w/6,q(9));});}
  else if(F==='DATE'){x.font=`bold ${q(19)}px ui-monospace,monospace`;x.textAlign='right';
    x.fillStyle='rgba(255,150,70,.95)';x.shadowColor='rgba(255,110,30,.9)';x.shadowBlur=q(12);
    x.fillText(camDateText(),w-pad,h-pad);x.shadowBlur=0;}
  else if(F==='FILM'){x.fillStyle='#141210';x.fillRect(0,0,w,q(46));x.fillRect(0,h-q(46),w,q(46));
    x.fillStyle='#d8d2c2';for(let i=0;i<Math.floor(w/q(38));i++){
      const px=i*q(38)+q(9);x.fillRect(px,q(12),q(20),q(20));x.fillRect(px,h-q(34),q(20),q(20));}
    x.fillStyle='#e6c07a';x.font=`${tf}px ui-monospace,monospace`;x.textAlign='left';
    x.fillText('SAFETY FILM  '+(o.stock||'')+'  >',q(8),h-q(10));
    x.textAlign='right';x.fillText('ISO '+(o.iso||'200')+'  ·  '+String(o.no||1).padStart(2,'0')+'A',w-q(8),h-q(10));}
  else if(F==='LCD'){x.fillStyle='#0d1a10';x.fillRect(0,0,w,q(34));
    x.fillStyle='#a7d96c';x.font=`bold ${tf}px ui-monospace,monospace`;x.textAlign='left';
    x.fillText('WHAT BB   /   LCD',pad,q(22));x.textAlign='right';x.fillText(cfg.id,w-pad,q(22));
    for(let i=0;i<h;i+=3){x.fillStyle='rgba(0,0,0,.10)';x.fillRect(0,i,w,1);}
    x.fillStyle='#a7d96c';x.font=`${tf}px ui-monospace,monospace`;x.textAlign='center';
    x.fillText(o.message||'BB 留言',w/2,h-pad);}
  else if(F==='SLIP'){x.fillStyle='#faf6ea';x.fillRect(0,h-q(58),w,q(58));
    x.strokeStyle='#b8ab90';x.setLineDash([q(4),q(4)]);x.beginPath();x.moveTo(0,h-q(58));x.lineTo(w,h-q(58));x.stroke();x.setLineDash([]);
    x.fillStyle='#2b2723';x.font=`bold ${q(14)}px ui-monospace,monospace`;x.textAlign='left';
    x.fillText('WHAT BB  /  THERMAL',pad,h-q(36));x.font=`${tf}px ui-monospace,monospace`;
    x.fillText('no. '+String(o.no||1).padStart(4,'0')+'  ·  '+(o.message||'点阵净片'),pad,h-q(17));
    x.textAlign='right';x.fillText(camDateText(),w-pad,h-q(17));}
  if(o.message&&F!=='PAGER'&&F!=='SLIP'&&F!=='LCD'){
    x.fillStyle='rgba(12,16,20,.66)';x.fillRect(0,h-q(44),w,q(44));
    x.fillStyle='#f0e7d2';x.font=`${q(15)}px sans-serif`;x.textAlign='center';x.fillText(o.message,w/2,h-q(14));}
  if(o.stamp&&!['DATE','VIEWER','DIGITAL','PAGER','FILM','SLIP'].includes(F)){
    x.font=`bold ${q(17)}px ui-monospace,monospace`;x.textAlign='right';
    x.fillStyle='rgba(255,150,70,.95)';x.shadowColor='rgba(255,110,30,.9)';x.shadowBlur=q(10);
    x.fillText(camDateText(),w-pad,h-pad);x.shadowBlur=0;}
  if(o.seal&&F!=='POST'){
    const col=(SEALS.find(s=>s[0]===o.seal)||SEALS[0])[2];x.save();x.translate(w-pad*2.6,h-pad*2.6);x.rotate(-.22);
    x.strokeStyle=col;x.lineWidth=q(3);x.globalAlpha=.85;x.beginPath();x.arc(0,0,q(38),0,7);x.stroke();
    x.fillStyle=col;x.font=`bold ${tf}px ui-monospace,monospace`;x.textAlign='center';x.fillText('BB',0,q(5));x.restore();x.globalAlpha=1;}
  return c.toDataURL('image/jpeg',.72);
}
function camFinishOpts(extra){const s=stockById(camStock);
  return Object.assign({finish:camFinish,message:'',seal:'',stamp:camStampMode!=='OFF'&&camBody==='CAM98',
    stock:s.code,iso:s.iso,no:photos.length+1,roll:camRoll?camRoll.rollNo:1,
    sealColor:(SEALS.find(q=>q[0]===camSeal)||SEALS[0])[2]},extra||{});}
function camSavePhoto(data,meta){
  photos.unshift(Object.assign({data,stamp:camDateText(),look:bodyById(camBody).name,
    body:camBody,stock:camStock,finish:camFinish,message:'',seal:'',ts:Date.now()},meta||{}));
  if(photos.length>60)photos.length=60;
  jsave('whatbb_photos',photos);flushRemote(false);
}
function camLoadState(){
  if(!camRoll||!camRoll.phase)camRoll=Object.assign({phase:'NO_FILM',stock:'',frames:[],exp:0,wound:false,dev:0,rollNo:1},camRoll||jload('whatbb_cam_roll',{}));
  if(!Array.isArray(camRoll.frames))camRoll.frames=[];
  if(!camPapers||!Array.isArray(camPapers.stack))camPapers=Object.assign({left:10,stack:[],box:'INSTANT_COLOR'},camPapers||jload('whatbb_cam_papers',{}));
  if(!Array.isArray(camClips))camClips=jload('whatbb_cam_tapes',[]);
}
function camSaveState(){
  jsaveRaw('whatbb_cam_roll',camRoll);jsaveRaw('whatbb_cam_papers',camPapers);
  jsave('whatbb_cam_tapes',camClips);flushRemote(false);
}
function camRollShot(){
  const r=camRoll;
  if(r.phase!=='LOADED'){logx('未装胶卷 · 点背盖备忘窗装片','w');camCue('locked');return;}
  if(!r.wound){logx('请先拨动过片拨杆','w');camCue('locked');return;}
  if(r.frames.length>=36){logx('胶卷已拍完 · 请转动倒片摇柄','w');camCue('locked');return;}
  const c=camShotToCanvas(640,480,camParams(r.stock));if(!c){logx('相机尚未就绪 · 点按授权相机','w');return;}
  r.frames.push({data:c.toDataURL('image/jpeg',.62),stamp:camDateText(),ts:Date.now()});
  r.wound=false;r.exp=r.frames.length;camSaveState();camCue('leaf');
  logx('已拍 '+(r.frames.length+1)+' 张 · 拨动过片拨杆 → '+(r.frames.length+1),'g');camRender();
}
function camAdvance(){
  const r=camRoll;
  if(r.phase!=='LOADED'){logx('请先装入胶卷 · 点「装入胶卷」','w');camCue('locked');return;}
  if(r.wound){logx('已经上弦，直接按快门拍照','w');return;}
  if(r.frames.length>=36){logx('胶卷已拍完 · 请转动倒片摇柄','w');return;}
  r.wound=true;r.exp=r.frames.length+1;camSaveState();camCue('advance');
  logx('已上弦，可以按快门了','g');camRender();
}
function camRewind(){
  const r=camRoll;if(r.phase!=='LOADED'){logx('倒片摇柄 · 机内没有胶卷','w');return;}
  if(!r.rewind)r.rewind=0;r.rewind++;
  camCue('rewind');logx('倒片中 '+r.rewind+'/3 · 顺时针转动倒片摇柄约 3 圈','g');
  if(r.rewind>=3){r.phase='REWOUND';r.wound=false;r.rewind=0;camSaveState();
    logx('胶卷已倒回暗盒 · 送去冲洗','g');}
  camRender();
}
function camDevelop(){
  const r=camRoll;if(r.phase!=='REWOUND'||!r.frames.length){logx('机内没有胶卷 · 点背盖备忘窗装片','w');return;}
  if(camDevTimer){logx('暗房冲洗中','g');return;}
  r.dev=r.dev||0;camCue('pack');
  logx('暗房冲洗中 · 中途离开也没关系，回来可继续冲洗','g');camRender();
  camDevTimer=setInterval(()=>{
    if(!camRoll||camRoll.phase!=='REWOUND'||!camRoll.frames.length){clearInterval(camDevTimer);camDevTimer=null;return;}
    const f=camRoll.frames.shift();
    const im=new Image();
    im.onload=()=>{
      const c=document.createElement('canvas');c.width=640;c.height=480;c.getContext('2d').drawImage(im,0,0,640,480);
      const out=applyFinish(c,camFinishOpts({finish:'BORDER',body:'FILM35',stock:stockById(camRoll.stock).code,
        iso:stockById(camRoll.stock).iso,no:camRoll.frames.length+1,stamp:false}));
      camSavePhoto(out,{body:'FILM35',stock:camRoll.stock,finish:'BORDER'});
      camRoll.dev++;
      if(!camRoll.frames.length){
        clearInterval(camDevTimer);camDevTimer=null;
        const n=camRoll.dev||0;camContactSheet();
        camRoll.phase='NO_FILM';camRoll.frames=[];camRoll.dev=0;camRoll.exp=0;camRoll.wound=false;
        camRoll.rollNo=(camRoll.rollNo||1)+1;camSaveState();
        logx(n+' 张已全部冲好，存入相册柜与系统相册 · 接触印样已保存','g');
        camRender();
      }
    };
    im.src=f.data;
  },220);
}
function camContactSheet(){
  const n=Math.min(36,camRoll.dev||0);
  const c=document.createElement('canvas');c.width=720;c.height=860;const x=c.getContext('2d');
  x.fillStyle='#f0ecdf';x.fillRect(0,0,c.width,c.height);
  x.fillStyle='#26221d';x.font='bold 26px ui-monospace,monospace';
  x.fillText('WHAT BB  ·  ROLL '+(camRoll.rollNo||1),24,40);
  x.font='14px ui-monospace,monospace';
  x.fillText(' '+n+' EXP  ·  '+stockById(camRoll.stock).code+'  ·  ISO '+stockById(camRoll.stock).iso+'  ·  '+camDateText(),24,64);
  const recent=photos.filter(p=>p.body==='FILM35').slice(0,n).reverse();
  recent.forEach((p,i)=>{const col=i%6,row=Math.floor(i/6),cw=112,ch=84,gx=24+col*114,gy=84+row*94;
    const im=new Image();im.onload=()=>{x.drawImage(im,gx,gy,cw,ch);x.strokeStyle='#8a8578';x.strokeRect(gx,gy,cw,ch);
      x.fillStyle='#26221d';x.font='11px ui-monospace,monospace';x.fillText(String(i+1).padStart(2,'0')+'A',gx,gy+ch+13);};
    im.src=p.data;});
  setTimeout(()=>{camSavePhoto(c.toDataURL('image/jpeg',.72),{body:'FILM35',stock:camRoll.stock,finish:'CLEAN',kind:'sheet'});},800);
}

function camInstantShot(){
  const p=camPapers;if(p.left<=0){logx('请装片 · 装入新盒 · 10 张','w');camCue('locked');return;}
  const c=camShotToCanvas(640,480);if(!c){logx('相机尚未就绪 · 点按授权相机','w');return;}
  const out=applyFinish(c,camFinishOpts({finish:'PAPER',stock:stockById(p.box).code,stamp:false}));
  p.left--;p.stack.unshift({data:out,stamp:camDateText(),ts:Date.now(),dev:0,caption:'',strokes:[]});
  camSaveState();camCue('instShutter');camCue('eject');
  logx('相纸吐片 · 慢慢显影 · 摇一摇加速显影','g');camRender();camStartDev();
}
function camStartDev(){
  clearInterval(camDevTimer);camDevTimer=null;
  const p=camPapers,cur=p.stack[0];if(!cur||cur.dev>=1)return;
  clearInterval(camDevTimer);
  camDevTimer=setInterval(()=>{
    const q=camPapers&&camPapers.stack[0];if(!q||q.dev>=1){clearInterval(camDevTimer);camDevTimer=null;camRender();return;}
    q.dev=Math.min(1,q.dev+.035);
    const el=$('camPaperImg');if(el)el.style.filter=`contrast(${.4+q.dev*.6}) brightness(${1.4-q.dev*.4}) sepia(${.3-q.dev*.3}) saturate(${.7+q.dev*.3})`;
    const bar=$('camDevBar');if(bar)bar.textContent='显影 '+Math.round(q.dev*100)+'%';
    camSaveState();
    if(q.dev>=1){clearInterval(camDevTimer);camDevTimer=null;camRender();}
  },160);
}
function camShake(){const q=camPapers&&camPapers.stack[0];if(q&&q.dev<1){q.dev=Math.min(1,q.dev+.25);camSaveState();camCue('chipBlip');camRender();}}
function camSkipDev(){const q=camPapers&&camPapers.stack[0];if(q){q.dev=1;camSaveState();camRender();}}
function camPixelShot(){
  const c=camShotToCanvas(640,480);if(!c){logx('相机尚未就绪 · 点按授权相机','w');return;}
  const out=applyFinish(c,camFinishOpts({finish:'SLIP',stamp:false}));
  camSavePhoto(out,{body:'PIXEL',stock:'DOT',finish:'SLIP'});
  camCue('chipShutter');logx('已存入相册 · B 回放 / START 打印','g');camRender();
}
function camThermal(){
  const p=camPapers;const last=photos.find(q=>q.body==='PIXEL');
  if(!last){logx('相册为空 · 按 A 拍照','w');return;}
  const c=document.createElement('canvas');c.width=420;c.height=620;const x=c.getContext('2d');
  x.fillStyle='#faf6ea';x.fillRect(0,0,c.width,c.height);
  x.fillStyle='#2b2723';x.font='bold 20px ui-monospace,monospace';x.fillText('WHAT BB',20,38);
  x.font='12px ui-monospace,monospace';x.fillText('THERMAL RECEIPT  /  DSC-'+String(photos.length).padStart(4,'0'),20,58);
  x.fillStyle='#cfc7b2';x.fillRect(16,70,c.width-32,2);
  const im=new Image();
  im.onload=()=>{
    x.drawImage(im,20,84,c.width-40,300);
    x.fillStyle='#2b2723';x.font='13px ui-monospace,monospace';
    x.fillText('NO. '+String(photos.length).padStart(4,'0')+'   '+camDateText(),20,414);
    x.fillText('4 TONES  ·  128x112  ·  BB LCD',20,436);
    x.setLineDash([6,5]);x.beginPath();x.moveTo(16,470);x.lineTo(c.width-16,470);x.stroke();x.setLineDash([]);
    x.font='bold 15px ui-monospace,monospace';x.textAlign='center';
    x.fillText('THANK YOU  ·  WHAT BB',c.width/2,510);
    const out=c.toDataURL('image/jpeg',.72);
    camSavePhoto(out,{body:'PIXEL',stock:'DOT',finish:'SLIP',kind:'receipt'});
    camCue('thermal');logx('向下撕下照片 · 热敏回执已存入相册柜','g');camRender();
  };
  im.src=last.data;
}
function idb(){
  return new Promise((ok,no)=>{const r=indexedDB.open('whatbb_tapes',1);
    r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('blobs'))r.result.createObjectStore('blobs');};
    r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
}
async function idbPut(k,b){try{const d=await idb();return new Promise(ok=>{const t=d.transaction('blobs','readwrite');t.objectStore('blobs').put(b,k);t.oncomplete=()=>ok(true);});}catch(e){return false;}}
async function idbGet(k){try{const d=await idb();return new Promise(ok=>{const t=d.transaction('blobs','readonly');const q=t.objectStore('blobs').get(k);q.onsuccess=()=>ok(q.result);q.onerror=()=>ok(null);});}catch(e){return null;}}
async function idbDel(k){try{const d=await idb();const t=d.transaction('blobs','readwrite');t.objectStore('blobs').delete(k);}catch(e){}}
let camRecCanvas=null,camRecStream=null;
function camRecFrame(){
  if(!camRecCanvas){camRecCanvas=document.createElement('canvas');camRecCanvas.width=640;camRecCanvas.height=480;}
  const g=camEnsureGL();camOut.width=640;camOut.height=480;camGL.c=camOut;
  if(g&&camSrcVideo&&camSrcVideo.readyState>=2)g.draw(camSrcVideo,camParams());
  const x=camRecCanvas.getContext('2d');x.drawImage(camOut,0,0,640,480);
  const ms=Date.now()-camRecAt,t=String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
  x.fillStyle='rgba(255,70,60,.95)';x.beginPath();x.arc(30,28,8,0,7);x.fill();
  x.font='bold 18px ui-monospace,monospace';x.fillStyle='#fff';x.shadowColor='#000';x.shadowBlur=4;
  x.fillText('REC  '+t,48,34);
  x.font='14px ui-monospace,monospace';x.textAlign='right';
  x.fillText(tapeById(camTape).label+'  ·  '+camDateText(),620,454);x.textAlign='left';x.shadowBlur=0;
}
async function camRecStart(){
  if(camRec&&camRec.state==='recording'){logx('录像中，请先停止录像','w');return;}
  if(!camSrcVideo||camSrcVideo.readyState<2){logx('录像未启动，请检查权限或切换静音','w');return;}
  if(!camRecCanvas){camRecCanvas=document.createElement('canvas');camRecCanvas.width=640;camRecCanvas.height=480;}
  camRecFrame();camRecStream=camRecCanvas.captureStream(20);
  const mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
  if(!mime){logx('录像未启动，请检查权限或切换静音','w');return;}
  try{camRec=new MediaRecorder(camRecStream,{mimeType:mime,videoBitsPerSecond:900000});}catch(e){logx('录像未启动，请检查权限或切换静音','w');return;}
  camRecChunks=[];camRecAt=Date.now();
  camRec.ondataavailable=e=>{if(e.data.size)camRecChunks.push(e.data);};
  camRec.onstop=async()=>{
    const b=new Blob(camRecChunks,{type:'video/webm'}),id='tape_'+Date.now();
    await idbPut(id,b);
    camClips.unshift({id,title:'点此为磁带题名',ts:Date.now(),ms:Date.now()-camRecAt,tape:camTape,cover:false});
    camSaveState();logx('录像已存入磁带柜和系统相册','g');camRender();
  };
  camRec.start(400);camCue('powerOn');logx('开始录像 · VHS-C  /  每日磁带','g');camRender();
}
function camRecStop(){if(camRec&&camRec.state==='recording'){camRec.stop();logx('停止录像','g');}}
async function camPlayClip(id){
  const b=await idbGet(id);if(!b){logx('无法播放该片段','w');return;}
  const url=URL.createObjectURL(b);camClipURL=url;
  openModal('<h2>磁带柜 · 回放 <button class="x" id="clipClose">■ 返回</button></h2>'+
    '<div class="sub">VHS-C    /    每日磁带     ·     点击片段回放</div>'+
    '<video class="cam-vid" id="clipVideo" controls autoplay playsinline></video>',true);
  $('clipVideo').src=url;$('clipClose').onclick=()=>{URL.revokeObjectURL(url);camClipURL='';camRender();};
}
let camClipURL='';
function camBootLogo(){
  camBoot=Date.now();
  const el=$('camBoot');if(!el)return;
  const c=el,x=c.getContext('2d');
  const rows=['111111111111','100000000001','101111110101','101111110001','101111110001','101111110101','100000000001','111111111111'];
  x.fillStyle='#a7d96c';x.fillRect(0,0,c.width,c.height);
  x.fillStyle='#182a12';const s=8;
  rows.forEach((r,j)=>[...r].forEach((v,i)=>{if(v==='1')x.fillRect(20+i*s,16+j*s,s-1,s-1);}));
  x.font='bold 13px ui-monospace,monospace';x.fillText('WHAT BB',20,96);
  setTimeout(()=>{if(camBody==='PIXEL'&&camOpen)camRender();},1100);
}

function camHead(title,sub,back){return '<h2>'+title+' <button class="x" id="camX">返回对讲</button></h2>'+
  '<div class="sub">'+sub+'</div>'+
  (back?'<div class="cam-top"><button class="mbtn" id="camBack">‹ '+back+'</button>'+
    '<span class="cam-seven" id="camNo">'+(photos.length?String(photos.length).padStart(4,'0'):'------')+'</span></div>':'');}
function camRender(){
  if(!camOpen)return;
  camLoadState();
  let h='';
  if(camView==='shelf'){
    h=camHead('WHAT BB 相机柜','四台相机，一台录像机。',null)+
      '<div class="cam-shelf"><div class="cam-shelf-hdr"><span>相机柜 · 共 '+photos.length+' 张照片</span>'+
      '<button class="x" id="camAlbumBtn">相册柜</button></div>'+
      CAM_BODIES.map(b=>'<button class="cam-card'+(camBody===b.id?' act':'')+'" data-body="'+b.id+'">'+
        '<span class="ico">'+b.icon+'</span><span class="tx"><span class="nm">'+b.title+' · '+b.name+'</span>'+
        '<span class="sb">'+b.desc+' · '+b.tag+'</span></span><span class="ar">›</span></button>').join('')+
      '<div class="rd-tip">↑ 返回相机区　·　↓ 查看 VHS-89 录像机<br>照片保存在 Pictures/WHAT BB，录像请选 VHS-89</div></div>';
  }else if(camView==='body'){
    const b=bodyById(camBody),s=stockById(camStock||(FILM_STOCKS.find(q=>q.body===camBody)||FILM_STOCKS[0]).id);
    h=camHead(b.title+' · '+b.name,b.note,'返回相机柜')+
      '<div class="cam-stage cam-body"><div class="cam-top"><span>'+b.tag+'</span><span>'+
        (camBody==='VHS'?tapeById(camTape).label+' · VHS-C':s.code+' · '+s.iso)+'</span></div>'+
      '<div class="cam-view" id="camView"><canvas id="camPreview"></canvas>'+
        '<div class="cam-grain"></div><div class="cam-vig"></div>'+
        '<div class="cam-hud" id="camHud"></div><div class="cam-stamp" id="camStampT"></div>'+
        (camBody==='PIXEL'&&!camBoot?'<canvas id="camBoot" width="120" height="110" style="position:absolute;inset:0;margin:auto;z-index:3"></canvas>':'')+'</div>'+
      '<div class="cam-ctrl">'+camBodyControls(b,s)+
      '<div class="cam-meta"><span id="camState"></span><span id="camCount"></span></div>'+
      '<div class="cam-info" id="camInfo"></div></div></div>';
  }else if(camView==='album'){
    h=camHead('相册柜','全部照片 · 未授予相机权限：仍可在相册柜导入照片冲印','返回相机柜')+
      '<div class="cam-stage"><div class="cam-row"><button class="mbtn act" id="camImportBtn">导入本地照片冲印</button>'+
      '<input type="file" id="camFile" accept="image/*" style="display:none"></div>'+
      '<div class="cam-album" id="camAlbum">'+camAlbumHTML()+'</div>'+
      '<div class="rd-tip">暗房冲印 · 重新冲印 · 写一句留言 · 最多 16 字 · 仅从相册柜移除</div></div>';
  }else if(camView==='detail'){
    const p=photos[camPhotoIndex]||{};
    h=camHead('照片回放','第 '+(camPhotoIndex+1)+' 张照片 · '+(p.stamp||''),'返回相册柜')+
      '<div class="cam-stage"><img src="'+esc(p.data||'')+'" style="width:100%;border-radius:4px">'+
      '<div class="cam-meta"><span>'+esc(p.look||'')+' · '+esc(stockById(p.stock).name)+'</span><span>'+esc(FINISH_NAMES[p.finish]||'净片')+'</span></div>'+
      '<div class="cam-row"><button class="mbtn act" id="camLabBtn">暗房冲印</button>'+
      '<button class="mbtn" id="camNoteBtn">写一句留言</button><button class="mbtn" id="camDlBtn">分享 / 下载</button>'+
      '<button class="mbtn" id="camDelBtn">仅从相册柜移除</button></div>'+
      '<div class="cam-info" id="camNoteLine">'+esc(p.message||'')+'</div></div>';
  }else if(camView==='lab'){
    const p=photos[camPhotoIndex]||{};
    h=camHead('暗房冲印','冲洗中断，胶卷已保留，可稍后继续冲洗 · 另存为新照片','返回相册柜')+
      '<div class="cam-stage"><img src="'+esc(p.data||'')+'" style="width:100%;max-height:170px;object-fit:contain;border-radius:4px">'+
      '<div class="sub">出片样式 / Finish</div><div class="cam-tags" id="camFinTags">'+
      FINISHES.map(f=>'<button data-fin="'+f+'" class="'+(camFinish===f?'act':'')+'">'+FINISH_NAMES[f]+'</button>').join('')+'</div>'+
      '<input class="cam-minput" id="camMsg" maxlength="16" placeholder="写一句留言 · 最多 16 字" value="'+esc(camLabMsg||'')+'">'+
      '<div class="cam-row"><select class="cam-sel" id="camSealSel"><option value="">无邮戳</option>'+
      SEALS.map(q=>'<option value="'+q[0]+'"'+(camSeal===q[0]?' selected':'')+'>'+q[1]+'印章</option>').join('')+'</select>'+
      '<select class="cam-sel" id="camStampSel">'+STAMPS.map(q=>'<option value="'+q[0]+'"'+(camStampMode===q[0]?' selected':'')+'>'+q[1]+'</option>').join('')+'</select></div>'+
      '<div class="cam-row cam-shootrow"><button class="mbtn big" id="camLabSave">另存为新照片</button></div></div>';
  }else if(camView==='tapes'){
    h=camHead('录像带收藏柜','VHS-C    /    每日磁带     ·     点击片段回放','返回相机柜')+
      '<div class="cam-stage">'+(camClips.length?camClips.map(c=>'<button class="cam-card" data-clip="'+c.id+'">'+
        '<span class="ico">▷</span><span class="tx"><span class="nm">'+esc(c.title||'未命名')+(c.cover?' ★':'')+'</span>'+
        '<span class="sb">'+tapeById(c.tape).label+' · '+new Date(c.ts).toLocaleString('zh-CN')+' · '+Math.round(c.ms/1000)+'s</span></span>'+
        '<span class="ar">▶</span></button>').join(''):'<div class="cam-empty">磁带柜为空，按 REC 录下第一段。</div>')+
      '<div class="rd-tip">读取磁带 … · 快退 / 快进 5 秒，长按连续</div></div>';
  }
  if($('camPen')||$('clipVideo'))closeModal();
  $('camPanel').innerHTML=iconize(h+'<div class="cam-log '+camLogCls+'" id="camLog">'+
    esc(camLogText||'相机柜就绪 · 选一台相机进入机身，操作反馈会显示在这里')+'</div>');
  camOpen=true;
  document.querySelector('.rig').dataset.cam='on';
  camMarkFn();camBind();
  if(camView==='body'){camEnsureGL();camEnsurePreviewGL();camEnsureStream();camLoop();camUpdateHud();
    if(camBody==='PIXEL'&&Date.now()-camBoot>100000)camBootLogo();}
}
function camBodyControls(b,s){
  const stocks=FILM_STOCKS.filter(q=>q.body===b.id);
  let r='';
  if(stocks.length>1)r+='<div class="cam-tags" id="camStockTags">'+stocks.map(q=>
    '<button data-stock="'+q.id+'" class="'+(camStock===q.id?'act':'')+'">'+q.code+' '+q.name+'</button>').join('')+'</div>';
  if(b.id==='CAM98'){
    r+='<div class="cam-tags" id="camFlashTags">'+FLASHES.map(q=>
      '<button data-flash="'+q[0]+'" class="'+(camFlash===q[0]?'act':'')+'">'+q[1]+'</button>').join('')+'</div>'+
      '<div class="cam-tags" id="camFinTags">'+FINISHES.slice(0,9).map(f=>
      '<button data-fin="'+f+'" class="'+(camFinish===f?'act':'')+'">'+FINISH_NAMES[f]+'</button>').join('')+'</div>'+
      '<div class="cam-row"><select class="cam-sel" id="camStampSel">'+STAMPS.map(q=>
      '<option value="'+q[0]+'"'+(camStampMode===q[0]?' selected':'')+'>'+q[1]+'</option>').join('')+'</select>'+
      '<span class="cam-seven">2M ✓</span></div>'+
      '<div class="cam-row cam-shootrow"><button class="mbtn big" id="camShootBtn">拍照 · 快门</button>'+
      '<button class="mbtn" id="camAlbumBtn2">相册</button></div>';
  }else if(b.id==='FILM35'){
    const q=camRoll;
    r+='<div class="cam-row"><span class="cam-seven">'+(q.phase==='NO_FILM'?'空 · 点此装片':q.phase==='REWOUND'?'已倒片 · 送洗':'已装入 '+q.frames.length+'/36')+'</span>'+
      '<div class="cam-film"><i style="width:'+(q.frames.length/36*100)+'%"></i></div><span>'+q.frames.length+' EXP · 35mm</span></div>'+
      '<div class="cam-row"><button class="mbtn" id="camLoadBtn">装入胶卷</button>'+
      '<button class="mbtn" id="camAdvBtn">拨动过片拨杆 → '+(q.frames.length+1)+'</button>'+
      '<button class="mbtn" id="camRewBtn">倒片摇柄 · 顺时针转约 3 圈</button></div>'+
      '<div class="cam-row cam-shootrow"><button class="mbtn big" id="camShootBtn">拍照 · 快门</button>'+
      '<button class="mbtn" id="camDevBtn">送去冲洗</button>'+
      '<button class="mbtn" id="camAlbumBtn2">接触印样</button></div>';
  }else if(b.id==='INSTANT'){
    const p=camPapers,cur=p.stack[0];
    r+='<div class="cam-row"><span class="cam-seven">相纸仓 '+p.left+'/10</span>'+
      '<select class="cam-sel" id="camPaperSel">'+PAPERS.map(q=>
      '<option value="'+q[0]+'"'+(camPaper===q[0]?' selected':'')+'>'+q[1]+'</option>').join('')+'</select></div>'+
      (cur?'<div class="cam-paper'+(cur.dev>=1?' dev':'')+'" id="camPaper"><img id="camPaperImg" src="'+esc(cur.data)+'">'+
        '<div class="cap">'+esc(cur.caption||'5201314 · 点击留言')+'</div></div>'+
        '<div class="cam-row"><span class="cam-seven" id="camDevBar">显影 '+Math.round(cur.dev*100)+'%</span>'+
        '<button class="mbtn" id="camShakeBtn">摇一摇加速显影</button><button class="mbtn" id="camSkipBtn">跳过显影</button></div>':'')+
      '<div class="cam-row cam-shootrow"><button class="mbtn big" id="camShootBtn">拍摄相纸</button>'+
      '<button class="mbtn" id="camWriteBtn">手写题字</button><button class="mbtn" id="camStackBtn">相纸堆 '+p.stack.length+'</button></div>';
  }else if(b.id==='PIXEL'){
    r+='<div class="cam-row"><span>亮度</span><input class="cam-range" id="camLight" type="range" min="-5" max="5" step="1" value="'+Math.round(camDotAdj[0]*10)+'">'+
      '<span>对比</span><input class="cam-range" id="camContrast" type="range" min="-5" max="5" step="1" value="'+Math.round(camDotAdj[1]*10)+'"></div>'+
      '<div class="cam-row"><button class="mbtn" id="camFlipBtn">翻转镜头</button>'+
      '<span class="cam-seven">128×112 · 4 TONES</span><span class="cam-seven" id="camPixCount">'+photos.filter(q=>q.body==='PIXEL').length+'</span></div>'+
      '<div class="cam-row cam-shootrow"><button class="mbtn big" id="camShootBtn">拍照 (A)</button>'+
      '<button class="mbtn" id="camPrintBtn">START 打印当前样式</button></div>'+
      '<div class="cam-row"><button class="mbtn" id="camReplayPrev">‹ 上一张</button>'+
      '<button class="mbtn" id="camReplayNext">下一张 ›</button><button class="mbtn" id="camAlbumBtn2">相册</button></div>';
  }else if(b.id==='VHS'){
    r+='<div class="cam-tags" id="camTapeTags">'+TAPES.map(q=>
      '<button data-tape="'+q.id+'" class="'+(camTape===q.id?'act':'')+'">'+q.label+'</button>').join('')+'</div>'+
      '<div class="cam-row cam-shootrow"><button class="mbtn big" id="camRecBtn">'+(camRec&&camRec.state==='recording'?'停止录像':'开始录像 · REC')+'</button>'+
      '<button class="mbtn" id="camTapeLibBtn">磁带柜 '+camClips.length+'</button></div>'+
      '<div class="cam-row"><span class="cam-seven">VHS-C  •  SP</span><span>東京 / Hi-Fi  ·  REC • BB 08</span></div>';
  }
  return r;
}
function camAlbumHTML(){
  return photos.length?photos.slice(0,60).map((p,i)=>'<img data-i="'+i+'" src="'+esc(p.data)+'" alt="'+esc(p.stamp||'')+'">').join('')
    :'<div class="cam-empty">还没有照片。拿起一台相机拍第一张吧。</div>';
}
function camUpdateHud(){
  const el=$('camHud'),st=$('camStampT'),n=$('camNo');
  if(n)n.textContent=photos.length?String(photos.length).padStart(4,'0'):'------';
  if(st)st.textContent=camStampMode==='OFF'?'':camDateText();
  if(!el)return;
  const s=stockById(camStock),b=bodyById(camBody);
  let t=s.code+'  '+s.iso+'<br>'+b.title+'  ·  '+s.desc;
  if(camBody==='VHS')t='VHS-C  ·  '+tapeById(camTape).label+'<br>'+(camRec&&camRec.state==='recording'?'● REC':'SP  /  Hi-Fi');
  if(camBody==='FILM35'){const q=camRoll;t+='<br>'+(q.phase==='NO_FILM'?'空 · 点此装片':q.phase==='REWOUND'?'已倒片 · 送洗':'EXP '+q.frames.length+'/36'+(q.wound?' · 已上弦':' · 请先拨动过片拨杆'));}
  if(camBody==='INSTANT')t+='<br>相纸仓 '+camPapers.left+'/10  ·  '+(PAPERS.find(q=>q[0]===camPaper)||PAPERS[0])[1];
  el.innerHTML=iconize(t);
  const info=$('camInfo'),state=$('camState'),cnt=$('camCount');
  if(state)state.innerHTML=iconize(esc(camStream?'● 相机就绪':'○ 未授予相机权限：仍可在相册柜导入照片冲印'));
  if(cnt)cnt.textContent='NO. '+String(photos.length+1).padStart(4,'0');
  if(info)info.textContent=camBody==='FILM35'?'顺时针转动倒片摇柄约 3 圈 · 送进暗房冲洗：每张单独出片，并印一张整卷接触印样。'
    :camBody==='INSTANT'?'↑ 上滑抽出 · 轻触收进相纸堆 · 摇一摇加速显影':
    camBody==='PIXEL'?'B 返回    A 打印 · 4 阶点阵屏 · BB 热敏打印':
    camBody==='VHS'?'磁带录像 · 时光水印 · 机内回放 · 录像请选 VHS-89':
    '2.0 MEGA PIXELS · 机内 LCD 取景 · 菜单键操作 · 石英日期印';
}
function camBind(){
  const on=(id,fn)=>{const e=$(id);if(e)e.onclick=fn;};
  on('camX',closeCamera);
  on('camBack',()=>{camView=camView==='detail'||camView==='lab'?'album':'shelf';camRender();});
  on('camAlbumBtn',()=>{camView='album';camRender();});
  on('camAlbumBtn2',()=>{camView='album';camRender();});
  document.querySelectorAll('[data-body]').forEach(e=>e.onclick=()=>{
    camBody=e.dataset.body;camView='body';camBoot=0;
    const f=FILM_STOCKS.find(q=>q.body===camBody);if(f)camStock=f.id;
    camCue('powerOn');camRender();});
  document.querySelectorAll('[data-stock]').forEach(e=>e.onclick=()=>{camStock=e.dataset.stock;camCue('menuTick');
    logx('胶片已换 · '+stockById(camStock).code+' '+stockById(camStock).name,'g');camRender();});
  document.querySelectorAll('[data-flash]').forEach(e=>e.onclick=()=>{camFlash=e.dataset.flash;camCue('menuTick');
    logx('闪光模式 · '+(FLASHES.find(q=>q[0]===camFlash)||['',''])[1],'g');camRender();});
  document.querySelectorAll('[data-fin]').forEach(e=>e.onclick=()=>{camFinish=e.dataset.fin;camCue('menuTick');
    logx('出片样式 · '+(FINISH_NAMES[camFinish]||camFinish),'g');camRender();});
  document.querySelectorAll('[data-tape]').forEach(e=>e.onclick=()=>{camTape=e.dataset.tape;camCue('menuTick');
    logx('磁带已换 · '+tapeById(camTape).label,'g');camRender();});
  const ss=$('camStampSel');if(ss)ss.onchange=()=>{camStampMode=ss.value;camRender();};
  const ps=$('camPaperSel');if(ps)ps.onchange=()=>{camPaper=ps.value;camRender();};
  const sl=$('camLight');if(sl)sl.oninput=()=>{camDotAdj[0]=Number(sl.value)/10;camUpdateHud();};
  const sc=$('camContrast');if(sc)sc.oninput=()=>{camDotAdj[1]=Number(sc.value)/10;camUpdateHud();};
  on('camShootBtn',()=>{
    if(camBody==='FILM35')camRollShot();else if(camBody==='INSTANT')camInstantShot();
    else if(camBody==='PIXEL')camPixelShot();
    else{const c=camShotToCanvas(800,600);if(!c){logx('相机尚未就绪 · 点按授权相机','w');return;}
      const out=applyFinish(c,camFinishOpts());camSavePhoto(out,{body:'CAM98',stock:camStock,finish:camFinish});
      camCue('ccdShutter');logx('2M ✓  DSC-'+String(photos.length).padStart(4,'0')+' 已存入相册','g');camRender();}});
  on('camLoadBtn',()=>{const r=camRoll;
    if(r.phase!=='NO_FILM'){logx('现在打开后盖会让胶片曝光。换卷前请先把胶卷倒回暗盒。','w');return;}
    r.phase='LOADED';r.stock=camStock;r.frames=[];r.exp=0;r.wound=false;r.rewind=0;camSaveState();camCue('load');
    logx('已装入 '+(stockById(camStock).iso)+'（36 张）· 请过片到 1','g');camRender();});
  on('camAdvBtn',camAdvance);
  on('camRewBtn',camRewind);
  on('camDevBtn',camDevelop);
  on('camShakeBtn',camShake);
  on('camSkipBtn',camSkipDev);
  on('camWriteBtn',camWriteCaption);
  on('camStackBtn',()=>{camView='album';camRender();});
  on('camFlipBtn',()=>{camMirror=camMirror?0:1;camCue('chipBlip');camRender();});
  on('camPrintBtn',camThermal);
  on('camReplayPrev',()=>{camPhotoIndex=Math.max(0,camPhotoIndex-1);camView='detail';camRender();});
  on('camReplayNext',()=>{camPhotoIndex=Math.min(photos.length-1,camPhotoIndex+1);camView='detail';camRender();});
  on('camRecBtn',()=>{if(camRec&&camRec.state==='recording'){camRecStop();camRender();}else camRecStart();});
  on('camTapeLibBtn',()=>{camView='tapes';camRender();});
  document.querySelectorAll('[data-clip]').forEach(e=>e.onclick=()=>camPlayClip(e.dataset.clip));
  on('camImportBtn',()=>{const f=$('camFile');if(f)f.click();});
  const f=$('camFile');if(f)f.onchange=()=>{const file=f.files&&f.files[0];if(file)camImportPhoto(file);};
  document.querySelectorAll('#camAlbum img').forEach(e=>e.onclick=()=>{camPhotoIndex=Number(e.dataset.i);camView='detail';camRender();});
  on('camLabBtn',()=>{camLabMsg='';camView='lab';camRender();});
  on('camNoteBtn',()=>{const p=photos[camPhotoIndex];if(!p)return;
    const v=prompt('写一句留言 · 最多 16 字',p.message||'');if(v!=null){p.message=v.slice(0,16);
      jsave('whatbb_photos',photos);flushRemote(false);camRender();}});
  on('camDlBtn',()=>{const p=photos[camPhotoIndex];if(!p)return;
    const a=document.createElement('a');a.href=p.data;a.download='WHATBB_'+(p.stamp||'photo').replace(/[^\d]/g,'')+'.jpg';a.click();
    logx('分享 WHAT BB 照片','g');});
  on('camDelBtn',()=>{photos.splice(camPhotoIndex,1);jsave('whatbb_photos',photos);flushRemote(false);
    logx('仅从相册柜移除','g');camView='album';camRender();});
  const msg=$('camMsg');if(msg)msg.oninput=()=>{camLabMsg=msg.value;};
  const seal=$('camSealSel');if(seal)seal.onchange=()=>{camSeal=seal.value||'RED';};
  on('camLabSave',()=>{const p=photos[camPhotoIndex];if(!p)return;
    const im=new Image();im.onload=()=>{
      const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
      c.getContext('2d').drawImage(im,0,0);
      const out=applyFinish(c,{finish:camFinish,message:camLabMsg||'',seal:camSeal,stamp:camStampMode!=='OFF',
        stock:stockById(p.stock).code,iso:stockById(p.stock).iso,no:photos.length+1});
      camSavePhoto(out,{body:p.body,stock:p.stock,finish:camFinish,message:camLabMsg||'',kind:'reprint'});
      camCue('chipOk');logx('新照片已保存，原片保留','g');camView='album';camRender();};
    im.src=p.data;});
  const cv=$('camView');if(cv)cv.onclick=()=>{if(camBody==='INSTANT')camShake();};
}
let camLabMsg='';
function camWriteCaption(){
  const cur=camPapers&&camPapers.stack[0];if(!cur){logx('先拍摄相纸','w');return;}
  openModal('<h2>手写题字 <button class="x" id="penX">收起 ×</button></h2>'+
    '<div class="sub">直接在虚线框内手写 · 最多 16 字</div>'+
    '<canvas class="cam-pen" id="camPen" width="360" height="54"></canvas>'+
    '<div class="cam-row"><button class="mbtn" id="penUndo">撤销</button>'+
    '<button class="mbtn act" id="penSave">完成题字</button></div>',true);
  camOpen=true;camPen=false;camPenStrokes=[];
  const c=$('camPen'),x=c.getContext('2d');x.lineWidth=2.4;x.lineCap='round';x.strokeStyle='#3a3128';
  const pos=e=>{const r=c.getBoundingClientRect();return[(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height];};
  c.onpointerdown=e=>{camPen=true;camPenStrokes.push([pos(e)]);c.setPointerCapture(e.pointerId);};
  c.onpointermove=e=>{if(!camPen)return;const s=camPenStrokes[camPenStrokes.length-1],p=pos(e);
    x.beginPath();x.moveTo(s[s.length-1][0],s[s.length-1][1]);x.lineTo(p[0],p[1]);x.stroke();s.push(p);};
  c.onpointerup=()=>{camPen=false;};
  $('penX').onclick=()=>camRender();
  $('penUndo').onclick=()=>{camPenStrokes.pop();x.clearRect(0,0,c.width,c.height);
    camPenStrokes.forEach(s=>{x.beginPath();x.moveTo(s[0][0],s[0][1]);s.slice(1).forEach(p=>x.lineTo(p[0],p[1]));x.stroke();});};
  $('penSave').onclick=()=>{
    cur.strokes=camPenStrokes;cur.caption=camPenStrokes.length?'✍ 已题字':'';
    camSaveState();camCue('chipOk');logx('题字已存入这张相纸','g');camRender();};
}
function camImportPhoto(file){
  const fr=new FileReader();
  fr.onload=()=>{const im=new Image();
    im.onload=()=>{
      const c=document.createElement('canvas');c.width=800;c.height=600;
      const x=c.getContext('2d');const sc=Math.max(800/im.width,600/im.height);
      x.drawImage(im,(800-im.width*sc)/2,(600-im.height*sc)/2,im.width*sc,im.height*sc);
      const g=camEnsureGL();let src=c;
      if(g&&camGL){camOut.width=800;camOut.height=600;camGL.c=camOut;camGL.draw(c,camParams(camStock));src=camOut;}
      const out=applyFinish(src,camFinishOpts({no:photos.length+1}));
      camSavePhoto(out,{body:camBody||'CAM98',stock:camStock||'CCD_CLEAR',finish:camFinish,kind:'import'});
      camCue('chipOk');logx('新照片已保存，原片保留','g');camView='album';camRender();
    };im.src=fr.result;};
  fr.readAsDataURL(file);
}
function camStop(){
  cancelAnimationFrame(camRaf);camRaf=0;
  if(camRec&&camRec.state==='recording')try{camRec.stop();}catch(e){}
  if(camStream){try{camStream.getTracks().forEach(t=>t.stop());}catch(e){}camStream=null;}
  if(camSrcVideo)try{camSrcVideo.srcObject=null;}catch(e){}
  camPreviewGL=null;camRec=null;camRecStream=null;
  clearInterval(camDevTimer);camDevTimer=null;
  if(camClipURL){try{URL.revokeObjectURL(camClipURL);}catch(e){}camClipURL='';}
}
function camMarkFn(){
  const rig=document.querySelector('.rig');
  ['fnTV','fnCamera','fnRadio'].forEach(id=>{const b=$(id);if(b)b.classList.toggle('act',
    (id==='fnTV'&&rig.dataset.tv==='on')||(id==='fnCamera'&&rig.dataset.cam==='on')||
    (id==='fnRadio'&&rig.dataset.radio==='on'));});}
function closeCamera(){
  camOpen=false;delete document.querySelector('.rig').dataset.cam;
  const p=$('camPanel');if(p)p.innerHTML='';
  camStop();camView='shelf';camBody='';
  camMarkFn();fitKeys();logx('已返回对讲待机','g');updateUI();}
function openCamera(){
  if(tvOpen)closeTV();
  if(radioOpen)closeRadio();
  closeModal();closeDrawer();
  camOpen=true;camView='shelf';camLoadState();
  document.querySelector('.rig').dataset.cam='on';
  camMarkFn();camRender();
  logx('WHAT BB 相机柜 · 四台相机，一台录像机','g');}
$('fnCamera').onclick=()=>{if(camOpen)closeCamera();else openCamera();};
document.querySelector('.toolbar').addEventListener('click',e=>{
  const b=e.target.closest('.fn');if(!b)return;
  if(b.id==='fnTV'){if(camOpen)closeCamera();if(radioOpen)closeRadio();return;}
  if(b.id==='fnCamera'){if(tvOpen)closeTV();if(radioOpen)closeRadio();return;}
  if(b.id==='fnRadio'){if(camOpen)closeCamera();if(tvOpen)closeTV();return;}
  if(b.id==='fnInbox'||b.id==='fnCompose')return;
  if(camOpen)closeCamera();
  if(tvOpen)closeTV();
  if(radioOpen)closeRadio();
},true);


function openContactEdit(id,isCh){
  const c=contacts.find(x=>x.id===id&&x.isChannel===isCh)||{id,name:''};
  openModal('<h2>'+(isCh?'存储常用多人频道':'保存常用对讲号码')+' <button class="x ico" id="ceClose" title="取消" aria-label="取消">'+svgIco('close')+'</button></h2>'+
    '<div class="sub">'+(isCh?'频道号：CH ':'个人号码：')+esc(id)+'</div>'+
    '<label class="mlabel">'+(isCh?'频道名称 (如：车队 / 家庭 / 骑行)':'备注名称 (如：队友 / 老婆)')+'</label>'+
    '<input class="minput" id="ceName" maxlength="20" value="'+esc(c.name)+'" placeholder="'+(isCh?'频道名称 (如：车队 / 家庭 / 骑行)':'备注名称 (如：队友 / 老婆)')+'">'+
    '<div class="mfoot"><button class="mbtn act" id="ceSave">保存</button>'+
    (c.name||contacts.some(x=>x.id===id)?'<button class="mbtn" id="ceDel">删除</button>':'')+
    '<button class="mbtn" id="ceCancel">取消</button></div>');
  $('ceClose').onclick=$('ceCancel').onclick=closeModal;
  $('ceSave').onclick=()=>{
    const name=$('ceName').value.trim();
    contacts=contacts.filter(x=>!(x.id===id&&x.isChannel===isCh));
    contacts.unshift({id,name,isChannel:isCh});jsave(P.contacts,contacts);
    closeModal();logx(isCh?'频道 CH '+id+' 设置已保存':'已存号','g');
    if(deckView==='bank')renderBank();updateUI();
  };
  const d=$('ceDel');if(d)d.onclick=()=>{
    contacts=contacts.filter(x=>!(x.id===id&&x.isChannel===isCh));jsave(P.contacts,contacts);
    closeModal();logx('已从寻呼历史移除','w');
    if(deckView==='bank')renderBank();
  };
}
