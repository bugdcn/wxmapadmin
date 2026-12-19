<?php
/**
 * PHP 内置服务器路由：php -S localhost:8000 -t php-backend php-backend/router.php
 * 作用：省略 .php 时自动补后缀；禁止 Web 直接访问 config/lib/cli/sql/certs/logs
 */
$uri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$docRoot = realpath(__DIR__);
$path = $docRoot . $uri;

// 阻止敏感目录
foreach (['/config/', '/lib/', '/cli/', '/sql/', '/certs/', '/logs/', '/bootstrap.php'] as $deny) {
    if (strpos($uri, $deny) === 0) {
        http_response_code(404);
        echo 'Not Found';
        return true;
    }
}

// 真实存在的静态文件直接返回
if ($uri !== '/' && is_file($path)) {
    return false;
}

// 尝试补 .php
if (is_file($path . '.php')) {
    require $path . '.php';
    return true;
}

http_response_code(404);
echo 'Not Found';
return true;
