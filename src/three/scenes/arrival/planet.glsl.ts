/**
 * Planet backdrop shader: the approved Earth, atmosphere and sunrise, drawn for any rectangle of design pixels.
 * Ported from the approved ray-marched shader (final.frag + common.glsl). Only the coordinates (design pixels instead of the
 * 1376 x 768 framebuffer), the star switch, the 8-bit horizon haze and the right-edge extension of the traced decals differ.
 */
export const PLANET_VERT = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const PLANET_FRAG = /* glsl */ `
uniform sampler2D uDay, uNight, uPack, uNet;
uniform float uScale;
uniform vec4 uRect;                      // design-pixel rectangle being drawn: x, y, width, height
uniform float uStars;                    // 1 = stars drawn inside this pass, 0 = separate Stars layer
uniform float uHN[77];                   // horizon-haze noise lattice, ix -2..4 by iy 9..19
uniform mat3 uGeo, uGeoCloud, uGeo0;       // surface, cloud layer, rest orientation
const vec2 REF = vec2(1376.0, 768.0);
const vec2 C = vec2(1404.0, 1045.8);        // circle fitted to the reference rim
const float R = 875.4;
const vec2 SUN = vec2(865.0, 355.5);
const float PI = 3.14159265;

vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
vec2 sph(vec3 g){ return vec2(atan(g.x, g.z)/(2.0*PI) + 0.5, 0.5 - asin(clamp(g.y,-1.0,1.0))/PI); }

struct Coords { vec2 p, q; float r, dt, dn; };
Coords coords(){
  Coords c;
  c.p = vec2(uRect.x + gl_FragCoord.x/uScale, uRect.y + (uRect.w*uScale - gl_FragCoord.y)/uScale);   // design pixels, y down
  c.q = vec2(c.p.x - C.x, C.y - c.p.y) / R;
  c.r = length(c.q);
  vec2 qs = vec2(SUN.x - C.x, C.y - SUN.y);
  float a = atan(c.q.y,c.q.x) - atan(qs.y,qs.x);
  c.dt = a*R; c.dn = (c.r-1.0)*R;
  return c;
}

// ---- physical atmosphere (single scattering, ray marched)
const float H = 0.026;
const vec3  BR = vec3(3.0, 2.2, 7.5);
const float BM = 1.6;
vec2 dens(vec3 p){ float h = max(length(p)-1.0, 0.0); return vec2(exp(-h/0.0058), exp(-h/0.0028)); }
vec2 hitSphere(vec3 ro, vec3 rd, float rad){ float b=dot(ro,rd), c=dot(ro,ro)-rad*rad, d=b*b-c; if(d<0.0) return vec2(1e5,-1e5); d=sqrt(d); return vec2(-b-d,-b+d); }
vec3 scatter(vec2 q, vec3 L, out vec3 trans){
  vec3 ro = vec3(q, 3.0), rd = vec3(0.0,0.0,-1.0);
  trans = vec3(1.0);
  vec2 a = hitSphere(ro, rd, 1.0+H); if(a.x > a.y) return vec3(0.0);
  vec2 g = hitSphere(ro, rd, 1.0); if(g.x < g.y) a.y = g.x;
  const int N = 40; float ds = (a.y-a.x)/float(N);
  vec2 od = vec2(0.0); vec3 sumR = vec3(0.0), sumM = vec3(0.0);
  for(int i=0;i<N;i++){
    vec3 p = ro + rd*(a.x + (float(i)+0.5)*ds);
    vec2 d = dens(p)*ds; od += d;
    vec2 s = hitSphere(p, L, 1.0);
    float shadow = (s.x < s.y && s.y > 0.0) ? smoothstep(0.985, 1.0, length(p - L*dot(p,L))) : 1.0;
    vec2 t = hitSphere(p, L, 1.0+H); float dl = max(t.y,0.0)/8.0; vec2 odl = vec2(0.0);
    for(int j=0;j<8;j++) odl += dens(p + L*(float(j)+0.5)*dl)*dl;
    vec3 att = exp(-(BR*(od.x+odl.x)*0.55 + BM*(od.y+odl.y)));
    sumR += d.x*att*shadow; sumM += d.y*att*shadow;
  }
  trans = exp(-(BR*od.x*0.45 + BM*od.y*0.5));
  float mu = dot(rd, L), g2 = 0.6;
  float pr = 0.0597*(1.0+mu*mu);
  float pm = 0.0796*(1.0-g2*g2)/pow(1.0+g2*g2-2.0*g2*mu, 1.5);
  return (sumR*BR*pr + sumM*BM*pm) * 6.5;
}
vec3 sunDir(){ vec2 qs = vec2(SUN.x - C.x, C.y - SUN.y); return normalize(vec3(normalize(qs)*0.56, -0.83)); }

// detail copies of the cloud map: mirror in latitude so scaled lookups never smear at the edge
vec2 unwrap(vec2 d){ return vec2(d.x - floor(d.x + 0.5), d.y); }
vec4 tex(sampler2D t, vec2 uv){ return textureGrad(t, uv, unwrap(dFdx(uv)), unwrap(dFdy(uv))); }
float det(vec2 uv){ return textureGrad(uPack, vec2(uv.x, 1.0 - abs(fract(uv.y*0.5)*2.0 - 1.0)), unwrap(dFdx(uv)), unwrap(dFdy(uv))).b; }
// distortion-free detail: three planar lookups blended by direction (equirectangular copies pinch near the poles)
float tri(vec3 g, float m, vec2 off){
  vec3 w = pow(abs(g), vec3(4.0)); w /= (w.x+w.y+w.z);
  vec2 k = vec2(m/6.2832, m/3.1416);
  return w.x*det(g.yz*k + off) + w.y*det(g.zx*k + off*1.37 + 0.31) + w.z*det(g.xy*k + off*1.71 + 0.67);
}
vec3 clouds(vec3 n){      // x: total cover, y: traced heaps, z: traced limb streaks
  vec3 gc = uGeoCloud*n;
  vec3 nrc = transpose(uGeo0)*gc;                    // rest-pose position, so art direction turns with the clouds
  vec2 qr = nrc.xy; float rr = length(qr);
  vec2 pr = vec2(C.x + qr.x*R, C.y - qr.y*R);
  vec2 cuv = sph(gc) + vec2(0.013,0.004);
  float cA = textureGrad(uPack, cuv, unwrap(dFdx(cuv)), unwrap(dFdy(cuv))).b;
  float cB = tri(gc, 1.6, vec2(0.31,0.33));
  float cD = tri(gc, 6.0, vec2(0.05,0.12));
  float cE = tri(gc, 14.0, vec2(0.4,0.1));
  // storm bands streaking along the limb
  float bw = smoothstep(0.70, 0.86, rr);
  // compressed across the limb, stretched along it
  float th = atan(qr.y,qr.x);
  float cC = det(vec2(th*0.17 + (rr-0.62)*0.05, 0.585 + (rr-0.62)*1.05)) * bw;
  float band = max(max(cA*0.9, cB*0.6), cC*1.05) * (0.55 + 0.85*cD + 0.35*cE);
  float world = smoothstep(0.14, 0.92, band);
  // cloud placement traced from the reference, filled with real cloud-map detail
  vec2 cov = (nrc.z > 0.0 && pr.y < 768.0 && pr.x > 0.0 && pr.y > 0.0) ? textureLod(uNet, vec2(min(pr.x, 1375.5), pr.y)/REF, 0.0).gb : vec2(0.0);
  vec2 qs = vec2(SUN.x - C.x, C.y - SUN.y);
  float along = (atan(qr.y,qr.x) - atan(qs.y,qs.x))*R, deep = (1.0 - rr)*R;
  float h1 = det(vec2(along/1500.0 + 0.13, deep/900.0 + 0.30));
  float h2 = det(vec2(along/620.0 + cA*0.02, deep/430.0 + 0.62));
  float h3 = det(vec2(along/260.0, deep/190.0 + 0.11));
  float h4 = det(vec2(along/120.0 + 0.71, deep/95.0 + 0.83));
  float soft = tri(gc, 22.0, vec2(0.22,0.58));
  float heap = smoothstep(0.02, 1.30, cov.x*(0.38 + 0.62*h1 + 0.60*h2 + 0.30*h3) * (0.62 + 0.20*h4 + 0.35*h3 + 0.75*soft));
  float s1 = det(vec2(along/2600.0 + deep/9000.0, deep/430.0 + 0.57));
  float s2 = det(vec2(along/1100.0, deep/170.0 + 0.21));
  float s3 = det(vec2(along/950.0 + 0.37, deep/78.0 + 0.44));
  float streaks = smoothstep(0.05, 1.20, cov.y*(0.30 + 0.70*s1 + 0.85*s2 + 0.40*s3) * (0.58 + 0.50*s3 + 0.60*soft));
  return vec3(clamp(max(world*0.80, max(heap, streaks)), 0.0, 1.0), heap, streaks);
}

struct Surf { vec3 albedo; float cl, cls, lum, city, ndl, ndlS, net, heap, streak; };
Surf surfaceAt(Coords c){
  Surf s;
  vec3 n = vec3(c.q, sqrt(max(1.0-c.r*c.r,0.0)));
  vec3 geo = uGeo*n; vec2 uv = sph(geo);
  vec3 day = lin(textureGrad(uDay, uv, unwrap(dFdx(uv)), unwrap(dFdy(uv))).rgb);
  s.lum = dot(day, vec3(0.3,0.55,0.15));
  vec3 alb = mix(day, s.lum*vec3(1.55,0.66,1.30) + vec3(0.006,0.001,0.012), 0.72);
  s.albedo = alb;
  vec3 nr = transpose(uGeo0) * geo;
  vec3 cc = clouds(n); s.cl = cc.x; s.heap = cc.y; s.streak = cc.z;
  vec2 toSun = normalize(vec2(SUN.x - C.x, C.y - SUN.y)/R - c.q);
  s.cls = clouds(normalize(n + vec3(toSun*0.0070, 0.0))).x;          // cloud just sunward: shading and ground shadow
  float hx = tex(uPack, uv+vec2(1.0/4096.0,0.0)).r - tex(uPack, uv-vec2(1.0/4096.0,0.0)).r;
  float hy = tex(uPack, uv+vec2(0.0,1.0/2048.0)).r - tex(uPack, uv-vec2(0.0,1.0/2048.0)).r;
  vec3 L = sunDir();
  s.ndl = dot(normalize(n + vec3(-hx, hy, 0.0)*1.2), L);
  s.ndlS = dot(n, L);
  // real night lights
  float city = pow(tex(uNight, uv).r, 2.3), glow = 0.0;
  for(int k=0;k<12;k++){ float a = float(k)*0.5236; float rad = (k%2==0) ? 0.0022 : 0.0045;
    glow += pow(tex(uNight, uv + vec2(cos(a), sin(a)*2.0)*rad).r, 2.3); }
  city += glow/12.0*0.8;
  vec2 d2 = (vec2(C.x + nr.x*R, C.y - nr.y*R) - vec2(1215.0,340.0))/vec2(170.0,125.0);
  s.city = city * mix(0.22, 1.0, exp(-dot(d2,d2)));
  // authored city-light network (traced from the reference)
  vec2 nuv = vec2(C.x + nr.x*R, C.y - nr.y*R)/REF;
  float v = (nr.z > 0.0 && nuv.y < 1.0) ? textureLod(uNet, vec2(min(nuv.x, 0.99964), nuv.y), 0.0).r : 0.0;
  s.net = v*v*2.0;
  return s;
}

uniform vec3 uCs[9], uCc[9], uCn[9], uCh[9], uCo[9], uCo2[9], uCr[9], uCa[9], uA[5];
uniform vec3 uDeep;
uniform float uLs[9], uLc[9], uG[5], uS[10], uR0, uSunPos[2], uBand[2], uAlbMean;
uniform int uCity;                       // 0 none, 1 traced network, 2 real night lights
const float K[9] = float[9](-560.,-390.,-250.,-130.,-40.,50.,160.,300.,500.);
const vec3 LUM = vec3(0.3,0.55,0.15);

// ---- horizon haze (approved Round 6.3 "hGlow"), a screen blend over the 8-bit planet picture, defined for every design pixel
float ssm(float a, float b, float x){ float t = clamp((x-a)/(b-a), 0.0, 1.0); return t*t*(3.0-2.0*t); }
float hn(int ix, int iy){ return uHN[(clamp(ix,-2,4)+2)*11 + (clamp(iy,9,19)-9)]; }
float vnz(float x, float y){ float fx0 = floor(x), fy0 = floor(y); int ix = int(fx0), iy = int(fy0); float fx = x-fx0, fy = y-fy0; fx = fx*fx*(3.0-2.0*fx); fy = fy*fy*(3.0-2.0*fy);
  float a = hn(ix,iy), b = hn(ix+1,iy), c = hn(ix,iy+1), e = hn(ix+1,iy+1); return (a+(b-a)*fx)*(1.0-fy) + (c+(e-c)*fx)*fy; }
vec3 hglow(vec3 col, vec2 p){
  float gy = ssm(470.0,640.0,p.y)*(1.0 - ssm(640.0,760.0,p.y)*0.65);
  float gx = pow(1.0 - ssm(300.0,600.0,p.x), 1.2);
  float g = pow(gy, 1.4)*gx*(0.75 + 0.25*vnz(p.x*0.006, p.y*0.02))*0.9;
  if(g <= 0.0) return col;
  vec3 gc = mix(vec3(0.1,0.17,0.4), vec3(0.24,0.17,0.4), ssm(250.0,650.0,p.x))*g;
  return 1.0 - (1.0 - col)*(1.0 - gc);
}
vec3 aces(vec3 c){ return clamp((c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14), 0.0, 1.0); }
void main(){
  Coords c = coords();
  float t = clamp(c.dt, K[0], K[8]); int j = 0;
  for(int i=0;i<8;i++) if(t >= K[i]) j = i;
  float u = (t - K[j])/(K[j+1]-K[j]);
  #define AT(a) mix(a[j], a[j+1], u)
  vec3 trans; vec3 air = scatter(c.q, sunDir(), trans);
  Surf s = surfaceAt(c);
  float depth = max(-c.dn, 0.0) + 0.01, outd = max(c.dn, 0.0);
  // sunlit ground and cloud
  float Ls = exp(-pow(depth/AT(uLs), uG[0])), Lc = exp(-pow(depth/AT(uLc), 2.0));
  vec3 alb = pow(min(s.albedo/uAlbMean, vec3(1.9)), vec3(1.2)); float albl = dot(alb, LUM);
  float relief = clamp(1.0 + 1.2*(s.ndl - s.ndlS), 0.7, 1.3);
  vec3 surf = AT(uCs)*alb*relief*Ls*(1.0 - 0.55*s.cls);
  float k = 0.92*s.cl;
  float emboss = clamp(0.95 + 0.75*(s.cl - s.cls), 0.55, 1.5);
  vec3 inner = surf*(1.0-k) + AT(uCc)*Lc*emboss*k + mix(AT(uCn), uDeep, smoothstep(130.0, 320.0, depth))*(0.55 + 0.45*clamp(albl,0.0,1.8) + 0.8*s.cl) + AT(uCh)*exp(-depth/uG[1]);
  // traced cloud groups, coloured from samples of the reference, shaded by their own thickness
  float low = smoothstep(500.0, 560.0, c.p.y - 0.0*c.p.x);
  vec3 heapLit = mix(vec3(0.586,0.180,0.157), vec3(0.207,0.095,0.152), smoothstep(470.0, 560.0, c.p.y));
  vec3 heapShade = vec3(0.060,0.027,0.044);
  float lit3 = clamp(0.60 + 0.75*(s.cl - s.cls) + 0.55*(s.heap-0.5), 0.0, 1.10);
  inner = mix(inner, mix(heapShade, heapLit, lit3), s.heap*0.88);
  float up = smoothstep(-120.0, -330.0, c.dt);
  vec3 stLit = mix(vec3(1.224,0.207,0.239), vec3(0.504,0.202,0.799), up);
  stLit = mix(stLit, vec3(0.754,0.232,0.277), smoothstep(40.0, 190.0, c.dt));
  vec3 stShade = vec3(0.107,0.037,0.144);
  float lit4 = clamp(0.64 + 0.65*(s.cl - s.cls) + 0.50*(s.streak-0.5), 0.0, 1.10);
  inner = mix(inner, mix(stShade, stLit, lit4), s.streak*0.80*(1.0 - smoothstep(150.0, 230.0, depth)));
  // cooler blue-violet air toward the lower-left horizon
  float cool = smoothstep(150.0, 330.0, c.dt)*smoothstep(12.0, 70.0, depth);
  inner = mix(inner, inner*vec3(0.55,0.95,1.75) + vec3(0.004,0.006,0.030)*exp(-depth/190.0), cool);
  // night lights
  float night = smoothstep(35.0, 105.0, depth);
  if(uCity==1){
    float n = s.net;
    vec3 lights = vec3(1.0,0.27,0.035)*n*1.0 + vec3(1.0,0.60,0.20)*pow(max(n-0.50,0.0),2.0)*1.5;
    lights += vec3(1.0,0.30,0.05)*s.city*0.35;
    inner += lights*night*(1.0 - s.cl*0.30);
  } else if(uCity==2){
    inner += mix(vec3(1.0,0.22,0.03), vec3(1.0,0.58,0.20), smoothstep(0.45,1.3,s.city))*s.city*night*(1.0-s.cl*0.6)*6.0;
  }
  // space, stars, thin outer atmosphere
  float sx = clamp(c.p.x/900.0, 0.0, 1.0);
  vec3 outer = lin(vec3(0.043,0.031,0.078))*(0.55 + 0.45*sx*sx*(3.0-2.0*sx));
  vec2 cell = floor(c.p/3.0); float h = hash(cell);
  if(uStars > 0.5 && h > 0.9935){ float f = smoothstep(1.3,0.0,length(fract(c.p/3.0)-0.5)*3.0); outer += mix(vec3(0.7,0.75,1.0), vec3(1.0,0.82,0.7), hash(cell+7.0))*f*pow(hash(cell+3.0),3.0)*1.4; }
  outer += AT(uCo)*exp(-outd/uG[2]) + AT(uCo2)*exp(-outd/uG[3]);
  float cover = clamp(0.5 - c.dn*uScale, 0.0, 1.0);          // anti-aliased limb
  vec3 col = mix(outer, inner, cover) + AT(uCa)*air;
  col += AT(uCr)*exp(-(c.dn-uR0)*(c.dn-uR0)/(2.0*uG[4]*uG[4]));
  // broader violet body of the atmosphere along the upper rim
  col += vec3(0.09,0.030,0.30)*exp(-(c.dn+7.0)*(c.dn+7.0)/(2.0*10.0*10.0))*smoothstep(20.0,-260.0,c.dt);
  // sunrise
  float a = c.dt - uSunPos[0], b = c.dn - uSunPos[1];
  float core = exp(-(a*a/(2.0*uS[0]*uS[0]) + b*b/(2.0*uS[1]*uS[1])));
  float halo = exp(-1.35*sqrt(a*a/(uS[2]*uS[2]) + b*b/(uS[3]*uS[3]) + 1e-4));
  float fan  = exp(-1.5 *sqrt(a*a/(uS[4]*uS[4]) + b*b/(uS[5]*uS[5]) + 1e-4));
  float bloom = exp(-length(c.p - SUN)/uS[6]);
  float e = c.dt - uBand[0];
  float band = exp(-sqrt(e*e+25.0)/(e > 0.0 ? uS[7] : uS[8]) - sqrt((c.dn-uBand[1])*(c.dn-uBand[1])+4.0)/uS[9]);
  col += uA[0]*core + uA[1]*halo + uA[2]*fan + uA[3]*bloom + uA[4]*band;
  col = pow(max(aces(col), 1e-6), vec3(1.0/2.2)) + (hash(c.p*1.7)-0.5)/255.0;
  vec3 c8 = floor(clamp(col, 0.0, 1.0)*255.0 + 0.5)/255.0;     // the approved backdrop was an 8-bit picture
  gl_FragColor = vec4(hglow(c8, c.p), 1.0);
}

`;