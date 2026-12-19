const config = require('../../config/index');
const place = require('../../services/place');
const route = require('../../services/route');
const location = require('../../services/location');
const geo = require('../../utils/geo');
const ad = require('../../utils/ad');
const share = require('../../utils/share');

Page({
  data: {
    subkey: config.tencent.subkey,
    id: '',
    name: '',
    address: '',
    tel: '',
    category: '',
    photos: [],   // [{ url, ok }]
    photoOk: true,
    rating: '',
    cost: '',
    openTime: '',
    distanceText: '',
    latitude: config.map.latitude,
    longitude: config.map.longitude,
    markers: [],
    routesVisible: false,
    routesLoading: false,
    routesError: '',
    routes: [],
    nativeAd1: config.ads.nativeIds[0],
    // 原生广告是否展示：会员有效期内隐藏
    nativeAdVisible: true
  },

  onLoad(query) {
    const latitude = parseFloat(query.lat);
    const longitude = parseFloat(query.lng);

    this.setData({
      id: query.id || '',
      name: decodeURIComponent(query.name || ''),
      // URL 兜底：即使缓存丢失、详情接口又超额，地址电话也不会空
      address: decodeURIComponent(query.addr || ''),
      tel: decodeURIComponent(query.tel || '').split(';')[0].trim(),
      latitude: isNaN(latitude) ? config.map.latitude : latitude,
      longitude: isNaN(longitude) ? config.map.longitude : longitude
    });
    this.setMarkers();

    if (this.data.name) wx.setNavigationBarTitle({ title: this.data.name });

    // 列表页已经把照片/电话/评分带过来了，优先用缓存，不再打 place/detail
    if (!this.applyCached()) this.loadDetail();
    this.fillDistance();

    // 从列表「到这去」进来时，直接把四种出行方式算出来
    if (query.auto === '1') this.loadRoutes();
  },

  onShow() {
    ad.touchPage();
    this.setData({ nativeAdVisible: ad.nativeVisible() });
  },

  /* ---------------- 详情 ---------------- */

  /** 用列表页传过来的 POI 数据直接渲染（零请求） */
  applyCached() {
    let poi = null;
    try {
      poi = wx.getStorageSync('pending_poi');
      if (poi) wx.removeStorageSync('pending_poi');
    } catch (e) {
      poi = null;
    }
    if (!poi || !poi.name) return false;
    if (this.data.id && poi.id && poi.id !== this.data.id) return false;

    const latitude = parseFloat(poi.latitude);
    const longitude = parseFloat(poi.longitude);
    if (!isFinite(latitude) || !isFinite(longitude)) return false;

    this.setData({
      id: poi.id || this.data.id,
      name: poi.name,
      address: poi.address || '',
      tel: (poi.tel || '').split(';')[0].trim(),
      category: poi.category || '',
      photos: (poi.photos || []).map((u) => ({ url: u, ok: true })),
      photoOk: true,
      rating: poi.rating || '',
      cost: poi.cost || '',
      openTime: poi.openTime || '',
      latitude: latitude,
      longitude: longitude
    });
    this.setMarkers();
    wx.setNavigationBarTitle({ title: poi.name });
    return true;
  },

  /** 只有没有缓存数据（例如外部带 id 直接进）才请求详情 */
  async loadDetail() {
    if (!this.data.id) return;
    wx.showLoading({ title: '加载中', mask: true });
    try {
      const d = await place.detail(this.data.id);
      const latitude = d.latitude || this.data.latitude;
      const longitude = d.longitude || this.data.longitude;

      this.setData({
        name: d.name || this.data.name,
        address: d.address,
        tel: d.tel,
        category: d.category || d.type,
        photos: d.photos.map((u) => ({ url: u, ok: true })),
        photoOk: true,
        rating: d.rating,
        cost: d.cost,
        openTime: d.openTime,
        latitude: latitude,
        longitude: longitude
      });
      this.setMarkers();
      if (d.name) wx.setNavigationBarTitle({ title: d.name });
    } catch (e) {
      // 额度用完等失败不应把已有信息清掉，只在完全没有数据时提示
      if (!this.data.address && !this.data.photos.length) {
        wx.showToast({ title: e.message || '详情加载失败', icon: 'none' });
      }
    } finally {
      wx.hideLoading();
    }
  },

  setMarkers() {
    this.setData({
      markers: [{
        id: 1,
        latitude: this.data.latitude,
        longitude: this.data.longitude,
        iconPath: '/assets/route/destination.png',
        width: 32,
        height: 32,
        title: this.data.name || '目的地',
        anchor: { x: 0.5, y: 1 }
      }]
    });
  },

  /** 距当前位置多远（只读缓存坐标，不触发隐私接口） */
  async fillDistance() {
    const cache = location.getCache();
    if (!cache) return; // 没缓存先不显示距离，等用户点出行方式时再定位
    try {
      const meter = geo.distanceOf(
        { latitude: cache.latitude, longitude: cache.longitude },
        { latitude: this.data.latitude, longitude: this.data.longitude }
      );
      this.setData({ distanceText: geo.formatDistance(meter) });
    } catch (e) {
      /* 拿不到定位就不显示距离 */
    }
  },

  /* ---------------- 照片 ---------------- */

  previewPhoto(e) {
    const index = parseInt(e.currentTarget.dataset.index, 10);
    const urls = this.data.photos.filter((p) => p.ok).map((p) => p.url);
    if (!urls.length) return;
    const current = (this.data.photos[index] || {}).url || urls[0];
    wx.previewImage({ current: current, urls: urls });
  },

  /**
   * 单张图加载失败（域名未加到 downloadFile 白名单 / 404）时只把这张标记为失败并占位，
   * 不再从列表里剔除——否则整屏图片会一次性消失。
   */
  onPhotoError(e) {
    const index = parseInt(e.currentTarget.dataset.index, 10);
    if (isNaN(index) || !this.data.photos[index]) return;
    this.setData({
      ['photos[' + index + '].ok']: false,
      photoOk: this.data.photos.some((p, i) => (i === index ? false : p.ok))
    });
  },

  /* ---------------- 地址 / 电话 ---------------- */

  copyAddress() {
    const address = this.data.address;
    if (!address) {
      wx.showToast({ title: '暂无地址', icon: 'none' });
      return;
    }
    wx.setClipboardData({
      data: address,
      success() {
        wx.showToast({ title: '地址已复制', icon: 'none' });
      }
    });
  },

  callPhone() {
    const tel = this.data.tel;
    if (!tel) return;
    wx.makePhoneCall({ phoneNumber: tel, fail() {} });
  },

  /* ---------------- 四种出行方式 ---------------- */

  /** 用户点击出行方式：真实点击后才允许定位，再规划路线 */
  async onRoutesTap() {
    location.markUserTap();
    await this.loadRoutes(true);
  },

  async loadRoutes(fromTap) {
    if (this.data.routesLoading) return;
    this.setData({ routesVisible: true, routesLoading: true, routesError: '' });

    let origin;
    let loc = null;
    if (fromTap) {
      try {
        loc = await location.refresh();
      } catch (e) {
        loc = location.getCache();
      }
    } else {
      // 进页面自动规划：只读缓存，不调用 wx.getLocation（避免 SCL init before tap）
      loc = location.getCache();
    }
    if (!loc) {
      this.setData({ routesLoading: false, routesError: '未获取到当前位置，点击下方出行方式可定位后规划' });
      return;
    }
    origin = { name: '我的位置', longitude: loc.longitude, latitude: loc.latitude };

    const destination = {
      name: this.data.name,
      address: this.data.address,
      longitude: this.data.longitude,
      latitude: this.data.latitude
    };
    this._origin = origin;
    this._destination = destination;

    // 公交需要城市名，用起点的逆地理结果
    let city = '';
    try {
      const info = await place.regeo(origin.longitude, origin.latitude);
      city = info.city || '';
    } catch (e) {
      city = '';
    }

    const list = await Promise.all(
      config.modes.map(async (m) => {
        try {
          const r = await route.plan(m.key, origin, destination, { city: city });
          const first = r.plans[0] || {};
          return {
            key: m.key,
            name: m.name,
            ok: true,
            durationText: first.durationText || '',
            distanceText: first.distanceText || '',
            extraText: first.extraText || ''
          };
        } catch (e) {
          return { key: m.key, name: m.name, ok: false, error: e.message || '暂无方案' };
        }
      })
    );

    this.setData({ routes: list, routesLoading: false });
  },

  /** 点某一种出行方式 -> 进路线详情页看完整步骤 */
  openRoute(e) {
    const key = e.currentTarget.dataset.key;
    const hit = this.data.routes.filter((r) => r.key === key && r.ok)[0];
    if (!hit) {
      wx.showToast({ title: '该方式暂无方案', icon: 'none' });
      return;
    }
    const origin = this._origin;
    const destination = this._destination;
    if (!origin || !destination) return;

    const query =
      'mode=' +
      key +
      '&a=' +
      encodeURIComponent(JSON.stringify(origin)) +
      '&b=' +
      encodeURIComponent(JSON.stringify(destination));

    wx.navigateTo({ url: '/pages/route/result?' + query });
  },

  /* ---------------- 分享 ---------------- */
  onShareAppMessage() {
    return share.appMessage({
      name: () => this.data.name,
      path: () => {
        const d = this.data;
        return '/pages/poi/index?id=' + encodeURIComponent(d.id || '') +
          '&name=' + encodeURIComponent(d.name || '') +
          '&addr=' + encodeURIComponent(d.address || '') +
          '&tel=' + encodeURIComponent(d.tel || '') +
          '&lng=' + d.longitude + '&lat=' + d.latitude;
      }
    });
  },

  onShareTimeline() {
    return share.timeline({ name: () => this.data.name });
  }
});
