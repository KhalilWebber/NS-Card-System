// 主应用路由
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './store/AuthContext.jsx';
import BottomNav from './components/BottomNav.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import CardList from './pages/CardList.jsx';
import CardDetail from './pages/CardDetail.jsx';
import MyCards from './pages/MyCards.jsx';
import AddCard from './pages/AddCard.jsx';
import MyBorrows from './pages/MyBorrows.jsx';
import BorrowDetail from './pages/BorrowDetail.jsx';
import Messages from './pages/Messages.jsx';
import Profile from './pages/Profile.jsx';
import { useState } from 'react';

function Toast({ msg }) {
  if (!msg) return null;
  return <div className="toast">{msg}</div>;
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex-center" style={{ height: '100vh' }}>加载中...</div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  const [toast, setToast] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2000);
  };

  return (
    <AuthProvider>
      <BrowserRouter>
        <AppContent showToast={showToast} />
        <Toast msg={toast} />
      </BrowserRouter>
    </AuthProvider>
  );
}

function AppContent({ showToast }) {
  const { user } = useAuth();

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login onToast={showToast} />} />
        <Route path="/register" element={<Register onToast={showToast} />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <>
      <Routes>
        <Route path="/" element={<CardList onToast={showToast} />} />
        <Route path="/cards/:id" element={<CardDetail onToast={showToast} />} />
        <Route path="/my-cards" element={<MyCards onToast={showToast} />} />
        <Route path="/my-cards/add" element={<AddCard onToast={showToast} />} />
        <Route path="/borrow" element={<MyBorrows onToast={showToast} />} />
        <Route path="/borrow/:id" element={<BorrowDetail onToast={showToast} />} />
        <Route path="/messages" element={<Messages onToast={showToast} />} />
        <Route path="/profile" element={<Profile onToast={showToast} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <BottomNav />
    </>
  );
}

// 导出 showToast 给页面用
export function useToast() {
  return useToastInternal();
}

function useToastInternal() {
  // 简化版 - 实际通过 props 传递
}
