// 消息路由
const express = require('express');
const db = require('../db');
const { auth } = require('../middleware/auth');

const router = express.Router();

// 获取我的所有消息
router.get('/', auth, (req, res) => {
  const messages = db.prepare(
    'SELECT * FROM messages WHERE user_id = ? ORDER BY created_at DESC LIMIT 100'
  ).all(req.user.id);
  res.json(messages);
});

// 获取未读数量
router.get('/unread-count', auth, (req, res) => {
  const count = db.prepare(
    'SELECT COUNT(*) as count FROM messages WHERE user_id = ? AND is_read = 0'
  ).get(req.user.id);
  res.json(count);
});

// 标记全部已读
router.post('/read-all', auth, (req, res) => {
  db.prepare('UPDATE messages SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ success: true });
});

// 标记单条已读
router.post('/:id/read', auth, (req, res) => {
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.id);
  if (!msg || msg.user_id !== req.user.id) {
    return res.status(404).json({ error: '消息不存在' });
  }
  db.prepare('UPDATE messages SET is_read = 1 WHERE id = ?').run(msg.id);
  res.json({ success: true });
});

// 删除消息
router.delete('/:id', auth, (req, res) => {
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.id);
  if (!msg || msg.user_id !== req.user.id) {
    return res.status(404).json({ error: '消息不存在' });
  }
  db.prepare('DELETE FROM messages WHERE id = ?').run(msg.id);
  res.json({ success: true });
});

module.exports = router;
