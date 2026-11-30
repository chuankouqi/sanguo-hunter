var D = require('../../utils/data.js');
var S = require('../../utils/store.js');

var PAGE_SIZE = 999;

function clone(v) { return JSON.parse(JSON.stringify(v)); }

Page({
  data: {
    tab: 'home',
    tabs: [
      { id: 'home', name: '主城', icon: '府' },
      { id: 'campaign', name: '征战', icon: '战' },
      { id: 'gacha', name: '招募', icon: '募' },
      { id: 'lineup', name: '阵容', icon: '阵' },
      { id: 'bag', name: '行囊', icon: '囊' },
      { id: 'welfare', name: '福缘', icon: '福' }
    ],
    res: { gold: 0, silver: 0, iron: 0, soul: 0, ticket: 0, jade: 0 },
    resList: [],
    claimable: 0,
    // 主城
    home: null,
    // 征战
    campaign: { chapterIndex: 0, chapters: [], stages: [], scene: null },
    battleMode: 'stage',
    tower: { floor: 1, current: 0, maxFloor: 0, reward: null },
    arena: { list: [], index: 0, rank: '青铜', wins: 0, losses: 0 },
    boss: { list: [], index: 0, hp: 0, maxHp: 0, dealt: 0 },
    // 招募
    gacha: { pity: 0, pityMax: 50, total: 0, recent: [], results: [], showResult: false, drawing: false, banner: null, pools: [] },
    // 阵容
    lineup: { slots: [], cards: [], selectedUid: -1, bindings: [], power: 0, filter: '全部', filters: [] },
    detail: null,
    // 行囊
    bag: { slot: 'weapon', slots: [], items: [], selectedId: '' },
    // 福缘
    welfare: { tab: 'quest', tabs: [], quests: [], daily: [], growth: [], gifts: [], shop: [], stories: [], codex: [], codes: [], codeInput: '', codexFaction: '全部', codexRarity: '全部' },
    // 战斗浮层
    battle: { show: false, title: '', roundIndex: 0, rounds: [], logs: [], win: false, rewardText: '', mode: '', allyHpPct: 100, enemyHpPct: 100 },
    // 剧情浮层
    story: { show: false, node: null, index: 0, typed: '', typing: false, choicesShow: false, resultShow: false, resultText: '', choices: [], rewardText: '' },
    // 提示浮层
    modal: { show: false, title: '', lines: [], actions: [] },
    toast: '',
    // 图鉴筛选项
    codexFactions: ['全部'].concat(D.FACTIONS),
    codexRarities: ['全部', '武神', '名将', '统将', '良将', '义士'],
    codexTotal: D.HEROES.length
  },

  onLoad: function () {
    this.state = S.loadState();
    this.buildStatic();
    this.refresh();
  },

  onShow: function () {
    if (this.state) this.refresh();
  },

  buildStatic: function () {
    var resList = D.RESOURCE_ORDER.map(function (k) {
      return { id: k, name: D.RESOURCES[k].name, icon: D.RESOURCES[k].icon, cls: 'res-' + k };
    });
    var chapters = D.CHAPTERS.map(function (c, i) {
      return { index: i, name: c.name, subtitle: c.subtitle, scene: '/assets/scenes/scene_' + c.scene + '.jpg' };
    });
    var filters = ['全部'].concat(D.CLASS_LIST.map(function (c) { return D.CLASSES[c].name; }));
    var gachaPools = D.GACHA.pools.map(function (p) {
      return { id: p.id, name: p.name, desc: p.desc, costText: costText(p.cost) };
    });
    var welfareTabs = [
      { id: 'quest', name: '任务' },
      { id: 'gift', name: '礼包' },
      { id: 'shop', name: '兑换' },
      { id: 'story', name: '剧情' },
      { id: 'codex', name: '图鉴' }
    ];
    var codes = Object.keys(D.REDEEM_CODES).map(function (c) {
      return { code: c, desc: D.REDEEM_CODES[c].desc, used: false };
    });
    this.chapters = chapters;
    this.setData({
      resList: resList,
      campaign: Object.assign({}, this.data.campaign, { chapters: chapters }),
      lineup: Object.assign({}, this.data.lineup, { filters: filters }),
      gacha: Object.assign({}, this.data.gacha, {
        pityMax: D.GACHA.pity,
        banner: { name: D.GACHA.bannerName, desc: D.GACHA.bannerDesc },
        pools: gachaPools
      }),
      welfare: Object.assign({}, this.data.welfare, { tabs: welfareTabs, codes: codes })
    });
  },

  refresh: function () {
    var st = this.state;
    var home = S.homeView(st);
    var res = {};
    D.RESOURCE_ORDER.forEach(function (k) { res[k] = st.res[k]; });

    var chapterIndex = this.data.campaign.chapterIndex;
    if (chapterIndex > D.CHAPTERS.length - 1) chapterIndex = D.CHAPTERS.length - 1;
    var stages = S.stageViews(st, chapterIndex).map(function (s) {
      var route = D.ROUTE_TYPES[s.route];
      return Object.assign({}, s, {
        routeColor: route.color,
        rewardText: '银两+' + S.fmtNum(s.rewards.silver) + ' 将魂+' + s.rewards.soul,
        stateText: s.cleared ? '已通关' : (s.unlocked ? '可挑战' : '未解锁')
      });
    });

    var cards = S.cardViews(st);
    var slots = st.lineup.map(function (uid, i) {
      var c = null;
      cards.forEach(function (x) { if (x.uid === uid) c = x; });
      return {
        index: i,
        label: ['一', '二', '三', '四', '五'][i],
        uid: uid,
        name: c ? c.name : '空位',
        art: c ? c.art : '',
        cls: c ? c.className : '',
        color: c ? c.color : '#5c5142',
        power: c ? c.power : 0,
        empty: !c
      };
    });

    var arena = {
      list: D.ARENA_NPCS.map(function (n, i) {
        return {
          index: i, name: n.name, faction: n.faction, rank: n.rank,
          motto: n.motto[i % n.motto.length], power: n.power,
          cls: D.CLASSES[n.classId].name,
          defeated: i < st.progress.arena.rank,
          current: i === this.data.arena.index
        };
      }, this),
      index: this.data.arena.index,
      rank: D.ARENA_RANKS[Math.min(D.ARENA_RANKS.length - 1, Math.floor(st.progress.arena.rank / 3))],
      wins: st.progress.arena.wins,
      losses: st.progress.arena.losses
    };

    var bossList = D.WORLD_BOSS.map(function (b, i) {
      return {
        index: i, id: b.id, name: b.name, desc: b.desc, power: b.power,
        hp: b.hp, rewardText: S.rewardText(Object.keys(b.rewards).map(function (k) { return { type: k, amount: b.rewards[k] }; })),
        killed: !!st.progress.bossKilled[b.id]
      };
    });

    var quests = S.questViews(st);
    var detail = null;
    var selUid = this.data.lineup.selectedUid;
    if (selUid >= 0) {
      cards.forEach(function (c) {
        if (c.uid === selUid) {
          detail = Object.assign({}, c, {
            upgradeCost: S.upgradeCost(c),
            starCost: S.starCost(c),
            skillCost: S.skillCost(c),
            equipList: S.equipmentViews(st).filter(function (e) { return e.slot === 'weapon' || e.slot === 'toy' || e.slot === 'rune'; }),
            skills: [
              { name: '主动技 · ' + c.title, text: c.skill },
              { name: '被动一', text: c.passive1 },
              { name: '被动二', text: c.passive2 },
              { name: '被动三', text: c.passive3 }
            ]
          });
        }
      });
    }

    var bagItems = S.equipmentViews(st).map(function (e) {
      var owner = '';
      st.cards.forEach(function (c) {
        if (c.equip && c.equip[e.slot] === e.id) {
          var h = D.HERO_MAP[c.id];
          owner = h ? h.name : '';
        }
      });
      return Object.assign({}, e, { owner: owner });
    });
    var bagSlot = this.data.bag.slot;
    var bagVisible = bagItems.filter(function (e) { return e.slot === bagSlot; });

    var gachaRecent = st.cards.slice(-12).reverse().map(function (c) {
      var h = D.HERO_MAP[c.id];
      return {
        uid: c.uid, name: h.name, art: h.art, rarity: h.rarity,
        rarityName: D.RARITY[h.rarity].name, color: h.color, dup: true
      };
    });

    // 主城补充字段
    home.playerName = st.player.name;
    home.powerText = S.fmtNum(home.power);
    home.progressPct = Math.round((home.cleared / home.total) * 100);
    home.slots = slots.map(function (s) {
      return { label: s.label, name: s.name, art: s.art, empty: s.empty, color: s.color };
    });

    // 塔
    var nextFloor = st.progress.tower + 1;
    var towerView = {
      maxFloor: st.progress.tower,
      nextFloor: nextFloor,
      needPower: 1800 + nextFloor * 260
    };

    // 武将详情补充字段
    if (detail) {
      detail.rarityName = D.RARITY[detail.rarity].name;
      detail.equippedSlots = [];
      D.EQUIP_SLOTS.forEach(function (slot) {
        var eid = (detail.equip && detail.equip[slot.id]) || '';
        var nm = '';
        D.EQUIPMENT.forEach(function (e) { if (e.id === eid) nm = e.name; });
        var lv = (detail.equipLv && detail.equipLv[slot.id]) ? detail.equipLv[slot.id] : 0;
        detail.equippedSlots.push({
          slot: slot.id,
          slotName: slot.name,
          name: nm || '未装备',
          level: lv
        });
      });
    }

    // 任务百分比
    var questOut = quests.map(function (q) {
      return Object.assign({}, q, { pct: Math.round((q.cur / q.target) * 100) });
    });
    var giftOut = S.giftViews(st).map(function (g) {
      return Object.assign({}, g, {
        progressPct: Math.round(g.progress * 100),
        rewardText: S.rewardText(g.rewards)
      });
    });

    // 阵容过滤后列表
    var filterName = this.data.lineup.filter;
    var filteredCards = cards.filter(function (c) { return filterName === '全部' || c.className === filterName; });
    var otherCards = cards.filter(function (c) { return c.uid !== selUid; });

    // 图鉴过滤
    var codexFaction = this.data.welfare.codexFaction || '全部';
    var codexRarity = this.data.welfare.codexRarity || '全部';
    var codex = S.codexViews(st, codexFaction, codexRarity);

    this.setData({
      res: res,
      claimable: home.claimable,
      home: home,
      'campaign.stages': stages,
      'campaign.chapterIndex': chapterIndex,
      'campaign.scene': this.chapters[chapterIndex] ? this.chapters[chapterIndex].scene : '',
      'campaign.chapterName': this.chapters[chapterIndex] ? this.chapters[chapterIndex].name : '',
      'lineup.cards': cards,
      'lineup.filteredCards': filteredCards,
      'lineup.otherCards': otherCards,
      'lineup.slots': slots,
      'lineup.bindings': S.activeBindings(st),
      'lineup.power': S.calcTeamPower(st),
      'lineup.selectedUid': selUid,
      detail: detail,
      'arena.list': arena.list,
      'arena.rank': arena.rank,
      'arena.wins': arena.wins,
      'arena.losses': arena.losses,
      'boss.list': bossList,
      'gacha.pity': st.gacha.pity,
      'gacha.total': st.gacha.total,
      'gacha.pityPct': Math.round((st.gacha.pity / D.GACHA.pity) * 100),
      'gacha.recent': gachaRecent,
      'bag.items': bagItems,
      'bag.visibleItems': bagVisible,
      'tower.maxFloor': towerView.maxFloor,
      'tower.nextFloor': towerView.nextFloor,
      'tower.needPower': towerView.needPower,
      'welfare.quests': questOut,
      'welfare.daily': questOut.filter(function (q) { return q.scope === 'daily'; }),
      'welfare.growth': questOut.filter(function (q) { return q.scope === 'growth'; }),
      'welfare.gifts': giftOut,
      'welfare.shop': D.SHOP.map(function (s) {
        return {
          id: s.id, name: s.name, icon: s.icon, desc: s.desc,
          costText: costText(s.cost), amount: s.amount,
          costKey: Object.keys(s.cost)[0]
        };
      }),
      'welfare.stories': S.storyViews(st),
      'welfare.codex': codex,
      'codexTotal': D.HEROES.length,
      'welfare.codes': Object.keys(D.REDEEM_CODES).map(function (c) {
        return { code: c, desc: D.REDEEM_CODES[c].desc, used: !!st.codes[c] };
      })
    });
  },

  // ---------------- 导航 ----------------
  switchTab: function (e) {
    var tab = e.currentTarget.dataset.tab;
    this.setData({ tab: tab });
    if (tab === 'gacha') this.setData({ 'gacha.showResult': false });
    this.refresh();
  },

  switchBattleMode: function (e) {
    this.setData({ battleMode: e.currentTarget.dataset.mode });
    this.refresh();
  },

  noop: function () {},

  // ---------------- 主城 ----------------
  claimIdle: function () {
    var r = S.claimIdle(this.state);
    if (!r.ok) return this.toast(r.msg);
    var lines = [];
    lines.push('离线挂机结算完成');
    lines.push('银两 +' + S.fmtNum(r.info.gain.silver));
    lines.push('精铁 +' + S.fmtNum(r.info.gain.iron));
    lines.push('元宝 +' + S.fmtNum(r.info.gain.gold));
    if (r.info.pushInfo && r.info.pushInfo.count) {
      lines.push('挂机期间自动推图 ' + r.info.pushInfo.count + ' 关');
    }
    this.refresh();
    this.showModal('挂机收益', lines);
  },

  upgradeIdle: function () {
    var r = S.upgradeIdle(this.state);
    if (!r.ok) return this.toast(r.msg);
    this.refresh();
    this.toast('挂机上限提升至 ' + r.hours + ' 小时');
  },

  gotoCampaign: function (e) {
    var ch = e.currentTarget.dataset.chapter;
    if (ch !== undefined) this.setData({ 'campaign.chapterIndex': ch, tab: 'campaign' });
    else this.setData({ tab: 'campaign' });
    this.refresh();
  },

  // ---------------- 征战 ----------------
  selectChapter: function (e) {
    var idx = e.currentTarget.dataset.index;
    this.setData({ 'campaign.chapterIndex': idx });
    this.refresh();
  },

  openStage: function (e) {
    var idx = e.currentTarget.dataset.index;
    var st = this.state;
    var stage = D.STAGES[idx];
    if (!stage) return;
    if (idx > st.progress.highestCleared + 1) return this.toast('需先通关前一关');
    if (st.progress.highestCleared >= idx) {
      // 已通关，提示扫荡
      return this.openSweep(idx);
    }
    var r = S.previewBattle(st, 'stage', idx);
    if (!r.ok) return this.toast(r.msg);
    wx.navigateTo({ url: '/pages/battle/index?mode=stage&arg=' + idx });
  },

  openSweep: function (idx) {
    var stage = D.STAGES[idx];
    var self = this;
    this.showModal('扫荡 ' + stage.name, [
      '快速扫荡已通关关卡',
      '银两 +' + S.fmtNum(stage.silver) + ' / 次',
      '将魂 +' + stage.soul + ' / 次',
      '奖励以实际结算为准'
    ], [
      { text: '扫荡 1 次', action: function () { self.doSweep(idx, 1); } },
      { text: '扫荡 5 次', action: function () { self.doSweep(idx, 5); } }
    ]);
  },

  doSweep: function (idx, times) {
    var r = S.sweepStage(this.state, idx, times);
    if (!r.ok) return this.toast(r.msg);
    this.closeModal();
    this.refresh();
    this.showModal('扫荡完成', [
      '成功 ' + r.wins + ' / ' + r.times + ' 次',
      '银两 +' + S.fmtNum(r.got.silver),
      '精铁 +' + S.fmtNum(r.got.iron),
      '将魂 +' + r.got.soul
    ]);
  },

  // 英灵塔
  openTower: function () {
    this.setData({ tab: 'campaign', battleMode: 'tower' });
    this.refresh();
  },

  towerFight: function () {
    var st = this.state;
    var floor = st.progress.tower + 1;
    var r = S.previewBattle(st, 'tower', floor);
    if (!r.ok) return this.toast(r.msg);
    wx.navigateTo({ url: '/pages/battle/index?mode=tower&arg=' + floor });
  },

  // 竞技场
  openArena: function () {
    this.setData({ tab: 'campaign', battleMode: 'arena' });
    this.refresh();
  },

  selectArena: function (e) {
    this.setData({ 'arena.index': e.currentTarget.dataset.index });
    this.refresh();
  },

  arenaFight: function () {
    var idx = this.data.arena.index;
    var r = S.previewBattle(this.state, 'arena', idx);
    if (!r.ok) return this.toast(r.msg);
    wx.navigateTo({ url: '/pages/battle/index?mode=arena&arg=' + idx });
  },

  // 世界 BOSS
  openBoss: function () {
    this.setData({ tab: 'campaign', battleMode: 'boss' });
    this.refresh();
  },

  selectBoss: function () {
    var idx = this.data.boss.index;
    var bossId = D.WORLD_BOSS[idx].id;
    var r = S.previewBattle(this.state, 'boss', bossId);
    if (!r.ok) return this.toast(r.msg);
    wx.navigateTo({ url: '/pages/battle/index?mode=boss&arg=' + bossId });
  },

  // ---------------- 战斗演出 ----------------
  startBattle: function (payload) {
    var rounds = payload.rounds || [];
    var prepared = rounds.map(function (r) {
      return {
        no: r.no,
        events: r.events.map(function (e) {
          return {
            type: e.type,
            typeText: typeLabel(e.type),
            actor: e.actor, target: e.target, value: e.value,
            crit: !!e.crit, text: e.text
          };
        })
      };
    });
    this.setData({
      'battle.show': true,
      'battle.mode': payload.mode || 'stage',
      'battle.title': payload.title,
      'battle.rounds': prepared,
      'battle.roundIndex': 0,
      'battle.logs': prepared.length ? prepared[0].events : [],
      'battle.win': payload.win,
      'battle.rewardText': payload.rewardText || '',
      'battle.extra': payload.extra || '',
      'battle.allyHpPct': 100,
      'battle.enemyHpPct': 100
    });
    this.refresh();
    this.playRound();
  },

  playRound: function () {
    var self = this;
    var b = this.data.battle;
    if (b.roundIndex >= b.rounds.length) {
      this.setData({ 'battle.roundIndex': b.rounds.length });
      this.refresh();
      return;
    }
    var round = b.rounds[b.roundIndex];
    var total = b.rounds.length || 1;
    var prog = b.roundIndex / total;
    this.setData({
      'battle.roundIndex': b.roundIndex,
      'battle.logs': round.events,
      'battle.enemyHpPct': Math.max(0, Math.round(100 - prog * 100)),
      'battle.allyHpPct': Math.max(12, Math.round(100 - prog * 62)),
      'battle.animKey': 'r' + b.roundIndex + '-' + Date.now()
    });
    this.refresh();
    this.battleTimer = setTimeout(function () {
      self.playRound();
    }, 1500);
  },

  skipBattle: function () {
    if (this.battleTimer) clearTimeout(this.battleTimer);
    var b = this.data.battle;
    var last = b.rounds.length ? b.rounds[b.rounds.length - 1].events : [];
    this.setData({
      'battle.roundIndex': b.rounds.length,
      'battle.logs': last,
      'battle.enemyHpPct': b.win ? 0 : 30,
      'battle.allyHpPct': b.win ? 45 : 8
    });
    this.refresh();
  },

  closeBattle: function () {
    if (this.battleTimer) clearTimeout(this.battleTimer);
    this.setData({ 'battle.show': false });
    this.refresh();
  },

  // ---------------- 招募 ----------------
  doDraw: function (e) {
    var count = e.currentTarget.dataset.count === '10' ? 10 : 1;
    var self = this;
    this.setData({ 'gacha.drawing': true });
    setTimeout(function () {
      var r = S.performDraw(self.state, count, count === 10);
      self.setData({ 'gacha.drawing': false });
      if (!r.ok) { self.toast(r.msg); return; }
      var results = r.results.map(function (x) {
        var h = x.hero;
        return {
          name: h.name, art: h.art, rarity: x.rarity,
          rarityName: D.RARITY[x.rarity].name,
          color: D.RARITY[x.rarity].color,
          dup: x.dup, soul: x.soul || 0,
          title: h.title, className: h.className, faction: h.faction
        };
      });
      self.setData({ 'gacha.results': results, 'gacha.showResult': true });
      self.refresh();
    }, 700);
  },

  closeDraw: function () {
    this.setData({ 'gacha.showResult': false });
  },

  // ---------------- 阵容 ----------------
  selectCard: function (e) {
    var uid = e.currentTarget.dataset.uid;
    this.setData({ 'lineup.selectedUid': uid });
    this.refresh();
  },

  selectSlot: function (e) {
    var idx = e.currentTarget.dataset.index;
    var uid = this.data.lineup.selectedUid;
    if (uid < 0) return this.toast('请先选择一名武将');
    var r = S.setLineup(this.state, idx, uid);
    if (!r.ok) return this.toast(r.msg);
    this.refresh();
    this.toast('布阵成功 · 当前战力 ' + S.fmtNum(r.power));
  },

  clearSlot: function (e) {
    var idx = e.currentTarget.dataset.index;
    S.setLineup(this.state, idx, -1);
    this.refresh();
  },

  autoLineup: function () {
    var r = S.autoLineup(this.state);
    this.refresh();
    this.toast('一键布阵 · 战力 ' + S.fmtNum(r.power));
  },

  upgradeCard: function () {
    var uid = this.data.lineup.selectedUid;
    var r = S.upgradeCard(this.state, uid, 1);
    if (!r.ok) return this.toast(r.msg);
    this.refresh();
    this.toast('升级成功 · Lv.' + r.card.level);
  },

  upgradeCardTen: function () {
    var uid = this.data.lineup.selectedUid;
    var r = S.upgradeCard(this.state, uid, 10);
    if (!r.ok) return this.toast(r.msg);
    this.refresh();
    this.toast('连续升级 ' + r.done + ' 次 · Lv.' + r.card.level);
  },

  starUpCard: function () {
    var uid = this.data.lineup.selectedUid;
    var r = S.starUpCard(this.state, uid);
    if (!r.ok) return this.toast(r.msg);
    this.refresh();
    this.toast('突破成功 · ' + r.card.star + ' 星');
  },

  upgradeSkill: function () {
    var uid = this.data.lineup.selectedUid;
    var r = S.upgradeSkill(this.state, uid);
    if (!r.ok) return this.toast(r.msg);
    this.refresh();
    this.toast('技能精进至 Lv.' + r.card.skillLv);
  },

  equipItem: function (e) {
    var uid = this.data.lineup.selectedUid;
    var id = e.currentTarget.dataset.id;
    var r = S.equipItem(this.state, uid, id);
    if (!r.ok) return this.toast(r.msg);
    this.refresh();
    this.toast('已装备 ' + r.equip.name);
  },

  upgradeEquip: function (e) {
    var uid = this.data.lineup.selectedUid;
    var slot = e.currentTarget.dataset.slot;
    var r = S.upgradeEquip(this.state, uid, slot);
    if (!r.ok) return this.toast(r.msg);
    this.refresh();
    this.toast('强化成功 +' + r.level);
  },

  inheritTo: function (e) {
    var fromUid = this.data.lineup.selectedUid;
    var toUid = e.currentTarget.dataset.uid;
    var r = S.inheritCard(this.state, fromUid, toUid);
    if (!r.ok) return this.toast(r.msg);
    this.refresh();
    this.showModal('一键继承', [
      '已将等级、星级、装备全部转移',
      '返还银两 ' + S.fmtNum(r.refund.silver),
      '返还精铁 ' + S.fmtNum(r.refund.iron)
    ]);
  },

  filterLineup: function (e) {
    var f = e.currentTarget.dataset.filter;
    this.setData({ 'lineup.filter': f });
    this.refresh();
  },

  // ---------------- 行囊 ----------------
  switchBagSlot: function (e) {
    this.setData({ 'bag.slot': e.currentTarget.dataset.slot });
    this.refresh();
  },

  // ---------------- 福缘 ----------------
  switchWelfareTab: function (e) {
    this.setData({ 'welfare.tab': e.currentTarget.dataset.tab });
    this.refresh();
  },

  claimQuest: function (e) {
    var id = e.currentTarget.dataset.id;
    var r = S.claimQuest(this.state, id);
    if (!r.ok) return this.toast(r.msg);
    this.refresh();
    this.toast('已领取 ' + S.rewardText(r.rewards));
  },

  claimAll: function () {
    var r = S.claimAllQuests(this.state);
    if (!r.count) return this.toast('暂无可领取奖励');
    this.refresh();
    this.showModal('一键领取', ['共领取 ' + r.count + ' 项奖励', S.rewardText(Object.keys(r.got).map(function (k) {
      return { type: k, amount: r.got[k] };
    }))]);
  },

  claimGift: function (e) {
    var id = e.currentTarget.dataset.id;
    var r = S.claimGift(this.state, id);
    if (!r.ok) return this.toast(r.msg);
    this.refresh();
    this.showModal('礼包已领取', [S.rewardText(r.rewards)]);
  },

  claimAllGifts: function () {
    var r = S.claimAllGifts(this.state);
    if (!r.count) return this.toast('暂无可领取礼包');
    this.refresh();
    this.showModal('礼包已领取', [S.rewardText(Object.keys(r.got).map(function (k) {
      return { type: k, amount: r.got[k] };
    }))]);
  },

  buyShop: function (e) {
    var id = e.currentTarget.dataset.id;
    var r = S.shopBuy(this.state, id);
    if (!r.ok) return this.toast(r.msg);
    this.refresh();
    this.toast('兑换成功 · ' + r.item.name + ' ×' + r.item.amount);
  },

  onCodeInput: function (e) {
    this.setData({ 'welfare.codeInput': e.detail.value });
  },

  redeem: function () {
    var code = this.data.welfare.codeInput;
    var r = S.redeemCode(this.state, code);
    if (!r.ok) return this.toast(r.msg);
    this.setData({ 'welfare.codeInput': '' });
    this.refresh();
    this.showModal('兑换成功', [S.rewardText(r.rewards)]);
  },

  fillCode: function (e) {
    this.setData({ 'welfare.codeInput': e.currentTarget.dataset.code });
  },

  // 剧情
  openStory: function (e) {
    var id = e.currentTarget.dataset.id;
    var node = null;
    this.data.welfare.stories.forEach(function (s) { if (s.id === id) node = s; });
    if (!node) return;
    if (!node.unlocked) return this.toast('尚未解锁该剧情');
    if (node.chosen >= 0) {
      return this.showModal(node.title, [node.result]);
    }
    this.setData({
      'story.show': true,
      'story.node': node,
      'story.index': 0,
      'story.typed': '',
      'story.typing': true,
      'story.choicesShow': false,
      'story.resultShow': false,
      'story.resultText': '',
      'story.choices': node.choices
    });
    this.startTyping(node.lines[0]);
  },

  startTyping: function (text) {
    var self = this;
    var i = 0;
    if (this.typeTimer) clearInterval(this.typeTimer);
    this.typeTimer = setInterval(function () {
      i++;
      if (i >= text.length) {
        clearInterval(self.typeTimer);
        self.setData({ 'story.typed': text, 'story.typing': false });
        return;
      }
      self.setData({ 'story.typed': text.slice(0, i) });
    }, 34);
  },

  advanceStory: function () {
    var st = this.data.story;
    if (st.typing) {
      if (this.typeTimer) clearInterval(this.typeTimer);
      this.setData({ 'story.typed': st.node.lines[st.index], 'story.typing': false });
      return;
    }
    if (st.index < st.node.lines.length - 1) {
      var next = st.index + 1;
      this.setData({ 'story.index': next, 'story.typed': '', 'story.typing': true });
      this.startTyping(st.node.lines[next]);
      return;
    }
    this.setData({ 'story.choicesShow': true });
  },

  chooseStory: function (e) {
    var idx = e.currentTarget.dataset.index;
    var nodeId = this.data.story.node.id;
    var r = S.chooseStory(this.state, nodeId, idx);
    if (!r.ok) return this.toast(r.msg);
    this.setData({
      'story.choicesShow': false,
      'story.resultShow': true,
      'story.resultText': r.result,
      'story.rewardText': r.rewards.length ? S.rewardText(r.rewards) : ''
    });
    this.refresh();
  },

  closeStory: function () {
    if (this.typeTimer) clearInterval(this.typeTimer);
    this.setData({ 'story.show': false });
  },

  // 图鉴筛选
  setCodexFaction: function (e) {
    this.setData({ 'welfare.codexFaction': e.currentTarget.dataset.value });
    this.refresh();
  },

  setCodexRarity: function (e) {
    this.setData({ 'welfare.codexRarity': e.currentTarget.dataset.value });
    this.refresh();
  },

  // ---------------- 浮层 ----------------
  showModal: function (title, lines, actions) {
    this.setData({
      'modal.show': true,
      'modal.title': title,
      'modal.lines': lines || [],
      'modal.actions': actions || []
    });
  },

  closeModal: function () {
    this.setData({ 'modal.show': false, 'modal.actions': [] });
  },

  modalAction: function (e) {
    var idx = e.currentTarget.dataset.index;
    var actions = this.data.modal.actions || [];
    if (actions[idx] && actions[idx].action) actions[idx].action();
    else this.closeModal();
  },

  toast: function (msg) {
    this.setData({ toast: msg });
    var self = this;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(function () { self.setData({ toast: '' }); }, 1800);
  }
});

function costText(cost) {
  var keys = Object.keys(cost);
  var parts = [];
  keys.forEach(function (k) {
    var res = D.RESOURCES[k];
    parts.push((res ? res.name : k) + ' ×' + cost[k]);
  });
  return parts.join(' + ');
}

function typeLabel(type) {
  if (type === 'skill') return '技';
  if (type === 'heal') return '疗';
  if (type === 'death') return '殁';
  if (type === 'buff') return 'buff';
  return '击';
}
