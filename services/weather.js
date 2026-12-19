const { amap } = require('../utils/request');
const place = require('./place');
const icon = require('../utils/weather-icon');
const config = require('../config/index');

/**
 * 天气服务
 * - 实况 / 城市：高德开放平台（原逻辑不变）
 * - 24 小时 / 7 天预报：和风天气 QWeather v7
 *   高德免费天气只给 4 天预报且没有逐小时，所以参考 txdt 工程补和风。
 */

const WEEK = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const ICON_BASE = '/pages/weather/icons/';

// 与 txdt/pages/weather 保持一致：本地实际存在的图标代码
const AVAILABLE_ICONS = [
  '100', '100n', '101', '102', '103', '103n', '104', '104n',
  '200', '201', '202', '203', '204', '205', '206', '207', '208', '209', '210', '211', '212', '213',
  '300', '300n', '301', '301n', '302', '303', '304', '305', '306', '307', '309',
  '310', '311', '312', '313', '314', '315', '316', '317', '318', '399',
  '400', '401', '402', '403', '404', '405', '406', '406n', '407', '407n', '408', '409', '410', '499',
  '500', '501', '502', '503', '504', '507', '508', '509', '510', '511', '512', '513', '514', '515',
  '900', '901', '999'
];

// 和风 v7 夜间 15x/35x 代码 -> 本地老版 HeWeather 图标的语义等价替代
const ICON_ALIAS = {
  '150': '100n',
  '151': '101',
  '152': '102',
  '153': '103n',
  '154': '104n',
  '350': '300n',
  '351': '301n',
  '308': '307'
};

function weekText(week) {
  const i = parseInt(week, 10);
  return i >= 1 && i <= 7 ? WEEK[i - 1] : '';
}

/** "2026-10-28" -> "10/28" */
function shortDate(date) {
  if (!date) return '';
  const arr = date.split('-');
  return arr.length >= 3 ? parseInt(arr[1], 10) + '/' + parseInt(arr[2], 10) : date;
}

function normalizeCast(c, index) {
  const isToday = index === 0;
  return {
    date: c.date,
    dateText: shortDate(c.date),
    weekText: isToday ? '今天' : index === 1 ? '明天' : weekText(c.week),
    day: {
      weather: c.dayweather,
      temp: c.daytemp,
      wind: c.daywind + '风',
      power: c.daypower,
      icon: icon.iconOf(c.dayweather, false)
    },
    night: {
      weather: c.nightweather,
      temp: c.nighttemp,
      wind: c.nightwind + '风',
      power: c.nightpower,
      icon: icon.iconOf(c.nightweather, true)
    }
  };
}

/** 和风 icon 代码 -> 本地图标路径；取不到返回空串，由 WXML 用文字兜底 */
function resolveQWeatherIcon(code) {
  const c = String(code === undefined || code === null ? '' : code);
  if (!c) return '';
  if (AVAILABLE_ICONS.indexOf(c) >= 0) return ICON_BASE + c + '.png';
  const alias = ICON_ALIAS[c];
  if (alias && AVAILABLE_ICONS.indexOf(alias) >= 0) return ICON_BASE + alias + '.png';
  const bare = c.replace(/n$/, '');
  if (bare !== c && AVAILABLE_ICONS.indexOf(bare) >= 0) return ICON_BASE + bare + '.png';
  return '';
}

function iconChar(text) {
  return String(text || '').charAt(0);
}

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

/** 2026-07-28T14:00+08:00 -> "14:00" */
function formatHourTime(fxTime) {
  if (!fxTime) return '';
  const d = new Date(fxTime);
  if (isNaN(d.getTime())) return String(fxTime).slice(11, 16);
  return pad(d.getHours()) + ':' + pad(d.getMinutes());
}

/** 2026-07-28 -> 今天 / 明天 / 周三 */
function dayLabel(fxDate) {
  if (!fxDate) return '';
  const today = new Date();
  const todayStr = today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate());
  if (String(fxDate).indexOf(todayStr) === 0) return '今天';
  const tomorrow = new Date(today.getTime() + 86400000);
  const tmrStr = tomorrow.getFullYear() + '-' + pad(tomorrow.getMonth() + 1) + '-' + pad(tomorrow.getDate());
  if (String(fxDate).indexOf(tmrStr) === 0) return '明天';
  const d = new Date(fxDate);
  if (isNaN(d.getTime())) return '';
  return WEEK[(d.getDay() + 6) % 7];
}

