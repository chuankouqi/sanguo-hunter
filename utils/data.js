/**
 * 《三国猎人》数据层 —— 参照《王者猎人》系统骨架重构为三国题材单机版
 * 保留：六大职业 / 五人阵容 / 放置挂机 / 主线推图 / 爬塔 / 竞技场 / 世界BOSS
 *       装备三件套强化+一键继承 / 十连必出红将 / 羁绊 / 离线结算
 * 单机化：社交联盟、跨服 PVP、真人切磋全部替换为 NPC 演算与本地排行
 */

// ---------------------------------------------------------------- 职业体系
var CLASSES = {
  war:     { id: 'war',     name: '猛将', desc: '前排输出，狂暴收割', icon: '刃', atkMul: 1.25, hpMul: 1.05, defMul: 0.90, speed: 8,  role: '输出' },
  guard:   { id: 'guard',   name: '守卫', desc: '前排承伤，坚不可摧', icon: '盾', atkMul: 0.85, hpMul: 1.45, defMul: 1.40, speed: 5,  role: '坦克' },
  assassin: { id: 'assassin', name: '刺客', desc: '切入后排，斩首夺旗', icon: '影', atkMul: 1.35, hpMul: 0.80, defMul: 0.80, speed: 13, role: '爆发' },
  mage:    { id: 'mage',    name: '谋士', desc: '群体谋略，控制节奏', icon: '谋', atkMul: 1.30, hpMul: 0.85, defMul: 0.85, speed: 7,  role: '法系' },
  archer:  { id: 'archer',  name: '弓手', desc: '远程点杀，稳扎稳打', icon: '弓', atkMul: 1.20, hpMul: 0.90, defMul: 0.90, speed: 10, role: '物理' },
  medic:   { id: 'medic',   name: '医者', desc: '治疗增益，续航不断', icon: '药', atkMul: 0.70, hpMul: 1.05, defMul: 1.00, speed: 9,  role: '辅助' }
};
var CLASS_LIST = ['war', 'guard', 'assassin', 'mage', 'archer', 'medic'];

// ---------------------------------------------------------------- 品质体系
var RARITY = {
  1: { id: 1, name: '义士', short: '白', rate: 34, soul: 30,  color: '#9aa5b1', frame: '#c3ccd6' },
  2: { id: 2, name: '良将', short: '绿', rate: 30, soul: 60,  color: '#4f8a5b', frame: '#8fc79a' },
  3: { id: 3, name: '统将', short: '蓝', rate: 22, soul: 120, color: '#2f6fb5', frame: '#7fb2e0' },
  4: { id: 4, name: '名将', short: '紫', rate: 10, soul: 260, color: '#7b4fb5', frame: '#c0a0e0' },
  5: { id: 5, name: '武神', short: '金', rate: 4,  soul: 600, color: '#c8861a', frame: '#f0c65a' }
};
var RARITY_ORDER = [5, 4, 3, 2, 1];

// ---------------------------------------------------------------- 阵营
var FACTIONS = ['蜀', '魏', '吴', '群'];
var FACTION_STYLE = {
  '蜀': { key: 'shu', color: '#b02e28', deep: '#6d1a16', desc: '仁德义薄云天' },
  '魏': { key: 'wei', color: '#3a6ea5', deep: '#1e3a5c', desc: '枭雄谋略天下' },
  '吴': { key: 'wu',  color: '#2f8a72', deep: '#16463a', desc: '江东虎踞龙盘' },
  '群': { key: 'qun', color: '#7b4fb5', deep: '#3f2358', desc: '群雄逐鹿乱世' }
};

