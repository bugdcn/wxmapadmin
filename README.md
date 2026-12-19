---
AIGC:
    Label: "1"
    ContentProducer: 001191440300708461136T1XGW3
    ProduceID: 56ed4884c4d878f871a1d937bb5c1c32_4245b563fb9511f1b02d525400f8a581
    ReservedCode1: D6Rdh4c44q/ep3Gw/OeeiwGPv6hARCidxu1i4/wGQdBa5hZFb3ON7tfkzqJOmTT11wNIMf3Gju5sLLSPQUaq7VJWFFn124MVXwgauKV7cz3GrbiM9QhT5QwFFIzS2H/vql+opb7dppDxSgtCt+CEu/G3RDf8mXGz1dLn3Qh2clo21anENt1wL37E7rc=
    ContentPropagator: 001191440300708461136T1XGW3
    PropagateID: 56ed4884c4d878f871a1d937bb5c1c32_4245b563fb9511f1b02d525400f8a581
    ReservedCode2: D6Rdh4c44q/ep3Gw/OeeiwGPv6hARCidxu1i4/wGQdBa5hZFb3ON7tfkzqJOmTT11wNIMf3Gju5sLLSPQUaq7VJWFFn124MVXwgauKV7cz3GrbiM9QhT5QwFFIzS2H/vql+opb7dppDxSgtCt+CEu/G3RDf8mXGz1dLn3Qh2clo21anENt1wL37E7rc=
---



简体中文 | [English](README.en.md)

# 白天地图 · 微信小程序

一个原生微信小程序，基于高德地图 WebService 与和风天气接口，提供地图浏览、路线规划、周边检索、天气预报，并内置会员体系（微信虚拟支付）与广告位方案。

前端零依赖、原生 WXML/WXSS/JS 编写；后端为可独立部署的 PHP + MySQL 服务。

## 功能模块

| 页面 | 路径 | 说明 |
| --- | --- | --- |
| 地图 | `pages/map/index` | 卫星图 / 实时路况切换、定位、缩放、POI 点击进入详情；卫星图与路况入口为激励视频广告门禁 |
| 导航 | `pages/route/index`、`pages/route/result` | 起点终点选择，驾车 / 公交 / 步行方案列表与详情，支持巡航模式 |
| 附近 | `pages/nearby/index` | 按餐饮、酒店、景点、银行、影院、公交、公园、加油站、便利店分类检索周边 POI |
| 地点详情 | `pages/poi/index` | POI 基础信息与图片 |
| 天气 | `pages/weather/index` | 24 小时与 7 天预报，按天气描述映射和风天气图标 |
| 我的 | `pages/mine/index` | 会员中心、其他小程序跳转入口、设置 |

配套能力：

- 广告封装（`utils/ad.js`）：插屏广告首次 30 秒后展示、之后每 60 秒循环；激励视频作为卫星图 / 实时路况的门禁，观看后 60 秒内可直接使用；会员有效期内不展示广告。
- 会员状态（`utils/vip.js`）：本地缓存 + 后端校验，支持购买与查单补发。
- 统一分享（`utils/share.js`）：分享给好友与分享到朋友圈。
- 自动导航（`utils/auto-navi.js`）：巡航模式下的持续定位与状态管理。

## 技术栈

| 层 | 选型 |
| --- | --- |
| 前端 | 微信小程序原生框架（WXML / WXSS / JS），基础库 2.32.3 |
| 地图与检索 | 高德开放平台 WebService（地理编码、POI 检索、路径规划、天气） |
| 天气图标 | 和风天气图标编号体系 + 本地 PNG 素材 |
| 后端 | PHP 7.0+ / MySQL 5.7+，原生 PDO，无框架 |
| 支付 | 微信小程序虚拟支付（虚拟商品发货推送回调） |

## 目录结构

```
.
├── app.js / app.json / app.wxss     小程序入口与全局样式
├── config/
│   └── index.js                     全部可配置项：地图 key、天气 key、后端地址、AppID、广告位
├── pages/                           页面（地图、导航、附近、地点详情、天气、我的）
├── services/                        数据服务层：location / place / route / user / weather
├── utils/                           通用工具：请求、广告、会员、分享、坐标格式化、图标映射
├── assets/                          图片素材（tabbar、地图、导航、附近、天气图标、小程序图标）
├── tools/                           开发期自检脚本，不参与打包
├── php-backend/                     会员与支付后端
│   ├── api/                         前端调用的接口
│   ├── admin/                       运营后台
│   ├── lib/                         配置、数据库、微信接口、会员服务、鉴权
│   ├── config/                      config.php（模板）与 config.local.php（本地，已 gitignore）
│   ├── sql/schema.sql               建表脚本
│   └── payCallback.php              虚拟支付发货推送回调
├── docs/                            文档配图
├── LICENSE                          MIT
├── README.md                        简体中文说明
└── README.en.md                     英文说明
```

