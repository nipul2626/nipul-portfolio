/**
 * About's nebula shaders (blueprint section 4). The patterns follow Arrival's effects (noise lattice, flow bake, ribbons, down-up blur)
 * but these are About's own copies: Arrival's effects rig is not used or changed. All passes work in design pixels; `uRect` is the
 * design-pixel rectangle a pass covers (x, y, width, height), y running down.
 */
import { DISSOLVE_GLSL, SURFACE_EDGE_GLSL } from "../collapse/dissolve";
import { FLOW_TARGETS } from "./nebulaGuides";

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
// 4B-R2: a guide's look (nebulaGuides.ts LOOK_TEXELS): three colour stops, core (rgb) + emerald share, params, layers.
vec4 lookAt(int k, int i){ return texelFetch(uLook,ivec2(i,k),0); }
vec3 guideColour(int k, float s){ s=clamp(s,0.,1.); return s<0.5 ? mix(lookAt(k,0).rgb,lookAt(k,1).rgb,s*2.) : mix(lookAt(k,1).rgb,lookAt(k,2).rgb,s*2.-1.); }
const vec3 EMERALD_C=vec3(0.1,0.85,0.38);
vec2 guideTangent(int k, float s){ float e=1./(uSamples-1.); vec2 d=guideAt(k,s+e).xy-guideAt(k,s-e).xy; return normalize(d+vec2(1e-5,0.)); }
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
 * (broad, soft, slower), 1 the near layer (fibrous, faster). 4B-R2: every guide's strand sways and curls slowly (incommensurate periods, so
 * nothing visibly loops), splits into fine sub-filaments that wander across each other (they part and merge), carries plasma threads, and
 * burns in knots that pulse with their own white-hot (or, rarely, emerald) core. Colour wanders along the guide's own three stops.
 * Output: linear light (rgb), not yet mapped.
 */
export const CLOUD_FRAGMENT = /* glsl */ `
precision highp float;
${NOISE}
${GUIDE}
${READABILITY}
uniform sampler2D uFlow[${FLOW_TARGETS}];
uniform vec4 uRect, uArea; uniform float uTime, uNear, uGain;
varying vec2 vUv;
float hh(float x){ return fract(sin(x*78.233)*43758.5453); }
vec3 cloud(vec2 f, int k){
  if(abs(f.y) > 4.5) return vec3(0.);
  vec4 K=lookAt(k,4), Ly=lookAt(k,5);
  float layer = uNear<0.5 ? Ly.y : Ly.z;
  if(layer<=0.) return vec3(0.);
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
  float end=smoothstep(0.,50.,u)*(1.-smoothstep(L-60.,L,u));
  float w1=fbm(vec2(cu*0.8+fk*3.1, vn*0.5-t*0.006));
  float cv=vn*(3.8+0.4*mod(fk,7.))+5.0*(w1-0.5);   // across-frequency kept in the original range for every guide
  float fib=fbm(vec2(cu*1.7+fk*7.3, cv));
  float gap=fbm(vec2(cu*0.9+11.*fk, vn*0.7+t*0.004));
  // colour: along the guide's three stops, the boundaries wandering with slow noise; the outer parts lean to the deeper first stop
  float sc=u/L+0.3*(nz(vec2(cu*0.6+fk*9.1, vn*0.25-t*0.003))-0.5);
  vec3 col=guideColour(k, sc);
  col=mix(col, lookAt(k,0).rgb, smoothstep(1.2,3.2,abs(vne))*0.35);
  float dens; float hot=0.;
  if(uNear < 0.5){
    float env=exp(-vne*vne*0.75);
    dens=env*mix(0.18,1.0,smoothstep(0.3,0.7,gap))*(0.35+0.65*smoothstep(0.25,0.8,fib))*0.3;
  } else {
    float env=exp(-vne*vne*1.5);
    float r=1.-abs(2.*nz(vec2(cu*2.6+fk*1.9-t*0.01, cv*1.9+4.))-1.);
    float r2=1.-abs(2.*nz(vec2(cu*5.3+fk*3.1-t*0.016, cv*3.7+9.))-1.);
    float strands=pow(r,8.0)+0.6*pow(r2,10.0);
    // sub-filaments: three fine threads whose paths across the strand wander at different rates, so they split, cross and merge
    float sub=0.;
    for(int j=0;j<3;j++){ if(Ly.w<=0.) break;
      float fj=float(j);
      float o=(fj-1.)*1.05+0.95*sin(uu*0.0105*(1.+0.37*fj)+fk*3.1+fj*2.1+t*0.017)+0.7*(nz(vec2(uu*0.0042+fj*7.3,fk+fj))-0.5);
      float wd=0.07+0.09*nz(vec2(uu*0.006+fj*3.7,fk*1.3));
      float dv=(vn-o)/wd;
      sub+=exp(-dv*dv)*(0.35+0.65*nz(vec2(uu*0.019+fj*5.1,fk*2.7)));
    }
    // plasma: hair-thin bright threads riding the strand's core
    float pl=pow(1.-abs(2.*nz(vec2(cu*6.5-t*0.03+fk, vne*2.3+fk*1.7))-1.),16.)*exp(-vne*vne*0.9);
    dens=env*mix(0.08,1.0,smoothstep(0.38,0.66,gap))*(smoothstep(0.42,0.85,fib)*0.7+strands*0.8*mix(0.2,1.,Ly.w))+sub*exp(-vn*vn*0.25)*0.55*smoothstep(0.25,0.6,gap)*Ly.w;
    hot=pl*0.8;
  }
  dens*=end*K.x*layer;
  // knots: they pulse, each on its own rhythm; their core is the guide's white-hot colour or, rarely on teal, emerald
  float kc=floor(cu*3.1+fk*2.7);
  float kn=smoothstep(0.66,0.86,nz(vec2(cu*3.1+fk*2.7,vn*1.3+3.)))*K.z*exp(-vne*vne*2.0);
  kn*=0.55+0.45*sin(t*(0.6+0.9*hh(kc+fk*13.))+hh(kc*3.+fk)*6.28);
  vec4 C=lookAt(k,3);
  vec3 core=hh(kc*7.1+fk*31.)<C.w ? EMERALD_C : C.rgb;
  float burn=kn*(uNear>0.5?0.7:0.25)+hot*0.35;
  col=mix(col, core*1.8, clamp(burn,0.,1.));
  return col*dens*(1.+kn*2.0*uNear)+core*hot*end*K.x*layer*0.5;
}
void main(){
  vec2 p = uRect.xy + vec2(vUv.x, 1.0 - vUv.y) * uRect.zw;
  vec2 a=(p-uArea.xy)/uArea.zw; a.y=1.-a.y;
  vec3 c=vec3(0.);
  vec4 f;
${Array.from({ length: FLOW_TARGETS }, (_, i) => `  f=texture2D(uFlow[${i}],a); c+=cloud(f.xy,${2 * i})+cloud(f.zw,${2 * i + 1});`).join("\n")}
  c*=uGain*keepAt(p);
  gl_FragColor=vec4(c,1.);
}
`;

