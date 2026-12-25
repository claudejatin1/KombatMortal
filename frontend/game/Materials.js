// Shared shader customisation: height fog, skin, eyes, layered armour ("gear") and hair.
import * as THREE from '../vendor/three.module.min.js';

// ---- height fog + rim tint shared by every lit material -------------------------------------------------
export const fogUniforms = {
  uFogHeight: { value: new THREE.Vector4(0, 6, 1, 0) },     // base height, falloff height, strength near the ground, time
  uFogTint: { value: new THREE.Color(0, 0, 0) },            // in-scattering colour towards uFogDir
  uFogDir: { value: new THREE.Vector3(0, 0.2, -1).normalize() },
};
// colour grade shared by the post-processing pass and by direct-to-screen rendering (LOW preset)
export const gradeU = { uLift: { value: new THREE.Color(0, 0, 0) }, uGain: { value: new THREE.Color(1, 1, 1) }, uGrade: { value: new THREE.Vector4(1, 0.35, 1.05, 0) } };
/** lets a hand-written shader tone-map itself when there is no post-processing pass to do it */
export function finish(m) { m.fragmentShader = m.fragmentShader.replace(/\}\s*$/, '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'); Object.assign(m.uniforms, gradeU); return m; }
// soft frontal light that only touches fighters, so faces stay readable in dark arenas
export const stageLight = { uFill: { value: new THREE.Color(0.30, 0.30, 0.34) }, uFillDir: { value: new THREE.Vector3(0.3, 0.45, 0.85).normalize() } };
const C = THREE.ShaderChunk;
C.fog_pars_vertex = `#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogW;\n#endif`;
C.fog_vertex = `#ifdef USE_FOG\n vFogDepth = - mvPosition.z; vFogW = ( inverse( viewMatrix ) * mvPosition ).xyz;\n#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG
uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogW;
#ifdef FOG_EXP2
 uniform float fogDensity;
#else
 uniform float fogNear; uniform float fogFar;
#endif
uniform vec4 uFogHeight; uniform vec3 uFogTint; uniform vec3 uFogDir;
vec3 applyFog( vec3 c ) {
 #ifdef FOG_EXP2
  float f = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
 #else
  float f = smoothstep( fogNear, fogFar, vFogDepth );
 #endif
 float low = exp( - max( vFogW.y - uFogHeight.x, 0.0 ) / max( uFogHeight.y, 0.01 ) ) * uFogHeight.z;
 f = clamp( f + low * smoothstep( 4.0, 26.0, vFogDepth ), 0.0, 1.0 );
 vec3 v = normalize( vFogW - cameraPosition ), fc = fogColor;
 #ifdef TONE_MAPPING
  fc = mix( fc / 12.92, pow( ( fc + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, fc ) ); /* drawing straight to the screen, three.js supplies this colour already sRGB encoded */
 #endif
 return mix( c, fc + uFogTint * pow( max( dot( v, uFogDir ), 0.0 ), 6.0 ), f );
}
#endif`;
C.fog_fragment = '';
C.opaque_fragment = C.opaque_fragment + `\n#if defined( USE_FOG ) && ! defined( NO_FOG )\n gl_FragColor.rgb = applyFog( gl_FragColor.rgb );\n#endif\n`;
export function withFog(shader) { Object.assign(shader.uniforms, fogUniforms, gradeU); }
const stdCompile = THREE.Material.prototype.onBeforeCompile;
THREE.Material.prototype.onBeforeCompile = function (s, r) { withFog(s); stdCompile?.call(this, s, r); };

const rep = (src, a, b) => { if (!src.includes(a)) throw new Error('shader patch target missing: ' + a.slice(0, 60)); return src.replace(a, b); };

