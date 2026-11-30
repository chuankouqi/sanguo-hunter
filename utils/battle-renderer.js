/**
 * 战斗渲染器（canvas 2D）
 * ------------------------------------------------------------------
 * 负责把战斗脚本演出成真正的画面：
 *   背景层  —— 章节场景图 + 视差云雾 + 地面
 *   角色层  —— 全身立绘、呼吸待机、攻击前冲、受击后仰、阵亡淡出
 *   特效层  —— 斩击弧、法术符文、雷击、治疗光柱、箭矢轨迹
 *   UI 层   —— 血条、伤害飘字、暴击顿帧、全屏闪光、震屏
 *
 * 全部用矢量绘制，不依赖额外贴图，因此包体极小。
 */
var FX = require('./battle-fx.js');

function BattleRenderer(opts) {
  this.canvas = opts.canvas;
  this.ctx = opts.canvas.getContext('2d');
  this.dpr = opts.dpr || 2;
  this.width = opts.width;
  this.height = opts.height;
  this.bgImage = opts.bgImage || null;
  this.onFinish = opts.onFinish || function () {};
  this.onAction = opts.onAction || function () {};
  // 离屏画布工厂：用于角色受击着色（只染角色自身像素）
  this.makeOffscreen = opts.makeOffscreen || function () { return null; };

  this.units = [];
  this.steps = [];
  this.stepIndex = 0;
  this.actionIndex = 0;
  this.phase = 'intro';      // intro -> fight -> finish
  this.time = 0;
  this.shake = 0;
  this.flash = 0;
  this.flashColor = '#ffffff';
  this.speed = 1;
  this.finished = false;
  this.win = false;
  this.speedMode = 1;        // 1x / 2x / 4x

  this.particles = [];
  this.floaters = [];
  this.slashes = [];
  this.effects = [];
  this.battleLog = [];

  this.introTimer = 0;
  this.actionTimer = 0;
  this.pendingAction = null;
  this.running = false;
  this.paused = false;
}

