/**
 * Milestone 2D: the approved Round 6.3 cosmic-effects shaders.
 *
 * These are the shaders of the accepted effects renderer, carried over line for line (WebGL2 / GLSL ES 3.00). What changed is only the plumbing:
 *  - the foreground masks are gone (the astronaut and the floating rocks hide the effects through the real draw order instead),
 *  - the terrain depth / colour pictures are the project's own terrain textures (design-pixel rectangle `uRectD`),
 *  - the terrain normals are baked from that depth picture at load (`NORMAL_*`),
 *  - the highlight sources of the bloom are built from the project's own star list, terrain colour and an analytic sunrise (`SRC_*`),
 *  - the composite is done by the planet backdrop and the terrain shader themselves (`FX_CONSUMER_GLSL`), in exactly the maths of the original composite.
 * All positions are design pixels (the approved 1376 x 768 frame).
 */

export const NSEG = 56;
export const HZ_STEPS = 12;

// ---------------------------------------------------------------------------------------------------- shared GLSL
export const HEAD = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
uniform vec4 uView; uniform vec2 uRes; uniform float uT;
vec2 refToClip(vec2 p){ vec2 q=(p-uView.xy)/uView.zw; return vec2(q.x*2.-1., 1.-q.y*2.); }
#ifdef FRAG
vec2 fragRef(){ vec2 f=gl_FragCoord.xy/uRes; return uView.xy+vec2(f.x,1.-f.y)*uView.zw; }
#endif
uint pcg(uint v){ uint s=v*747796405u+2891336453u; uint w=((s>>((s>>28u)+4u))^s)*277803737u; return (w>>22u)^w; }
float hash3(float a,float b,float c){ uint h=pcg(uint(int(a)+1000)); h=pcg(h^uint(int(b)+100000)); h=pcg(h^uint(int(c)+7919)); return float(h)*(1.0/4294967296.0); }
const float PI=3.14159265, TAU=6.2831853;
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); float a=hash3(i.x,i.y,1.), b=hash3(i.x+1.,i.y,1.), c=hash3(i.x,i.y+1.,1.), d=hash3(i.x+1.,i.y+1.,1.); return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
float fbm(vec2 p){ float s=0., a=0.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+vec2(17.1,9.7); a*=0.5; } return s; }
`;

/** Terrain pictures (colour + depth + baked normals) and the planet disc, all in design pixels. Image textures are sampled top-down, render targets bottom-up. */
export const LAYER_GLSL = /* glsl */ `
uniform sampler2D uBase,uDepth,uNormal; uniform vec4 uRectB,uRectD,uRectN; uniform vec3 uPlanet;
float discAtt(vec2 r){ float d=length(r-uPlanet.xy)-uPlanet.z; return mix(0.10,1.,smoothstep(-10.,3.,d)); }
vec2 uvB(vec2 r){ return (r-uRectB.xy)/uRectB.zw; }
vec2 uvD(vec2 r){ return (r-uRectD.xy)/uRectD.zw; }
vec2 uvN(vec2 r){ vec2 q=(r-uRectN.xy)/uRectN.zw; return vec2(q.x,1.-q.y); }
bool inRect(vec2 q){ return q.x>=0.&&q.y>=0.&&q.x<=1.&&q.y<=1.; }
float terrainA(vec2 r){ vec2 q=uvD(r); return inRect(q)? texture(uDepth,q).a : 0.; }
float terrainZ(vec2 r){ vec2 q=uvD(r); if(!inRect(q)) return 1e9; vec4 d=texture(uDepth,q); return d.a<0.5? 1e9 : (d.r+d.g/255.)*1500.; }
vec3 s2l(vec3 c){ return mix(c/12.92, pow((c+0.055)/1.055, vec3(2.4)), step(0.04045,c)); }
vec3 l2s(vec3 c){ c=max(c,0.); return mix(c*12.92, 1.055*pow(c,vec3(1./2.4))-0.055, step(0.0031308,c)); }
`;

export const NOISE_GLSL = /* glsl */ `
uniform sampler2D uNoise;
float noise3(vec3 x){ vec3 p=floor(x), f=fract(x); f=f*f*(3.-2.*f); vec2 uv=(p.xy+vec2(37.,17.)*p.z)+f.xy; vec2 rg=textureLod(uNoise,(uv+0.5)/256.,0.).yx; return mix(rg.x,rg.y,f.z); }
float fbm3(vec3 p){ return 0.62*noise3(p)+0.38*noise3(p*2.07+vec3(11.3,5.1,3.7)); }
`;

export const CYC_GLSL = /* glsl */ `
uniform sampler2D uEm; // 3 texels per site: A(x,y,Z,radiusPx) B(period,offset,quietProb,density) C(colourBias,heightPx,-,intensity)
struct Cyc{ float n,tau,P,act,gg,hm,br,dr,dr2,s; };
Cyc cyc(int e,float t){
  vec4 B=texelFetch(uEm,ivec2(1,e),0); Cyc c; float P=B.x; float x=t-B.y; c.n=floor(x/P); c.tau=x-c.n*P; c.P=P; float s=float(e)*13.0; c.s=s;
  float q=hash3(s,c.n,1.0);
  bool quiet = q<B.z;
  c.act = quiet ? 0.0 : 0.55+0.45*hash3(s,c.n,3.0);
  float env=smoothstep(0.03*P,0.22*P,c.tau)*(1.0-smoothstep(0.62*P,0.93*P,c.tau));   // stage 1: ground illumination fades in, dims as the haze dissolves
  c.gg = env*(quiet ? 0.20+0.22*hash3(s,c.n,2.0) : 0.55+0.45*c.act);
  c.hm=0.75+0.5*hash3(s,c.n,6.0); c.br=0.7+0.4*hash3(s,c.n,7.0); c.dr=(hash3(s,c.n,8.0)-0.5)*2.0; c.dr2=(hash3(s,c.n,9.0)-0.5)*2.0; return c; }
vec3 coldCol(float h,float cb){          // icy blue-white at the ground -> soft blue / muted cyan -> blue-violet and lavender as it thins out
  vec3 ice=vec3(0.58,0.76,1.00), blue=vec3(0.30,0.46,0.98), cyan=vec3(0.30,0.66,0.94), vio=vec3(0.40,0.32,0.88), lav=vec3(0.62,0.52,0.96);
  vec3 mid=mix(blue,cyan,0.55*smoothstep(0.2,0.5,cb)*(1.-smoothstep(0.55,0.8,cb))); vec3 hi=mix(vio,lav,0.5*smoothstep(0.7,1.4,h));
  vec3 c=mix(ice,mid,smoothstep(0.0,0.55,h)); return mix(c,hi,smoothstep(0.45,1.25,h)*(0.55+0.4*cb)); }
`;

// ---------------------------------------------------------------------------------------------------- full-screen vertex shader
export const VS_FULL = /* glsl */ `
#define VERT
in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*0.5+0.5; gl_Position=vec4(position.xy,0.,1.); }`;

const V = (s: string) => `#define VERT\n${s}`;
const F = (s: string) => `#define FRAG\n${s}`;

