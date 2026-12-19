<?php
/** 会员状态：POST {appid, code} -> {vip, vipExpire, level, openid} */
require_once dirname(__DIR__) . '/bootstrap.php';

use Lib\Config;
use Lib\Util;
use Lib\Wechat;
use Lib\VipService;

try {
    $in = Util::input();
    $appid = isset($in['appid']) ? trim($in['appid']) : '';
    $code = isset($in['code']) ? trim($in['code']) : '';
    $app = Config::app($appid);
    if (!$app) Util::fail('未登记的小程序 appid', 1001);
    if ($code === '') Util::fail('缺少 code', 1002);

    $session = Wechat::code2Session($app['appid'], $app['appsecret'], $code);
    $openid = $session['openid'];
    $vip = VipService::info($appid, $openid);
    $vip['openid'] = $openid;
    Util::ok($vip);
} catch (\Throwable $e) {
    Util::log('info error: ' . $e->getMessage());
    Util::fail($e->getMessage(), 500);
}
