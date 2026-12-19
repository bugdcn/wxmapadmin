<?php
namespace Lib;
if (!defined('VIP_BOOTSTRAPPED')) { http_response_code(403); exit; }

/**
 * VIP 会员业务（多租户）：会员状态 / 下单生成支付参数 / 发货 / 查单补发
 * 所有表都按 appid 隔离。发货幂等以 wx_order_id（平台单号）为准。
 */
final class VipService
{
    /** 组装会员状态：{vip: bool, vipExpire: 秒级时间戳, level: ...} */
    public static function info($appid, $openid)
    {
        $row = Database::one(
            'SELECT vip_expire, level FROM vip_user WHERE appid = ? AND openid = ?',
            [$appid, $openid]
        );
        $expire = $row ? (int)$row['vip_expire'] : 0;
        return [
            'vip' => $expire > time(),
            'vipExpire' => $expire,
            'level' => $row ? ($row['level'] ?: '') : '',
        ];
    }

    /**
     * 下单：生成业务单号，组装 signData 并计算 paySig / signature，落库（状态 0 待支付）
     * 返回给前端直接喂给 wx.requestVirtualPayment
     */
    public static function buy($appConf, $openid, $sessionKey, $productKey)
    {
        $products = Config::path('products', []);
        if (!isset($products[$productKey])) {
            throw new \RuntimeException('无效的会员档位：' . $productKey);
        }
        $product = $products[$productKey];
        if (empty($appConf['offerId']) || empty($appConf['appKey'])) {
            throw new \RuntimeException('后端尚未配置该小程序的 offerId / appKey，请先在 config.local.php 填写虚拟支付参数');
        }

        $appid = $appConf['appid'];
        $outTradeNo = Util::outTradeNo($appid);
        $env = (int)Config::path('pay_env', 0);
        $attach = http_build_query([
            'appid' => $appid,
            'product' => $productKey,
            'days' => $product['days'],
            'openid' => $openid,
        ]);

        // signData 字段顺序固定，签名与验签必须一致
        $signDataArr = [
            'offerId' => (string)$appConf['offerId'],
            'buyQuantity' => 1,
            'env' => $env,
            'currencyType' => 'CNY',
            'productId' => (string)$product['productId'],
            'goodsPrice' => (int)$product['goodsPrice'],
            'outTradeNo' => $outTradeNo,
            'attach' => $attach,
        ];
        $signData = json_encode($signDataArr, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        // paySig = HMAC-SHA256(appKey, "requestVirtualPayment&" + signData)
        $paySig = self::hmacHex($appConf['appKey'], 'requestVirtualPayment&' . $signData);
        // signature = HMAC-SHA256(sessionKey, signData)
        $signature = self::hmacHex($sessionKey, $signData);

        Database::run(
            'INSERT INTO vip_order (appid, openid, out_trade_no, product_key, product_id, goods_price, quantity, status, attach, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, NOW(), NOW())',
            [$appid, $openid, $outTradeNo, $productKey, $product['productId'], $product['goodsPrice'], $attach]
        );

        return [
            'mode' => 'short_series_goods',
            'signData' => $signData,
            'paySig' => $paySig,
            'signature' => $signature,
            'outTradeNo' => $outTradeNo,
        ];
    }

    /**
     * 发货（幂等）：事务内先以 out_trade_no 占位改状态（status 0→1），
     * 抢占成功者才发会员；重复调用只返回 duplicate，不会重复加天数。
     * 注意：vip_order 无 days 字段，会员天数只从 Config::products / attach 推导。
     * @param string $wxOrderId 平台单号，允许空串（空串时不覆盖库里已有值）
     * @return array ['delivered'=>bool, 'reason'=>string]
     */
    public static function deliver($appid, $openid, $outTradeNo, $wxOrderId, $productId, $quantity = 1)
    {
        $wxOrderId = (string)$wxOrderId;
        $quantity = max(1, (int)$quantity);
        $days = self::daysForProduct($productId, $outTradeNo, $appid);
        $addDays = $days * $quantity;
        $now = time();

        // 本地还没有这笔订单时先补建（异步回调可能早于落库），已存在则忽略唯一键冲突
        try {
            Database::run(
                'INSERT INTO vip_order (appid, openid, out_trade_no, product_id, quantity, status, wx_order_id, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, 0, ?, NOW(), NOW())',
                [$appid, $openid, $outTradeNo, $productId, $quantity, $wxOrderId]
            );
        } catch (\PDOException $e) {
            // 只吞唯一键冲突（uk_app_out_trade_no：订单已存在，属正常情况）；其它失败必须抛出，不能静默
            if (($e->getCode() !== '23000') && (strpos($e->getMessage(), 'Duplicate') === false)) {
                throw $e;
            }
        }

        $result = Database::transaction(function ($pdo) use ($appid, $openid, $outTradeNo, $wxOrderId, $addDays, $days, $now) {
            // ① 幂等闸门：只有 status=0 的订单能被改成已支付，rowCount=0 说明已被处理过
            if ($wxOrderId !== '') {
                $stmt = $pdo->prepare(
                    'UPDATE vip_order SET status = 1, wx_order_id = ?, paid_at = FROM_UNIXTIME(?), updated_at = NOW()
                     WHERE appid = ? AND out_trade_no = ? AND status = 0'
                );
                $stmt->execute([$wxOrderId, $now, $appid, $outTradeNo]);
            } else {
                // 平台单号为空：不覆盖已有的 wx_order_id
                $stmt = $pdo->prepare(
                    'UPDATE vip_order SET status = 1, paid_at = FROM_UNIXTIME(?), updated_at = NOW()
                     WHERE appid = ? AND out_trade_no = ? AND status = 0'
                );
                $stmt->execute([$now, $appid, $outTradeNo]);
            }
            if ($stmt->rowCount() === 0) {
                return ['delivered' => false, 'reason' => 'duplicate'];
            }

            // ② 行锁读会员，按未过期则顺延、已过期从 now 起算
            $q = $pdo->prepare('SELECT id, vip_expire FROM vip_user WHERE appid = ? AND openid = ? FOR UPDATE');
            $q->execute([$appid, $openid]);
            $user = $q->fetch();
            $base = ($user && (int)$user['vip_expire'] > $now) ? (int)$user['vip_expire'] : $now;
            $newExpire = $base + $addDays * 86400;

            // ③ 写会员（与订单状态同一事务，失败一起回滚）
            if ($user) {
                $pdo->prepare('UPDATE vip_user SET vip_expire = ?, level = ?, updated_at = NOW() WHERE appid = ? AND openid = ?')
                    ->execute([$newExpire, self::levelName($days), $appid, $openid]);
            } else {
                $pdo->prepare('INSERT INTO vip_user (appid, openid, vip_expire, level, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())')
                    ->execute([$appid, $openid, $newExpire, self::levelName($days)]);
            }

            return ['delivered' => true, 'reason' => 'ok', 'vipExpire' => $newExpire];
        });

        Util::log(sprintf(
            'deliver %s appid=%s openid=%s outTradeNo=%s wxOrderId=%s days=%d',
            $result['reason'], $appid, $openid, $outTradeNo, $wxOrderId, $addDays
        ));
        return $result;
    }

    /**
     * 查单补发：本地已支付直接返回状态；本地待支付则调平台 query_order 确认后补发
     */
    public static function queryOrder($appConf, $openid, $sessionKey, $outTradeNo)
    {
        $appid = $appConf['appid'];
        $local = Database::one(
            'SELECT status, wx_order_id, product_id, quantity FROM vip_order
             WHERE appid = ? AND openid = ? AND out_trade_no = ? LIMIT 1',
            [$appid, $openid, $outTradeNo]
        );

        // 本地已支付
        if ($local && (int)$local['status'] === 1) {
            return ['paid' => true, 'from' => 'local', 'vip' => self::info($appid, $openid)];
        }

        // 没有该订单
        if (!$local) {
            return ['paid' => false, 'from' => 'none', 'vip' => self::info($appid, $openid)];
        }

        // 调平台查单兜底
        try {
            $accessToken = Wechat::accessToken($appid, $appConf['appsecret']);
            $url = 'https://api.weixin.qq.com/xpay/query_order?access_token=' . rawurlencode($accessToken);
            $dataArr = [
                'openid' => $openid,
                'env' => (int)Config::path('pay_env', 0),
                'order_id' => $outTradeNo,
            ];
            $data = json_encode($dataArr, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $paySig = self::hmacHex($appConf['appKey'], '/xpay/query_order&' . $data);
            $resp = Wechat::httpPostJson($url, [
                'data' => $dataArr,
                'pay_sig' => $paySig,
            ]);
            $json = json_decode($resp, true);
            if (is_array($json) && empty($json['errcode']) && self::isPaidResult($json)) {
                $wxOrderId = self::pickWxOrderId($json);
                self::deliver(
                    $appid, $openid, $outTradeNo,
                    $wxOrderId ?: ('Q' . $outTradeNo),
                    $local['product_id'] ?: '',
                    $local['quantity'] ?: 1
                );
                return ['paid' => true, 'from' => 'query_order', 'vip' => self::info($appid, $openid)];
            }
        } catch (\Throwable $e) {
            Util::log('queryOrder error: ' . $e->getMessage());
        }
        return ['paid' => false, 'from' => 'query_order', 'vip' => self::info($appid, $openid)];
    }

    private static function isPaidResult($json)
    {
        // 平台返回结构可能含 state / status / order_status 等，宽松判断
        foreach (['state', 'status', 'order_status', 'pay_status'] as $k) {
            if (isset($json[$k])) {
                $v = strtolower((string)$json[$k]);
                return in_array($v, ['paid', 'success', '1', '2', 'done'], true);
            }
        }
        return !empty($json['openid']) && empty($json['errcode']);
    }

    private static function pickWxOrderId($json)
    {
        if (!empty($json['wx_order_id'])) return $json['wx_order_id'];
        if (!empty($json['order_id'])) return $json['order_id'];
        if (isset($json['WeChatPayInfo']['MchOrderNo'])) return $json['WeChatPayInfo']['MchOrderNo'];
        return '';
    }

    private static function daysForProduct($productId, $outTradeNo, $appid)
    {
        $products = Config::path('products', []);
        foreach ($products as $p) {
            if ((string)$p['productId'] === (string)$productId) return (int)$p['days'];
        }
        // 兜底：从 attach 里取 days
        $order = Database::one('SELECT attach FROM vip_order WHERE appid = ? AND out_trade_no = ? LIMIT 1', [$appid, $outTradeNo]);
        if ($order) {
            parse_str($order['attach'], $params);
            if (!empty($params['days'])) return (int)$params['days'];
        }
        return 7; // 最后兜底按周卡
    }

    private static function levelName($days)
    {
        if ($days >= 365) return 'year';
        if ($days >= 30) return 'month';
        return 'week';
    }

    private static function hmacHex($key, $data)
    {
        return hash_hmac('sha256', $data, $key, false);
    }
}
