// 底部导航
import { NavLink } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { messages as msgApi } from '../api';

export default function BottomNav() {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    msgApi.unreadCount().then(r => setUnread(r.count)).catch(() => {});
    const timer = setInterval(() => {
      msgApi.unreadCount().then(r => setUnread(r.count)).catch(() => {});
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  return (
    <nav className="bottom-nav">
      <NavLink to="/" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
        <span className="nav-icon">🎮</span>
        卡带
      </NavLink>
      <NavLink to="/my-cards" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
        <span className="nav-icon">📚</span>
        我的
      </NavLink>
      <NavLink to="/borrow" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
        <span className="nav-icon">🔄</span>
        借阅
      </NavLink>
      <NavLink to="/messages" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
        <span className="nav-icon">💬</span>
        消息
        {unread > 0 && <span className="badge">{unread > 99 ? '99+' : unread}</span>}
      </NavLink>
      <NavLink to="/profile" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
        <span className="nav-icon">👤</span>
        我的
      </NavLink>
    </nav>
  );
}
