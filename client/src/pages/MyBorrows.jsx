// 我的借阅列表
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { borrow as borrowApi } from '../api';

export default function MyBorrows({ onToast }) {
  const [tab, setTab] = useState('outgoing'); // outgoing=我申请的, incoming=别人申请我的
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const load = async () => {
    setLoading(true);
    try {
      const data = tab === 'outgoing'
        ? await borrowApi.myApplications()
        : await borrowApi.myIncoming();
      setList(data);
    } catch (err) {
      onToast(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [tab]);

  return (
    <div>
      <div className="header">
        <div className="header-title">🔄 借阅记录</div>
      </div>

      <div className="tab-bar">
        <button
          className={`tab-item ${tab === 'outgoing' ? 'active' : ''}`}
          onClick={() => setTab('outgoing')}
        >我申请的</button>
        <button
          className={`tab-item ${tab === 'incoming' ? 'active' : ''}`}
          onClick={() => setTab('incoming')}
        >别人申请我的</button>
      </div>

      <div className="page-content" style={{ paddingTop: '12px' }}>
        {loading ? (
          <div className="empty">加载中...</div>
        ) : list.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">📋</div>
            <div>还没有借阅记录</div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '12px' }}>
            {list.map(r => (
              <div
                key={r.id}
                className="card"
                style={{ cursor: 'pointer' }}
                onClick={() => navigate(`/borrow/${r.id}`)}
              >
                <div className="flex-between">
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '16px', fontWeight: 600 }}>{r.card_title}</div>
                    <div className="text-secondary" style={{ fontSize: '13px', marginTop: '4px' }}>
                      {tab === 'outgoing'
                        ? `向 ${r.owner_nickname} 申请`
                        : `${r.applicant_nickname} 申请借`}
                    </div>
                  </div>
                  <span className={`badge-status badge-${getStatusClass(r.status)}`}>
                    {getStatusText(r.status)}
                  </span>
                </div>
              </div>
            ))}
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
    agreed: '已同意待交付',
    delivering: '交付中',
    borrowed: '已借出',
    return_pending: '待归还确认',
    completed: '已完成',
    rejected: '已拒绝',
    cancelled: '已取消'
  };
  return map[status] || status;
}
