// 种子数据：预设园区、邀请码
const db = require('./db');

console.log('\n🌱 开始初始化种子数据...\n');

// 预设园区名称：西南大学学生生活园区
const defaultParks = [
  '梅园',
  '楠园',
  '竹园',
  '橘园',
  '杏园',
  '桃园',
  '李园',
  '荣昌校区',
  '其他'
];

const parkStmt = db.prepare('INSERT OR IGNORE INTO parks (name) VALUES (?)');
for (const park of defaultParks) {
  parkStmt.run(park);
}
console.log(`✅ 已预设 ${defaultParks.length} 个园区`);

// 生成邀请码（每个 5 个）
const inviteCount = 5;
const inviteStmt = db.prepare('INSERT INTO invite_codes (code) VALUES (?)');
const existingCount = db.prepare('SELECT COUNT(*) as c FROM invite_codes').get().c;

if (existingCount < inviteCount) {
  const toAdd = inviteCount - existingCount;
  console.log(`✅ 正在生成 ${toAdd} 个邀请码...`);
  const codes = [];
  for (let i = 0; i < toAdd; i++) {
    const code = Math.random().toString(36).substring(2, 10).toUpperCase();
    inviteStmt.run(code);
    codes.push(code);
  }
  console.log('\n🔑 你的邀请码：');
  codes.forEach(c => console.log(`   ${c}`));
  console.log(`\n共生成 ${toAdd} 个邀请码，已有 ${existingCount} 个，总计 ${existingCount + toAdd} 个`);
} else {
  const allCodes = db.prepare('SELECT * FROM invite_codes').all();
  console.log('\n🔑 当前所有邀请码：');
  allCodes.forEach(c => console.log(`   ${c.code} ${c.is_used ? '(已使用)' : ''}`));
}

console.log('\n🎉 种子数据初始化完成！\n');
