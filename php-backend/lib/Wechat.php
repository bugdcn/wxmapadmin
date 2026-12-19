<?php
namespace Lib;
if (!defined('VIP_BOOTSTRAPPED')) { http_response_code(403); exit; }

/**
 * 微信接口封装：code2Session / access_token
 * 支持 cURL 与 allow_url_fopen 两种方式；可配置 CA 根证书，
 * 解决 Windows PHP "SSL certificate problem: unable to get local issuer certificate"。
 */
final class Wechat
{
    /** code 换 openid + session_key */
    public static function code2Session($appid, $appsecret, $code)
    {
        $url = 'https://api.weixin.qq.com/sns/jscode2session'
            . '?appid=' . rawurlencode($appid)
            . '&secret=' . rawurlencode($appsecret)
            . '&js_code=' . rawurlencode($code)
            . '&grant_type=authorization_code';
        $raw = self::httpGet($url);
        $data = json_decode($raw, true);
        if (!is_array($data)) {
            throw new \RuntimeException('微信接口返回非 JSON：' . substr($raw, 0, 200));
        }
        if (isset($data['errcode']) && $data['errcode'] != 0) {
            throw new \RuntimeException('微信登录失败：' . ($data['errmsg'] ?? ('errcode ' . $data['errcode'])));
        }
        if (empty($data['openid'])) {
            throw new \RuntimeException('微信未返回 openid');
        }
        return $data;
    }

    /** 获取 access_token（虚拟支付查单等接口用） */
    public static function accessToken($appid, $appsecret)
    {
        $url = 'https://api.weixin.qq.com/cgi-bin/token'
            . '?grant_type=client_credential'
            . '&appid=' . rawurlencode($appid)
            . '&secret=' . rawurlencode($appsecret);
        $raw = self::httpGet($url);
        $data = json_decode($raw, true);
        if (!is_array($data) || empty($data['access_token'])) {
            throw new \RuntimeException('获取 access_token 失败：' . substr($raw, 0, 200));
        }
        return $data['access_token'];
    }

    /** 通用 GET。优先 cURL，缺失时回退 file_get_contents。 */
    public static function httpGet($url)
    {
        $ca = Config::path('wx.caBundle', '');
        if (function_exists('curl_init')) {
            $ch = curl_init();
            curl_setopt_array($ch, [
                CURLOPT_URL => $url,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => (int)Config::path('wx.timeout', 10),
                CURLOPT_SSL_VERIFYPEER => true,
                CURLOPT_SSL_VERIFYHOST => 2,
            ]);
            if (!empty($ca) && is_file($ca)) curl_setopt($ch, CURLOPT_CAINFO, $ca);
            $body = curl_exec($ch);
            $err = curl_error($ch);
            curl_close($ch);
            if ($body === false) throw new \RuntimeException('cURL 请求失败：' . $err);
            return $body;
        }

        $ctx = stream_context_create(['http' => ['timeout' => (int)Config::path('wx.timeout', 10)]]);
        $body = @file_get_contents($url, false, $ctx);
        if ($body === false) throw new \RuntimeException('HTTPS 请求失败，请启用 cURL 或 openssl');
        return $body;
    }

    /** 通用 POST（JSON body） */
    public static function httpPostJson($url, array $payload)
    {
        $body = json_encode($payload, JSON_UNESCAPED_UNICODE);
        $ca = Config::path('wx.caBundle', '');
        if (function_exists('curl_init')) {
            $ch = curl_init();
            curl_setopt_array($ch, [
                CURLOPT_URL => $url,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => $body,
                CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
                CURLOPT_TIMEOUT => (int)Config::path('wx.timeout', 10),
                CURLOPT_SSL_VERIFYPEER => true,
                CURLOPT_SSL_VERIFYHOST => 2,
            ]);
            if (!empty($ca) && is_file($ca)) curl_setopt($ch, CURLOPT_CAINFO, $ca);
            $res = curl_exec($ch);
            $err = curl_error($ch);
            curl_close($ch);
            if ($res === false) throw new \RuntimeException('cURL 请求失败：' . $err);
            return $res;
        }
        $ctx = stream_context_create(['http' => [
            'method' => 'POST', 'header' => 'Content-Type: application/json',
            'content' => $body, 'timeout' => (int)Config::path('wx.timeout', 10),
        ]]);
        $res = @file_get_contents($url, false, $ctx);
        if ($res === false) throw new \RuntimeException('HTTPS 请求失败');
        return $res;
    }
}
