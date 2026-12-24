# NS 卡带互借系统｜后端回归测试

测试使用**独立临时数据库**（系统临时目录），不会修改 `server/data/ns-card.db`。需要 Node.js 18+。

## 运行

```powershell
cd server
npm test
# 或
npm run test:api
npm run test:cron
```

- `tests/api_tests.js`：注册/登录/JWT/权限、卡带、借阅状态机、48h 配置、通知去重、部分更新等接口回归。
- `tests/cron_tests.js`：pending 过期、agreed 7 天未交付、borrowed 30 天提醒/90 天关闭及消息去重。

## 说明

- 测试会在临时库中创建自己的用户、邀请码、卡带和借阅记录；不会读取或污染正式库。
- `api_tests.js` 会以随机端口启动 Express app；`index.js` 已导出 app，直接 `node index.js` 时仍会启动监听与定时任务。
- 本轮修复覆盖：48h 超时配置、同意后重复借出、历史记录重复通知、删除有借阅记录卡带返回 400、部分更新丢字段。