// ---------------------------------------------------------------- 武将表
// [id, 名, 阵营, 职业, 品质, 称号, 主动技能, 被动1, 被动2, 被动3, 攻, 血, 防, 速]
var HERO_SEED = [
  // ===== 蜀 =====
  ['liubei',   '刘备',   '蜀', 'war',     5, '仁德之君', '仁德结义：全体回复兵力并提升攻击', '仁德：每回合回复全队 3% 兵力', '虎威：免疫首次致命伤害', '携民：击破奖励额外银两', 430, 1850, 200, 62],
  ['guanyu',   '关羽',   '蜀', 'war',     5, '武圣',     '青龙偃月：斩将夺旗，对单体造成巨额伤害', '武圣：攻击附带 12% 破甲', '义绝：击杀低于半血敌人暴击', '威震：出场震慑敌方前排', 460, 1780, 195, 60],
  ['zhaoyun',  '赵云',   '蜀', 'assassin',5, '常山虎将', '七进七出：连续突进三段伤害', '龙胆：闪避提升 30%', '银枪：先手攻击额外伤害', '一身是胆：血量越低攻击越高', 445, 1660, 175, 82],
  ['zhuge',    '诸葛亮', '蜀', 'mage',    5, '卧龙',     '八阵图：降低敌方全体攻击并造成谋略伤害', '神机：全队谋略伤害提升 15%', '空城：敌方单体攻击时反伤', '锦囊：每场战斗首次释放加护盾', 435, 1580, 170, 68],
  ['zhangfei', '张飞',   '蜀', 'guard',   4, '万人敌',   '燕人咆哮：怒吼降低敌方全体防御', '万人敌：血量越厚减伤越高', '咆哮：开局提升全队攻击', '粗豪：击破恢复自身兵力', 395, 1560, 170, 52],
  ['machao',   '马超',   '蜀', 'war',     4, '锦马超',   '铁骑冲锋：对敌方骑兵造成额外伤害', '西凉铁骑：开局先手', '神威：击破后叠加攻击', '锦马：速度提升并先制', 385, 1430, 155, 78],
  ['huangzhong','黄忠',   '蜀', 'archer',  4, '百步穿杨', '烈弓破军：远程狙杀，暴击伤害提升 50%', '老当益壮：年龄化为攻击加成', '神射：无视敌方部分防御', '定军：击破远距离目标必暴', 380, 1330, 140, 74],
  ['jiangwei', '姜维',   '蜀', 'war',     4, '继承丞相', '天水麒麟：连击两次并提升谋略伤害', '继承：拥有丞相的先手优势', '锐气：每回合叠加攻击', '北伐：击破获得额外资源', 370, 1380, 145, 75],
  ['pangtong', '庞统',   '蜀', 'mage',    4, '凤雏',     '连环计：使敌方全体受到额外伤害', '凤雏：与卧龙同时上阵提升效果', '天机：控制时长提升', '隐忍：血量过半后爆发', 355, 1290, 135, 66],
  ['huangyue', '黄月英', '蜀', 'medic',   4, '巧匠',     '木牛流马：治疗全队并提升攻击', '机巧：装备强化效率提升', '连弩：弓手额外射程', '发明：击杀获得精铁', 330, 1360, 140, 70],
  ['weiyan',   '魏延',   '蜀', 'war',     3, '奇兵突袭', '奇袭：突进敌方后排造成大量伤害', '奇兵：攻击越低伤害越高', '子午谷：击杀后进入狂暴', '孤勇：血量低时减伤', 300, 1120, 120, 72],
  ['mizhu',    '糜竺',   '蜀', 'medic',   3, '商贾巨富', '散财聚兵：立即获得大量资源', '巨富：银两获取翻倍', '仁义：全队兵力上限提升', '商道：击杀掉落额外元宝', 265, 1180, 125, 64],
  ['fazheng',  '法正',   '蜀', 'mage',    3, '睚眦必报', '反间：降低敌方单体攻击并造成伤害', '毒计：使敌方持续掉血', '快手：先于敌方出手', '报恩：击破强化装备', 285, 1050, 112, 73],
  ['jiangwan', '蒋琬',   '蜀', 'medic',   2, '恭默守成', '守成：为全队提供护盾', '稳守：全队防御提升', '勤政：资源获取增加', '持重：战力不足时不易战败', 210, 980, 118, 58],
  ['milin',    '糜夫人', '蜀', 'archer',  1, '乡野射手', '快射：连续射击两次', '眼力：暴击率提升', '坚韧：受到伤害降低', '守土：驻守不乱', 165, 760, 80, 66],

  // ===== 魏 =====
  ['caocao',   '曹操',   '魏', 'war',     5, '乱世枭雄', '号令天下：提升全队攻击并下令集火', '奸雄：每次击杀叠加永久攻击', '护驾：受到致命伤时免疫', '唯才是举：击杀回血并获资源', 445, 1880, 205, 66],
  ['simayi',   '司马懿', '魏', 'mage',    5, '鹰视狼顾', '鹰视：回合末追加一次谋略伤害', '狼顾：敌人越少伤害越高', '隐忍：蓄力后一击爆发', '谋主：全队暴击率提升', 430, 1700, 180, 72],
  ['zhangliao','张辽',   '魏', 'war',     5, '威震逍遥津','威震：首回合暴击提升 40% 并突进', '突袭：开局额外一次攻击', '骁勇：击杀叠加速度', '止啼：震慑敌方单体', 450, 1640, 168, 88],
  ['xuchu',    '许褚',   '魏', 'guard',   4, '虎痴',     '裸衣：血量越低攻击提升越高', '虎痴：不会被打断', '护卫：吸引敌方单体仇恨', '猛进：击破后立即再动', 405, 1620, 175, 50],
  ['xiahou',   '夏侯惇','魏', 'guard',   4, '独眼豪勇', '拔矢啖睛：受伤后反弹伤害并提升防御', '独眼：每损失一血提升防御', '刚烈：受到伤害减免', '同宗：魏将同时上阵提升战力', 390, 1540, 170, 56],
  ['guojia',   '郭嘉',   '魏', 'mage',    4, '鬼谋',     '天妒：提升全队暴击率 12%', '鬼谋：预判敌方下次行动', '遗计：阵亡后仍给予增益', '洞察：控制敌人更久', 360, 1230, 120, 76],
  ['xuhuang',  '徐晃',   '魏', 'war',     3, '长驱直入', '断粮：直取敌方后排造成伤害', '治军：全队防御提升', '断敌：降低敌方治疗效果', '勤勇：连续胜利叠加攻击', 290, 1080, 118, 64],
  ['zhenji',   '甄姬',   '魏', 'medic',   3, '洛水之神', '洛神：为全队回复兵力并驱散减益', '洛水：回复量随法系提升', '倾国：降低敌方攻击', '冰心：免疫首次控制', 270, 1120, 125, 62],
  ['caoren',   '曹仁',   '魏', 'guard',   3, '固守',     '据守：大幅提升防御并嘲讽', '天堑：坚守阵地不被动摇', '鏖战：每回合回复兵力', '大守：全员防御加成', 280, 1180, 135, 48],
  ['yuejin',   '乐进',   '魏', 'war',     2, '先登陷阵', '先登：第一个出手伤害提升', '陷阵：突破敌方前排', '勇毅：血量低于半血攻速提升', '军纪：提升全队先手', 235, 900, 92, 76],
  ['lidian',   '李典',   '魏', 'guard',   2, '儒将之风', '同心：提升同阵营武将防御', '军规：全队受到伤害降低', '持重：降低我方受到的debuff', '厚德：提升银两获取', 215, 960, 108, 55],
  ['dianwei',  '典韦',   '魏', 'guard',   3, '古之恶来', '双戟：撕裂敌方前排', '死忠：护卫主将不受致命伤', '横扫：范围内全体伤害', '悍勇：击破恢复兵力', 300, 1250, 132, 60],
  ['chouchan', '曹纯',   '魏', 'archer',  2, '虎豹骑',   '疾射：连射三名敌人', '虎豹：冲锋后攻击提升', '锐骑：速度加成', '统御：提升骑兵伤害', 225, 880, 88, 82],

  // ===== 吴 =====
  ['sunquan',  '孙权',   '吴', 'war',     5, '江东霸主', '制衡：提升全队兵力上限与防御', '江东：吴将同时上阵战力提升', '决断：战斗开始获得护盾', '用人不疑：伤害减免提升', 425, 1900, 210, 60],
  ['zhouyu',   '周瑜',   '吴', 'mage',    5, '火烧赤壁', '赤壁：全体敌人持续灼烧', '英气：法系伤害提升', '反间：敌方互相降低攻击', '都督：吴将暴击率提升', 450, 1600, 172, 74],
  ['luxun',    '陆逊',   '吴', 'mage',    5, '书生拜将', '火计：敌方全体灼烧并降低防御', '谦逊：受到的伤害大幅降低', '连营：持续作战能力提升', '大都督：友方火系伤害提升', 435, 1630, 178, 70],
  ['ganning',  '甘宁',   '吴', 'assassin',4, '锦帆贼',   '百骑劫营：突袭敌方后排并眩晕', '锦帆：先手必暴击', '劫营：击杀后再次行动', '粗豪：气血越高暴击越高', 405, 1350, 132, 90],
  ['sunce',    '孙策',   '吴', 'war',     4, '江东小霸王','小霸王：开局爆发，攻击提升 30%', '激昂：血量越低攻击越高', '冲阵：突破敌方前排', '英魂：击破获得额外资源', 410, 1420, 148, 92],
  ['lvmeng',   '吕蒙',   '吴', 'assassin',4, '白衣渡江', '白衣：潜行突袭无视部分防御', '白衣渡江：先手爆发', '克己：不吃敌方减益', '勤学：升级收益提升', 385, 1330, 130, 88],
  ['taishi',   '太史慈', '吴', 'archer',  4, '神射手',   '天射：远程狙杀并使命中提升', '神射：射程与暴击提升', '双戟：近战亦能作战', '信义：友军受伤时减伤', 390, 1330, 136, 80],
  ['huanggai', '黄盖',   '吴', 'war',     3, '苦肉计',   '苦肉：牺牲兵力换取全体攻击提升', '老将：经验与银两加成', '诈降：降低敌方命中', '硬骨头：血量低不倒下', 280, 1180, 118, 62],
  ['daqiao',   '大乔',   '吴', 'medic',   3, '国色',     '国色：治疗全队并提升速度', '流离：闪避敌方单体', '美人计：降低敌方单体攻击', '水乡：布阵时治疗量提升', 265, 1140, 118, 68],
  ['zhoutai',  '周泰',   '吴', 'guard',   3, '不屈之躯', '不屈：抵消多次致命伤', '旧创：受伤后减伤提升', '旧伤：血量上限提升', '死战：残血时防御翻倍', 275, 1220, 130, 50],
  ['sunhuan',  '孙桓',   '吴', 'war',     2, '江东骁将', '骁勇：连续攻击同一目标', '江表：吴势力战力提升', '冲阵：突破敌方前排', '继承：兄长气势加成', 220, 920, 95, 70],
  ['huaman',   '胡曼',   '吴', 'archer',  2, '弓马娴熟', '连射：射速提升', '静心：命中提升', '坚韧：受击减伤', '勤练：弓手经验加成', 215, 860, 86, 78],
  ['zhuran',   '朱然',   '吴', 'guard',   2, '胆守',     '固守：防御提升并嘲讽', '胆略：不受首次控制', '稳军：全队防御小幅提升', '勤恪：每日资源增加', 205, 950, 112, 54],

  // ===== 群 =====
  ['lvbu',     '吕布',   '群', 'war',     5, '飞将',     '无双：对单体造成毁灭伤害', '飞将：全属性领先', '神力：攻击力极高', '辕门：受到单体伤害时反弹', 490, 1760, 180, 88],
  ['diaochan', '貂蝉',   '群', 'medic',   5, '闭月',     '离间：降低敌方单体攻击并混乱', '闭月：敌方单体攻击大幅下降', '连环：控制敌人更久', '倾城：友军受到致命伤时保护', 400, 1560, 165, 92],
  ['dongzhuo','董卓',   '群', 'guard',   4, '暴虐',     '暴虐：吸血并提升自身兵力', '暴虐：残血时攻高防高', '酒池：击杀恢复兵力', '暴虐：降低敌方治疗', 395, 1700, 165, 48],
  ['yuanshao', '袁绍',   '群', 'war',     4, '四世三公', '号令群雄：全队攻击提升', '四世：名望转化为攻击', '粮草：资源获取提升', '内耗：血量低时降防', 385, 1480, 145, 58],
  ['zhangjiao','张角',   '群', 'mage',    4, '太平道人', '雷击：全体敌人雷击伤害', '太平：治疗敌方为我方增益', '黄天：控制类效果提升', '符水：击杀回复全队', 375, 1300, 128, 70],
  ['chenggong','陈宫',   '群', 'mage',    3, '智谋之士', '智谋：提升谋略伤害与命中', '谋主：全队法系伤害提升', '白门楼：倒地后给予增益', '忠言：降低敌方单体', 330, 1140, 115, 74],
  ['huaxiong', '华雄',   '群', 'war',     3, '汜水关将', '猛将：高攻击低防御', '酒：气血上限提升', '雄风：击破叠加攻击', '关将：前排承伤', 320, 1180, 105, 60],
  ['yanliang', '颜良',   '群', 'war',     3, '河北名将', '河北：冲锋造成大量伤害', '骁勇：先手且暴击', '猛进：连续攻击', '河北双雄：与文丑同阵提升', 315, 1120, 108, 66],
  ['wenchou',  '文丑',   '群', 'war',     3, '河北猛将', '河北：连续攻击同一目标', '骁勇：先手且暴击', '猛进：连续攻击', '河北双雄：与颜良同阵提升', 312, 1110, 107, 67],
  ['huatuo',   '华佗',   '群', 'medic',   3, '神医',     '青囊：每回合回复全队兵力', '神医：治疗量大幅提升', '活人：复活阵亡武将一次', '仁心：友军减伤', 280, 1160, 122, 64],
  ['jiaxu',    '贾诩',   '群', 'mage',    4, '毒士',     '毒计：使敌方持续掉血并减伤', '毒士：沉默敌方单体', '乱武：混乱敌方阵型', '算无遗策：战前预知敌情', 350, 1200, 122, 80],
  ['zhangji',  '张济',   '群', 'war',     2, '建忠将军', '冲锋：突破敌方前排', '粗豪：气血高则攻击高', '势利：击杀掉落资源', '同乡：群势力提升', 215, 1000, 98, 60],
  ['xurong',   '徐荣',   '群', 'archer',  2, '伏波将军', '连射：射速提升', '伏波：射程提升', '冷静：不受减益影响', '治军：全队命中提升', 220, 950, 92, 76],
  ['zhangxiu', '张绣',   '群', 'war',     2, '北地枪王', '北地：连续突刺', '枪王：攻击提升', '从谏：受到增益更佳', '锐勇：先手', 210, 960, 95, 70]
];

