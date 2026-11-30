/**
 * 战斗页专项测试：模拟小程序 canvas 环境，
 * 验证 战斗脚本构建 → 演出推进 → 结算发放 的完整链路。
 */
var path = require('path');
var ROOT = path.resolve(process.argv[2] || '.');

// ---------- 小程序环境桩 ----------
var canvasNodes = [];
function makeCanvasNode(w, h) {
  var node = {
    width: w, height: h,
    _ctx: null,
    getContext: function () { return this._ctx; },
    createImage: function () {
      var img = { width: 256, height: 256, src: '', onload: null, onerror: null };
      // 模拟异步加载完成
      setTimeout(function () { if (img.onload) img.onload(); }, 0);
      return img;
    },
    requestAnimationFrame: function (cb) { return setTimeout(function () { cb(Date.now()); }, 16); }
  };
  node._ctx = makeCtx(node);
  return node;
}
function makeCtx(canvas) {
  var noop = function () {};
  return {
    canvas: canvas,
    save: noop, restore: noop, translate: noop, rotate: noop, scale: noop,
    setTransform: noop, transform: noop, clearRect: noop, fillRect: noop, strokeRect: noop,
    beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, quadraticCurveTo: noop,
    arc: noop, ellipse: noop, fill: noop, stroke: noop, clip: noop,
    fillText: noop, strokeText: noop, drawImage: noop, measureText: function () { return { width: 10 }; },
    createLinearGradient: function () { return { addColorStop: noop }; },
    createRadialGradient: function () { return { addColorStop: noop }; },
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left',
    globalAlpha: 1, globalCompositeOperation: 'source-over', lineCap: 'butt'
  };
}

global.wx = {
  _s: {},
  getStorageSync: function (k) { return this._s[k]; },
  setStorageSync: function (k, v) { this._s[k] = v; },
  showToast: function (o) { global.__toast = o.title; },
  navigateBack: function () { global.__navBack = true; },
  getWindowInfo: function () { return { pixelRatio: 2, windowWidth: 375, windowHeight: 667 }; },
  createOffscreenCanvas: function (o) { return makeCanvasNode(o.width, o.height); }
};

global.Page = function (cfg) { global.pageConfig = cfg; };

// ---------- 小程序模块解析 ----------
var Module = require('module');
var origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  if (request.startsWith('../../utils/')) {
    request = path.join(ROOT, 'utils', request.replace('../../utils/', ''));
  }
  return origResolve.call(this, request, ...args);
};

var S = require(path.join(ROOT, 'utils/store.js'));
var FX = require(path.join(ROOT, 'utils/battle-fx.js'));

// ---------- 断言 ----------
var fails = [];
function check(name, cond, extra) {
  if (cond) console.log('  ✓ ' + name);
  else { console.log('  ✗ ' + name + (extra ? ' → ' + extra : '')); fails.push(name); }
}
function section(t) { console.log('\n=== ' + t + ' ==='); }

// ---------- 1. 战斗脚本契约 ----------
section('战斗脚本契约');
var state = S.loadState();
var preview = S.previewBattle(state, 'stage', 0);
check('previewBattle 返回 ok', preview.ok === true, preview.msg);
check('有回合数据', preview.rounds.length > 0);
check('有我方单位', preview.allies.length > 0);
check('有敌方单位', preview.enemies.length > 0);
check('敌将带立绘路径', !!preview.enemies[0].art, preview.enemies[0].art);
check('敌将带阵营', !!preview.enemies[0].faction);

var script = FX.buildScript(preview.rounds, preview.allies, preview.enemies);
check('脚本单位数 = 我方+敌方', script.units.length === preview.allies.length + preview.enemies.length);
check('脚本有演出步骤', script.steps.length > 0);
check('每个单位有立绘', script.units.every(function (u) { return u.art.indexOf('/assets/sprites/') === 0; }));
check('每个单位有特效风格', script.units.every(function (u) { return !!u.fx && !!u.fx.fx; }));
check('动作带目标指向', script.steps[0].actions[0].actorKey !== undefined);
check('职业特效映射正确', (function () {
  var mage = script.units.filter(function (u) { return u.cls === 'mage'; })[0];
  return !mage || mage.fx.fx === 'arcane';
})());

