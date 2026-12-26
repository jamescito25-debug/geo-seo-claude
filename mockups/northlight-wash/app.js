'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),lerp=(a,b,t)=>a+(b-a)*t,ss=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x)},seg=(a,b,x)=>clamp((x-a)/(b-a));
const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Each view has a dirty and a clean photo shot from the same camera.
   The matrices map a real surface (driveway, roof slope, wall) to the photo, so the wash follows perspective. */
const MAPS={
 drive:{f:[0.468098,-0.313856,0.241016,0.022076,-0.245432,0.571325,0.064369,-0.715627,1.0],i:[-1.513781,-1.309574,1.113038,-0.13616,-4.192249,2.427952,0.0,-2.91579,1.0]},
 roof:{f:[0.558687,0.115783,0.137299,-0.019596,0.463668,0.383365,0.347121,-0.110107,1.0],i:[1.935904,-0.500934,-0.073758,0.584239,1.955607,-0.829926,-0.607664,0.389211,1.0]},
 roof2:{f:[0.518472,0.074595,0.45592,-0.018185,0.247217,0.14135,0.322135,-0.092262,1.0],i:[2.009225,-0.90062,-0.788743,0.491919,2.868826,-0.629784,-0.601855,0.554805,1.0]},
 porch:{f:[0.197752,0.026541,0.689087,-0.006936,0.054426,0.495035,0.122866,-0.046711,1.0],i:[7.084121,-5.36486,-2.225785,6.189739,10.330314,-9.37914,-0.58127,1.141703,1.0]},
 gable:{f:[0.115034,0.056727,0.074738,0.016556,0.631501,0.3193,-0.293263,0.113454,1.0],i:[8.301734,-0.672862,-0.405606,-1.536776,1.909933,-0.494987,2.608945,-0.414014,1.0]},
 siding:{f:[0.103186,-0.023989,0.306239,-0.265996,0.659493,0.083456,-0.438219,-0.047979,1.0],i:[10.758917,0.150746,-3.30738,3.720212,3.849322,-1.460521,4.893252,0.250746,1.0]}
};
const VIEWS={street:{mode:0,fx:.25},drive:{mode:1,fx:.45},roof:{mode:2,fx:.5},siding:{mode:3,fx:.5}};
const load=src=>new Promise((ok,no)=>{const i=new Image;i.onload=()=>ok(i);i.onerror=no;i.src=src});
const imgs={};for(const v of Object.keys(VIEWS))for(const d of['dirty','clean'])imgs[v+'_'+d]=load(`img/${v}_${d}.webp`);
const at=(m,a,b)=>{const w=m[6]*a+m[7]*b+m[8];return[(m[0]*a+m[1]*b+m[2])/w,(m[3]*a+m[4]*b+m[5])/w]};