// ---------------------------------------------------------------------------------------------------- Layer A: flow-aligned nebula clouds
/** One-off bake: for each cloud chain, (distance along the chain, signed distance across it) over the nebula rectangle. */
export const FLOWMAP_FS = F(/* glsl */ `
precision highp float; precision highp sampler2D; uniform sampler2D uSp; uniform vec4 uRect; uniform int uN; in vec2 vUv;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void chain(int k, vec2 p, out float u, out float vn){
  float best=1e9; u=0.; vn=0.;
  for(int i=0;i<uN-1;i++){ vec4 a=texelFetch(uSp,ivec2(i,k),0), b=texelFetch(uSp,ivec2(i+1,k),0); vec2 ab=b.xy-a.xy; float l2=dot(ab,ab); float tt=dot(p-a.xy,ab)/max(l2,1e-6);
    float tc=clamp(tt,0.,1.); if(i==0) tc=min(tt,1.); if(i==uN-2) tc=max(tt,0.); if(i==0&&i==uN-2) tc=tt;
    vec2 q=a.xy+ab*tc; float d=length(p-q); if(d<best){ best=d; float sg=sign(ab.x*(p.y-a.y)-ab.y*(p.x-a.x)+1e-6); float hw=mix(a.w,b.w,clamp(tc,0.,1.)); u=mix(a.z,b.z,tc); vn=sg*d/hw; } } }
void main(){ vec2 p=uRect.xy+vec2(vUv.x,1.-vUv.y)*uRect.zw; float u0,v0,u1,v1,u2,v2,u3,v3; chain(0,p,u0,v0); chain(1,p,u1,v1); chain(2,p,u2,v2); chain(3,p,u3,v3);
  o0=vec4(u0/1024.,v0,u1/1024.,v1); o1=vec4(u2/1024.,v2,u3/1024.,v3); }`);

// ---------------------------------------------------------------------------------------------------- cursor response (2E)
// The nebula's answer to the cursor: local, made of light and flow, never a movement of the whole picture. uCur = (x, y, presence 0..1,
// sigma) in design pixels, uCurK = (swirl radians, wobble px, cloud gain, strand gain). With presence 0 every term below is exactly 0, so the
// approved nebula is untouched while the cursor is away.
export const CURSOR_GLSL = /* glsl */ `
uniform vec4 uCur; uniform vec4 uCurK;
float curW(vec2 p){ vec2 d=p-uCur.xy; float sg=max(uCur.w,1.); return uCur.z*exp(-dot(d,d)/(2.*sg*sg)); }
`;

export const NEB_FS = F(HEAD + LAYER_GLSL + NOISE_GLSL + CURSOR_GLSL + /* glsl */ `
uniform sampler2D uFM0,uFM1; uniform vec4 uNebRect; uniform vec4 uLen; uniform float uGain; in vec2 vUv; out vec4 o;
float nz(vec2 p){ return noise3(vec3(p,0.5)); }
float nzf(vec2 p){ return 0.6*nz(p)+0.4*nz(p*2.13+vec2(7.1,3.3)); }
const vec3 MAROON=vec3(0.24,0.040,0.095), INDIGO=vec3(0.075,0.045,0.26), VIOLET=vec3(0.36,0.11,0.80), MAGENTA=vec3(0.86,0.18,0.50), ORED=vec3(0.98,0.22,0.045), ORANGE=vec3(1.0,0.47,0.10);
const vec3 COBALT=vec3(0.055,0.11,0.52), ICEBLUE=vec3(0.045,0.34,0.76), TURQUOISE=vec3(0.025,0.48,0.57), EMERALD=vec3(0.035,0.40,0.20);
// one chain of cloud: u along, vn across (+-1 = edge), k chain id
vec3 chainCloud(float u,float vn,int k,float L,float t,vec2 r,out float aout){
  float fk=float(k); float spd=(k==0?7.:k==1?10.:k==2?15.:5.); float uu=u-spd*t;
  float breathe=1.+0.14*sin(t*0.047+fk*2.3)+0.06*sin(t*0.113+fk); vn/=breathe;
  float s=clamp(u/L,0.,1.); float af=smoothstep(0.,60.,u)*(1.-smoothstep(L-120.,L,u));
  float cu=uu*0.0068;
  // ragged, irregular boundary: the cloud edge itself is noise-displaced
  float eg=nzf(vec2(cu*1.7+fk*5.1,vn*0.7+t*0.006))-0.5; float vne=vn+eg*0.95;
  float env=exp(-vne*vne*1.10); float envW=exp(-vne*vne*0.30);
  float w1=nzf(vec2(cu*0.7+fk*3.1,vn*0.55-t*0.008)); float w2=nz(vec2(cu*2.3+fk*1.3,vn*1.5+t*0.011));
  float cv=vn*(4.6+0.5*fk)+5.6*(w1-0.5)+3.0*(w2-0.5);
  float fib=nzf(vec2(cu*1.6+fk*7.3,cv)); float fib2=nz(vec2(cu*3.4+fk*1.9-t*0.010,cv*2.3+4.0)); float fib3=nz(vec2(cu*7.0-t*0.018,cv*4.1+9.0));
  float f=fib*0.62+fib2*0.27+fib3*0.11;
  float gap=nzf(vec2(cu*0.95+11.*fk,vn*0.8+t*0.005));                       // clumps and voids along the flow
  float dens=env*af*smoothstep(0.24,0.86,f)*mix(0.05,1.0,smoothstep(0.38,0.66,gap));
  // soft billowing body (volumetric-looking, low contrast, wider than the fibres)
  float bil=nzf(vec2(cu*0.8+fk*2.9-t*0.004,vn*1.05+t*0.007+fk)); float body=envW*af*smoothstep(0.34,0.78,bil)*mix(0.15,1.0,smoothstep(0.30,0.60,gap));
  float cn=nzf(vec2(cu*0.42+fk*2.2+t*0.0035,vn*0.4+3.)); float cn2=nz(vec2(cu*0.9-fk,vn*0.8+t*0.004));
  float core=1.-min(abs(vn),1.2)/1.2; float heat;
  if(k==0) heat=smoothstep(0.28,0.64,s)*(0.40+0.60*core); else if(k==1) heat=smoothstep(0.0,0.2,s)*(1.-0.75*smoothstep(0.62,1.0,s))*(0.45+0.55*core); else if(k==2) heat=(0.50+0.50*core); else heat=0.03*core;
  heat=clamp(heat*(0.65+0.7*smoothstep(0.32,0.8,cn)),0.,1.);
  vec3 coldA=mix(MAROON,INDIGO,smoothstep(0.35,0.7,cn)); vec3 coldB=mix(VIOLET,MAGENTA,smoothstep(0.30,0.75,cn2+0.25*heat));
  vec3 cold=mix(coldA,coldB,smoothstep(0.50,0.92,f)*0.8);
  // Subtle, noise-shaped cool regions live inside selected cloud chains; the hottest convergence stays warm.
  float coolField=smoothstep(0.28,0.76,0.58*cn+0.42*cn2);
  float coolBias=(k==0?0.22:k==1?0.54:k==2?0.16:0.42);
  vec3 coolBlue=mix(COBALT,ICEBLUE,smoothstep(0.26,0.74,cn));
  vec3 coolGreen=mix(TURQUOISE,EMERALD,smoothstep(0.24,0.78,cn2));
  vec3 cool=mix(coolBlue,coolGreen,smoothstep(0.34,0.74,cn2));
  // A restrained spectral undercurrent crosses every chain. The warm maroon, magenta,
  // orange and gold body remains the dominant cloud colour; cool hues appear as local wisps.
  float spectralField=clamp(0.12+0.58*s+0.16*cn+0.10*cn2+0.04*fk,0.0,1.0);
  vec3 rose=vec3(0.82,0.13,0.34);
  vec3 lavender=vec3(0.43,0.24,0.68);
  vec3 iceCyan=vec3(0.18,0.54,0.66);
  vec3 turquoise=vec3(0.018,0.43,0.55);
  vec3 teal=vec3(0.018,0.34,0.31);
  vec3 emerald=vec3(0.025,0.38,0.17);
  vec3 spectral=mix(rose,lavender,smoothstep(0.10,0.30,spectralField));
  spectral=mix(spectral,iceCyan,smoothstep(0.30,0.49,spectralField));
  spectral=mix(spectral,turquoise,smoothstep(0.47,0.66,spectralField));
  spectral=mix(spectral,teal,smoothstep(0.64,0.82,spectralField));
  spectral=mix(spectral,emerald,smoothstep(0.80,0.98,spectralField));
  cool=mix(cool,spectral,0.34);
  cold=mix(cold,cool,coolBias*coolField*0.58);
  vec3 hot=mix(vec3(0.62,0.075,0.055),vec3(1.0,0.38,0.11),smoothstep(0.55,0.98,f)); vec3 col=mix(cold,hot,heat);
  // Keep the solar convergence dominant. Cool colour only lightly stains the cloud edge/body.
  float spectralLeak=(0.065+0.045*coolBias)*(1.0-0.82*heat)*coolField;
  col=mix(col,spectral,spectralLeak);
  float If=dens*(0.18+1.05*smoothstep(0.50,0.98,f)+1.7*heat); float Ib=body*(0.52+0.59*heat);
  aout=dens; return col*If+mix(coldA,hot*0.55,heat*0.8)*Ib; }
void main(){ vec2 r0=fragRef(); float cwN=curW(r0); vec2 nuv0=(r0-uNebRect.xy)/uNebRect.zw; o=vec4(0.,0.,0.,1.);
  if(nuv0.x<0.||nuv0.y<0.||nuv0.x>1.||nuv0.y>1.) return;
  vec2 rw=r0+(vec2(nzf(r0*0.0105+vec2(uT*0.0035,0.)),nzf(r0*0.0105+vec2(7.7,-uT*0.0028)))-0.5)*vec2(78.,64.)+(vec2(nz(r0*0.031+uT*0.006),nz(r0*0.031+vec2(3.1,uT*0.005)))-0.5)*vec2(24.,20.);   // turbulent warp of the whole formation
  { vec2 cd=r0-uCur.xy; float an=cwN*uCurK.x; float ca=cos(an), sa=sin(an);   // cursor: a gentle local swirl of the cloud map plus a little slow turbulence
    rw+=(vec2(ca*cd.x-sa*cd.y,sa*cd.x+ca*cd.y)-cd)+(vec2(nz(r0*0.021+vec2(uT*0.05,0.)),nz(r0*0.021+vec2(4.4,-uT*0.045)))-0.5)*2.*uCurK.y*cwN; }
  vec2 nuv=(rw-uNebRect.xy)/uNebRect.zw; vec2 fuv=vec2(clamp(nuv.x,0.,1.),1.-clamp(nuv.y,0.,1.));
  vec4 a=texture(uFM0,fuv), b=texture(uFM1,fuv); float al; vec3 c=vec3(0.);
  c+=chainCloud(a.x*1024.,a.y,0,uLen.x,uT,rw,al); c+=chainCloud(a.z*1024.,a.w,1,uLen.y,uT,rw,al); c+=chainCloud(b.x*1024.,b.y,2,uLen.z,uT,rw,al); c+=chainCloud(b.z*1024.,b.w,3,uLen.w,uT,rw,al);
  float bw=0.5*(exp(-pow(a.y/2.6,2.))+exp(-pow(a.w/2.4,2.)))+0.35*exp(-pow(b.y/3.0,2.))+0.25*exp(-pow(b.w/2.4,2.));
  float l1=nzf(r0*0.0042+vec2(uT*0.0028,-uT*0.0019)); float l2=nzf(r0*0.0097+vec2(-uT*0.0041,uT*0.0023)+5.3); float lump=smoothstep(0.38,0.78,l1*0.7+l2*0.4);
  vec3 back=mix(vec3(0.115,0.025,0.06),vec3(0.07,0.03,0.14),smoothstep(0.35,0.7,nzf(r0*0.0035+9.)))*lump*min(bw,1.);
  c+=back*0.36;
  float disc=discAtt(r0);
  vec2 ee=vec2(uNebRect.x+uNebRect.z-r0.x,uNebRect.y+uNebRect.w-r0.y); float feather=smoothstep(0.,80.,ee.x)*smoothstep(0.,80.,ee.y);   // no hard edge where the baked cloud map ends
  o=vec4(c*uGain*(1.+uCurK.z*cwN)*feather*mix(0.15,1.,disc),1.); }`);

