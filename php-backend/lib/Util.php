<?php
namespace Lib;
if (!defined('VIP_BOOTSTRAPPED')) { http_response_code(403); exit; }

final class Util
{
    /** 读取 JSON 请求体，兼容表单 POST */
    public static function input()
    {
        static $parsed = null;
        if ($parsed !== null) return $parsed;
        $raw = file_get_contents('php://input');
        $data = [];
        if ($raw !== false && $raw !== '') {
            $json = json_decode($raw, true);
            if (is_array($json)) $data = $json;
        }
        if (empty($data)) $data = $_POST;
        if (empty($data) && isset($_GET)) $data = $_GET;
        $parsed = $data;
        return $data;
    }

    /**  merchants 订单号：时间戳 + 随机数 */
    public static function outTradeNo($appid = '')
    {
        $t = date('YmdHis');
        $rand = strtoupper(bin2hex(random_bytes(4)));
        return 'LT' . $t . $rand;
    }

    public static function json($data, $httpCode = 200)
    {
        http_response_code($httpCode);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($data, JSON_UNESCAPED_UNICODE);
        exit;
    }

    public static function ok($data = [], $extra = [])
    {
        self::json(array_merge(['code' => 0, 'msg' => 'ok'], $extra, ['data' => $data]));
    }

    public static function fail($msg = '请求失败', $code = 1, $httpCode = 200)
    {
        self::json(['code' => $code, 'msg' => $msg], $httpCode);
    }

    /** 简单日志到 php-backend/logs/ */
    public static function log($line)
    {
        try {
            $dir = dirname(__DIR__) . '/logs';
            if (!is_dir($dir)) @mkdir($dir, 0777, true);
            @file_put_contents($dir . '/app.log', '[' . date('Y-m-d H:i:s') . '] ' . $line . PHP_EOL, FILE_APPEND);
        } catch (\Throwable $e) { /* 忽略 */ }
    }
}
