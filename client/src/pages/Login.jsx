// 登录页
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../store/AuthContext.jsx';

export default function Login({ onToast }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username || !password) {
      onToast('请填写完整信息');
      return;
    }
    setLoading(true);
    try {
      await login(username, password);
      onToast('登录成功');
      navigate('/');
    } catch (err) {
      onToast(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="page-content" style={{ paddingTop: '40px' }}>
      <div style={{ textAlign: 'center', marginBottom: '40px' }}>
        <div style={{ fontSize: '64px', marginBottom: '12px' }}>🎮</div>
        <h1 style={{ fontSize: '22px', marginBottom: '4px' }}>NS 卡带互借</h1>
        <p className="text-secondary">Switch 卡带社群共享平台</p>
      </div>

      <form onSubmit={handleSubmit} className="card">
        <div className="form-group">
          <label className="form-label">用户名</label>
          <input
            className="input"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="请输入用户名"
            autoComplete="username"
          />
        </div>

        <div className="form-group">
          <label className="form-label">密码</label>
          <input
            className="input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="请输入密码"
            autoComplete="current-password"
          />
        </div>

        <button className="btn btn-primary btn-block" type="submit" disabled={loading}>
          {loading ? '登录中...' : '登录'}
        </button>
      </form>

      <div className="text-center mt-16">
        <span className="text-secondary">还没有账号？</span>
        <Link to="/register" style={{ color: 'var(--primary)', marginLeft: '8px', textDecoration: 'none' }}>
          去注册
        </Link>
      </div>
    </div>
  );
}
