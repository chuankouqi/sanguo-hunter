/**
 * 平台适配回归测试（HarmonyOS / DevTools 接口提示横幅）
 * ------------------------------------------------------------------
 * 背景：
 *   微信开发者工具内置「接口提示」规则插件，会拦截 wx.getSystemInfo 调用。
 *   规则表中唯一针对它的规则是：
 *     match = "getSystemInfo"，scope = 参数 type === "deviceInfo"
 *   命中后就会 console.warn 打出 HarmonyOS 平台公告横幅。
 *
 *   而基础库把 wx.getDeviceInfo() 实现为 getSystemInfo({type:'deviceInfo'})，
 *   所以 —— 只要代码里调用 wx.getDeviceInfo()，控制台就会出现那条横幅。
 *
 * 本项目不需要鸿蒙支持，因此：
 *   1) 代码里不得出现 wx.getDeviceInfo() 调用；
 *   2) 平台信息改用 wx.getSystemInfoSync() / wx.getWindowInfo() 获取；
 *   3) 两者都不能触发 getSystemInfo({type:'deviceInfo'})。
 */
var fs = require('fs');
var path = require('path');

var ROOT = path.resolve(process.argv[2] || '.');
var fails = [];

function check(name, cond, extra) {
  if (cond) console.log('  ✓ ' + name);
  else { console.log('  ✗ ' + name + (extra ? ' → ' + extra : '')); fails.push(name); }
}

/* ---------- 1. 静态扫描：源码不得调用 wx.getDeviceInfo ---------- */
console.log('\n=== 源码约束：不得调用 wx.getDeviceInfo ===');

function walk(dir, out) {
  out = out || [];
  fs.readdirSync(dir).forEach(function (n) {
    // 跳过 node_modules / .git / tools（工具脚本本身含检测用的正则字面量）
    if (n === 'node_modules' || n === '.git' || n === 'tools') return;
    var p = path.join(dir, n);
    var st = fs.statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.js$/.test(n)) out.push(p);
  });
  return out;
}