BattleRenderer.prototype = {

  /** 载入战斗脚本 */
  load: function (script, win) {
    this.units = script.units || [];
    this.steps = script.steps || [];
    this.win = !!win;
    this.phase = 'intro';
    this.introTimer = 0;
    this.stepIndex = 0;
    this.actionIndex = 0;
    this.finished = false;
    // 站位：我方左侧两列，敌方右侧两列
    var allies = this.units.filter(function (u) { return u.side === 'ally'; });
    var enemies = this.units.filter(function (u) { return u.side === 'enemy'; });
    this.layoutSide(allies, 'left');
    this.layoutSide(enemies, 'right');
    this.start();
  },

  layoutSide: function (list, side) {
    var W = this.width, H = this.height;
    // 斜列站位：我方左下→中上，敌方右上→中下。
    // 敌方起点要留出足够顶部空间（立绘高约 124px），否则会被裁到画面外。
    var cfg = side === 'left'
      ? { x0: 0.125, y0: 0.870, dx: 0.056, dy: -0.083 }
      : { x0: 0.880, y0: 0.430, dx: -0.056, dy: 0.083 };

    list.forEach(function (u, i) {
      u.homeX = W * (cfg.x0 + cfg.dx * i);
      u.homeY = H * (cfg.y0 + cfg.dy * i);
      u.x = u.homeX;
      u.y = u.homeY;
      // 越靠前的（i 小）站得越大，制造纵深
      u.scale = (u.boss ? 1.18 : 0.96) * (1 - i * 0.038);
      u.flip = side === 'left' ? false : true;
      u.bob = Math.random() * Math.PI * 2;
      u.hpShown = u.maxHp;
      u.hp = u.maxHp;
      u.state = 'idle';
      u.stateT = 0;
      u.hurtFlash = 0;
      u.dead = false;
      u.deadT = 0;
      u.charge = 0;
    });
  },

  start: function () {
    if (this.running) return;
    this.running = true;
    var self = this;
    this.lastTs = Date.now();
    this.loop();
  },

  loop: function () {
    if (!this.running) return;
    var now = Date.now();
    var dt = Math.min(50, now - this.lastTs);
    this.lastTs = now;
    if (!this.paused) {
      this.update(dt * this.speedMode);
      this.draw();
    }
    var self = this;
    if (typeof this.canvas.requestAnimationFrame === 'function') {
      this.canvas.requestAnimationFrame(function () { self.loop(); });
    } else {
      this.rafId = setTimeout(function () { self.loop(); }, 16);
    }
  },

  destroy: function () {
    this.running = false;
    if (this.rafId) clearTimeout(this.rafId);
  },

  // ------------------------------------------------------------- 更新
  update: function (dt) {
    this.time += dt;
    var i;

    // 待机呼吸
    for (i = 0; i < this.units.length; i++) {
      var u = this.units[i];
      u.bob += dt / 1000 * 2.2;
      if (u.state === 'idle') {
        u.x += (u.homeX - u.x) * Math.min(1, dt / 120);
        u.y += (u.homeY - u.y) * Math.min(1, dt / 120);
      }
      if (u.hurtFlash > 0) u.hurtFlash = Math.max(0, u.hurtFlash - dt / 260);
      if (u.dead) {
        u.deadT = Math.min(1, u.deadT + dt / 700);
        u.y = u.homeY + u.deadT * 26;
      }
      // 血条缓动
      u.hpShown += (u.hp - u.hpShown) * Math.min(1, dt / 260);
    }

    // 演出推进
    if (this.phase === 'intro') {
      this.introTimer += dt;
      if (this.introTimer > 900) {
        this.phase = 'fight';
        this.nextAction();
      }
    } else if (this.phase === 'fight') {
      this.actionTimer += dt;
      if (this.pendingAction) {
        if (this.actionTimer >= this.pendingAction.dur) {
          this.pendingAction = null;
          this.actionTimer = 0;
          this.nextAction();
        }
      } else if (this.actionTimer > 260) {
        this.nextAction();
      }
    }

    // 特效生命周期
    for (i = this.particles.length - 1; i >= 0; i--) {
      var p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt / 1000;
      p.y += p.vy * dt / 1000;
      p.vy += (p.g || 0) * dt / 1000;
      p.vx *= 0.99;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (i = this.slashes.length - 1; i >= 0; i--) {
      var s = this.slashes[i];
      s.life -= dt;
      if (s.life <= 0) this.slashes.splice(i, 1);
    }
    for (i = this.effects.length - 1; i >= 0; i--) {
      var e = this.effects[i];
      e.life -= dt;
      e.t = 1 - e.life / e.max;
      if (e.type === 'beam' && e.target) {
        e.targetX = e.target.x;
        e.targetY = e.target.y - 40;
      }
      if (e.life <= 0) this.effects.splice(i, 1);
    }
    for (i = this.floaters.length - 1; i >= 0; i--) {
      var f = this.floaters[i];
      f.life -= dt;
      f.y -= dt / 1000 * 46;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }

    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt / 260);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt / 200);
  },

  nextAction: function () {
    if (this.stepIndex >= this.steps.length) {
      this.finish();
      return;
    }
    var step = this.steps[this.stepIndex];
    if (this.actionIndex >= step.actions.length) {
      this.stepIndex++;
      this.actionIndex = 0;
      if (this.stepIndex >= this.steps.length) { this.finish(); return; }
      step = this.steps[this.stepIndex];
    }
    var act = step.actions[this.actionIndex++];
    this.playAction(act, step.no);
  },

  unitByKey: function (key) {
    for (var i = 0; i < this.units.length; i++) {
      if (this.units[i].key === key) return this.units[i];
    }
    return null;
  },

  playAction: function (act, roundNo) {
    var self = this;
    var actor = this.unitByKey(act.actorKey);
    var target = this.unitByKey(act.targetKey);
    var dur = 520;

    this.onAction({
      roundNo: roundNo, type: act.type, actor: actor ? actor.name : '',
      target: act.targetName, value: act.value, crit: act.crit,
      text: this.describe(act, actor)
    });

    if (act.type === 'death') {
      var dead = target || actor;
      if (dead) {
        dead.dead = true;
        dead.deadT = 0;
        dead.state = 'dead';
        this.burst(dead.x, dead.y - 30, 14, dead.hp < 0 ? '#b02e28' : '#6d6a63', 120);
      }
      this.pendingAction = { dur: 420 };
      return;
    }

    if (act.type === 'heal') {
      if (target) {
        target.hp = Math.min(target.maxHp, target.hp + act.value);
        target.state = 'cast';
        target.stateT = 0;
        this.ring(target.x, target.y - 10, '#9fd6a8', 1);
        this.floatText(target.x, target.y - 70, '+' + act.value, '#9fd6a8', false);
        this.spawnParticles(target.x, target.y - 20, 14, '#c8f0cc', 'up');
      }
      this.pendingAction = { dur: 560 };
      return;
    }

    // 攻击 / 技能
    if (actor) {
      actor.state = act.type === 'skill' ? 'cast' : 'attack';
      actor.stateT = 0;
      actor.charge = 0;
    }
    if (target) {
      target.hp = Math.max(0, target.hp - act.value);
      target.hurtFlash = 1;
      target.state = 'hurt';
      target.stateT = 0;
      // 受击后退
      var dir = target.side === 'ally' ? -1 : 1;
      target.x = target.homeX + dir * 12;
    }

    // 生成特效
    this.spawnFx(act, actor, target);

    // 伤害数字
    if (target) {
      this.floatText(target.x, target.y - 80, String(act.value), act.crit ? '#ffcf4d' : '#ffffff', act.crit);
      if (act.crit) {
        this.shake = 1;
        this.flash = 0.55;
        this.flashColor = '#ffd76a';
      }
    }
    this.battleLog.push(this.describe(act, actor));

    dur = act.type === 'skill' ? 640 : 480;
    this.pendingAction = { dur: dur };
  },

  describe: function (act, actor) {
    var who = actor ? actor.name : '我军';
    if (act.type === 'heal') return who + ' 为 ' + act.targetName + ' 疗伤 +' + act.value;
    if (act.type === 'death') return act.targetName + ' 倒下了';
    if (act.type === 'skill') return who + ' 施展绝技，对 ' + act.targetName + ' 造成 ' + act.value + (act.crit ? ' 暴击' : '');
    return who + ' 挥兵直进，对 ' + act.targetName + ' 造成 ' + act.value;
  },

  // ------------------------------------------------------------- 特效生成
  spawnFx: function (act, actor, target) {
    var self = this;
    var color = act.color || '#e8d9b0';
    var ax = actor ? actor.x : this.width * 0.3;
    var ay = actor ? actor.y - 50 : this.height * 0.6;
    var tx = target ? target.x : this.width * 0.7;
    var ty = target ? target.y - 50 : this.height * 0.5;

    switch (act.fx) {
      case 'slash':
        // 双层交叉斩击弧
        this.slashes.push({
          x: tx, y: ty, life: 340, max: 340, t: 0,
          angle: actor && actor.side === 'ally' ? -0.55 : Math.PI - 0.55,
          color: color, scale: act.crit ? 1.75 : 1.2
        });
        if (act.crit) {
          this.slashes.push({
            x: tx, y: ty, life: 400, max: 400, t: 0,
            angle: (actor && actor.side === 'ally' ? 0.5 : Math.PI + 0.5),
            color: '#ffd76a', scale: 1.5
          });
        }
        // 命中冲击波
        this.effects.push({ type: 'shock', x: tx, y: ty, life: 380, max: 380, t: 0, color: color });
        this.burst(tx, ty, act.crit ? 26 : 15, color, act.crit ? 260 : 200);
        break;
      case 'stab':
        this.slashes.push({
          x: tx, y: ty, life: 280, max: 280, t: 0,
          angle: 0.25, color: '#e6eef5', scale: 1.05, thin: true
        });
        this.effects.push({ type: 'shock', x: tx, y: ty, life: 300, max: 300, t: 0, color: '#dfe8f0' });
        this.burst(tx, ty, 14, '#dfe8f0', 280);
        break;
      case 'shield':
        this.ring(tx, ty, '#9fb6c9', 1.25);
        this.effects.push({ type: 'shield', x: tx, y: ty, life: 520, max: 520, t: 0, color: '#9fb6c9' });
        this.burst(tx, ty, 16, '#9fb6c9', 170);
        break;
      case 'arcane':
        this.effects.push({
          type: 'rune', x: tx, y: ty, life: 680, max: 680, t: 0,
          r: 54, color: color, rot: 0
        });
        this.effects.push({ type: 'shock', x: tx, y: ty, life: 420, max: 420, t: 0, color: color });
        this.burst(tx, ty, 24, color, 240);
        break;
      case 'arrow':
        this.effects.push({
          type: 'arrow', x: ax, y: ay, tx: tx, ty: ty,
          life: 420, max: 420, t: 0, color: color
        });
        this.burst(tx, ty, 12, color, 200);
        break;
      case 'holy':
        this.effects.push({
          type: 'beam', x: ax, y: ay, target: target,
          life: 560, max: 560, t: 0, color: color
        });
        this.ring(tx, ty, '#9fd6a8', 1.1);
        if (target) this.spawnParticles(target.x, target.y - 20, 18, '#d8f0dc', 'up');
        break;
      default:
        this.burst(tx, ty, 12, color, 180);
    }

    // 技能起手：角色蓄力光球 + 地面法阵
    if (act.type === 'skill') {
      this.effects.push({
        type: 'swell', x: ax, y: ay, life: 480, max: 480, t: 0, color: color
      });
      this.effects.push({
        type: 'sigil', x: ax, y: actor ? actor.y : ay, life: 520, max: 520, t: 0, color: color
      });
    }
  },

  burst: function (x, y, count, color, speed) {
    for (var i = 0; i < count; i++) {
      var a = Math.random() * Math.PI * 2;
      var v = (speed || 150) * (0.35 + Math.random() * 0.75);
      this.particles.push({
        x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
        g: 420, life: 380 + Math.random() * 320, max: 700,
        size: 1.6 + Math.random() * 3.2, color: color
      });
    }
  },

  spawnParticles: function (x, y, count, color, dir) {
    for (var i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 40, y: y + (Math.random() - 0.5) * 30,
        vx: (Math.random() - 0.5) * 26, vy: dir === 'up' ? -40 - Math.random() * 50 : 0,
        g: dir === 'up' ? -18 : 0, life: 600 + Math.random() * 400, max: 1000,
        size: 1.8 + Math.random() * 2.6, color: color
      });
    }
  },

  ring: function (x, y, color, scale) {
    this.effects.push({
      type: 'ring', x: x, y: y, life: 460, max: 460, t: 0,
      r: 60 * (scale || 1), color: color
    });
  },

  floatText: function (x, y, text, color, crit) {
    this.floaters.push({
      x: x, y: y, text: text, color: color, crit: !!crit,
      life: 900, max: 900, vy: 46
    });
  },

  finish: function () {
    if (this.finished) return;
    this.finished = true;
    this.phase = 'finish';
    this.onFinish({ win: this.win });
  },

  // ------------------------------------------------------------- 绘制
  draw: function () {
    var ctx = this.ctx, W = this.width, H = this.height;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // 震屏
    if (this.shake > 0) {
      var amp = this.shake * 7;
      ctx.translate((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp);
    }

    this.drawBackground(ctx, W, H);
    this.drawGround(ctx, W, H);
    this.drawUnits(ctx);
    this.drawEffects(ctx);
    this.drawParticles(ctx);
    this.drawHealthBars(ctx);
    this.drawFloaters(ctx);

    // 全屏闪光
    if (this.flash > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.7, this.flash * 0.7);
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    ctx.restore();
  },

  drawBackground: function (ctx, W, H) {
    if (this.bgImage) {
      // 场景图按 cover 铺满
      var iw = this.bgImage.width, ih = this.bgImage.height;
      if (iw && ih) {
        var scale = Math.max(W / iw, H / ih) * 1.02;
        var dw = iw * scale, dh = ih * scale;
        ctx.drawImage(this.bgImage, (W - dw) / 2, (H - dh) / 2, dw, dh);
      }
    } else {
      var grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#2a2622');
      grad.addColorStop(1, '#4a423a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }
    // 视差云雾层
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#f2ead9';
    var drift = (this.time / 40) % (W + 260);
    for (var i = 0; i < 3; i++) {
      var cx = ((i * 420 + drift * (0.35 + i * 0.18)) % (W + 260)) - 130;
      var cy = H * (0.10 + i * 0.07);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 130 + i * 24, 24 + i * 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 飘落灰烬：让战场「活」起来
    ctx.save();
    ctx.globalAlpha = 0.5;
    for (var a2 = 0; a2 < 26; a2++) {
      var seed = a2 * 137.5;
      var ax = ((seed * 7.3 + this.time / 46 * (0.5 + (a2 % 5) * 0.22)) % (W + 40)) - 20;
      var ay = ((seed * 3.1 + this.time / 22 * (0.4 + (a2 % 3) * 0.3)) % (H + 40)) - 20;
      var asz = 0.9 + (a2 % 4) * 0.5;
      ctx.fillStyle = a2 % 3 === 0 ? 'rgba(226,206,168,0.7)' : 'rgba(180,168,150,0.55)';
      ctx.beginPath();
      ctx.arc(ax, ay, asz, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 暗角
    var vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, H * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(12,10,8,0.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  },

  drawGround: function (ctx, W, H) {
    var gy = H * 0.82;
    ctx.save();
    ctx.globalAlpha = 0.30;
    var g = ctx.createLinearGradient(0, gy - 24, 0, H);
    g.addColorStop(0, 'rgba(30,24,18,0)');
    g.addColorStop(1, 'rgba(24,19,14,0.85)');
    ctx.fillStyle = g;
    ctx.fillRect(0, gy - 24, W, H - gy + 24);
    ctx.restore();
  },

  drawUnits: function (ctx) {
    var i;
    // 先画敌方再画我方，保证我方在前
    var order = this.units.slice().sort(function (a, b) {
      if (a.side === b.side) return a.slot - b.slot;
      return a.side === 'enemy' ? -1 : 1;
    });
    for (i = 0; i < order.length; i++) {
      this.drawUnit(ctx, order[i]);
    }
  },

  drawUnit: function (ctx, u) {
    var img = u.image;
    var bobY = Math.sin(u.bob) * 2.4;
    var x = u.x, y = u.y + bobY;
    var w = 124 * u.scale, h = 124 * u.scale;

    // 影子
    ctx.save();
    ctx.globalAlpha = 0.32 * (1 - (u.dead ? u.deadT : 0));
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(x, u.homeY + 3, w * 0.30, w * 0.075, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 前冲 / 后仰偏移
    var ox = 0, oy = 0, rot = 0, alpha = 1;
    if (u.state === 'attack' || u.state === 'cast') {
      var p = Math.min(1, u.stateT / 220);
      var push = u.side === 'ally' ? 1 : -1;
      if (p < 0.45) {
        ox = push * 26 * (p / 0.45);
      } else {
        ox = push * 26 * (1 - (p - 0.45) / 0.55);
      }
      rot = push * 0.05 * Math.sin(p * Math.PI);
    } else if (u.state === 'hurt') {
      var hp2 = Math.min(1, u.stateT / 260);
      ox = (u.side === 'ally' ? -1 : 1) * 14 * (1 - hp2);
      rot = (u.side === 'ally' ? -1 : 1) * 0.10 * (1 - hp2);
    } else if (u.dead) {
      alpha = 1 - u.deadT;
      rot = (u.side === 'ally' ? -0.5 : 0.5) * u.deadT;
    }

    // 蓄力光晕
    if (u.state === 'cast') {
      var cp = Math.min(1, u.stateT / 260);
      ctx.save();
      ctx.globalAlpha = 0.35 * (1 - cp);
      var gr = ctx.createRadialGradient(x, y - 46, 4, x, y - 46, 60);
      gr.addColorStop(0, u.fx.color);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(x - 70, y - 116, 140, 140);
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x + ox, y + oy);
    ctx.rotate(rot);
    if (u.flip) ctx.scale(-1, 1);

    if (img && img.complete !== false && img.width) {
      ctx.drawImage(img, -w / 2, -h, w, h);
    } else {
      // 立绘未就绪时的占位：阵营色块
      ctx.fillStyle = u.fx.color;
      ctx.globalAlpha = alpha * 0.5;
      ctx.fillRect(-w / 2, -h, w, h);
      ctx.globalAlpha = alpha;
    }
    ctx.restore();

    // 受击红闪：离屏单独着色，只染角色像素，不影响背景
    if (u.hurtFlash > 0 && img && img.width) {
      var tinted = this.tinted(img, '#ff4a3a');
      if (tinted) {
        ctx.save();
        ctx.globalAlpha = alpha * u.hurtFlash * 0.85;
        ctx.translate(x + ox, y + oy);
        ctx.rotate(rot);
        if (u.flip) ctx.scale(-1, 1);
        ctx.drawImage(tinted, -w / 2, -h, w, h);
        ctx.restore();
      }
    }
  },

  /**
   * 生成角色受击着色图（离屏），只保留角色自身像素。
   * 结果按 (图, 颜色) 缓存，避免每帧重复合成。
   */
  tinted: function (img, color) {
    if (!this._tintCache) this._tintCache = {};
    var key = (img.src || img._id || 'img') + '|' + color;
    if (this._tintCache[key]) return this._tintCache[key];
    try {
      var w = img.width, h = img.height;
      var off = this.makeOffscreen(w, h);
      if (!off) return null;
      var octx = off.getContext('2d');
      octx.clearRect(0, 0, w, h);
      octx.drawImage(img, 0, 0);
      octx.globalCompositeOperation = 'source-atop';
      octx.fillStyle = color;
      octx.fillRect(0, 0, w, h);
      this._tintCache[key] = off;
      return off;
    } catch (e) {
      return null;
    }
  },

  drawEffects: function (ctx) {
    var i;
    for (i = 0; i < this.effects.length; i++) {
      var e = this.effects[i];
      var p = e.t;
      ctx.save();
      if (e.type === 'slash') {
        var s = this.slashes.indexOf(e);
        var sl = e;
        ctx.globalAlpha = Math.max(0, 1 - sl.t);
        ctx.translate(sl.x, sl.y);
        ctx.rotate(sl.angle + sl.t * 0.9);
        var scale = sl.scale * (0.7 + sl.t * 0.5);
        ctx.scale(scale, scale);
        ctx.strokeStyle = sl.color;
        ctx.lineCap = 'round';
        ctx.lineWidth = sl.thin ? 4 : 9;
        ctx.beginPath();
        ctx.moveTo(-34, 26);
        ctx.quadraticCurveTo(6, -34, 40, -16);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = sl.thin ? 1.6 : 3;
        ctx.beginPath();
        ctx.moveTo(-34, 26);
        ctx.quadraticCurveTo(6, -34, 40, -16);
        ctx.stroke();
      } else if (e.type === 'rune') {
        ctx.globalAlpha = 1 - p;
        ctx.translate(e.x, e.y);
        ctx.rotate(p * 2.2);
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, e.r * (0.5 + p * 0.7), 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        for (var k = 0; k < 6; k++) {
          var ang = k / 6 * Math.PI * 2;
          var px = Math.cos(ang) * e.r * 0.7, py = Math.sin(ang) * e.r * 0.7;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      } else if (e.type === 'arrow') {
        var ex = e.x + (e.tx - e.x) * p;
        var ey = e.y + (e.ty - e.y) * p - Math.sin(p * Math.PI) * 46;
        ctx.globalAlpha = 1 - p * 0.3;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.fillStyle = e.color;
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(Math.atan2(e.ty - e.y - Math.cos(p * Math.PI) * 46 * Math.PI, e.tx - e.x));
        ctx.beginPath();
        ctx.moveTo(9, 0); ctx.lineTo(-6, 4); ctx.lineTo(-6, -4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (e.type === 'beam') {
        var tx2 = e.target ? e.target.x : e.tx;
        var ty2 = e.target ? e.target.y - 40 : e.ty;
        ctx.globalAlpha = Math.sin(p * Math.PI);
        var bg = ctx.createLinearGradient(e.x, e.y, tx2, ty2);
        bg.addColorStop(0, 'rgba(255,255,255,0)');
        bg.addColorStop(0.5, e.color);
        bg.addColorStop(1, 'rgba(255,255,255,0.9)');
        ctx.strokeStyle = bg;
        ctx.lineWidth = 10 * Math.sin(p * Math.PI);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(tx2, ty2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      } else if (e.type === 'swell') {
        ctx.globalAlpha = (1 - p) * 0.6;
        var rr = 20 + p * 52;
        var sg = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, rr);
        sg.addColorStop(0, e.color);
        sg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sg;
        ctx.fillRect(e.x - rr, e.y - rr, rr * 2, rr * 2);
      } else if (e.type === 'shock') {
        // 命中冲击波：外扩圆环 + 内爆闪光
        ctx.globalAlpha = Math.max(0, 1 - p);
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 4 * (1 - p) + 1;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 12 + p * 62, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = Math.max(0, 1 - p) * 0.7;
        ctx.fillStyle = '#fff8e8';
        ctx.beginPath();
        ctx.arc(e.x, e.y, 8 * (1 - p), 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'sigil') {
        // 地面法阵：双环 + 放射刻线
        ctx.globalAlpha = Math.max(0, 1 - p) * 0.85;
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(p * 1.1);
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(0, 0, 52 * (0.55 + p * 0.5), 17 * (0.55 + p * 0.5), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, 0, 36 * (0.55 + p * 0.5), 12 * (0.55 + p * 0.5), 0, 0, Math.PI * 2);
        ctx.stroke();
        for (var sg2 = 0; sg2 < 8; sg2++) {
          var sa = sg2 / 8 * Math.PI * 2 + p * 1.6;
          ctx.beginPath();
          ctx.moveTo(Math.cos(sa) * 18, Math.sin(sa) * 6.5);
          ctx.lineTo(Math.cos(sa) * 50, Math.sin(sa) * 17);
          ctx.stroke();
        }
        ctx.restore();
      } else if (e.type === 'shield') {
        // 护盾：六边形光罩
        ctx.globalAlpha = Math.max(0, 1 - p) * 0.8;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (var hx = 0; hx <= 6; hx++) {
          var ha = hx / 6 * Math.PI * 2 - Math.PI / 2;
          var hpx = e.x + Math.cos(ha) * 40 * (0.7 + p * 0.45);
          var hpy = e.y + Math.sin(ha) * 52 * (0.7 + p * 0.45);
          if (hx === 0) ctx.moveTo(hpx, hpy); else ctx.lineTo(hpx, hpy);
        }
        ctx.closePath();
        ctx.stroke();
      } else if (e.type === 'ring') {
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r * (0.3 + p * 0.9), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 斩击弧单独绘制（生命周期独立）
    for (i = 0; i < this.slashes.length; i++) {
      var sl2 = this.slashes[i];
      var tp = 1 - sl2.life / sl2.max;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - tp);
      ctx.translate(sl2.x, sl2.y);
      ctx.rotate(sl2.angle + tp * 0.9);
      var sc = sl2.scale * (0.7 + tp * 0.5);
      ctx.scale(sc, sc);
      ctx.lineCap = 'round';
      ctx.strokeStyle = sl2.color;
      ctx.lineWidth = sl2.thin ? 4 : 9;
      ctx.beginPath();
      ctx.moveTo(-34, 26);
      ctx.quadraticCurveTo(6, -34, 40, -16);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = sl2.thin ? 1.6 : 3;
      ctx.stroke();
      ctx.restore();
    }
  },

  drawParticles: function (ctx) {
    for (var i = 0; i < this.particles.length; i++) {
      var p = this.particles[i];
      var a = Math.max(0, p.life / p.max);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + a * 0.8), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  },

  drawHealthBars: function (ctx) {
    for (var i = 0; i < this.units.length; i++) {
      var u = this.units[i];
      if (u.dead && u.deadT > 0.85) continue;
      var bw = 54, bh = 6;
      var bx = u.x - bw / 2, by = u.y - 132 * u.scale;
      var ratio = u.maxHp > 0 ? Math.max(0, u.hpShown / u.maxHp) : 0;
      ctx.save();
      ctx.globalAlpha = u.dead ? 1 - u.deadT : 1;
      // 描边底
      ctx.fillStyle = 'rgba(0,0,0,0.62)';
      ctx.fillRect(bx - 1.5, by - 1.5, bw + 3, bh + 3);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = u.side === 'ally' ? '#7fc79a' : '#d1645a';
      ctx.fillRect(bx, by, bw * ratio, bh);
      // 名称（带底衬，避免和背景糊在一起）
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      var label = u.name;
      var tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(12,10,8,0.72)';
      ctx.fillRect(u.x - tw / 2 - 4, by - 16, tw + 8, 14);
      ctx.fillStyle = u.side === 'ally' ? '#e6f2e8' : '#f6dcd6';
      ctx.fillText(label, u.x, by - 5);
      ctx.restore();
    }
  },

  drawFloaters: function (ctx) {
    for (var i = 0; i < this.floaters.length; i++) {
      var f = this.floaters[i];
      var a = Math.max(0, f.life / f.max);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = f.color;
      ctx.textAlign = 'center';
      ctx.font = (f.crit ? 'bold 26px sans-serif' : 'bold 18px sans-serif');
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }
};

module.exports = BattleRenderer;
