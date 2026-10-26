// 添加卡带
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cards as cardsApi } from '../api';

export default function AddCard({ onToast }) {
  const [title, setTitle] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      onToast('请输入卡带名称');
      return;
    }
    setLoading(true);
    try {
      const card = await cardsApi.create({ title: title.trim(), image_url: imageUrl.trim() || null });
      onToast('添加成功');
      navigate(`/cards/${card.id}`);
    } catch (err) {
      onToast(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="header">
        <button className="header-back" onClick={() => navigate(-1)}>←</button>
        <div className="header-title">添加卡带</div>
        <div style={{ width: 40 }} />
      </div>

      <div className="page-content">
        <form onSubmit={handleSubmit} className="card">
          <div className="form-group">
            <label className="form-label">卡带名称 *</label>
            <input
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="如：塞尔达传说 王国之泪"
            />
          </div>

          <div className="form-group">
            <label className="form-label">封面图片链接（可选）</label>
            <input
              className="input"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://..."
            />
          </div>

          <button className="btn btn-primary btn-block" type="submit" disabled={loading}>
            {loading ? '提交中...' : '保存'}
          </button>
        </form>
      </div>
    </div>
  );
}