const FRAG=`precision highp float;
uniform sampler2D aD,aC,bD,bC;uniform int aM,bM;uniform float aW,bW,aDry,bDry,T,time;uniform vec4 aX,bX;varying vec2 v;
uniform mat3 mDrive,mRoof,mRoof2,mPorch,mGable,mSiding;
float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
vec2 on(mat3 m,vec2 p){vec3 q=vec3(p,1.)*m;return q.xy/q.z;}
float box(vec2 q,float e){return step(-e,q.x)*step(q.x,1.+e)*step(-e,q.y)*step(q.y,1.+e);}
// x: how clean, y: how wet, z: foam
vec3 slope(vec2 q,float w,float seed){float f=clamp(w*1.75-q.x*.62,0.,1.2)*1.2-n(vec2(q.x*26.+seed,q.y*1.5))*.15;float d=f-q.y;return vec3(smoothstep(0.,.05,d),smoothstep(0.,.03,d)*(1.-smoothstep(.2,1.1,d)),smoothstep(-.10,-.01,d)*(1.-smoothstep(.0,.10,d))*step(.001,w)*step(w,.999));}
vec3 wash(int m,float w,vec2 p){
  if(m==0)return vec3(w,0,0);
  if(m==1){
    vec2 q=on(mDrive,p);if(p.y<.5||q.y<-.004)return vec3(0);
    if(q.x<-.004||q.x>1.004)return vec3(smoothstep(0.,1.,w),0,0);
    float L=clamp(q.x+(n(q*vec2(30.,60.))-.5)*.008,0.,.9999)*7.,i=floor(L),W=w*7.,k=floor(W),fr=fract(W);if(w>=1.){k=7.;fr=0.;}
    float y=mod(i,2.)<.5?1.05-q.y:q.y,edge=fr*1.05+(n(q*70.)-.5)*.02;
    float done=i<k?1.:(i==k?smoothstep(-.008,.008,edge-y):0.);
    float age=W-(i+clamp(y/1.05,0.,1.));return vec3(done,done*(1.-smoothstep(.6,3.4,age)),0);}
  if(m==2){
    vec2 q=on(mRoof,p);if(box(q,.012)>.5)return slope(q,clamp(w/.62,0.,1.),0.);
    q=on(mPorch,p);if(box(q,.02)>.5)return slope(q,clamp((w-.66)/.34,0.,1.),9.);
    q=on(mRoof2,p);if(box(q,.012)>.5)return slope(q,clamp((w-.38)/.62,0.,1.),5.);
    q=on(mGable,p);float z=7.3*(1.-q.y),y=8.4*(1.-q.x);
    if(q.x>-.03&&q.x<1.02&&z>-.1&&z<7.5-abs(y-4.2)*1.012)return vec3(0);
    return vec3(1,0,0);}
  vec2 q=on(mSiding,p);float z=7.3*(1.-q.y),y=8.4*(1.-q.x);
  if(q.x<-.03||q.x>1.02||z<-.25||z>7.42-abs(y-4.2)*1.012)return vec3(1,0,0);
  float lag=q.y*.10+n(vec2(q.x*34.,q.y*2.))*.11*q.y+n(vec2(q.x*9.,q.y*5.))*.05,d=w*1.32-lag-q.x;
  return vec3(smoothstep(0.,.05,d),smoothstep(0.,.05,d)*(1.-smoothstep(.15,.7,d)),smoothstep(-.12,0.,d)*(1.-smoothstep(0.,.12,d))*step(.001,w)*step(w,.999));}
vec3 look(sampler2D D,sampler2D C,int m,float w,float dry,vec2 p){
  p=clamp(p,.001,.999);vec3 k=wash(m,w,p),d=texture2D(D,p).rgb,c=texture2D(C,p).rgb,o=mix(d,c,k.x);float wet=k.y*(1.-dry);
  if(wet>.001){
    if(m==1){vec3 rf=vec3(0);for(int i=0;i<5;i++){vec2 r=vec2(p.x+(n(p*vec2(70.,24.)+float(i)*7.)-.5)*.02,1.115-p.y*.98+(float(i)-2.)*.016);rf+=texture2D(C,clamp(r,.001,.999)).rgb*.2;}float far=1.-smoothstep(.56,.95,p.y);o=mix(o*mix(1.,.88,wet),rf,wet*(.05+.20*far)*(.5+.5*n(p*vec2(14.,40.))));}
    else{o*=mix(1.,.86,wet);float g=n(vec2(p.x*420.,p.y*9.-time*1.4))*.6+n(vec2(p.x*900.,p.y*24.-time*3.))*.4;o+=wet*smoothstep(.55,1.,g)*.13;}}
  if(k.z>0.){float g=n(vec2(p.x*190.,p.y*46.-time*1.6));o=mix(o,vec3(.93,.95,.95),k.z*(.30+.62*g));}
  return o;}
vec2 cov(vec4 x,vec2 u,float z){return x.xy+(((u-.5)/z)+.5)*x.zw;}
void main(){
  vec3 o;if(T<=0.)o=look(aD,aC,aM,aW,aDry,cov(aX,v,1.));else if(T>=1.)o=look(bD,bC,bM,bW,bDry,cov(bX,v,1.));
  else{float z=1.+T*T*.9,y=.72+.28*T*(2.-T),b=sin(T*3.1416)*.16,j=h(v*917.)*.12;vec3 s=vec3(0);float mx=smoothstep(.32,.68,T);
    for(int i=0;i<9;i++){float f=1.+b*((float(i)+j*8.)/8.-.5);if(mx<1.)s+=(1.-mx)*look(aD,aC,aM,aW,aDry,cov(aX,v,z*f));if(mx>0.)s+=mx*look(bD,bC,bM,bW,bDry,cov(bX,v,max(y,1.)*f*(1.+(1.-T)*.22)));}
    o=s/9.;o+=sin(T*3.1416)*.05;}
  gl_FragColor=vec4(o,1);}`;

const puff=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),r=g.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,'rgba(255,255,255,.75)');r.addColorStop(.4,'rgba(248,252,255,.3)');r.addColorStop(1,'rgba(240,248,255,0)');g.fillStyle=r;g.fillRect(0,0,64,64);return c})();
class Spray{ // water and mist on a plain 2D canvas
  constructor(){this.p=[]}
  add(x,y,n,s,up=1){for(let i=0;i<n&&this.p.length<260;i++){const a=Math.random()*6.283,v=Math.random()*s;this.p.push({x:x+Math.cos(a)*s*.12,y:y+Math.sin(a)*s*.05,vx:Math.cos(a)*v*1.1,vy:(Math.sin(a)*.5-.5*up)*v,r:s*(.10+Math.random()*.22),l:1,k:1.3+Math.random()*1.8})}}
  fan(g,x0,y0,x1,y1,w){const a=Math.atan2(y1-y0,x1-x0)+Math.PI/2,cx=Math.cos(a)*w,cy=Math.sin(a)*w,q=g.createLinearGradient(x0,y0,x1,y1);q.addColorStop(0,'rgba(255,255,255,.85)');q.addColorStop(.5,'rgba(240,248,255,.35)');q.addColorStop(1,'rgba(240,248,255,.10)');g.fillStyle=q;g.beginPath();g.moveTo(x0,y0);g.lineTo(x1+cx,y1+cy);g.lineTo(x1-cx,y1-cy);g.fill();
    g.strokeStyle='rgba(255,255,255,.4)';g.lineWidth=1;g.beginPath();for(let i=0;i<22;i++){const t=Math.random()*2-1,s=Math.random()*.6,e=s+.15+Math.random()*.3;g.moveTo(lerp(x0,x1+cx*t,s),lerp(y0,y1+cy*t,s));g.lineTo(lerp(x0,x1+cx*t,e),lerp(y0,y1+cy*t,e))}g.stroke()}
  draw(g,dt){for(const p of this.p){p.l-=p.k*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=p.r*2*dt;p.r*=1+1.1*dt;if(p.l>0){g.globalAlpha=p.l*.55;g.drawImage(puff,p.x-p.r,p.y-p.r,p.r*2,p.r*2)}}g.globalAlpha=1;this.p=this.p.filter(p=>p.l>0)}}

