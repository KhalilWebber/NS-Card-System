// NS 定时任务回归测试（独立临时数据库）
// 运行：在 server 目录执行 `node tests/cron_tests.js`
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-card-cron-'));
process.env.DB_PATH = path.join(tmpDir, 'test.db');
process.env.NODE_ENV = 'test';

const db = require('../db');
const cron = require('../cron');

const results = [];
function check(name, cond, detail = '') {
  const pass = !!cond;
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ' :: ' + detail : ''}`);
}

const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const sqliteUTC = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

db.exec('DELETE FROM borrow_messages; DELETE FROM messages; DELETE FROM borrow_records; DELETE FROM cards; DELETE FROM users;');
const u1 = db.prepare('INSERT INTO users (username, password_hash, nickname, park_id) VALUES (?,?,?,?)').run('cron_owner', 'x', '任务持有者', 1).lastInsertRowid;
const u2 = db.prepare('INSERT INTO users (username, password_hash, nickname, park_id) VALUES (?,?,?,?)').run('cron_borrower', 'x', '任务借阅人', 2).lastInsertRowid;

function addCard(status = 'available') {
  return db.prepare('INSERT INTO cards (title, owner_id, status) VALUES (?,?,?)').run('任务卡带', u1, status).lastInsertRowid;
}
function addBorrow({ card_id, applicant_id = u2, owner_id = u1, status, expire_at = null, agreed_at = null, delivered_at = null, created_at = null }) {
  return db.prepare(`INSERT INTO borrow_records
    (card_id, applicant_id, owner_id, status, expire_at, agreed_at, delivered_at, created_at)
    VALUES (?,?,?,?,?,?,?,?)`).run(card_id, applicant_id, owner_id, status, expire_at, agreed_at, delivered_at, created_at).lastInsertRowid;
}
function msgsFor(recordId) {
  return db.prepare('SELECT * FROM messages WHERE related_id = ? ORDER BY id').all(recordId);
}

// 1. pending 过期自动取消
const c1 = addCard();
const r1 = addBorrow({ card_id: c1, status: 'pending', expire_at: iso(now - 60 * 60 * 1000), created_at: sqliteUTC(now - 50 * 60 * 60 * 1000) });
let n = cron.cancelExpiredPendingApps();
check('pending 过期自动取消', n === 1 && db.prepare('SELECT status FROM borrow_records WHERE id=?').get(r1).status === 'cancelled', `n=${n}`);
check('过期取消通知双方', msgsFor(r1).filter(m => m.type === 'borrow_cancelled').length === 2, `messages=${msgsFor(r1).length}`);

// 2. pending 临近过期提醒 + 去重
const c2 = addCard();
const r2 = addBorrow({ card_id: c2, status: 'pending', expire_at: iso(now + 30 * 60 * 1000), created_at: sqliteUTC(now) });
n = cron.remindPendingExpiringSoon();
check('pending 临近过期提醒', n === 1, `n=${n}`);
check('临近过期提醒发给持有人', msgsFor(r2).some(m => m.type === 'borrow_expiring_soon'), '');
n = cron.remindPendingExpiringSoon();
check('临近过期提醒去重', n === 0, `第二次 n=${n}`);

// 3. pending 未临近过期不提醒
const c3 = addCard();
const r3 = addBorrow({ card_id: c3, status: 'pending', expire_at: iso(now + 2 * 60 * 60 * 1000), created_at: sqliteUTC(now) });
n = cron.remindPendingExpiringSoon();
check('未进入 1h 窗口不提醒', n === 0, `n=${n}`);

// 4. agreed 7 天未交付自动取消，并恢复卡带
const c4 = addCard('borrowed');
const r4 = addBorrow({ card_id: c4, status: 'agreed', agreed_at: iso(now - 8 * 24 * 60 * 60 * 1000), created_at: sqliteUTC(now - 8 * 24 * 60 * 60 * 1000) });
n = cron.cancelExpiredAgreedApps();
check('agreed 超 7 天自动取消', n === 1 && db.prepare('SELECT status FROM borrow_records WHERE id=?').get(r4).status === 'cancelled', `n=${n}`);
check('agreed 超时后卡带恢复 available', db.prepare('SELECT status FROM cards WHERE id=?').get(c4).status === 'available', '');
check('agreed 超时通知双方', msgsFor(r4).filter(m => m.type === 'borrow_cancelled').length === 2, `messages=${msgsFor(r4).length}`);

// 5. agreed 6 天不取消
const c5 = addCard();
const r5 = addBorrow({ card_id: c5, status: 'agreed', agreed_at: iso(now - 6 * 24 * 60 * 60 * 1000), created_at: sqliteUTC(now - 6 * 24 * 60 * 60 * 1000) });
n = cron.cancelExpiredAgreedApps();
check('agreed 未满 7 天不取消', n === 0, `n=${n}`);

// 6. borrowed 超 30 天提醒 + 去重
const c6 = addCard('borrowed');
const r6 = addBorrow({ card_id: c6, status: 'borrowed', delivered_at: iso(now - 31 * 24 * 60 * 60 * 1000), created_at: sqliteUTC(now - 31 * 24 * 60 * 60 * 1000) });
n = cron.remindBorrowedOverdue();
check('borrowed 超 30 天提醒', n === 1, `n=${n}`);
check('30 天提醒通知双方', msgsFor(r6).filter(m => m.type === 'borrow_overdue').length === 2, `messages=${msgsFor(r6).length}`);
n = cron.remindBorrowedOverdue();
check('30 天提醒去重', n === 0, `第二次 n=${n}`);

// 7. borrowed 29 天不提醒
const c7 = addCard('borrowed');
const r7 = addBorrow({ card_id: c7, status: 'borrowed', delivered_at: iso(now - 29 * 24 * 60 * 60 * 1000), created_at: sqliteUTC(now - 29 * 24 * 60 * 60 * 1000) });
n = cron.remindBorrowedOverdue();
check('borrowed 未满 30 天不提醒', n === 0, `n=${n}`);

// 8. borrowed 超 90 天自动关闭，卡带恢复
const c8 = addCard('borrowed');
const r8 = addBorrow({ card_id: c8, status: 'borrowed', delivered_at: iso(now - 91 * 24 * 60 * 60 * 1000), created_at: sqliteUTC(now - 91 * 24 * 60 * 60 * 1000) });
n = cron.closeBorrowedAfterNinetyDays();
check('borrowed 超 90 天自动关闭', n === 1 && db.prepare('SELECT status FROM borrow_records WHERE id=?').get(r8).status === 'cancelled', `n=${n}`);
check('90 天关闭后卡带恢复 available', db.prepare('SELECT status FROM cards WHERE id=?').get(c8).status === 'available', '');
check('90 天关闭通知双方', msgsFor(r8).filter(m => m.type === 'borrow_auto_closed').length === 2, `messages=${msgsFor(r8).length}`);

// 9. borrowed 89 天不关闭
const c9 = addCard('borrowed');
const r9 = addBorrow({ card_id: c9, status: 'borrowed', delivered_at: iso(now - 89 * 24 * 60 * 60 * 1000), created_at: sqliteUTC(now - 89 * 24 * 60 * 60 * 1000) });
n = cron.closeBorrowedAfterNinetyDays();
check('borrowed 未满 90 天不关闭', n === 0, `n=${n}`);

const summary = { total: results.length, pass: results.filter(x => x.pass).length, fail: results.filter(x => !x.pass).length };
console.log('\n===== SUMMARY =====');
console.log(JSON.stringify(summary));
if (summary.fail > 0) process.exitCode = 1;

try {
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
} catch (_) {}
