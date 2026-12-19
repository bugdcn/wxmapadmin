// 会员状态：本地缓存 + 后端校验
// 后端接口：/vip/info、/vip/buy、/vip/queryOrder
const api = require('./api');

const STATE_KEY = 'baitianditu_vip_state';
const SYNC_KEY = 'baitianditu_vip_sync_at';
const SYNC_INTERVAL = 10 * 60 * 1000;

let memory = null;

function pad(n) {
  return n < 10 ? '0' + n : '' + n;
}

function fmtDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function normalize(data) {
  const d = data || {};
  // 后端字段兼容：vipExpire / expireTime / expire_time 都接受；
  // 秒级时间戳（10 位）自动换算成毫秒，毫秒级（13 位）原样使用，避免 active 恒为 false
  const raw = Number(d.vipExpire || d.expireTime || d.expire_time || 0);
  let expireTime = 0;
  if (raw > 0) expireTime = raw < 1000000000000 ? raw * 1000 : raw;
  const level = d.level || d.vipType || '';
  return {
    active: expireTime > Date.now(),
    expireTime: expireTime,
    expireText: fmtDate(expireTime),
    level: level,
    vipType: level || ''
  };
}

function readState() {
  if (memory) return memory;
  try {
    const raw = wx.getStorageSync(STATE_KEY);
    memory = raw ? normalize(raw) : normalize(null);
  } catch (e) {
    memory = normalize(null);
  }
  return memory;
}

function saveState(state) {
  memory = normalize(state);
  try {
    wx.setStorageSync(STATE_KEY, memory);
    wx.setStorageSync(SYNC_KEY, Date.now());
  } catch (e) {
    /* 忽略 */
  }
  return memory;
}

function getState() {
  const st = readState();
  return Object.assign({}, st, { active: st.active && st.expireTime > Date.now() });
}

function isActive() {
  return getState().active;
}

/** 同步会员状态；10 分钟内复用缓存，force=true 强制刷新 */
function sync(force) {
  if (!force && memory) {
    let last = 0;
    try { last = Number(wx.getStorageSync(SYNC_KEY) || 0); } catch (e) { last = 0; }
    if (Date.now() - last < SYNC_INTERVAL) return Promise.resolve(getState());
  }
  return api.request('/vip/info', {}).then(res => saveState(res && res.data)).catch(() => getState());
}

function buy(product) {
  return api.request('/vip/buy', { product: product });
}

function queryOrder(outTradeNo) {
  return api.request('/vip/queryOrder', { outTradeNo: outTradeNo });
}

module.exports = {
  getState,
  isActive,
  sync,
  saveState,
  buy,
  queryOrder
};
