const config = require('../../config/index');
const location = require('../../services/location');
const place = require('../../services/place');
const store = require('../../utils/store');
const ad = require('../../utils/ad');
const share = require('../../utils/share');

let tipTimer = null;

const EMPTY = { name: '', address: '', longitude: 0, latitude: 0 };

function modeNameOf(key) {
  const hit = config.modes.filter((m) => m.key === key)[0];
  return hit ? hit.name : key;
}

function readPending(key) {
  try {
    const v = wx.getStorageSync(key);
    if (v) wx.removeStorageSync(key);
    return v || null;
  } catch (e) {
    return null;
  }
}

Page({
  data: {
    modes: config.modes,
    mode: 'driving',
    origin: Object.assign({}, EMPTY),
    destination: Object.assign({}, EMPTY),
    activeField: 'destination',
    tips: [],
    common: { home: null, company: null },
    history: [],
    nativeAd1: config.ads.nativeIds[0],
    // 原生广告是否展示：会员有效期内隐藏
    nativeAdVisible: true
  },

  onLoad() {
    this.setData({ common: store.getCommonPlace(), history: store.getRouteHistory() });
  },

  onShow() {
    ad.touchPage();
    this.setData({ nativeAdVisible: ad.nativeVisible() });
    // 地图页「到这去」带过来的终点
    const pending = readPending('pending_end');
    if (pending) {
      this.setData({ destination: pending, activeField: 'destination' });
    }
    // onShow 不是点击事件：只读缓存填起点，真实定位等用户点「我的位置」
    if (!this.data.origin.longitude) this.fillCachedOrigin();
  },

  onUnload() {
    if (tipTimer) clearTimeout(tipTimer);
  },

  /** 用缓存坐标填起点（不调用 wx.getLocation）；无缓存则留空，由「我的位置」按钮触发 */
  async fillCachedOrigin() {
    const cache = location.getCache();
    if (!cache) return;
    try {
      const info = await place.regeo(cache.longitude, cache.latitude);
      if (this.data.origin.longitude) return; // 期间用户已手动填过起点，不覆盖
      this.setData({
        origin: {
          name: info.name || '我的位置',
          address: info.address,
          longitude: cache.longitude,
          latitude: cache.latitude
        }
      });
    } catch (e) {
      /* 逆地理失败就留空，用户可以手动输入 */
    }
  },

  /** 起点默认填当前位置（只由「我的位置」按钮点击触发） */
  async fillMyLocation() {
    location.markUserTap();
    try {
      const loc = await location.refresh();
      const info = await place.regeo(loc.longitude, loc.latitude);
      this.setData({
        origin: {
          name: info.name || '我的位置',
          address: info.address,
          longitude: loc.longitude,
          latitude: loc.latitude
        }
      });
    } catch (e) {
      /* 忽略，用户可以手动输入 */
    }
  },

  onFocus(e) {
    this.setData({ activeField: e.currentTarget.dataset.field });
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    const value = e.detail.value;
    this.setData({ [field]: { name: value, address: '', longitude: 0, latitude: 0 } });

    if (tipTimer) clearTimeout(tipTimer);
    if (!value) {
      this.setData({ tips: [] });
      return;
    }
    tipTimer = setTimeout(() => this.loadTips(value), 300);
  },

  async loadTips(keyword) {
    try {
      // 输入联想只是排序参考，用缓存坐标即可，不触发隐私接口
      const loc = location.getCache();
      const tips = await place.inputTips(keyword, loc);
      this.setData({ tips: tips });
    } catch (e) {
      this.setData({ tips: [] });
    }
  },

  pickTip(e) {
    const tip = this.data.tips[parseInt(e.currentTarget.dataset.index, 10)];
    if (!tip) return;
    this.setData({ [this.data.activeField]: tip, tips: [] });
  },

  async useMyLocation() {
    location.markUserTap();
    try {
      const loc = await location.refresh();
      const info = await place.regeo(loc.longitude, loc.latitude);
      this.setData({
        origin: {
          name: info.name || '我的位置',
          address: info.address,
          longitude: loc.longitude,
          latitude: loc.latitude
        },
        tips: []
      });
    } catch (e) {
      wx.showToast({ title: '定位失败', icon: 'none' });
    }
  },

  async pickOnMap(e) {
    location.markUserTap();
    const field = e.currentTarget.dataset.field || this.data.activeField;
    try {
      const picked = await location.choose();
      this.setData({ [field]: picked, tips: [] });
    } catch (e) {
      /* 用户取消或失败，不处理 */
    }
  },

  switchPlaces() {
    this.setData({
      origin: this.data.destination,
      destination: this.data.origin
    });
  },

  pickMode(e) {
    this.setData({ mode: e.currentTarget.dataset.key });
  },

  /** 设置家 / 公司 */
  async setCommon(e) {
    location.markUserTap();
    const key = e.currentTarget.dataset.key;
    try {
      const picked = await location.choose();
      const common = this.data.common || {};
      common[key] = picked;
      store.setCommonPlace(common);
      this.setData({ common: common });
    } catch (err) {
      /* 用户取消 */
    }
  },

  /** 常用地址直接作为终点 */
  useCommon(e) {
    const key = e.currentTarget.dataset.key;
    const target = (this.data.common || {})[key];
    if (!target) {
      wx.showToast({ title: '请先设置', icon: 'none' });
      return;
    }
    this.setData({ destination: target, tips: [] });
  },

  useHistory(e) {
    const item = this.data.history[parseInt(e.currentTarget.dataset.index, 10)];
    if (!item) return;
    this.setData({
      origin: item.origin,
      destination: item.destination,
      mode: item.mode,
      tips: []
    });
    this.search();
  },

  search() {
    const origin = this.data.origin;
    const destination = this.data.destination;

    if (!origin.longitude || !origin.latitude) {
      wx.showToast({ title: '请选择起点', icon: 'none' });
      return;
    }
    if (!destination.longitude || !destination.latitude) {
      wx.showToast({ title: '请选择终点', icon: 'none' });
      return;
    }

    const mode = this.data.mode;
    const record = { origin: origin, destination: destination, mode: mode, modeName: modeNameOf(mode) };
    const history = store.pushHistory(config.storage.routeHistory, record);
    this.setData({ history: history });

    const query =
      'mode=' +
      mode +
      '&a=' +
      encodeURIComponent(JSON.stringify(origin)) +
      '&b=' +
      encodeURIComponent(JSON.stringify(destination));

    wx.navigateTo({ url: '/pages/route/result?' + query });
  },

  /* ---------------- 分享 ---------------- */
  onShareAppMessage() {
    return share.appMessage({ scene: '路线规划' });
  },

  onShareTimeline() {
    return share.timeline({ scene: '路线规划' });
  }
});