// Per-fighter effect uniforms (hit flash, dissolve, frost, burn) used by every material on a character.
export function fighterUniforms(glow = '#ffffff') {
  return {
    uGlow: { value: new THREE.Color(glow) }, uGlowPow: { value: 1 }, uFlash: { value: new THREE.Color(0, 0, 0) },
    uFx: { value: new THREE.Vector4(0, 0, 0, 0) },          // dissolve, freeze, burn, shadow-form
    uBody: { value: new THREE.Vector4(1, 1, 1, 1) }, uHair: { value: new THREE.Vector4(1, 1, 1, 1) },  // rgb multiplier, saturation
    uTime: { value: 0 }, uRim: { value: new THREE.Color(0.35, 0.42, 0.55) }, uRimPow: { value: 1 }, uWet: { value: 0 },
  };
}
const FX_PARS = `
uniform vec3 uFill; uniform vec3 uFillDir; uniform vec3 uGlow; uniform float uGlowPow; uniform vec3 uFlash; uniform vec4 uFx; uniform float uTime; uniform vec3 uRim; uniform float uRimPow; uniform float uWet; uniform vec4 uBody; uniform vec4 uHair;
varying vec3 vLocal;
vec3 dye( vec3 c, vec4 t ) { return mix( vec3( dot( c, vec3( 0.32, 0.54, 0.14 ) ) ), c, t.w ) * t.rgb; }
float hash3( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float vnoise( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
 return mix( mix( mix( hash3( i ), hash3( i + vec3( 1, 0, 0 ) ), f.x ), mix( hash3( i + vec3( 0, 1, 0 ) ), hash3( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
  mix( mix( hash3( i + vec3( 0, 0, 1 ) ), hash3( i + vec3( 1, 0, 1 ) ), f.x ), mix( hash3( i + vec3( 0, 1, 1 ) ), hash3( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
`;
// applied just before output: status effects + fresnel rim so silhouettes always read against dark arenas
const FX_APPLY = `
 { vec3 fxV = normalize( vViewPosition ); float fr = pow( 1.0 - saturate( dot( fxV, normal ) ), 3.0 );
 outgoingLight += diffuseColor.rgb * uFill * ( 0.30 + 0.70 * saturate( dot( normal, uFillDir ) * 0.65 + 0.35 ) ) * vTint.a;
 outgoingLight += uRim * uRimPow * fr * FX_RIM * smoothstep( -0.35, 0.6, normal.y + 0.25 * abs( normal.x ) ) * smoothstep( 0.12, 0.5, vTint.a );
 #ifdef FX_FULL
 if ( uFx.y > 0.0 ) { float ic = vnoise( vLocal * 14.0 ) * 0.6 + vnoise( vLocal * 43.0 ) * 0.4; float k = smoothstep( 1.0 - uFx.y, 1.15 - uFx.y, ic + 0.15 ); outgoingLight = mix( outgoingLight, vec3( 0.32, 0.58, 0.78 ) * ( 0.35 + dot( outgoingLight, vec3( 0.6 ) ) ) + vec3( 0.7, 0.9, 1.0 ) * fr * 1.6, k * 0.85 ); }
 if ( uFx.z > 0.0 ) { float bn = vnoise( vLocal * 11.0 + vec3( 0.0, - uTime * 2.4, 0.0 ) ) * vnoise( vLocal * 27.0 + vec3( 0.0, - uTime * 4.0, 0.0 ) ); outgoingLight += vec3( 3.2, 0.85, 0.12 ) * smoothstep( 0.22, 0.6, bn ) * uFx.z; }
 if ( uFx.w > 0.0 ) { outgoingLight = mix( outgoingLight, uGlow * ( 0.05 + 1.6 * fr ), uFx.w ); }
 if ( uFx.x > 0.0 ) { float dn = vnoise( vLocal * 9.0 ) * 0.65 + vnoise( vLocal * 31.0 ) * 0.35; float e = dn - uFx.x * 1.12 + 0.06; if ( e < 0.0 ) discard; outgoingLight += uGlow * 5.0 * smoothstep( 0.09, 0.0, e ); }
 #endif
 outgoingLight += uFlash; }
`;
function patchCommon(s, u, rim) {
  Object.assign(s.uniforms, fogUniforms, stageLight, gradeU, u);
  s.vertexShader = rep(s.vertexShader, '#include <common>', '#include <common>\nvarying vec3 vLocal;');
  s.vertexShader = rep(s.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\n vLocal = position;');
  s.fragmentShader = rep(s.fragmentShader, '#include <common>', `#include <common>\n#define FX_RIM ${rim.toFixed(2)}\n${FX_PARS}`);
  s.fragmentShader = rep(s.fragmentShader, '#include <opaque_fragment>', `${FX_APPLY}\n#include <opaque_fragment>`);
}
// vertex-baked ambient occlusion affects indirect light fully and direct light a little
const AO_APPLY = `
 float bakedAO = vTint.a; float aoI = bakedAO * bakedAO;
 reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion( aoI, material.diffuseContribution );
 reflectedLight.indirectSpecular *= computeSpecularOcclusion( saturate( dot( geometryNormal, geometryViewDir ) ), aoI, material.roughness );
 float aoD = mix( 1.0, bakedAO, 0.55 ) * smoothstep( 0.0, 0.26, bakedAO ); reflectedLight.directDiffuse *= aoD; reflectedLight.directSpecular = min( reflectedLight.directSpecular * aoD, vec3( 3.2 ) );
`;
const TINT_V = ['#include <common>', '#include <common>\nattribute vec4 tint; attribute vec4 gear; varying vec4 vTint; varying vec4 vGear;'];
const TINT_V2 = ['#include <begin_vertex>', '#include <begin_vertex>\n vTint = vec4( tint.rgb * tint.rgb, tint.a ); vGear = vec4( gear.x, gear.yzw / 255.0 );'];

export function skinMaterial({ map, normalMap, detail = true }, u, q = {}) {
  const m = new THREE.MeshPhysicalMaterial({ map, normalMap, roughness: 0.56, metalness: 0, specularIntensity: 0.55, envMapIntensity: 0.9 });
  if (normalMap) m.normalScale.set(0.9, 0.9);
  m.defines = { ...m.defines, ...(q.full === false ? {} : { FX_FULL: '' }) };
  m.onBeforeCompile = (s) => {
    s.vertexShader = rep(rep(s.vertexShader, ...TINT_V), ...TINT_V2);
    s.fragmentShader = rep(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec4 vTint; varying vec4 vGear;');
    patchCommon(s, u, 0.55);
    // subsurface-style wrap: red light bleeds past the terminator, green and blue fall off sooner
    s.fragmentShader = rep(s.fragmentShader, '#include <lights_physical_pars_fragment>', C.lights_physical_pars_fragment
      .replace('vec3 irradiance = dotNL * directLight.color;', `float rawNL = dot( geometryNormal, directLight.direction ); vec3 wrapW = vec3( 0.34, 0.13, 0.07 ); vec3 wrapNL = pow( saturate( ( vec3( rawNL ) + wrapW ) / ( 1.0 + wrapW ) ), vec3( 1.15 ) ); vec3 irradiance = dotNL * directLight.color;`)
      .replace('reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );', 'reflectedLight.directDiffuse += wrapNL * directLight.color * diffuseBRDF * ( 1.0 - F );'));
    s.fragmentShader = rep(s.fragmentShader, '#include <map_fragment>', `
      #ifdef USE_MAP
       vec4 skinT = texture2D( map, vMapUv ); diffuseColor.rgb *= skinT.rgb; float skinSpec = skinT.a;
      #else
       float skinSpec = 0.5; diffuseColor.rgb *= vTint.rgb;
      #endif
      diffuseColor.rgb = dye( diffuseColor.rgb, uBody );`);
    // alpha of the skin map: 0..0.5 = glow mask for tattoos/veins, 0.5..1 = oiliness
    s.fragmentShader = rep(s.fragmentShader, '#include <roughnessmap_fragment>', `float skinGlow = saturate( 1.0 - skinSpec * 2.0 ); float skinOil = saturate( skinSpec * 2.0 - 1.0 ); float roughnessFactor = mix( 0.72, 0.36, skinOil ) - uWet * 0.18;`);
    s.fragmentShader = rep(s.fragmentShader, '#include <emissivemap_fragment>', 'totalEmissiveRadiance += uGlow * skinGlow * uGlowPow * ( 1.6 + 0.5 * sin( uTime * 2.6 + vLocal.y * 7.0 ) );');
    s.fragmentShader = rep(s.fragmentShader, '#include <aomap_fragment>', AO_APPLY + ' reflectedLight.indirectDiffuse *= mix( vec3( 1.0 ), vec3( 1.12, 0.98, 0.94 ), 1.0 - bakedAO );');
  };
  m.customProgramCacheKey = () => 'skin' + (q.full === false ? 0 : 1);
  return m;
}

export function eyeMaterial(map, u) {
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.08, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.04, envMapIntensity: 1.1 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = rep(rep(s.vertexShader, ...TINT_V), ...TINT_V2);
    s.fragmentShader = rep(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec4 vTint; varying vec4 vGear;');
    patchCommon(s, u, 0);
    s.fragmentShader = rep(s.fragmentShader, '#include <map_fragment>', 'vec4 eyeT = texture2D( map, vMapUv ); diffuseColor.rgb *= eyeT.rgb;');
    s.fragmentShader = rep(s.fragmentShader, '#include <emissivemap_fragment>', 'totalEmissiveRadiance += uGlow * ( 1.0 - eyeT.a ) * uGlowPow * ( 0.4 + eyeT.rgb * 3.0 );');
    s.fragmentShader = rep(s.fragmentShader, '#include <aomap_fragment>', AO_APPLY);
  };
  m.customProgramCacheKey = () => 'eye';
  return m;
}

// Armour, cloth, leather, metal... every vertex picks a layer from a shared texture array, so a whole outfit is one draw call.
export function gearMaterial(lib, u, q = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide, envMapIntensity: q.env ?? 1.15 });
  m.defines = { ...m.defines, USE_UV: '', ...(q.full === false ? {} : { FX_FULL: '' }) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { libA: { value: lib.a }, libB: { value: lib.b }, uGearTint: q.tint || { value: new THREE.Vector4(1, 1, 1, 1) } });
    s.vertexShader = rep(rep(s.vertexShader, ...TINT_V), ...TINT_V2);
    s.fragmentShader = rep(s.fragmentShader, '#include <common>', `#include <common>
      precision highp sampler2DArray; uniform sampler2DArray libA; uniform sampler2DArray libB; uniform vec4 uGearTint; varying vec4 vTint; varying vec4 vGear;
      mat3 gearFrame( vec3 p, vec3 n, vec2 uv ) { vec3 q0 = dFdx( p ), q1 = dFdy( p ); vec2 s0 = dFdx( uv ), s1 = dFdy( uv ); vec3 a = cross( q1, n ), b = cross( n, q0 ); vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max( dot( T, T ), dot( B, B ) ); float k = d == 0.0 ? 0.0 : inversesqrt( d ); return mat3( T * k, B * k, n ); }`);
    patchCommon(s, u, 0.8);
    s.fragmentShader = rep(s.fragmentShader, '#include <map_fragment>', `
      float layer = floor( vGear.x + 0.5 ); vec4 ga = texture( libA, vec3( vUv, layer ) ); vec4 gb = texture( libB, vec3( vUv, layer ) );
      vec3 gearTint = mix( vec3( dot( vTint.rgb, vec3( 0.35, 0.5, 0.15 ) ) ), vTint.rgb, uGearTint.w ) * uGearTint.rgb; diffuseColor.rgb *= gearTint * ga.rgb * ga.rgb * 2.0;`);
    s.fragmentShader = rep(s.fragmentShader, '#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( gb.b * vGear.z * 1.25 - uWet * 0.12, 0.17, 1.0 );');
    s.fragmentShader = rep(s.fragmentShader, '#include <metalnessmap_fragment>', 'float metalnessFactor = gb.a;');
    s.fragmentShader = rep(s.fragmentShader, '#include <normal_fragment_maps>', 'vec3 gn = vec3( gb.rg * 2.0 - 1.0, 0.0 ); gn.z = sqrt( max( 0.05, 1.0 - dot( gn.xy, gn.xy ) ) ); normal = normalize( gearFrame( - vViewPosition, normal, vUv ) * gn );');
    s.fragmentShader = rep(s.fragmentShader, '#include <emissivemap_fragment>', `float isGem = step( 18.5, layer ) * step( layer, 19.5 ); float gNV = saturate( dot( normal, normalize( vViewPosition ) ) ); totalEmissiveRadiance += mix( uGlow, uGlow * uGlow, 0.4 ) * vGear.y * ga.a * uGlowPow * ( 1.7 + 0.5 * sin( uTime * 2.6 + vLocal.y * 5.0 ) ) * mix( 1.0, 0.30 + 1.0 * gNV * gNV * gNV, isGem );`);
    s.fragmentShader = rep(s.fragmentShader, '#include <aomap_fragment>', AO_APPLY);
  };
  m.customProgramCacheKey = () => 'gear' + (q.full === false ? 0 : 1);
  return m;
}