var HEROES = HERO_SEED.map(function (row) {
  var cls = CLASSES[row[3]];
  var fac = FACTION_STYLE[row[2]];
  return {
    id: row[0],
    name: row[1],
    faction: row[2],
    classId: row[3],
    className: cls.name,
    rarity: row[4],
    title: row[5],
    skill: row[6],
    passive1: row[7],
    passive2: row[8],
    passive3: row[9],
    atk: row[10],
    hp: row[11],
    def: row[12],
    speed: row[13],
    avatar: row[1].charAt(0),
    color: fac.color,
    deep: fac.deep,
    art: '/assets/heroes/' + row[3] + '_' + fac.key + '.jpg',
    role: cls.role
  };
});
var HERO_MAP = {};
HEROES.forEach(function (h) { HERO_MAP[h.id] = h; });

// ---------------------------------------------------------------- 羁绊
var BINDINGS = [
  { id: 'taoyuan',  name: '桃园结义', ids: ['liubei', 'guanyu', 'zhangfei'], bonus: 0.15, desc: '刘关张三英同阵，全体攻击 +15%', icon: '桃' },
  { id: 'wuhu',     name: '五虎上将', ids: ['guanyu', 'zhaoyun', 'zhangfei', 'huangzhong', 'machao'], bonus: 0.18, desc: '蜀汉五虎同阵，全体属性 +18%', icon: '虎' },
  { id: 'wolong',   name: '卧龙凤雏', ids: ['zhuge', 'pangtong'], bonus: 0.14, desc: '卧龙凤雏同阵，谋略伤害 +14%', icon: '智' },
  { id: 'jiangdong', name: '江东双璧', ids: ['zhouyu', 'sunce'], bonus: 0.12, desc: '周瑜孙策同阵，暴击率 +12%', icon: '江' },
  { id: 'feijiang', name: '飞将闭月', ids: ['lvbu', 'diaochan'], bonus: 0.16, desc: '吕布貂蝉同阵，伤害 +16%', icon: '飞' },
  { id: 'hebei',    name: '河北双雄', ids: ['yanliang', 'wenchou'], bonus: 0.11, desc: '颜良文丑同阵，先手伤害 +11%', icon: '冀' },
  { id: 'zhiyong',  name: '君臣同德', ids: ['caocao', 'xiahou', 'xuchu', 'zhenji'], bonus: 0.13, desc: '曹魏班底同阵，防御 +13%', icon: '魏' },
  { id: 'xiaochi',  name: '赤壁之盟', ids: ['zhouyu', 'luxun', 'diaochan'], bonus: 0.15, desc: '江东谋士同阵，灼烧伤害 +15%', icon: '火' },
  { id: 'shushen',  name: '神医双绝', ids: ['huatuo', 'huangyue', 'daqiao'], bonus: 0.12, desc: '医者同阵，治疗量 +12%', icon: '医' },
  { id: 'guishen',  name: '鬼谋神算', ids: ['guojia', 'simayi', 'jiaxu'], bonus: 0.14, desc: '顶级谋士同阵，命中 +14%', icon: '算' }
];

