const { amap } = require('../utils/request');
const geo = require('../utils/geo');

/**
 * 路线规划服务：驾车 / 公交 / 步行 / 骑行。
 * 四种方式对外返回完全一致的 plan 结构，页面不需要按 mode 分支写两套渲染逻辑。
 */

const MAX_POINTS = 500; // 地图 polyline 最大点数，超了会卡

const LINE_COLOR = {
  driving: '#2A6BE0',
  transit: '#00B050',
  walking: '#F5A623',
  riding: '#00A6FF'
};

const PLAN_TAG = ['推荐', '方案2', '方案3', '方案4', '方案5'];

function markersOf(origin, destination) {
  // 坐标非法就不打点：脏数据会让地图组件渲染层直接抛错
  const clean = geo.cleanPoints([origin, destination]);
  if (clean.length < 2) return [];
  return [
    {
      id: 0,
      latitude: clean[0].latitude,
      longitude: clean[0].longitude,
      iconPath: '/assets/route/origin.png',
      width: 24,
      height: 30,
      title: origin.name || '起点'
    },
    {
      id: 1,
      latitude: clean[1].latitude,
      longitude: clean[1].longitude,
      iconPath: '/assets/route/destination.png',
      width: 24,
      height: 30,
      title: destination.name || '终点'
    }
  ];
}

function polylineOf(points, mode) {
  var list = geo.cleanPoints(points);
  if (list.length < 2) return []; // 单点 / 空点画不出线，也会让组件报错
  return [
    {
      points: list,
      color: LINE_COLOR[mode] || LINE_COLOR.driving,
      width: 6,
      arrowLine: mode !== 'transit',
      dottedLine: mode === 'walking'
    }
  ];
}

/** 非公交：step 列表标准化 */
function plainSteps(steps) {
  return (steps || []).map((s) => ({
    instruction: s.instruction || '',
    road: Array.isArray(s.road) ? '' : s.road || '',
    distance: parseInt(s.distance, 10) || 0
  }));
}

/** 公交：把 segments 压成「步行 / 乘车」两类的展示结构 */
function transitSegments(segments) {
  const out = [];
  (segments || []).forEach((seg) => {
    const walk = seg.walking;
    if (walk && walk.distance && parseInt(walk.distance, 10) > 0) {
      out.push({
        type: 'walk',
        title: '步行 ' + geo.formatDistance(walk.distance),
        desc: geo.formatDuration(walk.duration),
        steps: plainSteps(walk.steps)
      });
    }

    const bus = seg.bus && seg.bus.buslines && seg.bus.buslines[0];
    if (bus) {
      const on = (bus.departure_stop && bus.departure_stop.name) || '';
      const off = (bus.arrival_stop && bus.arrival_stop.name) || '';
      const viaStops = bus.via_stops || [];
      const stationCount = parseInt(bus.via_num, 10) || viaStops.length || 0;
      out.push({
        type: 'bus',
        title: bus.name || '',
        desc: (on ? on + ' 上车' : '') + (off ? ' · ' + off + ' 下车' : ''),
        stationText: stationCount ? '共 ' + stationCount + ' 站' : '',
        duration: geo.formatDuration(bus.duration),
        polyline: bus.polyline || ''
      });
    }

    const rail = seg.railway;
    if (rail && rail.name) {
      out.push({
        type: 'rail',
        title: rail.name,
        desc: ((rail.departure_stop && rail.departure_stop.name) || '') + ' → ' + ((rail.arrival_stop && rail.arrival_stop.name) || ''),
        stationText: '',
        duration: '',
        polyline: ''
      });
    }
  });
  return out;
}

/** 公交方案的点串：步行段 + 乘车段依次拼接 */
function transitPoints(segments) {
  let points = [];
  (segments || []).forEach((seg) => {
    const walk = seg.walking;
    if (walk) points = points.concat(geo.concatPolyline(walk.steps));
    const bus = seg.bus && seg.bus.buslines && seg.bus.buslines[0];
    if (bus) points = points.concat(geo.parsePolyline(bus.polyline));
  });
  return points;
}

async function driving(origin, destination, options) {
  const res = await amap('/v3/direction/driving', {
    origin: geo.toAMapLngLat(origin.longitude, origin.latitude),
    destination: geo.toAMapLngLat(destination.longitude, destination.latitude),
    // strategy=10：一次返回多条备选方案（32 只返回 1 条）
    // 不要传 extensions=base，否则 route.taxi_cost 会被裁掉
    strategy: (options && options.strategy) || 10,
    waypoints: (options && options.waypoints) || ''
  });

  const route = res.route || {};
  const paths = route.paths || [];
  if (!paths.length) throw new Error('没有查到驾车路线');

  const plans = paths.map((path, index) => {
    const points = geo.decimate(geo.concatPolyline(path.steps), MAX_POINTS);
    return {
      label: PLAN_TAG[index] || '方案' + (index + 1),
      tag: path.strategy || '',
      distance: parseInt(path.distance, 10) || 0,
      duration: parseInt(path.duration, 10) || 0,
      distanceText: geo.formatDistance(path.distance),
      durationText: geo.formatDuration(path.duration),
      extraText: '打车约 ' + (parseInt(route.taxi_cost, 10) || 0) + ' 元',
      trafficLights: parseInt(path.traffic_lights, 10) || 0,
      points: points,
      steps: plainSteps(path.steps)
    };
  });

  return { taxiCost: parseInt(route.taxi_cost, 10) || 0, plans: plans };
}

