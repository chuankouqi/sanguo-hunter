/**
 * 《三国猎人》游戏逻辑层 —— 全单机本地存档
 * 核心：离线挂机结算 / 自动战斗引擎 / 抽卡保底 / 养成 / 装备强化与一键继承
 *      / 英灵塔 / 竞技场 NPC 演算 / 世界 BOSS / 条件礼包 / 剧情分支
 */
var D = require('./data.js');

var STORAGE_KEY = 'sanguo_hunter_save_v1';
var SAVE_VERSION = 3;

// ---------------------------------------------------------------- 存档
function defaultState() {
  var st = {
    version: SAVE_VERSION,
    createdAt: Date.now(),
    lastSeen: Date.now(),
    lastIdleAt: Date.now(),
    player: { level: 1, exp: 0, name: '无名猎将' },
    res: { gold: 3000, silver: 8000, iron: 600, soul: 200, ticket: 10, jade: 30 },
    cards: [],            // {uid, id, level, star, hp, atk, def, speed, equip:{weapon,toy,rune}, skillLv, skillPoints}
    lineup: [],           // 5 个站位索引
    progress: { highestCleared: -1, chapter: 0, tower: 0, arena: { wins: 0, losses: 0, rank: 0 }, bossKilled: {} },
    gacha: { pity: 0, total: 0, guaranteed: false },
    idle: { hours: 4, claimed: 0, totalEarned: 0 },
    stats: { wins: 0, losses: 0, draws: 0, upgrades: 0, equips: 0, idleClaims: 0, towerClears: 0, arenaWins: 0, bossKills: 0, choices: 0, goldHeroes: 0 },
    quests: { daily: {}, growth: {} },
    gifts: {},
    stories: {},
    codes: {},
    achievements: {},
    settings: { autoBattle: true, animation: true, sound: false },
    uid: 1
  };
  return st;
}

function readStore() {
  try {
    var raw = wx.getStorageSync(STORAGE_KEY);
    if (!raw) return null;
    if (typeof raw === 'string') raw = JSON.parse(raw);
    return raw;
  } catch (e) {
    return null;
  }
}

function saveState(state) {
  try {
    wx.setStorageSync(STORAGE_KEY, JSON.stringify(state));
  } catch (e) { /* 存档失败不阻塞游戏 */ }
}

function migrate(state) {
  var base = defaultState();
  if (!state) return base;
  // 逐字段补齐，兼容旧档
  Object.keys(base).forEach(function (k) {
    if (state[k] === undefined || state[k] === null) state[k] = base[k];
  });
  Object.keys(base.res).forEach(function (k) {
    if (typeof state.res[k] !== 'number') state.res[k] = base.res[k];
  });
  Object.keys(base.stats).forEach(function (k) {
    if (typeof state.stats[k] !== 'number') state.stats[k] = base.stats[k];
  });
  Object.keys(base.progress).forEach(function (k) {
    if (state.progress[k] === undefined) state.progress[k] = base.progress[k];
  });
  state.version = SAVE_VERSION;
  return state;
}

function loadState() {
  var s = migrate(readStore());
  if (!s.cards.length) seedCards(s);
  s.lastSeen = Date.now();
  return s;
}

// ---------------------------------------------------------------- 初始武将
function seedCards(state) {
  // 开局白送：一名猛将 + 一名守卫 + 一名医者，保证能开图
  ['caocao', 'xiahou', 'huatuo'].forEach(function (id) {
    var h = D.HERO_MAP[id];
    if (h) state.cards.push(makeCard(state, h));
  });
  state.lineup = [state.cards[0].uid, state.cards[1].uid, -1, -1, state.cards[2].uid];
}

function makeCard(state, hero) {
  return {
    uid: state.uid++,
    id: hero.id,
    level: 1,
    star: 1,
    exp: 0,
    hp: hero.hp,
    atk: hero.atk,
    def: hero.def,
    speed: hero.speed,
    equip: { weapon: null, toy: null, rune: null },
    skillLv: 1,
    skillPoints: 0
  };
}

// ---------------------------------------------------------------- 工具
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function rnd(n) { return Math.floor(Math.random() * n); }
function pick(arr) { return arr[rnd(arr.length)]; }
function now() { return Date.now(); }
function fmtNum(n) {
  n = Math.floor(n);
  if (n >= 100000000) return (n / 100000000).toFixed(2) + '亿';
  if (n >= 10000) return (n / 10000).toFixed(1) + '万';
  return '' + n;
}
function fmtTime(ms) {
  var s = Math.floor(ms / 1000);
  var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  if (h > 0) return h + ' 小时 ' + m + ' 分';
  if (m > 0) return m + ' 分钟';
  return s + ' 秒';
}

// ---------------------------------------------------------------- 战力计算
function cardBase(card) {
  var h = D.HERO_MAP[card.id];
  if (!h) return { atk: 0, hp: 0, def: 0, speed: 0 };
  var lv = card.level;
  var starMul = 1 + (card.star - 1) * 0.08;
  var atk = h.atk * (1 + (lv - 1) * 0.09) * starMul;
  var hp = h.hp * (1 + (lv - 1) * 0.08) * starMul;
  var def = h.def * (1 + (lv - 1) * 0.07) * starMul;
  var speed = h.speed * (1 + (card.star - 1) * 0.03);
  // 装备加成
  var eq = calcEquipBonus(card);
  atk += eq.atk; hp += eq.hp; def += eq.def; speed += eq.speed;
  // 职业系数
  var cls = D.CLASSES[h.classId];
  atk *= cls.atkMul; hp *= cls.hpMul; def *= cls.defMul;
  return { atk: Math.round(atk), hp: Math.round(hp), def: Math.round(def), speed: Math.round(speed) };
}

function calcEquipBonus(card) {
  var out = { atk: 0, hp: 0, def: 0, speed: 0 };
  if (!card.equip) return out;
  Object.keys(card.equip).forEach(function (slot) {
    var eid = card.equip[slot];
    if (!eid) return;
    var eq = null;
    D.EQUIPMENT.forEach(function (e) { if (e.id === eid) eq = e; });
    if (!eq) return;
    var lv = card.equipLv && card.equipLv[slot] ? card.equipLv[slot] : 0;
    var mul = 1 + lv * 0.18;
    if (eq.bonus.atk) out.atk += eq.bonus.atk * mul;
    if (eq.bonus.hp) out.hp += eq.bonus.hp * mul;
    if (eq.bonus.def) out.def += eq.bonus.def * mul;
    if (eq.bonus.speed) out.speed += eq.bonus.speed * mul;
  });
  return out;
}

function activeBindings(state) {
  var on = {};
  state.cards.forEach(function (c) { on[c.uid] = true; });
  var ids = state.lineup.filter(function (u) { return u >= 0 && on[u]; })
    .map(function (u) {
      var c = findCard(state, u);
      return c ? c.id : null;
    }).filter(Boolean);
  return D.BINDINGS.map(function (b) {
    var hit = b.ids.filter(function (id) { return ids.indexOf(id) >= 0; }).length;
    var active = hit >= b.ids.length;
    return {
      id: b.id, name: b.name, desc: b.desc, icon: b.icon,
      hit: hit, need: b.ids.length, active: active,
      bonus: active ? b.bonus : 0,
      members: b.ids.map(function (id) {
        var h = D.HERO_MAP[id];
        return { id: id, name: h ? h.name : id, inTeam: ids.indexOf(id) >= 0 };
      })
    };
  });
}

function calcTeamPower(state) {
  var total = 0;
  state.lineup.forEach(function (uid) {
    if (uid < 0) return;
    var c = findCard(state, uid);
    if (!c) return;
    var b = cardBase(c);
    total += Math.round(b.atk * 2.2 + b.hp * 0.55 + b.def * 1.6 + b.speed * 6);
  });
  var bindBonus = 0;
  activeBindings(state).forEach(function (b) { if (b.active) bindBonus += b.bonus; });
  total = Math.round(total * (1 + bindBonus));
  return total;
}