// ---------------------------------------------------------------------------------------------------- plasma strands
export const STRAND_VS = V(HEAD + LAYER_GLSL + NOISE_GLSL + CURSOR_GLSL + /* glsl */ `
uniform sampler2D uGuide,uGuide2; uniform float uBodyW,uPass,uMinW;
in vec4 aA; in vec4 aB; in vec4 aC; in vec4 aD;
out float vV; out float vS; out float vI; out float vTint; out float vSeed; out float vAlive; out vec2 vRef; out float vHue;
vec4 cp(int g,int i){ return texelFetch(uGuide,ivec2(clamp(i,0,23),g),0); }
vec4 guideAt(int g,float s){ float f=clamp(s,0.,1.)*23.; int i=int(floor(f)); float t=f-float(i); if(i>=23){ i=22; t=1.; }
  vec4 p0=cp(g,i-1),p1=cp(g,i),p2=cp(g,i+1),p3=cp(g,i+2);
  return 0.5*((2.*p1)+(-p0+p2)*t+(2.*p0-5.*p1+4.*p2-p3)*t*t+(-p0+3.*p1-3.*p2+p3)*t*t*t); }
float hueAt(int g,float s){ float f=clamp(s,0.,1.)*23.; int i=int(floor(f)); float t=f-float(i); if(i>=23){ i=22; t=1.; } return mix(texelFetch(uGuide2,ivec2(i,g),0).x,texelFetch(uGuide2,ivec2(i+1,g),0).x,t); }
void main(){
  int seg=gl_VertexID>>1; float side=float(gl_VertexID&1)*2.-1.; float q=float(seg)/${NSEG}.0;
  int g=int(aA.x+0.5); float s=mix(aA.y,aA.z,q); int mode=int(aA.w+0.5);
  float seed=aB.z; float per=aD.x; float alive=1.;
  if(per>0.){ float x=uT/per+aD.y; float cyc=floor(x); float fr=x-cyc; alive=smoothstep(0.0,0.16,fr)*(1.0-smoothstep(aD.z-0.16,aD.z,fr)); seed+=cyc*7.13; }
  float sh; if(mode==0) sh=sin(PI*q); else if(mode==1) sh=pow(q,1.3)*(1.-0.35*q); else if(mode==2) sh=pow(1.-q,1.3); else sh=1.;
  float sp=aC.z; float breathe=1.+0.14*sin(uT*0.31+seed);
  float ds=0.012; float fg_=float(g);
  vec4 G=guideAt(g,s), Ga=guideAt(g,s-ds), Gb=guideAt(g,s+ds);
  vec2 tg=normalize(Gb.xy-Ga.xy+1e-4); vec2 N=vec2(-tg.y,tg.x);
  // coherent, bundle-like flow: neighbouring strands (similar lateral offset) share the same meander, so they braid, pinch and split together
  float lat=aB.w;
  float mea=(noise3(vec3(s*2.3*(0.7+0.5*aC.y)+fg_*3.7,lat*0.03,uT*0.05*sp))-0.5)*2.0;
  float pinch=0.50+0.85*noise3(vec3(s*1.9+fg_*1.7+0.5,0.31+0.002*seed,uT*0.025));
  float off=(lat*pinch+mea*(0.42*abs(lat)+6.0))*sh*breathe;
  off+=(noise3(vec3(s*7.5*(0.6+0.4*aC.y),seed*0.013,uT*0.11*sp))-0.5)*2.0*aC.x*0.8*sin(PI*q);
  vec2 P=G.xy+N*off;
  float cwS=curW(P);   // cursor: strands near it bend with the same gentle swirl as the clouds and wobble slowly
  { vec2 cd=P-uCur.xy; float an=cwS*uCurK.x; float ca=cos(an), sa=sin(an);
    P+=(vec2(ca*cd.x-sa*cd.y,sa*cd.x+ca*cd.y)-cd)+(vec2(noise3(vec3(P*0.018,uT*0.16)),noise3(vec3(P*0.018+vec2(6.1,2.3),uT*0.14)))-0.5)*2.*uCurK.y*cwS; }
  float tp=pow(max(sin(PI*q),0.),0.7); float wd=aB.x*G.z*tp*(1.+0.22*sin(TAU*3.*s+seed+uT*0.4));
  wd*=uBodyW;
  float wdEff=max(wd,uMinW*tp); float widen=wd/max(wdEff,1e-4); wd=wdEff;
  vec2 pos=P+N*side*0.5*wd;
  gl_Position=vec4(refToClip(pos),0.,1.);
  vV=side; vS=s; vTint=aC.w; vSeed=seed; vAlive=alive; vRef=pos; vHue=hueAt(g,s);
  vI=aB.y*G.w*alive*(0.35+0.65*tp)*widen*(1.+uCurK.w*cwS);
}`);