class Story{
  constructor(el,views,plan){this.el=el;this.views=views;this.plan=plan;this.p=0;this.stage=$('.stage',el);this.cv=$('.gl',el);this.fx=$('.fx',el);this.g=this.fx.getContext('2d');this.tool=$('.tool',el);this.spray=new Spray;this.tex={};this.copies=$$('.copy',el).map(e=>({e,a:+e.dataset.in,b:+e.dataset.out}));
    this.score=$('.score',el);this.step=$('.step',el);this.arc=$('.arc',el);this.hud=$('.hud',el);
    new IntersectionObserver(e=>{this.vis=e[0].isIntersecting;if(this.vis)this.kick()},{rootMargin:'20%'}).observe(el);addEventListener('scroll',()=>this.kick(),{passive:true});addEventListener('resize',()=>{this.size();this.kick()});this.size();this.boot()}
  async boot(){const gl=this.gl=this.cv.getContext('webgl',{antialias:false,alpha:false,powerPreference:'high-performance'});if(!gl)return;
    const sh=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(x));return x},pr=this.pr=gl.createProgram();
    gl.attachShader(pr,sh(gl.VERTEX_SHADER,'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0,1);}'));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,FRAG));gl.linkProgram(pr);gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.bindAttribLocation(pr,0,'a');gl.vertexAttribPointer(gl.getAttribLocation(pr,'a'),2,gl.FLOAT,false,0,0);
    this.u=n=>this.loc[n]??=gl.getUniformLocation(pr,n);this.loc={};
    for(const[n,k]of Object.entries({mDrive:'drive',mRoof:'roof',mRoof2:'roof2',mPorch:'porch',mGable:'gable',mSiding:'siding'}))gl.uniformMatrix3fv(this.u(n),false,MAPS[k].i);
    ['aD','aC','bD','bC'].forEach((n,i)=>gl.uniform1i(this.u(n),i));
    // the first view shows as soon as its two photos are in; the rest follow
    for(const v of this.views)for(const d of['dirty','clean']){const im=await imgs[v+'_'+d],t=gl.createTexture();gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,im);for(const[a,b]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,a,b);this.tex[v+'_'+d]=t;if(d=='clean'){this.stage.classList.add('live');this.kick()}}}
  size(){this.w=this.stage.clientWidth;this.h=this.stage.clientHeight;const r=Math.min(devicePixelRatio||1,1.5);this.cv.width=this.w*r;this.cv.height=this.h*r;this.fx.width=this.w;this.fx.height=this.h}
  cover(v){const k=this.w<this.h*.8?.66:1,a=this.w/this.h/k/(16/9);if(k<1)return[clamp(VIEWS[v].fx-a/2,0,1-a),0,a,1/k]; // phones: photo on top, words below
    return a>=1?[0,(1-1/a)/2,1,1/a]:[clamp(VIEWS[v].fx-a/2,0,1-a),0,a,1]}
  px(v,uv){const c=this.cover(v);return[(uv[0]-c[0])/c[2]*this.w,(uv[1]-c[1])/c[3]*this.h]}
  kick(){if(!this.raf&&this.vis!==false)this.raf=requestAnimationFrame(t=>this.frame(t))}
  frame(t){this.raf=0;const dt=Math.min(.05,(t-(this.t0||t))/1000)||.016;this.t0=t;
    const r=this.el.getBoundingClientRect(),goal=clamp(-r.top/(r.height-this.h));this.p=calm||Math.abs(goal-this.p)<.0003?goal:lerp(this.p,goal,1-Math.exp(-dt*9));
    const s=this.plan(this.p),busy=s.tool&&s.tool.w>0&&s.tool.w<1;this.paint(s,t/1000);this.gear(s,dt,busy);
    for(const c of this.copies){const o=ss(c.a,c.a+.025,this.p)*(1-ss(c.b-.02,c.b,this.p));c.e.style.opacity=o;c.e.style.visibility=o>.01?'visible':'hidden';c.e.style.transform=`translateY(${(1-o)*(this.p<(c.a+c.b)/2?26:-26)}px)`}
    const sc=Math.round(s.score);if(sc!==this.sc){this.sc=sc;this.score.textContent=sc;this.arc.style.strokeDasharray=sc+' 100';this.hud.classList.toggle('max',sc>=99)}if(s.step!==this.st)this.step.textContent=this.st=s.step;
    if(this.vis&&(Math.abs(goal-this.p)>.0003||busy&&!calm||this.spray.p.length)){this.kick()}else this.t0=0}
  paint(s,time){const gl=this.gl;let{a,b,T}=s;if(!gl||!this.tex[a.v+'_clean'])return;if(!this.tex[b.v+'_clean']){b=a;T=0}
    gl.viewport(0,0,this.cv.width,this.cv.height);[a.v+'_dirty',a.v+'_clean',b.v+'_dirty',b.v+'_clean'].forEach((k,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,this.tex[k])});
    for(const[k,o]of[['a',a],['b',b]]){gl.uniform1i(this.u(k+'M'),VIEWS[o.v].mode);gl.uniform1f(this.u(k+'W'),o.w);gl.uniform1f(this.u(k+'Dry'),o.dry||0);gl.uniform4fv(this.u(k+'X'),this.cover(o.v))}
    gl.uniform1f(this.u('T'),calm?Math.round(T):T);gl.uniform1f(this.u('time'),time%1000);gl.drawArrays(gl.TRIANGLES,0,3)}
  gear(s,dt,busy){const g=this.g;g.clearRect(0,0,this.w,this.h);const el=this.tool,k=s.tool;let o=0;
    if(k&&k.w>-.06&&k.w<1.06){const w=clamp(k.w);o=ss(-.06,-.005,k.w)*(1-ss(1.005,1.06,k.w));
      if(k.kind=='disc'){const m=MAPS.drive.f,W=Math.min(w*7,6.9999),i=Math.floor(W),f=W-i,y=clamp(i%2?f*1.05:1.05-f*1.05,.015,1.05),turn=ss(.9,1,f),x=(i+.5+(i<6?turn:0))/7,c=this.px('drive',at(m,x,y)),l=this.px('drive',at(m,x-.044,y)),r=this.px('drive',at(m,x+.044,y)),size=Math.hypot(r[0]-l[0],r[1]-l[1])/.185;
        this.pic('img/cleaner.webp',size,size);el.style.transform=`translate(${c[0]-size*.454+(1-o)*this.w*.1}px,${c[1]-size*.572+(1-o)*this.h*.5}px)`;
        if(busy&&!calm){this.spray.add(c[0],c[1]+size*.035,2,size*.22,.7)}}
      else{const roof=k.kind=='roof';let tgt;if(roof){const a=w<.55?at(MAPS.roof.f,clamp(w/.55),.18+.5*Math.abs(Math.sin(w*26))):at(MAPS.roof2.f,clamp((w-.55)/.42),.18+.5*Math.abs(Math.sin(w*26)));tgt=this.px('roof',a)}else tgt=this.px('siding',at(MAPS.siding.f,clamp(w*1.28-.04,.02,.98),lerp(.42,.86,.5+.5*Math.sin(w*30))));
        const L=Math.max(this.w*.44,this.h*.5),gx=roof?lerp(tgt[0],this.w,.62):lerp(tgt[0],0,.62),gy=this.h*(this.w<this.h*.8?.70:1.02),dx=tgt[0]-gx,dy=tgt[1]-gy,ang=Math.atan2(dy,dx),tip=[gx+Math.cos(ang)*L*.62,gy+Math.sin(ang)*L*.62];
        this.pic('img/wand.webp',L,L/2);const flip=roof?1:-1,rot=roof?ang-Math.PI:ang,oy=(1-o)*this.h*.6;// photo points left, nozzle at (.077,.367)
        el.style.transform=`translate(${tip[0]}px,${tip[1]+oy}px) rotate(${rot}rad) scaleX(${flip}) translate(${-L*.077}px,${-L*.1835}px)`;
        if(busy&&!calm){const d=Math.hypot(tgt[0]-tip[0],tgt[1]-tip[1]);if(d>8)this.spray.fan(g,tip[0],tip[1],tgt[0],tgt[1],clamp(d*.16,14,this.w*.055));this.spray.add(tgt[0],tgt[1],3,this.w*.075,.4)}}}
    el.style.opacity=o;this.spray.draw(g,dt)}
  pic(src,w,h){if(this.src!==src){this.src=src;this.tool.src=src}this.tool.style.width=w+'px';this.tool.style.height=h+'px'}
}
const story1=new Story($('#story1'),['street','drive'],p=>{const w=seg(.33,.79,p);return{a:{v:'street',w:0},b:{v:'drive',w,dry:ss(.82,.9,p)},T:seg(.085,.19,p),tool:p>.25?{kind:'disc',w:(p-.33)/.46}:null,score:lerp(38,68,w),step:p<.14?'1/6 · Before':w<=0?'2/6 · Pre-treat':w<1?'2/6 · Surface cleaning':'2/6 · Driveway done'}});
const story2=new Story($('#house'),['roof','siding','street'],p=>{const r=seg(.13,.34,p),s=seg(.615,.80,p),late=p>.7;
  return{a:late?{v:'siding',w:s,dry:ss(.80,.86,p)}:{v:'roof',w:r,dry:ss(.34,.42,p)},b:late?{v:'street',w:1}:{v:'siding',w:s,dry:0},T:late?seg(.845,.925,p):seg(.44,.525,p),
  tool:p<.4&&p>.08?{kind:'roof',w:(p-.13)/.21}:p>.55&&p<.84?{kind:'siding',w:(p-.615)/.185}:null,score:68+12*r+15*s+4*ss(.85,.93,p),step:p<.13?'3/6 · Roof':p<.34?'3/6 · Roof soft wash':p<.48?'3/6 · Roof clean':p<.615?'4/6 · Siding':p<.8?'5/6 · Siding soft wash':p<.89?'5/6 · Siding clean':'6/6 · Whole house'}});