// ---------------------------------------------------------------- 章节与主线
var CHAPTERS = [
  {
    name: '黄巾之乱', subtitle: '苍天已死', scene: 0,
    stages: ['桃园结义', '张角布道', '颍川初阵', '皇甫嵩退兵', '长社火起', '波才败走', '广宗围城', '张梁殒命', '黑山归降', '天下大势']
  },
  {
    name: '讨伐董卓', subtitle: '十八路诸侯', scene: 1,
    stages: ['酸枣会盟', '汜水关前', '华雄斩将', '温酒斩华雄', '虎牢关下', '三英战吕布', '迁都长安', '传国玉玺', '王允连环', '董卓授首']
  },
  {
    name: '官渡之战', subtitle: '以少胜多', scene: 2,
    stages: ['白马之围', '延津对峙', '乌巢劫粮', '许攸来投', '颜良文丑', '荀攸献策', '官渡决战', '河北溃败', '邺城易主', '袁氏覆灭']
  },
  {
    name: '赤壁之战', subtitle: '东风借我', scene: 3,
    stages: ['南下荆州', '长坂坡', '当阳桥头', '鲁肃借道', '草船借箭', '苦肉连环', '周瑜吐血', '火烧赤壁', '华容道', '三分天下']
  },
  {
    name: '汉中之争', subtitle: '定军山前', scene: 4,
    stages: ['阳平关外', '定军山', '夏侯渊殒命', '黄忠刀劈', '刘备称王', '张飞据水', '庞统落凤', '曹丕汉中', '街亭失守', '空城退敌']
  },
  {
    name: '天下归晋', subtitle: '合久必分', scene: 5,
    stages: ['五丈原星', '秋风落叶', '北伐无功', '五丈原星落', '钟会邓艾', '偷渡阴平', '绵竹之战', '后主降降', '洛阳宫阙', '一统天下']
  }
];

var ROUTE_TYPES = {
  normal: { id: 'normal', name: '常规', mul: 1.0,  color: '#7f8c9a' },
  elite:  { id: 'elite',  name: '精英', mul: 1.32, color: '#b8622a' },
  event:  { id: 'event',  name: '奇遇', mul: 0.86, color: '#4f8a5b' }
};

function buildStages() {
  var stages = [];
  for (var c = 0; c < CHAPTERS.length; c++) {
    for (var s = 0; s < CHAPTERS[c].stages.length; s++) {
      var boss = s === CHAPTERS[c].stages.length - 1;
      var routeId = boss ? 'elite' : (s % 3 === 0 ? 'elite' : (s % 4 === 2 ? 'event' : 'normal'));
      var route = ROUTE_TYPES[routeId];
      var base = 900 + c * 1500 + s * 320;
      stages.push({
        index: c * 10 + s,
        chapterIndex: c,
        stageIndex: s,
        name: CHAPTERS[c].stages[s],
        route: routeId,
        routeName: route.name,
        boss: boss,
        power: Math.round(base * route.mul * (boss ? 1.35 : 1)),
        gold: Math.round((160 + c * 130 + s * 40) * route.mul * (boss ? 2.2 : 1)),
        silver: Math.round((420 + c * 340 + s * 100) * route.mul * (boss ? 2.4 : 1)),
        soul: Math.round((14 + c * 16 + s * 6) * route.mul * (boss ? 2.6 : 1)),
        iron: Math.round((10 + c * 8 + s * 4) * route.mul),
        exp: Math.round((40 + c * 30 + s * 16) * route.mul * (boss ? 2.2 : 1))
      });
    }
  }
  return stages;
}
var STAGES = buildStages();

// ---------------------------------------------------------------- 爬塔（英灵塔）
var TOWER = {
  name: '英灵塔',
  desc: '层层挑战古代英灵，每十层必有重赏',
  floors: 300,
  rewardPerFloor: { iron: 12, silver: 260 },
  bonusPerTen: { ticket: 2, soul: 120 },
  floorName: function (f) {
    var titles = ['石阶', '铜阶', '铁阶', '银阶', '金阶', '玉阶', '灵阶', '天阶'];
    return titles[Math.min(titles.length - 1, Math.floor((f - 1) / 40))] + ' ' + f + ' 层';
  }
};