export const STRAND_FS = F(HEAD + LAYER_GLSL + /* glsl */ `
in float vV; in float vS; in float vI; in float vTint; in float vSeed; in float vAlive; in vec2 vRef; in float vHue;
uniform float uProfK,uGain,uPass,uPulseK; uniform vec3 uPassTint; uniform vec4 uKn[8]; out vec4 o;
vec3 fireG(float I,float gold){ float G=0.075+0.17*smoothstep(0.3,1.5,I)+0.36*smoothstep(1.2,3.0,I)+0.38*smoothstep(2.8,5.2,I); G=mix(G,min(G*1.5+0.06,0.82),gold*smoothstep(0.4,1.4,I)); float B=0.008+0.04*smoothstep(1.2,3.,I)+0.5*smoothstep(3.0,5.8,I); return vec3(1.0,G,B)*I; }
void main(){
  float prof=exp(-vV*vV*uProfK);
  float k1=2.2+1.3*fract(vSeed*0.137), k2=3.9+2.1*fract(vSeed*0.291), sp1=0.16+0.12*fract(vSeed*0.419), sp2=0.1+0.1*fract(vSeed*0.571);
  float p1=pow(0.5+0.5*cos(TAU*(vS*k1-uT*sp1+fract(vSeed*0.77))),3.0);
  float p2=pow(0.5+0.5*cos(TAU*(vS*k2+uT*sp2*0.7+fract(vSeed*0.33))),4.0);
  float flick=0.9+0.1*sin(uT*1.9+vS*13.+vSeed);
  float cl=0.06+4.4*pow(fbm(vRef*0.019+vec2(0.,uT*0.006)),3.0); cl*=0.55+0.9*pow(vnoise(vRef*0.075+vSeed*0.0+vec2(5.,-uT*0.01)),1.4);
  float I=vI*(0.42+0.95*p1+0.5*p2)*flick*cl;
  // pulses leaving the luminous knots and travelling outward through the connected strands
  float pk=0.; for(int k=0;k<8;k++){ vec4 K=uKn[k]; if(K.z<=0.) continue; float R=170.; float fr=fract(uT/K.z+K.w); float d=length(vRef-K.xy); pk+=exp(-pow((d-fr*R)/22.,2.))*(1.-fr)*(1.-fr)*step(d,R); }
  I*=1.+uPulseK*pk;
  // Retain the original fire -> magenta -> violet identity for the majority of strands.
  // A deterministic minority receives a small hue lift, so new colours appear inside the
  // original bundles instead of replacing the warm core with large cool-colour blocks.
  float baseHue=clamp(vHue+vTint,0.0,1.68);
  float accentPick=fract(vSeed*0.173);
  // Roughly 12% of the warm/core strands receive a cool-colour accent.
  // Already-cool upper guides keep their authored hue and are not pushed into pale colours.
  float warmGuideMask=1.0-smoothstep(0.82,1.02,baseHue);
  float accentMask=step(0.88,accentPick)*warmGuideMask;
  float accentShift=0.55+0.55*fract(vSeed*0.713);
  float h=clamp(baseHue+accentMask*accentShift,0.0,1.68);
  float gold=step(0.72,fract(vSeed*0.371));
  vec3 fc=fireG(I,gold);
  vec3 mag=vec3(0.95,0.15,0.50)*I*0.95;
  vec3 vio=vec3(0.52,0.12,0.92)*I;
  vec3 col=mix(fc,mag,smoothstep(0.12,0.50,min(h,1.0)));
  col=mix(col,vio,smoothstep(0.55,0.95,min(h,1.0)));

  // Cool accents are intentionally darker and more saturated than the previous pale,
  // near-white cyan/lavender treatment. This removes the silver wash while keeping colour.
  vec3 rose=vec3(0.96,0.18,0.44)*I*0.78;
  vec3 lavender=vec3(0.50,0.27,0.78)*I*0.70;
  vec3 iceCyan=vec3(0.18,0.58,0.72)*I*0.58;
  vec3 turquoise=vec3(0.025,0.48,0.59)*I*0.66;
  vec3 teal=vec3(0.025,0.39,0.35)*I*0.68;
  vec3 emerald=vec3(0.035,0.46,0.21)*I*0.66;
  col=mix(col,rose,smoothstep(1.00,1.13,h));
  col=mix(col,lavender,smoothstep(1.12,1.27,h));
  col=mix(col,iceCyan,smoothstep(1.26,1.39,h));
  col=mix(col,turquoise,smoothstep(1.38,1.51,h));
  col=mix(col,teal,smoothstep(1.50,1.62,h));
  col=mix(col,emerald,smoothstep(1.61,1.68,h));

  // Reduce only cool-colour energy. The original orange/gold convergence remains untouched.
  float coolAmount=smoothstep(1.00,1.20,h);
  col*=mix(1.0,0.78,coolAmount);
  float hw=smoothstep(0.12,0.5,min(h,1.0));
  float hot=smoothstep(2.6,5.8,I);
  float warmHighlight=hot*0.62*(1.0-0.92*hw);
  col=mix(col,vec3(1.0,0.93,0.78)*I,warmHighlight);
  vec3 tint=mix(uPassTint,sqrt(uPassTint),hw);
  float vis=discAtt(vRef);
  o=vec4(col*tint*prof*uGain*vis,1.); }`);