async function walking(origin, destination) {
  const res = await amap('/v3/direction/walking', {
    origin: geo.toAMapLngLat(origin.longitude, origin.latitude),
    destination: geo.toAMapLngLat(destination.longitude, destination.latitude)
  });

  const paths = (res.route && res.route.paths) || [];
  if (!paths.length) throw new Error('没有查到步行路线');

  return {
    taxiCost: 0,
    plans: paths.map((path, index) => ({
      label: PLAN_TAG[index] || '方案' + (index + 1),
      distance: parseInt(path.distance, 10) || 0,
      duration: parseInt(path.duration, 10) || 0,
      distanceText: geo.formatDistance(path.distance),
      durationText: geo.formatDuration(path.duration),
      extraText: '',
      trafficLights: 0,
      points: geo.decimate(geo.concatPolyline(path.steps), MAX_POINTS),
      steps: plainSteps(path.steps)
    }))
  };
}

async function riding(origin, destination) {
  const res = await amap('/v4/direction/bicycling', {
    origin: geo.toAMapLngLat(origin.longitude, origin.latitude),
    destination: geo.toAMapLngLat(destination.longitude, destination.latitude)
  });

  const paths = (res.data && res.data.paths) || [];
  if (!paths.length) throw new Error('没有查到骑行路线');

  return {
    taxiCost: 0,
    plans: paths.map((path, index) => ({
      label: PLAN_TAG[index] || '方案' + (index + 1),
      distance: parseInt(path.distance, 10) || 0,
      duration: parseInt(path.duration, 10) || 0,
      distanceText: geo.formatDistance(path.distance),
      durationText: geo.formatDuration(path.duration),
      extraText: '',
      trafficLights: 0,
      points: geo.decimate(geo.concatPolyline(path.steps), MAX_POINTS),
      steps: plainSteps(path.steps)
    }))
  };
}

async function transit(origin, destination, options) {
  const city = (options && options.city) || '';
  const res = await amap('/v3/direction/transit/integrated', {
    origin: geo.toAMapLngLat(origin.longitude, origin.latitude),
    destination: geo.toAMapLngLat(destination.longitude, destination.latitude),
    city: city,
    cityd: city,
    strategy: 0
  });

  const route = res.route || {};
  const transits = route.transits || [];
  if (!transits.length) throw new Error('没有查到公交方案，试试其它出行方式');

  const plans = transits.slice(0, 5).map((item, index) => {
    const segments = transitSegments(item.segments);
    const lines = segments.filter((s) => s.type === 'bus' || s.type === 'rail').map((s) => s.title);
    return {
      label: PLAN_TAG[index] || '方案' + (index + 1),
      distance: parseInt(item.distance, 10) || 0,
      duration: parseInt(item.duration, 10) || 0,
      distanceText: geo.formatDistance(item.distance),
      durationText: geo.formatDuration(item.duration),
      extraText: '票价 ' + (parseFloat(item.cost) || 0) + ' 元',
      walkingText: '步行 ' + geo.formatDistance(item.walking_distance),
      lines: lines,
      points: geo.decimate(transitPoints(item.segments), MAX_POINTS),
      segments: segments,
      steps: []
    };
  });

  return { taxiCost: parseInt(route.taxi_cost, 10) || 0, plans: plans };
}

const HANDLERS = {
  driving: driving,
  transit: transit,
  walking: walking,
  riding: riding
};

/**
 * 统一入口
 * @param {string} mode driving|transit|walking|riding
 * @param {object} origin { name, longitude, latitude }
 * @param {object} destination { name, longitude, latitude }
 * @param {object} [options] { city, strategy, waypoints }
 * @returns { mode, taxiCost, markers, polyline(第一个方案), plans }
 */
async function plan(mode, origin, destination, options) {
  const handler = HANDLERS[mode];
  if (!handler) throw new Error('不支持的出行方式');

  const result = await handler(origin, destination, options);
  return {
    mode: mode,
    taxiCost: result.taxiCost,
    origin: origin,
    destination: destination,
    markers: markersOf(origin, destination),
    polyline: result.plans.length ? polylineOf(result.plans[0].points, mode) : [],
    plans: result.plans
  };
}

module.exports = {
  plan: plan,
  polylineOf: polylineOf,
  LINE_COLOR: LINE_COLOR,
  MAX_POINTS: MAX_POINTS
};