// ---------------------------------------------------------------- 竞技场 NPC 池（单机演算）
var ARENA_NAMES = ['虎牢旧部', '江东义士', '河北游骑', '西凉铁骑', '许都暗卫', '荆襄游侠', '汉中斥候', '淮南刀客', '巴蜀猎户', '中原游侠', '关西好汉', '淮南枪兵', '北地弯刀', '雍州铁骑', '徐州弓手', '青州刀客', '荆州水师', '巴郡猎手', '汉中老卒', '凉州刀客'];
var ARENA_RANKS = ['青铜', '白银', '黄金', '铂金', '钻石', '星耀', '王者'];
function buildArena() {
  var list = [];
  for (var i = 0; i < ARENA_NAMES.length; i++) {
    var f = i % 4;
    list.push({
      id: 'npc_' + i,
      name: ARENA_NAMES[i],
      faction: FACTIONS[f],
      classId: CLASS_LIST[i % 6],
      power: 2400 + i * 420,
      rank: ARENA_RANKS[Math.min(ARENA_RANKS.length - 1, Math.floor(i / 3))],
      titles: ['初入江湖', '小有名气', '身经百战', '名震一方', '一方豪强', '威震天下', '武道巅峰'],
      motto: ['来战！', '三招定胜负', '识得此招否', '敢与我一战否', '手下不留情', '拿你祭刀', '登顶问鼎']
    });
  }
  return list;
}
var ARENA_NPCS = buildArena();

// ---------------------------------------------------------------- 世界 BOSS（单机）
var WORLD_BOSS = [
  { id: 'boss_yellow', name: '黄巾妖帅', chapter: 0, classId: 'mage', hp: 260000, power: 4200, desc: '太平道妖术化形，蛊惑苍生', rewards: { gold: 2400, silver: 18000, soul: 260, ticket: 4 } },
  { id: 'boss_dongzhuo', name: '董卓魔躯', chapter: 1, classId: 'war', hp: 520000, power: 9000, desc: '暴虐之魂凝为不灭之身', rewards: { gold: 5200, silver: 42000, soul: 520, ticket: 8 } },
  { id: 'boss_chi', name: '赤壁业火', chapter: 3, classId: 'war', hp: 1180000, power: 18000, desc: '业火焚江，连环战船不熄', rewards: { gold: 12000, silver: 96000, soul: 1100, ticket: 14 } },
  { id: 'boss_guan', name: '五丈原星', chapter: 5, classId: 'mage', hp: 2600000, power: 34000, desc: '长星坠野，丞相遗泽未散', rewards: { gold: 30000, silver: 240000, soul: 2600, ticket: 24 } }
];

// ---------------------------------------------------------------- 装备三件套
// 神器(weapon) / 玩具(toy) / 符文(rune) —— 借鉴原版三件套结构
var EQUIP_SLOTS = [
  { id: 'weapon', name: '神兵', icon: '兵', desc: '提供主要攻击属性' },
  { id: 'toy',    name: '奇珍', icon: '珍', desc: '提供特殊加成效果' },
  { id: 'rune',   name: '兵符', icon: '符', desc: '提供暴击与生存属性' }
];

var EQUIPMENT = [
  // 神兵
  { id: 'w_qingguang', slot: 'weapon', name: '青釭剑',   rarity: 4, icon: '剑', bonus: { atk: 90 },  extra: '斩击有 10% 概率破甲' },
  { id: 'w_lvli',      slot: 'weapon', name: '吕布方天', rarity: 5, icon: '戟', bonus: { atk: 150 }, extra: '攻击附带 8% 额外伤害' },
  { id: 'w_hanjian',   slot: 'weapon', name: '汉剑',     rarity: 3, icon: '剑', bonus: { atk: 55 },  extra: '暴击率 +3%' },
  { id: 'w_qiyan',     slot: 'weapon', name: '戚继光刀', rarity: 3, icon: '刀', bonus: { atk: 58 },  extra: '先手伤害 +5%' },
  { id: 'w_yanyun',    slot: 'weapon', name: '雁翎刀',   rarity: 2, icon: '刀', bonus: { atk: 34 },  extra: '命中率 +2%' },
  { id: 'w_liuxia',    slot: 'weapon', name: '流星锤',   rarity: 2, icon: '锤', bonus: { atk: 38 },  extra: '范围伤害 +4%' },
  { id: 'w_gun',       slot: 'weapon', name: '龙胆枪',   rarity: 4, icon: '枪', bonus: { atk: 100 }, extra: '对后排伤害 +12%' },
  // 奇珍
  { id: 't_jiaqu',     slot: 'toy',    name: '金错刀',   rarity: 4, icon: '珍', bonus: { hp: 320 },  extra: '受到伤害 -4%' },
  { id: 't_hulu',      slot: 'toy',    name: '赤兔马',   rarity: 5, icon: '马', bonus: { atk: 70, hp: 260 }, extra: '速度 +6' },
  { id: 't_zhuxian',   slot: 'toy',    name: '诸葛连弩', rarity: 4, icon: '弩', bonus: { atk: 62 },  extra: '攻击次数 +1（每 3 回合）' },
  { id: 't_ruanjian',  slot: 'toy',    name: '软剑',     rarity: 3, icon: '剑', bonus: { atk: 40 },  extra: '闪避 +4%' },
  { id: 't_tongling',  slot: 'toy',    name: '铜雀台',   rarity: 5, icon: '台', bonus: { hp: 500, atk: 60 }, extra: '全队攻击 +4%' },
  { id: 't_jiaofeng',  slot: 'toy',    name: '角弓',     rarity: 2, icon: '弓', bonus: { atk: 26 },  extra: '射程 +1' },
  // 兵符
  { id: 'r_hufu',      slot: 'rune',   name: '虎符',     rarity: 4, icon: '符', bonus: { hp: 420 },  extra: '防御 +12' },
  { id: 'r_yujue',     slot: 'rune',   name: '玉玦',     rarity: 3, icon: '玦', bonus: { hp: 240, def: 20 }, extra: '受击减伤 +3%' },
  { id: 'r_hubi',      slot: 'rune',   name: '虎符残片', rarity: 2, icon: '片', bonus: { hp: 150 },  extra: '防御 +6' },
  { id: 'r_tongpao',   slot: 'rune',   name: '铜令牌',   rarity: 2, icon: '令', bonus: { hp: 130, def: 10 }, extra: '金币获取 +6%' },
  { id: 'r_longwen',   slot: 'rune',   name: '龙纹佩',   rarity: 5, icon: '佩', bonus: { hp: 600, def: 34 }, extra: '暴击伤害 +12%' }
];

// ---------------------------------------------------------------- 抽卡池
var GACHA = {
  bannerName: '群雄聚义',
  bannerDesc: '十连必出武神 · 五十连保底',
  pools: [
    { id: 'gold',  name: '赤金令', cost: { ticket: 1 },        count: 1, desc: '普通招募券', bonusRate: 0 },
    { id: 'jade',  name: '青玉符', cost: { jade: 10 },        count: 10, desc: '十连招募', bonusRate: 0.10, count2: 10 },
    { id: 'stone', name: '玄石',   cost: { jade: 28 },        count: 1, desc: '指定招募', bonusRate: 0 }
  ],
  pity: 50,
  firstTenGuarantee: 4
};