// ---------------------------------------------------------------------------------------------------- plasma particles (flow, sparks)
export const PPART_VS = V(HEAD + LAYER_GLSL + /* glsl */ `
uniform sampler2D uGuide;
in vec4 aA; in vec4 aB;   // aA: gid, seed, speed, kind(0 flow,1 spark,2 converge) ; aB: size, bright, lat, period
out vec2 vQ; out vec3 vCol; out float vI; out vec2 vRef;
vec4 cp(int g,int i){ return texelFetch(uGuide,ivec2(clamp(i,0,23),g),0); }
vec4 guideAt(int g,float s){ float f=clamp(s,0.,1.)*23.; int i=int(floor(f)); float t=f-float(i); if(i>=23){ i=22; t=1.; }
  vec4 p0=cp(g,i-1),p1=cp(g,i),p2=cp(g,i+1),p3=cp(g,i+2);
  return 0.5*((2.*p1)+(-p0+p2)*t+(2.*p0-5.*p1+4.*p2-p3)*t*t+(-p0+3.*p1-3.*p2+p3)*t*t*t); }
void main(){
  vec2 cs=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.; vQ=cs;
  int g=int(aA.x+0.5); float seed=aA.y; int kind=int(aA.w+0.5); vec2 P; float I=0.; vec3 col=vec3(1.,0.6,0.2); float sz=aB.x;
  if(kind==1){ // sparks: born on a strand, fly off, cool
    float per=aB.w; float x=uT/per+fract(seed*3.7); float n=floor(x); float fr=x-n; float life=0.55;
    float act=per*fr; float L=min(0.9+1.1*hash3(seed,n,3.),per*0.95); float a=act; float s0=0.08+0.84*hash3(seed,n,4.);
    vec4 G=guideAt(g,s0); vec2 Ga=guideAt(g,s0-0.02).xy, Gb=guideAt(g,s0+0.02).xy; vec2 tg=normalize(Gb-Ga+1e-4); vec2 N=vec2(-tg.y,tg.x);
    float ang=hash3(seed,n,5.)*TAU; float spd=8.+34.*hash3(seed,n,6.); vec2 v=vec2(cos(ang),sin(ang))*spd; v+=tg*10.; float k=1.6;
    P=G.xy+N*(hash3(seed,n,7.)-0.5)*aB.z+v*(1.-exp(-k*a))/k+vec2(0.,6.*a*a*0.2);
    float u=a/L; if(a>L||G.w<0.3) { gl_Position=vec4(2.,2.,2.,1.); vCol=vec3(0.); vI=0.; vRef=vec2(0.); return; }
    I=aB.y*G.w*(1.-u)*(1.-u)*smoothstep(0.,0.05,u); col=mix(vec3(1.0,0.70,0.30),vec3(0.9,0.16,0.03),pow(u,0.6)); sz*=(1.-0.5*u);
  } else { // flow / converge: ride along a strand
    float sp=aA.z; float f=fract(seed+uT*sp); float s=f; if(kind==2) s=1.-pow(1.-f,2.1);
    vec4 G=guideAt(g,s); vec2 Ga=guideAt(g,s-0.02).xy, Gb=guideAt(g,s+0.02).xy; vec2 tg=normalize(Gb-Ga+1e-4); vec2 N=vec2(-tg.y,tg.x);
    float lat=aB.z*(hash3(seed,1.,9.)-0.5)*2.*(0.4+0.6*sin(PI*s)); lat+=2.5*sin(uT*0.6+seed*9.+s*20.)*sin(PI*s);
    P=G.xy+N*lat; float env=pow(max(sin(PI*clamp(s,0.,1.)),0.),0.6); if(kind==2) env=smoothstep(0.,0.15,s)*(1.-0.55*smoothstep(0.88,1.,s));
    float tw=0.65+0.35*sin(uT*(2.+3.*fract(seed*7.3))+seed*40.); I=aB.y*G.w*env*tw*(0.6+0.8*hash3(seed,2.,2.));
    col=mix(vec3(1.0,0.30,0.06),vec3(1.0,0.66,0.26),clamp(I*0.5,0.,1.)); if(kind==2) sz*=(1.+0.5*smoothstep(0.7,1.,s)); }
  vRef=P; vCol=col; vI=I; gl_Position=vec4(refToClip(P+cs*sz*0.5),0.,1.); }`);

export const PPART_FS = F(HEAD + LAYER_GLSL + /* glsl */ `
in vec2 vQ; in vec3 vCol; in float vI; in vec2 vRef; uniform float uGain; out vec4 o;
void main(){ float d=dot(vQ,vQ); float g=exp(-d*3.4)*(1.-smoothstep(0.75,1.,d)); o=vec4(vCol*vI*g*uGain*discAtt(vRef),1.); }`);

// ---------------------------------------------------------------------------------------------------- radial glows (sunrise halos, knots, star sparkle): one instanced draw
// instance: iQ = (x, y, half width, half height); iC = (r, g, b, gain); iP = (shape, kind, a, -). kind 0 sun halo (pulse), 1 knot (flicker, a unused), 2 star sparkle (twinkle, a = index)
export const GLOW_VS = V(HEAD + /* glsl */ `
in vec3 position; in vec4 iQ; in vec4 iC; in vec4 iP; uniform float uGlowGain;
out vec2 vP; out vec3 vCol; out float vGain; out float vShape; out vec2 vRef;
void main(){ vP=position.xy; vec2 ref=iQ.xy+position.xy*iQ.zw; vRef=ref; gl_Position=vec4(refToClip(ref),0.,1.);
  float t=uT; float g=iC.w;
  if(iP.y<0.5){ g*=0.92+0.08*sin(t*0.8)+0.04*sin(t*2.1+1.); }
  else if(iP.y<1.5){ g*=0.8+0.2*sin(t*(0.9+0.35*mod(iQ.x,3.))+iQ.x); }
  else { g*=0.7+0.3*sin(t*(0.9+0.7*mod(iP.z*37.,7.)/7.)+iP.z*2.1); }
  vGain=g*uGlowGain; vCol=iC.rgb; vShape=iP.x; }`);

export const GLOW_FS = F(HEAD + LAYER_GLSL + /* glsl */ `
in vec2 vP; in vec3 vCol; in float vGain; in float vShape; in vec2 vRef; out vec4 o;
void main(){ vec2 q=vP; float d2=dot(q,q); float g;
  if(vShape<0.5){ g=exp(-d2*2.6)*(1.-smoothstep(0.8,1.,d2)); }
  else if(vShape<1.5){ float a=atan(q.y,q.x); float r=length(q); float st=0.55+0.45*(fbm(vec2(a*2.2+uT*0.04,r*1.5))); g=exp(-r*r*3.2)*st*(1.-smoothstep(0.85,1.,r)); }
  else { float r=length(q); g=exp(-r*r*9.)+0.2*exp(-r*r*2.6); float cr=exp(-abs(q.x)*26.)*exp(-abs(q.y)*2.8)+exp(-abs(q.y)*26.)*exp(-abs(q.x)*2.8); if(vShape>2.5) g+=cr*0.9; g*=(1.-smoothstep(0.9,1.,max(abs(q.x),abs(q.y)))); }
  o=vec4(vCol*g*vGain*discAtt(vRef),1.); }`);

