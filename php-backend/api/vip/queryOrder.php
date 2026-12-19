<?php
/** 查单补发：POST {appid, code, outTradeNo} -> {paid, vip} */
require_once dirname(__DIR__) . '/bootstrap.php';

use Lib\Config;
use Lib\Util;
use Lib\Wechat;
use Lib\VipService;

try {
    $in = Util::input();
    $appid = isset($in['appid']) ? trim($in['appid']) : '';
    $code = isset($in['code']) ? trim($in['code']) : '';
    $outTradeNo = isset($in['outTradeNo']) ? trim($in['outTradeNo']) : '';
    $app = Config::app($appid);
    if (!$app) Util::fail('未登记的小程序 appid', 1001);
    if ($code === '' || $outTradeNo === '') Util::fail('缺少 code 或 outTradeNo', 1002);

    $session = Wechat::code2Session($app['appid'], $app['appsecret'], $code);
    $result = VipService::queryOrder($app, $session['openid'], $session['session_key'], $outTradeNo);
    Util::ok($result);
} catch (\Throwable $e) {
    Util::log('queryOrder error: ' . $e->getMessage());
    Util::fail($e->getMessage(), 500);
}
