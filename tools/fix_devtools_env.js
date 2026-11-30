/**
 * 一键修复微信开发者工具的「总是打开旧项目」问题。
 *
 * 背景：
 *   DevTools 的「最近项目」列表里只有 pixel-plane-game 和其父目录，
 *   导致每次启动 IDE 都默认落到旧项目上（用户反馈「总在跑之前的小游戏的测试」）。
 *
 * 修复：把 sanguo-hunter 插到列表首位，并移除无效的父目录项与旧项目项。
 *
 * 注意：
 *   - 写入前 IDE 必须处于退出状态，否则改动会被 IDE 覆盖。
 *   - 脚本只改「最近项目」列表，不动 GPU 等其它设置。
 */
const fs = require('fs');
const path = require('path');

const LOCAL = 'C:/Users/50162/AppData/Local/微信开发者工具/User Data/2ca4252ffa87560ea1fd48b913e45179';
const WEAPP = path.join(LOCAL, 'WeappLocalData');
const RECENT = path.join(WEAPP, 'ls_a4f9aaa22258bdb97cedb4f405a7f805.json');

const PROJECT = 'F:\\幸福里项目\\项目负责人\\陶春杰\\微信小程序开发\\sanguo-hunter';
const PARENT = 'F:\\幸福里项目\\项目负责人\\陶春杰\\微信小程序开发';
const OLD = PARENT + '\\pixel-plane-game';

const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');

function backup(file) {
  const bak = file + '.bak-' + stamp;
  fs.copyFileSync(file, bak);
  console.log('  已备份 -> ' + bak);
}

// ---- 最近项目列表：sanguo-hunter 置顶 ----
console.log('[1] 修改最近项目列表');
if (!fs.existsSync(RECENT)) {
  console.error('  最近项目文件不存在: ' + RECENT);
  process.exit(1);
}
backup(RECENT);
const recent = JSON.parse(fs.readFileSync(RECENT, 'utf8'));
const filtered = recent.filter((p) => p !== PARENT && p !== OLD && p !== PROJECT);
const next = [PROJECT].concat(filtered);
fs.writeFileSync(RECENT, JSON.stringify(next));
console.log('  原列表 (' + recent.length + ' 项) -> 新列表 (' + next.length + ' 项):');
next.forEach((p, i) => console.log('   ' + (i === 0 ? '[置顶] ' : '        ') + p));

console.log('\n完成。重启微信开发者工具后，项目列表首位即为 sanguo-hunter。');

