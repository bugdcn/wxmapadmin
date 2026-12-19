// 广告统一封装：插屏 / 激励 / 原生模板广告
// 插屏：首次 30 秒后展示，之后每 60 秒循环；会员有效期内不展示
// 激励：首页卫星地图 / 实时路况门禁，看完广告后 60 秒内可直接使用
const config = require('../config/index');
const vip = require('./vip');

let interstitial = null;
let schedulerStarted = false;
let schedulerTimer = null;

let rewardAd = null;
let rewardCallback = null;
let rewardKey = '';
let rewardPending = false;

function initInterstitial() {
  if (interstitial !== null) return interstitial;
  if (!wx.createInterstitialAd || !config.ads.interstitialId) {
    interstitial = false;
    return interstitial;
  }
  try {
    interstitial = wx.createInterstitialAd({ adUnitId: config.ads.interstitialId });
    interstitial.onError(() => loadInterstitial());
    interstitial.load && interstitial.load().catch(() => {});
  } catch (e) {
    interstitial = false;
  }
  return interstitial;
}

function loadInterstitial() {
  if (interstitial && interstitial.load) {
    interstitial.load().catch(() => {});
  }
}

function showInterstitial() {
  if (vip.isActive()) return;
  const ad = initInterstitial();
  if (!ad) return;
  if (ad.show) {
    ad.show().catch(() => loadInterstitial());
  }
}

function startScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;
  setTimeout(() => {
    showInterstitial();
    schedulerTimer = setInterval(showInterstitial, config.ads.interstitialInterval);
  }, config.ads.interstitialFirstDelay);
}

/** 页面 onShow 调用：确保插屏调度已启动，广告展示在当前页面 */
function touchPage() {
  if (!schedulerStarted) startScheduler();
}

/** 原生模板广告是否展示：会员有效期内隐藏 */
function nativeVisible() {
  return !vip.isActive();
}

function passKey(key) {
  return 'baitianditu_reward_' + key;
}

function hasPass(key) {
  try {
    const until = Number(wx.getStorageSync(passKey(key)) || 0);
    return until > Date.now();
  } catch (e) {
    return false;
  }
}

function grantPass(key) {
  try {
    wx.setStorageSync(passKey(key), Date.now() + config.ads.rewardPassInterval);
  } catch (e) {
    /* 忽略 */
  }
}

function loadReward() {
  if (rewardAd && rewardAd.load) rewardAd.load().catch(() => {});
}

function ensureRewardAd() {
  if (!wx.createRewardedVideoAd || !config.ads.rewardId) return null;
  if (rewardAd) return rewardAd;
  try {
    rewardAd = wx.createRewardedVideoAd({ adUnitId: config.ads.rewardId });
    rewardAd.onClose(res => {
      const cb = rewardCallback;
      const key = rewardKey;
      rewardCallback = null;
      rewardKey = '';
      rewardPending = false;
      if (res && res.isEnded) {
        if (key) grantPass(key);
        if (cb) cb();
      } else {
        wx.showToast({ title: '看完广告才能使用该功能', icon: 'none' });
      }
      loadReward();
    });
    rewardAd.onError(() => {
      rewardPending = false;
      loadReward();
    });
  } catch (e) {
    rewardAd = null;
  }
  return rewardAd;
}

/**
 * 激励广告门禁。
 * @param {string} key 功能标识，如 satellite / traffic
 * @param {string} label 功能名称，用于提示
 * @param {function} onAllow 会员/已看广告/广告看完后执行
 */
function openRewardFeature(key, label, onAllow) {
  if (typeof onAllow !== 'function') return;
  if (vip.isActive() || hasPass(key)) {
    onAllow();
    return;
  }
  wx.showModal({
    title: '需要观看激励广告',
    content: '观看激励广告才能使用「' + label + '」',
    confirmText: '看广告',
    cancelText: '暂不',
    success(res) {
      if (!res.confirm) return;
      const ad = ensureRewardAd();
      if (!ad) {
        wx.showToast({ title: '当前版本不支持激励广告', icon: 'none' });
        return;
      }
      rewardKey = key;
      rewardCallback = onAllow;
      rewardPending = true;
      ad.show().catch(() => {
        loadReward();
        ad.show().catch(() => {
          rewardPending = false;
          wx.showToast({ title: '广告加载失败，请稍后再试', icon: 'none' });
        });
      });
    }
  });
}

module.exports = {
  initInterstitial,
  showInterstitial,
  startScheduler,
  touchPage,
  openRewardFeature,
  nativeVisible,
  hasPass
};
