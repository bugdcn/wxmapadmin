const config = require('../../config/index');
const location = require('../../services/location');
const store = require('../../utils/store');
const place = require('../../services/place');
const geo = require('../../utils/geo');
const autoNavi = require('../../utils/auto-navi');
const vip = require('../../utils/vip');
const ad = require('../../utils/ad');
const share = require('../../utils/share');

let mapCtx = null;

Page({
  data: {
    subkey: config.tencent.subkey,
    latitude: config.map.latitude,
    longitude: config.map.longitude,
    scale: config.map.scale,
    skew: 0,
    rotate: 0,
    // 自动导航三态：off 正常 / cruise 巡航跟随 / zoom 放大到最大
    naviState: 'off',
    naviText: '自动导航',
    compassReady: false,
    naviHeading: '',
    traffic: false,
    satellite: false,
    // 选点卡片：默认 null（隐藏），点击地图某点后才出现
    picked: null,
    markers: [],
    // 悬浮图标默认走网络通用图标，加载失败再回退本地
    icons: {},
    vipActive: false
  },

  onLoad() {
    const icons = {};
    Object.keys(config.iconMap).forEach((k) => {
      icons[k] = config.iconCDN + '/' + config.iconMap[k] + '.png';
    });
    // 图层开关（路况 / 卫星）改为「关闭态 + 开启态」两张配套图标，
    // 统一走本地 assets/map/icons（见 assets 目录），两态风格一致，也不依赖网络加载
    icons.traffic = '/assets/map/icons/traffic.png';
    icons.trafficActive = '/assets/map/icons/traffic-active.png';
    icons.satellite = '/assets/map/icons/satellite.png';
    icons.satelliteActive = '/assets/map/icons/satellite-active.png';
    this.setData({ icons: icons, vipActive: vip.isActive() });
    vip.sync().then(() => this.setData({ vipActive: vip.isActive() })).catch(() => {});
  },

  onShow() {
    ad.touchPage();
    this.setData({ vipActive: vip.isActive() });
  },

  onReady() {
    mapCtx = wx.createMapContext('mainMap', this);
    // 注意：这里绝对不能调 locate()。wx.getLocation 属于隐私接口，微信隐私组件（SCL）
    // 要求「先有用户点击」才能初始化，onReady 里直接定位会抛
    // invalid init scl: init before tap，所以启动阶段只用本地缓存恢复视野。
    this.restoreView();
  },

  /** 启动时静默恢复视野：只读本地缓存的最近坐标，不触发任何隐私接口 */
  restoreView() {
    const last = store.getLastLocation();
    if (!last || !last.longitude || !last.latitude) return;
    this.setData({ longitude: last.longitude, latitude: last.latitude });
  },

  /** 网络图标加载失败（无网 / 域名未配）-> 换成本地同名图标，避免空白 */
  onIconError(e) {
    const key = e.currentTarget.dataset.key;
    const local = e.currentTarget.dataset.local;
    if (!key || !local || this.data.icons[key] === local) return;
    this.setData({ ['icons.' + key]: local });
  },

  /** 页面任意一次点击：用于延后「隐私接口」调用，避开 SCL init before tap */
  onPageTap() {
    const app = getApp();
    if (app && app.afterUserTap) app.afterUserTap();
  },

  onHide() {
    this.stopNavi();
  },

  onUnload() {
    autoNavi.stop();
  },

  /** 定位到当前位置（只移动视野，不再自动弹出选点卡片）。只允许由用户点击「定位」按钮触发 */
  async locate() {
    location.markUserTap();
    try {
      const loc = await location.get();
      this.setData({ longitude: loc.longitude, latitude: loc.latitude, scale: 16 });
      if (mapCtx) mapCtx.moveToLocation({ longitude: loc.longitude, latitude: loc.latitude });
    } catch (e) {
      wx.showToast({ title: '定位失败，可手动授权后重试', icon: 'none' });
    }
  },

  /** 图层开关（卫星 / 路况需会员或看完激励广告） */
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

  /**
   * 点击地图选点：
   *  - 首次点击某个位置 -> 弹出「到这去 / 看周边」卡片并打点
   *  - 再次点击同一位置（约 20 像素内）-> 卡片消失
   *  - 点击其它位置 -> 卡片移动到新位置
   */
  async onMapTap(e) {
    this.onPageTap(); // map 是原生组件，点击不会冒泡到父 view，手动补一次
    if (this.data.naviState !== 'off') return; // 自动导航状态下不响应选点

    const latitude = e.detail ? e.detail.latitude : null;
    const longitude = e.detail ? e.detail.longitude : null;
    // map 的 bindtap 从基础库 2.9.0 起才返回经纬度，低版本拿不到就不处理
    if (latitude === null || longitude === null || isNaN(latitude) || isNaN(longitude)) {
      wx.showToast({ title: '微信版本过低，无法选点', icon: 'none' });
      return;
    }

    const picked = this.data.picked;
    if (picked && geo.distanceOf(picked, { latitude: latitude, longitude: longitude }) <= geo.samePointThreshold(latitude, this.data.scale)) {
      // 同一个位置再点一次 -> 收起
      this.setData({ picked: null, markers: [] });
      return;
    }

    this.setData({
      picked: { latitude: latitude, longitude: longitude, address: '解析中…', name: '' },
      markers: [{
        id: 1,
        latitude: latitude,
        longitude: longitude,
        iconPath: '/assets/route/destination.png',
        width: 32,
        height: 32,
        anchor: { x: 0.5, y: 1 }
      }]
    });

    try {
      const info = await place.regeo(longitude, latitude);
      // 异步回来时用户可能已经取消或换了点，只更新仍匹配的那个点
      const cur = this.data.picked;
      if (cur && cur.latitude === latitude && cur.longitude === longitude) {
        this.setData({
          'picked.address': info.address || '未知位置',
          'picked.name': info.name || ''
        });
      }
    } catch (err) {
      const cur = this.data.picked;
      if (cur && cur.latitude === latitude && cur.longitude === longitude) {
        this.setData({ 'picked.address': '未知位置' });
      }
    }
  },

  /* ---------------- 自动导航（三态） ---------------- */

  setNaviState(state) {
    const text = state === 'cruise' ? '退出巡航' : state === 'zoom' ? '恢复视野' : '自动导航';
    this.setData({ naviState: state, naviText: text });
  },

  /** 指南针回调：指针随地图旋转指向正北，文字显示当前朝向 */
  onDirection(direction) {
    this.setData({
      compassReady: true,
      naviHeading: autoNavi.headingText(direction) + ' ' + Math.round(direction) + '°'
    });
  },

  /** 开指南针但不跟随定位（「放大到最大」状态用） */
  startCompass(mapId) {
    wx.nextTick(() => {
      autoNavi.start({
        mapId: mapId,
        page: this,
        follow: false,
        onRotate: (r) => this.setData({ rotate: r }),
        onDirection: (d) => this.onDirection(d)
      });
    });
  },

  /**
   * 点一次前进一格：
   *   off    正常视野
   *   cruise 放大到最大 + 跟随定位 + 方向箭头
   *   zoom   保持放大到最大、不再跟随（退出巡航不会直接变回正常状态）
   */
  async toggleAuto() {
    location.markUserTap();
    const state = this.data.naviState;

    // cruise -> zoom：退出跟随，但保持放大到最大的状态
    if (state === 'cruise') {
      autoNavi.stop();
      this.setNaviState('zoom');
      this.setData({ skew: 0 });
      wx.showTabBar({ animation: true });
      this.startCompass('mainMap');
      return;
    }

    // zoom -> off：恢复正常视野
    if (state === 'zoom') {
      this.stopNavi();
      return;
    }

    try {
      // 先确认能拿到定位，拿不到就不进入巡航
      await location.refresh();
    } catch (e) {
      wx.showToast({ title: '定位失败，无法开启自动导航', icon: 'none' });
      return;
    }

    wx.hideTabBar({ animation: true });
    this.setNaviState('cruise');
    this.setData({
      picked: null,
      markers: [],
      scale: config.autoNavi.scale,
      skew: config.autoNavi.skew
    });

    autoNavi.start({
      mapId: 'mainMap',
      page: this,
      onRotate: (r) => this.setData({ rotate: r }),
      onDirection: (d) => this.onDirection(d)
    });
  },

  /** 离开页面 / 主动复位：停掉定时器和指南针，回到正常视野 */
  stopNavi() {
    if (this.data.naviState === 'off') return;
    autoNavi.stop();
    this.setNaviState('off');
    this.setData({
      scale: config.map.scale,
      skew: 0,
      rotate: 0,
      compassReady: false
    });
    wx.showTabBar({ animation: true });
  },

  goSearch() {
    wx.switchTab({ url: '/pages/nearby/index' });
  },

  /** 以选中的点为终点进入导航 */
  goRoute() {
    const p = this.data.picked;
    if (!p) return;
    const end = {
      name: p.name || p.address || '地图选点',
      address: p.address,
      longitude: p.longitude,
      latitude: p.latitude
    };
    wx.setStorageSync('pending_end', end);
    wx.switchTab({ url: '/pages/route/index' });
  },

  /** 查看选中点周边 */
  goNearby() {
    const p = this.data.picked;
    if (!p) return;
    wx.setStorageSync('pending_nearby', {
      longitude: p.longitude,
      latitude: p.latitude,
      name: p.name
    });
    wx.switchTab({ url: '/pages/nearby/index' });
  },

  /* ---------------- 分享 ---------------- */
  onShareAppMessage() {
    return share.appMessage({ scene: '白天地图' });
  },

  onShareTimeline() {
    return share.timeline({ scene: '白天地图' });
  }
});