/* play button: scroll the first story for the visitor, stop on any input */
{let run=0;const stop=()=>{run=0;document.documentElement.style.scrollBehavior=''};for(const e of['wheel','touchstart','keydown','pointerdown'])addEventListener(e,stop,{passive:true});
$('#play').addEventListener('click',()=>{const el=$('#story1'),end=el.offsetTop+el.offsetHeight-innerHeight,y0=scrollY,t0=performance.now(),id=run=Math.random();document.documentElement.style.scrollBehavior='auto';const go=t=>{if(run!==id)return;const k=clamp((t-t0)/13000);scrollTo(0,lerp(y0,end,k));k<1?requestAnimationFrame(go):stop()};requestAnimationFrame(go)})}

/* driveway game */
{const box=$('#game'),cv=$('#slab'),g=cv.getContext('2d'),mask=document.createElement('canvas'),mg=mask.getContext('2d'),wet=document.createElement('canvas'),wg=wet.getContext('2d'),spray=new Spray;
const SPOTS=[['Oil drip',.447,.36,'Degreaser first. We lighten it, but we don\'t promise miracles.',.05],['Tire tracks',.76,.34,'Rubber and road film pressed into the surface.',.05],['Black mildew',.70,.63,'Loves shade and damp. We pre-treat so it dies at the root.',.05],['Rust fan',.945,.44,'Iron from sprinkler water. Needs acid, not more pressure.',.05],['Moss in joints',.56,.194,'Blasted out so the lines read crisp again.',.05]];
$('#stains').innerHTML=SPOTS.map(s=>`<li><b>${s[0]}</b>${s[3]}</li>`).join('');$('#spots').innerHTML=SPOTS.map(s=>`<div class="spot" style="left:${s[1]*100}%;top:${s[2]*100}%"><i></i><span>${s[0]}</span></div>`).join('');
const GW=96,GH=54,grid=new Float32Array(GW*GH);let W,H,dirty,clean,disc,wand,tool='disc',x=.5,y=.5,px=null,py,on=false,here=false,secs=0,pct=0,won=false,pro=0,raf=0,last=0,spin=0,seen=false,keys=new Set;
const crop=im=>{const a=W/H/(16/9);return a>=1?[0,im.height*(1-1/a)/2,im.width,im.height/a]:[im.width*Math.min(1-a,.41),0,im.width*a,im.height]};
// spots are placed on the full 16:9 photo; shift them when a phone crops it
const place=()=>$$('.spot').forEach((e,i)=>{const a=Math.min(1,W/H/(16/9)),u=clamp((SPOTS[i][1]-Math.min(1-a,.41))/a,.05,.95);e.style.left=u*100+'%';e.classList.toggle('flip',u>.7);SPOTS[i].u=u});
const size=()=>{const r=Math.min(devicePixelRatio||1,1.5),w=Math.round(box.clientWidth*r),h=Math.round(box.clientHeight*r);if(w===W&&h===H)return;const keep=W?mask:null,old=document.createElement('canvas');if(keep){old.width=W;old.height=H;old.getContext('2d').drawImage(mask,0,0)}W=cv.width=mask.width=wet.width=w;H=cv.height=mask.height=wet.height=h;if(keep)mg.drawImage(old,0,0,w,h);place();kick()};
const R=()=>tool=='disc'?Math.min(W,H*1.4)*.062:Math.min(W,H*1.4)*.030;
const dab=(X,Y)=>{const r=R(),soft=tool=='wand',q=mg.createRadialGradient(X,Y,r*(soft?.1:.86),X,Y,r);q.addColorStop(0,`rgba(0,0,0,${soft?.5:1})`);q.addColorStop(1,'rgba(0,0,0,0)');mg.fillStyle=q;mg.beginPath();mg.arc(X,Y,r,0,7);mg.fill();wg.fillStyle='rgba(18,20,24,.6)';wg.beginPath();wg.arc(X,Y,r*.97,0,7);wg.fill();
  const cx=X/W*GW,cy=Y/H*GH,rx=r/W*GW,ry=r/H*GH;for(let j=Math.max(0,cy-ry|0);j<Math.min(GH,cy+ry+1);j++)for(let i=Math.max(0,cx-rx|0);i<Math.min(GW,cx+rx+1);i++)if(((i+.5-cx)/rx)**2+((j+.5-cy)/ry)**2<1)grid[j*GW+i]=Math.min(1,grid[j*GW+i]+(soft?.34:1))};
const stroke=()=>{const X=x*W,Y=y*H,a=px??X,b=px===null?Y:py,d=Math.hypot(X-a,Y-b),n=Math.max(1,Math.ceil(d/(R()*.22)));for(let i=1;i<=n;i++)dab(lerp(a,X,i/n),lerp(b,Y,i/n));px=X;py=Y};
const tally=()=>{let s=0;for(const v of grid)s+=v;pct=Math.min(100,Math.round(s/grid.length*102));$('#pct').textContent=pct+'%';SPOTS.forEach((s,i)=>{const c=grid[clamp(s[2]*GH|0,0,GH-1)*GW+clamp(s.u*GW|0,0,GW-1)]>.8;$$('.spot')[i].classList.toggle('ok',c);$$('#stains li')[i].classList.toggle('ok',c)});if(pct>=97&&!won){won=true;on=false;pro=0;hum(0);mg.fillStyle='#000';mg.fillRect(0,0,W,H);$('#pct').textContent='100%';$$('.spot,#stains li').forEach(e=>e.classList.add('ok'));$('#doneText').textContent=`Done in ${fmt()}. A real two-car driveway takes us about ninety minutes.`;$('#done').hidden=false;box.style.cursor='default'}};
const fmt=()=>`${secs/60|0}:${String(secs%60|0).padStart(2,'0')}`;
const reset=()=>{grid.fill(0);mg.clearRect(0,0,W,H);wg.clearRect(0,0,W,H);secs=0;won=false;pro=0;px=null;$('#done').hidden=true;box.style.cursor='';$('#clock').textContent='0:00';tally();kick()};
const draw=t=>{raf=0;const dt=Math.min(.05,(t-(last||t))/1000)||.016;last=t;if(!clean){return}
  if(keys.size){const v=.55*dt;if(keys.has('ArrowLeft'))x-=v;if(keys.has('ArrowRight'))x+=v;if(keys.has('ArrowUp'))y-=v*W/H;if(keys.has('ArrowDown'))y+=v*W/H;x=clamp(x);y=clamp(y);here=true}
  if(pro){pro+=dt;const rows=Math.ceil(H/(R()*1.7)),k=pro*.62;if(k>=rows){pro=0;on=false;hum(0);grid.fill(1)}else{const i=k|0,f=ss(0,1,k-i),yy=(i+.5)/rows;x=i%2?1.03-f*1.06:-.03+f*1.06;y=yy;on=here=true}}
  if(on&&!won){secs+=dt;stroke();$('#clock').textContent=fmt();tally()}else px=null;
  g.globalCompositeOperation='source-over';g.drawImage(clean,...crop(clean),0,0,W,H);
  wg.globalCompositeOperation='destination-out';wg.fillStyle=`rgba(0,0,0,${.35*dt+.004})`;wg.fillRect(0,0,W,H);wg.globalCompositeOperation='source-over';g.globalAlpha=.24;g.drawImage(wet,0,0);g.globalAlpha=1;
  tmpg(dirty);g.drawImage(layer,0,0);
  const X=x*W,Y=y*H,r=R();if(here&&!won){if(on&&!calm)spray.add(X,Y,tool=='disc'?2:4,r*(tool=='disc'?1.5:3),.1);
    if(tool=='disc'){spray.draw(g,dt);const s=r*2/.66;g.save();g.translate(X,Y);g.shadowColor='#0009';g.shadowBlur=r*.35;g.shadowOffsetY=r*.12;g.drawImage(disc,-s*.5,-s*.38,s,s*2);g.shadowColor='transparent';if(on){spin+=dt*24;g.strokeStyle='rgba(255,255,255,.55)';g.lineWidth=r*.05;g.lineCap='round';g.beginPath();for(const a of[0,Math.PI]){g.arc(0,0,r*.72,spin+a,spin+a+.9);g.moveTo(0,0)}g.stroke()}g.restore()}
    else{const L=Math.max(W*.42,H*.6),a=.98,tx=X+r*2.0,ty=Y+r*3.0;if(on)spray.fan(g,tx,ty,X,Y,r*.95);spray.draw(g,dt);g.save();g.translate(tx,ty);g.rotate(a);g.shadowColor='#0008';g.shadowBlur=18;g.shadowOffsetX=10;g.shadowOffsetY=20;g.drawImage(wand,-L*.077,-L*.1835,L,L/2);g.restore()}}else spray.draw(g,dt);
  if(seen&&(on||pro||keys.size||spray.p.length||performance.now()-moved<2500))kick();else last=0};
const layer=document.createElement('canvas'),lg=layer.getContext('2d');const tmpg=im=>{if(layer.width!==W||layer.height!==H){layer.width=W;layer.height=H}lg.globalCompositeOperation='source-over';lg.drawImage(im,...crop(im),0,0,W,H);lg.globalCompositeOperation='destination-out';lg.drawImage(mask,0,0)};
let moved=0;const kick=()=>{raf||=requestAnimationFrame(draw)};
const aim=e=>{const b=box.getBoundingClientRect();x=(e.clientX-b.left)/b.width;y=(e.clientY-b.top)/b.height;here=true;moved=performance.now();kick()};
box.addEventListener('pointermove',e=>{if(!pro&&!e.target.closest('button'))aim(e)});box.addEventListener('pointerdown',e=>{if(e.target.closest('button,.done')||won)return;pro=0;aim(e);px=null;on=true;box.setPointerCapture(e.pointerId);hum(1)});
const up=()=>{if(!pro){on=false;hum(0)}};box.addEventListener('pointerup',up);box.addEventListener('pointercancel',up);box.addEventListener('pointerleave',()=>{if(!on&&!pro){here=false;kick()}});
box.addEventListener('keydown',e=>{if(e.target!==box)return;if(e.key.startsWith('Arrow')){keys.add(e.key);e.preventDefault();kick()}if(e.key==' '){e.preventDefault();if(!won&&!e.repeat){pro=0;on=here=true;px=null;hum(1);kick()}}});box.addEventListener('keyup',e=>{keys.delete(e.key);if(e.key==' ')up()});box.addEventListener('blur',()=>{keys.clear();up()});
$('#pro').addEventListener('click',()=>{if(won)reset();setTool('disc');px=null;pro=.001;hum(1);kick()});$('#again').addEventListener('click',reset);
const setTool=t=>{tool=t;px=null;$$('[data-tool]').forEach(b=>{b.classList.toggle('on',b.dataset.tool==t);b.setAttribute('aria-pressed',b.dataset.tool==t)});moved=performance.now();kick()};$$('[data-tool]').forEach(b=>b.addEventListener('click',()=>setTool(b.dataset.tool)));
let ac,gain,snd=false;const hum=v=>{if(gain)gain.gain.setTargetAtTime(v&&snd?.09:0,ac.currentTime,.05)};
$('#sound').addEventListener('click',e=>{snd=!snd;if(snd&&!ac){ac=new AudioContext;const b=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;const s=ac.createBufferSource(),f=ac.createBiquadFilter();s.buffer=b;s.loop=true;f.type='bandpass';f.frequency.value=2600;f.Q.value=.45;gain=ac.createGain();gain.gain.value=0;s.connect(f).connect(gain).connect(ac.destination);s.start()}e.target.textContent=snd?'Sound on':'Sound off';e.target.setAttribute('aria-pressed',snd);hum(on)});
new IntersectionObserver(e=>{seen=e[0].isIntersecting;if(seen)kick();else{up();if(pro){pro=0;on=false;hum(0)}}}).observe(box);new ResizeObserver(size).observe(box);
Promise.all(['slab_dirty','slab_clean','disc','wand'].map(n=>load(`img/${n}.webp`))).then(a=>{[dirty,clean,disc,wand]=a;here=true;x=.12;y=.42;moved=performance.now();size();kick()})}