function findCard(state, uid) {
  for (var i = 0; i < state.cards.length; i++) if (state.cards[i].uid === uid) return state.cards[i];
  return null;
}

// ---------------------------------------------------------------- 战斗引擎
/**
 * 返回 {win, rounds:[{no, events:[...]}], power, enemyPower}
 * events: {type:'attack'|'skill'|'heal'|'buff'|'death'|'critical', actor, target, value, text}
 */
function simulate(allyCards, enemyList, seedPower) {
  var rndSeed = now() % 100000;
  function R() { rndSeed = (rndSeed * 1103515245 + 12345) & 0x7fffffff; return rndSeed / 0x7fffffff; }
  function RInt(n) { return Math.floor(R() * n); }

  var allies = allyCards.map(function (c) {
    var h = D.HERO_MAP[c.id];
    var b = cardBase(c);
    return {
      uid: c.uid, name: h.name, cls: h.classId, art: h.art, faction: h.faction,
      atk: b.atk, hp: b.hp, maxHp: b.hp, def: b.def, speed: b.speed,
      skill: h.skill, title: h.title, alive: true
    };
  });
  var enemies = enemyList.map(function (e, i) {
    var cls = D.CLASSES[e.classId] || D.CLASSES.war;
    return {
      name: e.name, cls: e.classId, atk: e.atk, hp: e.hp, maxHp: e.hp,
      def: e.def, speed: e.speed, alive: true, boss: !!e.boss,
      faction: e.faction || '群', art: e.art,
      skill: e.skill || (e.name + ' 猛攻'), title: e.title || '敌将'
    };
  });

  var rounds = [];
  var allyPower = allies.reduce(function (s, a) { return s + a.atk * 2 + a.hp * 0.5; }, 0);
  var enemyPower = enemies.reduce(function (s, e) { return s + e.atk * 2 + e.hp * 0.5; }, 0);
  var turn = 0;
  var maxRounds = 18;

  function sortBySpeed(list) {
    return list.slice().sort(function (x, y) { return y.speed - x.speed; });
  }

  while (turn < maxRounds) {
    turn++;
    var events = [];
    var order = sortBySpeed(allies.filter(function (a) { return a.alive; })
      .map(function (a) { return { side: 'a', u: a }; })
      .concat(enemies.filter(function (e) { return e.alive; }).map(function (e) { return { side: 'e', u: e }; })));

    order.forEach(function (entry) {
      if (!entry.u.alive) return;
      var isAlly = entry.side === 'a';
      var me = entry.u;
      var foes = (isAlly ? enemies : allies).filter(function (x) { return x.alive; });
      if (!foes.length) return;

      // 治疗型职业优先治疗
      if (isAlly && me.cls === 'medic') {
        var hurt = allies.filter(function (a) { return a.alive && a.hp < a.maxHp; });
        if (hurt.length && R() < 0.72) {
          var t = hurt.sort(function (a, b) { return a.hp / a.maxHp - b.hp / b.maxHp; })[0];
          var heal = Math.round(me.atk * 1.6 + t.maxHp * 0.12);
          t.hp = Math.min(t.maxHp, t.hp + heal);
          events.push({ type: 'heal', actor: me.name, target: t.name, value: heal, text: me.name + ' 为 ' + t.name + ' 疗伤 +' + heal });
          return;
        }
      }
      // 守卫职业嘲讽
      if (isAlly && me.cls === 'guard' && R() < 0.5 && foes.length > 1) {
        var focus = foes[0];
        var dmg = Math.round(me.atk * 0.55 * (100 / (100 + focus.def)));
        focus.hp -= dmg;
        events.push({ type: 'attack', actor: me.name, target: focus.name, value: dmg, text: me.name + ' 挺身而出，硬撼 ' + focus.name });
        if (focus.hp <= 0) { focus.alive = false; events.push({ type: 'death', actor: me.name, target: focus.name, text: focus.name + ' 倒下了' }); }
        return;
      }

      // 普通攻击或技能
      var useSkill = R() < 0.34;
      var target = pick(foes);
      var mult = useSkill ? 1.85 : 1.0;
      var crit = R() < (me.cls === 'assassin' ? 0.28 : 0.14);
      var dmg = Math.round(me.atk * mult * (100 / (100 + target.def)) * (0.9 + R() * 0.25));
      if (crit) dmg = Math.round(dmg * 1.65);
      if (useSkill && me.cls === 'mage') {
        // 群体谋略
        foes.forEach(function (f) {
          var d = Math.round(dmg * 0.62);
          f.hp -= d;
        });
        events.push({ type: 'skill', actor: me.name, target: '全体', value: dmg, crit: crit, text: me.name + ' 施展「' + String(me.skill).split('：')[0] + '」，' + foes.length + ' 名敌将受创' });
        foes.forEach(function (f) {
          if (f.hp <= 0 && f.alive) { f.alive = false; events.push({ type: 'death', actor: me.name, target: f.name, text: f.name + ' 倒下了' }); }
        });
      } else {
        target.hp -= dmg;
        events.push({
          type: useSkill ? 'skill' : 'attack', actor: me.name, target: target.name,
          value: dmg, crit: crit,
          text: me.name + (useSkill ? ' 施展「' + String(me.skill).split('：')[0] + '」' : ' 挥兵直进') + '，对 ' + target.name + ' 造成 ' + dmg + (crit ? ' 点暴击伤害' : ' 点伤害')
        });
        if (target.hp <= 0) { target.alive = false; events.push({ type: 'death', actor: me.name, target: target.name, text: target.name + ' 倒下了' }); }
      }
    });

    rounds.push({ no: turn, events: events });
    if (!enemies.some(function (e) { return e.alive; })) break;
    if (!allies.some(function (a) { return a.alive; })) break;
  }

  var win = !enemies.some(function (e) { return e.alive; });
  return {
    win: win, rounds: rounds,
    allyPower: Math.round(allyPower), enemyPower: Math.round(enemyPower),
    allies: allies, enemies: enemies
  };
}

function lineupCards(state) {
  return state.lineup.map(function (uid) {
    if (uid < 0) return null;
    var c = findCard(state, uid);
    return c;
  }).filter(Boolean);
}

function makeEnemyPack(power, count, chapter, boss) {
  var list = [];
  var total = power;
  // 敌方阵营：越靠后的关卡越偏向群雄，视觉上更有压迫感
  var pool = ['蜀', '魏', '吴', '群'];
  for (var i = 0; i < count; i++) {
    var share = (i === count - 1) ? total : Math.round(total * (0.4 + Math.random() * 0.2));
    total -= share;
    if (total < 0) total = 0;
    var hero = pick(D.HEROES.filter(function (h) { return h.rarity <= 3; }));
    if (!hero) hero = D.HEROES[0];
    var faction = boss ? '群' : pool[(chapter + i) % pool.length];
    var facStyle = D.FACTION_STYLE[faction];
    list.push({
      name: hero.name + (count > 1 ? ' ' + '甲乙丙丁戊'[i] : ''),
      classId: hero.classId,
      faction: faction,
      art: '/assets/sprites/' + hero.classId + '_' + facStyle.key + '.webp',
      atk: Math.round(share * 0.11),
      hp: Math.round(share * 0.55),
      def: Math.round(share * 0.022),
      speed: 40 + rnd(60),
      boss: !!boss
    });
  }
  return list;
}

