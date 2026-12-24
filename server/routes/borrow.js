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

// 发送系统消息的辅助函数（接受 db 参数以便在事务内发送）
function sendMessage(userId, type, title, content, relatedId = null, database = db) {
  database.prepare(
    'INSERT INTO messages (user_id, type, title, content, related_id) VALUES (?, ?, ?, ?, ?)'
  ).run(userId, type, title, content, relatedId);
}

// 申请借阅
// 事务保护：SELECT 卡带状态 → 检查 self pending → INSERT 在同一事务内
// 利用 better-sqlite3 同步 + WAL，事务天然串行避免竞态
router.post('/request', auth, (req, res) => {
  const { card_id, initial_message } = req.body;

  if (!card_id) {
    return res.status(400).json({ error: '缺少卡带 ID' });
  }

  const tryInsert = db.transaction((cardId, userId, initialMsg) => {
    const card = db.prepare('SELECT * FROM cards WHERE id = ?').get(cardId);
    if (!card) return { error: '卡带不存在', code: 404 };
    if (card.owner_id === userId) return { error: '不能借自己的卡带', code: 400 };
    // 原子判断：只有 available 时允许新建申请。
    // 已借出 = 明确拒绝；否则（available）允许，BR-01 允许多 pending
    if (card.status === 'borrowed') return { error: '卡带已被借出', code: 400 };

    // 已有 agreed / delivering / borrowed / return_pending 记录时，不再接受新申请。
    // 这样可以保留“多份 pending 竞争”，但一张卡只能有一个已同意的进行中借阅。
    const active = db.prepare(
      "SELECT 1 FROM borrow_records WHERE card_id = ? AND status IN ('agreed', 'delivering', 'borrowed', 'return_pending') LIMIT 1"
    ).get(cardId);
    if (active) return { error: '该卡带已有进行中的借阅', code: 400 };

    const pending = db.prepare(
      "SELECT * FROM borrow_records WHERE card_id = ? AND applicant_id = ? AND status IN ('pending', 'agreed', 'delivering', 'borrowed', 'return_pending')"
    ).get(cardId, userId);
    if (pending) return { error: '你已经申请过这张卡带', code: 400 };

    const expireAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
    const result = db.prepare(
      `INSERT INTO borrow_records (card_id, applicant_id, owner_id, initial_message, expire_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(cardId, userId, card.owner_id, initialMsg || null, expireAt);

    if (initialMsg) {
      db.prepare('INSERT INTO borrow_messages (record_id, sender_id, content) VALUES (?, ?, ?)')
        .run(result.lastInsertRowid, userId, initialMsg);
    }

    sendMessage(card.owner_id, 'borrow_request', '收到借阅申请',
      `有人想借你的卡带，快去看看吧！`, result.lastInsertRowid, db);

    return { recordId: result.lastInsertRowid };
  });

  const result = tryInsert(card_id, req.user.id, initial_message || null);

  if (result.error) {
    return res.status(result.code).json({ error: result.error });
  }

  const record = db.prepare('SELECT * FROM borrow_records WHERE id = ?').get(result.recordId);
  res.status(201).json(record);
});

// 持有人同意申请
// 事务内：同意主申请 + 同卡其他 pending 自动失效（BR-01 约束）+ 批量消息通知
router.post('/:id/agree', auth, (req, res) => {
  const recordId = req.params.id;

  const txResult = db.transaction((rid, ownerId) => {
    const record = db.prepare('SELECT * FROM borrow_records WHERE id = ?').get(rid);
    if (!record) return { error: '记录不存在', code: 404 };
    if (record.owner_id !== ownerId) return { error: '无权操作', code: 403 };
    if (record.status !== 'pending') return { error: '当前状态无法同意', code: 400 };

    // 防御性守卫：同一卡带已有其他 agreed/借出中的记录时，不允许再同意第二份。
    const activeOther = db.prepare(
      "SELECT 1 FROM borrow_records WHERE card_id = ? AND id != ? AND status IN ('agreed', 'delivering', 'borrowed', 'return_pending') LIMIT 1"
    ).get(record.card_id, rid);
    if (activeOther) return { error: '该卡带已有进行中的借阅', code: 400 };

    // 先记录本次被取消的 pending，只对这些记录发通知，
    // 避免历史 cancelled 记录被重复通知。
    const pendingOthers = db.prepare(
      "SELECT id, applicant_id FROM borrow_records WHERE card_id = ? AND id != ? AND status = 'pending'"
    ).all(record.card_id, rid);

    // 同意主申请
    db.prepare("UPDATE borrow_records SET status = 'agreed', agreed_at = CURRENT_TIMESTAMP WHERE id = ?")
      .run(rid);

    // BR-01 自动失效同卡其他 pending 申请
    const competitors = db.prepare(
      "UPDATE borrow_records SET status = 'cancelled' WHERE card_id = ? AND id != ? AND status = 'pending'"
    ).run(record.card_id, rid);

    pendingOthers.forEach(v => {
      sendMessage(v.applicant_id, 'borrow_cancelled', '借阅申请已取消',
        `持有人已同意了另一份申请，你的申请自动取消。`, v.id, db);
    });

    // 给申请人发同意通知
    sendMessage(record.applicant_id, 'borrow_agreed', '借阅申请已同意',
      `持有人同意了你的借阅申请，快去联系交付吧！`, rid, db);

    return { affectedOthers: competitors.changes || pendingOthers.length };
  })(recordId, req.user.id);

  if (txResult.error) return res.status(txResult.code).json({ error: txResult.error });

  res.json({ success: true, cancelledOthers: txResult.affectedOthers });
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
// 事务内同时更新 borrow_records 与 cards，保证不会出现"记录已借出但卡带还 available"的状态漂移
router.post('/:id/confirm-deliver', auth, (req, res) => {
  const txResult = db.transaction((rid, uid) => {
    const record = db.prepare('SELECT * FROM borrow_records WHERE id = ?').get(rid);
    if (!record) return { error: '记录不存在', code: 404 };
    if (![record.applicant_id, record.owner_id].includes(uid)) return { error: '无权操作', code: 403 };
    if (!['agreed', 'delivering'].includes(record.status)) return { error: '当前状态无法确认交付', code: 400 };

    // 防御性守卫：卡带已借出，或同一卡还有另一份进行中记录时，不允许再交付。
    const card = db.prepare('SELECT status FROM cards WHERE id = ?').get(record.card_id);
    if (!card) return { error: '卡带不存在', code: 404 };
    if (card.status === 'borrowed') return { error: '卡带已被借出', code: 400 };
    const activeOther = db.prepare(
      "SELECT 1 FROM borrow_records WHERE card_id = ? AND id != ? AND status IN ('agreed', 'delivering', 'borrowed', 'return_pending') LIMIT 1"
    ).get(record.card_id, rid);
    if (activeOther) return { error: '该卡带已有进行中的借阅', code: 400 };

    db.prepare(`UPDATE borrow_records SET status = 'borrowed', delivered_at = CURRENT_TIMESTAMP WHERE id = ?`)
      .run(rid);
    db.prepare("UPDATE cards SET status = 'borrowed' WHERE id = ?").run(record.card_id);

    const otherId = uid === record.applicant_id ? record.owner_id : record.applicant_id;
    sendMessage(otherId, 'borrowed', '卡带已交付',
      `卡带已确认交付，开始使用吧！`, rid, db);

    return { ok: true };
  })(req.params.id, req.user.id);

  if (txResult.error) return res.status(txResult.code).json({ error: txResult.error });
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
// 事务内同时更新 borrow_records 与 cards，保证卡带与记录状态一致
router.post('/:id/confirm-return', auth, (req, res) => {
  const txResult = db.transaction((rid, uid) => {
    const record = db.prepare('SELECT * FROM borrow_records WHERE id = ?').get(rid);
    if (!record) return { error: '记录不存在', code: 404 };
    if (record.owner_id !== uid) return { error: '无权操作', code: 403 };
    if (record.status !== 'return_pending') return { error: '当前状态无法确认归还', code: 400 };

    db.prepare(`UPDATE borrow_records SET status = 'completed', returned_at = CURRENT_TIMESTAMP WHERE id = ?`)
      .run(rid);
    db.prepare("UPDATE cards SET status = 'available' WHERE id = ?").run(record.card_id);

    sendMessage(record.applicant_id, 'borrow_completed', '借阅完成',
      `持有人已确认收到卡带，借阅流程完成！`, rid, db);

    return { ok: true };
  })(req.params.id, req.user.id);

  if (txResult.error) return res.status(txResult.code).json({ error: txResult.error });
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
