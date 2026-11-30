/** 模拟微信小程序运行环境，跑通《三国猎人》全部交互 */
global.wx = {
  _s: {},
  getStorageSync: function (k) { return this._s[k]; },
  setStorageSync: function (k, v) { this._s[k] = v; },
  navigateTo: function (o) { global.__navTo = o.url; },
  navigateBack: function () { global.__navBack = true; },
  showToast: function (o) { global.__toast = o.title; },
  getWindowInfo: function () { return { pixelRatio: 2, windowWidth: 375, windowHeight: 667 }; },
  createOffscreenCanvas: function () { return null; }
};

var path = require('path');
var ROOT = path.resolve(process.argv[2] || '.');
var S = require(path.join(ROOT, 'utils/store.js'));
global.Page = function (cfg) { global.pageConfig = cfg; };

require(path.join(ROOT, 'pages/index/index.js'));

var cfg = global.pageConfig;
var page = Object.assign({}, cfg);
page.data = JSON.parse(JSON.stringify(cfg.data));

page.setData = function (patch, cb) {
  Object.keys(patch).forEach(function (k) {
    if (k.indexOf('.') >= 0) {
      var parts = k.split('.');
      var obj = page.data;
      for (var i = 0; i < parts.length - 1; i++) {
        if (obj[parts[i]] === undefined) obj[parts[i]] = {};
        obj = obj[parts[i]];
      }
      obj[parts[parts.length - 1]] = patch[k];
    } else {
      page.data[k] = patch[k];
    }
  });
  if (cb) cb();
};

function ev(ds) { return { currentTarget: { dataset: ds }, detail: { value: ds.value || '' } }; }

var fails = [];
function check(name, cond, extra) {
  if (cond) console.log('  ✓ ' + name);
  else { console.log('  ✗ ' + name + (extra ? ' → ' + extra : '')); fails.push(name); }
}

console.log('\n=== 主城 ===');
page.onLoad();
check('onLoad 完成', page.data.home != null);
check('资源栏渲染', page.data.resList.length === 6);
check('章节列表', page.data.campaign.chapters.length === 6);
check('挂机面板', page.data.home.idle != null);
check('阵容槽位 5 个', page.data.home.slots.length === 5);
check('底栏 6 个页签', page.data.tabs.length === 6);

console.log('\n=== 征战：主线 ===');
page.switchTab(ev({ tab: 'campaign' }));
check('切到征战页', page.data.tab === 'campaign');
check('关卡列表 10 关', page.data.campaign.stages.length === 10);
page.selectChapter(ev({ index: 2 }));
check('切到第 3 章', page.data.campaign.chapterIndex === 2);
page.selectChapter(ev({ index: 0 }));
page.openStage(ev({ index: 0 }));
check('点击关卡跳转战斗页', global.__navTo === '/pages/battle/index?mode=stage&arg=0');
// 扫荡（先推进进度）
var st = page.state;
for (var i = 0; i < 3; i++) { require(path.join(ROOT, 'utils/store.js')).fightStage(st, i); }
page.refresh();
page.openStage(ev({ index: 0 }));
check('已通关可扫荡弹窗', page.data.modal.show === true);
page.doSweep(0, 3);
check('扫荡结算', page.data.modal.show === true);

console.log('\n=== 征战：英灵塔 ===');
page.switchBattleMode(ev({ mode: 'tower' }));
check('切到英灵塔', page.data.battleMode === 'tower');
page.towerFight();
check('塔战斗跳转', /\/pages\/battle\/index\?mode=tower/.test(global.__navTo || ''));
check('塔层结算入口可用', typeof S.previewBattle === 'function' && typeof S.settleBattle === 'function');

console.log('\n=== 征战：竞技场 ===');
page.switchBattleMode(ev({ mode: 'arena' }));
check('切到竞技场', page.data.battleMode === 'arena');
check('NPC 列表', page.data.arena.list.length === 20);
page.selectArena(ev({ index: 3 }));
page.arenaFight();
check('切磋跳转', /\/pages\/battle\/index\?mode=arena/.test(global.__navTo || ''));

console.log('\n=== 征战：世界 BOSS ===');
page.switchBattleMode(ev({ mode: 'boss' }));
check('切到 BOSS', page.data.battleMode === 'boss');
check('BOSS 列表', page.data.boss.list.length === 4);
page.selectBoss();
check('BOSS 战跳转', /\/pages\/battle\/index\?mode=boss/.test(global.__navTo || ''));

