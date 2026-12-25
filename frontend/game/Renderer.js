// Rendering: internal resolution control, shadows, reflections and the HDR post-processing chain.
// Rendering resolution is independent of the CSS size: the canvas always fills the screen.
import * as THREE from '../vendor/three.module.min.js';
import { fogUniforms } from './Materials.js';

const TONE = `
uniform vec3 uLift, uGain; uniform vec4 uGrade; // exposure, contrast, saturation, warmth
vec3 aces( vec3 x ) { return clamp( ( x * ( 2.51 * x + 0.03 ) ) / ( x * ( 2.43 * x + 0.59 ) + 0.14 ), 0.0, 1.0 ); }
vec3 film( vec3 c ) { c *= uGrade.x; c *= vec3( 1.0 + uGrade.w, 1.0, 1.0 - uGrade.w ); float p = max( max( c.r, c.g ), max( c.b, 1e-4 ) ); vec3 a = aces( c ), h = c / p * aces( vec3( p ) ).x; a = mix( a, h, 0.42 );
 float l = dot( a, vec3( 0.2126, 0.7152, 0.0722 ) ); a = mix( vec3( l ), a, uGrade.z ); a = clamp( a, 0.0, 1.0 ); a = mix( a, a * a * ( 3.0 - 2.0 * a ), uGrade.y ); return clamp( a * uGain + uLift * ( 1.0 - a ), 0.0, 1.0 ); }
vec3 toSRGB( vec3 c ) { return mix( c * 12.92, 1.055 * pow( max( c, vec3( 0.0 ) ), vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) ); }
`;
const gradeU = { uLift: { value: new THREE.Color(0, 0, 0) }, uGain: { value: new THREE.Color(1, 1, 1) }, uGrade: { value: new THREE.Vector4(1, 0.35, 1.05, 0) } };
// direct-to-screen mode (no post) uses the same curve through three's custom tone-mapping hook
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/, TONE + '\nvec3 CustomToneMapping( vec3 color ) { return film( color * toneMappingExposure ); }');
const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const mat = (fs, uniforms, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...o });

