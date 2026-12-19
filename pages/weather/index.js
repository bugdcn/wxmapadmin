const location = require('../../services/location');
const weather = require('../../services/weather');
const config = require('../../config/index');
const ad = require('../../utils/ad');
const share = require('../../utils/share');

Page({
  data: {
    loading: false,
    needLocate: false,
    cityName: '',
    updateTime: '',
    live: null,
    hourly: [],
    casts: [],
    nativeAd2: config.ads.nativeIds[1],
    // 原生广告是否展示：会员有效期内隐藏
    nativeAdVisible: true
  },

  onLoad() {
    // 启动阶段只用缓存坐标，绝不调用 wx.getLocation（否则 SCL 报 init before tap）
    this.loadFromCache();
  },

  onShow() {
    ad.touchPage();
    this.setData({ nativeAdVisible: ad.nativeVisible() });
    wx.removeTabBarBadge({ index: 3 });
    // 注意：onShow 不是用户点击事件，不能在这里置位隐私标志；
    // 真实定位统一由「点击定位」「切换城市」等 bindtap 触发。
  },

  async onPullDownRefresh() {
    const cache = location.getCache();
    if (!cache) {
      this.setData({ loading: false, needLocate: true });
      wx.showToast({ title: '请先点击「点击定位」获取位置', icon: 'none' });
      wx.stopPullDownRefresh();
      return;
    }
    this.setData({ loading: true, needLocate: false });
    try {
      await this.loadWeather(cache.longitude, cache.latitude);
    } catch (e) {
      wx.showToast({ title: e.message || '天气加载失败', icon: 'none' });
    } finally {
      wx.stopPullDownRefresh();
      this.setData({ loading: false });
    }
  },

  /** 有缓存坐标就直接渲染；没有缓存不白屏，改成给「点击定位」入口 */
  async loadFromCache() {
    const cache = location.getCache();
    if (!cache) {
      this.setData({ loading: false, needLocate: true });
      return;
    }
    this.setData({ loading: true, needLocate: false });
    try {
      await this.loadWeather(cache.longitude, cache.latitude);
    } catch (e) {
      wx.showToast({ title: e.message || '天气加载失败', icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },

  /** 用户点击「点击定位」：真实点击事件，可以安全调用隐私接口 */
  async onLocateTap() {
    location.markUserTap();
    this.setData({ loading: true, needLocate: false });
    try {
      const loc = await location.refresh();
      await this.loadWeather(loc.longitude, loc.latitude);
    } catch (e) {
      const msg = e && e.code === 'NEED_TAP' ? '请再点一次获取位置' : e.message || '定位失败';
      wx.showToast({ title: msg, icon: 'none' });
      if (!location.getCache()) this.setData({ needLocate: true });
    } finally {
      this.setData({ loading: false });
    }
  },

  /** 手动切换城市：用微信内置地图选点（真实点击触发） */
  async changeLocation() {
    location.markUserTap();
    try {
      const picked = await location.choose();
      this.setData({ loading: true });
      await this.loadWeather(picked.longitude, picked.latitude);
    } catch (e) {
      if (e && e.message) wx.showToast({ title: e.message, icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },

  /**
   * 高德负责实况/城市，和风负责 24 小时与 7 天预报。
   * 任一路失败都不影响另一路：和风失败时回退高德 4 天预报。
   */
  async loadWeather(longitude, latitude) {
    const [base, forecast] = await Promise.all([
      weather.getByLocation(longitude, latitude),
      weather.getForecast(longitude, latitude).catch(() => ({ hourly: [], daily: [] }))
    ]);
    this.render(base, forecast);
  },

  render(data, forecast) {
    const hourly = (forecast && forecast.hourly) || [];
    const daily = (forecast && forecast.daily) || [];
    this.setData({
      cityName: data.cityName,
      updateTime: data.updateTime,
      live: data.live,
      hourly: hourly,
      // 和风 7 天优先；失败时保留高德 4 天数据
      casts: daily.length ? daily : data.casts
    });
  },

  /* ---------------- 分享 ---------------- */
  onShareAppMessage() {
    return share.appMessage({
      name: () => this.data.cityName,
      query: () => (this.data.cityName ? 'city=' + encodeURIComponent(this.data.cityName) : '')
    });
  },

  onShareTimeline() {
    return share.timeline({ name: () => this.data.cityName });
  }
});
