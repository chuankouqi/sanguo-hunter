const fs = require('fs');
const path = require('path');
const ROOT = process.argv[2] || '.';

function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }

let ok = true;
function fail(msg) { console.log('FAIL: ' + msg); ok = false; }

// ---------- 1. JSON ----------
['app.json', 'project.config.json', 'sitemap.json', 'pages/index/index.json'].forEach(f => {
  try { JSON.parse(read(f)); } catch (e) { fail('JSON 解析失败 ' + f + ': ' + e.message); }
});

// ---------- 2. WXML 标签配对 ----------
const wxml = read('pages/index/index.wxml');
const stack = [];
const re = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
let m;
while ((m = re.exec(wxml))) {
  const closing = m[1] === '/';
  const tag = m[2];
  const selfClose = m[4] === '/';
  if (closing) {
    const top = stack.pop();
    if (top !== tag) fail('标签不匹配: </' + tag + '> 期望 </' + top + '>');
  } else if (!selfClose) {
    stack.push(tag);
  }
}
if (stack.length) fail('未闭合标签: ' + stack.join(','));

// ---------- 3. WXML 表达式禁用语法 ----------
const wxmlOnly = wxml;
[
  ['<div', 'HTML div 标签'],
  ['<span', 'HTML span 标签'],
  ['<html', 'HTML html 标签'],
  ['<body', 'HTML body 标签'],
  ['document.', 'DOM document'],
  ['window.', 'DOM window'],
  ['localStorage', 'localStorage'],
  ['.join(', 'WXML 不支持 .join()'],
  ['.charAt(', 'WXML 不支持 .charAt()'],
  ['.split(', 'WXML 不支持 .split()'],
  ['.map(', 'WXML 不支持 .map()'],
  ['.filter(', 'WXML 不支持 .filter()'],
  ['.indexOf(', 'WXML 不支持 .indexOf()']
].forEach(pair => {
  if (wxmlOnly.includes(pair[0])) fail(pair[1] + ' → ' + pair[0]);
});

// ---------- 4. wx:for 与 wx:if 同元素 ----------
const both = wxml.match(/<[^>]*wx:for=[^>]*wx:if=[^>]*>/g);
if (both) {
  both.forEach(b => fail('wx:for 与 wx:if 同元素（作用域不可靠）: ' + b.slice(0, 100)));
}
const both2 = wxml.match(/<[^>]*wx:if=[^>]*wx:for=[^>]*>/g);
if (both2) {
  both2.forEach(b => fail('wx:if 与 wx:for 同元素（作用域不可靠）: ' + b.slice(0, 100)));
}

// ---------- 5. 页面文件与本地引用 ----------
const app = JSON.parse(read('app.json'));
if (!app.pages || !app.pages.length) fail('app.json 缺少 pages');
if (app.lazyCodeLoading !== 'requiredComponents') fail('缺少 lazyCodeLoading');
app.pages.forEach(p => {
  ['js', 'wxml', 'wxss', 'json'].forEach(ext => {
    const f = path.join(...p.split('/')) + '.' + ext;
    if (!fs.existsSync(path.join(ROOT, f))) fail('缺少页面文件 ' + f);
  });
});
const js = read('pages/index/index.js');
const reqs = [...js.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)].map(x => x[1]);
reqs.forEach(r => {
  const f = path.resolve(path.join(ROOT, 'pages/index'), r);
  if (!fs.existsSync(f)) fail('require 路径不存在: ' + r);
});

// ---------- 6. WXML 绑定的方法必须在 JS 中存在 ----------
const handlers = new Set();
[...wxml.matchAll(/(?:bind|catch)(?:tap|input|confirm|change|blur|focus|longpress|scroll)\s*=\s*"([^"]+)"/g)].forEach(x => handlers.add(x[1]));
handlers.forEach(h => {
  if (h === 'noop') return;
  const re = new RegExp('(^|[\\s,{])' + h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*:\\s*function');
  if (!re.test(js)) fail('WXML 绑定了不存在的处理函数: ' + h);
});

// ---------- 7. WXML 引用的数据字段应在 JS 中有来源 ----------
const dataFields = new Set();
[...wxml.matchAll(/{{([^}]*)}}/g)].forEach(x => {
  const expr = x[1];
  const m = expr.match(/^\s*([a-zA-Z_][\w]*)/);
  if (m) dataFields.add(m[1]);
});
const known = new Set([
  'item', 'index', 'true', 'false', 'null', 'undefined'
]);
dataFields.forEach(f => {
  if (known.has(f)) return;
  const re = new RegExp('(^|[\\s,{])' + f + '\\s*:');
  if (!re.test(js) && !re.test(read('utils/data.js'))) {
    fail('WXML 使用了未定义的数据字段: ' + f);
  }
});

// ---------- 8. 图片资源存在 ----------
const imgs = [...wxml.matchAll(/src="\/([^"]+)"/g)].map(x => x[1]);
imgs.forEach(p => {
  if (!fs.existsSync(path.join(ROOT, p))) fail('图片资源缺失: ' + p);
});
const cssFiles = ['app.wxss', 'pages/index/index.wxss'];
cssFiles.forEach(cf => {
  const css = read(cf);
  [...css.matchAll(/url\(['"]?\/([^'")]+)['"]?\)/g)].forEach(x => {
    if (!fs.existsSync(path.join(ROOT, x[1]))) fail(cf + ' 图片资源缺失: ' + x[1]);
  });
});

// ---------- 9. 包体 ----------
// 小程序打包只包含项目文件，排除 .git / node_modules 等非发布内容
const IGNORED_DIRS = new Set(['.git', 'node_modules', '.workbuddy', '.idea', '.vscode']);
function dirSize(d) {
  let total = 0;
  fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
    if (e.isDirectory() && IGNORED_DIRS.has(e.name)) return;
    const fp = path.join(d, e.name);
    total += e.isDirectory() ? dirSize(fp) : fs.statSync(fp).size;
  });
  return total;
}
const size = dirSize(ROOT);
console.log('包体大小: ' + (size / 1024 / 1024).toFixed(2) + ' MB');
if (size > 2 * 1024 * 1024) fail('包体超过 2MB 限制');

console.log(ok ? '\n✅ STATIC_VALIDATION_OK' : '\n❌ STATIC_VALIDATION_FAILED');
process.exit(ok ? 0 : 1);
