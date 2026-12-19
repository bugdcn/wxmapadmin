const location = require('./services/location');
const weather = require('./services/weather');
const vip = require('./utils/vip');
const ad = require('./utils/ad');

App({
  globalData: {
    location: null,      // 最近一次定位结果 { longitude, latitude }，避免重复调用 wx.getLocation
    badgeDone: false,    // 天气 Tab 角标是否已刷新过
    privacyReady: false  // 隐私就绪标志：只有真实用户点击（afterUserTap）才置位，之前禁止调用 wx.getLocation
  },

  /**
   * 注意：一定不要在 onLaunch / onShow 里调用 wx.getLocation 这类「隐私接口」。
   * 微信的隐私安全组件（SCL）要求「先有用户点击再初始化」，启动阶段直接调用会抛
   *   invalid init scl: init before tap
   * 所以角标刷新推迟到用户首次交互之后。
   */
  onLaunch() {
    // wx.login 不属于隐私接口；静默同步会员状态，失败时用本地缓存
    vip.sync().catch(() => {});
    ad.initInterstitial();
  },

  onShow() {
    ad.touchPage();
  },

  onPageNotFound() {
    wx.switchTab({ url: '/pages/map/index' });
  },

  /**
   * 用户真实点击后调用（只能由 bindtap / catchtap 等真实事件触发）。
   * 这里立刻置位隐私就绪标志：标志置位前调 wx.getLocation / wx.chooseLocation，
   * 控制台会反复报 invalid init scl: init before tap。
   */
  afterUserTap() {
    ad.touchPage();
    this.globalData.privacyReady = true;
    if (this.globalData.badgeDone) return;
    this.globalData.badgeDone = true;
    this.refreshWeatherBadge();
  },

  /** 隐私接口是否已就绪：未发生真实点击前恒为 false，禁止调用 wx.getLocation */
  canUsePrivacyApi() {
    return !!(this.globalData && this.globalData.privacyReady);
  },

  // 天气 Tab 上显示当前温度角标（失败静默，不影响使用）
  async refreshWeatherBadge() {
    try {
      const loc = await location.get();
      const data = await weather.getByLocation(loc.longitude, loc.latitude);
      if (data.live && data.live.temperature) {
        wx.setTabBarBadge({ index: 3, text: data.live.temperature + '°' });
      }
    } catch (e) {
      // 忽略
    }
  }
});
