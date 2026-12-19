<?php
/**
 * 网页管理后台（多租户）：概览 / 用户 / 订单 / 退款 / 改密
 * 可按 appid 筛选；待付订单支持手动开通补发会员。
 */
require_once dirname(__DIR__) . '/bootstrap.php';

use Lib\Config;
use Lib\Database;
use Lib\AdminAuth;
use Lib\Util;

AdminAuth::start();
$action = $_GET['action'] ?? '';

/* ---------- 登录 ---------- */
if ($action === 'login' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    if (AdminAuth::checkCsrf($_POST['csrf'] ?? '') && AdminAuth::login($_POST['username'] ?? '', $_POST['password'] ?? '')) {
        header('Location: index.php'); exit;
    }
    $loginError = '账号或密码错误';
}
if ($action === 'logout') { AdminAuth::logout(); header('Location: index.php?action=login'); exit; }

if (!AdminAuth::logged()) {
    $csrf = AdminAuth::csrfToken();
?>
<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>后台登录</title><style>body{font-family:-apple-system,Segoe UI,sans-serif;background:#f2f3f5;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0}
.box{background:#fff;padding:32px;border-radius:12px;width:340px;box-shadow:0 8px 30px rgba(0,0,0,.08)}h1{font-size:20px;margin:0 0 20px}label{display:block;margin:12px 0 6px;font-size:14px}
input{width:100%;padding:10px;box-sizing:border-box;border:1px solid #ddd;border-radius:6px}button{width:100%;margin-top:20px;padding:12px;background:#2a6be0;color:#fff;border:0;border-radius:6px;font-size:16px}
.err{color:#e54545;font-size:14px;margin-top:12px}</style></head><body>
<div class="box"><h1>VIP 共用后端 · 登录</h1>
<?php if (!empty($loginError)): ?><div class="err"><?php echo $loginError; ?></div><?php endif; ?>
<form method="post" action="index.php?action=login">
<input type="hidden" name="csrf" value="<?php echo $csrf; ?>">
<label>账号</label><input name="username" required>
<label>密码</label><input type="password" name="password" required>
<button type="submit">登录</button></form></div></body></html>
<?php
    exit;
}

/* ---------- 业务操作 ---------- */
$notice = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST' && AdminAuth::checkCsrf($_POST['csrf'] ?? '')) {
    $op = $_POST['op'] ?? '';
    try {
        if ($op === 'chpwd') {
            $r = AdminAuth::changePassword($_POST['old'] ?? '', $_POST['new'] ?? '');
            $notice = $r === true ? '密码已修改' : $r;
        } elseif ($op === 'setvip') {
            $id = (int)($_POST['id'] ?? 0);
            $days = (int)($_POST['days'] ?? 0);
            $row = Database::one('SELECT * FROM vip_user WHERE id = ?', [$id]);
            if ($row && $days > 0) {
                $base = (int)$row['vip_expire'] > time() ? (int)$row['vip_expire'] : time();
                Database::run('UPDATE vip_user SET vip_expire = ?, updated_at = NOW() WHERE id = ?', [$base + $days * 86400, $id]);
                $notice = "已为用户延长 $days 天会员";
            } else {
                $notice = '用户不存在或天数无效';
            }
        } elseif ($op === 'markpay') {
            $id = (int)($_POST['id'] ?? 0);
            $order = Database::one('SELECT * FROM vip_order WHERE id = ?', [$id]);
            if (!$order) {
                $notice = '订单不存在，请刷新后重试';
            } elseif ((int)$order['status'] !== 0) {
                $notice = '该订单当前状态为「' . (['待付', '已付', '已退'][(int)$order['status']] ?? '未知') . '」，非待付状态，无需标记开通';
            } else {
                // 第 4 个参数传空串：后台人工标记没有平台单号，不能伪造 'M'.out_trade_no
                $r = \Lib\VipService::deliver(
                    $order['appid'], $order['openid'], $order['out_trade_no'], '',
                    $order['product_id'], $order['quantity']
                );
                $notice = !empty($r['delivered']) ? '已标记开通并补发会员' : '该订单已开通，无需重复操作';
            }
        } elseif ($op === 'review') {
            Database::run('UPDATE refund_log SET reviewed = 1 WHERE id = ?', [(int)($_POST['id'] ?? 0)]);
            $notice = '已标记复核';
        }
    } catch (\Throwable $e) {
        \Lib\Util::log('admin op 失败 op=' . $op . ' err=' . $e->getMessage());
        $notice = '操作失败：' . $e->getMessage();
    }
}

$view = $_GET['view'] ?? 'dash';
$filterAppid = $_GET['appid'] ?? '';
$apps = Config::path('apps', []);
$csrf = AdminAuth::csrfToken();

/* ---------- 数据查询 ---------- */
$whereApp = $filterAppid !== '' ? ' WHERE appid = :appid' : '';
$params = $filterAppid !== '' ? [':appid' => $filterAppid] : [];

if ($view === 'dash') {
    // 同一个 :appid 命名占位符不能重复用（PDO 关闭模拟预处理会报 HY093），统一改位置占位符
    $flt = $filterAppid ? " AND appid=?" : "";
    $stats = Database::one(
        "SELECT
           (SELECT COUNT(*) FROM vip_user WHERE 1=1" . $flt . ") AS users,
           (SELECT COUNT(*) FROM vip_user WHERE vip_expire > UNIX_TIMESTAMP()" . $flt . ") AS vips,
           (SELECT COUNT(*) FROM vip_order WHERE status=1" . $flt . ") AS orders,
           (SELECT COALESCE(SUM(goods_price),0) FROM vip_order WHERE status=1" . $flt . ") AS revenue,
           (SELECT COUNT(*) FROM refund_log WHERE 1=1" . $flt . ") AS refunds",
        $filterAppid ? array_fill(0, 5, $filterAppid) : []
    );
    $recent = Database::all(
        "SELECT appid, out_trade_no, product_key, goods_price, status, paid_at, created_at
         FROM vip_order WHERE 1=1" . $flt . " ORDER BY id DESC LIMIT 10",
        $filterAppid ? [$filterAppid] : []
    );
} elseif ($view === 'users') {
    $kw = trim($_GET['kw'] ?? '');
    $sql = 'SELECT * FROM vip_user';
    $cond = []; $p = [];
    if ($filterAppid !== '') { $cond[] = 'appid = :appid'; $p[':appid'] = $filterAppid; }
    if ($kw !== '') { $cond[] = 'openid LIKE :kw'; $p[':kw'] = "%$kw%"; }
    if ($cond) $sql .= ' WHERE ' . implode(' AND ', $cond);
    $sql .= ' ORDER BY id DESC LIMIT 100';
    $rows = Database::all($sql, $p);
} elseif ($view === 'orders') {
    $kw = trim($_GET['kw'] ?? '');
    $sql = 'SELECT * FROM vip_order';
    $cond = []; $p = [];
    if ($filterAppid !== '') { $cond[] = 'appid = :appid'; $p[':appid'] = $filterAppid; }
    if ($kw !== '') { $cond[] = '(out_trade_no LIKE :kw OR openid LIKE :kw)'; $p[':kw'] = "%$kw%"; }
    if ($cond) $sql .= ' WHERE ' . implode(' AND ', $cond);
    $sql .= ' ORDER BY id DESC LIMIT 100';
    $rows = Database::all($sql, $p);
} elseif ($view === 'refunds') {
    $rows = Database::all('SELECT * FROM refund_log' . $whereApp . ' ORDER BY id DESC LIMIT 100', $params);
}
?>
<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>VIP 管理后台</title><style>
body{font-family:-apple-system,Segoe UI,sans-serif;margin:0;background:#f2f3f5;color:#222}
header{background:#2a6be0;color:#fff;padding:14px 22px;display:flex;justify-content:space-between;align-items:center}
header b{font-size:17px}header a{color:#fff;text-decoration:none;font-size:14px;margin-left:16px}
.wrap{max-width:1100px;margin:20px auto;padding:0 16px}
.nav a{display:inline-block;padding:8px 14px;margin-right:6px;border-radius:6px;text-decoration:none;color:#333;background:#fff}
.nav a.on{background:#2a6be0;color:#fff}
.bar{background:#fff;padding:12px 14px;border-radius:8px;margin:14px 0;display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.bar select,.bar input{padding:7px;border:1px solid #ddd;border-radius:5px}.bar button{padding:7px 14px;background:#2a6be0;color:#fff;border:0;border-radius:5px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:14px 0}
.card{background:#fff;padding:18px;border-radius:8px}.card .n{font-size:26px;font-weight:700;color:#2a6be0}.card .t{font-size:13px;color:#888;margin-top:6px}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden;font-size:14px}
th,td{padding:10px 12px;text-align:left;border-bottom:1px solid #f0f0f0}th{background:#fafbfc;color:#666}
.tag{padding:2px 8px;border-radius:10px;font-size:12px}.s0{background:#fff3cd;color:#a67c00}.s1{background:#d4edda;color:#1b7a3d}.s2{background:#f8d7da;color:#a33}
.msg{background:#e7f3ff;padding:10px 14px;border-radius:6px;margin:12px 0}
form.inline{display:inline}form.inline input{padding:4px 6px;width:80px;border:1px solid #ddd;border-radius:4px}
form.inline button{padding:4px 10px;background:#2a6be0;color:#fff;border:0;border-radius:4px;cursor:pointer}
.box{background:#fff;padding:20px;border-radius:8px;max-width:420px}
</style></head><body>
<header><b>VIP 共用后端 · 管理后台</b><div><a href="index.php">概览</a><a href="index.php?action=logout">退出</a></div></header>
<div class="wrap">
<?php if ($notice): ?><div class="msg"><?php echo htmlspecialchars($notice); ?></div><?php endif; ?>
<div class="nav">
<a class="<?php echo $view==='dash'?'on':'';?>" href="index.php?view=dash">概览</a>
<a class="<?php echo $view==='users'?'on':'';?>" href="index.php?view=users">用户</a>
<a class="<?php echo $view==='orders'?'on':'';?>" href="index.php?view=orders">订单</a>
<a class="<?php echo $view==='refunds'?'on':'';?>" href="index.php?view=refunds">退款</a>
<a class="<?php echo $view==='pwd'?'on':'';?>" href="index.php?view=pwd">修改密码</a>
</div>
<form class="bar" method="get">
<input type="hidden" name="view" value="<?php echo htmlspecialchars($view); ?>">
<label>小程序：</label><select name="appid" onchange="this.form.submit()">
<option value="">全部</option>
<?php foreach ($apps as $aid => $conf): ?>
<option value="<?php echo htmlspecialchars($aid); ?>" <?php echo $filterAppid===$aid?'selected':'';?>><?php echo htmlspecialchars($conf['name'] ?? $aid); ?></option>
<?php endforeach; ?>
</select>
<?php if ($view === 'users' || $view === 'orders'): ?>
<input name="kw" placeholder="搜索 openid / 订单号" value="<?php echo htmlspecialchars($_GET['kw'] ?? ''); ?>">
<button type="submit">搜索</button>
<?php endif; ?>
</form>

<?php if ($view === 'dash'): ?>
<div class="cards">
<div class="card"><div class="n"><?php echo $stats['users']; ?></div><div class="t">用户数</div></div>
<div class="card"><div class="n"><?php echo $stats['vips']; ?></div><div class="t">有效会员</div></div>
<div class="card"><div class="n"><?php echo $stats['orders']; ?></div><div class="t">成交订单</div></div>
<div class="card"><div class="n">¥<?php echo number_format($stats['revenue']/100, 2); ?></div><div class="t">成交额</div></div>
<div class="card"><div class="n"><?php echo $stats['refunds']; ?></div><div class="t">退款记录</div></div>
</div>
<h3>最近订单</h3>
<table><tr><th>小程序</th><th>订单号</th><th>档位</th><th>金额</th><th>状态</th><th>时间</th></tr>
<?php foreach ($recent as $r): ?>
<tr><td><?php echo htmlspecialchars($apps[$r['appid']]['name'] ?? $r['appid']); ?></td>
<td><?php echo htmlspecialchars($r['out_trade_no']); ?></td>
<td><?php echo htmlspecialchars($r['product_key']); ?></td>
<td>¥<?php echo number_format($r['goods_price']/100,2); ?></td>
<td><span class="tag s<?php echo $r['status']; ?>"><?php echo ['待付','已付','已退'][$r['status']] ?? '?'; ?></span></td>
<td><?php echo htmlspecialchars($r['created_at']); ?></td></tr>
<?php endforeach; ?></table>

<?php elseif ($view === 'users'): ?>
<table><tr><th>小程序</th><th>OpenID</th><th>档位</th><th>到期</th><th>操作</th></tr>
<?php foreach ($rows as $r): ?>
<tr><td><?php echo htmlspecialchars($apps[$r['appid']]['name'] ?? $r['appid']); ?></td>
<td><?php echo htmlspecialchars(substr($r['openid'],0,20)); ?>…</td>
<td><?php echo htmlspecialchars($r['level']); ?></td>
<td><?php echo $r['vip_expire']>time()?date('Y-m-d H:i',$r['vip_expire']):'已过期'; ?></td>
<td><form class="inline" method="post"><input type="hidden" name="csrf" value="<?php echo $csrf; ?>"><input type="hidden" name="op" value="setvip"><input type="hidden" name="id" value="<?php echo $r['id']; ?>"><input name="days" type="number" value="30" min="1"><button>延长天</button></form></td>
</tr><?php endforeach; ?></table>

<?php elseif ($view === 'orders'): ?>
<table><tr><th>小程序</th><th>订单号</th><th>OpenID</th><th>档位</th><th>金额</th><th>状态</th><th>操作</th></tr>
<?php foreach ($rows as $r): ?>
<tr><td><?php echo htmlspecialchars($apps[$r['appid']]['name'] ?? $r['appid']); ?></td>
<td><?php echo htmlspecialchars($r['out_trade_no']); ?></td>
<td><?php echo htmlspecialchars(substr($r['openid'],0,16)); ?></td>
<td><?php echo htmlspecialchars($r['product_key']); ?></td>
<td>¥<?php echo number_format($r['goods_price']/100,2); ?></td>
<td><span class="tag s<?php echo $r['status']; ?>"><?php echo ['待付','已付','已退'][$r['status']] ?? '?'; ?></span></td>
<td><?php if ((int)$r['status']===0): ?><form class="inline" method="post" action="index.php?view=orders"><input type="hidden" name="csrf" value="<?php echo $csrf; ?>"><input type="hidden" name="op" value="markpay"><input type="hidden" name="id" value="<?php echo $r['id']; ?>"><button>标记开通</button></form><?php else: ?>-<?php endif; ?></td>
</tr><?php endforeach; ?></table>

<?php elseif ($view === 'refunds'): ?>
<table><tr><th>小程序</th><th>订单号</th><th>金额</th><th>时间</th><th>复核</th></tr>
<?php foreach ($rows as $r): ?>
<tr><td><?php echo htmlspecialchars($apps[$r['appid']]['name'] ?? $r['appid']); ?></td>
<td><?php echo htmlspecialchars($r['out_trade_no']); ?></td>
<td>¥<?php echo number_format($r['amount']/100,2); ?></td>
<td><?php echo htmlspecialchars($r['created_at']); ?></td>
<td><?php if (!$r['reviewed']): ?><form class="inline" method="post"><input type="hidden" name="csrf" value="<?php echo $csrf; ?>"><input type="hidden" name="op" value="review"><input type="hidden" name="id" value="<?php echo $r['id']; ?>"><button>标记复核</button></form><?php else: ?>已复核<?php endif; ?></td>
</tr><?php endforeach; ?></table>

<?php elseif ($view === 'pwd'): ?>
<div class="box"><h3>修改密码</h3>
<form method="post"><input type="hidden" name="csrf" value="<?php echo $csrf; ?>"><input type="hidden" name="op" value="chpwd">
<label>原密码</label><input name="old" type="password" required style="width:100%;padding:8px;margin:6px 0">
<label>新密码（至少 6 位）</label><input name="new" type="password" required style="width:100%;padding:8px;margin:6px 0">
<button style="margin-top:12px;padding:10px 18px;background:#2a6be0;color:#fff;border:0;border-radius:6px">保存</button></form></div>
<?php endif; ?>
</div></body></html>