/* before / after */
$('#baRange').addEventListener('input',e=>$('#ba').style.setProperty('--x',e.target.value+'%'));

/* pressure gauge */
{const S=[['Siding',100,500,'Soft wash','40° fan, long reach','Vinyl is a rain jacket, not a wetsuit. Low pressure keeps water from getting behind it.'],['Roof',40,100,'Soft wash','Pump and rinse nozzle','High pressure strips granules and years off a roof. The cleaning mix does the work here.'],['Driveway',3000,4000,'Pressure wash','20" surface cleaner','Concrete can take it. The deck holds the jets level, so you get even lanes and no stripes.'],['Deck',500,1200,'Light pressure','25° tip, with the grain','Wood fibers lift if you rush. We stay low, keep moving and follow the boards.'],['Gutters',40,100,'Wash and hand brush','Brightener, soft brush','Those black drips are bonded on. They need a brightener and some elbow grease.']];
const pt=(psi,r)=>{const a=(-210+psi/4000*240)*Math.PI/180;return[160+r*Math.cos(a),124+r*Math.sin(a)]},arc=(r)=>{const a=pt(0,r),b=pt(4000,r);return`M${a}A${r} ${r} 0 1 1 ${b}`},d=$('#dial');
d.innerHTML=`<path d="${arc(94)}" fill="none" stroke="#1f2c39" stroke-width="15" stroke-linecap="round"/><path class="zone" d="${arc(94)}" pathLength="4000" fill="none" stroke-width="15"/>`+[0,1,2,3,4].map(k=>{const p=pt(k*1000,117);return`<text x="${p[0]}" y="${p[1]+4}">${k?k+'k':0}</text>`}).join('')+`<g class="needle" style="transform-origin:160px 124px"><path d="M160 124H226" stroke="#fff" stroke-width="4" stroke-linecap="round"/></g><circle cx="160" cy="124" r="9" fill="#fff"/><text class="big" x="160" y="178" id="psi"></text><text x="160" y="200">PSI at the surface</text>`;
const pick=i=>{const[n,a,b,m,t,x]=S[i],soft=b<=1200,c=soft?'var(--cy)':'var(--yel)',w=Math.max(b-a,150);$('.zone').style.cssText=`stroke:${c};stroke-dasharray:${w} 9000;stroke-dashoffset:${-a}`;$('.needle').style.transform=`rotate(${-210+(a+b)/2/4000*240}deg)`;$('#psi').textContent=`${a.toLocaleString('en-US')}–${b.toLocaleString('en-US')}`;$('#gm').textContent=m;$('#gm').style.color=c;$('#gt').textContent=t;$('#gn').textContent=x;$$('#surfaces button').forEach((e,k)=>{e.classList.toggle('on',k==i);e.setAttribute('aria-pressed',k==i)})};
$('#surfaces').innerHTML=S.map(s=>`<button>${s[0]}</button>`).join('');$$('#surfaces button').forEach((b,i)=>b.addEventListener('click',()=>pick(i)));pick(4)}

