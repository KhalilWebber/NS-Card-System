// 注册页
import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../store/AuthContext.jsx';
import { parks as parksApi } from '../api';

export default function Register({ onToast }) {
  const [form, setForm] = useState({
    username: '', password: '', nickname: '', park_id: '', invite_code: ''
  });
  const [parksList, setParksList] = useState([]);
  const [loading, setLoading] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    parksApi.list().then(setParksList).catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const { username, password, nickname, invite_code } = form;
    if (!username || !password || !nickname || !invite_code) {
      onToast('请填写所有必填项');
      return;
    }
    if (password.length < 6) {
      onToast('密码至少 6 位');
      return;
    }
    setLoading(true);
    try {
      await register({
        username, password, nickname,
        park_id: form.park_id || null,
        invite_code
      });
      onToast('注册成功');
      navigate('/');
    } catch (err) {
      onToast(err.message);
    } finally {
      setLoading(false);
    }
  };

  const update = (key, value) => setForm(f => ({ ...f, [key]: value }));

  return (
    <div className="page-content" style={{ paddingTop: '20px' }}>
      <h1 className="header-title text-center" style={{ marginBottom: '20px' }}>创建账号</h1>

      <form onSubmit={handleSubmit} className="card">
        <div className="form-group">
          <label className="form-label">邀请码 *</label>
          <input
            className="input"
            value={form.invite_code}
            onChange={(e) => update('invite_code', e.target.value)}
            placeholder="请输入群友分享的邀请码"
          />
        </div>

        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">用户名 *</label>
            <input
              className="input"
              value={form.username}
              onChange={(e) => update('username', e.target.value)}
              placeholder="登录用"
            />
          </div>
          <div className="form-group">
            <label className="form-label">昵称 *</label>
            <input
              className="input"
              value={form.nickname}
              onChange={(e) => update('nickname', e.target.value)}
              placeholder="显示用"
            />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label">密码 *</label>
          <input
            className="input"
            type="password"
            value={form.password}
            onChange={(e) => update('password', e.target.value)}
            placeholder="至少 6 位"
          />
        </div>

        <div className="form-group">
          <label className="form-label">园区</label>
          <select
            className="input"
            value={form.park_id}
            onChange={(e) => update('park_id', e.target.value)}
          >
            <option value="">-- 选择你的园区 --</option>
            {parksList.map(p => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>

        <button className="btn btn-primary btn-block" type="submit" disabled={loading}>
          {loading ? '注册中...' : '注册'}
        </button>
      </form>

      <div className="text-center mt-16">
        <span className="text-secondary">已有账号？</span>
        <Link to="/login" style={{ color: 'var(--primary)', marginLeft: '8px', textDecoration: 'none' }}>
          去登录
        </Link>
      </div>
    </div>
  );
}
