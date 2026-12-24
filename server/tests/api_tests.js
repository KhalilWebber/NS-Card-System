// NS 卡带互借系统 API 回归测试（独立临时数据库；不依赖外部启动的服务）
// 运行：在 server 目录执行 `node tests/api_tests.js`（Node >= 18）
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-card-api-'));
process.env.DB_PATH = path.join(tmpDir, 'test.db');
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'ns-card-test-secret';

const db = require('../db');
const app = require('../index');

const results = [];
let server;
let BASE = '';

function check(name, cond, detail = '') {
  const pass = !!cond;
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ' :: ' + detail : ''}`);
}

async function call(method, urlPath, token, body) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(BASE + urlPath, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = text;
  try { json = JSON.parse(text); } catch (_) {}
  return { status: res.status, json };
}

function parseSqliteUTC(s) {
  if (!s) return NaN;
  if (s.includes('T')) return new Date(s).getTime();
  return new Date(s.replace(' ', 'T') + 'Z').getTime();
}

async function main() {
  server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  BASE = `http://127.0.0.1:${server.address().port}`;

  // 为当前临时库准备邀请码
  const codes = ['TESTA1', 'TESTB2', 'TESTC3', 'TESTD4', 'TESTE5'];
  const insCode = db.prepare('INSERT INTO invite_codes (code) VALUES (?)');
  codes.forEach(c => insCode.run(c));
  db.prepare("INSERT OR IGNORE INTO parks (name) VALUES ('梅园')").run();

  const health = await call('GET', '/api/health');
  check('健康检查 /api/health', health.status === 200 && health.json.status === 'ok', `status=${health.status}`);

  const ts = Date.now();
  const users = {
    owner: { username: `t_owner_${ts}`, nickname: '测试甲', password: 'Passw0rd!', code: codes[0] },
    b1: { username: `t_b1_${ts}`, nickname: '测试乙', password: 'Passw0rd!', code: codes[1] },
    b2: { username: `t_b2_${ts}`, nickname: '测试丙', password: 'Passw0rd!', code: codes[2] },
    b3: { username: `t_b3_${ts}`, nickname: '测试丁', password: 'Passw0rd!', code: codes[3] },
  };

  for (const [key, u] of Object.entries(users)) {
    const r = await call('POST', '/api/auth/register', null, {
      username: u.username, password: u.password, nickname: u.nickname, park_id: 1, invite_code: u.code,
    });
    check(`注册用户 ${key}`, r.status === 200 && r.json.token, `status=${r.status}`);
    if (r.json && r.json.token) {
      u.token = r.json.token;
      u.id = r.json.user.id;
    }
  }

  // 注册负向
  let r = await call('POST', '/api/auth/register', null, {
    username: `t_weak_${ts}`, password: '12345', nickname: '弱密码', park_id: 1, invite_code: 'INVALID',
  });
  check('弱密码注册被拒绝', r.status === 400, `status=${r.status}`);

  r = await call('POST', '/api/auth/register', null, {
    username: `t_badinv_${ts}`, password: 'Passw0rd!', nickname: '坏邀请码', park_id: 1, invite_code: 'INVALID',
  });
  check('无效邀请码注册被拒绝', r.status === 400, `status=${r.status}`);

  r = await call('POST', '/api/auth/register', null, {
    username: users.owner.username, password: 'Passw0rd!', nickname: '重复用户名', park_id: 1, invite_code: codes[4],
  });
  check('重复用户名注册被拒绝', r.status === 400, `status=${r.status}`);

  r = await call('POST', '/api/auth/register', null, {
    username: `t_reuse_${ts}`, password: 'Passw0rd!', nickname: '复用邀请码', park_id: 1, invite_code: codes[0],
  });
  check('已用邀请码复用被拒绝', r.status === 400, `status=${r.status}`);

  // 登录与鉴权
  r = await call('POST', '/api/auth/login', null, { username: users.owner.username, password: users.owner.password });
  check('正确密码登录', r.status === 200 && r.json.token, `status=${r.status}`);
  r = await call('POST', '/api/auth/login', null, { username: users.owner.username, password: 'wrong-password' });
  check('错误密码登录被拒绝', r.status === 401, `status=${r.status}`);
  r = await call('GET', '/api/cards');
  check('无 token 访问接口被拒绝', r.status === 401, `status=${r.status}`);
  r = await call('GET', '/api/cards', 'invalid.token.value');
  check('无效 token 访问接口被拒绝', r.status === 401, `status=${r.status}`);

  // 创建卡带
  async function createCard(ownerToken, title, imageUrl) {
    return call('POST', '/api/cards', ownerToken, { title, image_url: imageUrl });
  }
  const card1 = await createCard(users.owner.token, `测试卡带A_${ts}`, 'https://example.com/a.png');
  check('创建卡带', card1.status === 201 && card1.json.id, `status=${card1.status}`);
  const card2 = await createCard(users.owner.token, `测试卡带B_${ts}`, 'https://example.com/b.png');
  const card3 = await createCard(users.owner.token, `测试卡带C_${ts}`, 'https://example.com/c.png');
  const card4 = await createCard(users.owner.token, `测试卡带D_${ts}`, 'https://example.com/d.png');
  const c1 = card1.json.id, c2 = card2.json.id, c3 = card3.json.id, c4 = card4.json.id;

  r = await call('GET', `/api/cards?q=${encodeURIComponent('测试卡带A_' + ts)}`, users.owner.token);
  check('按名称搜索卡带', r.status === 200 && r.json.length === 1, `status=${r.status} count=${(r.json || []).length}`);
  r = await call('GET', `/api/cards/${c1}`, users.owner.token);
  check('卡带详情', r.status === 200 && r.json.id === c1, `status=${r.status}`);

  r = await call('POST', '/api/borrow/request', users.owner.token, { card_id: c1, initial_message: '自借' });
  check('不能借自己的卡带', r.status === 400, `status=${r.status}`);

  // 同卡多 pending
  r = await call('POST', '/api/borrow/request', users.b1.token, { card_id: c1, initial_message: '我想借A' });
  const recB1 = r.status === 201 ? r.json.id : null;
  check('申请人1发起借阅', r.status === 201 && recB1, `status=${r.status}`);
  r = await call('POST', '/api/borrow/request', users.b2.token, { card_id: c1, initial_message: '我也想借A' });
  const recB2 = r.status === 201 ? r.json.id : null;
  check('申请人2发起借阅（同卡多 pending）', r.status === 201 && recB2, `status=${r.status}`);
  r = await call('POST', '/api/borrow/request', users.b1.token, { card_id: c1 });
  check('同一申请人重复申请被拒绝', r.status === 400, `status=${r.status}`);

  // 48h 超时配置
  const recRow = db.prepare('SELECT created_at, expire_at FROM borrow_records WHERE id = ?').get(recB1);
  const expireHours = (parseSqliteUTC(recRow.expire_at) - parseSqliteUTC(recRow.created_at)) / 3600000;
  check('待处理申请的 expire_at 为 48 小时', Math.abs(expireHours - 48) < 0.1, `实际约为 ${expireHours.toFixed(2)} 小时`);

  // 同意申请人1
  r = await call('POST', `/api/borrow/${recB1}/agree`, users.owner.token);
  check('持有人同意申请人1', r.status === 200 && r.json.success, `status=${r.status}`);
  const afterAgree = db.prepare('SELECT id, status FROM borrow_records WHERE card_id = ? ORDER BY id').all(c1);
  check('同意后申请人2的 pending 自动取消', afterAgree.some(x => x.id === recB2 && x.status === 'cancelled'), JSON.stringify(afterAgree));
  check('同一卡同时只有一份 agreed', afterAgree.filter(x => x.status === 'agreed').length === 1, JSON.stringify(afterAgree));

  // 已同意后不能再申请
  r = await call('POST', '/api/borrow/request', users.b2.token, { card_id: c1 });
  check('已同意后同一卡拒绝新申请', r.status === 400, `status=${r.status}`);

  // 确认交付与归还（卡1）
  r = await call('POST', `/api/borrow/${recB1}/confirm-deliver`, users.owner.token);
  check('确认交付', r.status === 200, `status=${r.status}`);
  check('同一卡只有一份 borrowed', db.prepare("SELECT COUNT(*) c FROM borrow_records WHERE card_id = ? AND status = 'borrowed'").get(c1).c === 1, '');
  r = await call('POST', `/api/borrow/${recB1}/request-return`, users.b1.token);
  check('发起归还', r.status === 200, `status=${r.status}`);
  r = await call('POST', `/api/borrow/${recB1}/confirm-return`, users.owner.token);
  check('确认归还', r.status === 200, `status=${r.status}`);
  r = await call('GET', `/api/cards/${c1}`, users.owner.token);
  check('归还后卡带为 available', r.status === 200 && r.json.status === 'available', `card.status=${r.json && r.json.status}`);

  // 正常新流程（卡2）
  r = await call('POST', '/api/borrow/request', users.b3.token, { card_id: c2, initial_message: '正常借B' });
  const recHappy = r.status === 201 ? r.json.id : null;
  check('正常流程：发起借阅', r.status === 201, `status=${r.status}`);
  r = await call('POST', `/api/borrow/${recHappy}/agree`, users.owner.token);
  check('正常流程：持有人同意', r.status === 200, `status=${r.status}`);
  r = await call('POST', `/api/borrow/${recHappy}/confirm-deliver`, users.b3.token);
  check('正常流程：确认交付', r.status === 200, `status=${r.status}`);
  r = await call('GET', `/api/cards/${c2}`, users.owner.token);
  check('正常流程：借出后卡带为 borrowed', r.status === 200 && r.json.status === 'borrowed', `card.status=${r.json && r.json.status}`);
  r = await call('POST', `/api/borrow/${recHappy}/request-return`, users.b3.token);
  check('正常流程：发起归还', r.status === 200, `status=${r.status}`);
  r = await call('POST', `/api/borrow/${recHappy}/confirm-return`, users.owner.token);
  check('正常流程：确认归还', r.status === 200, `status=${r.status}`);
  r = await call('GET', `/api/cards/${c2}`, users.owner.token);
  check('正常流程：归还后卡带为 available', r.status === 200 && r.json.status === 'available', `card.status=${r.json && r.json.status}`);

  // 拒绝 / 取消
  r = await call('POST', '/api/borrow/request', users.b1.token, { card_id: c3 });
  const recReject = r.status === 201 ? r.json.id : null;
  r = await call('POST', `/api/borrow/${recReject}/reject`, users.owner.token);
  check('拒绝申请', r.status === 200 && r.json.success, `status=${r.status}`);
  r = await call('POST', '/api/borrow/request', users.b2.token, { card_id: c3 });
  const recCancel = r.status === 201 ? r.json.id : null;
  r = await call('POST', `/api/borrow/${recCancel}/cancel`, users.b2.token);
  check('申请人取消 pending 申请', r.status === 200 && r.json.success, `status=${r.status}`);

  // 权限边界
  r = await call('POST', '/api/borrow/request', users.b1.token, { card_id: c4, initial_message: '权限测试' });
  const recPerm = r.status === 201 ? r.json.id : null;
  check('权限测试：发起申请', r.status === 201, `status=${r.status}`);
  r = await call('POST', `/api/borrow/${recPerm}/agree`, users.b2.token);
  check('非持有人不能同意', r.status === 403, `status=${r.status}`);
  r = await call('POST', `/api/borrow/${recPerm}/confirm-return`, users.b1.token);
  check('非持有人不能确认归还', r.status === 403, `status=${r.status}`);
  r = await call('DELETE', `/api/cards/${c4}`, users.b1.token);
  check('非卡主不能删除卡带', r.status === 403, `status=${r.status}`);

  r = await call('DELETE', `/api/cards/${c4}`, users.owner.token);
  check('卡带存在 pending 申请时删除返回 400', r.status === 400, `status=${r.status}`);
  check('删除被拒绝后卡带仍在', !!db.prepare('SELECT id FROM cards WHERE id = ?').get(c4), '');

  // 部分更新
  const card5 = await createCard(users.owner.token, `测试卡带E_${ts}`, 'https://example.com/e.png');
  const c5 = card5.json.id;
  r = await call('PUT', `/api/cards/${c5}`, users.owner.token, { title: `测试卡带E2_${ts}` });
  const c5row = db.prepare('SELECT title, image_url FROM cards WHERE id = ?').get(c5);
  check('仅更新标题保留 image_url', r.status === 200 && c5row.image_url === 'https://example.com/e.png', `image_url=${c5row.image_url}`);

  const ownerParkBefore = db.prepare('SELECT park_id FROM users WHERE id = ?').get(users.owner.id).park_id;
  r = await call('PUT', '/api/auth/me', users.owner.token, { nickname: '测试甲改名' });
  const ownerParkAfter = db.prepare('SELECT park_id FROM users WHERE id = ?').get(users.owner.id).park_id;
  check('仅改昵称保留 park_id', ownerParkAfter === ownerParkBefore, `before=${ownerParkBefore} after=${ownerParkAfter}`);

  // 历史记录删除保护 + 无记录可删除
  r = await call('DELETE', `/api/cards/${c2}`, users.owner.token);
  check('有历史借阅记录的卡带删除返回 400', r.status === 400, `status=${r.status}`);
  const cardNoHistory = await createCard(users.owner.token, `测试卡带F_${ts}`, null);
  r = await call('DELETE', `/api/cards/${cardNoHistory.json.id}`, users.owner.token);
  check('无借阅记录的卡带可删除', r.status === 200, `status=${r.status}`);

  // 历史取消记录不重复收通知
  const card6 = await createCard(users.owner.token, `测试卡带G_${ts}`, null);
  const c6 = card6.json.id;
  r = await call('POST', '/api/borrow/request', users.b1.token, { card_id: c6 });
  const recB1Cancel = r.status === 201 ? r.json.id : null;
  r = await call('POST', `/api/borrow/${recB1Cancel}/cancel`, users.b1.token);
  check('旧取消记录准备', r.status === 200, `status=${r.status}`);
  r = await call('POST', '/api/borrow/request', users.b2.token, { card_id: c6 });
  const recB2Agree = r.status === 201 ? r.json.id : null;
  r = await call('POST', `/api/borrow/${recB2Agree}/agree`, users.owner.token);
  check('历史取消记录：新的申请可正常同意', r.status === 200, `status=${r.status}`);
  const oldCancelledNotices = db.prepare(
    "SELECT COUNT(*) c FROM messages WHERE user_id = ? AND related_id = ? AND type = 'borrow_cancelled' AND content LIKE '%另一份申请%'"
  ).get(users.b1.id, recB1Cancel).c;
  check('历史取消记录不重复收到“另一份申请”通知', oldCancelledNotices === 0, `count=${oldCancelledNotices}`);

  // 消息
  r = await call('GET', '/api/messages/unread-count', users.b1.token);
  check('未读消息数量接口', r.status === 200 && typeof r.json.count === 'number', `status=${r.status}`);
  r = await call('POST', '/api/messages/read-all', users.b1.token);
  check('全部已读接口', r.status === 200 && r.json.success, `status=${r.status}`);
  r = await call('GET', '/api/messages/unread-count', users.b1.token);
  check('全部已读后未读为 0', r.status === 200 && r.json.count === 0, `count=${r.json && r.json.count}`);

  const summary = { total: results.length, pass: results.filter(x => x.pass).length, fail: results.filter(x => !x.pass).length };
  console.log('\n===== SUMMARY =====');
  console.log(JSON.stringify(summary));
  if (summary.fail > 0) process.exitCode = 1;
}

main()
  .catch(err => {
    console.error('TEST SCRIPT ERROR', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    try { if (server) await new Promise(resolve => server.close(resolve)); } catch (_) {}
    try { db.close(); } catch (_) {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  });