// ---------------------------------------------------------------- 主线战斗
function fightStage(state, stageIndex) {
  var stage = D.STAGES[stageIndex];
  if (!stage) return { ok: false, msg: '关卡不存在' };
  var team = lineupCards(state);
  if (!team.length) return { ok: false, msg: '请先布阵' };
  var power = calcTeamPower(state);
  var enemyCount = stage.boss ? 5 : 3;
  var pack = makeEnemyPack(stage.power, enemyCount, stage.chapterIndex, stage.boss);
  var result = simulate(team, pack, stage.power);

  if (result.win) {
    state.progress.highestCleared = Math.max(state.progress.highestCleared, stage.index);
    state.progress.chapter = Math.floor((stage.index + 1) / 10);
    state.stats.wins++;
    state.player.exp += stage.exp;
    while (state.player.exp >= expNeed(state.player.level)) {
      state.player.exp -= expNeed(state.player.level);
      state.player.level++;
    }
    grant(state, 'gold', stage.gold);
    grant(state, 'silver', stage.silver);
    grant(state, 'soul', stage.soul);
    grant(state, 'iron', stage.iron);
    bumpQuest(state, 'wins', 1);
    bumpQuest(state, 'power', 0);
    checkQuests(state);
  } else {
    state.stats.losses++;
  }
  saveState(state);
  return {
    ok: true, win: result.win, rounds: result.rounds,
    stage: stage, power: power, enemyPower: result.enemyPower,
    rewards: result.win ? { gold: stage.gold, silver: stage.silver, soul: stage.soul, iron: stage.iron, exp: stage.exp } : null
  };
}

function expNeed(level) { return Math.round(80 * Math.pow(level, 1.45)); }

// ---------------------------------------------------------------- 扫荡
function sweepStage(state, stageIndex, times) {
  var stage = D.STAGES[stageIndex];
  if (!stage) return { ok: false, msg: '关卡不存在' };
  if (state.progress.highestCleared < stage.index) return { ok: false, msg: '尚未通关，无法扫荡' };
  times = times || 1;
  var power = calcTeamPower(state);
  if (power < stage.power * 0.85) return { ok: false, msg: '战力不足，扫荡有风险' };
  var winCount = 0;
  for (var i = 0; i < times; i++) {
    if (power >= stage.power) { winCount++; }
    else if (Math.random() < 0.6) { winCount++; }
  }
  var got = { gold: 0, silver: 0, soul: 0, iron: 0, exp: 0 };
  for (var j = 0; j < winCount; j++) {
    got.gold += stage.gold; got.silver += stage.silver; got.soul += stage.soul; got.iron += stage.iron; got.exp += stage.exp;
  }
  grant(state, 'gold', got.gold);
  grant(state, 'silver', got.silver);
  grant(state, 'soul', got.soul);
  grant(state, 'iron', got.iron);
  state.player.exp += got.exp;
  state.stats.wins += winCount;
  bumpQuest(state, 'wins', winCount);
  checkQuests(state);
  saveState(state);
  return { ok: true, wins: winCount, times: times, got: got };
}

// ---------------------------------------------------------------- 挂机（离线结算）
function idleState(state) {
  var maxH = state.idle.hours;
  var elapsed = now() - (state.lastIdleAt || now());
  if (elapsed < 0) elapsed = 0;
  var capped = Math.min(elapsed, maxH * 3600 * 1000);
  var hours = capped / 3600000;
  var rate = D.IDLE.baseRate;
  var gain = {
    silver: Math.floor(hours * D.IDLE.perHour.silver * rate),
    iron: Math.floor(hours * D.IDLE.perHour.iron * rate),
    gold: Math.floor(hours * D.IDLE.perHour.gold * rate)
  };
  // 离线自动推图：按战力估算可推关数
  var pushInfo = null;
  if (D.IDLE.autoPush && elapsed > 60000) {
    var power = calcTeamPower(state);
    var next = state.progress.highestCleared + 1;
    var pushed = 0;
    var gained = { gold: 0, silver: 0, soul: 0, iron: 0 };
    while (next < D.STAGES.length && pushed < 40) {
      var st = D.STAGES[next];
      if (power < st.power * 0.8) break;
      pushed++;
      gained.gold += st.gold; gained.silver += st.silver; gained.soul += st.soul; gained.iron += st.iron;
      state.progress.highestCleared = next;
      state.progress.chapter = Math.floor((next + 1) / 10);
      next++;
    }
    if (pushed > 0) {
      grant(state, 'gold', gained.gold);
      grant(state, 'silver', gained.silver);
      grant(state, 'soul', gained.soul);
      grant(state, 'iron', gained.iron);
      state.stats.wins += pushed;
      pushInfo = { count: pushed, from: next - pushed, to: next - 1 };
    }
  }
  return { elapsed: elapsed, capped: capped, hours: hours, maxHours: maxH, gain: gain, pushInfo: pushInfo };
}

function claimIdle(state) {
  var info = idleState(state);
  if (info.capped < 60000) return { ok: false, msg: '挂机时间太短，稍后再来' };
  grant(state, 'silver', info.gain.silver);
  grant(state, 'iron', info.gain.iron);
  grant(state, 'gold', info.gain.gold);
  state.idle.totalEarned += info.gain.silver + info.gain.iron + info.gain.gold;
  state.idle.claimed++;
  state.stats.idleClaims++;
  state.lastIdleAt = now();
  bumpQuest(state, 'idle', 1);
  checkQuests(state);
  saveState(state);
  return { ok: true, info: info };
}

function upgradeIdle(state) {
  if (state.idle.hours >= D.IDLE.maxHoursMax) return { ok: false, msg: '挂机时长已至上限' };
  var cost = D.IDLE.upgradeCost.amount;
  if (state.res.jade < cost) return { ok: false, msg: '青玉符不足（需 ' + cost + '）' };
  state.res.jade -= cost;
  state.idle.hours += D.IDLE.upgradeCost.step;
  saveState(state);
  return { ok: true, hours: state.idle.hours };
}

// ---------------------------------------------------------------- 资源
function grant(state, type, amount) {
  if (!amount || amount <= 0) return;
  if (state.res[type] === undefined) state.res[type] = 0;
  state.res[type] += amount;
}

function spend(state, cost) {
  for (var k in cost) {
    if ((state.res[k] || 0) < cost[k]) return false;
  }
  for (var k2 in cost) state.res[k2] -= cost[k2];
  return true;
}

// ---------------------------------------------------------------- 招募抽卡
function rollRarity(state, tenPull) {
  // 保底：50 抽必出金色
  if (state.gacha.pity >= D.GACHA.pity - 1) { state.gacha.pity = 0; return 5; }
  var r = Math.random() * 100;
  var acc = 0;
  var table = [
    [5, D.RARITY[5].rate],
    [4, D.RARITY[4].rate],
    [3, D.RARITY[3].rate],
    [2, D.RARITY[2].rate],
    [1, D.RARITY[1].rate]
  ];
  for (var i = 0; i < table.length; i++) {
    acc += table[i][1];
    if (r < acc) {
      // 首次十连必出紫色以上
      if (tenPull && !state.gacha.guaranteed && table[i][0] >= 4) {
        state.gacha.guaranteed = true;
        return table[i][0];
      }
      return table[i][0];
    }
  }
  return 1;
}

function grantCardByRarity(state, rarity) {
  var pool = D.HEROES.filter(function (h) { return h.rarity === rarity; });
  if (!pool.length) pool = D.HEROES.filter(function (h) { return h.rarity <= rarity; });
  var hero = pick(pool);
  // 已有则转将魂
  var owned = state.cards.some(function (c) { return c.id === hero.id; });
  if (owned) {
    var soul = D.RARITY[rarity].soul;
    grant(state, 'soul', soul);
    return { hero: hero, dup: true, soul: soul };
  }
  var card = makeCard(state, hero);
  state.cards.push(card);
  if (rarity === 5) state.stats.goldHeroes = state.cards.filter(function (c) { return D.HERO_MAP[c.id].rarity === 5; }).length;
  return { hero: hero, dup: false, card: card };
}