// ---------------------------------------------------------------- 条件礼包（无充值，全部条件解锁）
var GIFTS = [
  { id: 'gift_6',   tier: '6元档',  name: '初入江湖', desc: '开局即得，助你起步',
    condition: { type: 'level', value: 1, text: '达到 1 级' },
    rewards: [{ type: 'gold', amount: 1500 }, { type: 'silver', amount: 9000 }, { type: 'iron', amount: 400 }, { type: 'ticket', amount: 10 }] },
  { id: 'gift_30',  tier: '30元档', name: '小有所成', desc: '等级达标，资源翻倍',
    condition: { type: 'level', value: 8, text: '达到 8 级' },
    rewards: [{ type: 'gold', amount: 2600 }, { type: 'silver', amount: 22000 }, { type: 'iron', amount: 900 }, { type: 'soul', amount: 400 }] },
  { id: 'gift_68',  tier: '68元档', name: '战将渐成', desc: '连胜累积，天天有喜',
    condition: { type: 'wins', value: 15, text: '累计胜利 15 场' },
    rewards: [{ type: 'gold', amount: 4200 }, { type: 'ticket', amount: 12 }, { type: 'iron', amount: 1500 }, { type: 'jade', amount: 12 }] },
  { id: 'gift_128', tier: '128元档',name: '百战之身', desc: '百战成钢，装备满强化',
    condition: { type: 'wins', value: 60, text: '累计胜利 60 场' },
    rewards: [{ type: 'gold', amount: 8000 }, { type: 'silver', amount: 60000 }, { type: 'iron', amount: 3000 }, { type: 'soul', amount: 900 }] },
  { id: 'gift_328', tier: '328元档',name: '名震四方', desc: '战力达标，神兵相助',
    condition: { type: 'power', value: 20000, text: '阵容战力达到 20000' },
    rewards: [{ type: 'gold', amount: 15000 }, { type: 'ticket', amount: 22 }, { type: 'jade', amount: 40 }, { type: 'soul', amount: 1800 }] },
  { id: 'gift_648', tier: '648元档',name: '天下归心', desc: '通关终章，终极犒赏',
    condition: { type: 'stage', value: 59, text: '通关最终章' },
    rewards: [{ type: 'gold', amount: 40000 }, { type: 'silver', amount: 300000 }, { type: 'iron', amount: 9000 }, { type: 'soul', amount: 4000 }, { type: 'hero', rarity: 5, amount: 1 }] }
];

// ---------------------------------------------------------------- 任务
var QUESTS = [
  { id: 'd_login',  scope: 'daily', metric: 'login',     target: 1,  name: '每日签到', desc: '进入游戏即可完成', rewards: [{ type: 'gold', amount: 400 }, { type: 'silver', amount: 1200 }] },
  { id: 'd_battle', scope: 'daily', metric: 'wins',      target: 5,  name: '每日征战', desc: '取得 5 场胜利', rewards: [{ type: 'gold', amount: 700 }, { type: 'iron', amount: 120 }] },
  { id: 'd_draw',   scope: 'daily', metric: 'draws',    target: 1,  name: '每日招募', desc: '进行 1 次招募', rewards: [{ type: 'ticket', amount: 1 }, { type: 'soul', amount: 60 }] },
  { id: 'd_idle',   scope: 'daily', metric: 'idle',      target: 1,  name: '领取挂机', desc: '领取 1 次挂机收益', rewards: [{ type: 'gold', amount: 500 }, { type: 'silver', amount: 2000 }] },
  { id: 'd_tower',  scope: 'daily', metric: 'tower',     target: 2,  name: '登塔试炼', desc: '挑战英灵塔 2 层', rewards: [{ type: 'ticket', amount: 2 }, { type: 'iron', amount: 200 }] },
  { id: 'd_upgrade',scope: 'daily', metric: 'upgrades',  target: 2,  name: '日常培养', desc: '升级武将 2 次', rewards: [{ type: 'soul', amount: 140 }, { type: 'iron', amount: 160 }] },

  { id: 'g_level20',scope: 'growth', metric: 'level',     target: 20, name: '小有所闻', desc: '达到 20 级', rewards: [{ type: 'gold', amount: 3000 }, { type: 'ticket', amount: 6 }] },
  { id: 'g_wins50', scope: 'growth', metric: 'wins',      target: 50, name: '身经百战', desc: '累计胜利 50 场', rewards: [{ type: 'silver', amount: 30000 }, { type: 'soul', amount: 600 }] },
  { id: 'g_draw40', scope: 'growth', metric: 'draws',    target: 40, name: '求贤若渴', desc: '累计招募 40 次', rewards: [{ type: 'ticket', amount: 12 }, { type: 'soul', amount: 900 }] },
  { id: 'g_power10k',scope:'growth', metric: 'power',     target: 10000, name: '锋芒毕露', desc: '阵容战力达到 10000', rewards: [{ type: 'gold', amount: 4000 }, { type: 'iron', amount: 1200 }] },
  { id: 'g_gold3',  scope: 'growth', metric: 'goldHero',  target: 3,  name: '武神云集', desc: '拥有 3 名金色武将', rewards: [{ type: 'soul', amount: 1500 }, { type: 'hero', rarity: 5, amount: 1 }] },
  { id: 'g_tower30',scope: 'growth', metric: 'tower',     target: 30, name: '登塔三十层', desc: '英灵塔抵达 30 层', rewards: [{ type: 'ticket', amount: 10 }, { type: 'jade', amount: 20 }] },
  { id: 'g_arena10',scope: 'growth', metric: 'arenaWins', target: 10, name: '竞技扬名', desc: '竞技场胜利 10 场', rewards: [{ type: 'gold', amount: 2600 }, { type: 'iron', amount: 700 }] },
  { id: 'g_boss',   scope: 'growth', metric: 'bossKill',  target: 1,  name: '斩妖除魔', desc: '击败 1 个世界 BOSS', rewards: [{ type: 'soul', amount: 800 }, { type: 'ticket', amount: 6 }] },
  { id: 'g_bind',   scope: 'growth', metric: 'bindings',  target: 1,  name: '同舟共济', desc: '激活 1 组羁绊', rewards: [{ type: 'gold', amount: 2200 }, { type: 'soul', amount: 700 }] },
  { id: 'g_equip10',scope: 'growth', metric: 'equips',    target: 10, name: '神兵在手', desc: '穿戴 10 件装备', rewards: [{ type: 'iron', amount: 2000 }, { type: 'jade', amount: 15 }] }
];

