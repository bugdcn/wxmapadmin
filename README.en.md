---
AIGC:
    Label: "1"
    ContentProducer: 001191440300708461136T1XGW3
    ProduceID: 56ed4884c4d878f871a1d937bb5c1c32_6f105cdffb9611f1b02d525400f8a581
    ReservedCode1: 4N4Oaard+YL8fBwiZxRS2MEBrnolMh6t4je0W+daatQcKXZjsNkg1n+qkx0u8alCCHKrONP52EZtr4xS5bo6zpUNRJ36fiKQSRWx0i9pSUwsJ/EbAUrC0+xffy/pXv1gvZQouVbtgEgeg63EvxjgTQqkhjDfxbx+VjjZZlXA3qbRVpycBoA/Z9Exid8=
    ContentPropagator: 001191440300708461136T1XGW3
    PropagateID: 56ed4884c4d878f871a1d937bb5c1c32_6f105cdffb9611f1b02d525400f8a581
    ReservedCode2: 4N4Oaard+YL8fBwiZxRS2MEBrnolMh6t4je0W+daatQcKXZjsNkg1n+qkx0u8alCCHKrONP52EZtr4xS5bo6zpUNRJ36fiKQSRWx0i9pSUwsJ/EbAUrC0+xffy/pXv1gvZQouVbtgEgeg63EvxjgTQqkhjDfxbx+VjjZZlXA3qbRVpycBoA/Z9Exid8=
---

[简体中文](README.md) | English

# Bai Di Map · WeChat Mini Program

A native WeChat Mini Program built on the AMap (Gaode) Web Service and QWeather APIs. It offers map browsing, route planning, nearby POI search and weather forecasts, together with a built-in membership system (WeChat virtual payment) and ad placements.

The frontend has zero dependencies and is written in native WXML / WXSS / JS. The backend is a standalone PHP + MySQL service.

## Features

| Page | Path | Description |
| --- | --- | --- |
| Map | `pages/map/index` | Satellite / live traffic toggle, geolocation, zoom, tap a POI to open details; satellite and traffic entries are gated by a rewarded video ad |
| Navigation | `pages/route/index`, `pages/route/result` | Origin and destination picker, driving / transit / walking plans with list and detail views, cruise mode support |
| Nearby | `pages/nearby/index` | Nearby POI search by category: dining, hotel, attraction, bank, cinema, bus, park, gas station, convenience store |
| POI detail | `pages/poi/index` | Basic POI information and photos |
| Weather | `pages/weather/index` | 24-hour and 7-day forecasts, weather descriptions mapped to QWeather icon codes |
| Mine | `pages/mine/index` | Membership center, mini program jump entries, settings |

Supporting modules:

- Ads (`utils/ad.js`): the interstitial ad shows after 30 seconds on first launch, then repeats every 60 seconds; a rewarded video gates the satellite map and live traffic and unlocks 60 seconds of use; no ads while a membership is active.
- Membership (`utils/vip.js`): local cache plus backend verification, supporting purchase and order re-query for re-delivery.
- Sharing (`utils/share.js`): share to WeChat chats and to Moments.
- Auto navigation (`utils/auto-navi.js`): continuous location tracking and state handling in cruise mode.

## Tech stack

| Layer | Choice |
| --- | --- |
| Frontend | Native WeChat Mini Program framework (WXML / WXSS / JS), base library 2.32.3 |
| Map and search | AMap Open Platform Web Service (geocoding, POI search, routing, weather) |
| Weather icons | QWeather icon code system plus local PNG assets |
| Backend | PHP 7.0+ / MySQL 5.7+, plain PDO, no framework |
| Payment | WeChat Mini Program virtual payment (goods delivery push callback) |

## Project structure

```
.
├── app.js / app.json / app.wxss     Entry point and global styles
├── config/
│   └── index.js                     All configurable values: map key, weather key, API base URL, AppID, ad units
├── pages/                           Pages (map, route, nearby, POI detail, weather, mine)
├── services/                        Data layer: location / place / route / user / weather
├── utils/                           Shared helpers: request, ads, membership, sharing, geo formatting, icon mapping
├── assets/                          Images (tab bar, map, route, nearby, weather icons, mini program icons)
├── tools/                           Development self-check scripts, not bundled
├── php-backend/                     Membership and payment backend
│   ├── api/                         Endpoints called by the frontend
│   ├── admin/                       Admin console
│   ├── lib/                         Config, database, WeChat API, membership service, auth
│   ├── config/                      config.php (template) and config.local.php (local, gitignored)
│   ├── sql/schema.sql               Table schema
│   └── payCallback.php              Virtual payment delivery push callback
├── docs/                            Documentation images
├── LICENSE                          MIT
├── README.md                        Chinese
└── README.en.md                     English
```