// ---------------------------------------------------------------------------------------------------- cold terrain luminescence
/** (1) ground-level glow that follows the terrain contours, from the terrain depth picture and the baked normals. */
export const BGROUND_FS = F(HEAD + LAYER_GLSL + CYC_GLSL + NOISE_GLSL + /* glsl */ `
uniform int uNE; uniform float uGain; const float PXU=0.00069779; in vec2 vUv; out vec4 o;
float luma(vec3 c){ return dot(c,vec3(0.2126,0.7152,0.0722)); }
void main(){ vec2 r=fragRef(); vec4 d=vec4(0.); vec2 qd=uvD(r); o=vec4(0.,0.,0.,1.); if(!inRect(qd)) return; d=texture(uDepth,qd); if(d.a<0.5) return;
  float D=(d.r+d.g/255.)*1500.; vec3 ray=normalize(vec3((r.x-688.)*PXU,-(r.y-384.)*PXU,-1.)); vec3 P=ray*D;
  vec2 qn=uvN(r); vec3 N=vec3(0.,1.,0.); if(inRect(vec2(qn.x,1.-qn.y))){ vec3 nt=texture(uNormal,qn).rgb*2.-1.; if(dot(nt,nt)>0.01) N=normalize(nt); }
  vec3 b=s2l(texture(uBase,uvB(r)).rgb); float alb=mix(0.22,1.0,smoothstep(0.0,0.16,luma(b))); vec3 acc=vec3(0.);
  for(int e=0;e<64;e++){ if(e>=uNE) break; vec4 A=texelFetch(uEm,ivec2(0,e),0); float dpx=length(r-A.xy); if(dpx>A.w*3.4) continue;
    Cyc c=cyc(e,uT); if(c.gg<0.004) continue; vec4 C=texelFetch(uEm,ivec2(2,e),0);
    vec3 rayE=normalize(vec3((A.x-688.)*PXU,-(A.y-384.)*PXU,-1.)); vec3 Pe=rayE*A.z; float sc=PXU*A.z; float Rw=A.w*sc;
    vec3 dl=P-Pe; float dxz=length(dl.xz); float dy=dl.y;
    float kq=clamp(1.-pow(dxz/(Rw*2.3),2.0),0.,1.); float rad=kq*kq*kq;                                  // compact smooth kernel: exactly zero at its edge, no visible rim
    float low=1.-smoothstep(0.02*Rw,0.55*Rw,dy);                    // collects in the depression, does not climb the slopes
    float flat_=0.30+0.70*smoothstep(0.25,0.85,N.y);
    float n=fbm3(vec3(P.xz*(1.0/Rw)*0.85+vec2(float(e)*3.1,c.n*1.7),uT*0.018+float(e)));
    float patchK=smoothstep(0.34,0.72,n);                              // irregular, patchy
    float lam=clamp(dot(N,normalize(vec3(0.,Rw*0.5,0.)-dl))*0.6+0.4,0.,1.);
    float g=rad*low*flat_*patchK*c.gg*c.br*C.w*(0.25+0.75*lam);
    float cb=C.x; vec3 col=mix(vec3(0.56,0.70,1.0),vec3(0.30,0.40,0.98),smoothstep(0.0,0.9,dxz/Rw)*0.8); col=mix(col,vec3(0.46,0.36,0.92),smoothstep(0.6,1.0,cb)*0.4);
    acc+=col*g; }
  o=vec4(acc*alb*uGain,1.); }`);

/** (2) low-lying translucent haze: raymarched world-space volume anchored at each site; slow rise, expansion, dissolve. */
export const BHAZE_VS = V(HEAD + CYC_GLSL + /* glsl */ `
in vec3 position; flat out int vE; out vec2 vP;
void main(){ int e=gl_InstanceID; vec2 aPos=position.xy; vec4 A=texelFetch(uEm,ivec2(0,e),0); vec4 C=texelFetch(uEm,ivec2(2,e),0); Cyc c=cyc(e,uT); vE=e; vP=aPos;
  float w=A.w*3.2; float top=C.y*1.3*c.hm+1.7*A.w; float bot=1.0*A.w; vec2 ctr=A.xy+vec2(0.,(bot-top)*0.5); vec2 hs=vec2(w,(top+bot)*0.5);
  vec2 ref=ctr+aPos*hs; gl_Position=vec4(refToClip(ref),0.,1.); if(c.tau<0.03*c.P||c.tau>0.97*c.P||(c.act<0.01)) gl_Position=vec4(2.,2.,2.,1.); }`);

export const BHAZE_FS = F(HEAD + LAYER_GLSL + CYC_GLSL + NOISE_GLSL + /* glsl */ `
uniform float uGain; const float PXU=0.00069779; flat in int vE; in vec2 vP; out vec4 o;
void main(){ vec2 r=fragRef(); int e=vE; vec4 A=texelFetch(uEm,ivec2(0,e),0), B=texelFetch(uEm,ivec2(1,e),0), C=texelFetch(uEm,ivec2(2,e),0); Cyc c=cyc(e,uT);
  o=vec4(0.,0.,0.,1.);
  vec3 ray=normalize(vec3((r.x-688.)*PXU,-(r.y-384.)*PXU,-1.)); vec3 rayE=normalize(vec3((A.x-688.)*PXU,-(A.y-384.)*PXU,-1.)); float Ze=A.z; vec3 Pe=rayE*Ze; float sc=PXU*Ze; float Rw=A.w*sc; float Hw=C.y*sc;
  float tz=terrainZ(r); float t0=max(0.,Ze-2.3*Rw), t1=min(Ze+2.3*Rw,tz-0.002*Ze); if(t1<=t0) return;
  // puffs (3 per cycle): birth, life, centre height, drift, size
  float pu[3]; float ph[3]; vec2 pd[3]; float pr[3]; float pv[3]; float pe[3]; float s=c.s;
  for(int j=0;j<3;j++){ float fj=float(j); float bj=c.P*(0.12+0.12*fj+0.05*(hash3(s,c.n,20.+fj)-0.5)); float Lj=min(c.P*(0.46+0.12*hash3(s,c.n,23.+fj)),c.P*0.97-bj); float u=(c.tau-bj)/Lj; pu[j]=u;
    float env=smoothstep(0.0,0.24,u)*pow(1.-smoothstep(0.40,1.0,u),1.3); pe[j]=(u>0.&&u<1.)?env:0.;
    float rise=1.-pow(1.-clamp(u,0.,1.),1.6); ph[j]=Hw*c.hm*(0.10+0.90*rise)*(0.72+0.34*hash3(s,c.n,26.+fj));
    pd[j]=vec2((c.dr*0.9*pow(clamp(u,0.,1.),1.2)+(hash3(s,c.n,29.+fj)-0.5)*0.9)*Rw,(c.dr2*0.6*u+(hash3(s,c.n,32.+fj)-0.5)*0.8)*Rw);
    pr[j]=Rw*(0.60+1.15*clamp(u,0.,1.))*(0.8+0.4*hash3(s,c.n,35.+fj)); pv[j]=Rw*(0.40+0.80*clamp(u,0.,1.)); }
  float groundG=c.gg*(0.5+0.5*c.act);
  float dt=(t1-t0)/${HZ_STEPS}.; float jit=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); vec3 acc=vec3(0.);
  for(int i=0;i<${HZ_STEPS};i++){ float t=t0+(float(i)+jit)*dt; vec3 X=ray*t; vec3 q=X-Pe; float dens=0.; float hN=max(q.y,0.)/max(Hw*c.hm,1e-3);
    for(int j=0;j<3;j++){ if(pe[j]<=0.) continue; vec2 qh=q.xz-pd[j]; float dd=dot(qh,qh)/(pr[j]*pr[j])+pow((q.y-ph[j])/pv[j],2.0); dens+=pe[j]*exp(-dd*1.9); }
    float gs=0.075*Hw*c.hm+0.04*Rw; float gdens=exp(-max(q.y,0.)/gs)*exp(-dot(q.xz,q.xz)/(Rw*Rw*1.6))*groundG*(1.-smoothstep(0.,0.35*Rw,-q.y));
    float zf=1.-smoothstep(1.3,2.3,abs(t-Ze)/Rw); float tot=(dens+gdens*0.9)*zf; if(tot<0.012) continue;
    vec3 wp=X/Rw; float w1=noise3(wp*0.9+vec3(float(e)*7.1,c.n*3.3,uT*0.016)); vec3 Xw=wp+vec3(w1-0.5,0.5*(noise3(wp*1.1+4.7)-0.5),w1-0.5)*0.9;   // curl: noise-driven displacement
    float n=fbm3(Xw*1.45+vec3(0.,-uT*0.045,uT*0.02)+c.n*1.7)*0.78+0.22*noise3(Xw*4.1+vec3(0.,-uT*0.06,uT*0.03)); float thr=mix(0.26,0.42,clamp(hN,0.,1.)); float shape=smoothstep(thr,thr+0.40,n);
    float w=tot*mix(0.16,1.0,shape); vec3 col=coldCol(hN+0.1*(n-0.5),C.x); float lift=0.55+0.9*exp(-hN*2.4);
    acc+=col*w*lift*(dt/Rw); }
  float win=(1.-smoothstep(0.55,1.0,abs(vP.x)))*(1.-smoothstep(0.55,1.0,abs(vP.y)));
  o=vec4(acc*win*c.br*C.w*B.w*uGain,1.); }`);

