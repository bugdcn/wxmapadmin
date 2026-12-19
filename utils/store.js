const config = require('../config/index');

/** 本地存储读写：全部走 try/catch，存储不可用时不影响主流程 */
function get(key, fallback) {
  try {
    const v = wx.getStorageSync(key);
    return v === '' || v === null || v === undefined ? fallback : v;
  } catch (e) {
    return fallback;
  }
}

function set(key, value) {
  try {
    wx.setStorageSync(key, value);
  } catch (e) {
    /* 忽略 */
  }
}

/** 历史记录：去重 + 限制条数，先进的前面 */
function pushHistory(key, item) {
  const size = config.historySize;
  let list = get(key, []);
  if (!Array.isArray(list)) list = [];
  list = list.filter((it) => JSON.stringify(it) !== JSON.stringify(item));
  list.unshift(item);
  list = list.slice(0, size);
  set(key, list);
  return list;
}

module.exports = {
  get: get,
  set: set,
  pushHistory: pushHistory,

  getRouteHistory: () => get(config.storage.routeHistory, []),
  setRouteHistory: (list) => set(config.storage.routeHistory, list),

  getNearbyHistory: () => get(config.storage.nearbyHistory, []),
  pushNearbyHistory: (keyword) => pushHistory(config.storage.nearbyHistory, keyword),
  clearNearbyHistory: () => set(config.storage.nearbyHistory, []),

  getCommonPlace: () => get(config.storage.commonPlace, { home: null, company: null }),
  setCommonPlace: (obj) => set(config.storage.commonPlace, obj),

  getLastLocation: () => get(config.storage.lastLocation, null),
  setLastLocation: (loc) => set(config.storage.lastLocation, loc)
};
