const { amap } = require('../utils/request');
const geo = require('../utils/geo');

/**
 * 逆地理编码：坐标 -> 地址描述
 * 返回 { address, name, province, city, district, adcode, cityCode }
 */
async function regeo(longitude, latitude) {
  const res = await amap('/v3/geocode/regeo', {
    location: geo.toAMapLngLat(longitude, latitude),
    extensions: 'all',
    radius: 1000
  });

  const rg = res.regeocode || {};
  const ac = rg.addressComponent || {};
  // 直辖市（北京/上海/天津/重庆）的 city 字段会返回空数组，用 province 兜底
  const city = typeof ac.city === 'string' && ac.city ? ac.city : ac.province || '';
  const pois = rg.pois || [];
  const aois = rg.aois || [];
  const nearby = pois[0] || aois[0] || null;

  return {
    address: rg.formatted_address || '',
    name: (nearby && (nearby.name || nearby.address)) || rg.formatted_address || '',
    province: ac.province || '',
    city: city,
    district: ac.district || '',
    adcode: ac.adcode || '',
    cityCode: ac.citycode || ''
  };
}

/**
 * 关键词输入提示（用于起点/终点、附近搜索框）
 * 返回 [{ name, district, address, longitude, latitude }]
 */
async function inputTips(keyword, location) {
  const params = { keywords: keyword, datatype: 'poi' };
  if (location) {
    params.location = geo.toAMapLngLat(location.longitude, location.latitude);
  }
  const res = await amap('/v3/assistant/inputtips', params);
  const tips = res.tips || [];
  return tips
    .filter((t) => t.location)
    .map((t) => {
      const p = geo.parseLngLat(t.location);
      return {
        name: t.name,
        district: t.district || '',
        address: t.address || t.district || '',
        longitude: p ? p.longitude : 0,
        latitude: p ? p.latitude : 0
      };
    });
}

/**
 * 周边 POI 搜索
 * 返回 { total, list: [{ id, name, address, type, tel, longitude, latitude, distance }] }
 */
/**
 * @param {string} [options.sort] 'weight' 综合排序（默认）| 'distance' 距离优先
 */
/** 字段有可能是空数组（高德会把没值的字段返回成 []），统一取字符串 */
function strOf(v) {
  return typeof v === 'string' ? v : '';
}

/**
 * 高德原图动辄 400-650 KB，直接加载既费流量也会被体验评分判「图片资源过大」。
 * 两个图床各自支持缩放参数，实测：
 *   store.is.autonavi.com/showpic/xxx?w=300   2048x1536/422KB -> 500x375/40KB
 *   aos-comment.amap.com/xxx.jpg?x-oss-process=image/resize,w_300  1500x2000/646KB -> 300x400/48KB
 */
function thumbOf(url, width) {
  if (!url) return '';
  var base = url.split('?')[0];
  var w = width || 300;
  if (base.indexOf('store.is.autonavi.com') >= 0) return base + '?w=' + w;
  if (base.indexOf('aos-comment.amap.com') >= 0) {
    return base + '?x-oss-process=image/resize,w_' + w;
  }
  return url;
}

/** photos: [{ title, url }] -> 去空后的缩略图 url 列表 */
function photosOf(photos) {
  return (Array.isArray(photos) ? photos : [])
    .map((x) => (x && typeof x.url === 'string' ? x.url : ''))
    .filter((u) => !!u)
    .map((u) => thumbOf(u));
}

/** biz_ext 可能是对象也可能是空数组 */
function bizOf(biz) {
  return biz && !Array.isArray(biz) ? biz : {};
}

/** 周边 POI 搜索（extensions=all，顺带拿到照片 / 评分 / 营业时间）
 * 返回 { total, list: [{ id, name, address, type, category, tel, photo, rating, cost, openTime, longitude, latitude, distance }] }
 */
async function around(longitude, latitude, keyword, page, options) {
  const res = await amap('/v3/place/around', {
    location: geo.toAMapLngLat(longitude, latitude),
    keywords: keyword,
    radius: 3000,
    offset: 20,
    page: page || 1,
    sortrule: (options && options.sort) || 'weight',
    extensions: 'all'
  });

  const pois = res.pois || [];
  return {
    total: parseInt(res.count, 10) || 0,
    list: pois.map((p, index) => {
      const loc = geo.parseLngLat(p.location) || { longitude: 0, latitude: 0 };
      const biz = bizOf(p.biz_ext);
      return {
        id: p.id || String(index),
        name: p.name,
        address: strOf(p.address),
        type: strOf(p.type),
        category: strOf(p.type).split(';')[0] || '',
        tel: strOf(p.tel),
        photos: photosOf(p.photos).slice(0, 8), // 详情页直接用，省一次 detail 请求
        photo: photosOf(p.photos)[0] || '',
        rating: strOf(biz.rating),
        cost: strOf(biz.cost),
        openTime: strOf(biz.opentime2 || biz.open_time),
        longitude: loc.longitude,
        latitude: loc.latitude,
        distance: parseInt(p.distance, 10) || 0
      };
    })
  };
}

/**
 * POI 详情：拿完整照片墙、电话、地址、评分等
 * 返回 { id, name, address, tel, category, photos, rating, cost, openTime, longitude, latitude }
 */
async function detail(id) {
  const res = await amap('/v3/place/detail', {
    id: id,
    extensions: 'all'
  });

  const p = (res.pois || [])[0];
  if (!p) throw new Error('没有找到该地点');

  const loc = geo.parseLngLat(p.location) || { longitude: 0, latitude: 0 };
  const biz = bizOf(p.biz_ext);

  return {
    id: p.id || id,
    name: p.name || '',
    address: strOf(p.address),
    tel: strOf(p.tel).split(';')[0].trim(), // 多个号码只取第一个
    type: strOf(p.type),
    category: strOf(p.type).split(';')[0] || '',
    photos: photosOf(p.photos).slice(0, 8),
    rating: strOf(biz.rating),
    cost: strOf(biz.cost),
    openTime: strOf(biz.opentime2 || biz.open_time),
    city: strOf(p.cityname) || strOf(p.pname),
    district: strOf(p.adname),
    longitude: loc.longitude,
    latitude: loc.latitude
  };
}

module.exports = {
  regeo: regeo,
  inputTips: inputTips,
  around: around,
  detail: detail
};
