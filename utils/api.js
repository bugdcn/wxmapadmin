// 统一 HTTP 请求封装：自动 wx.login 取 code，后端用它换取 openid / sessionKey
// 所有请求自动带 appid，后端据此选择对应小程序配置（多小程序共用一套后端）
const config = require('../config/index');

function request(path, data, options) {
  const opts = options || {};
  const withCode = opts.withCode !== false;
  const timeout = opts.timeout || config.api.timeout;

  return new Promise((resolve, reject) => {
    let done = false;
    let timer = null;
    const settle = (fn, v) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      fn(v);
    };

    timer = setTimeout(() => settle(reject, { msg: '网络超时，请稍后再试' }), timeout + 1000);

    const send = code => {
      // 服务器未配置伪静态，接口路径需要带 .php
      const fullPath = /\.php($|\?)/i.test(path) ? path : path + '.php';
      wx.request({
        url: config.api.baseUrl + fullPath,
        method: 'POST',
        data: Object.assign({}, data || {}, {
          appid: config.api.appid
        }, code ? { code } : {}),
        header: { 'content-type': 'application/json' },
        timeout,
        success: res => {
          const body = res.data;
          if (res.statusCode >= 200 && res.statusCode < 300 && body && body.code === 0) {
            settle(resolve, body);
            return;
          }
          const msg = (body && (body.msg || body.message)) || ('请求失败（' + res.statusCode + '）');
          settle(reject, { msg, raw: body });
        },
        fail: () => settle(reject, { msg: '网络异常，请稍后再试' })
      });
    };

    if (!withCode) { send(''); return; }
    wx.login({
      success: res => {
        if (res && res.code) send(res.code);
        else settle(reject, { msg: '微信登录失败，请重试' });
      },
      fail: () => settle(reject, { msg: '微信登录失败，请重试' })
    });
  });
}

module.exports = { request };
