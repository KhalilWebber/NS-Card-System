// 卡带详情页
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { cards as cardsApi, borrow as borrowApi } from '../api';
import { useAuth } from '../store/AuthContext.jsx';

export default function CardDetail({ onToast }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [card, setCard] = useState(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await cardsApi.detail(id);
      setCard(data);
    } catch (err) {
      onToast(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const handleBorrow = async () => {
    setSubmitting(true);
    try {
      await borrowApi.request(id, message);
      onToast('申请已发送');
      setMessage('');
      load();
    } catch (err) {
      onToast(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="empty">加载中...</div>;
  if (!card) return <div className="empty">卡带不存在</div>;

  const isOwner = card.owner_id === user?.id;
  const canBorrow = !isOwner && card.status !== 'borrowed';

  return (
    <div>
      <div className="header">
        <button className="header-back" onClick={() => navigate(-1)}>←</button>
        <div className="header-title">卡带详情</div>
        <div style={{ width: 40 }} />
      </div>

      <div className="page-content">
        <div className="card">
          <h2 style={{ fontSize: '20px', marginBottom: '12px' }}>{card.title}</h2>
          <div className="flex-between mb-16">
            <span className={`badge-status badge-${card.status === 'borrowed' ? 'borrowed' : 'available'}`}>
              {card.status === 'borrowed' ? '🔴 已借出' : '🟢 可借'}
            </span>
            {card.created_at && (
              <span className="text-secondary" style={{ fontSize: '12px' }}>
                登记于 {new Date(card.created_at).toLocaleDateString()}
              </span>
            )}
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '12px' }}>
            <div className="text-secondary" style={{ fontSize: '14px', marginBottom: '4px' }}>持有人</div>
            <div style={{ fontSize: '16px', marginBottom: '8px' }}>
              👤 {card.owner_nickname}
            </div>
            {card.park_name && (
              <>
                <div className="text-secondary" style={{ fontSize: '14px', marginBottom: '4px' }}>所在园区</div>
                <div style={{ fontSize: '16px' }}>📍 {card.park_name}</div>
              </>
            )}
          </div>
        </div>

        {/* 活跃借阅状态 */}
        {card.active_record && (
          <div className="card mt-16">
            <h3 style={{ fontSize: '15px', marginBottom: '12px' }}>当前借阅状态</h3>
            <div className="flex-between">
              <span>
                申请人：{card.active_record.applicant_nickname}
              </span>
              <span className={`badge-status badge-${getStatusClass(card.active_record.status)}`}>
                {getStatusText(card.active_record.status)}
              </span>
            </div>
            {card.active_record.initial_message && (
              <div className="mt-16 text-secondary" style={{ fontSize: '13px' }}>
                💬 {card.active_record.initial_message}
              </div>
            )}
          </div>
        )}

        {/* 发起借阅 */}
        {canBorrow && (
          <div className="card mt-16">
            <h3 style={{ fontSize: '15px', marginBottom: '12px' }}>发起借阅申请</h3>
            <div className="form-group">
              <label className="form-label">留言给持有人</label>
              <textarea
                className="input"
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="说点什么让对方更容易同意你的申请..."
              />
            </div>
            <button
              className="btn btn-primary btn-block"
              onClick={handleBorrow}
              disabled={submitting}
            >
              {submitting ? '发送中...' : '📤 发送借阅申请'}
            </button>
          </div>
        )}

        {isOwner && (
          <div className="card mt-16">
            <div className="text-center text-secondary">
              这是你自己的卡带，去"我的卡带"管理吧
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function getStatusClass(status) {
  const map = {
    pending: 'pending',
    agreed: 'agreed',
    delivering: 'borrowing',
    borrowed: 'borrowed',
    return_pending: 'return-pending',
    completed: 'completed',
    rejected: 'rejected',
    cancelled: 'cancelled'
  };
  return map[status] || 'pending';
}

function getStatusText(status) {
  const map = {
    pending: '待处理',
    agreed: '已同意，待交付',
    delivering: '交付中',
    borrowed: '已借出',
    return_pending: '待归还确认',
    completed: '已完成',
    rejected: '已拒绝',
    cancelled: '已取消'
  };
  return map[status] || status;
}
