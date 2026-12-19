/**
 * 坐标与展示格式化工具。
 * 全项目统一：经纬度用数字，传给高德时拼成 "经度,纬度"。
 */

var EARTH_R = 6371000; // 地球平均半径（米）

function rad(d) {
  return (d * Math.PI) / 180;
}

/** 高德要求的坐标串：经度在前，纬度在后，最多 6 位小数 */
function toAMapLngLat(longitude, latitude) {
  return Number(longitude).toFixed(6) + ',' + Number(latitude).toFixed(6);
}

/** "116.1,39.9" -> { longitude, latitude } */
function parseLngLat(str) {
  if (!str || str.indexOf(',') < 0) return null;
  var arr = str.split(',');
  return { longitude: parseFloat(arr[0]), latitude: parseFloat(arr[1]) };
}

/** 两点球面距离（米），用于排序与「距离我 xx」的兜底 */
function distanceOf(a, b) {
  var dLat = rad(b.latitude - a.latitude);
  var dLng = rad(b.longitude - a.longitude);
  var lat1 = rad(a.latitude);
  var lat2 = rad(b.latitude);
  var h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(2 * EARTH_R * Math.asin(Math.sqrt(h)));
}

/** 米 -> 中文距离 */
function formatDistance(meter) {
  var m = parseInt(meter, 10) || 0;
  if (m < 1000) return m + '米';
  return (m / 1000).toFixed(m < 10000 ? 1 : 0) + '公里';
}

/** 秒 -> 中文时长 */
function formatDuration(second) {
  var s = parseInt(second, 10) || 0;
  if (s < 60) return '不到1分钟';
  var min = Math.round(s / 60);
  if (min < 60) return min + '分钟';
  var hour = Math.floor(min / 60);
  var rest = min % 60;
  return hour + '小时' + (rest ? rest + '分' : '');
}

/**
 * 高德 step.polyline（"lng,lat;lng,lat"）-> 地图组件需要的点数组
 */
function parsePolyline(str) {
  if (!str) return [];
  var out = [];
  var arr = str.split(';');
  for (var i = 0; i < arr.length; i++) {
    var p = parseLngLat(arr[i]);
    if (p && !isNaN(p.longitude) && !isNaN(p.latitude)) out.push(p);
  }
  return out;
}

/**
 * 把一条完整路线（多个 step 的 polyline 首尾相接）拼成点数组
 */
function concatPolyline(steps) {
  var points = [];
  for (var i = 0; i < (steps || []).length; i++) {
    var seg = parsePolyline(steps[i].polyline);
    for (var j = 0; j < seg.length; j++) {
      // 相邻 step 的首尾点重复，去重
      var last = points[points.length - 1];
      if (last && last.longitude === seg[j].longitude && last.latitude === seg[j].latitude) continue;
      points.push(seg[j]);
    }
  }
  return points;
}

/**
 * 过滤非法坐标：undefined / NaN / 字符串都会让地图组件在
 * fitBounds 时抛 "Cannot read properties of undefined (reading 'lat')"。
 * polyline 和 include-points 传点前都要过一遍。
 */
function cleanPoints(points) {
  if (!points || !points.length) return [];
  var out = [];
  for (var i = 0; i < points.length; i++) {
    var p = points[i];
    if (!p) continue;
    var la = parseFloat(p.latitude);
    var lo = parseFloat(p.longitude);
    if (!isFinite(la) || !isFinite(lo)) continue;
    out.push({ latitude: la, longitude: lo });
  }
  return out;
}

/**
 * 抽稀：长路线动辄上千个点，setData 会卡。
 * 等间隔抽样，保证起点终点一定保留，结果点数 <= max。
 */
function decimate(points, max) {
  if (!points || points.length <= max) return points || [];
  var step = points.length / max;
  var out = [];
  for (var i = 0; i < max - 1; i++) out.push(points[Math.floor(i * step)]);
  out.push(points[points.length - 1]);
  return out;
}

/**
 * 地图当前缩放级别下，1 屏幕像素代表多少米（Web Mercator，256px 瓦片）。
 * 用于判断「两次点击是否落在同一个位置」——直接用经纬度相等判断几乎不可能命中。
 */
function metersPerPixel(latitude, scale) {
  return (156543.03392 * Math.cos((latitude * Math.PI) / 180)) / Math.pow(2, scale);
}

/**
 * 「同一个位置」的距离阈值（米）。
 * 取约 20 屏幕像素，保证不同缩放级别下手感一致；最小 15 米，避免高缩放级别下过严。
 */
function samePointThreshold(latitude, scale) {
  // 下限 5 米只是兜底：防止 scale 数据与实际视野不同步时阈值过小
  return Math.max(5, metersPerPixel(latitude, scale) * 20);
}

/** 计算一组点的外接矩形，用于地图自动缩放视野 */
function boundsOf(points) {
  if (!points || !points.length) return null;
  var minLat = points[0].latitude;
  var maxLat = points[0].latitude;
  var minLng = points[0].longitude;
  var maxLng = points[0].longitude;
  for (var i = 1; i < points.length; i++) {
    if (points[i].latitude < minLat) minLat = points[i].latitude;
    if (points[i].latitude > maxLat) maxLat = points[i].latitude;
    if (points[i].longitude < minLng) minLng = points[i].longitude;
    if (points[i].longitude > maxLng) maxLng = points[i].longitude;
  }
  return [
    { latitude: minLat, longitude: minLng },
    { latitude: maxLat, longitude: maxLng }
  ];
}

module.exports = {
  toAMapLngLat: toAMapLngLat,
  parseLngLat: parseLngLat,
  distanceOf: distanceOf,
  formatDistance: formatDistance,
  formatDuration: formatDuration,
  parsePolyline: parsePolyline,
  concatPolyline: concatPolyline,
  cleanPoints: cleanPoints,
  decimate: decimate,
  boundsOf: boundsOf,
  metersPerPixel: metersPerPixel,
  samePointThreshold: samePointThreshold
};
