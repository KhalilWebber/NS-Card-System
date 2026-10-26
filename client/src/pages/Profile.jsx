// 个人中心
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../store/AuthContext.jsx';
import { parks as parksApi } from '../api';

export default function Profile({ onToast }) {
  const { user, logout, updateProfile } = useAuth();
  const navigate = useNavigate();
  const [nickname, setNickname] = useState(user?.nickname || '');
  const [parkId, setParkId] = useState(user?.park_id || '');
  const [parksList, setParksList] = useState([]);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    parksApi.list().then(setParksList).catch(() => {});
    setNickname(user?.nickname || '');
    setParkId(user?.park_id || '');
  }, [user]);

  const handleSave = async () => {
    try {
      await updateProfile({
        nickname: nickname.trim(),
        park_id: parkId || null
      });
      onToast('已更新');
      setEditing(false);
    } catch (err) {
      onToast(err.message);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div>
      <div className="header">
        <div className="header-title">👤 个人中心</div>
      </div>

      <div className="page-content">
        <div className="card">
          <div className="text-center" style={{ marginBottom: '16px' }}>
            <div style={{
              width: 64, height: 64, borderRadius: 32,
              background: 'linear-gradient(135deg, var(--primary), var(--secondary))',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '28px', margin: '0 auto 8px', color: '#fff'
            }}>
              {user?.nickname?.[0] || '?'}
            </div>
            <div style={{ fontSize: '18px', fontWeight: 600 }}>{user?.nickname}</div>
            <div className="text-secondary" style={{ fontSize: '13px' }}>
              @{user?.username}
            </div>
          </div>

          {editing ? (
            <div>
              <div className="form-group">
                <label className="form-label">昵称</label>
                <input
                  className="input"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">园区</label>
                <select
                  className="input"
                  value={parkId}
                  onChange={(e) => setParkId(e.target.value)}
                >
                  <option value="">-- 选择园区 --</option>
                  {parksList.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <button className="btn btn-outline" onClick={() => setEditing(false)}>取消</button>
                <button className="btn btn-primary" onClick={handleSave}>保存</button>
              </div>
            </div>
          ) : (
            <button className="btn btn-outline btn-block" onClick={() => setEditing(true)}>
              编辑资料
            </button>
          )}
        </div>

        <div className="card mt-16">
          <div style={{ display: 'grid', gap: '12px' }}>
            <MenuItem icon="🎮" label="我的卡带" onClick={() => navigate('/my-cards')} />
            <MenuItem icon="🔄" label="借阅记录" onClick={() => navigate('/borrow')} />
            <MenuItem icon="💬" label="消息中心" onClick={() => navigate('/messages')} />
          </div>
        </div>

        <button
          className="btn btn-outline btn-block mt-16"
          style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}
          onClick={handleLogout}
        >退出登录</button>

        <div className="text-center text-secondary mt-16" style={{ fontSize: '12px' }}>
          NS 卡带互借系统 · v1.0
        </div>
      </div>
    </div>
  );
}

function MenuItem({ icon, label, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'center', gap: '12px',
        padding: '12px 14px', background: 'none', border: 'none',
        fontSize: '15px', cursor: 'pointer', borderRadius: '8px',
        textAlign: 'left', width: '100%'
      }}
    >
      <span style={{ fontSize: '20px' }}>{icon}</span>
      <span style={{ flex: 1 }}>{label}</span>
      <span style={{ color: 'var(--text-secondary)' }}>›</span>
    </button>
  );
}
