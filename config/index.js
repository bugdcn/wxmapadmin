/**
 * 全局配置：所有 key 与可调参数集中在这里，业务代码不再散落常量。
 */

// 高德开放平台 WebService key（平台类型：微信小程序）
// 注意：该 key 是「微信小程序」平台的 key，请求必须携带 platform=WXJS 一组参数，
// 否则会返回 USERKEY_PLAT_NOMATCH(10009)。见 utils/request.js
var AMAP_KEY = '88888888888888888888888888888888';

// 和风天气 QWeather key（用于 24 小时与 7 天预报；高德只提供 4 天）
// 参考工程：E:\xiaochengxu\weixin\txdt\pages\weather
var QWEATHER_KEY = '88888888888888888888888888888888';

// PHP 后端 / 会员 / 广告配置
var API_BASE_URL = 'https://map.yourdomain.com/php-backend/api';
var APPID = 'wx0f2aabe5a2b8f766';

var ADS = {
  interstitialId: 'adunit-chapingad',
  nativeIds: ['adunit-yuanshenad', 'adunit-yuanshenad'],
  rewardId: 'adunit-jiliad',
  interstitialFirstDelay: 30000,
  interstitialInterval: 60000,
  rewardPassInterval: 60000
};

module.exports = {
  api: {
    baseUrl: API_BASE_URL,
    timeout: 15000,
    appid: APPID
  },

  // 付费免广告会员档位（与 php-backend/config/config.php products 一致）
  vip: {
    plans: [
      { key: 'week', label: '周卡', price: '¥2.99', days: '7 天', perDay: '≈¥0.43/天' },
      { key: 'month', label: '月卡', price: '¥5.99', days: '30 天', perDay: '≈¥0.20/天', tag: '热门' },
      { key: 'year', label: '年卡', price: '¥19.9', days: '365 天', perDay: '≈¥0.05/天', tag: '超值' }
    ],
    perks: [
      '全站无广告',
      '卫星地图 / 实时路况免看广告',
      '路线、周边、天气全部功能免广告'
    ]
  },

  ads: ADS,

  amap: {
    key: AMAP_KEY,
    host: 'https://restapi.amap.com',
    // 微信平台 key 必带的鉴权附加参数，务必不要删
    platform: {
      s: 'rsx',
      platform: 'WXJS',
      appname: AMAP_KEY,
      sdkversion: '1.2.0',
      logversion: '2.0'
    }
  },

  // 和风天气：实况仍由高德提供，24 小时 / 7 天预报改用和风
  qweather: {
    key: QWEATHER_KEY,
    hostDev: 'https://devapi.qweather.com'
  },

  // 地图悬浮图标走网络通用图标（twemoji，国内 CDN staticfile）。
  // 覆盖不到时（无网 / 未配域名）会自动回退到 assets/map 下的同名本地文件，不会空白。
  iconCDN: 'https://cdn.staticfile.org/twemoji/14.0.2/72x72',
  iconMap: {
    traffic: '1f6a6',   // 🚦 路况
    satellite: '1f310', // 🌐 卫星
    locate: '1f4cd',    // 📍 定位
    zoom_in: '2795',    // ➕ 放大
    zoom_out: '2796',   // ➖ 缩小
    search: '1f50d'     // 🔍 搜索
  },

  // 商家照片来自高德图床，真机要能显示需在小程序后台
  // 「开发管理 → 服务器域名 → downloadFile 合法域名」加上：
  //   https://store.is.autonavi.com
  //   https://aos-comment.amap.com
  photoHosts: ['https://store.is.autonavi.com', 'https://aos-comment.amap.com'],

  // 腾讯位置服务：微信小程序个性化地图 subkey（用于 <map subkey>）
  // 留空则回退到微信默认底图，不影响功能
  tencent: {
    subkey: '88888-88888-88888-88888-88888-88888'
  },

  map: {
    longitude: 116.397499, // 默认视野中心（北京）
    latitude: 39.908722,
    scale: 16,
    scaleMin: 3,
    scaleMax: 20
  },

  // 自动导航（巡航模式）：地图持续跟随定位点，配合倾斜与指南针旋转
  // 按钮是三态循环，每点一次前进一格：
  //   off     正常视野                     按钮「自动导航」
  //   cruise  放大到最大 + 跟随定位 + 方向箭头  按钮「退出巡航」
  //   zoom    保持放大到最大，不再跟随         按钮「恢复视野」
  autoNavi: {
    scale: 20,          // 放大到最大（与 map.scaleMax 一致）
    skew: 40,           // 倾斜 40 度
    interval: 1000,     // 跟随刷新间隔（毫秒）
    offsetNormal: [0.5, 0.5],   // 正常模式：定位点在屏幕正中
    offsetAuto: [0.5, 0.65]     // 巡航模式：定位点下移，前方路看得更远
  },

  // 出行方式：值与高德接口一一对应，页面只认这个数组
  modes: [
    { key: 'driving', name: '驾车' },
    { key: 'transit', name: '公交' },
    { key: 'walking', name: '步行' },
    { key: 'riding', name: '骑行' }
  ],

  // 附近：分类宫格（首页展示前 8 个，其余在「更多分类」里）
  categories: [
    { keyword: '美食', icon: 'food', color: '#fe8e57' },
    { keyword: '酒店', icon: 'hotel', color: '#47b5ea' },
    { keyword: '景点', icon: 'scenery', color: '#8dde32' },
    { keyword: '银行', icon: 'bank', color: '#f7a74f' },
    { keyword: '电影院', icon: 'cinema', color: '#f86e65' },
    { keyword: '公交地铁', icon: 'bus', color: '#d577e9' },
    { keyword: '停车场', icon: 'park', color: '#ff73a1' },
    { keyword: '加油站', icon: 'gas', color: '#fc8cb2' },
    { keyword: '厕所', icon: 'toilet', color: '#a37cf1' },
    { keyword: '超市', icon: 'store', color: '#69e2d0' }
  ],

  // 附近：更多分类（点「更多」展开）
  moreCategories: [
    { title: '吃', color: '#fe8e57', items: ['美食', '中餐', '快餐', '火锅', '咖啡厅', '肯德基', '自助餐', '小吃', '蛋糕房', '西餐', '川菜', '麦当劳', '海鲜', '日本料理', '湘菜', '奶茶', '烧烤'] },
    { title: '住', color: '#47b5ea', items: ['酒店', '快捷酒店', '宾馆', '青年旅社', '星级酒店', '旅馆', '公寓', '招待所'] },
    { title: '行', color: '#d577e9', items: ['公交站', '地铁站', '火车站', '汽车站', '飞机场', '停车场', '加油站', '加气站', '充电桩', '服务区'] },
    { title: '游', color: '#8dde32', items: ['景点', '公园', '游乐场', '风景名胜', '博物馆', '寺庙', '植物园', '动物园', '水上乐园', '度假村'] },
    { title: '购物', color: '#faad14', items: ['超市', '商场', '步行街', '便利店', '书店', '菜市场', '花店', '水果店', '农贸市场'] },
    { title: '金融', color: '#f7a74f', items: ['银行', 'ATM', '工商银行', '建设银行', '农业银行', '中国银行', '招商银行', '邮政储蓄'] },
    { title: '医疗', color: '#f86e65', items: ['医院', '药店', '诊所', '社区卫生站', '宠物医院', '牙科'] },
    { title: '生活', color: '#a37cf1', items: ['厕所', '快递', '洗车', '汽车维修', '理发店', '美容院', '干洗店', '照相馆', '派出所', '邮局'] },
    { title: '教育', color: '#69e2d0', items: ['小学', '中学', '大学', '幼儿园', '驾校', '培训机构', '图书馆'] }
  ],

  // 附近：热门搜索（未输入关键词时的快捷标签）
  hotKeywords: ['美食', '加油站', '停车场', '地铁站', '厕所', '酒店', '超市', '药店', 'ATM', '景点'],

  storage: {
    routeHistory: 'route_history',   // 路线搜索历史
    nearbyHistory: 'nearby_history', // 附近搜索历史
    commonPlace: 'common_place',     // 家 / 公司
    lastLocation: 'last_location',   // 上一次定位
    profile: 'user_profile',         // 头像 / 昵称
    permissionLog: 'permission_log'  // 权限使用记录
  },

  historySize: 6,
  permissionLogSize: 20,

  // 周边搜索半径（米）
  aroundRadius: 3000,

  /* ================= 我的页面 ================= */

  // 猜你喜欢：跳转本小程序内部功能
  guessList: [
    { letter: '导', icon: '', color: '#2a6be0', title: '通勤路线', desc: '家 ↔ 公司一键规划', action: 'route' },
    { letter: '交', icon: 'bus', color: '#d577e9', title: '公交地铁', desc: '查线路与换乘', action: 'nearby', keyword: '公交地铁' },
    { letter: '油', icon: 'gas', color: '#fc8cb2', title: '附近加油', desc: '找最近的加油站', action: 'nearby', keyword: '加油站' },
    { letter: '车', icon: 'park', color: '#ff73a1', title: '停车场', desc: '停车不绕路', action: 'nearby', keyword: '停车场' },
    { letter: '食', icon: 'food', color: '#fe8e57', title: '找吃的', desc: '周边美食推荐', action: 'nearby', keyword: '美食' },
    { letter: '天', icon: '', color: '#47b5ea', title: '今日天气', desc: '实时天气与预报', action: 'weather' }
  ],

  // 推广位：跳转其它小程序 / 小游戏。
  // ⚠️ 自 2020-04-24 起 wx.navigateToMiniProgram 不再需要白名单，app.json 里的
  //    navigateToMiniProgramAppIDList 已被开发者工具判为无效配置（会反复报「无效的 app.json」），
  //    所以这里只维护 appid 列表，不再同步到 app.json。
  // 图标：assets/miniprogram/*.png（132×132），页面显示 100rpx
  promoApps: [
    { appid: 'wx91d01db583f6f586', name: 'MBTI免费测试', icon: '/assets/miniprogram/mbti.png', desc: '人格测试', path: '' },
    { appid: 'wx9bed33ea5b511a16', name: '日历记账本', icon: '/assets/miniprogram/rijizhangben.png', desc: '日程记账', path: '' },
    { appid: 'wx712fe4097823294e', name: '小丸工具箱', icon: '/assets/miniprogram/xiaowan.png', desc: '实用工具', path: '' }
  ],

  promoGames: [
    { appid: 'wx61903f94ea400ce0', name: '地铁吃鸡', icon: '/assets/miniprogram/subway.png', desc: '跑酷射击', path: '' },
    { appid: 'wxa249fc30ed466047', name: '无限矿工', icon: '/assets/miniprogram/miner.png', desc: '挖矿经营', path: '' },
    { appid: 'wx151253c8f70b98ee', name: '合合有车', icon: '/assets/miniprogram/heheyouche.png', desc: '合成赛车', path: '' },
    { appid: 'wxc7e9887bd2dcc4b7', name: '合合有宝', icon: '/assets/miniprogram/heheyoubao.png', desc: '合成宝石', path: '' },
    { appid: 'wx4cfc6a081592e4b7', name: '空中大战', icon: '/assets/miniprogram/air.png', desc: '飞机射击', path: '' },
    { appid: 'wxd09c92cc5997f7dc', name: '坦克保卫战', icon: '/assets/miniprogram/tank.png', desc: '坦克对战', path: '' }
  ],

  // 更多功能区
  moreList: [
    { key: 'about', letter: '关', color: '#8a8f99', title: '关于我们', desc: '' },
    { key: 'agreement', letter: '协', color: '#2a6be0', title: '服务协议', desc: '' },
    { key: 'privacy', letter: '隐', color: '#00b050', title: '隐私政策', desc: '' },
    { key: 'datasource', letter: '数', color: '#f5a623', title: '数据来源', desc: '高德 · 腾讯位置服务' }
  ]
};
