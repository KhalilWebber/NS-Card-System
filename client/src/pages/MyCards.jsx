// 我的卡带
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { cards as cardsApi } from '../api';

export default function MyCards({ onToast }) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const load = async () => {
    setLoading(true);
    try {
      const data = await cardsApi.mine();
      setList(data);
    } catch (err) {
      onToast(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleDelete = async (id) => {
    if (!confirm('确定删除这张卡带吗？')) return;
    try {
      await cardsApi.delete(id);
      onToast('已删除');
      load();
    } catch (err) {
      onToast(err.message);
    }
  };

  return (
    <div>
      <div className="header">
        <div className="header-title">📚 我的卡带</div>
        <button
          className="btn btn-primary"
          style={{ padding: '6px 14px', fontSize: '13px' }}
          onClick={() => navigate('/my-cards/add')}
        >
          + 添加
        </button>
      </div>

      <div className="page-content">
        {loading ? (
          <div className="empty">加载中...</div>
        ) : list.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">🎮</div>
            <div>还没有卡带</div>
            <div className="text-secondary mt-8" style={{ fontSize: '13px' }}>点击右上角"添加"来登记第一张卡带</div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '12px' }}>
            {list.map(card => (
              <div key={card.id} className="card">
                <div className="flex-between">
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '16px', fontWeight: 600 }}>{card.title}</div>
                    {card.park_name && (
                      <div className="text-secondary" style={{ fontSize: '13px', marginTop: '4px' }}>
                        📍 {card.park_name}
                      </div>
                    )}
                  </div>
                  <span className={`badge-status badge-${card.status === 'borrowed' ? 'borrowed' : 'available'}`}>
                    {card.status === 'borrowed' ? '已借出' : '可借'}
                  </span>
                </div>
                <div className="flex-end mt-16" style={{ gap: '8px' }}>
                  <button
                    className="btn btn-outline"
                    style={{ padding: '6px 12px', fontSize: '13px' }}
                    onClick={() => navigate(`/cards/${card.id}`)}
                  >详情</button>
                  <button
                    className="btn btn-outline"
                    style={{ padding: '6px 12px', fontSize: '13px', color: 'var(--danger)', borderColor: 'var(--danger)' }}
                    disabled={card.status === 'borrowed'}
                    onClick={() => handleDelete(card.id)}
                  >删除</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