export function hairMaterial(map, u, q = {}) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.42, envMapIntensity: 0.6 });
  if (q.a2c) m.alphaToCoverage = true;
  m.onBeforeCompile = (s) => {
    s.vertexShader = rep(rep(s.vertexShader, ...TINT_V), ...TINT_V2);
    s.fragmentShader = rep(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec4 vTint; varying vec4 vGear;');
    patchCommon(s, u, 0.5);
    s.fragmentShader = rep(s.fragmentShader, '#include <map_fragment>', 'vec4 hairT = texture2D( map, vMapUv ); diffuseColor.a = hairT.a; diffuseColor.rgb *= dye( vTint.rgb, uHair ) * ( 0.10 + 1.5 * hairT.r * hairT.r );');
    // two shifted anisotropic lobes along the strand (Kajiya-Kay style) instead of the isotropic highlight
    s.fragmentShader = rep(s.fragmentShader, '#include <lights_physical_pars_fragment>', C.lights_physical_pars_fragment
      .replace('reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;', `vec3 hT = normalize( hairTangent + geometryNormal * ( hairShift - 0.5 ) * 0.5 ); vec3 hH = normalize( directLight.direction + geometryViewDir ); float tH = dot( hT, hH ); float sT = sqrt( max( 0.0, 1.0 - tH * tH ) );
        reflectedLight.directSpecular += directLight.color * saturate( dotNL + 0.35 ) * ( pow( sT, 90.0 ) * 0.10 + pow( sT, 18.0 ) * material.diffuseColor * 0.55 ) * hairShift;`)
      .replace('vec3 clearcoatSpecularDirect', 'vec3 hairTangent = vec3( 0.0 ); float hairShift = 0.5;\nvec3 clearcoatSpecularDirect'));
    s.fragmentShader = rep(s.fragmentShader, '#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n { vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ); vec2 s0 = dFdx( vMapUv ), s1 = dFdy( vMapUv ); hairTangent = normalize( q0 * s1.x - q1 * s0.x + vec3( 1e-5 ) ); hairShift = hairT.g; }');
    s.fragmentShader = rep(s.fragmentShader, '#include <emissivemap_fragment>', 'totalEmissiveRadiance += uGlow * vGear.y * uGlowPow * 2.2 * hairT.r;');
    s.fragmentShader = rep(s.fragmentShader, '#include <aomap_fragment>', AO_APPLY);
  };
  m.customProgramCacheKey = () => 'hair';
  return m;
}