/** Ribbons: thin filaments along the guides, drawn additively into the light target. */
export const RIBBON_VERTEX = /* glsl */ `
${GUIDE}
attribute vec4 aRib;   // guide index, start fraction, end fraction, offset across (half-widths)
attribute vec4 aSeg;   // fraction along the ribbon, side (-1 or 1), seed, width px
uniform vec4 uRect; uniform float uTime;
varying vec3 vCol; varying float vSide, vA;
void main(){
  int k=int(aRib.x+0.5);
  vec4 K=texelFetch(uLook,ivec2(2,k),0);
  float s=aRib.y+aSeg.x*(aRib.z-aRib.y);
  vec4 g=guideAt(k,s); vec2 tg=guideTangent(k,s); vec2 n=vec2(-tg.y,tg.x);
  float per=11.+12.*fract(aSeg.z*7.13);
  float amp=3.+5.*fract(aSeg.z*3.71);
  // sway, plus a slow curl whose phase drifts (no two filaments of a guide keep step, so they part and cross)
  float off=aRib.w*g.w + amp*sin(6.2832*uTime/per + s*9.0 + aSeg.z*6.28) + 6.*sin(s*23.+aSeg.z*40.)
    + 9.*sin(s*13.+aSeg.z*17.+uTime*(0.05+0.04*fract(aSeg.z*9.7)));
  vec2 p=g.xy+n*(off+aSeg.y*aSeg.w);
  vec2 uv=(p-uRect.xy)/uRect.zw;
  gl_Position=vec4(uv.x*2.-1., 1.-uv.y*2., 0., 1.);
  vec4 C=lookAt(k,3);
  // colour along the guide's own stops; one filament in six burns toward its core colour
  vCol=guideColour(k, s+0.12*sin(s*7.+aSeg.z*20.))*K.x;
  vCol=mix(vCol, C.rgb*K.x, fract(aSeg.z*5.31)<0.16 ? 0.55 : 0.);
  float taper=sin(3.14159*aSeg.x);
  float endFade=smoothstep(0.,0.04,s)*(1.-smoothstep(0.96,1.,s));
  // light runs along the filament at the guide's flow speed, and bright grains travel along it
  float run=0.6+0.4*sin(g.z*0.045-uTime*K.y*0.6+aSeg.z*17.);
  float grain=pow(0.5+0.5*sin(g.z*0.021-uTime*K.y*2.6+aSeg.z*31.),28.)*1.6;
  // thick ribbons are soft and dim; fine filaments bright
  float thick=smoothstep(4.,10.,aSeg.w);
  vA=taper*taper*endFade*(run+grain*(1.-thick))*mix(1.,0.32,thick)*lookAt(k,5).z;
  vSide=aSeg.y;
}
`;
export const RIBBON_FRAGMENT = /* glsl */ `
varying vec3 vCol; varying float vSide, vA;
uniform float uGain;
void main(){ float a=exp(-vSide*vSide*2.2)*vA; gl_FragColor=vec4(vCol*a*uGain,1.); }
`;

