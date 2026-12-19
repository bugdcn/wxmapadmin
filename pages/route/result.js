const config = require('../../config/index');
const route = require('../../services/route');
const place = require('../../services/place');
const location = require('../../services/location');
const autoNavi = require('../../utils/auto-navi');
const geo = require('../../utils/geo');
const ad = require('../../utils/ad');
const vip = require('../../utils/vip');
const share = require('../../utils/share');

Page({
  data: {
    subkey: config.tencent.subkey,
    mode: 'driving',
    modeName: '驾车',
    latitude: config.map.latitude,
    longitude: config.map.longitude,
    scale: 12,
    skew: 0,
    rotate: 0,
    polyline: [],
    markers: [],
    plans: [],
    planIndex: 0,
    plan: null,
    expanded: false,
    // 自动导航三态：off 正常 / cruise 巡航跟随 / zoom 放大到最大
    naviState: 'off',
    naviText: '自动导航',
    compassReady: false,
    naviHeading: '',
    naviBottom: '270rpx',
    nativeAd2: config.ads.nativeIds[1],
    // 图层：卫星 / 实时路况（与首页一致，走激励广告门禁）
    traffic: false,
    satellite: false,
    icons: {},
    vipActive: false,
    // 原生广告是否展示：会员有效期内隐藏
    nativeAdVisible: true
  },

  onLoad(query) {
    const mode = query.mode || 'driving';
    const hit = config.modes.filter((m) => m.key === mode)[0];

    let origin = null;
    let destination = null;
    try {
      origin = JSON.parse(decodeURIComponent(query.a || '{}'));
      destination = JSON.parse(decodeURIComponent(query.b || '{}'));
    } catch (e) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }

    this.setData({
      mode: mode,
      modeName: hit ? hit.name : '驾车',
      latitude: origin.latitude || config.map.latitude,
      longitude: origin.longitude || config.map.longitude
    });

    this._origin = origin;
    this._destination = destination;

    const icons = {};
    Object.keys(config.iconMap).forEach((k) => {
      icons[k] = config.iconCDN + '/' + config.iconMap[k] + '.png';
    });
    this.setData({ icons: icons, vipActive: vip.isActive(), nativeAdVisible: ad.nativeVisible() });
    vip.sync().then(() => this.setData({ vipActive: vip.isActive(), nativeAdVisible: ad.nativeVisible() })).catch(() => {});

    this.load(mode, origin, destination);
  },

  onShow() {
    ad.touchPage();
    this.setData({ vipActive: vip.isActive(), nativeAdVisible: ad.nativeVisible() });
  },

  onReady() {
    this._mapCtx = wx.createMapContext('routeMap', this);
  },

  onHide() {
    this.stopNavi();
  },

  onUnload() {
    autoNavi.stop();
  },

  /* ---------------- 自动导航（三态） ---------------- */

  setNaviState(state) {
    const text = state === 'cruise' ? '退出巡航' : state === 'zoom' ? '恢复视野' : '自动导航';
    this.setData({ naviState: state, naviText: text });
  },

  onDirection(direction) {
    this.setData({
      compassReady: true,
      naviHeading: autoNavi.headingText(direction) + ' ' + Math.round(direction) + '°'
    });
  },

  /**
   * 点一次前进一格：
   *   off    路线总览
   *   cruise 放大到最大 + 跟随定位（沿已规划路线）
   *   zoom   保持放大到最大、不再跟随（退出巡航不会直接变回总览）
   */
  async toggleAuto() {
    location.markUserTap();
    const state = this.data.naviState;

    if (state === 'cruise') {
      autoNavi.stop();
      this.setNaviState('zoom');
      this.setData({ skew: 0 });
      this.applyNaviBottom();
      wx.nextTick(() => {
        autoNavi.start({
          mapId: 'routeMap',
          page: this,
          follow: false,
          onRotate: (r) => this.setData({ rotate: r }),
          onDirection: (d) => this.onDirection(d)
        });
      });
      return;
    }

    if (state === 'zoom') {
      this.stopNavi();
      return;
    }

    try {
      await location.refresh();
    } catch (e) {
      wx.showToast({ title: '定位失败，无法开启自动导航', icon: 'none' });
      return;
    }

    // 巡航期间不再做整条路线的视野收敛，否则会把视野强行拉回路线、和跟随定位打架
    this.setNaviState('cruise');
    this.setData({
      scale: config.autoNavi.scale,
      skew: config.autoNavi.skew
    });
    this.applyNaviBottom();

    autoNavi.start({
      mapId: 'routeMap',
      page: this,
      onRotate: (r) => this.setData({ rotate: r }),
      onDirection: (d) => this.onDirection(d)
    });
  },

  /** 复位到路线总览：停掉定时器与指南针，恢复默认视野 */
  stopNavi() {
    if (this.data.naviState === 'off') return;
    autoNavi.stop();
    this.setNaviState('off');
    this.setData({ skew: 0, rotate: 0, compassReady: false, scale: 12 });
    this.applyPlan(this.data.planIndex); // 把视野还给整条路线
    this.applyNaviBottom();
  },

  /** 自动导航按钮随抽屉状态避让：巡航贴底，展开抬到抽屉上方，收起露在抽屉之上 */
  applyNaviBottom() {
    let bottom;
    if (this.data.naviState === 'cruise') bottom = '60rpx';
    else if (this.data.expanded) bottom = 'calc(74vh + env(safe-area-inset-bottom))';
    else bottom = '270rpx';
    this.setData({ naviBottom: bottom });
  },

  async load(mode, origin, destination) {
    wx.showLoading({ title: '规划中', mask: true });
    try {
      let city = '';
      if (mode === 'transit') {
        try {
          const info = await place.regeo(origin.longitude, origin.latitude);
          city = info.city || '';
        } catch (e) {
          city = '';
        }
      }

      const result = await route.plan(mode, origin, destination, { city: city });
      if (!result.plans.length) throw new Error('没有查询到路线');

      this._result = result;
      this.setData({
        plans: result.plans,
        markers: result.markers,
        polyline: result.polyline
      });
      this.applyPlan(0);
    } catch (e) {
      wx.showToast({ title: e.message || '路线规划失败', icon: 'none', duration: 2000 });
      setTimeout(() => wx.navigateBack(), 1800);
    } finally {
      wx.hideLoading();
    }
  },

  /** 切换方案：只改 polyline / 视野 / 当前方案 */
  applyPlan(index) {
    const plan = this.data.plans[index];
    if (!plan) return;
    const origin = this._origin;
    const dest = this._destination;

    const points = geo.cleanPoints(plan.points);
    this.setData({
      planIndex: index,
      plan: plan,
      polyline: route.polylineOf(points, this.data.mode)
    });

    // 点串不够就用起终点兜底；收敛视野放在下一个渲染周期，确保地图已经就绪
    wx.nextTick(() => {
      this.fitRoute(points.length >= 2 ? points : [origin, dest]);
    });
  },

  /**
   * 把整条路线纳入视野。
   * 不用 <map include-points> 属性绑定：空数组 / 脏点会让微信地图组件在
   * fitBounds 里抛 "Cannot read properties of undefined (reading 'lat')"。
   * 改成拿到合法点后再命令式调用，且巡航期间不调用。
   */
  fitRoute(points) {
    if (this.data.naviState === 'cruise') return;
    const list = geo.cleanPoints(points);
    if (list.length < 2) return;
    if (!this._mapCtx) this._mapCtx = wx.createMapContext('routeMap', this);
    try {
      this._mapCtx.includePoints({ points: list, padding: [60, 60, 60, 60] });
    } catch (e) {
      /* 视野收敛失败不影响路线展示 */
    }
  },

  pickPlan(e) {
    const index = parseInt(e.currentTarget.dataset.index, 10);
    if (index === this.data.planIndex) return;
    this.applyPlan(index);
  },

  /** 展开 / 收起路线详情（抽屉上移 / 缩回，地图随之变小 / 变大） */
  toggleExpand() {
    this.setData({ expanded: !this.data.expanded });
    this.applyNaviBottom();
  },

  /* ---------------- 图层 / 缩放（与首页一致） ---------------- */

  /** 网络图标加载失败 -> 换成本地同名图标 */
  onIconError(e) {
    const key = e.currentTarget.dataset.key;
    const local = e.currentTarget.dataset.local;
    if (!key || !local || this.data.icons[key] === local) return;
    this.setData({ ['icons.' + key]: local });
  },

  /** 卫星地图 / 实时路况切换：非会员需先看激励广告 */
  onLayerTap(e) {
    const key = e.currentTarget.dataset.key;
    const labels = {
      satellite: '卫星地图（切换电子地图）',
      traffic: '实时路况'
    };
    const apply = () => this.setData({ [key]: !this.data[key] });

    if (key === 'satellite' || key === 'traffic') {
      ad.openRewardFeature(key, labels[key] || '该功能', apply);
      return;
    }
    apply();
  },

  /** 缩放 */
  zoom(e) {
    const step = parseInt(e.currentTarget.dataset.step, 10);
    let next = this.data.scale + step;
    next = Math.min(config.map.scaleMax, Math.max(config.map.scaleMin, next));
    this.setData({ scale: next });
  },

  /* ---------------- 分享 ---------------- */
  onShareAppMessage() {
    return share.appMessage({ scene: '路线规划' });
  },

  onShareTimeline() {
    return share.timeline({ scene: '路线规划' });
  }
});