/* instant quote */
const HOMES=[['Townhome',1],['Ranch',1.25],['2-story',1.6],['Large / 3-story',2.3]],SERV=[['House soft wash',199,325],['Driveway & walks',125,210],['Roof soft wash',290,480],['Deck or patio',110,190],['Gutter brightening',85,140]];
const Q={home:2,on:[0,1],heavy:false};let shown=[0,0],qr=0;
const money=n=>'$'+Math.round(n).toLocaleString('en-US'),total=()=>{let k=HOMES[Q.home][1]*(Q.on.length>1?.85:1)*(Q.heavy?1.15:1);return[1,2].map(i=>{const s=Q.on.reduce((a,j)=>a+SERV[j][i],0)*k;return Q.on.length==1&&Q.home==0&&!Q.heavy?s:Math.round(s/5)*5})};
const quote=()=>{$$('#homes button').forEach((b,i)=>{b.classList.toggle('on',i==Q.home);b.setAttribute('aria-pressed',i==Q.home)});$$('#services button').forEach((b,i)=>{const o=Q.on.includes(i);b.classList.toggle('on',o);b.setAttribute('aria-pressed',o)});$('#heavy').checked=Q.heavy;$('#bundle').classList.toggle('off',Q.on.length<2);
  const to=total(),from=shown,t0=performance.now();cancelAnimationFrame(qr);const go=t=>{const k=calm?1:1-(1-clamp((t-t0)/550))**3;shown=to.map((v,i)=>lerp(from[i],v,k));$('#price').textContent=Q.on.length?`${money(shown[0])}–${money(shown[1])}`:'Pick a service';if(k<1)qr=requestAnimationFrame(go)};go(t0)};
