import * as T from 'three';

/** A small texture-free concrete finish. The asphalt shader uses plan-view
 * projection, which makes tall side faces stretch into vertical streaks.
 * This finish samples three world dimensions and omits micrograin at LOD. */
export function createInfrastructureMaterial(){
 const wet={value:0};
 const material=new T.MeshStandardMaterial({
  vertexColors:true,roughness:.91,metalness:0,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-.18,polygonOffsetUnits:-1,
 });
 material.name='Cured concrete, cast steel and bearing seats';
 material.customProgramCacheKey=()=> 'blr-structure-3d-concrete-v1';
 material.onBeforeCompile=shader=>{
  shader.uniforms.blrStructureWet=wet;
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 blrStructureWorld;')
   .replace('#include <begin_vertex>','#include <begin_vertex>\nblrStructureWorld=(modelMatrix*vec4(transformed,1.0)).xyz;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
varying vec3 blrStructureWorld;
uniform float blrStructureWet;
float blrPore(vec3 cell) {
 return fract(sin(dot(mod(cell, 173.0), vec3(27.31, 79.31, 41.73)))*4371.735);
}`).replace('#include <color_fragment>',`#include <color_fragment>
vec3 sp=blrStructureWorld;
vec3 fp=fwidth(sp);
float microMask=1.0-smoothstep(.035,.18,length(fp));
float grain=blrPore(floor(sp*17.0))-.5;
float variation=0.035*sin(sp.x*.46+sp.z*.28+sin(sp.y*.70))*sin(sp.z*.63-sp.y*.51);
vec3 crossNormal=cross(dFdx(sp),dFdy(sp));
float wall=1.0-abs(crossNormal.y)/max(0.00001,length(crossNormal));
float runoff=max(0.0,sin(sp.x*1.29+sp.z*1.54+sin(sp.y*.25)));
float damp=blrStructureWet*(.09+.055*wall*runoff);
diffuseColor.rgb*=max(.75,1.0 + variation + grain*.082*microMask - damp);`);
 };
 return {material,setWet(amount:number){wet.value=T.MathUtils.clamp(amount,0,1);}};
}