var srcFiles = walk(ROOT);
var badCalls = [];
srcFiles.forEach(function (f) {
  var src = fs.readFileSync(f, 'utf8');
  // 去掉块注释与行注释，避免把说明文档里的字样当成真实调用
  var code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  if (/getDeviceInfo\s*\(/.test(code)) badCalls.push(path.relative(ROOT, f));
});
check('全工程无 wx.getDeviceInfo() 调用', badCalls.length === 0, badCalls.join(', '));
check('扫描到源码文件', srcFiles.length > 0, String(srcFiles.length));

/* ---------- 2. 运行时：device.detect() 的平台判定 ---------- */
console.log('\n=== device.detect() 平台判定 ===');

// 记录所有 getSystemInfo 调用参数，用于验证不会带上 type=deviceInfo
var calls = [];
function mockWx(info) {
  global.wx = {
    _calls: calls,
    getSystemInfoSync: function () { calls.push({ api: 'getSystemInfoSync' }); return info; },
    getWindowInfo: function () { calls.push({ api: 'getWindowInfo' }); return info; },
    getDeviceInfo: function () {
      calls.push({ api: 'getDeviceInfo' });
      // 基础库的真实实现：内部转成 getSystemInfo({type:'deviceInfo'})
      calls.push({ api: 'getSystemInfo', type: 'deviceInfo' });
      return info;
    },
    canIUse: function () { return true; }
  };
}

// 清掉模块缓存，强制重新加载
Object.keys(require.cache).forEach(function (k) {
  if (k.indexOf(path.join(ROOT, 'utils')) >= 0) delete require.cache[k];
});

var Device = require(path.join(ROOT, 'utils/device.js'));

mockWx({
  platform: 'devtools', system: 'macOS', brand: 'devtools', model: 'simulator',
  SDKVersion: '3.18.0', language: 'zh_CN',
  pixelRatio: 3, windowWidth: 375, windowHeight: 667,
  screenWidth: 375, screenHeight: 812, statusBarHeight: 44,
  safeArea: { top: 44, bottom: 778 }
});
var d = Device.detect();
check('platform 读取正确', d.platform === 'devtools', d.platform);
check('system 读取正确', d.system === 'macOS', d.system);
check('sdkVersion 兼容 SDKVersion 字段', d.sdkVersion === '3.18.0', d.sdkVersion);
check('devtools 判定', d.isDevtools === true);
check('非鸿蒙判定', d.isOhos === false);
check('statusBarHeight 读取', d.statusBarHeight === 44, String(d.statusBarHeight));

var fired = calls.filter(function (c) {
  return c.api === 'getSystemInfo' && c.type === 'deviceInfo';
});
check('未触发 getSystemInfo({type:"deviceInfo"})', fired.length === 0, JSON.stringify(fired));
check('未调用 getDeviceInfo', calls.filter(function (c) { return c.api === 'getDeviceInfo'; }).length === 0);

/* ---------- 3. 鸿蒙环境模拟 ---------- */
console.log('\n=== 鸿蒙环境模拟（工具内模拟：platform=devtools, system=HarmonyOS）===');

mockWx({
  platform: 'devtools', system: 'HarmonyOS', brand: 'HUAWEI', model: 'Mate 70',
  SDKVersion: '3.18.0', language: 'zh_CN',
  pixelRatio: 3, windowWidth: 412, windowHeight: 915,
  screenWidth: 412, screenHeight: 915, statusBarHeight: 38,
  safeArea: { top: 38, bottom: 873 }
});
d = Device.detect();
check('识别出模拟鸿蒙', d.isHarmonySimulated === true);
check('isOhos 为真', d.isOhos === true);
check('仍是 devtools 平台', d.platform === 'devtools', d.platform);

/* ---------- 4. 真机鸿蒙 ---------- */
console.log('\n=== 真机 HarmonyOS（platform=ohos）===');

mockWx({
  platform: 'ohos', system: 'OpenHarmonyOS 5.0.1', brand: 'HUAWEI', model: 'Mate 70',
  SDKVersion: '3.18.0', pixelRatio: 3, windowWidth: 412, windowHeight: 915,
  screenWidth: 412, screenHeight: 915, statusBarHeight: 38,
  safeArea: { top: 38, bottom: 873 }
});
d = Device.detect();
check('platform 为 ohos', d.platform === 'ohos', d.platform);
check('isOhosPhone 为真', d.isOhosPhone === true);
check('isOhos 为真', d.isOhos === true);
check('isMobile 为真', d.isMobile === true);
check('isPC 为假', d.isPC === false);

/* ---------- 5. 安全区换算 ---------- */
console.log('\n=== 安全区换算 ===');
var inset = Device.topInset(d);
check('顶部偏移为正数 rpx', inset > 0, String(inset));
check('顶部偏移量级合理(38px→约 69rpx)', inset >= 60 && inset <= 80, String(inset));
var bottom = Device.bottomInset(d);
check('底部偏移为正数 rpx', bottom > 0, String(bottom));

/* ---------- 6. 战斗页画布降级 ---------- */
console.log('\n=== 战斗页：Canvas 不可用时的降级 ===');
mockWx({ platform: 'devtools', system: 'macOS', pixelRatio: 2, windowWidth: 375, windowHeight: 667, screenWidth: 375, screenHeight: 667 });
global.Page = function (cfg) { global.pageConfig = cfg; };
require(path.join(ROOT, 'pages/battle/index.js'));
var cfg = global.pageConfig;
check('战斗页声明 canvasFail 字段', Object.prototype.hasOwnProperty.call(cfg.data, 'canvasFail'));
check('提供 failCanvas 降级方法', typeof cfg.failCanvas === 'function');

/* ---------- 结果 ---------- */
if (fails.length) {
  console.log('\n❌ 失败 ' + fails.length + ' 项: ' + fails.join(' | '));
  process.exit(1);
}
console.log('\n✅ OhosSmoke_OK');
