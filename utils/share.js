/**
 * 统一分享能力
 * - 分享给好友：onShareAppMessage（button open-type="share" 或右上角菜单触发）
 * - 分享到朋友圈：onShareTimeline（右上角菜单「分享到朋友圈」触发）
 *
 * 说明：微信小程序不允许用 button 直接触发「分享到朋友圈」，朋友圈只能由
 * 用户在右上角菜单点选；页面定义 onShareTimeline 后该菜单项才会出现。
 * 悬浮分享按钮使用的是 open-type="share"，即「分享给好友」。
 */

const BASE = '白天地图 · 找地点、查路线、看天气';
const HOME_PATH = '/pages/map/index';

/** opts.name / opts.path / opts.query 均可传函数，运行时读取页面最新数据 */
function val(v) {
  return typeof v === 'function' ? v() : v;
}

function titleOf(opts) {
  const o = opts || {};
  const name = val(o.name);
  const scene = val(o.scene);
  if (name) return name + ' · ' + BASE;
  if (scene) return scene + ' · ' + BASE;
  return BASE;
}

function appMessage(opts) {
  const o = opts || {};
  return {
    title: titleOf(o),
    path: val(o.path) || HOME_PATH
  };
}

function timeline(opts) {
  const o = opts || {};
  const res = { title: titleOf(o) };
  const query = val(o.query);
  if (query) res.query = query;
  return res;
}

module.exports = {
  appMessage: appMessage,
  timeline: timeline,
  BASE: BASE,
  HOME_PATH: HOME_PATH
};