function performDraw(state, count, useTicket) {
  count = count || 1;
  var cost = count >= 10 ? { jade: 10 } : { ticket: 1 };
  if (useTicket) {
    if (count >= 10) {
      // 十连允许券 jade 混用：优先券
      if (state.res.ticket >= 10) cost = { ticket: 10 };
      else if (state.res.jade >= 10) cost = { jade: 10 };
      else if (state.res.ticket >= 1 && state.res.jade >= 9) cost = { ticket: 1, jade: 9 };
      else return { ok: false, msg: '招募券或青玉符不足' };
    } else {
      if (state.res.ticket >= 1) cost = { ticket: 1 };
      else if (state.res.jade >= 10) cost = { jade: 10 };
      else return { ok: false, msg: '招募券不足' };
    }
  }
  if (!spend(state, cost)) return { ok: false, msg: '资源不足' };

  var results = [];
  var tenPull = count >= 10;
  for (var i = 0; i < count; i++) {
    var rarity = rollRarity(state, tenPull);
    state.gacha.pity++;
    if (rarity >= 4) state.gacha.pity = 0;
    state.gacha.total++;
    state.stats.draws++;
    var r = grantCardByRarity(state, rarity);
    r.rarity = rarity;
    results.push(r);
  }
  // 十连保底：若最高只到蓝色，把其中一张提升为紫色（不改变数量）
  if (tenPull) {
    var maxIdx = -1, maxR = 0;
    results.forEach(function (r, i) { if (r.rarity > maxR) { maxR = r.rarity; maxIdx = i; } });
    if (maxR < 4) {
      var pool4 = D.HEROES.filter(function (h) { return h.rarity === 4; });
      var hero4 = pool4.length ? pick(pool4) : D.HEROES[0];
      var owned4 = state.cards.some(function (c) { return c.id === hero4.id; });
      if (owned4) {
        var s4 = D.RARITY[4].soul;
        grant(state, 'soul', s4);
        results[maxIdx] = { hero: hero4, dup: true, soul: s4, rarity: 4 };
      } else {
        var card4 = makeCard(state, hero4);
        state.cards.push(card4);
        results[maxIdx] = { hero: hero4, dup: false, card: card4, rarity: 4 };
      }
    }
  }
  bumpQuest(state, 'draws', count);
  checkQuests(state);
  saveState(state);
  return { ok: true, results: results, count: count };
}

// ---------------------------------------------------------------- 养成
function upgradeCost(card) {
  var lv = card.level;
  return {
    silver: Math.round(180 * Math.pow(lv, 1.32)),
    iron: Math.round(12 * Math.pow(lv, 1.22))
  };
}

function upgradeCard(state, uid, times) {
  var card = findCard(state, uid);
  if (!card) return { ok: false, msg: '武将不存在' };
  times = times || 1;
  var done = 0, used = { silver: 0, iron: 0 };
  for (var i = 0; i < times; i++) {
    if (card.level >= 200) break;
    var cost = upgradeCost(card);
    if (state.res.silver < cost.silver || state.res.iron < cost.iron) break;
    state.res.silver -= cost.silver; state.res.iron -= cost.iron;
    used.silver += cost.silver; used.iron += cost.iron;
    card.level++;
    done++;
  }
  if (!done) return { ok: false, msg: '资源不足或已满级' };
  state.stats.upgrades += done;
  bumpQuest(state, 'upgrades', done);
  checkQuests(state);
  saveState(state);
  return { ok: true, done: done, card: card, used: used };
}

function starCost(card) {
  var s = card.star;
  return { soul: Math.round(D.RARITY[D.HERO_MAP[card.id].rarity].soul * (1 + (s - 1) * 0.9)), iron: Math.round(80 * Math.pow(s, 1.5)) };
}

function starUpCard(state, uid) {
  var card = findCard(state, uid);
  if (!card) return { ok: false, msg: '武将不存在' };
  if (card.star >= 7) return { ok: false, msg: '已达最高星级' };
  var cost = starCost(card);
  if (state.res.soul < cost.soul) return { ok: false, msg: '将魂不足（需 ' + cost.soul + '）' };
  if (state.res.iron < cost.iron) return { ok: false, msg: '精铁不足（需 ' + cost.iron + '）' };
  state.res.soul -= cost.soul; state.res.iron -= cost.iron;
  card.star++;
  saveState(state);
  return { ok: true, card: card };
}

function skillCost(card) {
  return { soul: Math.round(60 * Math.pow(card.skillLv, 1.35)), iron: Math.round(40 * card.skillLv) };
}

function upgradeSkill(state, uid) {
  var card = findCard(state, uid);
  if (!card) return { ok: false, msg: '武将不存在' };
  if (card.skillLv >= 10) return { ok: false, msg: '技能已至顶级' };
  var cost = skillCost(card);
  if (state.res.soul < cost.soul) return { ok: false, msg: '将魂不足（需 ' + cost.soul + '）' };
  if (state.res.iron < cost.iron) return { ok: false, msg: '精铁不足（需 ' + cost.iron + '）' };
  state.res.soul -= cost.soul; state.res.iron -= cost.iron;
  card.skillLv++;
  saveState(state);
  return { ok: true, card: card };
}

/** 一键继承：把 A 武将的等级/星级/装备搬到 B，返回退款 */
function inheritCard(state, fromUid, toUid) {
  var from = findCard(state, fromUid), to = findCard(state, toUid);
  if (!from || !to) return { ok: false, msg: '武将不存在' };
  if (from.uid === to.uid) return { ok: false, msg: '不能继承自身' };
  // 目标获得来源的等级星级与装备
  to.level = Math.max(to.level, from.level);
  to.star = Math.max(to.star, from.star);
  to.skillLv = Math.max(to.skillLv, from.skillLv);
  to.equip = JSON.parse(JSON.stringify(from.equip));
  to.equipLv = JSON.parse(JSON.stringify(from.equipLv || {}));
  // 来源重置
  from.level = 1; from.star = 1; from.skillLv = 1;
  from.equip = { weapon: null, toy: null, rune: null };
  from.equipLv = {};
  // 返还资源
  var refund = { silver: 0, iron: 0, soul: 0 };
  for (var lv = 1; lv < to.level; lv++) {
    var c = upgradeCost({ level: lv });
    refund.silver += c.silver; refund.iron += c.iron;
  }
  grant(state, 'silver', refund.silver);
  grant(state, 'iron', refund.iron);
  saveState(state);
  return { ok: true, from: from, to: to, refund: refund };
}

function equipItem(state, uid, equipId) {
  var card = findCard(state, uid);
  if (!card) return { ok: false, msg: '武将不存在' };
  var eq = null;
  D.EQUIPMENT.forEach(function (e) { if (e.id === equipId) eq = e; });
  if (!eq) return { ok: false, msg: '装备不存在' };
  var old = card.equip[eq.slot];
  card.equip[eq.slot] = equipId;
  if (!card.equipLv) card.equipLv = {};
  if (!card.equipLv[eq.slot]) card.equipLv[eq.slot] = 0;
  state.stats.equips++;
  bumpQuest(state, 'equips', 1);
  checkQuests(state);
  saveState(state);
  return { ok: true, card: card, replaced: old, equip: eq };
}

function unequipItem(state, uid, slot) {
  var card = findCard(state, uid);
  if (!card) return { ok: false, msg: '武将不存在' };
  card.equip[slot] = null;
  saveState(state);
  return { ok: true, card: card };
}

function upgradeEquip(state, uid, slot) {
  var card = findCard(state, uid);
  if (!card) return { ok: false, msg: '武将不存在' };
  if (!card.equip || !card.equip[slot]) return { ok: false, msg: '该位置未装备' };
  if (!card.equipLv) card.equipLv = {};
  var lv = card.equipLv[slot] || 0;
  if (lv >= 15) return { ok: false, msg: '装备强化已至上限' };
  var cost = { iron: Math.round(120 * Math.pow(lv + 1, 1.42)), silver: Math.round(600 * Math.pow(lv + 1, 1.35)) };
  if (state.res.iron < cost.iron) return { ok: false, msg: '精铁不足（需 ' + cost.iron + '）' };
  if (state.res.silver < cost.silver) return { ok: false, msg: '银两不足（需 ' + cost.silver + '）' };
  state.res.iron -= cost.iron; state.res.silver -= cost.silver;
  card.equipLv[slot] = lv + 1;
  saveState(state);
  return { ok: true, card: card, slot: slot, level: lv + 1, cost: cost };
}