console.log('\n=== 招募 ===');
page.switchTab(ev({ tab: 'gacha' }));
check('切到招募', page.data.tab === 'gacha');
check('保底上限 50', page.data.gacha.pityMax === 50);
check('卡池 3 种', page.data.gacha.pools.length === 3);
page.doDraw(ev({ count: '10' }));
// 等待异步 700ms
setTimeout(function () {
  check('十连结果 10 个', page.data.gacha.results.length === 10, '实际 ' + page.data.gacha.results.length);
  check('结果浮层打开', page.data.gacha.showResult === true);
  check('结果含立绘', !!page.data.gacha.results[0].art);
  page.closeDraw();

  console.log('\n=== 阵容 ===');
  page.switchTab(ev({ tab: 'lineup' }));
  check('切到阵容', page.data.tab === 'lineup');
  check('武将列表非空', page.data.lineup.cards.length > 0);
  check('羁绊列表', page.data.lineup.bindings.length === 10);
  var uid = page.data.lineup.cards[0].uid;
  page.selectCard(ev({ uid: uid }));
  check('选中武将有详情', page.data.detail != null);
  check('详情含技能列表', page.data.detail.skills.length === 4);
  check('详情含装备槽', page.data.detail.equippedSlots.length === 3);
  page.selectSlot(ev({ index: 2 }));
  check('布阵成功', page.data.lineup.slots[2].uid === uid);
  page.upgradeCard();
  check('升级后等级 +1', page.data.detail.level > 1, 'level=' + page.data.detail.level);
  page.upgradeCardTen();
  check('连续升级', page.data.detail.level > 2);
  page.upgradeSkill();
  check('技能升级', page.data.detail.skillLv > 1);
  // 养成消耗较大，补充资源以覆盖强化/突破的花费
  page.state.res.iron = 99999;
  page.state.res.silver = 999999;
  page.state.res.soul = 99999;
  page.state.res.gold = 99999;
  page.equipItem(ev({ id: 'w_qingguang' }));
  check('装备穿戴', page.data.detail.equippedSlots[0].name === '青釭剑', page.data.detail.equippedSlots[0].name);
  page.upgradeEquip(ev({ slot: 'weapon' }));
  check('装备强化', page.data.detail.equippedSlots[0].level >= 1,
    'lv=' + page.data.detail.equippedSlots[0].level + ' iron=' + page.state.res.iron + ' toast=' + global.__toast);
  page.starUpCard();
  check('突破（可能资源不足但不应崩）', page.data.detail != null);
  page.filterLineup(ev({ filter: '猛将' }));
  check('职业筛选', page.data.lineup.filteredCards.every(function (c) { return c.className === '猛将'; }));
  page.filterLineup(ev({ filter: '全部' }));
  check('筛选恢复', page.data.lineup.filteredCards.length === page.data.lineup.cards.length);
  page.autoLineup();
  check('一键布阵后战力 > 0', page.data.lineup.power > 0);
  if (page.data.lineup.otherCards.length) {
    page.selectCard(ev({ uid: page.data.lineup.cards[0].uid }));
    page.inheritTo(ev({ uid: page.data.lineup.otherCards[0].uid }));
    check('一键继承弹窗', page.data.modal.show === true);
    page.closeModal();
  }

  console.log('\n=== 行囊 ===');
  page.switchTab(ev({ tab: 'bag' }));
  check('切到行囊', page.data.tab === 'bag');
  check('装备库非空', page.data.bag.items.length === 18);
  check('神兵可见', page.data.bag.visibleItems.length > 0);
  page.switchBagSlot(ev({ slot: 'toy' }));
  check('切到奇珍', page.data.bag.visibleItems.every(function (i) { return i.slot === 'toy'; }));
  page.switchBagSlot(ev({ slot: 'rune' }));
  check('切到兵符', page.data.bag.visibleItems.every(function (i) { return i.slot === 'rune'; }));

  console.log('\n=== 福缘 ===');
  page.switchTab(ev({ tab: 'welfare' }));
  check('切到福缘', page.data.tab === 'welfare');
  check('页签 5 个', page.data.welfare.tabs.length === 5);
  check('每日任务', page.data.welfare.daily.length === 6);
  check('成长任务', page.data.welfare.growth.length === 10);
  check('礼包 6 个', page.data.welfare.gifts.length === 6);
  check('礼包有进度条数据', page.data.welfare.gifts[0].progressPct >= 0);
  check('商店 5 项', page.data.welfare.shop.length === 5);
  check('密令列表', page.data.welfare.codes.length === 6);
  check('图鉴 55 将', page.data.welfare.codex.length === 55);
  check('剧情节点', page.data.welfare.stories.length === 17, '实际 ' + page.data.welfare.stories.length);

  page.switchWelfareTab(ev({ tab: 'gift' }));
  page.claimAllGifts();
  check('一键领礼包', page.data.modal.show === true);
  page.closeModal();

  page.switchWelfareTab(ev({ tab: 'quest' }));
  page.claimAll();
  check('一键领任务', page.data.modal.show === true);
  page.closeModal();

  page.switchWelfareTab(ev({ tab: 'shop' }));
  var goldBefore = page.state.res.gold;
  page.buyShop(ev({ id: 'shop_silver' }));
  check('商店兑换扣款', page.state.res.gold !== goldBefore);

  page.switchWelfareTab(ev({ tab: 'story' }));
  var storyNode = page.data.welfare.stories[0];
  page.openStory(ev({ id: storyNode.id }));
  check('剧情浮层', page.data.story.show === true);
  check('打字机启动', page.data.story.typing === true);
  page.advanceStory();
  check('跳过打字', page.data.story.typing === false);
  page.advanceStory();
  check('进入下一句', page.data.story.index === 1);
  page.advanceStory();
  page.advanceStory();
  check('选项出现', page.data.story.choicesShow === true);
  page.chooseStory(ev({ index: 0 }));
  check('选择后显示结果', page.data.story.resultShow === true);
  check('结果非空', page.data.story.resultText.length > 0);
  check('奖励文本非空', page.data.story.rewardText.length > 0);
  page.closeStory();
  check('关闭剧情', page.data.story.show === false);

  page.switchWelfareTab(ev({ tab: 'codex' }));
  page.setCodexFaction(ev({ value: '蜀' }));
  check('阵营筛选', page.data.welfare.codex.every(function (h) { return h.faction === '蜀'; }));
  page.setCodexRarity(ev({ value: '武神' }));
  check('品质筛选（叠加）', page.data.welfare.codex.length > 0 && page.data.welfare.codex.every(function (h) { return h.faction === '蜀' && h.rarityName === '武神'; }));
  page.setCodexFaction(ev({ value: '全部' }));
  page.setCodexRarity(ev({ value: '全部' }));
  check('筛选恢复', page.data.welfare.codex.length === 55);

  console.log('\n=== 兑换码 ===');
  page.setCodexFaction(ev({ value: '全部' }));
  page.switchWelfareTab(ev({ tab: 'shop' }));
  page.onCodeInput({ detail: { value: 'SANGUO666' } });
  page.redeem();
  check('兑换成功弹窗', page.data.modal.show === true);
  page.closeModal();
  page.onCodeInput({ detail: { value: 'BADCODE' } });
  page.redeem();
  check('无效兑换码被拒', page.data.toast.length > 0);

  console.log('\n=== 挂机 ===');
  page.switchTab(ev({ tab: 'home' }));
  page.state.lastIdleAt = Date.now() - 2 * 3600 * 1000;
  page.claimIdle();
  check('挂机领取弹窗', page.data.modal.show === true);
  page.closeModal();
  page.upgradeIdle();
  check('挂机上限提升', page.data.home.idle.hours > 4);

  console.log('\n=== 存档 ===');
  var rawSave = wx._s['sanguo_hunter_save_v1'];
  check('存档已写入', !!rawSave);
  var saved = typeof rawSave === 'string' ? JSON.parse(rawSave) : rawSave;
  check('存档含卡片', saved.cards.length > 0);
  check('存档含进度', typeof saved.progress === 'object');
  check('存档版本正确', saved.version === 3);

  console.log('\n' + (fails.length === 0 ? '✅ PAGE_SMOKE_OK (共 ' + '全部通过' + ')' : '❌ 失败 ' + fails.length + ' 项: ' + fails.join(', ')));
  process.exit(fails.length ? 1 : 0);
}, 900);