// ---------------------------------------------------------------------------------------------------- terrain normals, baked once from the depth picture
// pass 1: surface normal from the positions of the neighbouring texels (+-2, with a guard at depth jumps); pass 2/3: alpha-aware gaussian (sigma 1.5) along x then y
export const NORMAL_RAW_FS = F(HEAD + LAYER_GLSL + /* glsl */ `
const float PXU=0.00069779; in vec2 vUv; out vec4 o;
bool texel(ivec2 t, out float z, out vec3 p){ ivec2 sz=textureSize(uDepth,0); if(t.x<0||t.y<0||t.x>=sz.x||t.y>=sz.y){ z=0.; p=vec3(0.); return false; }
  vec4 d=texelFetch(uDepth,t,0); if(d.a<0.5){ z=0.; p=vec3(0.); return false; } z=(d.r+d.g/255.)*1500.; vec2 px=uRectD.xy+vec2(t)+0.5; p=normalize(vec3((px.x-688.)*PXU,-(px.y-384.)*PXU,-1.))*z; return true; }
void main(){ vec2 r=fragRef(); ivec2 t=ivec2(floor(r-uRectD.xy)); o=vec4(0.); float z; vec3 p; if(!texel(t,z,p)) return;
  float zn; vec3 pn; float gd=0.04*z+1.0; vec3 tx=vec3(0.), ty=vec3(0.);
  bool xp=texel(t+ivec2(2,0),zn,pn); vec3 pxp=pn; xp=xp&&abs(zn-z)<gd; bool xm=texel(t-ivec2(2,0),zn,pn); vec3 pxm=pn; xm=xm&&abs(zn-z)<gd;
  bool yp=texel(t+ivec2(0,2),zn,pn); vec3 pyp=pn; yp=yp&&abs(zn-z)<gd; bool ym=texel(t-ivec2(0,2),zn,pn); vec3 pym=pn; ym=ym&&abs(zn-z)<gd;
  if(xp&&xm) tx=pxp-pxm; else if(xp) tx=pxp-p; else if(xm) tx=p-pxm;
  if(yp&&ym) ty=pyp-pym; else if(yp) ty=pyp-p; else if(ym) ty=p-pym;
  vec3 n=cross(tx,ty); float l=length(n); if(l<1e-12) n=vec3(0.,1.,0.); else n/=l; if(dot(n,-p)<0.) n=-n;
  o=vec4(n,1.); }`);

export const NORMAL_BLUR_FS = F(/* glsl */ `
precision highp float; precision highp sampler2D; uniform sampler2D uS; uniform vec2 uDir; uniform float uFinal; in vec2 vUv; out vec4 o;
void main(){ vec3 acc=vec3(0.); float wsum=0.; for(int i=-4;i<=4;i++){ float w=exp(-float(i*i)/(2.*1.5*1.5)); vec4 s=texture(uS,vUv+uDir*float(i)); if(uFinal<0.5){ acc+=s.xyz*s.w*w; wsum+=s.w*w; } else { acc+=s.xyz*w; wsum+=s.w*w; } }
  if(wsum<1e-6){ o=vec4(0.); return; } vec3 n=acc/wsum; if(uFinal>0.5){ float l=length(n); n=l>1e-9? n/l : vec3(0.,1.,0.); o=vec4(n,1.); } else o=vec4(acc/wsum,wsum); }`);

// ---------------------------------------------------------------------------------------------------- bloom: highlight sources (static, baked once), pyramids, composite
/** Stars: one small quad per star of the project's star list; its linear colour, thresholded like the original (luminance 0.58 - 0.90), away from the planet and the sunrise. */
export const STARSRC_VS = V(HEAD + /* glsl */ `
in vec3 position; in vec2 iPos; in vec3 iS; in vec3 iC; out vec2 vLocal; out vec3 vS; out vec3 vC; out vec2 vRef;
void main(){ vLocal=position.xy*4.0; vS=iS; vC=iC; vec2 ref=iPos+vLocal; vRef=ref; gl_Position=vec4(refToClip(ref),0.,1.); }`);

export const STARSRC_FS = F(HEAD + LAYER_GLSL + /* glsl */ `
in vec2 vLocal; in vec3 vS; in vec3 vC; in vec2 vRef; uniform vec2 uSun,uPlanetC; uniform float uPlanetR,uStarK; out vec4 o;
vec3 aces(vec3 c){ return clamp((c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14),0.,1.); }
void main(){ float f=smoothstep(1.3,0.0,length(vLocal)); vec3 b=aces(vC+vS*f); float Lm=dot(b,vec3(0.2126,0.7152,0.0722));
  float sm=1.-smoothstep(70.,190.,length(vRef-uSun)); float disc=smoothstep(0.,14.,length(vRef-uPlanetC)-uPlanetR); float sky=disc*(1.-smoothstep(0.1,0.5,sm));
  o=vec4(b*sky*smoothstep(0.58,0.90,Lm)*uStarK,1.); }`);

/** Lit rock edges of the terrain: terrain coverage x bright terrain colour. */
export const ROCKSRC_FS = F(HEAD + LAYER_GLSL + /* glsl */ `
uniform float uRockK; in vec2 vUv; out vec4 o;
void main(){ vec2 r=fragRef(); o=vec4(0.,0.,0.,1.); vec2 q=uvD(r); if(!inRect(q)) return; float dt=texture(uDepth,q).a; if(dt<0.5) return;
  vec3 b=s2l(texture(uBase,uvB(r)).rgb); float Lm=dot(b,vec3(0.2126,0.7152,0.0722)); o=vec4(b*smoothstep(0.27,0.42,Lm)*uRockK,1.); }`);

/** The sunrise highlight: the part of the planet picture above luminance 0.55 around the sun, read from the backdrop's own picture (as the original read its baked frame). */
export const SUNSRC_FS = F(HEAD + /* glsl */ `
uniform sampler2D uBk; uniform vec4 uRectBk; uniform vec2 uSun; uniform float uSunK; in vec2 vUv; out vec4 o;
vec3 s2l(vec3 c){ return mix(c/12.92, pow((c+0.055)/1.055, vec3(2.4)), step(0.04045,c)); }
void main(){ vec2 r=fragRef(); vec2 q=(r-uRectBk.xy)/uRectBk.zw; vec3 b=s2l(texture(uBk,vec2(q.x,1.-q.y)).rgb); float Lm=dot(b,vec3(0.2126,0.7152,0.0722));
  float sm=1.-smoothstep(70.,190.,length(r-uSun)); float hs=smoothstep(0.55,0.98,Lm)*sm; o=vec4(b*hs*uSunK,1.); }`);

