// 园区路由（固定选项）
const express = require('express');
const db = require('../db');
const { auth } = require('../middleware/auth');

const router = express.Router();

// 获取所有园区
router.get('/', auth, (req, res) => {
  const parks = db.prepare('SELECT * FROM parks ORDER BY id').all();
  res.json(parks);
});

module.exports = router;
