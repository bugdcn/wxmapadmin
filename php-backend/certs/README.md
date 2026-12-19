# CA 根证书（cacert.pem）

Windows 上的 PHP/cURL 常缺 CA 根证书，访问 `api.weixin.qq.com` 会报：

```
SSL certificate problem: unable to get local issuer certificate
```

导致 `code2Session` 失败、小程序提示「登录已过期请重新进入」。

## 处理步骤

1. 下载 CA 证书包：https://curl.se/ca/cacert.pem
   保存到本目录，文件名 `cacert.pem`。
2. 编辑 `config/config.local.php`，在 `wx` 数组里填服务器绝对路径：

```php
'wx' => [
    'caBundle' => 'C:\\wwwroot\\wxmini-vip\\php-backend\\certs\\cacert.pem',
    'timeout'  => 10,
],
```

3. 打开 `api/diag.php?ping=1` 验证，返回 `access_token ok` 即通过。

> `cacert.pem` 与 `config.local.php` 均已加入 `.gitignore`，不会进版本库。
