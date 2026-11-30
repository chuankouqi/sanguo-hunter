/**
 * 用 node-canvas 真实跑一遍战斗渲染器，导出关键帧 PNG，
 * 用来目视验证「是不是真的有游戏画面」。
 */
const path = require('path');
const fs = require('fs');
const { createCanvas, loadImage } = require(path.join(__dirname, '..', '.workbuddy', 'tmp', 'canvastest', 'node_modules', 'canvas'));

const ROOT = path.join(__dirname, '..', 'sanguo-hunter');
const OUT = path.join(__dirname, '..', '.workbuddy', 'tmp', 'battleframes');

// 让 require 能解析小程序路径
const Module = require('module');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  if (request.startsWith('/utils/')) {
    request = path.join(ROOT, request);
  }
  return origResolve.call(this, request, ...args);
};

// 小程序环境垫片
global.wx = {
  _s: {},
  getStorageSync(k) { return this._s[k]; },
  setStorageSync(k, v) { this._s[k] = v; },
  showToast() {},
  getWindowInfo() { return { pixelRatio: 2, windowWidth: 375, windowHeight: 667 }; }
};

const S = require(path.join(ROOT, 'utils', 'store.js'));
const FX = require(path.join(ROOT, 'utils', 'battle-fx.js'));
const BattleRenderer = require(path.join(ROOT, 'utils', 'battle-renderer.js'));

const W = 375, H = 560;

function makeRenderer(bgPath) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const r = new BattleRenderer({
    canvas, dpr: 1, width: W, height: H, bgImage: null,
    makeOffscreen: (w, h) => createCanvas(w, h)
  });
  return { canvas, ctx, r };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const state = S.loadState();

  const preview = S.previewBattle(state, 'stage', 3);
  if (!preview.ok) { console.error('preview failed', preview.msg); process.exit(1); }
  const script = FX.buildScript(preview.rounds, preview.allies, preview.enemies);
  console.log('units:', script.units.length, 'steps:', script.steps.length);
  console.log('units detail:', script.units.map(u => u.name + '/' + u.cls + '/' + u.art).join('\n  '));

  const { canvas, r } = makeRenderer();
  // node-canvas 对带 alpha 的 webp 支持不稳，验证时统一用 PNG 副本
  const bgPath = path.join(__dirname, '..', '.workbuddy', 'tmp', 'battle_png',
    'battle_' + preview.scene + '.png');
  r.bgImage = await loadImage(bgPath);

  // 预载立绘（PNG 副本）
  const spriteDir = path.join(__dirname, '..', '.workbuddy', 'tmp', 'sprites_png');
  for (const u of script.units) {
    const base = path.basename(u.art).replace('.webp', '.png');
    const p = path.join(spriteDir, base);
    try { u.image = await loadImage(p); } catch (e) { console.log('sprite miss', p); }
  }

  const shots = [];
  r.onAction = (info) => { shots.push(info); };
  // load() 会启动内部 rAF 循环，这里改为手动驱动，避免进程无法退出
  r.start = function () { this.running = true; this.lastTs = Date.now(); };
  r.load(script, preview.win);

  // 推进并截帧：前段密集采样以抓特效峰值
  const frames = [];
  let step = 0;
  const total = 6000;
  let nextShot = 0;
  while (step < total) {
    r.update(16);
    r.draw();
    step += 16;
    const dense = step < 3000 ? 120 : 700;
    if (step >= nextShot) {
      frames.push({ t: step, img: canvas.toBuffer('image/png') });
      nextShot = step + dense;
    }
  }
  console.log('actions:', shots.length);
  console.log(shots.slice(0, 8).map(s => s.type + ': ' + s.text).join('\n'));

  frames.forEach((f, i) => {
    fs.writeFileSync(path.join(OUT, 'frame_' + String(i).padStart(2, '0') + '.png'), f.img);
  });

  // 合成一张总览图
  const cols = 4, rows = Math.ceil(frames.length / cols);
  const sheet = createCanvas(cols * W, rows * H);
  const sctx = sheet.getContext('2d');
  for (let i = 0; i < frames.length; i++) {
    const img = await loadImage(frames[i].img);
    sctx.drawImage(img, (i % cols) * W, Math.floor(i / cols) * H);
  }
  fs.writeFileSync(path.join(OUT, 'overview.jpg'), sheet.toBuffer('image/jpeg', { quality: 88 }));
  console.log('OUT', OUT);
  r.destroy();
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