// ---------------------------------------------------------------- 布阵
function setLineup(state, slot, uid) {
  if (slot < 0 || slot > 4) return { ok: false, msg: '无效站位' };
  if (uid >= 0) {
    // 同一武将不能重复上阵
    for (var i = 0; i < state.lineup.length; i++) {
      if (i !== slot && state.lineup[i] === uid) state.lineup[i] = -1;
    }
  }
  state.lineup[slot] = uid;
  saveState(state);
  return { ok: true, power: calcTeamPower(state) };
}

function autoLineup(state) {
  // 按战力自动选最优 5 人：优先坦克/输出/辅助混合
  var list = state.cards.slice().sort(function (a, b) {
    var ba = cardBase(b), aa = cardBase(a);
    return (ba.atk * 2 + ba.hp * 0.5 + ba.def * 1.6) - (aa.atk * 2 + aa.hp * 0.5 + aa.def * 1.6);
  });
  var picked = [], used = {};
  var order = ['guard', 'war', 'mage', 'assassin', 'archer', 'medic'];
  order.forEach(function (cls) {
    for (var i = 0; i < list.length && picked.length < 5; i++) {
      var c = list[i];
      if (used[c.uid]) continue;
      if (D.HERO_MAP[c.id].classId !== cls) continue;
      used[c.uid] = 1; picked.push(c.uid);
    }
  });
  for (var j = 0; j < list.length && picked.length < 5; j++) {
    if (!used[list[j].uid]) { used[list[j].uid] = 1; picked.push(list[j].uid); }
  }
  state.lineup = [picked[0] || -1, picked[1] || -1, picked[2] || -1, picked[3] || -1, picked[4] || -1];
  saveState(state);
  return { ok: true, power: calcTeamPower(state) };
}

// ---------------------------------------------------------------- 英灵塔
function towerFight(state, floor) {
  var power = calcTeamPower(state);
  var need = 1800 + floor * 260;
  var team = lineupCards(state);
  if (!team.length) return { ok: false, msg: '请先布阵' };
  if (power < need * 0.6) return { ok: false, msg: '战力不足，塔层难度过高' };
  var pack = makeEnemyPack(need, floor % 3 === 0 ? 4 : 3, 0, floor % 10 === 0);
  var result = simulate(team, pack, need);
  if (result.win) {
    if (floor > state.progress.tower) state.progress.tower = floor;
    state.stats.towerClears++;
    state.stats.wins++;
    var reward = { silver: D.TOWER.rewardPerFloor.silver, iron: D.TOWER.rewardPerFloor.iron };
    var extra = null;
    if (floor % 10 === 0) {
      reward.ticket = D.TOWER.bonusPerTen.ticket;
      reward.soul = D.TOWER.bonusPerTen.soul;
      extra = '每十层重赏！';
    }
    grant(state, 'silver', reward.silver);
    grant(state, 'iron', reward.iron);
    if (reward.ticket) grant(state, 'ticket', reward.ticket);
    if (reward.soul) grant(state, 'soul', reward.soul);
    bumpQuest(state, 'tower', 1);
    checkQuests(state);
    saveState(state);
    return { ok: true, win: true, rounds: result.rounds, reward: reward, extra: extra, floor: floor };
  }
  state.stats.losses++;
  saveState(state);
  return { ok: true, win: false, rounds: result.rounds, floor: floor };
}

// ---------------------------------------------------------------- 竞技场（单机 NPC 演算）
function arenaFight(state, npcIndex) {
  var npc = D.ARENA_NPCS[npcIndex];
  if (!npc) return { ok: false, msg: '对手不存在' };
  var team = lineupCards(state);
  if (!team.length) return { ok: false, msg: '请先布阵' };
  var power = calcTeamPower(state);
  // NPC 强度随玩家战力浮动，保证单机可玩
  var scale = power > 0 ? 0.72 + Math.min(0.5, power / (npc.power * 6)) : 0.8;
  var pack = [{
    name: npc.name, classId: npc.classId,
    faction: npc.faction || '群',
    art: '/assets/sprites/' + npc.classId + '_' + (D.FACTION_STYLE[npc.faction || '群'] || D.FACTION_STYLE['群']).key + '.webp',
    atk: Math.round(npc.power * 0.13 * scale),
    hp: Math.round(npc.power * 0.62 * scale),
    def: Math.round(npc.power * 0.026 * scale),
    speed: 50 + rnd(50)
  }];
  var result = simulate(team, pack, npc.power);
  if (result.win) {
    state.progress.arena.wins++;
    state.stats.arenaWins++;
    state.stats.wins++;
    state.progress.arena.rank = Math.max(state.progress.arena.rank, npcIndex + 1);
    var reward = { silver: Math.round(npc.power * 2.2), iron: Math.round(npc.power * 0.35), soul: Math.round(npc.power * 0.05) };
    grant(state, 'silver', reward.silver);
    grant(state, 'iron', reward.iron);
    grant(state, 'soul', reward.soul);
    bumpQuest(state, 'arenaWins', 1);
    checkQuests(state);
    saveState(state);
    return { ok: true, win: true, rounds: result.rounds, npc: npc, reward: reward };
  }
  state.progress.arena.losses++;
  state.stats.losses++;
  saveState(state);
  return { ok: true, win: false, rounds: result.rounds, npc: npc };
}

// ---------------------------------------------------------------- 世界 BOSS
function bossFight(state, bossId) {
  var boss = null;
  D.WORLD_BOSS.forEach(function (b) { if (b.id === bossId) boss = b; });
  if (!boss) return { ok: false, msg: 'BOSS 不存在' };
  var team = lineupCards(state);
  if (!team.length) return { ok: false, msg: '请先布阵' };
  var power = calcTeamPower(state);
  // 单机：按战力折算成伤害，模拟打血条
  var raw = Math.round(power * 1.8 + Math.random() * power * 0.5);
  var dealt = Math.min(raw, boss.hp);
  var killed = dealt >= boss.hp;
  // 分成 10 段演出
  var rounds = [];
  var segs = 10;
  var per = Math.round(dealt / segs);
  var remain = dealt;
  for (var r = 1; r <= segs; r++) {
    if (remain <= 0) break;
    var chunk = Math.min(remain, per);
    remain -= chunk;
    rounds.push({
      no: r,
      events: [{
        type: r % 3 === 0 ? 'skill' : 'attack',
        actor: team[0] ? D.HERO_MAP[team[0].id].name : '我军',
        target: boss.name, value: chunk,
        text: '我军围攻 ' + boss.name + '，造成 ' + chunk + ' 点伤害'
      }]
    });
  }
  var reward = null;
  if (killed && !state.progress.bossKilled[boss.id]) {
    state.progress.bossKilled[boss.id] = true;
    state.stats.bossKills++;
    reward = boss.rewards;
    grant(state, 'gold', reward.gold);
    grant(state, 'silver', reward.silver);
    grant(state, 'soul', reward.soul);
    grant(state, 'ticket', reward.ticket);
    bumpQuest(state, 'bossKill', 1);
    checkQuests(state);
    saveState(state);
  }
  return { ok: true, win: killed, rounds: rounds, boss: boss, reward: reward, dealt: dealt, hp: boss.hp };
}

// ---------------------------------------------------------------- 战斗预览（不结算）
/**
 * 只演算不结算：供战斗页播放动画，动画结束后再调用 settleBattle 发放奖励。
 * mode: 'stage' | 'tower' | 'arena' | 'boss'
 */
