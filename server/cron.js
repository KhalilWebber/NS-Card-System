// 定时任务模块：自动超时处理
// 设计要点：
//   1. 所有操作在 db.transaction 内，保证原子性
//   2. 每个 UPDATE 都带 WHERE status=... 守卫 → 天然幂等（同一记录被重复扫到时第二次是 0 rows affected）
//   3. 消息通知在同一事务内发送 → 不会出现"状态已变但没发通知"的部分提交
//   4. better-sqlite3 WAL 模式 + 同步 transaction → 多 worker 场景也安全（单写者）
const db = require('./db');

// 发消息，接受 database 参数以便事务内调用
function sendMessage(userId, type, title, content, relatedId = null, database = db) {
  database.prepare(
    'INSERT INTO messages (user_id, type, title, content, related_id) VALUES (?, ?, ?, ?, ?)'
  ).run(userId, type, title, content, relatedId);
}

// ========= 任务 1：pending 申请 48h 未处理自动取消（BR-02 / FR-08） =========
// 每 5 分钟跑一次，取消超过 48h 的 pending 申请，通知双方
function cancelExpiredPendingApps() {
  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    // 先取出来发通知，再改状态（better-sqlite3 的 UPDATE ... RETURNING 不可用）
    const expired = db.prepare(
      `SELECT id, applicant_id, owner_id FROM borrow_records
       WHERE status = 'pending' AND expire_at < ?`
    ).all(now);

    db.prepare(
      `UPDATE borrow_records SET status = 'cancelled'
       WHERE status = 'pending' AND expire_at < ?`
    ).run(now);

    expired.forEach(r => {
      sendMessage(r.applicant_id, 'borrow_cancelled', '借阅申请已取消（超时）',
        `申请超过 48 小时未处理，已自动取消。`, r.id, db);
      sendMessage(r.owner_id, 'borrow_cancelled', '借阅申请已自动取消',
        `持有人超时未处理，申请已自动取消。`, r.id, db);
    });

    return expired.length;
  });

  try {
    const n = tx();
    if (n > 0) console.log(`[cron] 已取消 ${n} 条过期 pending 申请`);
    return n;
  } catch (e) {
    console.error('[cron] cancelExpiredPendingApps 失败:', e.message);
    return 0;
  }
}

// ========= 任务 2：pending 申请临近过期（剩余 < 1h）提醒持有人 =========
// 每 5 分钟跑一次，只提醒一次（用 reminders 标记或 messages 已发送检查）
// 简化版：直接发消息，依赖 messages 表自然堆积；或加 borrow_records.reminded_at 字段
// 这里用 messages 表做简单去重 —— 已存在的同 related_id + type 就不再发
function remindPendingExpiringSoon() {
  const now = new Date();
  const soon = new Date(now.getTime() + 60 * 60 * 1000).toISOString(); // 1h 内过期
  const nowStr = now.toISOString();

  const tx = db.transaction(() => {
    const candidates = db.prepare(
      `SELECT br.id, br.owner_id
       FROM borrow_records br
       WHERE br.status = 'pending'
         AND br.expire_at > ?
         AND br.expire_at < ?
         AND NOT EXISTS (
           SELECT 1 FROM messages m
           WHERE m.related_id = br.id
             AND m.type = 'borrow_expiring_soon'
         )`
    ).all(nowStr, soon);

    candidates.forEach(r => {
      sendMessage(r.owner_id, 'borrow_expiring_soon', '借阅申请即将过期',
        `有一条申请不到 1 小时就会自动取消，请尽快处理！`, r.id, db);
    });

    return candidates.length;
  });

  try {
    const n = tx();
    if (n > 0) console.log(`[cron] 已提醒 ${n} 条即将过期的申请`);
    return n;
  } catch (e) {
    console.error('[cron] remindPendingExpiringSoon 失败:', e.message);
    return 0;
  }
}

// ========= 任务 3：agreed 后 7 天未交付自动取消（FR-09 / BR-06） =========
// 每 10 分钟跑一次。注意：此时卡带状态还是 available，直接取消记录即可
function cancelExpiredAgreedApps() {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const tx = db.transaction(() => {
    // 取出来发通知
    const expired = db.prepare(
      `SELECT id, applicant_id, owner_id, card_id FROM borrow_records
       WHERE status = 'agreed' AND agreed_at < ?`
    ).all(sevenDaysAgo);

    // 改状态（卡带本身还是 available，因为 confirmed-deliver 还没跑过）
    db.prepare(
      `UPDATE borrow_records SET status = 'cancelled'
       WHERE status = 'agreed' AND agreed_at < ?`
    ).run(sevenDaysAgo);

    // 卡带如果意外被置成 borrowed（理论上不会，但防御性恢复）
    const cardIds = [...new Set(expired.map(r => r.card_id))];
    if (cardIds.length) {
      const placeholders = cardIds.map(() => '?').join(',');
      db.prepare(`UPDATE cards SET status = 'available' WHERE id IN (${placeholders}) AND status = 'borrowed'`)
        .run(...cardIds);
    }

    expired.forEach(r => {
      sendMessage(r.applicant_id, 'borrow_cancelled', '借阅已取消（超期未交付）',
        `持有人同意后 7 天未完成交付，借阅已自动取消。`, r.id, db);
      sendMessage(r.owner_id, 'borrow_cancelled', '借阅已自动取消',
        `你同意的借阅超过 7 天未交付，已自动取消，卡带恢复可借。`, r.id, db);
    });

    return expired.length;
  });

  try {
    const n = tx();
    if (n > 0) console.log(`[cron] 已取消 ${n} 条超期未交付的 agreed 记录`);
    return n;
  } catch (e) {
    console.error('[cron] cancelExpiredAgreedApps 失败:', e.message);
    return 0;
  }
}

// ========= 手动触发入口（用于测试） =========
// node -e "require('./cron').runAll()"
function runAll() {
  cancelExpiredPendingApps();
  remindPendingExpiringSoon();
  cancelExpiredAgreedApps();
}

module.exports = {
  cancelExpiredPendingApps,
  remindPendingExpiringSoon,
  cancelExpiredAgreedApps,
  runAll,
};