// ---------------------------------------------------------------- 兑换码（单机可玩）
var REDEEM_CODES = {
  'SANGUO666': { type: 'gold', amount: 5000, desc: '元宝 ×5000' },
  'SANGUO888': { type: 'soul', amount: 2000, desc: '将魂 ×2000' },
  'LIERENDAGA':{ type: 'ticket', amount: 20, desc: '招募券 ×20' },
  'TAOYUANJU': { type: 'hero', rarity: 5, amount: 1, desc: '金色武将 ×1' },
  'YINGLINGTA':{ type: 'iron', amount: 3000, desc: '精铁 ×3000' },
  'SANGUOMEN': { type: 'jade', amount: 30, desc: '青玉符 ×30' }
};

// ---------------------------------------------------------------- 剧情（分支选择）
var STORY_NODES = [
  { id: 'st0_1', chapter: 0, stage: 0, title: '桃园结义', speaker: '刘备',
    lines: ['汉室倾颓，奸臣当道，民生涂炭。', '你我三人，志同道合，何不结为兄弟？'],
    choices: [
      { text: '焚香结义，不求同年同月同日生', reward: { type: 'soul', amount: 150 }, result: '三杯浊酒，你与二弟三弟义结金兰。' },
      { text: '先报官府，请朝廷主持公道', reward: { type: 'gold', amount: 800 }, result: '你求得郡县文书，行事名正言顺。' }
    ] },
  { id: 'st0_2', chapter: 0, stage: 5, title: '长社火起', speaker: '皇甫嵩',
    lines: ['贼众虽众，散乱无章。', '一炬火起，可焚其锐气。'],
    choices: [
      { text: '举火为炬，焚其营寨', reward: { type: 'silver', amount: 6000 }, result: '夜火燎原，黄巾大溃。' },
      { text: '白日强攻，堂堂正正', reward: { type: 'iron', amount: 300 }, result: '强攻虽胜，我军伤亡惨重。' }
    ] },
  { id: 'st0_3', chapter: 0, stage: 9, title: '天下大势', speaker: '张角',
    lines: ['苍天已死，黄天当立。', '八州并起，汉室已无力回天。'],
    choices: [
      { text: '举义旗，聚流民，成一方势力', reward: { type: 'soul', amount: 400 }, result: '流民归附，你据一方而养兵。' },
      { text: '降了黄巾，换一世富贵', reward: { type: 'gold', amount: 1500 }, result: '你被封为校尉，乱世求个安生。' }
    ] },

  { id: 'st1_1', chapter: 1, stage: 0, title: '酸枣会盟', speaker: '袁绍',
    lines: ['十八路诸侯齐聚酸枣，共讨国贼！', '谁愿为先锋？'],
    choices: [
      { text: '愿为先锋，死战不退', reward: { type: 'soul', amount: 260 }, result: '你被推为先锋，名震诸侯。' },
      { text: '按兵观风，保存实力', reward: { type: 'ticket', amount: 5 }, result: '你暗中收揽人心，静待时机。' }
    ] },
  { id: 'st1_2', chapter: 1, stage: 4, title: '虎牢关下', speaker: '吕布',
    lines: ['人皆言我人前无敌，却无一合之敌。', '三英战我，若胜，天下服我。'],
    choices: [
      { text: '与吕布单挑三百回合', reward: { type: 'hero', rarity: 4, amount: 1 }, result: '你与吕布大战三百回合，名动天下。' },
      { text: '三英合击，合力破敌', reward: { type: 'soul', amount: 520 }, result: '三柄兵器齐出，吕布败走虎牢。' }
    ] },
  { id: 'st1_3', chapter: 1, stage: 9, title: '董卓授首', speaker: '王允',
    lines: ['国贼伏诛，天子当归洛阳。', '西凉旧部不会善罢甘休。'],
    choices: [
      { text: '护驾东归洛阳', reward: { type: 'gold', amount: 2600 }, result: '你护驾有功，位极人臣。' },
      { text: '据守长安，掌控西凉', reward: { type: 'soul', amount: 700 }, result: '你收拢西凉铁骑，虎踞关中。' }
    ] },

  { id: 'st2_1', chapter: 2, stage: 2, title: '乌巢劫粮', speaker: '许攸',
    lines: ['袁氏粮草，尽屯乌巢！', '举火焚之，胜负立判。'],
    choices: [
      { text: '亲袭乌巢，焚其粮草', reward: { type: 'gold', amount: 2000 }, result: '袁军仓廪化为灰烬，军心尽散。' },
      { text: '设伏延津，断其归路', reward: { type: 'ticket', amount: 7 }, result: '你伏兵延津，尽歼袁军辎重。' }
    ] },
  { id: 'st2_2', chapter: 2, stage: 5, title: '官渡决战', speaker: '曹操',
    lines: ['袁绍兵多将广，粮草却尽在我手。', '此战，定北方归属。'],
    choices: [
      { text: '正面决战，以少胜多', reward: { type: 'soul', amount: 800 }, result: '你火烧乌巢，大破袁军。' },
      { text: '奇袭邺城，釜底抽薪', reward: { type: 'silver', amount: 26000 }, result: '你绕道奇袭，夺下袁氏根基。' }
    ] },
  { id: 'st2_3', chapter: 2, stage: 9, title: '袁氏覆灭', speaker: '郭嘉',
    lines: ['河北已定，南方尚有孙刘。', '主公欲先图何处？'],
    choices: [
      { text: '南下荆州，先取战略要地', reward: { type: 'iron', amount: 1200 }, result: '你挥师南下，直指荆州。' },
      { text: '休养生息，屯田积谷', reward: { type: 'gold', amount: 4000 }, result: '你稳固河北，府库充盈。' }
    ] },

  { id: 'st3_1', chapter: 3, stage: 2, title: '当阳桥头', speaker: '张飞',
    lines: ['曹贼百万之众，我何惧哉！', '燕人立于桥上，身后便是江东父老。'],
    choices: [
      { text: '据桥断后，死护军民', reward: { type: 'soul', amount: 700 }, result: '你一声断喝，曹军不敢越桥。' },
      { text: '护百姓先行，自己断后', reward: { type: 'silver', amount: 20000 }, result: '百姓得渡，你在乱军中杀出重围。' }
    ] },
  { id: 'st3_2', chapter: 3, stage: 7, title: '火烧赤壁', speaker: '周瑜',
    lines: ['东风已至，只需一炬。', '此火之后，天下三分。'],
    choices: [
      { text: '火攻连环船，直烧曹寨', reward: { type: 'hero', rarity: 5, amount: 1 }, result: '火光映天，曹军百万葬身江底。' },
      { text: '水陆并进，全歼敌军', reward: { type: 'soul', amount: 1100 }, result: '你水陆夹击，大获全胜。' }
    ] },
  { id: 'st3_3', chapter: 3, stage: 9, title: '三分天下', speaker: '鲁肃',
    lines: ['江东已定，荆襄未定。', '曹不可拒，孙不可失。'],
    choices: [
      { text: '联孙抗曹，共图大业', reward: { type: 'ticket', amount: 10 }, result: '你与孙权结盟，共拒曹操。' },
      { text: '独据荆州，不与人谋', reward: { type: 'gold', amount: 5000 }, result: '你稳守荆州，兵精粮足。' }
    ] },

  { id: 'st4_1', chapter: 4, stage: 4, title: '定军山', speaker: '黄忠',
    lines: ['老夫年迈，然箭矢未老。', '此阵，可破夏侯渊。'],
    choices: [
      { text: '以逸待劳，老将当先', reward: { type: 'soul', amount: 1200 }, result: '一刀斩落夏侯渊，汉中易主。' },
      { text: '多设旌旗，诱敌深入', reward: { type: 'iron', amount: 1800 }, result: '你诱敌入伏，尽歼曹军精锐。' }
    ] },
  { id: 'st4_2', chapter: 4, stage: 6, title: '落凤坡', speaker: '刘封',
    lines: ['军师中埋伏矣！', '主公已中箭，军心大乱。'],
    choices: [
      { text: '全军撤退，保全建业', reward: { type: 'gold', amount: 6000 }, result: '你果断止损，退守白帝。' },
      { text: '全军死战，为军师报仇', reward: { type: 'soul', amount: 1400 }, result: '将士死战，终于冲出一条血路。' }
    ] },
  { id: 'st4_3', chapter: 4, stage: 9, title: '空城退敌', speaker: '诸葛亮',
    lines: ['城无一卒，敌兵却至。', '抚琴一曲，司马懿自退。'],
    choices: [
      { text: '大开城门，抚琴退敌', reward: { type: 'hero', rarity: 5, amount: 1 }, result: '你一曲退敌，千古流传。' },
      { text: '伏兵城内，诱敌深入', reward: { type: 'soul', amount: 1800 }, result: '你设伏以待，敌军大溃。' }
    ] },

  { id: 'st5_1', chapter: 5, stage: 3, title: '秋风落叶', speaker: '诸葛亮',
    lines: ['秋风萧瑟，将星陨落。', '出师未捷身先死，长使英雄泪满襟。'],
    choices: [
      { text: '继承遗志，再出祁山', reward: { type: 'hero', rarity: 5, amount: 1 }, result: '你接过丞相遗志，再出祁山。' },
      { text: '休兵止戈，保存实力', reward: { type: 'iron', amount: 3000 }, result: '你撤军休整，保留元气。' }
    ] },
  { id: 'st5_2', chapter: 5, stage: 8, title: '洛阳宫阙', speaker: '司马炎',
    lines: ['天下大势，合久必分，分久必合。', '自此三国归晋，天下一统。'],
    choices: [
      { text: '受禅称帝，开创太平', reward: { type: 'gold', amount: 20000 }, result: '你登基称帝，改元开泰。' },
      { text: '功成身退，归隐山林', reward: { type: 'soul', amount: 3200 }, result: '你功成身退，留得千古美名。' }
    ] }
];

