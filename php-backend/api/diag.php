<?php
/** 诊断接口：浏览器打开，检查 PHP/扩展/DB/各小程序微信密钥连通性 */
require_once dirname(__DIR__) . '/bootstrap.php';

use Lib\Config;
use Lib\Wechat;

header('Content-Type: application/json; charset=utf-8');
$out = [
    'php' => PHP_VERSION,
    'curl' => function_exists('curl_init'),
    'allow_url_fopen' => (bool)ini_get('allow_url_fopen'),
    'db_name' => Config::path('db.name'),
    'db' => 'fail',
    'apps' => [],
];

try {
    // 独立建连，避免 Database::pdo() 失败时直接 exit 导致诊断中断
    $db = Config::path('db');
    $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=%s',
        $db['host'], $db['port'], $db['name'], $db['charset']);
    $pdo = new \PDO($dsn, $db['user'], $db['password']);
    $pdo->query('SELECT 1');
    $out['db'] = 'ok';
} catch (\Throwable $e) {
    $out['db'] = 'fail: ' . $e->getMessage();
}

foreach (Config::path('apps', []) as $appid => $conf) {
    $item = [
        'name' => $conf['name'] ?? '',
        'appid' => $appid,
        'appid_ok' => strlen($appid) === 18,
        'secret_set' => !empty($conf['appsecret']),
        'secret_len' => strlen($conf['appsecret'] ?? ''),
        'secret_md5_8' => !empty($conf['appsecret']) ? substr(md5($conf['appsecret']), 0, 8) : '',
        'offer_set' => !empty($conf['offerId']),
        'appkey_set' => !empty($conf['appKey']),
        'token' => $conf['pushToken'] ?? '',
        'code2session' => 'skip',
    ];
    // ?ping=1 时实测 access_token（验证密钥 + 网络 + CA）
    if (isset($_GET['ping']) && !empty($conf['appsecret'])) {
        try {
            Wechat::accessToken($appid, $conf['appsecret']);
            $item['code2session'] = 'access_token ok';
        } catch (\Throwable $e) {
            $item['code2session'] = 'fail: ' . $e->getMessage();
        }
    }
    $out['apps'][$appid] = $item;
}

echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
