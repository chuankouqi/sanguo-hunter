/**
 * 战斗场景契约
 * ------------------------------------------------------------------
 * 战斗逻辑（utils/store.js）负责算出「谁在第几回合对谁做了什么」，
 * 本模块负责把这些抽象事件翻译成「画面上发生什么」：
 *   - 战斗单位站位（我方左侧、敌方右侧）
 *   - 每个动作对应哪种特效（斩击 / 法术 / 治疗 / 增益 / 箭矢）
 *   - 立绘资源路径
 * 战斗页拿到这些数据后用 canvas 逐帧演出。
 */
var D = require('./data.js');

// 职业 -> 特效风格
var CLASS_FX = {
  war: { fx: 'slash', color: '#e8d9b0', label: '猛将' },
  guard: { fx: 'shield', color: '#9fb6c9', label: '守卫' },
  assassin: { fx: 'stab', color: '#c9d3dd', label: '刺客' },
  mage: { fx: 'arcane', color: '#8fb4d8', label: '谋士' },
  archer: { fx: 'arrow', color: '#d8c9a0', label: '弓手' },
  medic: { fx: 'holy', color: '#9fd6a8', label: '医者' }
};

function fxOf(clsId) {
  return CLASS_FX[clsId] || CLASS_FX.war;
}

/** 战斗立绘路径：优先用职业×阵营的全身像 */
function spriteOf(classId, faction) {
  var fac = D.FACTION_STYLE[faction];
  var key = fac ? fac.key : 'qun';
  return '/assets/sprites/' + classId + '_' + key + '.webp';
}

/**
 * 把 simulate() 的结果整理成可演出的战斗脚本。
 * @param rounds   [{no, events:[...]}]
 * @param allies   [{uid,name,cls,art,hp,maxHp,alive}]
 * @param enemies  [{name,cls,art,hp,maxHp,alive,boss}]
 */
function buildScript(rounds, allies, enemies) {
  var units = [];
  var byName = {};

  allies.forEach(function (a, i) {
    var u = {
      key: 'a' + i, side: 'ally', name: a.name, cls: a.cls,
      art: spriteOf(a.cls, a.faction), portrait: a.art,
      hp: a.hp, maxHp: a.maxHp, alive: true,
      slot: i, fx: fxOf(a.cls)
    };
    units.push(u); byName[a.name] = u;
  });
  enemies.forEach(function (e, i) {
    var u = {
      key: 'e' + i, side: 'enemy', name: e.name, cls: e.cls,
      art: spriteOf(e.cls, e.faction), portrait: e.portrait,
      hp: e.hp, maxHp: e.maxHp, alive: true, boss: !!e.boss,
      slot: i, fx: fxOf(e.cls)
    };
    units.push(u); byName[e.name] = u;
  });

  var steps = [];
  rounds.forEach(function (r) {
    var seq = [];
    r.events.forEach(function (ev) {
      var actor = byName[ev.actor];
      var target = ev.target === '全体' ? null : byName[ev.target];
      var item = {
        type: ev.type,
        actorKey: actor ? actor.key : '',
        targetKey: target ? target.key : '',
        targetName: ev.target,
        value: ev.value || 0,
        crit: !!ev.crit,
        fx: actor ? actor.fx.fx : 'slash',
        color: actor ? actor.fx.color : '#e8d9b0'
      };
      if (ev.type === 'skill' && actor) {
        // 技能按职业给不同特效
        item.fx = actor.fx.fx === 'arrow' ? 'arrow' : (actor.fx.fx === 'holy' ? 'holy' : 'arcane');
      }
      if (ev.type === 'heal') item.fx = 'holy';
      if (ev.type === 'death') item.fx = 'none';
      seq.push(item);
    });
    if (seq.length) steps.push({ no: r.no, actions: seq });
  });

  return { units: units, steps: steps };
}

module.exports = {
  CLASS_FX: CLASS_FX,
  fxOf: fxOf,
  spriteOf: spriteOf,
  buildScript: buildScript
};
