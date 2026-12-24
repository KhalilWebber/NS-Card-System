// 卡带路由：登记、搜索、详情、我的卡带
const express = require('express');
const db = require('../db');
const { auth } = require('../middleware/auth');

const router = express.Router();

// 状态说明：
// available - 可借
// borrowed  - 已借出

// 获取所有卡带（支持搜索）
router.get('/', auth, (req, res) => {
  const { q, status } = req.query;
  let sql = `SELECT c.*, u.nickname as owner_nickname, p.name as park_name
             FROM cards c
             JOIN users u ON c.owner_id = u.id
             LEFT JOIN parks p ON u.park_id = p.id
             WHERE 1=1`;
  const params = [];

  if (q) {
    sql += ' AND c.title LIKE ?';
    params.push(`%${q}%`);
  }

  if (status) {
    sql += ' AND c.status = ?';
    params.push(status);
  }

  sql += ' ORDER BY c.created_at DESC';

  const cards = db.prepare(sql).all(...params);
  res.json(cards);
});

// 获取卡带详情（含当前借阅信息）
router.get('/:id', auth, (req, res) => {
  const card = db.prepare(
    `SELECT c.*, u.nickname as owner_nickname, p.name as park_name
     FROM cards c
     JOIN users u ON c.owner_id = u.id
     LEFT JOIN parks p ON u.park_id = p.id
     WHERE c.id = ?`
  ).get(req.params.id);

  if (!card) {
    return res.status(404).json({ error: '卡带不存在' });
  }

  // 查询当前活跃的借阅记录
  const activeRecord = db.prepare(
    `SELECT br.*, u.nickname as applicant_nickname
     FROM borrow_records br
     JOIN users u ON br.applicant_id = u.id
     WHERE br.card_id = ? AND br.status IN ('pending', 'agreed', 'delivering', 'borrowed', 'return_pending')
     ORDER BY br.created_at DESC LIMIT 1`
  ).get(card.id);

  // 获取所有留言
  const messages = db.prepare(
    `SELECT bm.*, u.nickname as sender_nickname
     FROM borrow_messages bm
     JOIN users u ON bm.sender_id = u.id
     WHERE bm.record_id = ?
     ORDER BY bm.created_at ASC`
  ).all(activeRecord?.id || 0);

  res.json({ ...card, active_record: activeRecord, messages });
});

// 登记卡带
router.post('/', auth, (req, res) => {
  const { title, image_url } = req.body;

  if (!title) {
    return res.status(400).json({ error: '卡带名称不能为空' });
  }

  const result = db.prepare(
    'INSERT INTO cards (title, image_url, owner_id) VALUES (?, ?, ?)'
  ).run(title, image_url || null, req.user.id);

  const card = db.prepare(
    `SELECT c.*, u.nickname as owner_nickname, p.name as park_name
     FROM cards c
     JOIN users u ON c.owner_id = u.id
     LEFT JOIN parks p ON u.park_id = p.id
     WHERE c.id = ?`
  ).get(result.lastInsertRowid);

  res.status(201).json(card);
});

// 更新卡带
router.put('/:id', auth, (req, res) => {
  const card = db.prepare('SELECT * FROM cards WHERE id = ?').get(req.params.id);
  if (!card) {
    return res.status(404).json({ error: '卡带不存在' });
  }
  if (card.owner_id !== req.user.id) {
    return res.status(403).json({ error: '只能修改自己的卡带' });
  }

  const { title, image_url } = req.body;
  db.prepare('UPDATE cards SET title = COALESCE(?, title), image_url = COALESCE(?, image_url) WHERE id = ?')
    .run(title, image_url ?? null, card.id);

  res.json({ success: true });
});

// 删除卡带
router.delete('/:id', auth, (req, res) => {
  const card = db.prepare('SELECT * FROM cards WHERE id = ?').get(req.params.id);
  if (!card) {
    return res.status(404).json({ error: '卡带不存在' });
  }
  if (card.owner_id !== req.user.id) {
    return res.status(403).json({ error: '只能删除自己的卡带' });
  }
  if (card.status === 'borrowed') {
    return res.status(400).json({ error: '卡带正在借出，无法删除' });
  }
  // 外键会阻止删除仍有借阅记录的卡带；先在业务层给出明确 400，
  // 避免将约束错误暴露成 500。历史记录同样保留，避免删除后借阅详情失效。
  const hasBorrowRecords = db.prepare(
    'SELECT 1 FROM borrow_records WHERE card_id = ? LIMIT 1'
  ).get(card.id);
  if (hasBorrowRecords) {
    return res.status(400).json({ error: '卡带存在借阅记录，无法删除' });
  }

  db.prepare('DELETE FROM cards WHERE id = ?').run(card.id);
  res.json({ success: true });
});

// 我的卡带
router.get('/mine/list', auth, (req, res) => {
  const cards = db.prepare(
    `SELECT c.*, p.name as park_name
     FROM cards c
     LEFT JOIN parks p ON (SELECT park_id FROM users WHERE id = c.owner_id) = p.id
     WHERE c.owner_id = ?
     ORDER BY c.created_at DESC`
  ).all(req.user.id);
  res.json(cards);
});

module.exports = router;