function previewBattle(state, mode, arg) {
  var team = lineupCards(state);
  if (!team.length) return { ok: false, msg: '请先布阵' };
  var power = calcTeamPower(state);

  if (mode === 'stage') {
    var stage = D.STAGES[arg];
    if (!stage) return { ok: false, msg: '关卡不存在' };
    var pack = makeEnemyPack(stage.power, stage.boss ? 5 : 3, stage.chapterIndex, stage.boss);
    var r = simulate(team, pack, stage.power);
    return {
      ok: true, mode: 'stage', win: r.win, rounds: r.rounds,
      allies: r.allies, enemies: r.enemies,
      title: stage.name, sub: D.CHAPTERS[stage.chapterIndex] ? D.CHAPTERS[stage.chapterIndex].name : '',
      scene: D.CHAPTERS[stage.chapterIndex] ? D.CHAPTERS[stage.chapterIndex].scene % 7 : 0,
      power: power, enemyPower: r.enemyPower, stage: stage
    };
  }

  if (mode === 'tower') {
    var floor = arg;
    var need = 1800 + floor * 260;
    if (power < need * 0.6) return { ok: false, msg: '战力不足，塔层难度过高' };
    var tpack = makeEnemyPack(need, floor % 3 === 0 ? 4 : 3, 0, floor % 10 === 0);
    var tr = simulate(team, tpack, need);
    return {
      ok: true, mode: 'tower', win: tr.win, rounds: tr.rounds,
      allies: tr.allies, enemies: tr.enemies,
      title: D.TOWER.floorName(floor), sub: '英灵塔',
      scene: (floor % 6), power: power, enemyPower: tr.enemyPower, floor: floor
    };
  }

  if (mode === 'arena') {
    var npc = D.ARENA_NPCS[arg];
    if (!npc) return { ok: false, msg: '对手不存在' };
    var scale = power > 0 ? 0.72 + Math.min(0.5, power / (npc.power * 6)) : 0.8;
    var apack = [{
      name: npc.name, classId: npc.classId, faction: npc.faction || '群',
      art: '/assets/sprites/' + npc.classId + '_' + (D.FACTION_STYLE[npc.faction || '群'] || D.FACTION_STYLE['群']).key + '.webp',
      atk: Math.round(npc.power * 0.13 * scale),
      hp: Math.round(npc.power * 0.62 * scale),
      def: Math.round(npc.power * 0.026 * scale),
      speed: 50 + rnd(50)
    }];
    var ar = simulate(team, apack, npc.power);
    return {
      ok: true, mode: 'arena', win: ar.win, rounds: ar.rounds,
      allies: ar.allies, enemies: ar.enemies,
      title: npc.name, sub: '切磋 · ' + npc.title,
      scene: (arg + 1) % 7, power: power, enemyPower: ar.enemyPower, npc: npc
    };
  }

  if (mode === 'boss') {
    var boss = null;
    D.WORLD_BOSS.forEach(function (b) { if (b.id === arg) boss = b; });
    if (!boss) return { ok: false, msg: 'BOSS 不存在' };
    var bpack = [{
      name: boss.name, classId: boss.classId || 'war', faction: '群',
      art: '/assets/sprites/' + (boss.classId || 'war') + '_qun.webp',
      atk: Math.round(boss.power * 0.12), hp: Math.round(boss.power * 0.9),
      def: Math.round(boss.power * 0.03), speed: 60, boss: true
    }];
    var br = simulate(team, bpack, boss.power);
    return {
      ok: true, mode: 'boss', win: br.win, rounds: br.rounds,
      allies: br.allies, enemies: br.enemies,
      title: boss.name, sub: '世界BOSS · ' + boss.title,
      scene: 6, power: power, enemyPower: br.enemyPower, boss: boss
    };
  }

  return { ok: false, msg: '未知的战斗类型' };
}

/** 战斗动画播完后统一结算 */
function settleBattle(state, mode, arg, win) {
  var result = { ok: true, win: win, rewards: null, extra: '' };

  if (mode === 'stage') {
    var stage = D.STAGES[arg];
    if (!stage) return { ok: false, msg: '关卡不存在' };
    if (win) {
      state.progress.highestCleared = Math.max(state.progress.highestCleared, stage.index);
      state.progress.chapter = Math.floor((stage.index + 1) / 10);
      state.stats.wins++;
      state.player.exp += stage.exp;
      while (state.player.exp >= expNeed(state.player.level)) {
        state.player.exp -= expNeed(state.player.level);
        state.player.level++;
      }
      grant(state, 'gold', stage.gold);
      grant(state, 'silver', stage.silver);
      grant(state, 'soul', stage.soul);
      grant(state, 'iron', stage.iron);
      bumpQuest(state, 'wins', 1);
      bumpQuest(state, 'power', 0);
      checkQuests(state);
      result.rewards = { gold: stage.gold, silver: stage.silver, soul: stage.soul, iron: stage.iron, exp: stage.exp };
    } else {
      state.stats.losses++;
    }
  } else if (mode === 'tower') {
    var floor = arg;
    if (win) {
      if (floor > state.progress.tower) state.progress.tower = floor;
      state.stats.towerClears++;
      state.stats.wins++;
      var reward = { silver: D.TOWER.rewardPerFloor.silver, iron: D.TOWER.rewardPerFloor.iron };
      if (floor % 10 === 0) {
        reward.ticket = D.TOWER.bonusPerTen.ticket;
        reward.soul = D.TOWER.bonusPerTen.soul;
        result.extra = '每十层重赏！';
      }
      grant(state, 'silver', reward.silver);
      grant(state, 'iron', reward.iron);
      if (reward.ticket) grant(state, 'ticket', reward.ticket);
      if (reward.soul) grant(state, 'soul', reward.soul);
      bumpQuest(state, 'tower', 1);
      checkQuests(state);
      result.rewards = reward;
    } else {
      state.stats.losses++;
    }
  } else if (mode === 'arena') {
    var npc = D.ARENA_NPCS[arg];
    if (win) {
      state.progress.arena.wins++;
      state.stats.arenaWins++;
      state.stats.wins++;
      state.progress.arena.rank = Math.max(state.progress.arena.rank, arg + 1);
      var r2 = { silver: Math.round(npc.power * 2.2), iron: Math.round(npc.power * 0.35), soul: Math.round(npc.power * 0.05) };
      grant(state, 'silver', r2.silver);
      grant(state, 'iron', r2.iron);
      grant(state, 'soul', r2.soul);
      bumpQuest(state, 'arenaWins', 1);
      checkQuests(state);
      result.rewards = r2;
    } else {
      state.progress.arena.losses++;
      state.stats.losses++;
    }
  } else if (mode === 'boss') {
    var boss2 = null;
    D.WORLD_BOSS.forEach(function (b) { if (b.id === arg) boss2 = b; });
    if (boss2 && win && !state.progress.bossKilled[boss2.id]) {
      state.progress.bossKilled[boss2.id] = true;
      state.stats.bossKills++;
      grant(state, 'gold', boss2.rewards.gold);
      grant(state, 'silver', boss2.rewards.silver);
      grant(state, 'soul', boss2.rewards.soul);
      grant(state, 'ticket', boss2.rewards.ticket);
      bumpQuest(state, 'bossKill', 1);
      checkQuests(state);
      result.rewards = boss2.rewards;
    }
  }

  saveState(state);
  return result;
}

// ---------------------------------------------------------------- 任务
function questProgress(state, metric) {
  switch (metric) {
    case 'level': return state.player.level;
    case 'wins': return state.stats.wins;
    case 'draws': return state.stats.draws;
    case 'power': return calcTeamPower(state);
    case 'goldHero': return state.cards.filter(function (c) { return D.HERO_MAP[c.id].rarity === 5; }).length;
    case 'tower': return state.progress.tower;
    case 'arenaWins': return state.stats.arenaWins;
    case 'bossKill': return state.stats.bossKills;
    case 'equips': return state.stats.equips;
    case 'idle': return state.stats.idleClaims;
    case 'upgrades': return state.stats.upgrades;
    case 'login': return 1;
    case 'choices': return state.stats.choices;
    case 'bindings': return activeBindings(state).filter(function (b) { return b.active; }).length;
    case 'stage': return state.progress.highestCleared + 1;
    default: return 0;
  }
}

