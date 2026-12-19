const config = require('../config/index');

/**
 * 自动导航（巡航模式）。
 *
 * 行为对齐微信地图的驾车巡航：
 *   1. 地图中心持续跟随当前定位点
 *   2. 中心点下移，前方道路看得更远（setCenterOffset）
 *   3. 跟随指南针旋转地图
 *   4. 保持屏幕常亮
 *
 * 页面侧只负责：切 scale/skew、切图标、隐藏/显示 tabBar。
 */

let mapCtx = null;
let running = false;
let timer = null;
let compassHandler = null;

/** 部分基础库没有 setCenterOffset / offCompassChange，全部做能力判断 */
function setOffset(ctx, offset) {
  if (!ctx || !ctx.setCenterOffset) return;
  try {
    ctx.setCenterOffset({ offset: offset });
  } catch (e) {
    /* 忽略 */
  }
}

function moveTo(ctx, latitude, longitude) {
  if (!ctx) return;
  try {
    ctx.moveToLocation({ latitude: latitude, longitude: longitude });
  } catch (e) {
    try {
      ctx.moveToLocation();
    } catch (e2) {
      /* 忽略 */
    }
  }
}

function tick(onLocation) {
  wx.getLocation({
    type: 'gcj02',
    success(res) {
      if (!running) return;
      moveTo(mapCtx, res.latitude, res.longitude);
      if (onLocation) onLocation({ latitude: res.latitude, longitude: res.longitude });
    },
    fail() {
      /* 定位失败时下一轮继续尝试 */
    }
  });
}

const HEADINGS = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];

/**
 * 把指南针角度（0-360，正北为 0，顺时针）转成八向文字
 * @param {number} direction
 * @returns {string}
 */
function headingText(direction) {
  const d = ((parseFloat(direction) || 0) % 360 + 360) % 360;
  return HEADINGS[Math.round(d / 45) % 8];
}

/**
 * 开启巡航
 * @param {object} options
 * @param {string} options.mapId   map 组件的 id
 * @param {object} options.page    页面实例 this
 * @param {number} [options.interval] 跟随刷新间隔
 * @param {boolean} [options.follow=true] 是否跟随定位移动地图；
 *        传 false 表示只开指南针（「放大到最大」状态只想知道方向，不需要地图跟着跑）
 * @param {function} [options.onRotate]  地图旋转角回调（0-360）
 * @param {function} [options.onDirection] 指南针原始角度回调（0-360，正北为 0）
 * @param {function} [options.onLocation] 每次拿到新坐标时回调
 */
function start(options) {
  const opt = options || {};
  if (running) stop();

  const follow = opt.follow !== false; // 默认跟随
  mapCtx = wx.createMapContext(opt.mapId, opt.page);
  running = true;

  setOffset(mapCtx, follow ? config.autoNavi.offsetAuto : config.autoNavi.offsetNormal);

  // 指南针：方向为正时地图反向旋转，视觉上保持"车头朝上"
  compassHandler = function (res) {
    const direction = parseFloat(res.direction) || 0;
    if (opt.onDirection) opt.onDirection(direction);
    if (!opt.onRotate) return;
    opt.onRotate(direction > 0 ? 360 - direction : 0);
  };
  try {
    wx.startCompass();
    wx.onCompassChange(compassHandler);
  } catch (e) {
    compassHandler = null;
  }

  if (follow) {
    try {
      wx.setKeepScreenOn({ keepScreenOn: true });
    } catch (e) {
      /* 忽略 */
    }

    const interval = opt.interval || config.autoNavi.interval;
    tick(opt.onLocation);
    timer = setInterval(() => tick(opt.onLocation), interval);
  }
}

/** 停止巡航，恢复中心点与屏幕设置 */
function stop() {
  if (!running && !timer) return;
  running = false;

  if (timer) {
    clearInterval(timer);
    timer = null;
  }

  if (compassHandler) {
    try {
      if (wx.offCompassChange) wx.offCompassChange(compassHandler);
      wx.stopCompass();
    } catch (e) {
      /* 忽略 */
    }
    compassHandler = null;
  }

  try {
    wx.setKeepScreenOn({ keepScreenOn: false });
  } catch (e) {
    /* 忽略 */
  }

  setOffset(mapCtx, config.autoNavi.offsetNormal);
  mapCtx = null;
}

function isRunning() {
  return running;
}

module.exports = {
  start: start,
  stop: stop,
  isRunning: isRunning,
  headingText: headingText
};
