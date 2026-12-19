<?php
namespace Lib;
if (!defined('VIP_BOOTSTRAPPED')) { http_response_code(403); exit; }

/** 配置加载：config.php 打底，config.local.php 深度覆盖 */
final class Config
{
    private static $data = null;

    public static function get()
    {
        if (self::$data === null) {
            $base = require dirname(__DIR__) . '/config/config.php';
            $localPath = dirname(__DIR__) . '/config/config.local.php';
            $local = is_file($localPath) ? require $localPath : [];
            self::$data = self::deepMerge($base, $local);
        }
        return self::$data;
    }

    /** 点路径读取，如 Config::path('db.name') */
    public static function path($path, $default = null)
    {
        $cur = self::get();
        foreach (explode('.', $path) as $seg) {
            if (!is_array($cur) || !array_key_exists($seg, $cur)) return $default;
            $cur = $cur[$seg];
        }
        return $cur;
    }

    /** 取某个小程序的配置，未登记返回 null */
    public static function app($appid)
    {
        $apps = self::path('apps', []);
        if (!is_string($appid) || !isset($apps[$appid])) return null;
        return $apps[$appid];
    }

    private static function deepMerge($base, $override)
    {
        $out = $base;
        foreach ($override as $k => $v) {
            if (is_array($v) && isset($out[$k]) && is_array($out[$k])) {
                $out[$k] = self::deepMerge($out[$k], $v);
            } else {
                $out[$k] = $v;
            }
        }
        return $out;
    }
}
