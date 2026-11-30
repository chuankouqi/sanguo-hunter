/**
 * 战斗页：全屏 canvas 演出 + 顶部双方状态 + 底部战报
 */
var S = require('../../utils/store.js');
var D = require('../../utils/data.js');
var FX = require('../../utils/battle-fx.js');
var Device = require('../../utils/device.js');
var BattleRenderer = require('../../utils/battle-renderer.js');

Page({
  data: {
    ready: false,
    canvasFail: '',
    title: '',
    sub: '',
    mode: 'stage',
    arg: 0,
    allyHp: 0, allyHpMax: 0,
    enemyHp: 0, enemyHpMax: 0,
    allyName: '我军', enemyName: '敌军',
    speed: 1,
    log: [],
    result: { show: false, win: false, rewards: null, extra: '', title: '' },
    scene: 0,
    power: 0, enemyPower: 0
  },

  onLoad: function (query) {
    var mode = query.mode || 'stage';
    var arg = parseInt(query.arg || '0', 10);
    var state = S.loadState();

    var preview = S.previewBattle(state, mode, arg);
    if (!preview.ok) {
      wx.showToast({ title: preview.msg || '无法开战', icon: 'none' });
      setTimeout(function () { wx.navigateBack(); }, 900);
      return;
    }

    var script = FX.buildScript(preview.rounds, preview.allies, preview.enemies);
    var allyTotal = 0, allyMax = 0, enemyTotal = 0, enemyMax = 0;
    script.units.forEach(function (u) {
      if (u.side === 'ally') { allyTotal += u.hp; allyMax += u.maxHp; }
      else { enemyTotal += u.hp; enemyMax += u.maxHp; }
    });

    this.setData({
      title: preview.title,
      sub: preview.sub,
      mode: mode,
      arg: arg,
      scene: preview.scene,
      allyHp: allyTotal, allyHpMax: allyMax,
      enemyHp: enemyTotal, enemyHpMax: enemyMax,
      enemyName: preview.mode === 'boss' ? preview.boss.name : (preview.npc ? preview.npc.name : '敌军'),
      power: preview.power,
      enemyPower: preview.enemyPower,
      log: []
    });

    this.preview = preview;
    this.script = script;
    this.state = state;
    this.logLines = [];
  },

  onReady: function () {
    var self = this;
    this.setupCanvas();
  },

  setupCanvas: function () {
    var self = this;
    var query = this.createSelectorQuery();
    query.select('#stage').fields({ node: true, size: true }).exec(function (res) {
      if (!res || !res[0] || !res[0].node) {
        self.failCanvas('画布初始化失败');
        return;
      }
      var canvas = res[0].node;
      var ctx = null;
      try {
        ctx = canvas.getContext('2d');
      } catch (e) {
        ctx = null;
      }
      if (!ctx) {
        // 老旧基础库 / 部分平台（如未适配 ArkWeb 的环境）不支持 canvas 2d
        self.failCanvas('当前环境不支持 Canvas 2D 演出');
        return;
      }

      // 平台差异：HarmonyOS / PC 端 dpr 与安全区不同，统一用 device 模块取值
      var win = Device.readWindowInfo();
      var dpr = win.pixelRatio || 2;
      canvas.width = res[0].width * dpr;
      canvas.height = res[0].height * dpr;

      self.canvas = canvas;
      self.renderer = new BattleRenderer({
        canvas: canvas,
        dpr: dpr,
        width: res[0].width,
        height: res[0].height,
        bgImage: null,
        makeOffscreen: function (w, h) {
          // 离屏画布用于角色受击着色，部分平台不支持，需降级
          if (!wx.createOffscreenCanvas || !Device.canIUse('createOffscreenCanvas')) return null;
          try { return wx.createOffscreenCanvas({ type: '2d', width: w, height: h }); } catch (e) { }
          return null;
        },
        onAction: function (info) { self.handleAction(info); },
        onFinish: function (info) { self.handleFinish(info); }
      });

      // 预载背景与立绘
      var bg = canvas.createImage();
      bg.onload = function () {
        self.renderer.bgImage = bg;
        self.setData({ ready: true });
      };
      bg.onerror = function () {
        self.setData({ ready: true });
      };
      bg.src = '/assets/battle/battle_' + self.data.scene + '.webp';

      self.loadSprites(function () {
        self.renderer.load(self.script, self.preview.win);
      });
    });
  },

  /**
   * 画布不可用时的降级：给出明确提示并直接结算，不让玩家卡在空白页
   */
  failCanvas: function (msg) {
    var self = this;
    this.setData({ ready: true, canvasFail: msg });
    wx.showToast({ title: msg, icon: 'none' });
    setTimeout(function () {
      if (self.preview) self.handleFinish({ win: self.preview.win });
    }, 1200);
  },

  loadSprites: function (done) {
    var self = this;
    var canvas = this.canvas;
    var list = this.script.units;
    var pending = list.length;
    if (!pending) { done(); return; }
    list.forEach(function (u) {
      var img = canvas.createImage();
      img.onload = function () { u.image = img; if (--pending <= 0) done(); };
      img.onerror = function () { if (--pending <= 0) done(); };
      img.src = u.art;
    });
  },

  handleAction: function (info) {
    var logs = this.data.log.slice();
    logs.unshift(info.text);
    if (logs.length > 4) logs = logs.slice(0, 4);
    this.setData({ log: logs });
  },

  handleFinish: function (info) {
    var settle = S.settleBattle(this.state, this.data.mode, this.data.arg, info.win);
    var rewards = settle.rewards;
    var lines = [];
    if (rewards) {
      Object.keys(rewards).forEach(function (k) {
        var res = D.RESOURCES[k];
        lines.push((res ? res.name : k) + ' ×' + rewards[k]);
      });
    }
    this.setData({
      result: {
        show: true,
        win: info.win,
        rewards: lines,
        extra: settle.extra || '',
        title: info.win ? '凯旋' : '败北'
      }
    });
  },

  // ---------------------------------------------------------- 交互
  toggleSpeed: function () {
    var order = [1, 2, 4];
    var idx = order.indexOf(this.data.speed);
    var next = order[(idx + 1) % order.length];
    this.setData({ speed: next });
    if (this.renderer) this.renderer.speedMode = next;
  },

  skipBattle: function () {
    if (!this.renderer) return;
    // 直接跳到结算
    if (this.renderer.finished) return;
    this.renderer.destroy();
    this.handleFinish({ win: this.preview.win });
  },

  backToBattle: function () {
    if (this.renderer) this.renderer.destroy();
    wx.navigateBack();
  }
});
