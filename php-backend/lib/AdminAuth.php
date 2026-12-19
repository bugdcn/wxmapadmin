<?php
namespace Lib;
if (!defined('VIP_BOOTSTRAPPED')) { http_response_code(403); exit; }

/** 后台鉴权：session + CSRF */
final class AdminAuth
{
    public static function start()
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_name(Config::path('admin.session_name', 'WXMINI_VIP_ADMIN_SID'));
            session_start();
        }
    }

    public static function logged()
    {
        self::start();
        return !empty($_SESSION['admin_user']);
    }

    public static function requireLogin()
    {
        if (!self::logged()) {
            header('Location: index.php?action=login');
            exit;
        }
    }

    public static function login($user, $pass)
    {
        $row = Database::one('SELECT * FROM admin_user WHERE username = ?', [$user]);
        if (!$row || !password_verify($pass, $row['password_hash'])) return false;
        self::start();
        session_regenerate_id(true);
        $_SESSION['admin_user'] = $row['username'];
        return true;
    }

    public static function logout()
    {
        self::start();
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $p = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
        }
        session_destroy();
    }

    public static function csrfToken()
    {
        self::start();
        if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(16));
        return $_SESSION['csrf'];
    }

    public static function checkCsrf($token)
    {
        self::start();
        return is_string($token) && !empty($_SESSION['csrf']) && hash_equals($_SESSION['csrf'], $token);
    }

    public static function changePassword($old, $new)
    {
        self::start();
        $user = $_SESSION['admin_user'];
        $row = Database::one('SELECT password_hash FROM admin_user WHERE username = ?', [$user]);
        if (!$row || !password_verify($old, $row['password_hash'])) return '原密码不正确';
        if (strlen($new) < 6) return '新密码至少 6 位';
        Database::run('UPDATE admin_user SET password_hash = ? WHERE username = ?', [password_hash($new, PASSWORD_BCRYPT), $user]);
        return true;
    }
}
