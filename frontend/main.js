// Entry point: boots the engine, owns the page (full screen, orientation, install, visibility) and routes between modes.
import { SettingsManager } from './game/SettingsManager.js';
import { SaveManager } from './game/SaveManager.js';
import { AudioManager } from './game/AudioManager.js';
import { InputManager } from './game/InputManager.js';
import { TouchControls } from './game/TouchControls.js';
import { GameEngine } from './game/GameEngine.js';
import { GameLoop } from './game/GameLoop.js';
import { HUD, h } from './game/HUD.js';
import { UIManager } from './game/UIManager.js';
import { GameModeManager } from './game/GameModeManager.js';
import { StoryManager } from './game/StoryManager.js';
import { MultiplayerManager } from './game/MultiplayerManager.js';

const $ = (id) => document.getElementById(id), pick = (a) => a[(Math.random() * a.length) | 0];
const DUELS = [['temple', 'masaru', 'malvorn'], ['fortress', 'eira', 'rhakor'], ['crucible', 'durgan', 'veska'], ['undercity', 'veska', 'masaru'], ['volcano', 'rhakor', 'oyara'], ['temple', 'bodhan', 'oyara']];

class App {
  constructor() {
    const ui = $('ui'); this.settings = new SettingsManager(); this.save = new SaveManager(); this.audio = new AudioManager(this.settings); this.input = new InputManager(this.settings); this.engine = new GameEngine($('stage'), this.settings); this.engine.audio = this.audio; this.touch = new TouchControls(this.settings, ui); this.input.touch = this.touch; this.hud = new HUD(ui, this.engine, this.settings, this.input); this.ui = new UIManager(this); this.modes = new GameModeManager(this); this.story = new StoryManager(this); this.net = new MultiplayerManager(this); this.isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0; this.ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    if (!this.isTouch || !matchMedia('(pointer: coarse)').matches) this.input.lastDevice = 'keys'; /* a laptop with a touch screen starts with keys */ this.device(this.input.lastDevice); this.input.onDevice = (d) => this.device(d); this.input.onPause = () => this.togglePause(); this.hud.pauseBtn.addEventListener('click', () => this.togglePause()); for (const e of ['pointerdown', 'keydown', 'touchend']) addEventListener(e, () => this.audio.unlock(), { capture: true });
    for (const e of ['gesturestart', 'dblclick', 'selectstart']) document.addEventListener(e, (x) => { if (!/INPUT/.test(x.target?.tagName || '')) x.preventDefault(); }, { passive: false }); document.addEventListener('touchmove', (e) => { if (!e.target.closest?.('.scroll, .path, input[type=range]')) e.preventDefault(); }, { passive: false }); document.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('beforeunload', (e) => { if (this.modes.live || this.net.inMatch) { e.preventDefault(); e.returnValue = ''; } }); history.replaceState({ g: 0 }, ''); history.pushState({ g: 1 }, ''); addEventListener('popstate', () => { history.pushState({ g: 1 }, ''); this.ui.back(); });
    this.settings.on((k) => { if (k === 'touch') this.touch.layout(); if (k === 'keys' || k === 'keyGuide') this.hud.guide.build(); }); this.input.onKey = (c) => { if (c === 'KeyH' && this.input.players === 1 && !Object.values(this.input.keys[0]).includes('KeyH') && (this.modes.live || this.net.inMatch)) this.settings.set('keyGuide', this.settings.get('keyGuide') === false); };
    // the pointer gets out of the way during a fight, and leaving full screen with Esc pauses
    let idle = 0; addEventListener('mousemove', () => { document.body.classList.remove('nocursor'); clearTimeout(idle); idle = setTimeout(() => { if ((this.modes.live || this.net.inMatch) && !this.ui.cur && !this.ui.dlg.length) document.body.classList.add('nocursor'); }, 1600); }); document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && this.modes.live && !this.engine.driver?.paused && !this.net.inMatch) this.togglePause(); });
  }
  get touchOn() { return this.isTouch && this.input.lastDevice === 'touch'; }
  device(d) { document.body.classList.toggle('keys', d !== 'touch'); document.body.classList.toggle('touching', this.isTouch && d === 'touch'); if ((this.modes?.live || this.net?.inMatch) && !this.ui.cur) { this.touch.show(this.touchOn); this.hud.guide.build(); } }
  togglePause() { if (this.ui.cur || this.ui.dlg.length) return; if (this.net.inMatch) this.net.pause(); else if (this.story.playing) this.story.pause(); else this.modes.live?.pause(); }
  // ---- page -----------------------------------------------------------------------------------------------------------------
  get isFull() { return !!(document.fullscreenElement || document.webkitFullscreenElement) || matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches || navigator.standalone; }
  async enterFull() { const d = document.documentElement, f = d.requestFullscreen || d.webkitRequestFullscreen; if (!f || this.isFull) return false; try { await f.call(d, { navigationUI: 'hide' }); try { await screen.orientation?.lock?.('landscape'); } catch { /* only some browsers allow this */ } return true; } catch { return false; } }
  async toggleFull() { if (document.fullscreenElement || document.webkitFullscreenElement) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; } if (!(await this.enterFull())) { if (this.isFull) this.ui.toast('Already full screen'); else this.installHelp(); } }
  installHelp() { const ios = this.ios; if (this.deferred) { this.deferred.prompt(); this.deferred = null; return; } this.ui.dialog('Play full screen', ios ? 'iPhones only hide the browser bars for apps on the Home Screen. Tap the Share button, choose “Add to Home Screen”, then open Dreadoath from its new icon.' : 'Open the browser menu and choose “Install app” or “Add to Home screen”. The game then opens full screen in landscape.', [['Got it', true, 'pri']]); }

  // ---- boot --------------------------------------------------------------------------------------------------------------------
  async boot() {
    const bar = $('bootbar'), msg = $('bootmsg'), prog = (p, t) => { bar.style.width = p * 100 + '%'; if (t) msg.textContent = t; }; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.deferred = e; }); prog(.04);
    try { const t = document.createElement('canvas').getContext('webgl2'); if (!t) throw new Error('webgl2'); t.getExtension('WEBGL_lose_context')?.loseContext(); await this.engine.init((p, t2) => prog(.05 + p * .5, t2)); prog(.58, 'Calling two warriors'); await this.backdrop((p) => prog(.58 + p * .42)); } catch (e) { console.error(e); msg.textContent = e.message === 'webgl2' ? 'This browser cannot run WebGL 2, which Dreadoath needs. Try an up-to-date Chrome, Edge, Firefox or Safari.' : `Something went wrong while loading: ${e.message}. Check your connection and reload.`; bar.parentElement.remove(); return; }
    this.net.wake(); this.loop = new GameLoop((dt, now) => this.frame(dt, now), this.settings); if (this.settings.get('vsync') === false) this.loop.allowUncapped(); this.loop.onHidden = (hid) => { this.input.clear(); if (hid && this.modes.live && !this.engine.driver?.paused && !this.net.inMatch) this.togglePause(); }; this.loop.start(); $('boot').querySelector('.bar').remove(); msg.remove();
    const go = h('button.go', {}, this.isTouch ? 'Tap to begin' : 'Press any key'); $('boot').append(go); await new Promise((r) => { const f = (e) => { if (e.type === 'keydown' && ['Tab', 'F5', 'F12', 'Alt', 'Control', 'Meta'].includes(e.key)) return; removeEventListener('pointerup', f); removeEventListener('keydown', f); r(); }; addEventListener('pointerup', f); addEventListener('keydown', f); }); this.audio.unlock(); if (this.isTouch) this.enterFull(); $('boot').classList.add('off'); setTimeout(() => $('boot').remove(), 700); this.main();
  }
  async backdrop(p) { const d = this.duel = this.first ? pick(DUELS.filter((x) => x !== this.duel)) : DUELS[0]; this.first = true; await this.engine.loadStage(d[0], [{ id: d[1] }, { id: d[2] }], { progress: p }); this.engine.endMatch(); this.engine.mode = 'menu'; const [a, b] = this.engine.actors; a.x = -1.15; b.x = 1.2; this.menuCam(true); }
  menuCam(cut) { const s = this.menuSide = !this.menuSide, A = { p: [-2.0, .85, 4.9], l: [-1.5, 1.22, 0], f: 33, dof: .45, foc: 5.2 }, B = { p: [-.7, 1.35, 5.3], l: [-1.42, 1.16, 0], f: 32, dof: .45, foc: 5.4 }; this.engine.camera.set({ a: s ? A : B, b: s ? B : A, t: 16, blend: cut ? 0 : .01 }); clearTimeout(this.mt); this.mt = setTimeout(() => { if (this.engine.mode === 'menu' && !this.engine.driver) this.menuCam(false); }, 16000); }
  async main() {
    this.audio.music('menu'); const code = new URLSearchParams(location.search).get('room'); let back = null; try { back = JSON.parse(sessionStorage.getItem('dreadoath.net')); } catch { /* none */ } if (code || (back && Date.now() - back.at < 40e3)) { if (code) { const q = new URLSearchParams(location.search); q.delete('room'); history.replaceState({ g: 1 }, '', location.pathname + (q.size ? '?' + q : '')); } await this.net.lobby(code).catch((e) => console.error(e)); await this.toMenu(); }
    for (;;) { const k = await this.ui.menu(); try { await ({ story: () => this.story.open(), online: () => this.net.lobby(), local: () => this.modes.local(), arcade: () => this.modes.arcade(), ai: () => this.modes.versusAI(), survival: () => this.modes.survival(), training: () => this.modes.training(), gallery: () => this.ui.gallery(), controls: () => this.ui.controls(), settings: () => this.ui.settings() })[k](); } catch (e) { console.error(e); this.ui.toast('Something went wrong. Back to the menu.', true); } if (k !== 'settings' && k !== 'controls') await this.toMenu(); }
  }
  async toMenu() { clearTimeout(this.mt); this.touch.show(false); this.hud.show(false); this.audio.hush(); this.audio.ambience(null); this.audio.music('menu'); this.audio.duckTo(1); this.engine.onFrame = null; if (this.engine.mode !== 'menu' || this.engine.stage?.arena !== this.duel?.[0] || this.engine.actors.length !== 2 || this.engine.actors[0].id !== this.duel[1]) await this.ui.loading('Returning', (p) => this.backdrop(p)); else this.menuCam(true); }
  frame(dt, now) { this.input.poll(); this.engine.frame(dt, now); this.hud.setFps(this.engine.gov.fps, this.settings.get('showFps'), this.engine.renderer.label); }
}
const app = new App(); window.dreadoath = app; app.boot();
