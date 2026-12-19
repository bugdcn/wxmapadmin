<?php
/** 下单：POST {appid, code, product} -> 前端 wx.requestVirtualPayment 所需 payData */
require_once dirname(__DIR__) . '/bootstrap.php';

use Lib\Config;
use Lib\Util;
use Lib\Wechat;
use Lib\VipService;

try {
    $in = Util::input();
    $appid = isset($in['appid']) ? trim($in['appid']) : '';
    $code = isset($in['code']) ? trim($in['code']) : '';
    $product = isset($in['product']) ? trim($in['product']) : 'month';
    $app = Config::app($appid);
    if (!$app) Util::fail('未登记的小程序 appid', 1001);
    if ($code === '') Util::fail('缺少 code', 1002);

    $session = Wechat::code2Session($app['appid'], $app['appsecret'], $code);
    $payData = VipService::buy($app, $session['openid'], $session['session_key'], $product);
    Util::ok($payData);
} catch (\Throwable $e) {
    Util::log('buy error: ' . $e->getMessage());
    Util::fail($e->getMessage(), 500);
}
