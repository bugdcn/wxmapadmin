<?php
/** 公共引导：引入自动加载 + 关闭错误外泄 */
if (!defined('VIP_BOOTSTRAPPED')) define('VIP_BOOTSTRAPPED', true);
require_once __DIR__ . '/lib/Config.php';
require_once __DIR__ . '/lib/Database.php';
require_once __DIR__ . '/lib/Util.php';
require_once __DIR__ . '/lib/Wechat.php';
require_once __DIR__ . '/lib/VipService.php';

spl_autoload_register(function ($class) {
    $prefix = 'Lib\\';
    if (strpos($class, $prefix) !== 0) return;
    $rel = substr($class, strlen($prefix));
    $file = __DIR__ . '/lib/' . str_replace('\\', '/', $rel) . '.php';
    if (is_file($file)) require_once $file;
});

// 生产环境关闭错误显示，避免泄露路径/密钥
@ini_set('display_errors', '0');
// 不显示但必须落盘，否则 500 时页面全白、无从排查
@ini_set('log_errors', '1');
@ini_set('error_log', __DIR__ . '/logs/php_error.log');
