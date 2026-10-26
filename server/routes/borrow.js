// 借阅路由：完整的借阅和归还流程
const express = require('express');
const db = require('../db');
const { auth } = require('../middleware/auth');

const router = express.Router();

// 借阅记录状态：
// pending       - 申请待处理
// agreed        - 持有人已同意
// delivering    - 待交付（双方交接中）
// borrowed      - 已借出
// return_pending - 待归还确认
// completed     - 已完成
// rejected      - 被拒绝
// cancelled     - 已取消

// 发送系统消息的辅助函数
function sendMessage(userId, type, title, content, relatedId = null) {
  db.prepare(
    'INSERT INTO messages (user_id, type, title, content, related_id) VALUES (?, ?, ?, ?, ?)'
  ).run(userId, type, title, content, relatedId);
}

// 申请借阅
router.post('/request', auth, (req, res) => {
  const { card_id, initial_message } = req.body;

  if (!card_id) {
    return res.status(400).json({ error: '缺少卡带 ID' });
  }

  const card = db.prepare('SELECT * FROM cards WHERE id = ?').get(card_id);
  if (!card) {
    return res.status(404).json({ error: '卡带不存在' });
  }
  if (card.owner_id === req.user.id) {
    return res.status(400).json({ error: '不能借自己的卡带' });
  }
  if (card.status === 'borrowed') {
    return res.status(400).json({ error: '卡带已被借出' });
  }

  // 检查是否有未结束的申请
  const pending = db.prepare(
    "SELECT * FROM borrow_records WHERE card_id = ? AND applicant_id = ? AND status IN ('pending', 'agreed', 'delivering', 'borrowed', 'return_pending')"
  ).get(card_id, req.user.id);
  if (pending) {
    return res.status(400).json({ error: '你已经申请过这张卡带' });
  }

  // 创建借阅记录，3天过期
  const expireAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
  const result = db.prepare(
    `INSERT INTO borrow_records (card_id, applicant_id, owner_id, initial_message, expire_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(card_id, req.user.id, card.owner_id, initial_message || null, expireAt);

  const record = db.prepare('SELECT * FROM borrow_records WHERE id = ?').get(result.lastInsertRowid);

  // 如果有留言，保存到留言表
  if (initial_message) {
    db.prepare('INSERT INTO borrow_messages (record_id, sender_id, content) VALUES (?, ?, ?)')
      .run(result.lastInsertRowid, req.user.id, initial_message);
  }

  // 通知持有人
  sendMessage(card.owner_id, 'borrow_request', '收到借阅申请',
    `有人想借你的卡带，快去看看吧！`, result.lastInsertRowid);

  res.status(201).json(record);
});

// 持有人同意申请
router.post('/:id/agree', auth, (req, res) => {
  const record = db.prepare('SELECT * FROM borrow_records WHERE id = ?').get(req.params.id);
  if (!record) return res.status(404).json({ error: '记录不存在' });
  if (record.owner_id !== req.user.id) return res.status(403).json({ error: '无权操作' });
  if (record.status !== 'pending') return res.status(400).json({ error: '当前状态无法同意' });

  db.prepare("UPDATE borrow_records SET status = 'agreed', agreed_at = CURRENT_TIMESTAMP WHERE id = ?")
    .run(record.id);

  // 通知申请人
  sendMessage(record.applicant_id, 'borrow_agreed', '借阅申请已同意',
    `持有人同意了你的借阅申请，快去联系交付吧！`, record.id);

  res.json({ success: true });
});

// 持有人拒绝申请
router.post('/:id/reject', auth, (req, res) => {
  const record = db.prepare('SELECT * FROM borrow_records WHERE id = ?').get(req.params.id);
  if (!record) return res.status(404).json({ error: '记录不存在' });
  if (record.owner_id !== req.user.id) return res.status(403).json({ error: '无权操作' });
  if (record.status !== 'pending') return res.status(400).json({ error: '当前状态无法拒绝' });

  db.prepare("UPDATE borrow_records SET status = 'rejected' WHERE id = ?").run(record.id);

  // 通知申请人
  sendMessage(record.applicant_id, 'borrow_rejected', '借阅申请被拒绝',
    `持有人拒绝了你的借阅申请。`, record.id);

  res.json({ success: true });
});

// 申请人或持有人确认已交接 -> 进入已借出
router.post('/:id/confirm-deliver', auth, (req, res) => {
  const record = db.prepare('SELECT * FROM borrow_records WHERE id = ?').get(req.params.id);
  if (!record) return res.status(404).json({ error: '记录不存在' });
  if (![record.applicant_id, record.owner_id].includes(req.user.id)) return res.status(403).json({ error: '无权操作' });
  if (!['agreed', 'delivering'].includes(record.status)) return res.status(400).json({ error: '当前状态无法确认交付' });

  db.prepare(`UPDATE borrow_records SET status = 'borrowed', delivered_at = CURRENT_TIMESTAMP WHERE id = ?`)
    .run(record.id);

  // 更新卡带状态
  db.prepare("UPDATE cards SET status = 'borrowed' WHERE id = ?").run(record.card_id);

  // 通知对方
  const otherId = req.user.id === record.applicant_id ? record.owner_id : record.applicant_id;
  sendMessage(otherId, 'borrowed', '卡带已交付',
    `卡带已确认交付，开始使用吧！`, record.id);

  res.json({ success: true });
});

// 申请人发起归还
router.post('/:id/request-return', auth, (req, res) => {
  const record = db.prepare('SELECT * FROM borrow_records WHERE id = ?').get(req.params.id);
  if (!record) return res.status(404).json({ error: '记录不存在' });
  if (record.applicant_id !== req.user.id) return res.status(403).json({ error: '无权操作' });
  if (record.status !== 'borrowed') return res.status(400).json({ error: '当前状态无法发起归还' });

  db.prepare(`UPDATE borrow_records SET status = 'return_pending', return_requested_at = CURRENT_TIMESTAMP WHERE id = ?`)
    .run(record.id);

  // 通知持有人
  sendMessage(record.owner_id, 'return_request', '卡带待归还确认',
    `借用者已归还卡带，请确认收到。`, record.id);

  res.json({ success: true });
});

// 持有人确认收到卡带 -> 完成
router.post('/:id/confirm-return', auth, (req, res) => {
  const record = db.prepare('SELECT * FROM borrow_records WHERE id = ?').get(req.params.id);
  if (!record) return res.status(404).json({ error: '记录不存在' });
  if (record.owner_id !== req.user.id) return res.status(403).json({ error: '无权操作' });
  if (record.status !== 'return_pending') return res.status(400).json({ error: '当前状态无法确认归还' });

  db.prepare(`UPDATE borrow_records SET status = 'completed', returned_at = CURRENT_TIMESTAMP WHERE id = ?`)
    .run(record.id);

  // 恢复卡带状态
  db.prepare("UPDATE cards SET status = 'available' WHERE id = ?").run(record.card_id);

  // 通知申请人
  sendMessage(record.applicant_id, 'borrow_completed', '借阅完成',
    `持有人已确认收到卡带，借阅流程完成！`, record.id);

  res.json({ success: true });
});

// 取消申请（申请人，仅在 pending 时）
router.post('/:id/cancel', auth, (req, res) => {
  const record = db.prepare('SELECT * FROM borrow_records WHERE id = ?').get(req.params.id);
  if (!record) return res.status(404).json({ error: '记录不存在' });
  if (record.applicant_id !== req.user.id) return res.status(403).json({ error: '无权操作' });
  if (record.status !== 'pending') return res.status(400).json({ error: '当前状态无法取消' });

  db.prepare("UPDATE borrow_records SET status = 'cancelled' WHERE id = ?").run(record.id);

  sendMessage(record.owner_id, 'borrow_cancelled', '借阅申请已取消',
    `申请人取消了借阅申请。`, record.id);

  res.json({ success: true });
});

// 添加留言
router.post('/:id/message', auth, (req, res) => {
  const { content } = req.body;
  if (!content) return res.status(400).json({ error: '留言内容不能为空' });

  const record = db.prepare('SELECT * FROM borrow_records WHERE id = ?').get(req.params.id);
  if (!record) return res.status(404).json({ error: '记录不存在' });
  if (![record.applicant_id, record.owner_id].includes(req.user.id)) return res.status(403).json({ error: '无权留言' });

  const result = db.prepare(
    'INSERT INTO borrow_messages (record_id, sender_id, content) VALUES (?, ?, ?)'
  ).run(record.id, req.user.id, content);

  const msg = db.prepare('SELECT bm.*, u.nickname as sender_nickname FROM borrow_messages bm JOIN users u ON bm.sender_id = u.id WHERE bm.id = ?').get(result.lastInsertRowid);

  res.status(201).json(msg);
});

// 我发起的借阅申请
router.get('/mine/applications', auth, (req, res) => {
  const records = db.prepare(
    `SELECT br.*, c.title as card_title, c.image_url as card_image, u.nickname as owner_nickname
     FROM borrow_records br
     JOIN cards c ON br.card_id = c.id
     JOIN users u ON br.owner_id = u.id
     WHERE br.applicant_id = ?
     ORDER BY br.created_at DESC`
  ).all(req.user.id);
  res.json(records);
});

// 别人发起的、我作为持有人的借阅
router.get('/mine/incoming', auth, (req, res) => {
  const records = db.prepare(
    `SELECT br.*, c.title as card_title, c.image_url as card_image, u.nickname as applicant_nickname
     FROM borrow_records br
     JOIN cards c ON br.card_id = c.id
     JOIN users u ON br.applicant_id = u.id
     WHERE br.owner_id = ?
     ORDER BY br.created_at DESC`
  ).all(req.user.id);
  res.json(records);
});

// 获取单个借阅记录详情
router.get('/:id', auth, (req, res) => {
  const record = db.prepare(
    `SELECT br.*, c.title as card_title, c.image_url as card_image,
            u1.nickname as applicant_nickname, u2.nickname as owner_nickname
     FROM borrow_records br
     JOIN cards c ON br.card_id = c.id
     JOIN users u1 ON br.applicant_id = u1.id
     JOIN users u2 ON br.owner_id = u2.id
     WHERE br.id = ?`
  ).get(req.params.id);

  if (!record) return res.status(404).json({ error: '记录不存在' });
  if (![record.applicant_id, record.owner_id].includes(req.user.id)) return res.status(403).json({ error: '无权查看' });

  const messages = db.prepare(
    `SELECT bm.*, u.nickname as sender_nickname
     FROM borrow_messages bm
     JOIN users u ON bm.sender_id = u.id
     WHERE bm.record_id = ? ORDER BY bm.created_at ASC`
  ).all(record.id);

  res.json({ ...record, messages });
});

// 状态名称映射辅助
router.get('/status/helper', (req, res) => {
  res.json({
    pending: '待处理',
    agreed: '已同意待交付',
    delivering: '交付中',
    borrowed: '已借出',
    return_pending: '待归还确认',
    completed: '已完成',
    rejected: '已拒绝',
    cancelled: '已取消'
  });
});

module.exports = router;