export class Renderer {
  constructor(canvas, settings) {
    this.canvas = canvas; this.s = settings; this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.r.info.autoReset = false; this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.toneMapping = THREE.NoToneMapping; this.dyn = 1; this.size = new THREE.Vector2(); this.cssW = 1; this.cssH = 1;
    this.fsq = new THREE.Mesh(new THREE.BufferGeometry(), null); this.fsq.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3)); this.fsq.geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2)); this.fsq.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.fsq); this.qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    // everything the game may animate from outside
    this.fx = { aberration: 0, radial: 0, center: new THREE.Vector2(.5, .5), flash: new THREE.Color(0, 0, 0), fade: 0, vignette: .32, grain: .035, dof: 0, focus: 6, bloom: 1, desat: 0, speed: 0 };
    this.mDown = mat(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float thr; void main() { vec3 c = texture2D( t, vUv ).rgb * 0.25; for ( int i = 0; i < 4; i ++ ) { vec2 o = vec2( i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0 ); c += texture2D( t, vUv + o * px ).rgb * 0.125; c += texture2D( t, vUv + ( i == 0 ? vec2( 1.6, 0 ) : i == 1 ? vec2( -1.6, 0 ) : i == 2 ? vec2( 0, 1.6 ) : vec2( 0, -1.6 ) ) * px ).rgb * 0.0625; }
      c.r = c.r < 24.0 ? c.r : 0.0; c.g = c.g < 24.0 ? c.g : 0.0; c.b = c.b < 24.0 ? c.b : 0.0; if ( thr > 0.0 ) { float l = max( c.r, max( c.g, c.b ) ); c *= smoothstep( thr * 0.62, thr * 1.7, l ); } gl_FragColor = vec4( c, 1.0 ); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, thr: { value: 0 } });
    this.mUp = mat(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k; void main() { vec3 c = texture2D( t, vUv ).rgb * 4.0; c += ( texture2D( t, vUv + vec2( px.x, 0 ) ).rgb + texture2D( t, vUv - vec2( px.x, 0 ) ).rgb + texture2D( t, vUv + vec2( 0, px.y ) ).rgb + texture2D( t, vUv - vec2( 0, px.y ) ).rgb ) * 2.0; c += texture2D( t, vUv + px ).rgb + texture2D( t, vUv - px ).rgb + texture2D( t, vUv + vec2( px.x, -px.y ) ).rgb + texture2D( t, vUv + vec2( -px.x, px.y ) ).rgb; gl_FragColor = vec4( c / 16.0 * k, 1.0 ); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
    this.uF = { t: { value: null }, tB: { value: null }, tH: { value: null }, tD: { value: null }, uBloom: { value: 1 }, uTime: { value: 0 }, uAb: { value: 0 }, uRad: { value: 0 }, uC: { value: this.fx.center }, uFlash: { value: this.fx.flash }, uFade: { value: 0 }, uVig: { value: .3 }, uGrain: { value: .03 }, uDof: { value: new THREE.Vector4() }, uCam: { value: new THREE.Vector2() }, uDesat: { value: 0 }, uAsp: { value: 1 }, ...gradeU };
    this.mFinal = {}; this.mFxaa = mat(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; float L( vec3 c ) { return dot( c, vec3( 0.299, 0.587, 0.114 ) ); }
      void main() { vec3 m = texture2D( t, vUv ).rgb; float a = L( texture2D( t, vUv + vec2( -1, -1 ) * px ).rgb ), b = L( texture2D( t, vUv + vec2( 1, -1 ) * px ).rgb ), c = L( texture2D( t, vUv + vec2( -1, 1 ) * px ).rgb ), d = L( texture2D( t, vUv + vec2( 1, 1 ) * px ).rgb ), l = L( m ); float mn = min( l, min( min( a, b ), min( c, d ) ) ), mx = max( l, max( max( a, b ), max( c, d ) ) ); if ( mx - mn < max( 0.035, mx * 0.10 ) ) { gl_FragColor = vec4( m, 1.0 ); return; }
      vec2 dir = vec2( - ( ( a + b ) - ( c + d ) ), ( a + c ) - ( b + d ) ); float r = max( ( a + b + c + d ) * 0.03125, 0.0078125 ); float q = 1.0 / ( min( abs( dir.x ), abs( dir.y ) ) + r ); dir = clamp( dir * q, -8.0, 8.0 ) * px; vec3 A = 0.5 * ( texture2D( t, vUv + dir * ( 1.0 / 3.0 - 0.5 ) ).rgb + texture2D( t, vUv + dir * ( 2.0 / 3.0 - 0.5 ) ).rgb ), B = A * 0.5 + 0.25 * ( texture2D( t, vUv - dir * 0.5 ).rgb + texture2D( t, vUv + dir * 0.5 ).rgb ); float lb = L( B ); gl_FragColor = vec4( lb < mn || lb > mx ? A : B, 1.0 ); }`, { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.mirror = null; this.vcam = new THREE.PerspectiveCamera(); this.reflectU = { tMirror: { value: null }, uMirrorM: { value: new THREE.Matrix4() }, uMirror: { value: 0 } }; this.bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
    this.lost = false; canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.apply(); });
  }
  get gl() { return this.r.getContext(); }
  /** chosen resolution (e.g. 1080) x render scale x dynamic scale -> real drawing-buffer size, never above what the GPU allows */
  apply() {
    const v = this.s.v, h = Math.max(1, this.canvas.clientHeight || innerHeight), w = Math.max(1, this.canvas.clientWidth || innerWidth), max = this.r.capabilities.maxTextureSize; this.cssW = w; this.cssH = h;
    let pr = (v.resolution * v.scale * this.dyn) / Math.min(w, h); pr = Math.min(pr, max / Math.max(w, h), v.resolution >= 2160 ? 8 : 6); pr = Math.max(pr, 0.2); this.r.setPixelRatio(pr); this.r.setSize(w, h, false); this.r.getDrawingBufferSize(this.size); this.post = v.post;
    this.r.shadowMap.enabled = v.shadows > 0; this.build(); this.dirty = true;
  }
  setDynamic(d) { this.dyn = d; this.apply(); }
  build() {
    const { x: W, y: H } = this.size, v = this.s.v; this.free(); if (!this.post) { this.r.toneMapping = THREE.CustomToneMapping; } else {
      this.r.toneMapping = THREE.NoToneMapping; const samples = v.aa === 'msaa4' ? 4 : v.aa === 'msaa2' ? 2 : 0, half = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }; this.rt = new THREE.WebGLRenderTarget(W, H, { ...half, depthBuffer: true, samples: Math.min(samples, this.r.capabilities.maxSamples || 4) });
      if (this.post >= 2) { this.rt.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); this.rt.depthTexture.minFilter = this.rt.depthTexture.magFilter = THREE.NearestFilter; }
      this.lv = []; const n = this.post >= 2 ? 6 : 5; for (let i = 0; i < n; i++) this.lv.push(new THREE.WebGLRenderTarget(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1)), half)); this.thr = new THREE.WebGLRenderTarget(Math.max(2, W >> 2), Math.max(2, H >> 2), half); if (v.aa === 'fxaa') this.ldr = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    }
    if (v.reflections > 0) { const k = v.reflections > 1 ? .5 : .33; this.mirror = new THREE.WebGLRenderTarget(Math.max(2, Math.round(W * k)), Math.max(2, Math.round(H * k)), { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); this.reflectU.tMirror.value = this.mirror.texture; this.reflectU.uMirror.value = 1; } else { this.reflectU.uMirror.value = 0; }
  }
  free() { for (const k of ['rt', 'thr', 'ldr', 'mirror']) { this[k]?.depthTexture?.dispose(); this[k]?.dispose(); this[k] = null; } this.lv?.forEach((t) => t.dispose()); this.lv = null; }
  grade(g) { gradeU.uLift.value.set(g.lift || '#000000'); gradeU.uGain.value.set(g.gain || '#ffffff'); gradeU.uGrade.value.set(g.exposure ?? 1, g.contrast ?? .35, (g.saturation ?? 1.05), g.warmth ?? 0); }
  pass(m, target) { this.fsq.material = m; this.r.setRenderTarget(target); this.r.render(this.qs, this.qc); }
  final() { const k = this.post; if (this.mFinal[k]) return this.mFinal[k]; const hi = k >= 2; return (this.mFinal[k] = mat(`varying vec2 vUv; uniform sampler2D t, tB; ${hi ? 'uniform sampler2D tH; uniform highp sampler2D tD;' : ''} uniform float uBloom, uTime, uAb, uRad, uFade, uVig, uGrain, uDesat, uAsp; uniform vec2 uC, uCam; uniform vec3 uFlash; uniform vec4 uDof; ${TONE}
      float rnd( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
      ${hi ? 'float lin( float d ) { float z = d * 2.0 - 1.0; return 2.0 * uCam.x * uCam.y / ( uCam.y + uCam.x - z * ( uCam.y - uCam.x ) ); }' : ''}
      void main() { vec2 uv = vUv, d = uv - uC; vec3 c;
       if ( uRad > 0.001 ) { c = vec3( 0.0 ); float j = rnd( uv + uTime ) ; for ( int i = 0; i < 8; i ++ ) c += texture2D( t, uv - d * uRad * ( ( float( i ) + j ) / 8.0 ) ).rgb; c /= 8.0; } else c = texture2D( t, uv ).rgb;
       if ( uAb > 0.0005 ) { vec2 o = d * uAb; c.r = mix( c.r, texture2D( t, uv + o ).r, 0.85 ); c.b = mix( c.b, texture2D( t, uv - o ).b, 0.85 ); }
       ${hi ? 'if ( uDof.x > 0.0 ) { float z = lin( texture2D( tD, uv ).x ); float k = clamp( ( abs( z - uDof.y ) - uDof.z ) / uDof.w, 0.0, 1.0 ) * uDof.x; if ( k > 0.01 ) { vec3 b = texture2D( tH, uv ).rgb; c = mix( c, b, smoothstep( 0.0, 0.8, k ) ); } }' : ''}
       c += texture2D( tB, uv ).rgb * uBloom; c += uFlash; c = film( c ); c = mix( c, vec3( dot( c, vec3( 0.3, 0.6, 0.1 ) ) ), uDesat );
       float v = dot( d * vec2( uAsp * 0.62, 1.0 ), d * vec2( uAsp * 0.62, 1.0 ) ); c *= 1.0 - uVig * smoothstep( 0.12, 0.85, v * 2.2 ); c = toSRGB( c ); c += ( rnd( uv * 1.7 + fract( uTime ) ) - 0.5 ) * uGrain * ( 1.0 - dot( c, vec3( 0.33 ) ) * 0.6 ); c *= 1.0 - uFade; gl_FragColor = vec4( c, 1.0 ); }`, this.uF)); }
  /** scene lit normally; objects on layer 1 are mirrored in wet floors */
  render(scene, cam, dt, o = {}) {
    if (this.lost) return; const r = this.r, f = this.fx; r.info.reset(); this.uF.uTime.value = (this.uF.uTime.value + dt) % 100; fogUniforms.uFogHeight.value.w += dt;
    if (this.mirror && o.mirror) {
      const c = this.vcam, e = cam.matrixWorld.elements; c.near = cam.near; c.far = cam.far; c.layers.set(1); c.position.set(e[12], -e[13], e[14]); c.up.set(e[4], -e[5], e[6]); c.lookAt(e[12] - e[8], -e[13] + e[9], e[14] - e[10]); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert(); c.projectionMatrix.copy(cam.projectionMatrix); c.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
      this.reflectU.uMirrorM.value.copy(this.bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); const sm = r.shadowMap.autoUpdate, bg = scene.background; scene.background = null; r.shadowMap.autoUpdate = true; const tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(this.mirror); r.setClearColor(0, 0); r.clear(); r.render(scene, c); r.shadowMap.autoUpdate = false; this._sm = sm; scene.background = bg; r.toneMapping = tm;
    }
    if (!this.post) { r.toneMappingExposure = 1 + f.flash.r * .5; r.setRenderTarget(null); r.render(scene, cam); r.shadowMap.autoUpdate = true; this.stats(); return; }
    r.setRenderTarget(this.rt); r.render(scene, cam); r.shadowMap.autoUpdate = true; const d = this.mDown.uniforms, L = this.lv;
    const down = (src, dst, thr) => { d.t.value = src.texture; d.px.value.set(1 / src.width, 1 / src.height); d.thr.value = thr; this.pass(this.mDown, dst); }; down(this.rt, L[0], 0); down(L[0], L[1], 0); down(L[1], this.thr, .95); let prev = this.thr; for (let i = 2; i < L.length; i++) { down(prev, L[i], 0); prev = L[i]; }
    const u = this.mUp.uniforms, ac = r.autoClear; r.autoClear = false; for (let i = L.length - 1; i >= 2; i--) { const dst = i === 2 ? this.thr : L[i - 1]; u.t.value = L[i].texture; u.px.value.set(1.1 / L[i].width, 1.1 / L[i].height); u.k.value = .92; this.pass(this.mUp, dst); } r.autoClear = ac;
    const F = this.uF; F.t.value = this.rt.texture; F.tB.value = this.thr.texture; F.tH.value = this.lv[1].texture; F.tD.value = this.rt.depthTexture || null; F.uBloom.value = .30 * f.bloom; F.uAb.value = f.aberration; F.uRad.value = f.radial; F.uFade.value = f.fade; F.uVig.value = f.vignette; F.uGrain.value = this.post >= 2 ? f.grain : 0; F.uDof.value.set(this.post >= 2 ? f.dof : 0, f.focus, f.range ?? 1.6, f.soft ?? 9); F.uCam.value.set(cam.near, cam.far); F.uDesat.value = f.desat; F.uAsp.value = this.size.x / this.size.y;
    if (this.ldr) { this.pass(this.final(), this.ldr); this.mFxaa.uniforms.t.value = this.ldr.texture; this.mFxaa.uniforms.px.value.set(1 / this.size.x, 1 / this.size.y); this.pass(this.mFxaa, null); } else this.pass(this.final(), null); this.stats();
  }
  stats() { const i = this.r.info.render; this.calls = i.calls; this.tris = i.triangles; }
  get label() { return `${this.size.x}x${this.size.y}`; }
}
export { gradeU };
