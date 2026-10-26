// API 请求封装
const API_BASE = '/api';

function getToken() {
  return localStorage.getItem('token');
}

export function setToken(token) {
  if (token) {
    localStorage.setItem('token', token);
  } else {
    localStorage.removeItem('token');
  }
}

async function request(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers
  };
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || `请求失败 (${response.status})`);
  }
  return data;
}

// 认证
export const auth = {
  login: (username, password) => request('/auth/login', {
    method: 'POST', body: JSON.stringify({ username, password })
  }),
  register: (data) => request('/auth/register', {
    method: 'POST', body: JSON.stringify(data)
  }),
  getMe: () => request('/auth/me'),
  updateMe: (data) => request('/auth/me', { method: 'PUT', body: JSON.stringify(data) })
};

// 卡带
export const cards = {
  list: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/cards?${qs}`);
  },
  mine: () => request('/cards/mine/list'),
  detail: (id) => request(`/cards/${id}`),
  create: (data) => request('/cards', { method: 'POST', body: JSON.stringify(data) }),
  update: (id, data) => request(`/cards/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id) => request(`/cards/${id}`, { method: 'DELETE' })
};

// 借阅
export const borrow = {
  request: (card_id, initial_message) => request('/borrow/request', {
    method: 'POST', body: JSON.stringify({ card_id, initial_message })
  }),
  agree: (id) => request(`/borrow/${id}/agree`, { method: 'POST' }),
  reject: (id) => request(`/borrow/${id}/reject`, { method: 'POST' }),
  confirmDeliver: (id) => request(`/borrow/${id}/confirm-deliver`, { method: 'POST' }),
  requestReturn: (id) => request(`/borrow/${id}/request-return`, { method: 'POST' }),
  confirmReturn: (id) => request(`/borrow/${id}/confirm-return`, { method: 'POST' }),
  cancel: (id) => request(`/borrow/${id}/cancel`, { method: 'POST' }),
  addMessage: (id, content) => request(`/borrow/${id}/message`, {
    method: 'POST', body: JSON.stringify({ content })
  }),
  myApplications: () => request('/borrow/mine/applications'),
  myIncoming: () => request('/borrow/mine/incoming'),
  detail: (id) => request(`/borrow/${id}`),
  statusMap: () => request('/borrow/status/helper')
};

// 消息
export const messages = {
  list: () => request('/messages'),
  unreadCount: () => request('/messages/unread-count'),
  readAll: () => request('/messages/read-all', { method: 'POST' }),
  readOne: (id) => request(`/messages/${id}/read`, { method: 'POST' }),
  delete: (id) => request(`/messages/${id}`, { method: 'DELETE' })
};

// 园区
export const parks = {
  list: () => request('/parks')
};
