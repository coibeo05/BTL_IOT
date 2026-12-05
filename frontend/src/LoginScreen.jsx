import React, { useState } from 'react';
import {
  Lock,
  User,
  ShieldCheck,
  Server,
  LogIn,
  Wifi,
  AlertCircle,
  CheckCircle2
} from 'lucide-react';
import {
  getBackendBaseUrl,
  setBackendBaseUrl,
  setAuthSession
} from './config';

export default function LoginScreen({ onLoginSuccess }) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [serverUrl, setServerUrl] = useState(getBackendBaseUrl());
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [healthMsg, setHealthMsg] = useState({ type: '', text: '' });

  const handleCheckServer = async () => {
    setBackendBaseUrl(serverUrl);
    setHealthMsg({ type: '', text: '' });
    try {
      const res = await fetch(`${getBackendBaseUrl()}/api/health`);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      setHealthMsg({
        type: 'ok',
        text: `Kết nối Backend OK (MQTT: ${data.mqtt_connected ? 'ONLINE' : 'OFFLINE'})`
      });
    } catch {
      setHealthMsg({
        type: 'err',
        text: 'Không kết nối được Backend! Kiểm tra lại IP máy tính & cổng 5000.'
      });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    setBackendBaseUrl(serverUrl);

    try {
      const res = await fetch(`${getBackendBaseUrl()}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Đăng nhập thất bại');
      } else {
        setAuthSession(data.token, data.user);
        onLoginSuccess(data.token, data.user);
      }
    } catch {
      setError('Không thể kết nối tới Backend Server. Vui lòng kiểm tra địa chỉ Server.');
      setShowServerConfig(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={loginStyles.wrapper}>
      <div style={loginStyles.card}>
        <div style={loginStyles.badge}>
          <ShieldCheck size={14} color="#38bdf8" />
          <span>IOT DIGITAL TWIN • JWT AUTHENTICATION</span>
        </div>

        <h1 style={loginStyles.title}>SMART HOME 3D</h1>
        <p style={loginStyles.subtitle}>
          Đăng nhập để giám sát & điều khiển căn hộ thông minh theo phân quyền
        </p>

        {/* Nút chọn nhanh 2 vai trò demo */}
        <div style={loginStyles.quickRoleRow}>
          <button
            type="button"
            onClick={() => {
              setUsername('admin');
              setPassword('admin123');
              setError('');
            }}
            style={{
              ...loginStyles.quickRoleBtn,
              borderColor: username === 'admin' ? '#38bdf8' : 'rgba(255,255,255,0.1)',
              color: username === 'admin' ? '#38bdf8' : '#94a3b8'
            }}
          >
            Admin (Toàn quyền)
          </button>
          <button
            type="button"
            onClick={() => {
              setUsername('viewer');
              setPassword('viewer123');
              setError('');
            }}
            style={{
              ...loginStyles.quickRoleBtn,
              borderColor: username === 'viewer' ? '#f59e0b' : 'rgba(255,255,255,0.1)',
              color: username === 'viewer' ? '#fbbf24' : '#94a3b8'
            }}
          >
            Viewer (Chỉ xem)
          </button>
        </div>

        <form onSubmit={handleSubmit} style={loginStyles.form}>
          <div style={loginStyles.inputGroup}>
            <User size={15} color="#94a3b8" />
            <input
              type="text"
              placeholder="Tên đăng nhập (admin / viewer)"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              style={loginStyles.input}
              required
            />
          </div>

          <div style={loginStyles.inputGroup}>
            <Lock size={15} color="#94a3b8" />
            <input
              type="password"
              placeholder="Mật khẩu"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={loginStyles.input}
              required
            />
          </div>

          <button
            type="button"
            onClick={() => setShowServerConfig(!showServerConfig)}
            style={loginStyles.serverToggleBtn}
          >
            <Server size={13} />
            <span>
              {showServerConfig ? 'Ẩn cấu hình Backend Server' : 'Cấu hình Backend URL (dành cho Mobile App)'}
            </span>
          </button>

          {showServerConfig && (
            <div style={loginStyles.serverBox}>
              <div style={{ fontSize: '10.5px', color: '#94a3b8', marginBottom: '6px' }}>
                Trên điện thoại Android (cùng Wi-Fi với máy tính), nhập IP LAN máy tính chạy Docker (VD: <code style={{ color: '#38bdf8' }}>http://192.168.1.200:5000</code>):
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  type="text"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  placeholder="http://192.168.1.200:5000"
                  style={{ ...loginStyles.serverInput, flex: 1 }}
                />
                <button
                  type="button"
                  onClick={handleCheckServer}
                  style={loginStyles.checkBtn}
                >
                  <Wifi size={13} />
                  <span>Test</span>
                </button>
              </div>
              {healthMsg.text && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    fontSize: '10.5px',
                    marginTop: '6px',
                    color: healthMsg.type === 'ok' ? '#34d399' : '#f87171'
                  }}
                >
                  {healthMsg.type === 'ok' ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
                  <span>{healthMsg.text}</span>
                </div>
              )}
            </div>
          )}

          {error && (
            <div style={loginStyles.errorBox}>
              <AlertCircle size={14} />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" disabled={loading} style={loginStyles.submitBtn}>
            <LogIn size={16} />
            <span>{loading ? 'Đang xác thực...' : 'Đăng nhập hệ thống'}</span>
          </button>
        </form>

        <div style={loginStyles.footerHint}>
          Tài khoản mẫu: <b>admin / admin123</b> hoặc <b>viewer / viewer123</b>
        </div>
      </div>
    </div>
  );
}

const loginStyles = {
  wrapper: {
    width: '100vw',
    height: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '16px',
    background: 'radial-gradient(circle at 50% 25%, #0f172a 0%, #020617 100%)'
  },
  card: {
    width: '100%',
    maxWidth: '400px',
    background: 'rgba(15, 23, 42, 0.88)',
    backdropFilter: 'blur(24px)',
    WebkitBackdropFilter: 'blur(24px)',
    border: '1px solid rgba(56, 189, 248, 0.25)',
    borderRadius: '22px',
    padding: '24px',
    boxShadow: '0 25px 60px rgba(0, 0, 0, 0.75)'
  },
  badge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '4px 10px',
    borderRadius: '999px',
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    border: '1px solid rgba(56, 189, 248, 0.3)',
    fontSize: '10px',
    fontWeight: 800,
    color: '#38bdf8',
    marginBottom: '12px'
  },
  title: {
    fontSize: '22px',
    fontWeight: 800,
    color: '#f8fafc',
    margin: 0
  },
  subtitle: {
    fontSize: '12px',
    color: '#94a3b8',
    marginTop: '5px',
    marginBottom: '16px',
    lineHeight: 1.4
  },
  quickRoleRow: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '8px',
    marginBottom: '14px'
  },
  quickRoleBtn: {
    padding: '7px 8px',
    borderRadius: '10px',
    border: '1px solid',
    backgroundColor: 'rgba(30, 41, 59, 0.6)',
    fontSize: '11px',
    fontWeight: 700,
    cursor: 'pointer'
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px'
  },
  inputGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '9px',
    padding: '10px 12px',
    borderRadius: '11px',
    backgroundColor: 'rgba(30, 41, 59, 0.65)',
    border: '1px solid rgba(255, 255, 255, 0.1)'
  },
  input: {
    flex: 1,
    background: 'transparent',
    border: 'none',
    outline: 'none',
    color: '#ffffff',
    fontSize: '13px',
    userSelect: 'text',
    WebkitUserSelect: 'text'
  },
  serverToggleBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    background: 'transparent',
    border: 'none',
    color: '#38bdf8',
    fontSize: '11px',
    fontWeight: 600,
    cursor: 'pointer',
    padding: '2px 0'
  },
  serverBox: {
    padding: '10px',
    borderRadius: '11px',
    backgroundColor: 'rgba(2, 6, 23, 0.55)',
    border: '1px solid rgba(255, 255, 255, 0.1)'
  },
  serverInput: {
    padding: '7px 9px',
    borderRadius: '8px',
    border: '1px solid rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    color: '#f8fafc',
    fontSize: '11.5px',
    outline: 'none',
    userSelect: 'text',
    WebkitUserSelect: 'text'
  },
  checkBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    padding: '0 10px',
    borderRadius: '8px',
    border: '1px solid rgba(56, 189, 248, 0.4)',
    backgroundColor: 'rgba(2, 132, 199, 0.25)',
    color: '#38bdf8',
    fontSize: '11px',
    fontWeight: 700,
    cursor: 'pointer'
  },
  errorBox: {
    display: 'flex',
    alignItems: 'center',
    gap: '7px',
    padding: '9px 11px',
    borderRadius: '10px',
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    border: '1px solid rgba(239, 68, 68, 0.45)',
    color: '#fca5a5',
    fontSize: '11.5px',
    fontWeight: 600
  },
  submitBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px',
    padding: '11px',
    marginTop: '4px',
    borderRadius: '11px',
    border: 'none',
    background: 'linear-gradient(135deg, #0284c7, #0ea5e9)',
    color: '#ffffff',
    fontSize: '13px',
    fontWeight: 800,
    cursor: 'pointer',
    boxShadow: '0 8px 22px rgba(2, 132, 199, 0.4)'
  },
  footerHint: {
    marginTop: '14px',
    textAlign: 'center',
    fontSize: '11px',
    color: '#64748b'
  }
};
