// Player settings, graphics presets, hardware detection and the automatic performance governor.
import { SaveManager } from './SaveManager.js';

export const RESOLUTIONS = [480, 720, 1080, 1440, 2160];
export const RES_LABEL = { 480: '480p', 720: '720p HD', 1080: '1080p Full HD', 1440: '1440p', 2160: '4K' };
// textures/shadows/particles/lighting/post: 0 low .. 3 ultra. aa: off | fxaa | msaa2 | msaa4
export const PRESETS = {
  low:    { resolution: 480,  scale: 0.9, textures: 0, shadows: 0, aa: 'off',   particles: 0, lighting: 0, post: 0, reflections: 0, cloth: 1 },
  medium: { resolution: 720,  scale: 1.0, textures: 1, shadows: 1, aa: 'fxaa',  particles: 1, lighting: 1, post: 1, reflections: 0, cloth: 1 },
  high:   { resolution: 1080, scale: 1.0, textures: 2, shadows: 2, aa: 'msaa2', particles: 2, lighting: 2, post: 2, reflections: 1, cloth: 2 },
  ultra:  { resolution: 1440, scale: 1.0, textures: 3, shadows: 3, aa: 'msaa4', particles: 3, lighting: 3, post: 3, reflections: 2, cloth: 2 },
};
export const DEFAULTS = {
  keyGuide: true,
  preset: 'auto', ...PRESETS.medium, dynamic: true, vsync: true, fpsCap: 60, showFps: false,
  master: 0.9, music: 0.55, sfx: 0.9, voice: 0.9, speech: true, haptics: true,
  violence: 'stylized',                 // off | stylized | full
  subtitles: true, shake: 1, difficulty: 'normal', name: '', server: '',
  touch: { size: 1, opacity: 0.55, layout: null, stick: 'float' }, keys: null, region: '',
};

/** Reads what the browser will tell us about the device and suggests a preset. */
export function detectHardware(gl) {
  const nav = navigator, info = { cores: nav.hardwareConcurrency || 4, memory: nav.deviceMemory || 0, mobile: /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent) || (nav.maxTouchPoints > 1 && /Mac/.test(nav.userAgent)), dpr: window.devicePixelRatio || 1, screenH: Math.round(Math.min(screen.width, screen.height) * (window.devicePixelRatio || 1)), gpu: '', maxTex: 4096, webgl2: !!gl };
  if (gl) { try { const e = gl.getExtension('WEBGL_debug_renderer_info'); info.gpu = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch { /* blocked by privacy settings */ } info.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE); info.maxSamples = gl.getParameter(gl.MAX_SAMPLES); }
  const g = info.gpu.toLowerCase(); let s = info.mobile ? 1.6 : 2.6;          // score: 0 low, 1 medium, 2 high, 3 ultra
  if (/swiftshader|llvmpipe|software|basic render/.test(g)) s = 0;
  else if (/rtx|radeon rx [6-9]\d{3}|arc a7|apple m[1-9]/.test(g)) s = 3.4; else if (/geforce|radeon rx|radeon pro|quadro/.test(g)) s = 2.8; else if (/intel|uhd|iris|vega/.test(g)) s = 1.6;
  else if (/adreno[^\d]*(7[3-9]\d|8\d\d)/.test(g) || /mali-g(7[1-9]\d|6[1-9]\d|715|720|925)|immortalis|apple a1[5-9]|apple gpu/.test(g)) s = 2.1; else if (/adreno[^\d]*(6[4-9]\d|7[0-2]\d)|mali-g7[6-9]|mali-g[67]10/.test(g)) s = 1.6; else if (/adreno[^\d]*(6[0-3]\d|5\d\d)|mali-g(5|6)\d|xclipse/.test(g)) s = 1.0; else if (/adreno|mali-t|mali-4|powervr/.test(g)) s = 0.3;
  if (info.memory && info.memory <= 3) s -= 0.7; if (info.cores <= 4 && info.mobile) s -= 0.3; info.score = s; info.suggest = s < 0.6 ? 'low' : s < 1.8 ? 'medium' : s < 3.1 ? 'high' : 'ultra'; info.maxRes = info.mobile ? (s >= 2 ? 1440 : 1080) : 2160; return info;
}

export class SettingsManager {
  constructor() { this.v = { ...DEFAULTS, ...(SaveManager.read('settings') || {}) }; this.v.touch = { ...DEFAULTS.touch, ...(this.v.touch || {}) }; this.subs = new Set(); this.hw = null; }
  get(k) { return this.v[k]; }
  on(f) { this.subs.add(f); return () => this.subs.delete(f); }
  set(k, val, quiet) { this.v[k] = val; if (k in PRESETS.low) this.v.preset = 'custom'; this.save(); if (!quiet) this.subs.forEach((f) => f(k, val)); }
  save() { SaveManager.write('settings', this.v); }
  applyPreset(name) { const n = name === 'auto' ? this.hw?.suggest || 'medium' : name; Object.assign(this.v, PRESETS[n]); if (name === 'auto' && this.hw) this.v.resolution = Math.min(this.v.resolution, Math.max(480, [...RESOLUTIONS].reverse().find((r) => r <= this.hw.screenH * 1.05) || 480)); this.v.preset = name; this.save(); this.subs.forEach((f) => f('preset', name)); }
  init(hw) { this.hw = hw; if (this.v.preset === 'auto') this.applyPreset('auto'); }
  reset() { const keep = { name: this.v.name }; this.v = { ...DEFAULTS, ...keep, touch: { ...DEFAULTS.touch } }; this.applyPreset('auto'); }
}

/** Watches frame times and trades resolution for smoothness, then earns it back when there is headroom. */
export class PerformanceGovernor {
  constructor(settings, apply) { this.s = settings; this.apply = apply; this.dyn = 1; this.t = 0; this.bad = 0; this.good = 0; this.fps = 60; this.acc = 0; this.n = 0; this.hot = 0; this.history = []; }
  frame(dt, active) {
    this.acc += dt; this.n++; if (this.acc < 0.5) return; const fps = this.n / this.acc; this.fps = fps; this.acc = 0; this.n = 0; if (!active) { this.bad = this.good = 0; return; }
    this.history.push(fps); if (this.history.length > 240) this.history.shift(); const cap = this.s.get('fpsCap') || 60, goal = Math.min(60, cap);
    if (!this.s.get('dynamic')) { if (this.dyn !== 1) { this.dyn = 1; this.apply(1); } return; }
    if (fps < goal * 0.86) { this.bad++; this.good = 0; } else if (fps > goal * 0.965) { this.good++; this.bad = Math.max(0, this.bad - 1); } else { this.good = 0; }
    if (this.bad >= 3 && this.dyn > 0.5) { this.dyn = Math.max(0.5, this.dyn - (fps < goal * 0.6 ? 0.18 : 0.09)); this.bad = 0; this.hot += 1; this.apply(this.dyn); }
    // the more often we had to step down (usually heat), the longer we wait before trying to step up again
    else if (this.good >= 14 + this.hot * 8 && this.dyn < 1) { this.dyn = Math.min(1, this.dyn + 0.06); this.good = 0; this.apply(this.dyn); }
  }
}
