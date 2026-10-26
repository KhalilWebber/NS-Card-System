// 消息中心
import { useState, useEffect } from 'react';
import { messages as msgApi } from '../api';

export default function Messages({ onToast }) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const data = await msgApi.list();
      setList(data);
    } catch (err) {
      onToast(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleReadAll = async () => {
    try {
      await msgApi.readAll();
      load();
      onToast('已全部标记为已读');
    } catch (err) {
      onToast(err.message);
    }
  };

  const handleDelete = async (id) => {
    try {
      await msgApi.delete(id);
      load();
    } catch (err) {
      onToast(err.message);
    }
  };

  return (
    <div>
      <div className="header">
        <div className="header-title">💬 消息中心</div>
        {list.some(m => !m.is_read) && (
          <button
            className="btn btn-outline"
            style={{ padding: '6px 12px', fontSize: '12px' }}
            onClick={handleReadAll}
          >全部已读</button>
        )}
      </div>

      <div className="page-content">
        {loading ? (
          <div className="empty">加载中...</div>
        ) : list.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">📭</div>
            <div>暂无消息</div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '8px' }}>
            {list.map(m => (
              <div
                key={m.id}
                className="card"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  opacity: m.is_read ? 0.6 : 1
                }}
              >
                <div style={{ flex: 1 }}>
                  <div className="flex-between">
                    <strong style={{ fontSize: '14px' }}>
                      {!m.is_read && <span style={{ color: 'var(--primary)', marginRight: '4px' }}>●</span>}
                      {m.title}
                    </strong>
                    <span className="text-secondary" style={{ fontSize: '11px' }}>
                      {new Date(m.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  {m.content && (
                    <div className="text-secondary" style={{ fontSize: '13px', marginTop: '4px' }}>
                      {m.content}
                    </div>
                  )}
                </div>
                <button
                  className="header-back"
                  onClick={() => handleDelete(m.id)}
                  title="删除"
                >✕</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
