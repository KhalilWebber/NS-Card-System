// 安全中间件集合
// 目的：
//   1. 按路由粒度的频率限制（express-rate-limit）
//   2. 生产环境禁用危险路由（如 /generate-invite）
//   3. 密码强度校验

const rateLimit = require('express-rate-limit');
const IS_PROD = process.env.NODE_ENV === 'production';

// ========= 频率限制 =========

// 注册：单 IP 10 次 / 15 分钟
// 原因：注册是创建身份的入口，需要防刷；10 次够正常用户开新号（测试/换设备）
const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: '注册请求过于频繁，请稍后再试' },
});

// 登录：单 IP 30 次 / 15 分钟
// 原因：比注册宽一些，方便用户切换；同时防密码撞库
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: '登录请求过于频繁，请稍后再试' },
});

// 生产禁用 /generate-invite 的替换中间件
function denyInProduction(req, res) {
  res.status(404).json({ error: '接口不存在' });
}

// ========= 密码强度校验 =========
// MVP 只做最基本：≥ 6 位 + 禁止全空白
// 不强制大小写/数字组合 —— 内测规模 50 人，过度约束反而让用户乱写
function validatePassword(password) {
  if (typeof password !== 'string') return '密码必须是字符串';
  if (password.trim().length < 6) return '密码长度至少 6 位';
  if (password.length > 100) return '密码长度过长';
  return null;
}

module.exports = {
  registerLimiter,
  loginLimiter,
  denyInProduction,
  validatePassword,
  IS_PROD,
};