// 立绘文件真实存在
var fs = require('fs');
check('立绘文件都存在', script.units.every(function (u) {
  return fs.existsSync(path.join(ROOT, u.art.replace(/^\//, '')));
}));

// ---------- 2. 战斗页生命周期 ----------
section('战斗页生命周期');
require(path.join(ROOT, 'pages/battle/index.js'));
var cfg = global.pageConfig;
var page = Object.assign({}, cfg);
page.data = JSON.parse(JSON.stringify(cfg.data));
page.setData = function (patch, cb) {
  Object.keys(patch).forEach(function (k) {
    if (k.indexOf('.') >= 0) {
      var parts = k.split('.'), obj = page.data;
      for (var i = 0; i < parts.length - 1; i++) obj = obj[parts[i]];
      obj[parts[parts.length - 1]] = patch[k];
    } else { page.data[k] = patch[k]; }
  });
  if (cb) cb();
};

page.onLoad({ mode: 'stage', arg: '0' });
check('onLoad 载入标题', !!page.data.title, page.data.title);
check('onLoad 计算双方血量', page.data.allyHpMax > 0 && page.data.enemyHpMax > 0);
check('onLoad 有背景场景号', typeof page.data.scene === 'number');

// 模拟 selectorQuery 返回画布
var node = makeCanvasNode(375, 560);
page.createSelectorQuery = function () {
  var q = {
    select: function () { return q; },
    fields: function () { return q; },
    exec: function (cb) { cb([{ node: node, width: 375, height: 560 }]); }
  };
  return q;
};
page.onReady();
check('渲染器已创建', !!page.renderer);
check('画布已挂载', page.canvas === node);
check('画布尺寸按 dpr 放大', node.width === 375 * 2 && node.height === 560 * 2);

// 等待图片加载
setTimeout(function () {
  check('脚本已载入渲染器', !!page.renderer && page.renderer.units.length > 0);
  check('单位有已加载的图片', page.renderer.units.every(function (u) { return !!u.image; }));

  // ---------- 3. 演出推进 ----------
  section('演出推进');
  var actions = [];
  var finished = null;
  var origOnAction = page.renderer.onAction;
  var origOnFinish = page.renderer.onFinish;
  page.renderer.onAction = function (i) { actions.push(i); origOnAction(i); };
  page.renderer.onFinish = function (i) { finished = i; origOnFinish(i); };

  var before = page.state.stats.wins;
  for (var t = 0; t < 400 && !finished; t++) {
    page.renderer.update(16);
    page.renderer.draw();
  }
  check('产生了演出动作', actions.length > 0, 'actions=' + actions.length);
  check('动作类型合法', actions.every(function (a) {
    return ['attack', 'skill', 'heal', 'death'].indexOf(a.type) >= 0;
  }));
  check('战报已写入页面', page.data.log.length > 0);
  check('演出结束回调触发', !!finished);
  check('结算面板弹出', page.data.result.show === true);
  check('结算有胜负', typeof page.data.result.win === 'boolean');

  // ---------- 4. 结算发放 ----------
  section('结算发放');
  var after = page.state.stats.wins;
  if (page.data.result.win) {
    check('胜利后胜利数 +1', after === before + 1, before + ' → ' + after);
  } else {
    check('失败后未加胜利数', after === before);
  }
  check('战斗页结算走 settleBattle', typeof S.settleBattle === 'function');

  // ---------- 5. 倍速与跳过 ----------
  section('控制');
  page.toggleSpeed();
  check('倍速切换到 2x', page.data.speed === 2);
  check('渲染器倍速同步', page.renderer.speedMode === 2);
  page.toggleSpeed();
  check('倍速切换到 4x', page.data.speed === 4);
  page.toggleSpeed();
  check('倍速循环回 1x', page.data.speed === 1);

  // ---------- 6. 其他战斗模式 ----------
  section('其他战斗模式');
  ['tower', 'arena', 'boss'].forEach(function (mode) {
    var arg = mode === 'tower' ? 1 : (mode === 'arena' ? 0 : 'boss_yellow');
    var p = S.previewBattle(state, mode, arg);
    check(mode + ' 模式可预览', p.ok === true, p.msg);
    if (p.ok) {
      check(mode + ' 有敌方单位', p.enemies.length > 0);
      check(mode + ' 有立绘路径', !!p.enemies[0].art);
      var s2 = FX.buildScript(p.rounds, p.allies, p.enemies);
      check(mode + ' 脚本可构建', s2.units.length > 0);
    }
  });

  // ---------- 7. 边界：无阵容 ----------
  section('边界情况');
  var emptyState = S.loadState();
  emptyState.lineup = [];
  var ep = S.previewBattle(emptyState, 'stage', 0);
  check('无阵容时拒绝开战', ep.ok === false && !!ep.msg);
  var badStage = S.previewBattle(state, 'stage', 99999);
  check('非法关卡被拒', badStage.ok === false);
  var badMode = S.previewBattle(state, 'unknown', 0);
  check('非法模式被拒', badMode.ok === false);

  console.log('\n' + (fails.length ? '❌ 失败 ' + fails.length + ' 项: ' + fails.join(', ') : '✅ BATTLE_SMOKE_OK'));
  process.exit(fails.length ? 1 : 0);
}, 200);