## Getting started

### 1. Import the project

Open this folder in WeChat DevTools and replace `appid` in `project.config.json` with your own Mini Program AppID.

### 2. Configure the frontend

Edit `config/index.js`. Every sensitive value in this repository is a placeholder and must be replaced with your own:

| Option | Meaning | Where to get it |
| --- | --- | --- |
| `AMAP_KEY` | AMap Open Platform Web Service key | AMap Open Platform console, service type "Web Service" |
| `QWEATHER_KEY` | QWeather key | QWeather console |
| `tencent.subkey` | Tencent Location Service key (optional) | Tencent Location Service console |
| `API_BASE_URL` | Backend API base URL | Your own domain, HTTPS only, added to the Mini Program request allowlist |
| `APPID` | Mini Program AppID | WeChat MP platform |
| `ADS.interstitialId` / `nativeIds` / `rewardId` | Ad unit IDs | WeChat MP platform, Traffic Monetization |

The AMap key requires `https://restapi.amap.com` to be added to the Mini Program request allowlist.

### 3. Deploy the backend

1. Create a database and import `php-backend/sql/schema.sql`.
2. Copy `php-backend/config/config.php` to `php-backend/config/config.local.php`, then fill in the database credentials, the Mini Program appsecret, the virtual payment offerId / appKey and the message push token.
3. Point the site root at `php-backend`, or use the PHP built-in server for local debugging:

   ```bash
   php -S localhost:8000 -t php-backend php-backend/router.php
   ```

4. `certs/cacert.pem` is the CA root bundle. PHP on Windows often lacks CA certificates, which makes `code2Session` fail with `SSL certificate problem`; point `wx.caBundle` at the absolute path of this file.
5. In WeChat MP platform, set the message push callback URL to `payCallback.php` under Development → Message Push.

### 4. Create the admin account

```bash
php php-backend/cli/init.php <username> <password>
```

## Backend API

| Endpoint | Method | Description |
| --- | --- | --- |
| `/api/vip/info` | POST | Takes appid and code, returns membership status, expiry, level and openid |
| `/api/vip/buy` | POST | Takes appid, code and product plan, returns the payData required by `wx.requestVirtualPayment` |
| `/api/vip/queryOrder` | POST | Looks up an order by order number and re-delivers the membership |
| `/api/diag` | GET | Config self-check: keys ready, access_token obtainable |
| `/payCallback.php` | POST | Virtual payment goods delivery push callback |

Membership plans (weekly / monthly / yearly) are defined in `products` inside `config.php`. `productId` and `goodsPrice` must match the virtual payment item configuration in WeChat MP platform exactly.

To share one backend across several Mini Programs, append entries to `apps` keyed by AppID. The frontend sends its appid with each request and the backend selects the matching credentials.

## Development helpers

```bash
node tools/check.js   # Project self-check: ad code placement, config placeholders, asset references
node tools/smoke.js   # Data layer smoke test: mocks the wx.* environment and calls the real APIs to verify parsing
```

Both scripts are for development only and are not bundled into the Mini Program.

## Preview

Scan the code in WeChat to try the Mini Program (a WeChat Mini Program code generated from the MP platform):

![Mini Program code](docs/preview.png)
 

## Support the author

If this project helps you, you can scan the code to buy the author a coffee.

![Donation code](docs/reward.jpg)

## License

Released under the [MIT License](LICENSE).

## Disclaimer

- Map, routing, POI and weather data come from AMap Open Platform and QWeather. Apply for your own keys and follow each provider's terms of use and quota limits.
- All keys, AppIDs, merchant IDs and database credentials in this repository are placeholders and must be replaced with your own before production deployment.
- Virtual payment requires a business entity; individual developer accounts cannot enable it.
- Ad placements and membership features are subject to platform review rules. Make sure your setup complies with WeChat Mini Program operational guidelines.

---

*This document was generated with AI assistance and is for reference only.*
