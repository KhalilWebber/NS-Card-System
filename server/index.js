// NS 卡带互借系统 - 后端服务入口
const express = require('express');
const cors = require('cors');
const path = require('path');

// 初始化数据库（会自动创建表）
require('./db');

const app = express();
const PORT = process.env.PORT || 3001;
const IS_PROD = process.env.NODE_ENV === 'production';

// CORS 配置：
// - 开发环境放行所有来源，方便本地前后端联调
// - 生产环境仅允许 CORS_ORIGINS 环境变量声明的白名单（逗号分隔）
const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);

if (IS_PROD && allowedOrigins.length === 0) {
  console.warn('[WARN] 生产环境未配置 CORS_ORIGINS，所有跨域请求都会被拒绝。');
}

app.use(cors({
  origin(origin, callback) {
    // 无 Origin 头（同源请求、curl、服务端调用）直接放行
    if (!origin) return callback(null, true);
    if (!IS_PROD) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error(`CORS 拒绝来源: ${origin}`));
  },
  credentials: true,
}));
app.use(express.json());

// 路由
app.use('/api/auth', require('./routes/auth'));
app.use('/api/cards', require('./routes/cards'));
app.use('/api/borrow', require('./routes/borrow'));
app.use('/api/messages', require('./routes/messages'));
app.use('/api/parks', require('./routes/parks'));

// 健康检查
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'ns-card-server' });
});

// 静态文件（图片等）
app.use('/uploads', express.static(path.join(__dirname, 'data', 'uploads')));

// 错误处理
app.use((err, req, res, next) => {
  // CORS 拒绝单独返回 403，避免混入 500 掩盖真实错误
  if (err && err.message && err.message.startsWith('CORS')) {
    return res.status(403).json({ error: '跨域来源不被允许' });
  }
  console.error(err);
  res.status(500).json({ error: '服务器内部错误' });
});

function startServer(port = PORT) {
  return app.listen(port, () => {
    console.log(`\n🎮 NS 卡带互借系统后端已启动`);
    console.log(`   访问地址: http://localhost:${port}`);
    console.log(`   API 文档: http://localhost:${port}/api/health`);

    // 定时任务：自动超时处理
    // - pending 48h 未处理自动取消（BR-02）
    // - pending 剩余 <1h 提醒持有人
    // - agreed 7 天未交付自动取消（BR-06）
    // 启动时先跑一次清历史，之后每 5 分钟一次
    const cron = require('./cron');
    console.log(`   定时任务: 已挂载 (每 5 分钟扫描)\n`);
    cron.runAll();
    setInterval(cron.runAll, 5 * 60 * 1000);
  });
}

if (require.main === module) {
  startServer(PORT);
}

// 导出 app，供自动化测试以临时端口启动；直接 `node index.js` 时行为不变
module.exports = app;
