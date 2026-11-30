/**
 * 【HarmonyOS 横幅 · 根因定论】
 * ==================================================================
 * 结论：微信开发者工具的「接口提示」横幅，只会由以下调用触发：
 *
 *     wx.getDeviceInfo()
 *
 * 因为在 DevTools 模拟器里：
 *
 *   1) 横幅由 appservice 的 invoke() 拦截器打出（app.asar → js/extensions/appservice/index.js）：
 *
 *        const L = (__devtoolsConfig?.bbsConfig||[]).filter(e => "api"===e.config?.type);
 *        // ...在 invoke(apiName, params, cb) 内：
 *        if ("api"===o?.type && o.match===apiName) {          // ← 精确相等
 *            let ok = true;
 *            for (const s of o.scope)
 *                "parameter"===s.conditionMatchType && (matchParam(params,s) || (ok=false));
 *            ok && (console.group("接口提示"), console.warn(explanation), console.groupEnd());
 *        }
 *
 *      规则表由服务端下发：https://wxardm.weixin.qq.com/wxa-dev-logic/idelogconfig
 *      HarmonyOS 那条是 type:"api"，match:"getSystemInfo"，
 *      scope 中带 conditionMatchType:"parameter" 且 param:"type" match:"deviceInfo"。
 *
 *   2) 基础库把 wx.getDeviceInfo() 实现为（WeappVendor/3.18.0.wxvpkg, 模块 3856）：
 *
 *        c = () => { ... (0,i.k9)("getSystemInfo", {type:"deviceInfo", success(e){...}}) ... }
 *
 *      k9 就是 WeixinJSBridge.invoke —— 桥接名 "getSystemInfo"，参数 type="deviceInfo"，
 *      与规则完全吻合，因此命中。
 *
 *   3) 而 wx.getSystemInfoSync() / wx.getWindowInfo() 在 DevTools 模拟器中被本地实现接管
 *      （appservice/index.js 模块 3742）：
 *
 *        t.getSystemInfoSync = d,
 *        t.getSystemInfo     = function(e,t,n){ return d(0,t,n) }
 *
 *      d() 走的是 APPSERVICE_SDK_DEVICE_ACTION 消息通道取缓存，
 *      根本不会调用 invoke()，因此不会被规则检查命中。
 *      （基础库自身的 getSystemInfoSync 实现虽然内部也会取 type:"deviceInfo"，
 *        但在 DevTools 里那条路径被上面的本地实现覆盖，不会走到。）
 *
 * 本项目策略：全工程禁止调用 wx.getDeviceInfo()，改用 wx.getSystemInfoSync() / wx.getWindowInfo()。
 * ==================================================================
 */
const fs = require('fs');
const path = require('path');

// 脚本位于 <repo>/tools/ 下，源码在 <repo>/ 下
const ROOT = path.resolve(__dirname, '..');
const SRC = ROOT;

const SKIP_DIRS = ['node_modules', '.git', 'tools', 'assets', 'miniprogram_npm'];

/** 递归收集源码文件 */
function walk(dir, out) {
  let items;
  try {
    items = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return out;
  }
  for (const it of items) {
    const p = path.join(dir, it.name);
    if (it.isDirectory()) {
      if (SKIP_DIRS.indexOf(it.name) >= 0) continue;
      walk(p, out);
    } else if (/\.(js|wxs)$/.test(it.name)) {
      out.push(p);
    }
  }
  return out;
}

/** 去掉注释，避免注释里的示例代码造成误报 */
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
}

const files = walk(SRC, []);
console.log('扫描 ' + files.length + ' 个源文件\n');

let violations = 0;
const report = [];

files.forEach((f) => {
  const raw = fs.readFileSync(f, 'utf8');
  const code = stripComments(raw);
  const re = /wx\s*\.\s*getDeviceInfo\s*\(/g;
  let m;
  while ((m = re.exec(code))) {
    violations++;
    const line = code.slice(0, m.index).split('\n').length;
    report.push('  ' + path.relative(ROOT, f) + ':' + line + '  → ' + m[0]);
  }
});

if (violations) {
  console.log('❌ 发现 ' + violations + ' 处 wx.getDeviceInfo() 调用（会触发 HarmonyOS 横幅）：');
  report.forEach((r) => console.log(r));
  process.exit(1);
}

console.log('✅ 未发现 wx.getDeviceInfo() 调用 —— 不会触发 HarmonyOS 接口提示横幅');

// 顺带确认替代 API 的使用情况
const stat = { getSystemInfoSync: 0, getWindowInfo: 0, getDeviceInfo: 0, getSystemInfo: 0 };
files.forEach((f) => {
  const code = stripComments(fs.readFileSync(f, 'utf8'));
  for (const key of Object.keys(stat)) {
    const re = new RegExp('wx\\s*\\.\\s*' + key + '\\s*\\(', 'g');
    const n = (code.match(re) || []).length;
    stat[key] += n;
  }
});
console.log('\n系统信息类 API 使用统计：');
Object.keys(stat).forEach((k) => {
  const flag = k === 'getDeviceInfo' ? '❌ 禁止' : k === 'getSystemInfo' ? '⚠️  异步版，内部会取 deviceInfo' : '✅ 安全';
  console.log('  ' + k.padEnd(20) + ': ' + stat[k] + ' 次   ' + flag);
});

if (stat.getSystemInfo > 0) {
  console.log('\n⚠️  wx.getSystemInfo() 是异步版，基础库内部同样取 type:"deviceInfo"，建议一并避免。');
  process.exit(1);
}

console.log('\n全部检查通过。');
