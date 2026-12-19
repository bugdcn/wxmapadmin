-- 小程序 VIP 会员共用后端表结构（多租户：所有业务表按 appid 隔离）
-- 兼容 MySQL 5.7+ / 8.0，utf8mb4

CREATE TABLE IF NOT EXISTS `apps` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `appid` VARCHAR(32) NOT NULL COMMENT '小程序 AppID',
  `name` VARCHAR(64) NOT NULL DEFAULT '' COMMENT '小程序名称',
  `offer_id` VARCHAR(64) NOT NULL DEFAULT '' COMMENT '虚拟支付 OfferID',
  `status` TINYINT NOT NULL DEFAULT 1 COMMENT '1 启用 0 停用',
  `created_at` DATETIME NOT NULL,
  `updated_at` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_appid` (`appid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='接入的小程序白名单';

CREATE TABLE IF NOT EXISTS `vip_user` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `appid` VARCHAR(32) NOT NULL,
  `openid` VARCHAR(64) NOT NULL,
  `vip_expire` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '会员到期 Unix 秒',
  `level` VARCHAR(16) NOT NULL DEFAULT '',
  `created_at` DATETIME NOT NULL,
  `updated_at` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_app_openid` (`appid`, `openid`),
  KEY `idx_expire` (`vip_expire`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户会员状态';

CREATE TABLE IF NOT EXISTS `vip_order` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `appid` VARCHAR(32) NOT NULL,
  `openid` VARCHAR(64) NOT NULL DEFAULT '',
  `out_trade_no` VARCHAR(64) NOT NULL COMMENT '商户业务单号',
  `product_key` VARCHAR(32) NOT NULL DEFAULT '',
  `product_id` VARCHAR(64) NOT NULL DEFAULT '',
  `goods_price` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '单价（分）',
  `quantity` INT UNSIGNED NOT NULL DEFAULT 1,
  `status` TINYINT NOT NULL DEFAULT 0 COMMENT '0 待支付 1 已支付 2 已退款',
  `wx_order_id` VARCHAR(64) NOT NULL DEFAULT '' COMMENT '平台单号，幂等去重依据',
  `attach` VARCHAR(512) NOT NULL DEFAULT '',
  `paid_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL,
  `updated_at` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_app_out_trade_no` (`appid`, `out_trade_no`),
  KEY `idx_wx_order_id` (`wx_order_id`),
  KEY `idx_openid` (`appid`, `openid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='会员订单';

CREATE TABLE IF NOT EXISTS `refund_log` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `appid` VARCHAR(32) NOT NULL,
  `openid` VARCHAR(64) NOT NULL DEFAULT '',
  `out_trade_no` VARCHAR(64) NOT NULL DEFAULT '',
  `wx_order_id` VARCHAR(64) NOT NULL DEFAULT '',
  `amount` INT UNSIGNED NOT NULL DEFAULT 0,
  `reviewed` TINYINT NOT NULL DEFAULT 0 COMMENT '人工复核标记',
  `created_at` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_appid` (`appid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='退款记录';

CREATE TABLE IF NOT EXISTS `admin_user` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(64) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `created_at` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='后台管理员';