/** Embers: points that flow along the guides, rise and fade (2 to 6 s lives, 20 to 60 px of rise). */
export const EMBER_VERTEX = /* glsl */ `
${GUIDE}
attribute vec4 aEmber;   // guide index, start fraction, offset across (half-widths), seed
uniform vec4 uRect; uniform float uTime, uTexPx, uSize;
varying vec3 vCol; varying float vA;
float h1(float x){ return fract(sin(x*91.345)*47453.5453); }
void main(){
  int k=int(aEmber.x+0.5);
  vec4 K=texelFetch(uLook,ivec2(2,k),0);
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
  vec4 C=lookAt(k,3);
  // embers glow toward their guide's core colour; on the teal connections a few burn emerald
  vCol=mix(guideColour(k,s), C.rgb, 0.4);
  if(h1(seed+9.3)<C.w*0.5) vCol=EMERALD_C;
  vA=sin(3.14159*ph)*(0.35+0.65*h1(seed+5.))*K.x*max(lookAt(k,5).z,0.3);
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
// and is pushed aside, and brightens; nothing past 2.5 radii of any of them changes. uWakeK = (swirl px, push px, brighten, on).
uniform vec4 uWake[${WAKE}];
uniform vec4 uWakeK;
${READABILITY}
${DISSOLVE_GLSL}
${SURFACE_EDGE_GLSL}
varying vec2 vUv;
vec2 wake(vec2 p, out float lift){
  vec2 d=vec2(0.); lift=0.;
  for(int i=0;i<${WAKE};i++){
    vec4 c=uWake[i];
    if(c.z<=0.) continue;
    vec2 q=p-c.xy; float r2=dot(q,q)/(c.w*c.w);
    if(r2>6.25) continue;
    float g=exp(-r2)*c.z;
    d+=(vec2(-q.y,q.x)*uWakeK.x+q*uWakeK.y)/c.w*g;
    lift+=g;
  }
  return d;
}
void main(){
  vec2 p=uRect.xy+vec2(vUv.x,1.-vUv.y)*uRect.zw;
  // the matter here is what was a little upstream of the cursor's swirl (the layer itself never moves)
  vec2 uv=vUv; float lift=0.;
  if(uWakeK.w>0.){ vec2 d=wake(p,lift); uv-=vec2(d.x,-d.y)/uRect.zw; }
  vec3 light=texture2D(uCloud,uv).rgb;
  if(uNear>0.5){
    // filaments, embers and bloom, held back over the text as the clouds are
    light+=(texture2D(uLight,uv).rgb+texture2D(uBloom,uv).rgb*uBloomK)*keepAt(p);
    vec2 q=(p-uOrigin)/uSize;
    if(q.x>0.&&q.y>0.&&q.x<1.&&q.y<1.){
      // the photo's own borders are not a silhouette: the hold-back fades out toward them, as the portrait's points do
      float border=min(min(smoothstep(0.,0.08,q.x),smoothstep(0.,0.08,1.-q.x)),smoothstep(0.,0.25,1.-q.y));
      float inner=texture2D(uData,q).r*border; light*=1.-0.92*uHold*smoothstep(0.18,0.55,inner); }
  }
  // 4B-5: the clouds go patch by patch (their light becomes particles at this depth), each with an ember rim just before.
  light*=1.+uWakeK.z*min(lift,1.5);
  vec2 ds=dissolveEdge(birthAt(vec3(p,uLayerDepth), uWin, outsideIn(p)));
  float lum=max(light.r,max(light.g,light.b));
  light=light*ds.x+EMBER*ds.y*ds.x*min(lum*3.,1.)*0.8;
  light*=uExposure;
  float peak=max(light.r,max(light.g,light.b));
  vec3 col=light*((1.-exp(-peak))/max(peak,1e-4));
  col=mix(col,vec3(1.),0.3*smoothstep(2.5,7.,peak));
  col=pow(max(col,0.),vec3(1./2.2));
  gl_FragColor=vec4(col*uOpacity,1.);
}
`;
