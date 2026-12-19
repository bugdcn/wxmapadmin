<?php
/**
 * CLI 初始化：建表 + 初始化管理员 + 写入 apps 白名单
 * 用法：php php-backend/cli/init.php [admin] [password]
 * 需要先在 config.local.php 配好 db 连接。
 */
require_once dirname(__DIR__) . '/bootstrap.php';

use Lib\Config;
use Lib\Database;

echo "== 初始化数据库 ==\n";

try {
    // 只建表，不 CREATE DATABASE（避免权限不足）；库需预先存在
    $sql = file_get_contents(dirname(__DIR__) . '/sql/schema.sql');
    $pdo = Database::pdo();
    // 按分号切分并逐条执行，兼容 PDO 多语句差异
    $statements = array_filter(array_map('trim', explode(';', $sql)));
    foreach ($statements as $stmt) {
        if ($stmt === '') continue;
        $pdo->exec($stmt);
    }
    echo "[ok] 表结构已就绪\n";
} catch (\Throwable $e) {
    echo "[fail] 建表失败：" . $e->getMessage() . "\n";
    echo "提示：请先手动创建数据库 " . Config::path('db.name') . "，并确认账号有 CREATE 权限\n";
    exit(1);
}

// 管理员
$username = $argv[1] ?? 'admin';
$password = $argv[2] ?? 'admin123';
$hash = password_hash($password, PASSWORD_BCRYPT);
$exists = Database::one('SELECT id FROM admin_user WHERE username = ?', [$username]);
if ($exists) {
    Database::run('UPDATE admin_user SET password_hash = ?, created_at = NOW() WHERE username = ?', [$hash, $username]);
    echo "[ok] 管理员 $username 密码已重置为：$password\n";
} else {
    Database::run('INSERT INTO admin_user (username, password_hash, created_at) VALUES (?, ?, NOW())', [$username, $hash]);
    echo "[ok] 管理员已创建：$username / $password（登录后请立即改密）\n";
}

// apps 白名单
$apps = Config::path('apps', []);
foreach ($apps as $appid => $conf) {
    $name = $conf['name'] ?? '';
    $offerId = $conf['offerId'] ?? '';
    $existed = Database::one('SELECT id FROM apps WHERE appid = ?', [$appid]);
    if ($existed) {
        Database::run('UPDATE apps SET name = ?, offer_id = ?, updated_at = NOW() WHERE appid = ?', [$name, $offerId, $appid]);
    } else {
        Database::run('INSERT INTO apps (appid, name, offer_id, status, created_at, updated_at) VALUES (?, ?, ?, 1, NOW(), NOW())', [$appid, $name, $offerId]);
    }
    echo "[ok] 已登记小程序：$appid ($name)\n";
}

echo "== 完成 ==\n";
