<?php
if (!defined('VIP_BOOTSTRAPPED')) { http_response_code(403); exit; }
/**
 * 默认配置 —— 多小程序共用后端的公共部分
 * 敏感项（每个小程序的 appsecret / offerId / appKey / pushToken）放在 config.local.php，已 gitignore
 * 加载顺序：config.php -> config.local.php（后者覆盖前者）
 */

return [
    // 数据库（共用一套库，所有业务表用 appid 隔离）
    'db' => [
        'host' => '127.0.0.1',
        'port' => 3306,
        'name' => 'wxmini_vip',
        'user' => 'root',
        'password' => '',
        'charset' => 'utf8mb4',
    ],

    // 后台管理员会话名（共用后端，唯一即可）
    'admin' => [
        'session_name' => 'WXMINI_VIP_ADMIN_SID',
        'push_token' => 'your_push_token', // 开源占位：消息推送 Token，需与 MP 后台一致
    ],

    // 支付环境：0 正式 / 1 沙箱
    'pay_env' => 0,

    // 会员档位（productId / goodsPrice 必须与 MP 后台虚拟支付道具配置完全一致）
    // days = 购买后在原有到期时间上顺延的天数
    'products' => [
        'week'  => ['productId' => 'LTD_WEEK_299',  'goodsPrice' => 299,  'days' => 7,   'name' => '周卡', 'priceText' => '¥2.99'],
        'month' => ['productId' => 'LTD_MONTH_599', 'goodsPrice' => 599,  'days' => 30,  'name' => '月卡', 'priceText' => '¥5.99'],
        'year'  => ['productId' => 'LTD_YEAR_1990', 'goodsPrice' => 1990, 'days' => 365, 'name' => '年卡', 'priceText' => '¥19.9'],
    ],

    // 每个小程序一条。新增小程序时，在这里（或 config.local.php）追加即可共用本后端。
    // 说明：
    //   appid     小程序 AppID，前端请求必须带它，服务端据此选择密钥做 code2Session
    //   appsecret 小程序密钥
    //   offerId   虚拟支付商户号（MP 后台「虚拟支付 → 基本配置」获取）
    //   appKey    虚拟支付签名密钥（同上，用于 paySig）
    //   pushToken 该小程序消息推送 Token（MP 后台「开发管理 → 消息推送」）
    'apps' => [
        'wx0f2aabe5a2b8f766' => [
            'name'      => '白天地图',
            'appid'     => 'wx0f2aabe5a2b8f766',
            'appsecret' => '88888888888888888888888888888888',
            'offerId'   => '8888888888', // 开源占位：请填入自己的虚拟支付 OfferID
            'appKey'    => '88888888888888888888888888888888', // 开源占位：请填入自己的虚拟支付 AppKey
            'pushToken' => 'your_push_token', // 开源占位：需与 MP 后台消息推送 Token 保持一致
        ],
        // 后期其它小程序照此追加，例如：
        // 'wxXXXXXXXXXXXXXXXX' => [
        //     'name' => '88888888', 'appid' => 'wxXXXXXXXXXXXXXXXX',
        //     'appsecret' => '...', 'offerId' => '...', 'appKey' => '...', 'pushToken' => '...',
        // ],
    ],

    // cURL CA 根证书路径。Windows PHP 常缺 CA 导致 code2Session 报
    // "SSL certificate problem: unable to get local issuer certificate"，务必配置。
    'wx' => [
        'caBundle' => '', // 例：'C:\\wwwroot\\wxmini-vip\\php-backend\\certs\\cacert.pem'
        'timeout'  => 10,
    ],
];
