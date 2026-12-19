const config = require('../../config/index');
const user = require('../../services/user');
const store = require('../../utils/store');
const vip = require('../../utils/vip');
const ad = require('../../utils/ad');

function pad(n) {
  return n < 10 ? '0' + n : '' + n;
}

function fmtExpire(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

const VIP_LABELS = { week: '周卡', month: '月卡', year: '年卡' };

Page({
  data: {
    profile: { avatarUrl: '', nickName: '' },
    guessList: config.guessList,
    promoApps: config.promoApps,
    promoGames: config.promoGames,
    moreList: config.moreList,
    auth: { list: [], locationGranted: false },
    cacheText: '',
    version: '1.0.0',
    // 会员中心
    vipActive: false,
    vipType: '',
    vipLabel: '免费版',
    expireText: '',
    vipPlans: config.vip.plans,
    vipPerks: config.vip.perks,
    buying: '',
    nativeAd1: config.ads.nativeIds[0],
    nativeAd3: config.ads.nativeIds[1],
    // 原生广告是否展示：会员有效期内隐藏
    nativeAdVisible: true
  },

  onLoad() {
    this.setData({ profile: user.getProfile(), version: this.readVersion() });
    this.refreshVip();
  },

  onShow() {
    ad.touchPage();
    this.setData({ profile: user.getProfile() });
    this.refreshVip();
    this.refreshAuth();
    this.refreshCache();
    vip.sync().then(() => this.refreshVip()).catch(() => {});
  },

  onUnload() {
    this._pollDead = true;
    if (this._pollTimer) {
      clearTimeout(this._pollTimer);
      this._pollTimer = null;
    }
  },

  refreshVip() {
    const st = vip.getState();
    const active = st.active && st.expireTime > Date.now();
    this.setData({
      vipActive: active,
      vipType: st.vipType,
      vipLabel: active ? (VIP_LABELS[st.vipType] || '会员') : '免费版',
      expireText: active ? fmtExpire(st.expireTime) : '',
      nativeAdVisible: ad.nativeVisible()
    });
  },

  readVersion() {
    try {
      const info = wx.getAccountInfoSync && wx.getAccountInfoSync();
      const v = info && info.miniProgram && info.miniProgram.version;
      return v || (info && info.miniProgram && info.miniProgram.envVersion) || '1.0.0';
    } catch (e) {
      return '1.0.0';
    }
  },

  async refreshAuth() {
    const auth = await user.getAuthState();
    this.setData({ auth: auth });
  },

  refreshCache() {
    let size = 0;
    try {
      const info = wx.getStorageInfoSync();
      size = (info && info.currentSize) || 0;
    } catch (e) {
      size = 0;
    }
    this.setData({ cacheText: size > 1024 ? (size / 1024).toFixed(1) + ' MB' : size + ' KB' });
  },

  /* ---------------- 头像与昵称 ---------------- */

  /** 头像：chooseAvatar 拿到的是临时文件，转持久文件后写入本地资料 */
  onChooseAvatar(e) {
    const temp = e.detail && e.detail.avatarUrl;
    if (!temp) return;
    const apply = (url) => this.setData({ profile: user.saveProfile({ avatarUrl: url }) });
    try {
      wx.getFileSystemManager().saveFile({
        tempFilePath: temp,
        success: (res) => apply(res.savedFilePath),
        fail: () => apply(temp)
      });
    } catch (err) {
      apply(temp);
    }
  },

  onNickNameInput(e) {
    this._nickName = e.detail.value;
  },

  /** 昵称：blur 时直接写入本地资料 */
  onNickNameBlur(e) {
    const name = (e.detail.value || this._nickName || '').trim();
    if (!name) return;
    this._nickName = '';
    this.setData({ profile: user.saveProfile({ nickName: name }) });
  },

  /* ---------------- 会员：微信虚拟支付道具直购 ---------------- */

  doBuy(e) {
    const product = e.currentTarget.dataset.type;
    if (this.data.buying || !product) return;
    if (!wx.canIUse('requestVirtualPayment')) {
      wx.showToast({ title: '当前微信版本过低，请升级后再试', icon: 'none' });
      return;
    }
    this.setData({ buying: product });
    wx.showLoading({ title: '创建订单', mask: true });

    vip.buy(product).then(res => {
      wx.hideLoading();
      const d = res.data || {};
      this._pendingOrderNo = d.outTradeNo || '';
      wx.requestVirtualPayment({
        signData: d.signData,
        paySig: d.paySig,
        signature: d.signature,
        mode: d.mode,
        success: () => {
          wx.showToast({ title: '支付成功，会员开通中', icon: 'success' });
          // 发货以微信推送为准；主动查单兜底，再轮询确认
          if (this._pendingOrderNo) vip.queryOrder(this._pendingOrderNo).catch(() => {});
          this._pollVip(0);
        },
        fail: err => {
          if (!err || err.errCode !== -2) wx.showToast({ title: '支付未完成', icon: 'none' });
        },
        complete: () => this.setData({ buying: '' })
      });
    }).catch(err => {
      wx.hideLoading();
      wx.showToast({ title: (err && err.msg) || '下单失败，请稍后再试', icon: 'none' });
      this.setData({ buying: '' });
    });
  },

  _pollVip(n) {
    if (this._pollDead) return;
    if (n >= 10) {
      this.refreshVip();
      return;
    }
    this._pollTimer = setTimeout(() => {
      this._pollTimer = null;
      if (this._pollDead) return;
      vip.sync(true).then(() => {
        if (this._pollDead) return;
        this.refreshVip();
        if (!vip.isActive()) this._pollVip(n + 1);
      });
    }, 2000);
  },

  /* ---------------- 猜你喜欢 ---------------- */

  onGuessTap(e) {
    const item = this.data.guessList[parseInt(e.currentTarget.dataset.index, 10)];
    if (!item) return;

    if (item.action === 'route') {
      wx.switchTab({ url: '/pages/route/index' });
      return;
    }
    if (item.action === 'weather') {
      wx.switchTab({ url: '/pages/weather/index' });
      return;
    }
    if (item.action === 'nearby' && item.keyword) {
      try {
        wx.setStorageSync('pending_keyword', item.keyword);
      } catch (err) {
        /* 忽略 */
      }
      wx.switchTab({ url: '/pages/nearby/index' });
    }
  },

  /* ---------------- 推广：跳转其它小程序 ---------------- */

  openMiniProgram(e) {
    const ds = e.currentTarget.dataset || {};
    const list = ds.list === 'game' ? this.data.promoGames : this.data.promoApps;
    const item = list && list[parseInt(ds.index, 10)];
    if (!item || !item.appid) return;

    if (!wx.navigateToMiniProgram) {
      wx.showToast({ title: '当前版本不支持跳转', icon: 'none' });
      return;
    }
    if (item.appid.indexOf('wx') !== 0) {
      wx.showToast({ title: '请在 config/index.js 配置真实 appid', icon: 'none' });
      return;
    }

    user.logPermission('跳转小程序', item.name + '（' + item.appid + '）');

    wx.navigateToMiniProgram({
      appId: item.appid,          // 参数名修正为官方写法
  path: item.path || '',
  envVersion: 'release',
  fail(err) {
    const msg = (err && err.errMsg) || '';
    console.warn('[openMiniProgram] fail', item.appid, msg); // 打印真实错误码/原因
    if (msg.indexOf('cancel') !== -1) return;                // 用户点取消不弹失败提示
    wx.showToast({ title: '打开失败，请稍后重试', icon: 'none' });
      }
    });
  },

  /* ---------------- 更多 ---------------- */

  onMoreTap(e) {
    const key = e.currentTarget.dataset.key;
    const map = {
      about: { title: '关于我们', content: '白天地图小程序 · 提供地图浏览、路线规划、周边搜索与天气查询。开源代码：gitee.com/bugds/wxmap' },
      agreement: { title: '服务协议', content: '本小程序仅用于位置与出行信息展示，路线与天气数据由高德开放平台提供，地图底图由腾讯位置服务提供。' },
      privacy: { title: '隐私政策', content: '头像与昵称仅保存在本机；位置信息仅用于定位、路线规划与当地天气查询，不会上传服务器。' },
      datasource: { title: '数据来源', content: '高德开放平台（路线规划 / 周边搜索 / 天气）\n腾讯位置服务（个性化地图底图）' }
    };
    const hit = map[key];
    if (!hit) return;
    wx.showModal({ title: hit.title, content: hit.content, showCancel: false });
  },

  onContact() {
    user.logPermission('联系客服', '打开微信客服会话');
  },

  /* ---------------- 设置 ---------------- */

  openAuthSetting() {
    user.logPermission('打开授权设置', 'wx.openSetting');
    if (!wx.openSetting) return;
    wx.openSetting({
      success: () => this.refreshAuth()
    });
  },

  async requestLocation() {
    if (this.data.auth.locationGranted) {
      wx.showModal({
        title: '位置信息',
        content: '已授权获取地理位置。如需关闭，请点击「授权设置」。',
        showCancel: false
      });
      return;
    }
    try {
      await user.authorizeLocation();
      wx.showToast({ title: '已授权', icon: 'success' });
    } catch (e) {
      wx.showModal({
        title: '需要位置授权',
        content: '用于展示您的位置、规划路线和查询当地天气。请在授权设置里开启「地理位置」。',
        confirmText: '去设置',
        success: (res) => {
          if (res.confirm) this.openAuthSetting();
        }
      });
    } finally {
      user.logPermission('申请位置授权', 'scope.userLocation');
      this.refreshAuth();
    }
  },

  showCollectedInfo() {
    const granted = this.data.auth.list.filter((it) => it.granted).map((it) => it.name);
    const profile = user.getProfile();
    const lines = [];
    lines.push('• 地理位置：' + (this.data.auth.locationGranted ? '已获取（用于定位、路线、天气）' : '未授权'));
    lines.push('• 头像：' + (profile.avatarUrl ? '已设置（仅存本机）' : '未设置'));
    lines.push('• 昵称：' + (profile.nickName ? '已设置（仅存本机）' : '未设置'));
    lines.push('• 本地记录：路线历史、搜索历史、常用地址');
    lines.push('');
    lines.push('本小程序不采集通讯录、相册、通话记录等个人信息；会员状态与订单信息保存在服务器。');

    user.logPermission('查看已获取信息', granted.join('、') || '无');
    wx.showModal({ title: '小程序已获取的信息', content: lines.join('\n'), showCancel: false });
  },

  showPermissionLog() {
    const list = user.getPermissionLog();
    const content = list.length
      ? list.map((it) => '• ' + it.time + '  ' + it.name + (it.detail ? '（' + it.detail + '）' : '')).join('\n')
      : '暂无记录。你在「授权设置」「位置授权」「分享」「跳转小程序」等操作后，会在这里留下记录。';

    wx.showModal({
      title: '个人信息与权限使用记录',
      content: content,
      confirmText: '去微信设置',
      cancelText: '关闭',
      success: (res) => {
        if (res.confirm) this.openAuthSetting();
      }
    });
  },

  /* ---------------- 分享 / 缓存 / 版本 ---------------- */

  clearCache() {
    wx.showModal({
      title: '清除缓存',
      content: '将清空搜索历史、路线历史与本地缓存文件，头像昵称和常用地址会保留。',
      success: (res) => {
        if (!res.confirm) return;
        // 先取出要保留的数据，再清空
        const profile = user.getProfile();
        const common = store.getCommonPlace();
        const log = user.getPermissionLog();

        try {
          wx.clearStorageSync();
        } catch (e) {
          /* 忽略 */
        }
        store.set(config.storage.profile, profile);
        store.set(config.storage.commonPlace, common);
        store.set(config.storage.permissionLog, log);

        // 清理头像一类的本地缓存文件
        try {
          const fs = wx.getFileSystemManager && wx.getFileSystemManager();
          if (fs && fs.getSavedFileList) {
            fs.getSavedFileList({
              success(list) {
                (list.fileList || []).forEach((f) => {
                  if (f.filePath === profile.avatarUrl) return;
                  fs.removeSavedFile({ filePath: f.filePath, fail() {} });
                });
              }
            });
          }
        } catch (e) {
          /* 忽略 */
        }

        user.logPermission('清除缓存', '本地历史与缓存文件');
        this.refreshCache();
        wx.showToast({ title: '已清除', icon: 'success' });
      }
    });
  },

  checkUpdate() {
    if (!wx.getUpdateManager) {
      wx.showToast({ title: '当前版本已是最新', icon: 'none' });
      return;
    }
    const manager = wx.getUpdateManager();
    manager.onCheckForUpdate((res) => {
      if (!res.hasUpdate) wx.showToast({ title: '当前版本已是最新', icon: 'none' });
    });
    manager.onUpdateReady(() => {
      wx.showModal({
        title: '更新提示',
        content: '新版本已就绪，是否重启应用？',
        success: (r) => {
          if (r.confirm) manager.applyUpdate();
        }
      });
    });
    manager.onUpdateFailed(() => {
      wx.showToast({ title: '更新失败，请稍后重试', icon: 'none' });
    });
    user.logPermission('检查版本更新', '当前 ' + this.data.version);
  },

  onShareAppMessage() {
    return {
      title: '白天地图 · 路线规划、周边搜索与天气',
      path: '/pages/map/index'
    };
  },

  onShareTimeline() {
    return { title: '白天地图 · 路线规划、周边搜索与天气' };
  }
});
