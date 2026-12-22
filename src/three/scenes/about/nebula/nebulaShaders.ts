/**
 * About's nebula shaders (blueprint section 4). The patterns follow Arrival's effects (noise lattice, flow bake, ribbons, down-up blur)
 * but these are About's own copies: Arrival's effects rig is not used or changed. All passes work in design pixels; `uRect` is the
 * design-pixel rectangle a pass covers (x, y, width, height), y running down.
 */
import { DISSOLVE_GLSL, SURFACE_EDGE_GLSL } from "../collapse/dissolve";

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
 * Clouds. Each texel looks up its two nearest guides and draws each guide's cloud from (u along, vn across): a ragged envelope,
 * fibres stretched along the flow and moving along it at the guide's speed, clumps and gaps, and white-hot knots in the fire.
 * uNear = 0 draws the far layer (broad, soft), 1 the near layer (thin, fibrous). Output: linear light (rgb), not yet mapped.
 */
export const CLOUD_FRAGMENT = /* glsl */ `
precision highp float;
${NOISE}
${GUIDE}
${READABILITY}
uniform sampler2D uFlow[7];
uniform vec4 uRect, uArea; uniform float uTime, uNear, uGain;
uniform vec4 uCur;
varying vec2 vUv;
vec3 cloud(vec2 f, int k){
  if(abs(f.y) > 4.5) return vec3(0.);
  vec4 A=texelFetch(uLook,ivec2(0,k),0), B=texelFetch(uLook,ivec2(1,k),0), K=texelFetch(uLook,ivec2(2,k),0);
  float L=K.w, u=f.x, vn=f.y, fk=float(k);
  float t=uTime;
  float uu=u-K.y*t; float cu=uu*0.0072;
  float breathe=1.+0.10*sin(t*0.05+fk*2.3); vn/=breathe;
  float eg=fbm(vec2(cu*1.6+fk*5.1, vn*0.6+t*0.004))-0.5;
  float vne=vn+eg*1.1;
  float end=smoothstep(0.,50.,u)*(1.-smoothstep(L-60.,L,u));
  float w1=fbm(vec2(cu*0.8+fk*3.1, vn*0.5-t*0.006));
  float cv=vn*(3.8+0.4*fk)+5.0*(w1-0.5);
  float fib=fbm(vec2(cu*1.7+fk*7.3, cv));
  float gap=fbm(vec2(cu*0.9+11.*fk, vn*0.7+t*0.004));
  float dens;
  if(uNear < 0.5){
    float env=exp(-vne*vne*0.85);
    dens=env*mix(0.15,1.0,smoothstep(0.3,0.7,gap))*(0.3+0.7*smoothstep(0.25,0.8,fib))*0.3;
  } else {
    float env=exp(-vne*vne*1.5);
    float r=1.-abs(2.*nz(vec2(cu*2.6+fk*1.9-t*0.01, cv*1.9+4.))-1.);
    float r2=1.-abs(2.*nz(vec2(cu*5.3+fk*3.1-t*0.016, cv*3.7+9.))-1.);
    float strands=pow(r,8.0)+0.6*pow(r2,10.0);
    dens=env*mix(0.08,1.0,smoothstep(0.38,0.66,gap))*(smoothstep(0.42,0.85,fib)*0.8+strands*0.9);
  }
  dens*=end*K.x;
  vec3 col=mix(A.rgb,B.rgb,clamp(u/L,0.,1.));
  // white-hot knots where the fire is densest
  float kn=smoothstep(0.66,0.86,nz(vec2(cu*3.1+fk*2.7,vn*1.3+3.)))*K.z*exp(-vne*vne*2.0);
  col=mix(col, vec3(1.0,0.82,0.52)*1.8, kn*uNear*0.7);
  return col*dens*(1.+kn*2.0*uNear);
}
void main(){
  vec2 p = uRect.xy + vec2(vUv.x, 1.0 - vUv.y) * uRect.zw;
  // fluid push around the cursor (radius about 120 px), off when uCur.z = 0
  vec2 dc=p-uCur.xy; float cw=uCur.z*exp(-dot(dc,dc)/(2.*120.*120.));
  vec2 pw=p+vec2(-dc.y,dc.x)*cw*0.12;
  vec2 a=(pw-uArea.xy)/uArea.zw; a.y=1.-a.y;
  vec3 c=vec3(0.);
  vec4 f;
  f=texture2D(uFlow[0],a); c+=cloud(f.xy,0)+cloud(f.zw,1);
  f=texture2D(uFlow[1],a); c+=cloud(f.xy,2)+cloud(f.zw,3);
  f=texture2D(uFlow[2],a); c+=cloud(f.xy,4)+cloud(f.zw,5);
  f=texture2D(uFlow[3],a); c+=cloud(f.xy,6)+cloud(f.zw,7);
  f=texture2D(uFlow[4],a); c+=cloud(f.xy,8)+cloud(f.zw,9);
  f=texture2D(uFlow[5],a); c+=cloud(f.xy,10)+cloud(f.zw,11);
  f=texture2D(uFlow[6],a); c+=cloud(f.xy,12)+cloud(f.zw,13);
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
  float off=aRib.w*g.w + amp*sin(6.2832*uTime/per + s*9.0 + aSeg.z*6.28) + 6.*sin(s*23.+aSeg.z*40.);
  vec2 p=g.xy+n*(off+aSeg.y*aSeg.w);
  vec2 uv=(p-uRect.xy)/uRect.zw;
  gl_Position=vec4(uv.x*2.-1., 1.-uv.y*2., 0., 1.);
  vec4 A=texelFetch(uLook,ivec2(0,k),0), B=texelFetch(uLook,ivec2(1,k),0);
  vCol=mix(A.rgb,B.rgb,s)*K.x;
  float taper=sin(3.14159*aSeg.x);
  float endFade=smoothstep(0.,0.04,s)*(1.-smoothstep(0.96,1.,s));
  // light runs along the filament at the guide's flow speed
  float run=0.6+0.4*sin(g.z*0.045-uTime*K.y*0.6+aSeg.z*17.);
  vA=taper*taper*endFade*run;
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
  vec4 A=texelFetch(uLook,ivec2(0,k),0), B=texelFetch(uLook,ivec2(1,k),0);
  vCol=mix(mix(A.rgb,B.rgb,s), vec3(1.,0.7,0.35), 0.35);
  vA=sin(3.14159*ph)*(0.35+0.65*h1(seed+5.))*K.x;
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
${DISSOLVE_GLSL}
${SURFACE_EDGE_GLSL}
varying vec2 vUv;
void main(){
  vec3 light=texture2D(uCloud,vUv).rgb;
  vec2 p=uRect.xy+vec2(vUv.x,1.-vUv.y)*uRect.zw;
  if(uNear>0.5){
    light+=texture2D(uLight,vUv).rgb+texture2D(uBloom,vUv).rgb*uBloomK;
    vec2 q=(p-uOrigin)/uSize;
    if(q.x>0.&&q.y>0.&&q.x<1.&&q.y<1.){
      // the photo's own borders are not a silhouette: the hold-back fades out toward them, as the portrait's points do
      float border=min(min(smoothstep(0.,0.08,q.x),smoothstep(0.,0.08,1.-q.x)),smoothstep(0.,0.25,1.-q.y));
      float inner=texture2D(uData,q).r*border; light*=1.-0.92*uHold*smoothstep(0.18,0.55,inner); }
  }
  // 4B-5: the clouds go patch by patch (their light becomes particles at this depth), each with an ember rim just before.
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
