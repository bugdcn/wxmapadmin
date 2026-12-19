const config = require('../config/index');

/**
 * 高德常见 infocode -> 中文提示。
 * 直接把 USER_DAILY_QUERY_OVER_LIMIT 这类原始码弹给用户看没有意义。
 */
const INFO_TEXT = {
  '10001': 'key 不正确或已过期',
  '10002': '该 key 未开通此项服务',
  '10003': 'key 已被回收',
  '10009': 'key 与请求平台不匹配',
  '10012': '该 key 缺少权限或已欠费',
  // 实测：place/detail 超额返回的是 10044，不是文档里的 30001
  '10044': '今日该接口查询额度已用完',
  '20011': '查询参数不合法',
  '20012': '缺少必填参数',
  '30001': '今日查询额度已用完，请明天再试',
  '30002': '引擎返回数据异常，请稍后重试',
  '30003': '服务响应超时，请稍后重试',
  '30004': '请求过于频繁，请稍后再试',
  '30005': '并发请求数超限，请稍后再试'
};

function friendly(text, infocode) {
  const hit = INFO_TEXT[String(infocode)];
  if (hit) return hit;
  const raw = String(text || '');
  if (raw === 'USER_DAILY_QUERY_OVER_LIMIT') return INFO_TEXT['30001'];
  if (raw === 'USERKEY_PLAT_NOMATCH') return INFO_TEXT['10009'];
  return text || '请求失败';
}

/**
 * 统一的高德 WebService 请求封装。
 *
 * 关键点：本项目用的 key 是「微信小程序」平台类型，请求必须带上
 * s / platform / appname / sdkversion / logversion 这一组参数，
 * 否则高德会返回 USERKEY_PLAT_NOMATCH(10009)。
 */
function amap(path, params) {
  const data = Object.assign(
    { key: config.amap.key, output: 'JSON' },
    config.amap.platform,
    params || {}
  );

  return new Promise((resolve, reject) => {
    wx.request({
      url: config.amap.host + path,
      data: data,
      method: 'GET',
      success(res) {
        const body = res.data || {};
        // v3 接口用 status：'1' 成功，'0' 失败；inputtips / v4 骑行没有 status 字段
        if (body.status !== undefined && String(body.status) !== '1') {
          reject(new Error(friendly(body.info, body.infocode)));
          return;
        }
        if (body.errcode !== undefined && String(body.errcode) !== '0') {
          reject(new Error(friendly(body.errmsg, body.errcode)));
          return;
        }
        resolve(body);
      },
      fail(err) {
        reject(new Error(err.errMsg || '网络异常'));
      }
    });
  });
}

module.exports = { amap: amap };
