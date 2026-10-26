// 借阅记录详情 - 核心操作页面
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { borrow as borrowApi } from '../api';
import { useAuth } from '../store/AuthContext.jsx';

export default function BorrowDetail({ onToast }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [record, setRecord] = useState(null);
  const [newMsg, setNewMsg] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const data = await borrowApi.detail(id);
      setRecord(data);
    } catch (err) {
      onToast(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const action = async (apiFn, successMsg) => {
    try {
      await apiFn();
      onToast(successMsg);
      load();
    } catch (err) {
      onToast(err.message);
    }
  };

  const handleSendMsg = async () => {
    if (!newMsg.trim()) return;
    try {
      await borrowApi.addMessage(id, newMsg.trim());
      setNewMsg('');
      load();
    } catch (err) {
      onToast(err.message);
    }
  };

  if (loading) return <div className="empty">加载中...</div>;
  if (!record) return <div className="empty">记录不存在</div>;

  const isOwner = user.id === record.owner_id;
  const isApplicant = user.id === record.applicant_id;
  const status = record.status;

  return (
    <div>
      <div className="header">
        <button className="header-back" onClick={() => navigate(-1)}>←</button>
        <div className="header-title">借阅详情</div>
        <div style={{ width: 40 }} />
      </div>

      <div className="page-content">
        {/* 卡带信息 */}
        <div className="card">
          <div style={{ fontSize: '18px', fontWeight: 600, marginBottom: '12px' }}>
            🎮 {record.card_title}
          </div>
          <div className="flex-between">
            <div className="text-secondary" style={{ fontSize: '13px' }}>
              申请人: {record.applicant_nickname}
            </div>
            <div className="text-secondary" style={{ fontSize: '13px' }}>
              持有人: {record.owner_nickname}
            </div>
          </div>
          <div className="mt-16">
            <span className={`badge-status badge-${getStatusClass(status)}`}>
              {getStatusText(status)}
            </span>
          </div>
        </div>

        {/* 操作按钮区 */}
        <div className="card mt-16">
          <h3 style={{ fontSize: '15px', marginBottom: '12px' }}>操作</h3>

          {/* 持有人：同意/拒绝 */}
          {isOwner && status === 'pending' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <button
                className="btn btn-primary"
                onClick={() => action(() => borrowApi.agree(id), '已同意')}
              >同意</button>
              <button
                className="btn btn-outline"
                style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}
                onClick={() => action(() => borrowApi.reject(id), '已拒绝')}
              >拒绝</button>
            </div>
          )}

          {/* 申请人：取消申请 */}
          {isApplicant && status === 'pending' && (
            <button
              className="btn btn-outline btn-block"
              style={{ color: 'var(--danger)' }}
              onClick={() => action(() => borrowApi.cancel(id), '已取消')}
            >取消申请</button>
          )}

          {/* 已同意 -> 双方确认交付 */}
          {(isOwner || isApplicant) && status === 'agreed' && (
            <button
              className="btn btn-primary btn-block"
              onClick={() => action(() => borrowApi.confirmDeliver(id), '已标记为已借出')}
            >我已收到卡带 / 已交接完成</button>
          )}

          {/* 已借出 -> 申请人发起归还 */}
          {isApplicant && status === 'borrowed' && (
            <button
              className="btn btn-primary btn-block"
              onClick={() => action(() => borrowApi.requestReturn(id), '已发起归还')}
            >我要归还这张卡带</button>
          )}

          {/* 待归还确认 -> 持有人确认收到 */}
          {isOwner && status === 'return_pending' && (
            <button
              className="btn btn-primary btn-block"
              onClick={() => action(() => borrowApi.confirmReturn(id), '借阅已完成')}
            >我已收到卡带，确认归还</button>
          )}

          {/* 结束状态 */}
          {['completed', 'rejected', 'cancelled'].includes(status) && (
            <div className="text-center text-secondary">
              该流程已结束
            </div>
          )}
        </div>

        {/* 状态时间线 */}
        <div className="card mt-16">
          <h3 style={{ fontSize: '15px', marginBottom: '12px' }}>时间线</h3>
          <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: '2' }}>
            <div>📝 申请时间：{formatTime(record.created_at)}</div>
            {record.agreed_at && <div>✅ 同意时间：{formatTime(record.agreed_at)}</div>}
            {record.delivered_at && <div>📦 交付时间：{formatTime(record.delivered_at)}</div>}
            {record.return_requested_at && <div>↩️ 归还申请：{formatTime(record.return_requested_at)}</div>}
            {record.returned_at && <div>🎉 完成时间：{formatTime(record.returned_at)}</div>}
          </div>
        </div>

        {/* 留言区 */}
        <div className="card mt-16">
          <h3 style={{ fontSize: '15px', marginBottom: '12px' }}>留言</h3>

          {record.messages?.length > 0 ? (
            <div style={{ display: 'grid', gap: '8px', marginBottom: '12px' }}>
              {record.messages.map((m, i) => (
                <div key={i} style={{
                  background: '#f9f9fb',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  fontSize: '14px'
                }}>
                  <div className="flex-between" style={{ marginBottom: '4px' }}>
                    <strong>{m.sender_nickname}</strong>
                    <span className="text-secondary" style={{ fontSize: '11px' }}>
                      {formatTime(m.created_at)}
                    </span>
                  </div>
                  <div>{m.content}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-secondary" style={{ fontSize: '13px', marginBottom: '12px' }}>
              还没有留言
            </div>
          )}

          {!['completed', 'rejected', 'cancelled'].includes(status) && (
            <div>
              <textarea
                className="input"
                rows={2}
                value={newMsg}
                onChange={(e) => setNewMsg(e.target.value)}
                placeholder="补充留言..."
                style={{ marginBottom: '8px' }}
              />
              <button
                className="btn btn-secondary btn-block"
                onClick={handleSendMsg}
                disabled={!newMsg.trim()}
              >发送留言</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function getStatusClass(status) {
  const map = {
    pending: 'pending', agreed: 'agreed', delivering: 'borrowing',
    borrowed: 'borrowed', return_pending: 'return-pending',
    completed: 'completed', rejected: 'rejected', cancelled: 'cancelled'
  };
  return map[status] || 'pending';
}

function getStatusText(status) {
  const map = {
    pending: '待处理', agreed: '已同意待交付', delivering: '交付中',
    borrowed: '已借出', return_pending: '待归还确认',
    completed: '已完成', rejected: '已拒绝', cancelled: '已取消'
  };
  return map[status] || status;
}

function formatTime(t) {
  if (!t) return '-';
  return new Date(t).toLocaleString('zh-CN', {
    month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit'
  });
}
