/**
 * About's nebula shaders (blueprint section 4). The patterns follow Arrival's effects (noise lattice, flow bake, ribbons, down-up blur)
 * but these are About's own copies: Arrival's effects rig is not used or changed. All passes work in design pixels; `uRect` is the
 * design-pixel rectangle a pass covers (x, y, width, height), y running down.
 */
import { FIELD_GLSL } from "../transition/fields";
import { DISSOLVE_GLSL, DRAWN_GLSL } from "../collapse/dissolve";
import { KNOTS } from "./nebulaGuides";

/** Full-screen triangle pair for the offscreen passes. */
export const FULL_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** The shared lattice noise (Arrival's pattern; G is R shifted by (37, 17)). */
const NOISE = /* glsl */ `
uniform sampler2D uNoise;
float noise3(vec3 x){ vec3 p=floor(x), f=fract(x); f=f*f*(3.-2.*f); vec2 uv=(p.xy+vec2(37.,17.)*p.z)+f.xy; vec2 rg=textureLod(uNoise,(uv+0.5)/256.,0.).yx; return mix(rg.x,rg.y,f.z); }
float nz(vec2 p){ return noise3(vec3(p,0.5)); }
float fbm(vec2 p){ return 0.5*nz(p)+0.3*nz(p*2.07+vec2(11.3,5.1))+0.2*nz(p*4.13+vec2(3.7,9.2)); }
`;

/** Reads a guide at fraction s (0..1): position, distance along, half-width. Guides are rows of uPath, GUIDE_SAMPLES wide. */
const GUIDE = /* glsl */ `
uniform sampler2D uPath, uLook;
uniform float uSamples;
vec4 guideAt(int k, float s){ float f=clamp(s,0.,1.)*(uSamples-1.); int i=int(floor(f)); int j=min(i+1,int(uSamples)-1);
  return mix(texelFetch(uPath,ivec2(i,k),0), texelFetch(uPath,ivec2(j,k),0), f-float(i)); }
// A guide's look (nebulaGuides.ts LOOK_TEXELS): [hue x3, gold]; [heat x3, fibre]; [gain, speed, knots, length]; [group, far, near, strands].
vec4 lookAt(int k, int i){ return texelFetch(uLook,ivec2(i,k),0); }
float stop3(vec4 v, float s){ s=clamp(s,0.,1.); return s<0.5 ? mix(v.x,v.y,s*2.) : mix(v.y,v.z,s*2.-1.); }
float guideHue(int k, float s){ return stop3(lookAt(k,0),s); }
float guideHeat(int k, float s){ return stop3(lookAt(k,1),s); }
vec2 guideTangent(int k, float s){ float e=1./(uSamples-1.); vec2 d=guideAt(k,s+e).xy-guideAt(k,s-e).xy; return normalize(d+vec2(1e-5,0.)); }
`;

/**
 * The plasma ramp (refinement 2): one colour language for clouds, filaments, knots and embers, after Arrival's strands (fxShaders `fireG`).
 * `x` is brightness times heat: as it rises, fire goes deep crimson -> scarlet -> vermilion and molten orange -> amber and honey gold -> warm
 * white; magenta goes wine -> magenta and fuchsia -> hot and raspberry pink -> soft pink-white; violet goes plum -> electric purple ->
 * lavender-pink. `h` picks the family (0 fire, 0.5 magenta, 1 violet). `gold` (0..1) leans the fire toward honey gold. The result is a
 * colour whose largest channel is about 1: multiply by the brightness.
 */
export const PLASMA = /* glsl */ `
vec3 plasma(float h, float x, float gold){
  float G=0.05+0.15*smoothstep(0.3,1.5,x)+0.33*smoothstep(1.2,3.0,x)+0.31*smoothstep(2.8,5.2,x);
  G=mix(G,min(G*1.45+0.05,0.8),gold*smoothstep(0.5,1.6,x));
  float B=0.022*(1.-smoothstep(0.15,0.9,x))+0.006+0.03*smoothstep(1.2,3.,x)+0.42*smoothstep(3.0,5.8,x);
  vec3 fire=vec3(1.,G,B);
  vec3 mag=mix(vec3(0.6,0.03,0.22), vec3(0.95,0.12,0.5), smoothstep(0.2,1.3,x));
  mag=mix(mag, vec3(1.0,0.34,0.64), smoothstep(1.5,3.3,x));
  mag=mix(mag, vec3(1.0,0.8,0.88), 0.55*smoothstep(3.3,6.,x));
  vec3 vio=mix(vec3(0.26,0.035,0.34), vec3(0.5,0.11,0.9), smoothstep(0.2,1.3,x));
  vio=mix(vio, vec3(0.8,0.52,1.0), 0.5*smoothstep(2.2,4.8,x));
  vec3 c=mix(fire, mag, smoothstep(0.1,0.5,h));
  return mix(c, vio, smoothstep(0.55,0.95,h));
}
`;

/**
 * One-off bake (blueprint: "flow bake, once"): for every guide, over the whole area, the distance along it and the signed distance across
 * it in its own half-widths. Two guides per target (u0, vn0, u1, vn1), so each guide's field is continuous and can be filtered.
 */
export const BAKE_FRAGMENT = /* glsl */ `
precision highp float;
${GUIDE}
uniform vec4 uRect; uniform int uCount; uniform int uPair;
varying vec2 vUv;
vec2 field(int k, vec2 p){
  if(k>=uCount) return vec2(0., 1e4);
  float bd=1e9, bu=0., bvn=0.;
  int n=int(uSamples);
  for(int i=0;i<63;i++){
    if(i>=n-1) break;
    vec4 a=texelFetch(uPath,ivec2(i,k),0), b=texelFetch(uPath,ivec2(i+1,k),0);
    vec2 ab=b.xy-a.xy; float l2=max(dot(ab,ab),1e-6); float tt=dot(p-a.xy,ab)/l2;
    // past the two ends the field continues straight on, so u keeps growing (the ends fade by u)
    float tc=clamp(tt,0.,1.); if(i==0) tc=min(tt,1.); if(i==n-2) tc=max(tt,0.);
    vec2 q=a.xy+ab*tc; float d=length(p-q);
    if(d<bd){ bd=d; float sg=sign(ab.x*(p.y-a.y)-ab.y*(p.x-a.x)+1e-6); bu=mix(a.z,b.z,tc); bvn=sg*d/mix(a.w,b.w,clamp(tc,0.,1.)); }
  }
  return vec2(bu, clamp(bvn,-60.,60.));
}
void main(){
  vec2 p = uRect.xy + vec2(vUv.x, 1.0 - vUv.y) * uRect.zw;
  gl_FragColor = vec4(field(uPair*2,p), field(uPair*2+1,p));
}
`;

/** Content rectangle (design px) and how much each layer keeps inside it. */
const READABILITY = /* glsl */ `
uniform vec4 uPanel; uniform float uPanelKeep, uPanelFall;
float keepAt(vec2 p){ if(uPanel.z<=0.) return 1.;
  vec2 c=uPanel.xy+uPanel.zw*0.5; vec2 d=abs(p-c)-uPanel.zw*0.5; float sd=length(max(d,0.))+min(max(d.x,d.y),0.);
  return mix(uPanelKeep, 1., smoothstep(0., uPanelFall, sd)); }
`;

/**
 * Clouds. Each texel looks up its nearest guides and draws each guide's cloud from (u along, vn across). uNear = 0 draws the far layer
 * (broad, soft, slower: the dark body of the nebula), 1 the near layer (fibrous, faster). Every guide's strand sways and curls slowly
 * (incommensurate periods, so nothing visibly loops); its fibres run along the flow in long fine striations; fine sub-filaments wander
 * across each other (they part and merge); plasma threads ride its core; knots pulse. Interiors stay dark and the edges luminous (Arrival's
 * cloud chains: bright fibres over a dim billowing body). Colour comes from the plasma ramp: brightness x the guide's heat.
 * Output: linear light (rgb), not yet mapped.
 */
export const CLOUD_FRAGMENT = /* glsl */ `
precision highp float;
${NOISE}
${GUIDE}
${PLASMA}
${READABILITY}
// 4C perf: the flow bake as one array texture (layer i = guides 2i and 2i+1), read in a loop (main below).
uniform sampler2DArray uFlow;
uniform int uGuides;
uniform vec4 uRect, uArea; uniform float uTime, uNear, uGain;
varying vec2 vUv;
float hh(float x){ return fract(sin(x*78.233)*43758.5453); }
vec3 cloud(vec2 f, int k){
  if(abs(f.y) > 4.5) return vec3(0.);
  vec4 K=lookAt(k,2), Ly=lookAt(k,3);
  float layer = uNear<0.5 ? Ly.y : Ly.z;
  if(layer<=0.) return vec3(0.);
  float fibre=lookAt(k,1).w, gold=lookAt(k,0).w;
  float L=K.w, u=f.x, vn=f.y, fk=float(k);
  float t=uTime;
  // different flow at different depths: the far layer drifts slower
  float speed=K.y*(uNear<0.5 ? 0.6 : 1.2);
  float uu=u-speed*t; float cu=uu*0.0072;
  // slow sway and breathing of the whole strand
  vn+=0.32*sin(t*0.037+u*0.0045+fk*1.7)+0.22*sin(t*0.0231-u*0.0071+fk*4.1);
  float breathe=1.+0.10*sin(t*0.05+fk*2.3); vn/=breathe;
  float eg=fbm(vec2(cu*1.6+fk*5.1, vn*0.6+t*0.004))-0.5;
  float curl=nz(vec2(cu*0.9+fk*2.9, t*0.011+fk))-0.5;
  float vne=vn+eg*1.1+curl*1.2*sin(cu*3.0+fk);
  float a=abs(vne);
  float end=smoothstep(0.,50.,u)*(1.-smoothstep(L-60.,L,u));
  float w1=fbm(vec2(cu*0.8+fk*3.1, vn*0.5-t*0.006));
  float cv=vn*(3.8+0.4*mod(fk,7.))+5.0*(w1-0.5);
  float fib=fbm(vec2(cu*1.7+fk*7.3, cv));
  float gap=fbm(vec2(cu*0.9+11.*fk, vn*0.7+t*0.004));
  // hue and heat along the guide's own stops, the boundaries wandering with slow noise; the outer parts run cooler (lower on the ramp)
  float sc=u/L+0.3*(nz(vec2(cu*0.6+fk*9.1, vn*0.25-t*0.003))-0.5);
  float hue=guideHue(k,sc), heat=guideHeat(k,sc)*(1.-0.4*smoothstep(1.0,3.0,a));
  // luminous edges around a darker interior
  float rim=smoothstep(0.25,0.95,a)*(1.-smoothstep(1.3,2.3,a));
  float dens; float hot=0.;
  if(uNear < 0.5){
    float env=exp(-vne*vne*0.75);
    dens=env*mix(0.15,1.0,smoothstep(0.3,0.7,gap))*(0.3+0.7*smoothstep(0.25,0.8,fib))*(0.55+0.6*rim)*0.3;
  } else {
    float env=exp(-vne*vne*1.5);
    // filaments along the flow: long fine striations (about 150 px along, a few px across), never a cellular web
    float r=1.-abs(2.*nz(vec2(cu*0.9+fk*1.9-t*0.004, cv*1.9+4.))-1.);
    float r2=1.-abs(2.*nz(vec2(cu*1.8+fk*3.1-t*0.007, cv*3.7+9.))-1.);
    float strands=pow(r,10.0)+0.5*pow(r2,14.0);
    // sub-filaments: three fine threads whose paths across the strand wander at different rates, so they split, cross and merge
    float sub=0.;
    for(int j=0;j<3;j++){ if(fibre<=0.) break;
      float fj=float(j);
      float o=(fj-1.)*1.05+0.95*sin(uu*0.0105*(1.+0.37*fj)+fk*3.1+fj*2.1+t*0.017)+0.7*(nz(vec2(uu*0.0042+fj*7.3,fk+fj))-0.5);
      float wd=0.07+0.09*nz(vec2(uu*0.006+fj*3.7,fk*1.3));
      float dv=(vn-o)/wd;
      sub+=exp(-dv*dv)*(0.35+0.65*nz(vec2(uu*0.019+fj*5.1,fk*2.7)));
    }
    // plasma: hair-thin bright threads riding the strand's core
    float pl=pow(1.-abs(2.*nz(vec2(cu*2.2-t*0.02+fk, vne*2.3+fk*1.7))-1.),18.)*exp(-vne*vne*0.9);
    float body=smoothstep(0.42,0.85,fib)*0.3*(0.4+0.9*rim);
    dens=env*mix(0.06,1.0,smoothstep(0.38,0.66,gap))*(body+strands*0.85*mix(0.2,1.,fibre))+sub*exp(-vn*vn*0.25)*0.5*smoothstep(0.25,0.6,gap)*fibre;
    hot=pl;
  }
  float g=end*K.x*layer;
  dens*=g;
  // knots: they pulse, each on its own rhythm, and burn up the ramp (gold-white in the fire, pink-white in the magenta)
  float kc=floor(cu*3.1+fk*2.7);
  float kn=smoothstep(0.66,0.86,nz(vec2(cu*3.1+fk*2.7,vn*1.3+3.)))*K.z*exp(-vne*vne*2.0);
  kn*=0.55+0.45*sin(t*(0.6+0.9*hh(kc+fk*13.))+hh(kc*3.+fk)*6.28);
  float I=dens*(1.+kn*(uNear>0.5?2.0:0.6))+hot*0.3*g;
  float x=(I*(uNear>0.5?2.4:4.0)+kn*1.4*uNear+hot*1.2)*heat;
  return plasma(hue, x, gold)*I;
}
void main(){
  vec2 p = uRect.xy + vec2(vUv.x, 1.0 - vUv.y) * uRect.zw;
  vec2 a=(p-uArea.xy)/uArea.zw; a.y=1.-a.y;
  vec3 c=vec3(0.);
  // 4C perf: one runtime loop over the guides, so cloud() is compiled once instead of once per guide (24 copies took Direct3D's shader
  // compiler about 25 s). The bound is a uniform (uGuides = 2 x FLOW_TARGETS), so no compiler can unroll it. Same reads and the same sums
  // as before: the pair's flow texel once per pair (explicit level 0: the bake has no mipmaps, so this is the texel texture2D read), each
  // guide of the pair, and c += (first + second) in pair order.
  vec4 f=vec4(0.); vec3 first=vec3(0.);
  for(int k=0;k<uGuides;k++){
    bool second=(k&1)==1;
    if(!second) f=textureLod(uFlow,vec3(a,float(k>>1)),0.);
    vec3 v=cloud(second ? f.zw : f.xy, k);
    if(second) c+=first+v; else first=v;
  }
  c*=uGain*keepAt(p);
  gl_FragColor=vec4(c,1.);
}
`;

/** How many luminous knots the strands know of (nebulaGuides.ts KNOTS). */
export const KNOT_N = KNOTS.length;

/**
 * Strands (refinement 2, after Arrival's plasma strands): thin ribbons laid along the guides in bundles, drawn additively into the light
 * target. Neighbouring strands share their meander (it depends on their offset across the bundle, not on their seed), so a bundle braids,
 * pinches and splits as one; a few peel away from it and taper off (branches); many live for a while, fade and come back elsewhere, so the
 * picture never repeats. Short curved spokes leave the knots. Light travels along each strand in pulses, clumps where the noise gathers it,
 * and a pulse runs out of every knot through the strands around it.
 * aRib: guide (or -1 - knot for a spoke), start and end fraction (spoke: angle, curl), offset across in px (spoke: length / radius).
 * aSeg: fraction along the strand, side (-1 or 1), seed, width px. aMode: shape (0 both ends taper, 1 grows, 2 fades, 3 full), brightness,
 * life period s (0 = always), duty.
 */
export const STRAND_VERTEX = /* glsl */ `
${NOISE}
${GUIDE}
attribute vec4 aRib, aSeg, aMode;
uniform vec4 uRect; uniform float uTime, uMinW;
uniform vec4 uKnot[${KNOT_N}];
varying float vV, vS, vI, vSeed, vH, vHeat, vGold; varying vec2 vRef;
const float PI=3.14159265;
void main(){
  float q=aSeg.x, side=aSeg.y, seed=aSeg.z;
  int mode=int(aMode.x+0.5);
  float per=aMode.z; float alive=1.;
  if(per>0.){ float x=uTime/per+fract(seed*0.731); float cyc=floor(x); float fr=x-cyc;
    alive=smoothstep(0.,0.16,fr)*(1.-smoothstep(aMode.w-0.16,aMode.w,fr)); seed+=cyc*7.13; }
  float sh= mode==0 ? sin(PI*q) : mode==1 ? pow(q,1.3)*(1.-0.35*q) : mode==2 ? pow(1.-q,1.3) : 1.;
  vec2 P, N; float s=q, wk=1.; float I=aMode.y*alive;
  if(aRib.x<-0.5){
    vec4 Kn=uKnot[int(-aRib.x-0.5)];
    float len=Kn.z*aRib.w;
    float an=aRib.y+aRib.z*q+0.12*sin(uTime*0.3+seed);
    vec2 dir=vec2(cos(an),sin(an));
    P=Kn.xy+dir*len*q;
    vec2 tg=normalize(dir*len+vec2(-dir.y,dir.x)*aRib.z*len*q+1e-4); N=vec2(-tg.y,tg.x);
    vH=Kn.w; vHeat=1.5; vGold=step(0.5,fract(seed*0.37));
    wk=1.-0.55*q; I*=1.-0.6*q;
  } else {
    int k=int(aRib.x+0.5); float fk=float(k);
    s=mix(aRib.y,aRib.z,q);
    vec4 g=guideAt(k,s); vec2 tg=guideTangent(k,s); N=vec2(-tg.y,tg.x);
    float sp=0.6+0.8*fract(seed*0.33);
    float lat=aRib.w;
    float breathe=1.+0.14*sin(uTime*0.31+seed);
    float mea=(noise3(vec3(s*2.3+fk*3.7, lat*0.03, uTime*0.05*sp))-0.5)*2.;
    float pinch=0.5+0.85*noise3(vec3(s*1.9+fk*1.7+0.5, 0.31+0.002*seed, uTime*0.025));
    float off=(lat*pinch+mea*(0.42*abs(lat)+6.))*sh*breathe;
    float wob=1.+3.4*fract(seed*0.57);
    off+=(noise3(vec3(s*7.5*(0.6+0.4*fract(seed*0.29)), seed*0.13, uTime*0.11*sp))-0.5)*2.*wob*0.8*sin(PI*q);
    P=g.xy+N*off;
    vH=guideHue(k,s)+(fract(seed*0.91)-0.5)*0.14; vHeat=guideHeat(k,s); vGold=step(1.-lookAt(k,0).w, fract(seed*0.371));
    I*=lookAt(k,2).x*smoothstep(0.,0.03,s)*(1.-smoothstep(0.97,1.,s));
  }
  float tp=pow(max(sin(PI*q),0.),0.7);
  float wd=aSeg.w*wk*tp*(1.+0.22*sin(18.85*s+seed+uTime*0.4));
  float wdEff=max(wd,uMinW*tp); float widen=wd/max(wdEff,1e-4);
  vec2 pos=P+N*side*0.5*wdEff;
  vec2 uv=(pos-uRect.xy)/uRect.zw;
  gl_Position=vec4(uv.x*2.-1., 1.-uv.y*2., 0., 1.);
  vV=side; vS=s; vSeed=seed; vRef=pos; vI=I*(0.35+0.65*tp)*widen;
}
`;
export const STRAND_FRAGMENT = /* glsl */ `
${NOISE}
${PLASMA}
uniform float uTime, uGain, uProfK, uPulseK, uHeatK;
uniform vec4 uKnot[${KNOT_N}]; uniform vec4 uKnotP[${KNOT_N}];
varying float vV, vS, vI, vSeed, vH, vHeat, vGold; varying vec2 vRef;
void main(){
  float prof=exp(-vV*vV*uProfK);
  float k1=2.2+1.3*fract(vSeed*0.137), k2=3.9+2.1*fract(vSeed*0.291), sp1=0.16+0.12*fract(vSeed*0.419), sp2=0.1+0.1*fract(vSeed*0.571);
  // light running along the strand, two trains at different speeds and directions
  float p1=pow(0.5+0.5*cos(6.2832*(vS*k1-uTime*sp1+fract(vSeed*0.77))),3.0);
  float p2=pow(0.5+0.5*cos(6.2832*(vS*k2+uTime*sp2*0.7+fract(vSeed*0.33))),4.0);
  float flick=0.9+0.1*sin(uTime*1.9+vS*13.+vSeed);
  // the energy gathers in clumps that drift slowly
  float cl=0.06+4.4*pow(fbm(vRef*0.019+vec2(0.,uTime*0.006)),3.0); cl*=0.55+0.9*pow(nz(vRef*0.075+vec2(5.,-uTime*0.01)),1.4);
  float I=vI*(0.42+0.95*p1+0.5*p2)*flick*cl;
  // pulses leaving the luminous knots and travelling outward through the strands around them
  float pk=0.;
  for(int k=0;k<${KNOT_N};k++){ vec4 Kn=uKnot[k], Kp=uKnotP[k]; float d=length(vRef-Kn.xy); if(d>Kp.z) continue;
    float fr=fract(uTime/Kp.x+Kp.y); pk+=exp(-pow((d-fr*Kp.z)/22.,2.))*(1.-fr)*(1.-fr); }
  I*=1.+uPulseK*pk;
  gl_FragColor=vec4(plasma(vH, I*vHeat*uHeatK, vGold)*I*prof*uGain,1.);
}
`;

/** Luminous knots: a small glow each (instanced), its light structured by slow angular noise and flickering on its own rhythm. */
export const KNOT_VERTEX = /* glsl */ `
attribute vec4 iK;   // x, y, radius, brightness
attribute vec2 iH;   // hue, seed
uniform vec4 uRect; uniform float uTime;
varying vec2 vQ; varying float vB, vHue, vSeed;
void main(){
  vQ=position.xy; vec2 p=iK.xy+position.xy*iK.z*2.2;
  vec2 uv=(p-uRect.xy)/uRect.zw; gl_Position=vec4(uv.x*2.-1., 1.-uv.y*2., 0., 1.);
  vB=iK.w*(0.8+0.2*sin(uTime*(0.9+0.35*mod(iK.x,3.))+iK.x)); vHue=iH.x; vSeed=iH.y;
}
`;
export const KNOT_FRAGMENT = /* glsl */ `
${NOISE}
${PLASMA}
uniform float uTime, uGain;
varying vec2 vQ; varying float vB, vHue, vSeed;
void main(){
  float r=length(vQ); float an=atan(vQ.y,vQ.x);
  float st=0.55+0.45*fbm(vec2(an*2.2+uTime*0.04+vSeed, r*1.5));
  float g=exp(-r*r*5.1)*st*(1.-smoothstep(0.85,1.,r));
  float I=g*vB;
  gl_FragColor=vec4(plasma(vHue, 1.2+5.0*I, 0.6)*I*uGain,1.);
}
`;

/**
 * Embers: sparks that flow along the guides, rise and fade (2 to 6 s lives, 20 to 60 px of rise). They are born hot (amber, gold, hot pink)
 * and cool as they rise (scarlet, crimson, wine).
 */
export const EMBER_VERTEX = /* glsl */ `
${GUIDE}
${PLASMA}
attribute vec4 aEmber;   // guide index, start fraction, offset across (half-widths), seed
uniform vec4 uRect; uniform float uTime, uTexPx, uSize;
varying vec3 vCol; varying float vA;
float h1(float x){ return fract(sin(x*91.345)*47453.5453); }
void main(){
  int k=int(aEmber.x+0.5);
  vec4 K=lookAt(k,2);
  float seed=aEmber.w;
  float life=2.+4.*h1(seed);
  float ph=uTime/life+seed*13.7; float cyc=floor(ph); ph=fract(ph);
  float s=fract(aEmber.y+h1(seed+cyc)*0.08+ph*K.y*3.0*life/max(K.w,1.));
  vec4 g=guideAt(k,s); vec2 tg=guideTangent(k,s); vec2 n=vec2(-tg.y,tg.x);
  float off=aEmber.z*g.w*1.25;
  float rise=(20.+40.*h1(seed+3.1))*ph;
  vec2 p=g.xy+n*off+vec2(sin(ph*6.28+seed*9.)*4., -rise);
  vec2 uv=(p-uRect.xy)/uRect.zw;
  gl_Position=vec4(uv.x*2.-1., 1.-uv.y*2., 0., 1.);
  float x=guideHeat(k,s)*(0.8+2.6*h1(seed+2.))*(1.-0.65*ph);
  vCol=plasma(guideHue(k,s), x, lookAt(k,0).w);
  vA=sin(3.14159*ph)*(0.35+0.65*h1(seed+5.))*K.x*max(lookAt(k,3).z,0.3);
  gl_PointSize=max(1.0, uSize*(0.6+0.9*h1(seed+7.))*uTexPx);
}
`;
export const EMBER_FRAGMENT = /* glsl */ `
varying vec3 vCol; varying float vA; uniform float uGain;
void main(){ vec2 d=gl_PointCoord-0.5; float r=dot(d,d)*4.; if(r>1.) discard; gl_FragColor=vec4(vCol*vA*(1.-r)*uGain,1.); }
`;

/** The portrait's glow in the light target: its colour inside the silhouette, softly, so the face lights the clouds around it. */
export const GLOW_FRAGMENT = /* glsl */ `
uniform sampler2D uColour, uData; uniform vec4 uRect; uniform vec2 uOrigin, uSize; uniform float uGain;
varying vec2 vUv;
void main(){
  vec2 p=uRect.xy+vec2(vUv.x,1.-vUv.y)*uRect.zw;
  vec2 q=(p-uOrigin)/uSize;
  if(q.x<0.||q.y<0.||q.x>1.||q.y>1.){ gl_FragColor=vec4(0.); return; }
  float border=min(min(smoothstep(0.,0.08,q.x),smoothstep(0.,0.08,1.-q.x)),smoothstep(0.,0.25,1.-q.y));
  float inner=texture2D(uData,q).r*border;
  vec3 c=texture2D(uColour,q).rgb;
  float edge=smoothstep(0.02,0.25,inner)*(1.-smoothstep(0.55,0.9,inner)*0.6);
  gl_FragColor=vec4(pow(c,vec3(2.2))*edge*uGain,1.);
}
`;

/** Down-up blur (the dual-filter pattern): four taps down, eight taps up, added level by level. */
export const DOWN_FRAGMENT = /* glsl */ `
uniform sampler2D uSrc; uniform vec2 uTexel; varying vec2 vUv;
void main(){ vec2 o=uTexel*0.5;
  vec3 c=texture2D(uSrc,vUv).rgb*4.+texture2D(uSrc,vUv-o).rgb+texture2D(uSrc,vUv+o).rgb+texture2D(uSrc,vUv+vec2(o.x,-o.y)).rgb+texture2D(uSrc,vUv-vec2(o.x,-o.y)).rgb;
  gl_FragColor=vec4(c/8.,1.); }
`;
export const UP_FRAGMENT = /* glsl */ `
uniform sampler2D uSrc, uAdd; uniform vec2 uTexel; uniform float uAddK; varying vec2 vUv;
void main(){ vec2 o=uTexel*0.5;
  vec3 c=texture2D(uSrc,vUv+vec2(-o.x*2.,0.)).rgb+texture2D(uSrc,vUv+vec2(-o.x,o.y)).rgb*2.+texture2D(uSrc,vUv+vec2(0.,o.y*2.)).rgb
    +texture2D(uSrc,vUv+vec2(o.x,o.y)).rgb*2.+texture2D(uSrc,vUv+vec2(o.x*2.,0.)).rgb+texture2D(uSrc,vUv+vec2(o.x,-o.y)).rgb*2.
    +texture2D(uSrc,vUv+vec2(0.,-o.y*2.)).rgb+texture2D(uSrc,vUv+vec2(-o.x,-o.y)).rgb*2.;
  gl_FragColor=vec4(c/12.+texture2D(uAdd,vUv).rgb*uAddK,1.); }
`;

/** How many recent cursor places the wake keeps (Nebula.tsx). */
export const WAKE = 10;

/** Plain quad in the 3D scene: the vertex shader of the layers shown in world space. */
export const QUAD_VERTEX = /* glsl */ `
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }
`;

/**
 * Composite of one nebula layer, shown on a quad at the layer's depth and added to what is behind it. The near layer also carries the
 * light target (filaments, embers, portrait glow) and its bloom, and is held back inside the face so the face reads cleanly.
 * The soft shoulder on the brightest channel is the opening's (blackHole.ts): hot matter keeps its colour instead of clipping to white.
 */
export const COMPOSE_FRAGMENT = /* glsl */ `
uniform sampler2D uCloud, uLight, uBloom, uData;
uniform vec4 uRect; uniform vec2 uOrigin, uSize;
uniform float uNear, uOpacity, uExposure, uBloomK;
uniform float uHold;  // 0..1 the portrait formed: the hold-back follows it (4B-4), so the clouds are not cut out of an empty face
uniform float uLayerDepth;
uniform vec2 uWin;   // 4B-5: the layer's collapse window
// 4B-R2: the cursor's wake (Nebula.tsx): up to ${WAKE} recent places (x, y, strength, radius) in design px. Near each the matter swirls
// and is pushed aside, and brightens; nothing past 2.5 radii of any of them changes. uWakeK = (swirl px, push px, brighten, -).
uniform vec4 uWake[${WAKE}];
uniform vec4 uWakeK;
// Refinement 2: only the live places, newest first (uWakeN of them), and the box they can reach (x0, y0, x1, y1): outside it nothing is
// computed at all.
uniform int uWakeN;
uniform vec4 uWakeBox;
// Refinement 2: the planet (x, y, radius, design px): the nebula in front of its disc fades away, so the disc and its limb stay clear.
uniform vec3 uDisc;
// 4C: while About forms out of Arrival's matter: the transition clock (99 once formed), each place's forming time (s) and its flare.
uniform vec3 uReveal;
${FIELD_GLSL}
${READABILITY}
${DISSOLVE_GLSL}
${DRAWN_GLSL}
varying vec2 vUv;
vec2 wake(vec2 p, out float lift){
  vec2 d=vec2(0.); lift=0.;
  for(int i=0;i<${WAKE};i++){
    if(i>=uWakeN) break;
    vec4 c=uWake[i];
    vec2 q=p-c.xy; float r2=dot(q,q)/(c.w*c.w);
    if(r2>6.25) continue;
    float g=exp(-r2)*c.z;
    d+=(vec2(-q.y,q.x)*uWakeK.x+q*uWakeK.y)/c.w*g;
    lift+=g;
  }
  return d;
}
// Where the face held the light back, there is none to carry elsewhere (S5: asked for the place the light comes from).
float heldAt(vec2 p){
  vec2 q=(p-uOrigin)/uSize;
  if(q.x<=0.||q.y<=0.||q.x>=1.||q.y>=1.) return 1.;
  float border=min(min(smoothstep(0.,0.08,q.x),smoothstep(0.,0.08,1.-q.x)),smoothstep(0.,0.25,1.-q.y));
  return 1.-0.92*uHold*smoothstep(0.18,0.55,texture2D(uData,q).r*border);
}
void main(){
  vec2 p=uRect.xy+vec2(vUv.x,1.-vUv.y)*uRect.zw;
  // the matter here is what was a little upstream of the cursor's swirl (the layer itself never moves)
  vec2 uv=vUv; float lift=0.;
  if(uWakeN>0 && p.x>uWakeBox.x && p.y>uWakeBox.y && p.x<uWakeBox.z && p.y<uWakeBox.w){ vec2 d=wake(p,lift); uv-=vec2(d.x,-d.y)/uRect.zw; }
  // S5: while About falls together, the filaments turn about the centre and are drawn toward it
  vec2 from=p; float seen=1.;
  if(uCT>=0.){ from=drawnFrom(p,uRect,seen); vec2 d=from-p; uv+=vec2(d.x,-d.y)/uRect.zw; }
  vec3 light=texture2D(uCloud,uv).rgb;
  if(uNear>0.5){
    // filaments, embers and bloom, held back over the text as the clouds are
    light+=(texture2D(uLight,uv).rgb+texture2D(uBloom,uv).rgb*uBloomK)*(uCT<0. ? keepAt(p) : mix(min(keepAt(p),keepAt(from)),1.,smoothstep(4.,8.,uCT)));
    if(uCT>=0.) light*=mix(heldAt(from),1.,smoothstep(5.,7.5,uCT));
    vec2 q=(p-uOrigin)/uSize;
    if(q.x>0.&&q.y>0.&&q.x<1.&&q.y<1.){
      // the photo's own borders are not a silhouette: the hold-back fades out toward them, as the portrait's points do
      float border=min(min(smoothstep(0.,0.08,q.x),smoothstep(0.,0.08,1.-q.x)),smoothstep(0.,0.25,1.-q.y));
      float inner=texture2D(uData,q).r*border; light*=1.-0.92*uHold*(1.-smoothstep(6.,8.5,uCT))*smoothstep(0.18,0.55,inner); }
  }
  light*=1.+uWakeK.z*min(lift,1.5);
  // S5: the clouds come apart place by place: their faint veils first, the bright filaments last, thread by thread, while their light becomes
  // particles at this depth (collapse/matter.ts). What is drawn together near the centre shines brighter.
  if(uCT>=0.){
    float k=clamp((cloudBirth(vec3(p,uLayerDepth), uWin)-uCT)/CLOUD_FADE,0.,1.);
    float lum=max(light.r,max(light.g,light.b));
    light*=k*mix(smoothstep(0.,0.3,lum-0.4*(1.-k)),1.,k)*seen;
  }
  // 4C: the nebula forms place by place, grain by grain, where its matter arrives, a little hot as it gathers.
  if(uReveal.x<90.){
    float k=clamp((uReveal.x-(aboutForm(p)-uReveal.y))/uReveal.y,0.,1.);
    float grain=step(fHash(floor(p*0.7)),k*1.4);
    light*=smoothstep(0.,1.,k)*mix(grain,1.,k*k)*(1.+uReveal.z*sin(3.14159265*k)*vec3(1.,0.7,0.45));
  }
  // the planet's disc stays clear: the nebula in front of it fades to a trace inside the limb
  if(uDisc.z>0.){ float dd=length(p-uDisc.xy)-uDisc.z; light*=mix(0.06,1.,smoothstep(-6.,uDisc.z*0.07,dd)); }
  light*=uExposure;
  float peak=max(light.r,max(light.g,light.b));
  vec3 col=light*((1.-exp(-peak))/max(peak,1e-4));
  col=mix(col,vec3(1.,0.93,0.82),0.25*smoothstep(3.,8.,peak));
  col=pow(max(col,0.),vec3(1./2.2));
  gl_FragColor=vec4(col*uOpacity,1.);
}
`;



//hii