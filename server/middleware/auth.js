// JWT 认证中间件
const jwt = require('jsonwebtoken');

// JWT 密钥必须来自环境变量。
// 生产环境缺失时直接拒绝启动，避免用可预测的默认密钥签发 token。
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  if (process.env.NODE_ENV === 'production') {
    console.error('[FATAL] 生产环境必须配置 JWT_SECRET 环境变量，服务已拒绝启动。');
    process.exit(1);
  }
  console.warn('[WARN] 未设置 JWT_SECRET，开发环境将使用内置临时密钥（切勿用于生产）。');
}
const SECRET = JWT_SECRET || 'ns-card-dev-only-secret-do-not-use-in-production';

function auth(req, res, next) {
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: '未登录' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'token 无效或已过期' });
  }
}

function signToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, nickname: user.nickname },
    SECRET,
    { expiresIn: '30d' }
  );
}

module.exports = { auth, signToken };
