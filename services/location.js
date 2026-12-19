const store = require('../utils/store');

/**
 * 定位服务。
 * 缓存顺序：内存 -> 本地存储 -> 真正调用 wx.getLocation。
 *
 * 隐私安全（SCL）约束：wx.getLocation / wx.chooseLocation 属于隐私接口，
 * 微信要求「先有真实用户点击」才允许调用，否则控制台会反复报
 *   invalid init scl: init before tap
 * 因此这里用 app.globalData.privacyReady 做唯一开关：只有页面 tap 事件里调用
 * markUserTap()（内部走 app.afterUserTap）才置位。标志未置位时，get/refresh/choose
 * 只读缓存或抛 NEED_TAP 错误降级，绝不触碰隐私接口。
 */
let cached = null;

/** 隐私标志是否已置位（未置位时禁止调用 wx.getLocation / wx.chooseLocation） */
function privacyReady() {
  try {
    const app = getApp();
    if (app && typeof app.canUsePrivacyApi === 'function') return !!app.canUsePrivacyApi();
    return !!(app && app.globalData && app.globalData.privacyReady);
  } catch (e) {
    return false;
  }
}

/** 必须在真实点击事件里调用：置位隐私标志，之后才允许使用隐私接口 */
function markUserTap() {
  try {
    const app = getApp();
    if (app && typeof app.afterUserTap === 'function') app.afterUserTap();
  } catch (e) {
    /* 忽略 */
  }
}

function needTapError() {
  const err = new Error('请点击定位按钮获取当前位置');
  err.code = 'NEED_TAP';
  return err;
}

/** 只读缓存（内存 -> 本地存储），绝不调用任何隐私接口；没有缓存返回 null */
function getCache() {
  if (cached && cached.longitude && cached.latitude) return cached;
  const last = store.getLastLocation();
  if (last && last.longitude && last.latitude) {
    cached = last;
    return cached;
  }
  return null;
}

function wxGetLocation() {
  return new Promise((resolve, reject) => {
    wx.getLocation({
      type: 'gcj02',
      isHighAccuracy: false,
      highAccuracyExpireTime: 3000,
      success(res) {
        resolve({
          longitude: parseFloat(res.longitude.toFixed(6)),
          latitude: parseFloat(res.latitude.toFixed(6))
        });
      },
      fail(err) {
        reject(new Error(err.errMsg || '定位失败'));
      }
    });
  });
}

async function get() {
  const cache = getCache();
  if (cache) return cache;
  // 隐私标志未置位：绝不调用 wx.getLocation，抛 NEED_TAP 让页面降级提示「点击定位」
  if (!privacyReady()) throw needTapError();
  const loc = await wxGetLocation();
  cached = loc;
  store.setLastLocation(loc);
  return loc;
}

/** 强制重新定位（只在点击后允许）；未就绪时退回缓存，无缓存抛 NEED_TAP */
async function refresh() {
  if (!privacyReady()) {
    const cache = getCache();
    if (cache) return cache;
    throw needTapError();
  }
  try {
    const loc = await wxGetLocation();
    cached = loc;
    store.setLastLocation(loc);
    return loc;
  } catch (e) {
    // 真实定位失败时退回缓存坐标，保证页面还有内容可显示
    const cache = getCache();
    if (cache) return cache;
    throw e;
  }
}

/** 缓存已知坐标（地图手动选点后同步给其它页面用） */
function set(loc) {
  if (loc && loc.longitude && loc.latitude) {
    cached = loc;
    store.setLastLocation(loc);
  }
}

/** 打开微信内置地图选点（只能由点击事件触发） */
function choose() {
  return new Promise((resolve, reject) => {
    // 未置位隐私标志前调用 wx.chooseLocation 同样会触发 SCL 报错，直接降级
    if (!privacyReady()) {
      reject(needTapError());
      return;
    }
    wx.chooseLocation({
      success(res) {
        const loc = {
          name: res.name || res.address,
          address: res.address,
          longitude: parseFloat(res.longitude.toFixed(6)),
          latitude: parseFloat(res.latitude.toFixed(6))
        };
        set(loc);
        resolve(loc);
      },
      fail(err) {
        // 用户取消不算失败
        if (err.errMsg && err.errMsg.indexOf('cancel') >= 0) return;
        reject(new Error(err.errMsg || '选点失败'));
      }
    });
  });
}

module.exports = {
  get: get,
  refresh: refresh,
  set: set,
  choose: choose,
  getCache: getCache,
  markUserTap: markUserTap,
  privacyReady: privacyReady
};