function bumpQuest(state, metric, amount) {
  if (!amount) return;
  D.QUESTS.forEach(function (q) {
    if (q.metric !== metric) return;
    var bag = q.scope === 'daily' ? state.quests.daily : state.quests.growth;
    if (bag[q.id] && bag[q.id].claimed) return;
    var cur = bag[q.id] ? bag[q.id].cur : 0;
    bag[q.id] = { cur: Math.min(q.target, cur + amount), claimed: false };
  });
}

function checkQuests(state) {
  D.QUESTS.forEach(function (q) {
    var bag = q.scope === 'daily' ? state.quests.daily : state.quests.growth;
    var cur = bag[q.id] ? bag[q.id].cur : 0;
    var val = questProgress(state, q.metric);
    if (val > cur) {
      bag[q.id] = { cur: Math.min(q.target, val), claimed: bag[q.id] ? bag[q.id].claimed : false };
    }
  });
}

function questViews(state) {
  checkQuests(state);
  var out = [];
  ['daily', 'growth'].forEach(function (scope) {
    D.QUESTS.filter(function (q) { return q.scope === scope; }).forEach(function (q) {
      var bag = state.quests[scope];
      var item = bag[q.id] || { cur: 0, claimed: false };
      out.push({
        id: q.id, scope: scope, name: q.name, desc: q.desc,
        target: q.target, cur: Math.min(item.cur, q.target),
        claimed: !!item.claimed,
        done: item.cur >= q.target,
        rewards: q.rewards
      });
    });
  });
  return out;
}

function claimQuest(state, questId) {
  var q = null;
  D.QUESTS.forEach(function (x) { if (x.id === questId) q = x; });
  if (!q) return { ok: false, msg: '任务不存在' };
  var bag = q.scope === 'daily' ? state.quests.daily : state.quests.growth;
  var item = bag[q.id] || { cur: 0, claimed: false };
  if (item.claimed) return { ok: false, msg: '已领取' };
  if (item.cur < q.target) return { ok: false, msg: '尚未完成' };
  item.claimed = true;
  bag[q.id] = item;
  var got = grantRewards(state, q.rewards);
  saveState(state);
  return { ok: true, rewards: q.rewards, got: got };
}

function claimAllQuests(state) {
  var got = {}, count = 0;
  questViews(state).forEach(function (v) {
    if (v.done && !v.claimed) {
      var r = claimQuest(state, v.id);
      if (r.ok) { count++; mergeRewards(got, r.got); }
    }
  });
  return { ok: true, count: count, got: got };
}

// ---------------------------------------------------------------- 礼包
function giftViews(state) {
  return D.GIFTS.map(function (g) {
    var cur = questProgress(state, g.condition.type);
    var met = cur >= g.condition.value;
    var claimed = !!state.gifts[g.id];
    return {
      id: g.id, tier: g.tier, name: g.name, desc: g.desc,
      conditionText: g.condition.text,
      cur: cur, need: g.condition.value,
      met: met, claimed: claimed,
      progress: Math.min(1, cur / g.condition.value),
      rewards: g.rewards
    };
  });
}

function claimGift(state, giftId) {
  var g = null;
  D.GIFTS.forEach(function (x) { if (x.id === giftId) g = x; });
  if (!g) return { ok: false, msg: '礼包不存在' };
  if (state.gifts[giftId]) return { ok: false, msg: '已领取' };
  var cur = questProgress(state, g.condition.type);
  if (cur < g.condition.value) return { ok: false, msg: '条件未达成：' + g.condition.text };
  state.gifts[giftId] = true;
  var got = grantRewards(state, g.rewards);
  bumpQuest(state, 'gifts', 1);
  checkQuests(state);
  saveState(state);
  return { ok: true, rewards: g.rewards, got: got };
}

function claimAllGifts(state) {
  var got = {}, count = 0;
  giftViews(state).forEach(function (v) {
    if (v.met && !v.claimed) {
      var r = claimGift(state, v.id);
      if (r.ok) { count++; mergeRewards(got, r.got); }
    }
  });
  return { ok: true, count: count, got: got };
}

// ---------------------------------------------------------------- 商店
function shopBuy(state, itemId) {
  var item = null;
  D.SHOP.forEach(function (s) { if (s.id === itemId) item = s; });
  if (!item) return { ok: false, msg: '商品不存在' };
  if (!spend(state, item.cost)) return { ok: false, msg: '资源不足' };
  grant(state, itemId.replace('shop_', ''), item.amount);
  saveState(state);
  return { ok: true, item: item };
}

// ---------------------------------------------------------------- 兑换码
function redeemCode(state, code) {
  code = (code || '').trim().toUpperCase();
  if (!code) return { ok: false, msg: '请输入兑换码' };
  if (state.codes[code]) return { ok: false, msg: '该兑换码已使用' };
  var def = D.REDEEM_CODES[code];
  if (!def) return { ok: false, msg: '兑换码无效' };
  state.codes[code] = true;
  var rewards = [];
  if (def.type === 'hero') rewards.push({ type: 'hero', rarity: def.rarity, amount: def.amount });
  else rewards.push({ type: def.type, amount: def.amount });
  var got = grantRewards(state, rewards);
  saveState(state);
  return { ok: true, rewards: rewards, got: got };
}

// ---------------------------------------------------------------- 奖励发放
function grantRewards(state, rewards) {
  var got = {};
  (rewards || []).forEach(function (r) {
    if (r.type === 'hero') {
      var pool = D.HEROES.filter(function (h) { return h.rarity === (r.rarity || 4); });
      if (!pool.length) pool = D.HEROES;
      for (var i = 0; i < (r.amount || 1); i++) {
        var hero = pick(pool);
        var owned = state.cards.some(function (c) { return c.id === hero.id; });
        if (owned) {
          grant(state, 'soul', D.RARITY[hero.rarity].soul);
          got.soul = (got.soul || 0) + D.RARITY[hero.rarity].soul;
        } else {
          state.cards.push(makeCard(state, hero));
          got[hero.name] = 1;
          if (hero.rarity === 5) state.stats.goldHeroes = state.cards.filter(function (c) { return D.HERO_MAP[c.id].rarity === 5; }).length;
        }
      }
    } else {
      grant(state, r.type, r.amount);
      got[r.type] = (got[r.type] || 0) + r.amount;
    }
  });
  return got;
}

function mergeRewards(a, b) {
  Object.keys(b || {}).forEach(function (k) { a[k] = (a[k] || 0) + b[k]; });
  return a;
}

function rewardText(rewards) {
  return (rewards || []).map(function (r) {
    if (r.type === 'hero') {
      var pool = D.HEROES.filter(function (h) { return h.rarity === (r.rarity || 4); });
      var nm = pool.length ? pool[0].name : '武将';
      return nm + ' ×' + (r.amount || 1);
    }
    var res = D.RESOURCES[r.type];
    return (res ? res.name : r.type) + ' ×' + r.amount;
  }).join('  ');
}

// ---------------------------------------------------------------- 剧情
function storyViews(state) {
  return D.STORY_NODES.map(function (n) {
    var rec = state.stories[n.id] || {};
    return {
      id: n.id, chapter: n.chapter, stage: n.stage, title: n.title, speaker: n.speaker,
      lines: n.lines, choices: n.choices,
      unlocked: state.progress.highestCleared >= n.stage,
      chosen: rec.chosen !== undefined ? rec.chosen : -1,
      result: rec.result || ''
    };
  });
}

