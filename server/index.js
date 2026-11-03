// NS 卡带互借系统 - 后端服务入口
const express = require('express');
const cors = require('cors');
const path = require('path');

// 初始化数据库（会自动创建表）
require('./db');

const app = express();
const PORT = process.env.PORT || 3001;

// 中间件
app.use(cors());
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
  console.error(err);
  res.status(500).json({ error: '服务器内部错误' });
});

app.listen(PORT, () => {
  console.log(`\n🎮 NS 卡带互借系统后端已启动`);
  console.log(`   访问地址: http://localhost:${PORT}`);
  console.log(`   API 文档: http://localhost:${PORT}/api/health`);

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