$('#homes').innerHTML=HOMES.map(h=>`<button>${h[0]}</button>`).join('');$('#services').innerHTML=SERV.map(s=>`<button>${s[0].replace('&','&amp;')}</button>`).join('');
$$('#homes button').forEach((b,i)=>b.addEventListener('click',()=>{Q.home=i;quote()}));$$('#services button').forEach((b,i)=>b.addEventListener('click',()=>{Q.on=Q.on.includes(i)?Q.on.filter(x=>x!=i):[...Q.on,i].sort();quote()}));$('#heavy').addEventListener('change',e=>{Q.heavy=e.target.checked;quote()});

$('#steps').innerHTML=[['Look first','We check for loose siding, open windows, old paint and thirsty plants before anything gets wet.'],['Protect','Outlets covered, shrubs soaked and rinsed, cushions and cars moved out of the way.'],['Treat and wash','Cleaner goes on first. Then each surface gets its own pressure, never one setting for all.'],['Walk it with you','We go around the house together. If you spot a missed patch, we do it there and then.']].map(s=>`<li><h3>${s[0]}</h3>${s[1]}</li>`).join('');
$('#packs').innerHTML=[['Front and center','$249',['House soft wash, front and sides','Front walk and steps','Porch and entry rinse']],['The whole house','$599',['House soft wash, all sides','Driveway and walks','Gutter brightening','Outside window rinse','The same-day finish you just scrolled through']],['Roof and all','$1,149',['Everything in The whole house','Roof soft wash','Deck or patio']]].map((p,i)=>`<article class="${i==1?'top':''}"><h3>${p[0]}</h3><p class="from"><small>from</small> ${p[1]}</p><ul>${p[2].map(x=>`<li>${x}</li>`).join('')}</ul><button class="btn" data-quote="${p[0]}">Choose this one</button></article>`).join('');

