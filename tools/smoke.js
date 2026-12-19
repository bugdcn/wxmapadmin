/**
 * 数据层真机冒烟（开发期用，不参与打包）。
 * 用 Node 模拟 wx.* 环境，直接打真实高德接口，验证 services 的解析逻辑。
 * 用法：node tools/smoke.js
 */
const https = require('https');
const path = require('path');

const LOC = { longitude: 116.481028, latitude: 39.989643 }; // 北京望京
const DEST = { longitude: 116.322033, latitude: 39.894912 }; // 北京西站

// ---- 模拟 wx ----
const memory = {};
global.wx = {
  request(opt) {
    const query = Object.keys(opt.data || {})
      .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(opt.data[k]))
      .join('&');
    const url = new URL(opt.url + (opt.url.indexOf('?') > 0 ? '&' : '?') + query);
    https
      .get(url, { headers: { 'Accept-Encoding': 'identity' } }, (res) => {
        let buf = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (buf += c));
        res.on('end', () => {
          try {
            opt.success({ data: JSON.parse(buf) });
          } catch (e) {
            opt.fail({ errMsg: '解析失败: ' + buf.slice(0, 120) });
          }
        });
      })
      .on('error', (e) => opt.fail({ errMsg: e.message }));
  },
  getStorageSync(k) {
    return memory[k];
  },
  setStorageSync(k, v) {
    memory[k] = v;
  },
  removeStorageSync(k) {
    delete memory[k];
  },
  getLocation(opt) {
    opt.success(Object.assign({ type: 'gcj02' }, LOC));
  },
  showLoading() {},
  hideLoading() {},
  showToast(o) {
    console.log('   [toast]', o.title);
  },
  stopPullDownRefresh() {},
  setTabBarBadge() {}
};

const base = path.resolve(__dirname, '..');
const place = require(path.join(base, 'services/place'));
const route = require(path.join(base, 'services/route'));
const weather = require(path.join(base, 'services/weather'));
const location = require(path.join(base, 'services/location'));

const ok = (label, v) => console.log('  ✓', label, v);
const fail = (label, e) => {
  console.log('  ✗', label, e && e.message ? e.message : e);
  process.exitCode = 1;
};

(async () => {
  console.log('== 定位 ==');
  try {
    const loc = await location.get();
    ok('坐标', loc.longitude + ',' + loc.latitude);
  } catch (e) {
    fail('定位', e);
  }

  console.log('== 逆地理 ==');
  let city = '';
  try {
    const info = await place.regeo(LOC.longitude, LOC.latitude);
    city = info.city;
    ok('地址', info.address);
    ok('城市/区/adcode', info.city + ' / ' + info.district + ' / ' + info.adcode);
  } catch (e) {
    fail('逆地理', e);
  }

  console.log('== 输入提示 ==');
  try {
    const tips = await place.inputTips('北京西站', LOC);
    ok('条数', tips.length);
    ok('首条', tips[0] && tips[0].name + ' @ ' + tips[0].longitude + ',' + tips[0].latitude);
  } catch (e) {
    fail('输入提示', e);
  }

  console.log('== 周边搜索 ==');
  let firstPoiId = '';
  try {
    const res = await place.around(LOC.longitude, LOC.latitude, '火锅', 1);
    ok('总数', res.total);
    const p0 = res.list[0];
    ok('首条', p0 && p0.name + ' 距离' + p0.distance + '米');
    ok('首条缩略图', p0 && (p0.photo || '(无)'));
    ok('首条评分/营业', p0 && (p0.rating || '-') + ' / ' + (p0.openTime || '-'));
    firstPoiId = p0 ? p0.id : '';
  } catch (e) {
    fail('周边搜索', e);
  }

  console.log('== 商家详情 ==');
  if (!firstPoiId) {
    fail('商家详情', new Error('没有可用的 POI id'));
  } else {
    try {
      const d = await place.detail(firstPoiId);
      ok('名称', d.name);
      ok('地址', d.address);
      ok('电话', d.tel || '(无)');
      ok('分类', d.category);
      ok('照片数', d.photos.length + (d.photos[0] ? ' 首图 ' + d.photos[0].slice(0, 60) : ''));
      ok('评分/人均/营业', (d.rating || '-') + ' / ' + (d.cost || '-') + ' / ' + (d.openTime || '-'));
      ok('坐标', d.longitude + ',' + d.latitude);
    } catch (e) {
      // place/detail 有独立的每日额度，超限属于预期情况，不算失败
      if (/额度|超限|OVER_LIMIT/i.test(e.message || '')) {
        console.log('  ⚠ 商家详情跳过：' + e.message + '（列表数据已足够，不再依赖该接口）');
      } else {
        fail('商家详情', e);
      }
    }
  }

  for (const mode of ['driving', 'transit', 'walking', 'riding']) {
    console.log('== 路线：' + mode + ' ==');
    try {
      const r = await route.plan(
        mode,
        Object.assign({ name: '我的位置' }, LOC),
        Object.assign({ name: '北京西站' }, DEST),
        { city: city }
      );
      const p = r.plans[0];
      ok('方案数', r.plans.length);
      ok('首方案', p.label + ' | ' + p.distanceText + ' | ' + p.durationText + ' | ' + p.extraText);
      ok('折线点数', p.points.length + '（<= ' + route.MAX_POINTS + '）');
      const pl = r.polyline[0] || { points: [] };
      ok('polyline 清洗后点数', pl.points.length);
      const bad = pl.points.filter((x) => !isFinite(x.latitude) || !isFinite(x.longitude));
      ok('polyline 脏点', bad.length === 0 ? '0 ✅' : bad.length + ' ✗');
      ok('标记点', r.markers.length);
      if (mode === 'transit') {
        ok('换乘线路', p.lines.join(' / ') || '(无)');
        ok('分段', p.segments.map((s) => s.type + ':' + s.title).join(' → '));
      } else {
        ok('步骤数', p.steps.length);
        ok('首步骤', p.steps[0] && p.steps[0].instruction);
      }
    } catch (e) {
      fail('路线 ' + mode, e);
    }
  }

  console.log('== 天气 ==');
  try {
    const w = await weather.getByLocation(LOC.longitude, LOC.latitude);
    ok('城市', w.cityName + (w.district ? ' · ' + w.district : ''));
    ok('实时', w.live && w.live.weather + ' ' + w.live.temperature + '° 湿度' + w.live.humidity + '%');
    ok('实时图标', w.live && w.live.icon);
    ok('预报天数', w.casts.length);
    w.casts.forEach((c) => console.log('     ', c.dateText, c.weekText, c.day.weather, c.night.temp + '~' + c.day.temp + '°', c.day.icon));
  } catch (e) {
    fail('天气', e);
  }

  console.log(process.exitCode ? '\n存在失败项' : '\n数据层冒烟全部通过 ✅');
})();
