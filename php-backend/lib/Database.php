<?php
namespace Lib;
if (!defined('VIP_BOOTSTRAPPED')) { http_response_code(403); exit; }

use PDO;
use PDOException;

/** PDO 单例。所有业务表都带 appid 字段，共用一套库、按 appid 隔离。 */
final class Database
{
    private static $pdo = null;

    public static function pdo()
    {
        if (self::$pdo === null) {
            $db = Config::path('db');
            $dsn = sprintf(
                'mysql:host=%s;port=%d;dbname=%s;charset=%s',
                $db['host'], $db['port'], $db['name'], $db['charset']
            );
            try {
                self::$pdo = new PDO($dsn, $db['user'], $db['password'], [
                    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    PDO::ATTR_EMULATE_PREPARES => false,
                ]);
            } catch (PDOException $e) {
                http_response_code(500);
                header('Content-Type: application/json; charset=utf-8');
                echo json_encode([
                    'code' => 500,
                    'msg' => '数据库连接失败：' . $e->getMessage(),
                ], JSON_UNESCAPED_UNICODE);
                exit;
            }
        }
        return self::$pdo;
    }

    public static function run($sql, $params = [])
    {
        $stmt = self::pdo()->prepare($sql);
        $stmt->execute($params);
        return $stmt;
    }

    public static function one($sql, $params = [])
    {
        $stmt = self::run($sql, $params);
        return $stmt->fetch();
    }

    public static function all($sql, $params = [])
    {
        $stmt = self::run($sql, $params);
        return $stmt->fetchAll();
    }

    /**
     * 事务包装：回调收到 PDO 实例，正常返回则提交，抛异常则回滚后重抛。
     * @param callable $fn function(\PDO $pdo): mixed
     * @return mixed 回调的返回值
     */
    public static function transaction(callable $fn)
    {
        $pdo = self::pdo();
        $pdo->beginTransaction();
        try {
            $result = $fn($pdo);
            $pdo->commit();
            return $result;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }
}