function chooseStory(state, nodeId, choiceIndex) {
  var node = null;
  D.STORY_NODES.forEach(function (n) { if (n.id === nodeId) node = n; });
  if (!node) return { ok: false, msg: '剧情不存在' };
  if (state.stories[nodeId] && state.stories[nodeId].chosen >= 0) return { ok: false, msg: '已做出选择' };
  var choice = node.choices[choiceIndex];
  if (!choice) return { ok: false, msg: '选项无效' };
  state.stories[nodeId] = { chosen: choiceIndex, result: choice.result };
  var rewards = [];
  if (choice.reward) rewards.push(choice.reward);
  var got = grantRewards(state, rewards);
  state.stats.choices++;
  bumpQuest(state, 'choices', 1);
  checkQuests(state);
  saveState(state);
  return { ok: true, result: choice.result, rewards: rewards, got: got };
}

// ---------------------------------------------------------------- 视图
function stageViews(state, chapterIndex) {
  var out = [];
  D.STAGES.forEach(function (s) {
    if (s.chapterIndex !== chapterIndex) return;
    var cleared = state.progress.highestCleared >= s.index;
    var unlocked = s.index <= state.progress.highestCleared + 1;
    out.push({
      index: s.index, name: s.name, route: s.route, routeName: s.routeName,
      boss: s.boss, power: s.power,
      cleared: cleared, unlocked: unlocked,
      rewards: { gold: s.gold, silver: s.silver, soul: s.soul, iron: s.iron }
    });
  });
  return out;
}

function codexViews(state, filterFaction, filterRarity) {
  var owned = {};
  state.cards.forEach(function (c) { owned[c.id] = c; });
  return D.HEROES.map(function (h) {
    var c = owned[h.id];
    return {
      id: h.id, name: h.name, faction: h.faction, className: h.className,
      classId: h.classId, rarity: h.rarity, title: h.title,
      skill: h.skill, passive1: h.passive1, passive2: h.passive2, passive3: h.passive3,
      art: h.art, color: h.color,
      owned: !!c, level: c ? c.level : 0, star: c ? c.star : 0,
      rarityName: D.RARITY[h.rarity].name, rarityColor: D.RARITY[h.rarity].color
    };
  }).filter(function (h) {
    if (filterFaction && filterFaction !== '全部' && h.faction !== filterFaction) return false;
    if (filterRarity && filterRarity !== '全部') {
      // 支持按品质名或数字筛选
      if (String(h.rarity) !== String(filterRarity) && h.rarityName !== filterRarity) return false;
    }
    return true;
  });
}

function cardViews(state) {
  return state.cards.map(function (c) {
    var h = D.HERO_MAP[c.id];
    var b = cardBase(c);
    return {
      uid: c.uid, id: c.id, name: h.name, faction: h.faction, classId: h.classId,
      className: h.className, rarity: h.rarity, title: h.title,
      skill: h.skill, passive1: h.passive1, passive2: h.passive2, passive3: h.passive3,
      art: h.art, color: h.color, level: c.level, star: c.star, skillLv: c.skillLv,
      atk: b.atk, hp: b.hp, def: b.def, speed: b.speed,
      power: Math.round(b.atk * 2.2 + b.hp * 0.55 + b.def * 1.6 + b.speed * 6),
      equip: c.equip || {},
      equipLv: c.equipLv || {}
    };
  }).sort(function (a, b) { return b.power - a.power; });
}

function equipmentViews(state) {
  return D.EQUIPMENT.map(function (e) {
    return {
      id: e.id, name: e.name, slot: e.slot, rarity: e.rarity, icon: e.icon,
      bonus: e.bonus, extra: e.extra,
      slotName: slotName(e.slot),
      rarityName: D.RARITY[e.rarity].name,
      rarityColor: D.RARITY[e.rarity].color,
      bonusText: bonusText(e.bonus)
    };
  });
}

function slotName(slot) {
  var n = slot;
  D.EQUIP_SLOTS.forEach(function (s) { if (s.id === slot) n = s.name; });
  return n;
}

function bonusText(bonus) {
  var t = [];
  if (bonus.atk) t.push('攻击 +' + bonus.atk);
  if (bonus.hp) t.push('兵力 +' + bonus.hp);
  if (bonus.def) t.push('防御 +' + bonus.def);
  if (bonus.speed) t.push('速度 +' + bonus.speed);
  return t.join(' · ');
}

function homeView(state) {
  var power = calcTeamPower(state);
  var idle = idleState(state);
  var next = state.progress.highestCleared + 1;
  var nextStage = next < D.STAGES.length ? D.STAGES[next] : null;
  var chapter = D.CHAPTERS[state.progress.chapter] || D.CHAPTERS[0];
  return {
    level: state.player.level,
    exp: state.player.exp,
    expNeed: expNeed(state.player.level),
    power: power,
    res: state.res,
    idle: {
      hours: state.idle.hours,
      maxHours: D.IDLE.maxHoursMax,
      elapsedText: fmtTime(idle.elapsed),
      gainText: '银两 +' + fmtNum(idle.gain.silver) + '  精铁 +' + fmtNum(idle.gain.iron) + '  元宝 +' + fmtNum(idle.gain.gold),
      gain: idle.gain,
      ready: idle.capped >= 60000,
      pushInfo: idle.pushInfo
    },
    chapter: chapter,
    chapterIndex: state.progress.chapter,
    nextStage: nextStage ? { index: nextStage.index, name: nextStage.name, power: nextStage.power, routeName: nextStage.routeName } : null,
    cleared: state.progress.highestCleared + 1,
    total: D.STAGES.length,
    tower: state.progress.tower,
    arenaRank: state.progress.arena.rank,
    arenaWins: state.progress.arena.wins,
    claimable: countClaimable(state)
  };
}

function countClaimable(state) {
  var n = 0;
  questViews(state).forEach(function (q) { if (q.done && !q.claimed) n++; });
  giftViews(state).forEach(function (g) { if (g.met && !g.claimed) n++; });
  return n;
}

module.exports = {
  STORAGE_KEY: STORAGE_KEY,
  defaultState: defaultState,
  loadState: loadState,
  saveState: saveState,
  seedCards: seedCards,
  makeCard: makeCard,
  cardBase: cardBase,
  calcTeamPower: calcTeamPower,
  calcEquipBonus: calcEquipBonus,
  activeBindings: activeBindings,
  findCard: findCard,
  lineupCards: lineupCards,
  simulate: simulate,
  previewBattle: previewBattle,
  settleBattle: settleBattle,
  makeEnemyPack: makeEnemyPack,
  fightStage: fightStage,
  sweepStage: sweepStage,
  idleState: idleState,
  claimIdle: claimIdle,
  upgradeIdle: upgradeIdle,
  grant: grant,
  spend: spend,
  performDraw: performDraw,
  upgradeCard: upgradeCard,
  upgradeCost: upgradeCost,
  starUpCard: starUpCard,
  starCost: starCost,
  upgradeSkill: upgradeSkill,
  skillCost: skillCost,
  inheritCard: inheritCard,
  equipItem: equipItem,
  unequipItem: unequipItem,
  upgradeEquip: upgradeEquip,
  setLineup: setLineup,
  autoLineup: autoLineup,
  towerFight: towerFight,
  arenaFight: arenaFight,
  bossFight: bossFight,
  questViews: questViews,
  claimQuest: claimQuest,
  claimAllQuests: claimAllQuests,
  giftViews: giftViews,
  claimGift: claimGift,
  claimAllGifts: claimAllGifts,
  shopBuy: shopBuy,
  redeemCode: redeemCode,
  grantRewards: grantRewards,
  rewardText: rewardText,
  storyViews: storyViews,
  chooseStory: chooseStory,
  stageViews: stageViews,
  codexViews: codexViews,
  cardViews: cardViews,
  equipmentViews: equipmentViews,
  slotName: slotName,
  bonusText: bonusText,
  homeView: homeView,
  countClaimable: countClaimable,
  fmtNum: fmtNum,
  fmtTime: fmtTime,
  expNeed: expNeed
};