// ---- shared texture library --------------------------------------------------------------------------------
const loadImage = (url) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Could not load ' + url)); i.src = url; });
export async function loadGearLibrary(base, size = 512, anisotropy = 4) {
  const half = size <= 256, d = half ? base + 's/' : base; // half-size sheets for lower texture settings
  const [info, a, b, m] = await Promise.all([fetch(base + 'gear.json').then((r) => r.json()), loadImage(d + 'gear_albedo.webp'), loadImage(d + 'gear_surface.jpg'), loadImage(d + 'gear_mask.webp')]);
  const n = info.layers.length, S = half ? info.size / 2 : info.size, c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d', { willReadFrequently: true }), A = new Uint8Array(size * size * 4 * n), B = new Uint8Array(size * size * 4 * n), L = size * size * 4;
  x.imageSmoothingQuality = 'high';
  for (let i = 0; i < n; i++) {
    const cx = i % info.cols, cy = Math.floor(i / info.cols), tile = (img, s) => { x.drawImage(img, cx * s, cy * s, s, s, 0, 0, size, size); return x.getImageData(0, 0, size, size).data; };
    const da = tile(a, S).slice(), db = tile(b, S).slice(), dm = tile(m, S / 2);
    for (let k = 0; k < L; k += 4) { da[k + 3] = dm[k + 1]; db[k + 3] = dm[k]; }
    A.set(da, i * L); B.set(db, i * L);
  }
  const mk = (d) => { const t = new THREE.DataArrayTexture(d, size, size, n); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy; t.needsUpdate = true; return t; };
  return { a: mk(A), b: mk(B), layers: info.layers, size, dispose() { this.a.dispose(); this.b.dispose(); } };
}
export async function loadTexture(url, { srgb = false, anisotropy = 4, maxSize = 4096, flipY = false, repeat = false } = {}) {
  const img = await loadImage(url); let src = img;
  if (Math.max(img.width, img.height) > maxSize) { const k = maxSize / Math.max(img.width, img.height), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height); src = c; }
  const t = new THREE.Texture(src); t.flipY = flipY; t.premultiplyAlpha = false; t.anisotropy = anisotropy; if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}