/* quote dialog, nav, dock */
const dlg=$('#dlg');document.addEventListener('click',e=>{const b=e.target.closest('[data-quote]');if(!b)return;$('#form').hidden=false;$('#thanks').hidden=true;$('#sum').textContent=b.dataset.quote?`Package: ${b.dataset.quote}.`:Q.on.length?`${HOMES[Q.home][0]}: ${Q.on.map(i=>SERV[i][0]).join(', ')}. Estimate ${total().map(money).join('–')}.`:'Tell us where the house is and we\'ll price it.';dlg.showModal()});
$('#form').addEventListener('submit',e=>{e.preventDefault();e.target.reset();e.target.hidden=true;$('#thanks').hidden=false});$('#close').addEventListener('click',()=>dlg.close());$('#ok').addEventListener('click',()=>dlg.close());dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
$('#menu').addEventListener('click',e=>{const o=$('#links').classList.toggle('open');e.target.setAttribute('aria-expanded',o)});$('#links').addEventListener('click',()=>{$('#links').classList.remove('open');$('#menu').setAttribute('aria-expanded',false)});
const chrome=()=>{const over=$$('.story').some(s=>{const r=s.getBoundingClientRect();return r.top<=10&&r.bottom>innerHeight*.5});$('#nav').classList.toggle('solid',!over);const q=$('#quote').getBoundingClientRect();const busy=['#game','#ba'].some(i=>{const r=$(i).getBoundingClientRect();return r.top<innerHeight*.8&&r.bottom>innerHeight*.6});$('#dock').classList.toggle('hide',busy||q.top<innerHeight*.75&&q.bottom>innerHeight*.35||scrollY+innerHeight>document.body.scrollHeight-innerHeight*.9)};addEventListener('scroll',chrome,{passive:true});chrome();

/* keep what people picked or typed when a new version of the page loads */
{const F=['fname','fphone','faddr'],hot=window.claude?.hot;hot?.snapshot?.(()=>({Q,f:F.map(i=>$('#'+i).value),open:dlg.open}));const start=d=>{if(d?.Q)Object.assign(Q,d.Q);d?.f?.forEach((v,i)=>$('#'+F[i]).value=v);quote();if(d?.open)dlg.showModal()};hot?.ready?hot.ready(start):start(hot?.data)}
