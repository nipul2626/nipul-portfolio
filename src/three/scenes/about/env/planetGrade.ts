import * as THREE from "three";
import { ABOUT_PLANET } from "@/config/about";

/**
 * The About grade of the planet's picture (the shadow side darkens, the orange limb strengthens, the sunrise core softens). S5: apart from
 * AboutPlanet.tsx, so the pieces the globe breaks into wear exactly the colours the globe had. q: the place on the globe (radii, y down).
 */
export const PLANET_GRADE_GLSL = /* glsl */ `
uniform float uGrade;
uniform vec3 uGradeK;  // shadow, limb, sunrise
vec3 planetGrade(vec3 c, vec2 q){
  const vec3 GLOBE=vec3(${ABOUT_PLANET.arrival.x.toFixed(3)}, ${ABOUT_PLANET.arrival.y.toFixed(3)}, ${ABOUT_PLANET.arrival.r.toFixed(3)});
  const vec2 SUN=vec2(865.0,355.5);
  float d=length(q);
  vec2 sd=normalize(vec2(SUN.x-GLOBE.x, GLOBE.y-SUN.y)); vec2 qn=vec2(q.x,-q.y)/max(d,1e-4);
  float lit=smoothstep(-0.1,0.75,dot(qn,sd));
  float interior=smoothstep(0.97,0.7,d);
  vec3 g=c*mix(1.,uGradeK.x,interior*(1.-lit));
  float limb=exp(-pow((d-1.)*GLOBE.z/26.,2.))*(0.35+0.65*lit);
  g+=g*vec3(1.0,0.55,0.25)*limb*(uGradeK.y-1.);
  float sun=exp(-length(GLOBE.xy+q*GLOBE.z-SUN)/110.);
  g=mix(g,g*uGradeK.z,sun);
  return mix(c,g,uGrade);
}
`;

/** Shared by the globe and its pieces (AboutPlanet.tsx writes uGrade). */
export const planetGradeUniforms = {
    uGrade: { value: 1 },
    uGradeK: { value: new THREE.Vector3(ABOUT_PLANET.grade.shadow, ABOUT_PLANET.grade.limb, ABOUT_PLANET.grade.sunrise) },
};
