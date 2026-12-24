// 认证路由：注册、登录、邀请码
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { signToken, auth } = require('../middleware/auth');
const {
  registerLimiter, loginLimiter, denyInProduction,
  validatePassword, IS_PROD,
} = require('../middleware/security');

const router = express.Router();

// 生产环境禁用邀请码在线生成，统一通过 seed.js 预生成
if (IS_PROD) {
  router.post('/generate-invite', denyInProduction);
}

// 注册（需要邀请码）
router.post('/register', registerLimiter, (req, res) => {
  const { username, password, nickname, park_id, invite_code } = req.body;

  if (!username || !password || !nickname || !invite_code) {
    return res.status(400).json({ error: '缺少必要参数' });
  }

  const pwdErr = validatePassword(password);
  if (pwdErr) {
    return res.status(400).json({ error: pwdErr });
  }

  // 检查邀请码
  const invite = db.prepare('SELECT * FROM invite_codes WHERE code = ? AND is_used = 0').get(invite_code);
  if (!invite) {
    return res.status(400).json({ error: '邀请码无效或已被使用' });
  }

  // 检查用户名是否存在
  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existing) {
    return res.status(400).json({ error: '用户名已存在' });
  }

  // 哈希密码
  const password_hash = bcrypt.hashSync(password, 10);

  // 创建用户
  const result = db.prepare(
    'INSERT INTO users (username, password_hash, nickname, park_id) VALUES (?, ?, ?, ?)'
  ).run(username, password_hash, nickname, park_id || null);

  // 标记邀请码已使用
  db.prepare('UPDATE invite_codes SET is_used = 1, used_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(invite.id);

  // 生成 token
  const user = { id: result.lastInsertRowid, username, nickname };
  const token = signToken(user);

  res.json({ token, user });
});

// 登录
router.post('/login', loginLimiter, (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: '缺少用户名或密码' });
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user) {
    return res.status(401).json({ error: '用户名或密码错误' });
  }

  if (!bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: '用户名或密码错误' });
  }

  const token = signToken(user);
  res.json({
    token,
    user: { id: user.id, username: user.username, nickname: user.nickname, park_id: user.park_id }
  });
});

// 获取当前用户信息
router.get('/me', auth, (req, res) => {
  const user = db.prepare(
    `SELECT u.id, u.username, u.nickname, u.park_id, p.name as park_name, u.created_at
     FROM users u LEFT JOIN parks p ON u.park_id = p.id WHERE u.id = ?`
  ).get(req.user.id);

  if (!user) {
    return res.status(404).json({ error: '用户不存在' });
  }

  res.json(user);
});

// 更新用户资料
router.put('/me', auth, (req, res) => {
  const { nickname, park_id } = req.body;
  db.prepare('UPDATE users SET nickname = COALESCE(?, nickname), park_id = COALESCE(?, park_id) WHERE id = ?')
    .run(nickname ?? null, park_id ?? null, req.user.id);

  const user = db.prepare(
    `SELECT u.id, u.username, u.nickname, u.park_id, p.name as park_name
     FROM users u LEFT JOIN parks p ON u.park_id = p.id WHERE u.id = ?`
  ).get(req.user.id);

  res.json(user);
});

// 生成邀请码（仅作为种子数据，实际可以在 seed.js 里预生成）
router.post('/generate-invite', (req, res) => {
  const { count = 1 } = req.body;
  const codes = [];
  const stmt = db.prepare('INSERT INTO invite_codes (code) VALUES (?)');
  const tx = db.transaction((n) => {
    for (let i = 0; i < n; i++) {
      const code = Math.random().toString(36).substring(2, 10).toUpperCase();
      codes.push(code);
      stmt.run(code);
    }
  });
  tx(count);
  res.json({ codes });
});

module.exports = router;