// ---------------------------------------------------------------- 资源定义
var RESOURCES = {
  gold:   { id: 'gold',   name: '元宝',   icon: '宝', desc: '招兵买马、商店通兑' },
  silver: { id: 'silver', name: '银两',   icon: '银', desc: '升级武将、装备强化' },
  iron:   { id: 'iron',   name: '精铁',   icon: '铁', desc: '装备强化与升星' },
  soul:   { id: 'soul',   name: '将魂',   icon: '魂', desc: '武将突破与技能精进' },
  ticket: { id: 'ticket', name: '招募券', icon: '券', desc: '单抽武将' },
  jade:   { id: 'jade',   name: '青玉符', icon: '玉', desc: '十连招募与稀有兑换' }
};
var RESOURCE_ORDER = ['gold', 'silver', 'iron', 'soul', 'ticket', 'jade'];

// ---------------------------------------------------------------- 挂机配置
var IDLE = {
  name: '挂机屯田',
  desc: '离线也按推图进度结算资源',
  maxHoursBase: 4,
  maxHoursMax: 12,
  upgradeCost: { type: 'jade', amount: 5, step: 3 },
  perHour: { silver: 320, iron: 26, gold: 90 },
  baseRate: 1.0,
  offlineRate: 0.85,
  autoPush: true
};

// ---------------------------------------------------------------- 商店（无充值，纯兑换）
var SHOP = [
  { id: 'shop_ticket', name: '招募券', icon: '券', cost: { jade: 3 },  amount: 1,  desc: '兑换 1 张普通招募券' },
  { id: 'shop_silver', name: '银两袋', icon: '银', cost: { gold: 400 }, amount: 20000, desc: '兑换 20000 银两' },
  { id: 'shop_iron',   name: '精铁箱', icon: '铁', cost: { gold: 600 }, amount: 1500, desc: '兑换 1500 精铁' },
  { id: 'shop_soul',   name: '将魂匣', icon: '魂', cost: { jade: 6 },  amount: 800, desc: '兑换 800 将魂' },
  { id: 'shop_gold',   name: '元宝',   icon: '宝', cost: { jade: 10 }, amount: 12000, desc: '兑换 12000 元宝' }
];

module.exports = {
  CLASSES: CLASSES,
  CLASS_LIST: CLASS_LIST,
  RARITY: RARITY,
  RARITY_ORDER: RARITY_ORDER,
  FACTIONS: FACTIONS,
  FACTION_STYLE: FACTION_STYLE,
  HEROES: HEROES,
  HERO_MAP: HERO_MAP,
  BINDINGS: BINDINGS,
  CHAPTERS: CHAPTERS,
  STAGES: STAGES,
  ROUTE_TYPES: ROUTE_TYPES,
  TOWER: TOWER,
  ARENA_NPCS: ARENA_NPCS,
  ARENA_RANKS: ARENA_RANKS,
  WORLD_BOSS: WORLD_BOSS,
  EQUIP_SLOTS: EQUIP_SLOTS,
  EQUIPMENT: EQUIPMENT,
  GACHA: GACHA,
  GIFTS: GIFTS,
  QUESTS: QUESTS,
  REDEEM_CODES: REDEEM_CODES,
  STORY_NODES: STORY_NODES,
  RESOURCES: RESOURCES,
  RESOURCE_ORDER: RESOURCE_ORDER,
  IDLE: IDLE,
  SHOP: SHOP
};
