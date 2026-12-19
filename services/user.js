const config = require('../config/index');
const store = require('../utils/store');

/**
 * 用户资料与权限记录。
 *
 * 头像/昵称：微信已回收 wx.getUserProfile，现在只能靠
 *   <button open-type="chooseAvatar"> + <input type="nickname">
 * 由用户主动选择/填写，这里只负责落地到本地存储。
 */

function nowText() {
  const d = new Date();
  const p = (n) => (n < 10 ? '0' + n : '' + n);
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

function getProfile() {
  const p = store.get(config.storage.profile, null);
  return p && typeof p === 'object' ? p : { avatarUrl: '', nickName: '' };
}

function saveProfile(patch) {
  const next = Object.assign(getProfile(), patch);
  store.set(config.storage.profile, next);
  return next;
}

/** 权限使用记录：本地留痕，最多保留最近 N 条 */
function getPermissionLog() {
  const list = store.get(config.storage.permissionLog, []);
  return Array.isArray(list) ? list : [];
}

function logPermission(name, detail) {
  const list = getPermissionLog();
  list.unshift({ name: name, detail: detail || '', time: nowText() });
  store.set(config.storage.permissionLog, list.slice(0, config.permissionLogSize));
  return list.slice(0, config.permissionLogSize);
}

/**
 * 读取当前授权状态。
 * 返回 { list: [{ key, name, granted }], locationGranted }
 */
function getAuthState() {
  return new Promise((resolve) => {
    const fallback = {
      list: [
        { key: 'scope.userLocation', name: '地理位置', granted: false },
        { key: 'scope.userLocationBackground', name: '后台定位', granted: false },
        { key: 'scope.writePhotosAlbum', name: '保存到相册', granted: false },
        { key: 'scope.camera', name: '摄像头', granted: false }
      ],
      locationGranted: false
    };
    if (!wx.getSetting) return resolve(fallback);

    wx.getSetting({
      success(res) {
        const auth = (res && res.authSetting) || {};
        const list = fallback.list.map((it) => Object.assign({}, it, {
          granted: auth[it.key] === true,
          unknown: auth[it.key] === undefined
        }));
        resolve({ list: list, locationGranted: auth['scope.userLocation'] === true });
      },
      fail() {
        resolve(fallback);
      }
    });
  });
}

/** 主动申请位置授权 */
function authorizeLocation() {
  return new Promise((resolve, reject) => {
    if (!wx.authorize) return reject(new Error('当前版本不支持'));
    wx.authorize({
      scope: 'scope.userLocation',
      success: () => resolve(true),
      fail: (err) => reject(new Error(err.errMsg || '授权失败'))
    });
  });
}

module.exports = {
  getProfile: getProfile,
  saveProfile: saveProfile,
  getPermissionLog: getPermissionLog,
  logPermission: logPermission,
  getAuthState: getAuthState,
  authorizeLocation: authorizeLocation,
  nowText: nowText
};
