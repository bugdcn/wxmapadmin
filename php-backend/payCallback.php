<?php
/**
 * 虚拟支付发货推送回调（消息推送配置里的 URL，需带 .php）
 * 微信支付成功后推送：Event=xpay_goods_deliver_notify
 * 兼容 MP「数据格式：JSON / XML」：解析后按 appid 定位小程序 -> 幂等发货 -> 同格式返回 success
 */
require_once __DIR__ . '/bootstrap.php';

use Lib\Config;
use Lib\Util;
use Lib\VipService;

function xmlToArray($xml)
{
    $prev = libxml_use_internal_errors(true);
    $obj = simplexml_load_string($xml, 'SimpleXMLElement', LIBXML_NOCDATA);
    libxml_use_internal_errors($prev);
    if ($obj === false) return null;
    return json_decode(json_encode($obj), true);
}

function arrayToXml($arr)
{
    $xml = '<xml>';
    foreach ($arr as $k => $v) {
        $xml .= '<' . $k . '><![CDATA[' . $v . ']]></' . $k . '>';
    }
    $xml .= '</xml>';
    return $xml;
}

/** 兼容 MP 后台「数据格式：JSON / XML」两种推送 */
function parsePayload($raw, &$isJson)
{
    $trim = trim($raw);
    if ($trim !== '' && ($trim[0] === '{' || $trim[0] === '[')) {
        $json = json_decode($trim, true);
        if (is_array($json)) {
            $isJson = true;
            return $json;
        }
    }
    return xmlToArray($raw);
}

function reply($errCode = 0, $errMsg = 'success')
{
    global $isJson;
    if ($isJson) {
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['ErrCode' => $errCode, 'ErrMsg' => $errMsg], JSON_UNESCAPED_UNICODE);
        exit;
    }
    header('Content-Type: application/xml; charset=utf-8');
    echo arrayToXml(['ErrCode' => $errCode, 'ErrMsg' => $errMsg]);
    exit;
}

$isJson = false;
try {
    $raw = file_get_contents('php://input');
    Util::log('payCallback raw: ' . substr($raw, 0, 800));
    $data = parsePayload($raw, $isJson);

    // GET 校验（MP 后台保存消息推送 URL 时会发 echostr）
    if (empty($raw) && isset($_GET['echostr'])) {
        echo $_GET['echostr'];
        exit;
    }
    if (!is_array($data)) reply(1, 'invalid xml');

    $event = $data['Event'] ?? '';
    if ($event !== 'xpay_goods_deliver_notify') {
        reply(0, 'ignored'); // 其它事件（如退款）暂不处理，直接确认
    }

    // 签名校验：signature = sha1(token, timestamp, nonce)，token 取该小程序自己的配置
    $signature = $data['signature'] ?? ($_GET['signature'] ?? '');
    $timestamp = $data['timestamp'] ?? ($_GET['timestamp'] ?? '');
    $nonce = $data['nonce'] ?? ($_GET['nonce'] ?? '');

    // 从 attach / 订单号识别 appid；推送体里可能带 ToUserName(appid) 或 AppId
    $appid = '';
    // attach 通常原样透传，形如 appid=wx...&product=...
    $attach = '';
    if (isset($data['Attach'])) $attach = is_array($data['Attach']) ? '' : $data['Attach'];
    if (isset($data['attach'])) $attach = $attach ?: (is_array($data['attach']) ? '' : $data['attach']);
    if ($attach) {
        parse_str($attach, $params);
        if (!empty($params['appid'])) $appid = $params['appid'];
    }
    $outTradeNo = $data['OutTradeNo'] ?? '';
    if (!$appid && $outTradeNo) {
        $row = \Lib\Database::one('SELECT appid, attach FROM vip_order WHERE out_trade_no = ? LIMIT 1', [$outTradeNo]);
        if ($row) {
            $appid = $row['appid'];
            if (!$attach && $row['attach']) { parse_str($row['attach'], $params); }
        }
    }
    if (!$appid && !empty($data['ToUserName'])) $appid = $data['ToUserName'];
    if (!$appid && !empty($data['AppId'])) $appid = $data['AppId'];

    $app = Config::app($appid);
    if (!$app) {
        Util::log('payCallback unknown appid: ' . $appid);
        reply(1, 'unknown appid');
    }

    $token = $app['pushToken'] ?? Config::path('admin.push_token', '');
    if ($signature !== '' && $timestamp !== '' && $nonce !== '') {
        $signArr = [$token, $timestamp, $nonce];
        sort($signArr, SORT_STRING);
        $expect = sha1(implode('', $signArr));
        if (!hash_equals($expect, strtolower($signature))) {
            Util::log('payCallback bad signature');
            reply(1, 'bad signature');
        }
    }

    $openid = $data['OpenId'] ?? '';
    $wxOrderId = '';
    if (isset($data['WeChatPayInfo']['MchOrderNo'])) $wxOrderId = $data['WeChatPayInfo']['MchOrderNo'];
    if (!$wxOrderId && !empty($data['MchOrderNo'])) $wxOrderId = $data['MchOrderNo'];

    $productId = '';
    if (isset($data['GoodsInfo']['ProductId'])) $productId = $data['GoodsInfo']['ProductId'];
    if (!$productId && !empty($data['ProductId'])) $productId = $data['ProductId'];
    $quantity = isset($data['GoodsInfo']['Quantity']) ? (int)$data['GoodsInfo']['Quantity'] : 1;

    if (!$openid || !$outTradeNo) reply(1, 'missing openid/outTradeNo');
    if (!$wxOrderId) $wxOrderId = 'WX' . $outTradeNo; // 平台单号缺失时兜底，仍保证同一单幂等

    $result = VipService::deliver($appid, $openid, $outTradeNo, $wxOrderId, $productId, $quantity);
    Util::log('payCallback deliver: ' . json_encode($result, JSON_UNESCAPED_UNICODE));
    reply(0, 'success');
} catch (\Throwable $e) {
    Util::log('payCallback error: ' . $e->getMessage());
    reply(1, 'server error');
}