function qweatherRequest(path, data) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: path,
      data: data,
      header: { 'content-type': 'application/json' },
      timeout: 15000,
      success: (res) => {
        const body = res && res.data;
        if (body && body.code === '200') return resolve(body);
        console.warn('[weather] 和风接口返回异常：', body && body.code);
        resolve(null);
      },
      fail: reject
    });
  });
}

async function safeQWeather(path, data) {
  try {
    return await qweatherRequest(path, data);
  } catch (e) {
    console.warn('[weather] 和风预报请求失败：', e);
    return null;
  }
}

/**
 * 拉取和风 24 小时 + 7 天预报。
 * 失败时返回空数组，由页面回退到高德 4 天数据，不影响实况显示。
 */
async function getForecast(longitude, latitude) {
  const qw = config.qweather || {};
  const empty = { hourly: [], daily: [] };
  if (!qw.key || !qw.hostDev) return empty;

  const location = Number(longitude) + ',' + Number(latitude);
  const [hourlyRes, dailyRes] = await Promise.all([
    safeQWeather(qw.hostDev + '/v7/weather/24h', { key: qw.key, location: location }),
    safeQWeather(qw.hostDev + '/v7/weather/7d', { key: qw.key, location: location })
  ]);

  const hourly = ((hourlyRes && hourlyRes.hourly) || []).map((it) => ({
    time: formatHourTime(it.fxTime),
    text: it.text,
    temp: it.temp,
    windDir: it.windDir,
    windScale: it.windScale,
    icon: resolveQWeatherIcon(it.icon),
    iconChar: iconChar(it.text)
  }));

  // 复用高德 forecast 的字段结构，页面 WXML 无需为大改结构
  const daily = ((dailyRes && dailyRes.daily) || []).map((it) => ({
    date: it.fxDate,
    dateText: shortDate(it.fxDate),
    weekText: dayLabel(it.fxDate),
    day: {
      weather: it.textDay,
      temp: it.tempMax,
      wind: (it.windDirDay || '') + '风',
      power: it.windScaleDay || '',
      icon: resolveQWeatherIcon(it.iconDay || it.icon),
      iconChar: iconChar(it.textDay)
    },
    night: {
      weather: it.textNight,
      temp: it.tempMin,
      wind: (it.windDirNight || '') + '风',
      power: it.windScaleNight || '',
      icon: resolveQWeatherIcon(it.iconNight || it.icon),
      iconChar: iconChar(it.textNight)
    }
  }));

  return { hourly: hourly, daily: daily };
}

async function getByAdcode(adcode, cityName) {
  const [liveRes, forecastRes] = await Promise.all([
    amap('/v3/weather/weatherInfo', { city: adcode, extensions: 'base' }),
    amap('/v3/weather/weatherInfo', { city: adcode, extensions: 'all' })
  ]);

  const live = (liveRes.lives && liveRes.lives[0]) || null;
  const forecast = (forecastRes.forecasts && forecastRes.forecasts[0]) || null;

  const data = {
    adcode: adcode,
    cityName: cityName || (forecast && forecast.city) || (live && live.city) || '',
    province: (forecast && forecast.province) || (live && live.province) || '',
    updateTime: (forecast && forecast.reporttime) || (live && live.reporttime) || '',
    live: null,
    casts: []
  };

  if (live) {
    data.live = {
      weather: live.weather,
      temperature: live.temperature,
      windDirection: live.winddirection,
      windPower: live.windpower,
      humidity: live.humidity,
      reportTime: live.reporttime,
      icon: icon.iconOf(live.weather, false)
    };
  }

  if (forecast) data.casts = (forecast.casts || []).map(normalizeCast);

  return data;
}

/** 按坐标查询：先逆地理拿 adcode，再查天气 */
async function getByLocation(longitude, latitude) {
  const info = await place.regeo(longitude, latitude);
  if (!info.adcode) throw new Error('无法识别所在城市');
  const data = await getByAdcode(info.adcode, info.city);
  data.district = info.district;
  data.address = info.address;
  return data;
}

module.exports = {
  getByAdcode: getByAdcode,
  getByLocation: getByLocation,
  getForecast: getForecast
};