## 快速开始

### 1. 导入项目

用微信开发者工具导入本目录，将 `project.config.json` 中的 `appid` 换成你自己的小程序 AppID。

### 2. 配置前端

编辑 `config/index.js`，仓库内所有敏感值均为占位符，需逐项替换为自己的值：

| 配置项 | 含义 | 获取位置 |
| --- | --- | --- |
| `AMAP_KEY` | 高德开放平台 WebService Key | 高德开放平台控制台，服务平台选「Web 服务」 |
| `QWEATHER_KEY` | 和风天气 Key | 和风天气控制台 |
| `tencent.subkey` | 腾讯位置服务 Key（可选） | 腾讯位置服务控制台 |
| `API_BASE_URL` | 后端接口根地址 | 你自己的域名，需为 HTTPS 并加入小程序 request 合法域名 |
| `APPID` | 小程序 AppID | 微信公众平台 |
| `ADS.interstitialId` / `nativeIds` / `rewardId` | 广告位 ID | 微信公众平台「流量主」 |

高德 Key 需在小程序后台将其域名 `https://restapi.amap.com` 加入 request 合法域名。

### 3. 部署后端

1. 新建数据库，导入 `php-backend/sql/schema.sql`。
2. 复制 `php-backend/config/config.php` 为 `php-backend/config/config.local.php`，填入数据库账号密码、小程序 appsecret、虚拟支付 offerId / appKey、消息推送 Token。
3. 配置站点根目录指向 `php-backend`，或本地调试用 PHP 内置服务器：

   ```bash
   php -S localhost:8000 -t php-backend php-backend/router.php
   ```

4. `certs/cacert.pem` 为 CA 根证书，Windows 环境下 PHP 缺少 CA 会导致 `code2Session` 报 `SSL certificate problem`，需在 `wx.caBundle` 指向该文件绝对路径。
5. 在微信公众平台「开发管理 → 消息推送」把回调地址指向 `payCallback.php`。

### 4. 初始化后台管理员

```bash
php php-backend/cli/init.php <用户名> <密码>
```

## 后端接口

| 接口 | 方法 | 说明 |
| --- | --- | --- |
| `/api/vip/info` | POST | 传入 appid 与 code，返回会员状态、到期时间、等级、openid |
| `/api/vip/buy` | POST | 传入 appid、code、商品档位，返回 `wx.requestVirtualPayment` 所需 payData |
| `/api/vip/queryOrder` | POST | 按订单号查单并补发会员 |
| `/api/diag` | GET | 配置自检：密钥是否就绪、access_token 是否可取 |
| `/payCallback.php` | POST | 虚拟支付发货推送回调 |

会员档位（周卡 / 月卡 / 年卡）在 `config.php` 的 `products` 中定义，`productId` 与 `goodsPrice` 必须与微信公众平台后台虚拟支付道具配置完全一致。

多小程序共用一套后端时，在 `apps` 中按 AppID 追加条目即可，前端请求携带 appid，服务端据此选择对应密钥。

## 开发辅助

```bash
node tools/check.js   # 项目自检：广告代码位置、配置占位符、素材引用等
node tools/smoke.js   # 数据层冒烟：模拟 wx.* 环境直接请求真实接口，校验解析逻辑
```

两个脚本仅开发期使用，不参与小程序打包。

## 小程序预览

微信扫码或长按识别即可体验（太阳码，由微信公众平台生成）：

![小程序预览码](docs/preview.png)

原始取码链接（携带 token，存在时效，失效后请在微信公众平台「管理 → 推广 → 小程序码」重新生成）：

<https://mp.weixin.qq.com/wxopen/qrcode?action=show&type=2&fakeid=3812162308&token=351256584>

## 支持作者

如果这个项目对你有帮助，可以扫码请作者喝杯咖啡。

![打赏码](docs/reward.jpg)

## 许可

本项目采用 [MIT License](LICENSE) 开源。

## 免责声明

- 地图、路径、POI 与天气数据均来自高德开放平台与和风天气，使用前请自行申请 Key，并遵守对应服务商的授权与配额条款。
- 仓库内所有 Key、AppID、商户号、数据库信息均为占位符，生产部署前必须替换为自己的凭据。
- 虚拟支付能力需要企业主体资质，个人开发者账号无法开通。
- 广告位与会员功能涉及平台审核规则，上线前请确认符合微信小程序运营规范。
*（内容由AI生成，仅供参考）*
