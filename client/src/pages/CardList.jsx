// 卡带列表页
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { cards as cardsApi } from '../api';

export default function CardList({ onToast }) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [filter, setFilter] = useState(''); // '' | 'available' | 'borrowed'
  const navigate = useNavigate();

  const load = async () => {
    setLoading(true);
    try {
      const data = await cardsApi.list({ q: keyword, status: filter });
      setList(data);
    } catch (err) {
      onToast(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [keyword, filter]);

  return (
    <div>
      <div className="header">
        <div className="header-title">🎮 卡带市场</div>
      </div>

      <div style={{ padding: '12px 16px', background: '#fff' }}>
        <input
          className="input"
          placeholder="搜索卡带名称..."
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
      </div>

      <div className="tab-bar">
        <button
          className={`tab-item ${filter === '' ? 'active' : ''}`}
          onClick={() => setFilter('')}
        >全部</button>
        <button
          className={`tab-item ${filter === 'available' ? 'active' : ''}`}
          onClick={() => setFilter('available')}
        >可借</button>
        <button
          className={`tab-item ${filter === 'borrowed' ? 'active' : ''}`}
          onClick={() => setFilter('borrowed')}
        >已借出</button>
      </div>

      <div className="page-content" style={{ paddingTop: '12px' }}>
        {loading ? (
          <div className="empty">加载中...</div>
        ) : list.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">📭</div>
            <div>还没有卡带，去"我的"添加第一张吧！</div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '12px' }}>
            {list.map(card => (
              <div
                key={card.id}
                className="card"
                style={{ cursor: 'pointer' }}
                onClick={() => navigate(`/cards/${card.id}`)}
              >
                <div className="flex-between">
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '16px', fontWeight: 600, marginBottom: '6px' }}>
                      {card.title}
                    </div>
                    <div className="text-secondary" style={{ fontSize: '13px' }}>
                      👤 {card.owner_nickname}
                      {card.park_name ? `  ·  📍 ${card.park_name}` : ''}
                    </div>
                  </div>
                  <div>
                    <span className={`badge-status badge-${card.status === 'borrowed' ? 'borrowed' : 'available'}`}>
                      {card.status === 'borrowed' ? '已借出' : '可借'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