/** One bloom level downward: 13-tap, taps measured in source texels; the source may be any rectangle (zero outside it). */
export const DOWN_FS = F(/* glsl */ `
precision highp float; precision highp sampler2D; uniform sampler2D uS; uniform vec4 uSrcRect; uniform vec4 uDstRect; uniform vec2 uStep; in vec2 vUv; out vec4 o;
vec3 T(vec2 off){ vec2 r=uDstRect.xy+vec2(vUv.x,1.-vUv.y)*uDstRect.zw+off*uStep; vec2 q=(r-uSrcRect.xy)/uSrcRect.zw; if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) return vec3(0.); return texture(uS,vec2(q.x,1.-q.y)).rgb; }
void main(){ vec3 a=T(vec2(-2,2)),b=T(vec2(0,2)),c=T(vec2(2,2)),d=T(vec2(-2,0)),e=T(vec2(0,0)),f=T(vec2(2,0)),g=T(vec2(-2,-2)),h=T(vec2(0,-2)),i=T(vec2(2,-2)),j=T(vec2(-1,1)),k=T(vec2(1,1)),l=T(vec2(-1,-1)),m=T(vec2(1,-1));
  o=vec4(e*0.125+(a+c+g+i)*0.03125+(b+d+f+h)*0.0625+(j+k+l+m)*0.125,1.); }`);

export const UP_FS = F(/* glsl */ `
precision highp float; precision highp sampler2D; uniform sampler2D uLo,uHi; uniform vec2 uTexel; uniform float uWLo,uWHi; in vec2 vUv; out vec4 o;
vec3 T(vec2 off){ return texture(uLo,vUv+off*uTexel).rgb; }
void main(){ vec3 s=4.*T(vec2(0))+2.*(T(vec2(1,0))+T(vec2(-1,0))+T(vec2(0,1))+T(vec2(0,-1)))+(T(vec2(1,1))+T(vec2(-1,1))+T(vec2(1,-1))+T(vec2(-1,-1)));
  o=vec4(s/16.*uWLo+texture(uHi,vUv).rgb*uWHi,1.); }`);

/** Sum of the four bloom classes into one half-resolution texture over the whole picture rectangle: plasma (kept off the hero text), blue, sunrise (weaker over the globe) and small lights. */
export const BLOOMCOMP_FS = F(/* glsl */ `
precision highp float; precision highp sampler2D;
uniform sampler2D uP,uB,uS,uM; uniform vec4 uRP,uRB,uRS,uRM,uDst; uniform vec4 uG; uniform vec3 uPlanet; in vec2 vUv; out vec4 o;
vec3 smp(sampler2D t, vec4 R, vec2 r){ vec2 q=(r-R.xy)/R.zw; if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) return vec3(0.); return texture(t,vec2(q.x,1.-q.y)).rgb; }
void main(){ vec2 r=uDst.xy+vec2(vUv.x,1.-vUv.y)*uDst.zw;
  float tmask=1.-0.88*smoothstep(95.,150.,r.x)*(1.-smoothstep(560.,665.,r.x))*smoothstep(178.,215.,r.y)*(1.-smoothstep(380.,430.,r.y));
  float dsc=smoothstep(-8.,6.,length(r-uPlanet.xy)-uPlanet.z); float sunAtt=mix(0.40,1.,dsc);
  vec3 add=uG.x*tmask*smp(uP,uRP,r)+uG.y*smp(uB,uRB,r)+uG.z*sunAtt*smp(uS,uRS,r)+uG.w*smp(uM,uRM,r);
  o=vec4(add,1.); }`);

// ---------------------------------------------------------------------------------------------------- the composite, evaluated by the backdrop and the terrain shaders (GLSL ES 1.00 style: runs in three's ShaderMaterial)
/**
 * `fxComposite(encoded colour, design pixel)`: the original composite, out = 1 - (1 - base) * exp(-add), in linear light with the sRGB curve,
 * a touch of dither where light was added, and the hero-text zone kept dark. With `uFxOn = 0` it returns the picture unchanged.
 */
export const FX_CONSUMER_GLSL = /* glsl */ `
uniform float uFxOn; uniform float uFxFrame;
uniform sampler2D uFxSky; uniform sampler2D uFxGround; uniform sampler2D uFxBloom;
uniform vec4 uFxRSky; uniform vec4 uFxRGround; uniform vec4 uFxRBloom;
vec3 fxS2L(vec3 c){ return mix(c/12.92, pow((c+0.055)/1.055, vec3(2.4)), step(0.04045,c)); }
vec3 fxL2S(vec3 c){ c=max(c,0.); return mix(c*12.92, 1.055*pow(c,vec3(1./2.4))-0.055, step(0.0031308,c)); }
vec3 fxSample(sampler2D t, vec4 R, vec2 r){ vec2 q=(r-R.xy)/R.zw; if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) return vec3(0.); return texture2D(t,vec2(q.x,1.-q.y)).rgb; }
vec3 fxComposite(vec3 enc, vec2 r){
  if(uFxOn<0.5) return enc;
  float tmask=1.-0.88*smoothstep(95.,150.,r.x)*(1.-smoothstep(560.,665.,r.x))*smoothstep(178.,215.,r.y)*(1.-smoothstep(380.,430.,r.y));
  vec3 add=tmask*(fxSample(uFxSky,uFxRSky,r)+fxSample(uFxGround,uFxRGround,r))+fxSample(uFxBloom,uFxRBloom,r);
  float amt=clamp(dot(add,vec3(1.))*400.,0.,1.);
  if(amt<=0.) return enc;
  vec3 outc=1.-(1.-fxS2L(enc))*exp(-add);
  float dn=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+uFxFrame)*43758.5453)-0.5;
  return fxL2S(outc)+dn*amt/255.; }
`;

// ---------------------------------------------------------------------------------------------------- lamp halos (the only effect drawn over the astronaut)
/** Soft halos and bloom of the four backpack lamps, drawn as a screen blend over the astronaut. Bloom profile = the small-light bloom's response to one lit pixel (3 gaussians). */
export const LAMP_VS = /* glsl */ `
attribute vec4 iLamp;            // xyz = world position of the lamp, w = relative strength
uniform float uHalf;             // half size of the quad in design pixels
uniform float uPxu;              // world units per design pixel at depth 1
varying vec2 vP; varying float vStrength;
void main(){ vP=position.xy*2.0; vStrength=iLamp.w; float depth=-iLamp.z;
  vec3 w=iLamp.xyz+vec3(vP*uHalf*uPxu*depth, 0.0); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0); }`;

export const LAMP_FS = /* glsl */ `
uniform float uHalf; uniform vec3 uE; uniform float uK; uniform float uGain;
varying vec2 vP; varying float vStrength;
vec3 l2s(vec3 c){ c=max(c,0.); return mix(c*12.92, 1.055*pow(c,vec3(1./2.4))-0.055, step(0.0031308,c)); }
void main(){ float r=length(vP)*uHalf; float d2=r*r;
  // halos: radius 7 and 17 design pixels, shape exp(-2.6 d^2) with the original cut-off
  float x1=r/7.0, x2=r/17.0;
  float h1=exp(-x1*x1*2.6)*(1.-smoothstep(0.8,1.,x1*x1)); float h2=exp(-x2*x2*2.6)*(1.-smoothstep(0.8,1.,x2*x2));
  vec3 add=vec3(1.0,0.62,0.26)*h1*0.20*uK+vec3(1.0,0.50,0.18)*h2*0.045*uK;
  // bloom of the lit lens pixels
  float pr=0.91*(0.0335*exp(-d2/(2.*1.8172*1.8172))+0.0023982*exp(-d2/(2.*5.052*5.052))+0.00019565*exp(-d2/(2.*9.806*9.806)));
  add+=uE*pr*1.1*uK*vStrength;
  add*=uGain*(1.-smoothstep(0.85,1.0,length(vP)));
  vec3 s=l2s(1.-exp(-add)); gl_FragColor=vec4(s,1.); }`;

//hii