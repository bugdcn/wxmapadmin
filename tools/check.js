/**
 * 冒烟自检脚本（仅开发期使用，不参与小程序打包）。
 * 用法：node tools/check.js
 * 检查项：
 *   1. 所有 .json 可解析
 *   2. 所有 .js 语法正确
 *   3. app.json 里声明的页面文件齐全
 *   4. wxml / json 里引用的本地资源都存在
 *   5. require 的相对路径都能解析
 *   6. 不含广告 / 跳转其它小程序 / 云开发等已移除的代码
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const errors = [];
const warns = [];

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'tools' || name === 'node_modules' || name.startsWith('.')) continue;
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const files = walk(ROOT);
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');

// 1. JSON
files.filter((f) => f.endsWith('.json')).forEach((f) => {
  try {
    JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch (e) {
    errors.push('JSON 解析失败 ' + rel(f) + ' : ' + e.message);
  }
});

// 2. JS 语法
files.filter((f) => f.endsWith('.js')).forEach((f) => {
  const code = fs.readFileSync(f, 'utf8');
  try {
    new vm.Script(code, { filename: f });
  } catch (e) {
    errors.push('JS 语法错误 ' + rel(f) + ' : ' + e.message);
  }
});

// 3. 页面文件齐全
const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
app.pages.forEach((p) => {
  ['.js', '.json', '.wxml', '.wxss'].forEach((ext) => {
    if (!fs.existsSync(path.join(ROOT, p + ext))) errors.push('缺少页面文件 ' + p + ext);
  });
});
// 未在 app.json 声明的页面目录
files.filter((f) => f.endsWith('.wxml')).forEach((f) => {
  const p = rel(f).replace(/\.wxml$/, '');
  if (app.pages.indexOf(p) < 0) warns.push('页面未在 app.json 中声明：' + p);
});

// 4. 资源引用（含 tabBar 的 iconPath，可能是 "assets/..." 或 "/assets/..."）
const refRe = /(?:src|iconPath|selectedIconPath)\s*=\s*"([^"]+)"/g;
files.filter((f) => /\.(wxml|json)$/.test(f)).forEach((f) => {
  const text = fs.readFileSync(f, 'utf8');
  let m;
  while ((m = refRe.exec(text))) {
    let v = m[1];
    if (v.indexOf('{{') >= 0) {
      // 形如 /assets/xxx/{{a}}.png：只校验目录；
      // 纯 {{a}} 或 {{a ? '/x.png' : '/y.png'}}（{{ 在第一个 / 之前）无法静态判断，跳过
      const firstSlash = v.indexOf('/');
      const brace = v.indexOf('{{');
      if (firstSlash < 0 || brace < firstSlash) continue;
      const dir = path.join(ROOT, v.slice(0, v.lastIndexOf('/')).replace(/^\//, ''));
      if (!fs.existsSync(dir)) errors.push('资源目录缺失 ' + v + ' （引用自 ' + rel(f) + '）');
      continue;
    }
    if (!/^\/?assets\//.test(v)) continue; // 网络地址 / 其它
    v = v.replace(/^\//, '');
    if (!fs.existsSync(path.join(ROOT, v))) errors.push('资源缺失 ' + v + ' （引用自 ' + rel(f) + '）');
  }
});
// wxml 里形如 /assets/nearby/{{item.icon}}.png 的动态路径：校验目录存在
if (!fs.existsSync(path.join(ROOT, 'assets/nearby'))) errors.push('资源目录缺失 assets/nearby');

// 5. require 路径
const reqRe = /require\(\s*'([^']+)'\s*\)/g;
files.filter((f) => f.endsWith('.js')).forEach((f) => {
  const text = fs.readFileSync(f, 'utf8');
  let m;
  while ((m = reqRe.exec(text))) {
    const v = m[1];
    if (!v.startsWith('.')) continue;
    const target = path.resolve(path.dirname(f), v);
    if (!fs.existsSync(target) && !fs.existsSync(target + '.js')) {
      errors.push('require 路径无效 ' + v + ' （' + rel(f) + '）');
    }
  }
});

// 6. 已移除能力检查
// 广告只允许集中在 config/index.js（广告位）与 utils/ad.js（统一封装），
// 页面一律通过 ad.nativeVisible() + wx:if 控制展示，不得直接写广告 SDK 调用
const banned = [
  { re: /createInterstitialAd|createRewardedVideoAd|<ad\s|adUnitId|adunit/i, msg: '广告代码', allow: ['config/index.js', 'utils/ad.js'] },
  { re: /wx\.cloud|cloudfunction/i, msg: '云开发代码' },
  { re: /heweather/i, msg: '和风天气（s6 已停用）' },
  { re: /@babel\/runtime|regenerator/i, msg: 'Babel runtime 依赖' }
];
files.filter((f) => /\.(js|json|wxml)$/.test(f)).forEach((f) => {
  const text = fs.readFileSync(f, 'utf8');
  const r = rel(f);
  banned.forEach((b) => {
    if (b.allow && b.allow.indexOf(r) >= 0) return;
    if (b.re.test(text)) errors.push('仍包含' + b.msg + '：' + r);
  });
});

// 7. 跳转其它小程序：只允许出现在「我的」页与配置里，避免到处乱跳
const jumpRe = /navigateToMiniProgram|openEmbeddedMiniProgram/;
const jumpAllow = ['pages/mine/index.js', 'config/index.js'];
files.filter((f) => /\.(js|json|wxml)$/.test(f)).forEach((f) => {
  if (!jumpRe.test(fs.readFileSync(f, 'utf8'))) return;
  const r = rel(f);
  if (jumpAllow.indexOf(r) >= 0) return;
  if (r === 'app.json') return; // navigateToMiniProgramAppIDList 白名单
  errors.push('跳转其它小程序只允许在「我的」页，发现于：' + r);
});

// 8. 自动导航：用了 autoNavi.start 的页面必须在 onUnload 里 stop，
//    否则指南针监听和定时器会泄漏
files.filter((f) => /pages\/.+\.js$/.test(f) && /auto-navi/.test(fs.readFileSync(f, 'utf8'))).forEach((f) => {
  const text = fs.readFileSync(f, 'utf8');
  if (!/autoNavi\.start\(/.test(text)) return;
  if (!/autoNavi\.stop\(\)/.test(text)) {
    errors.push('使用了 autoNavi.start 但没有 stop（指南针与定时器会泄漏）：' + rel(f));
  }
  if (!/onUnload/.test(text)) {
    errors.push('使用了 autoNavi.start 但页面没有 onUnload：' + rel(f));
  }
});

// 9. 每个 <map> 都要有 id，否则 createMapContext 拿不到实例
files.filter((f) => f.endsWith('.wxml')).forEach((f) => {
  const text = fs.readFileSync(f, 'utf8');
  const maps = text.match(/<map[\s>]/g) || [];
  if (!maps.length) return;
  const withId = (text.match(/<map[^>]*\sid="/g) || []).length;
  if (withId !== maps.length) {
    errors.push('存在没有 id 的 <map>（createMapContext 会失败）：' + rel(f));
  }
});

// 10. 推广位 appid 必须合法（跳转白名单 navigateToMiniProgramAppIDList 已废弃，不再校验）
const cfgSrc = fs.readFileSync(path.join(ROOT, 'config/index.js'), 'utf8');
const promoIds = [...cfgSrc.matchAll(/appid:\s*'(wx[^']+)'/g)].map((m) => m[1]);
promoIds.forEach((id) => {
  if (!/^wx[0-9a-f]{16}$/.test(id)) {
    errors.push('config.promoList 的 appid 格式不合法：' + id);
  }
});
if (!promoIds.length) warns.push('config.promoList 为空，推广位不会显示');

// 11. 体验评分：代码包内图片+音频资源总量 <= 200KB（不是单张！）
const LIMIT = 200 * 1024;
function sizeOf(dir) {
  let sum = 0;
  if (!fs.existsSync(dir)) return 0;
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    const st = fs.statSync(p);
    if (st.isDirectory()) sum += sizeOf(p);
    else sum += st.size;
  }
  return sum;
}
const assetsBytes = sizeOf(path.join(ROOT, 'assets'));
if (assetsBytes > LIMIT) {
  errors.push(
    '代码包内资源 ' + (assetsBytes / 1024).toFixed(1) + ' KB 超过 200 KB（体验评分项），请压缩 assets'
  );
}

// 12. 体验评分：启用组件按需注入
if (app.lazyCodeLoading !== 'requiredComponents') {
  errors.push('app.json 未配置 "lazyCodeLoading": "requiredComponents"（体验评分项：启用组件按需注入）');
}

// 统计
const jsFiles = files.filter((f) => f.endsWith('.js'));
const bytes = (arr) => arr.reduce((s, f) => s + fs.statSync(f).size, 0);

console.log('文件总数：' + files.length);
console.log('本地资源：' + (assetsBytes / 1024).toFixed(1) + ' KB / 200 KB');
console.log('JS 文件：' + jsFiles.length + '（' + (bytes(jsFiles) / 1024).toFixed(1) + ' KB）');
console.log('页面数：' + app.pages.length);
console.log('');
if (warns.length) {
  console.log('警告 ' + warns.length + ' 条：');
  warns.forEach((w) => console.log('  ! ' + w));
  console.log('');
}
if (errors.length) {
  console.log('错误 ' + errors.length + ' 条：');
  errors.forEach((e) => console.log('  x ' + e));
  process.exit(1);
}
console.log('全部检查通过 ✅');
