const config = require('../../config/index');
const location = require('../../services/location');
const place = require('../../services/place');
const store = require('../../utils/store');
const geo = require('../../utils/geo');
const autoNavi = require('../../utils/auto-navi');
const ad = require('../../utils/ad');
const share = require('../../utils/share');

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
    subkey: config.tencent.subkey,
    // 宫格只放前 8 个，其余走「更多」
    categories: config.categories.slice(0, 8),
    moreCategories: config.moreCategories,
    hotKeywords: config.hotKeywords,
    keyword: '',
    sort: 'weight',
    view: 'list',
    moreVisible: false,
    pois: [],
    markers: [],
    total: 0,
    latitude: config.map.latitude,
    longitude: config.map.longitude,
    scale: 15,
    skew: 0,
    rotate: 0,
    // 自动导航三态：off 正常 / cruise 巡航跟随 / zoom 放大到最大
    naviState: 'off',
    naviText: '自动导航',
    compassReady: false,
    naviHeading: '',
    centerName: '',
    history: [],
    loading: false,
    needLocate: false,
    mapFullHeight: '600px',
    nativeAd1: config.ads.nativeIds[0],
    nativeAd2: config.ads.nativeIds[1],
    // 原生广告是否展示：会员有效期内隐藏
    nativeAdVisible: true
  },

  onLoad() {
    const sys = wx.getSystemInfoSync ? wx.getSystemInfoSync() : null;
    if (sys && sys.windowHeight) this.setData({ mapFullHeight: sys.windowHeight + 'px' });
    this.setData({ history: store.getNearbyHistory() });
    this.prepareCenter();
  },

  onShow() {
    ad.touchPage();
    this.setData({ nativeAdVisible: ad.nativeVisible() });
    // 地图页「看周边」
    let near = null;
    try {
      near = wx.getStorageSync('pending_nearby');
      if (near) wx.removeStorageSync('pending_nearby');
    } catch (e) {
      near = null;
    }
    if (near && near.longitude) {
      this._center = near;
      this.setData({ latitude: near.latitude, longitude: near.longitude });
      if (near.name) this.setData({ centerName: near.name });
    }

    // 「我的」页猜你喜欢带过来的关键词
    const keyword = readPending('pending_keyword');
    if (keyword) {
      this.setData({ keyword: keyword });
      this.doSearch();
    }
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
   *   off    正常
   *   cruise 放大到最大 + 跟随定位（地图视图全屏）
   *   zoom   保持放大到最大、不再跟随（退出巡航不会直接变回正常）
   */
  async toggleAuto() {
    location.markUserTap();
    const state = this.data.naviState;

    if (state === 'cruise') {
      autoNavi.stop();
      this.setNaviState('zoom');
      this.setData({ skew: 0 });
      wx.showTabBar({ animation: true });
      wx.nextTick(() => {
        autoNavi.start({
          mapId: 'nearbyMap',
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

    // 没有关键词时地图视图不会渲染，先进搜索
    if (!(this.data.keyword || '').trim()) {
      wx.showToast({ title: '先搜索地点再开启巡航', icon: 'none' });
      return;
    }

    try {
      await location.refresh();
    } catch (e) {
      wx.showToast({ title: '定位失败，无法开启自动导航', icon: 'none' });
      return;
    }

    // 切到地图视图并隐藏 tabBar，让地图占满
    wx.hideTabBar({ animation: true });
    this.setNaviState('cruise');
    this.setData({
      view: 'map',
      scale: config.autoNavi.scale,
      skew: config.autoNavi.skew
    });

    // setData 是异步的，等 map 渲染出来再拿 context
    wx.nextTick(() => {
      autoNavi.start({
        mapId: 'nearbyMap',
        page: this,
        onRotate: (r) => this.setData({ rotate: r }),
        onDirection: (d) => this.onDirection(d)
      });
    });
  },

  /** 复位到正常状态：停掉定时器与指南针，恢复默认缩放和 tabBar */
  stopNavi() {
    if (this.data.naviState === 'off') return;
    autoNavi.stop();
    this.setNaviState('off');
    this.setData({ scale: 15, skew: 0, rotate: 0, compassReady: false });
    wx.showTabBar({ animation: true });
  },

  /** 确定搜索中心：只用缓存坐标（不调用 wx.getLocation），展示中心地址名 */
  async prepareCenter() {
    const cache = location.getCache();
    if (!cache) {
      // 无缓存不白屏：沿用默认地图中心，并提示可以点击「巡航」定位
      this.setData({ centerName: '', needLocate: true });
      return;
    }
    this.setData({ latitude: cache.latitude, longitude: cache.longitude, needLocate: false });
    try {
      const info = await place.regeo(cache.longitude, cache.latitude);
      this.setData({ centerName: info.name || info.address });
    } catch (e) {
      this.setData({ centerName: '' });
    }
  },

  async center() {
    if (this._center) return this._center;
    // 搜索中心只读缓存，拿不到就用当前地图中心，绝不触发隐私接口
    const cache = location.getCache();
    this._center = cache || { latitude: this.data.latitude, longitude: this.data.longitude };
    return this._center;
  },

  onInput(e) {
    this.setData({ keyword: e.detail.value });
  },

  clear() {
    this.setData({ keyword: '', pois: [], markers: [], total: 0 });
    this._page = 0;
  },

  setView(e) {
    const view = e.currentTarget.dataset.view;
    // 切回列表就退出自动导航
    if (view === 'list' && this.data.naviState !== 'off') this.stopNavi();
    this.setData({ view: view });
  },

  setSort(e) {
    const sort = e.currentTarget.dataset.sort;
    if (sort === this.data.sort) return;
    this.setData({ sort: sort });
    if (this.data.keyword) {
      this._page = 1;
      this.search(1);
    }
  },

  /* ---------------- 更多分类 ---------------- */

  openMore() {
    this.setData({ moreVisible: true });
  },

  closeMore() {
    this.setData({ moreVisible: false });
  },

  pickFromMore(e) {
    const keyword = e.currentTarget.dataset.keyword;
    this.setData({ keyword: keyword, moreVisible: false });
    this.doSearch();
  },

  /* ---------------- 搜索 ---------------- */

  pickCategory(e) {
    const keyword = e.currentTarget.dataset.keyword;
    this.setData({ keyword: keyword });
    this.doSearch();
  },

  pickHistory(e) {
    const keyword = e.currentTarget.dataset.keyword;
    this.setData({ keyword: keyword });
    this.doSearch();
  },

  clearHistory() {
    store.clearNearbyHistory();
    this.setData({ history: [] });
  },

  doSearch() {
    const keyword = (this.data.keyword || '').trim();
    if (!keyword) {
      wx.showToast({ title: '请输入关键词', icon: 'none' });
      return;
    }
    this.setData({ history: store.pushNearbyHistory(keyword) });
    this._page = 1;
    this.search(1);
  },

  loadMore() {
    if (this._loading || !this._page) return;
    if (this.data.pois.length >= this.data.total) return;
    this.search(this._page + 1);
  },

  async search(page) {
    const keyword = (this.data.keyword || '').trim();
    if (!keyword) return;

    this._loading = true;
    this.setData({ loading: true });
    try {
      const loc = await this.center();
      const res = await place.around(loc.longitude, loc.latitude, keyword, page, {
        sort: this.data.sort
      });
      this._page = page;

      const list = res.list.map((p) => Object.assign({}, p, { distanceText: geo.formatDistance(p.distance) }));
      const pois = page === 1 ? list : this.data.pois.concat(list);

      this.setData({
        pois: pois,
        total: res.total,
        latitude: loc.latitude,
        longitude: loc.longitude,
        markers: pois.map((p, i) => ({
          id: i,
          latitude: p.latitude,
          longitude: p.longitude,
          title: p.name,
          width: 28,
          height: 28
        }))
      });
    } catch (e) {
      if (page === 1) this.setData({ pois: [], markers: [], total: 0 });
      wx.showToast({ title: e.message || '搜索失败', icon: 'none' });
    } finally {
      this._loading = false;
      this.setData({ loading: false });
    }
  },

  /* ---------------- POI 操作 ---------------- */

  callPoi(e) {
    const poi = this.data.pois[parseInt(e.currentTarget.dataset.index, 10)];
    if (!poi || !poi.tel) return;
    wx.makePhoneCall({
      phoneNumber: poi.tel,
      fail() {}
    });
  },

  /** 打开商家详情页 */
  openPoi(e) {
    const poi = this.data.pois[parseInt(e.currentTarget.dataset.index, 10)];
    if (!poi) return;
    this.goPoiPage(poi, false);
  },

  /** 「到这去」：直接进详情页并自动算出四种出行方式 */
  goPoiRoute(e) {
    const poi = this.data.pois[parseInt(e.currentTarget.dataset.index, 10)];
    if (!poi) return;
    this.goPoiPage(poi, true);
  },

  goPoiPage(poi, withRoute) {
    // 列表搜索（extensions=all）已经带回了照片 / 电话 / 评分，
    // 直接传过去，详情页就不需要再打一次 place/detail，省额度也更快
    try {
      wx.setStorageSync('pending_poi', poi);
    } catch (err) {
      /* 忽略 */
    }

    const query =
      'id=' +
      encodeURIComponent(poi.id || '') +
      '&name=' +
      encodeURIComponent(poi.name || '') +
      '&addr=' +
      encodeURIComponent(poi.address || '') +
      '&tel=' +
      encodeURIComponent(poi.tel || '') +
      '&lng=' +
      poi.longitude +
      '&lat=' +
      poi.latitude +
      '&auto=' +
      (withRoute ? '1' : '0');
    wx.navigateTo({ url: '/pages/poi/index?' + query });
  },

  /* ---------------- 分享 ---------------- */
  onShareAppMessage() {
    return share.appMessage({ scene: '附近搜索' });
  },

  onShareTimeline() {
    return share.timeline({ scene: '附近搜索' });
  }
});
