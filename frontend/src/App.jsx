import React, { useState, useEffect, useCallback } from 'react';
import Apartment3D from './Apartment3D';
import TwinHUD from './TwinHUD';
import LoginScreen from './LoginScreen';
import {
  getAuthToken,
  getStoredUser,
  clearAuthSession,
  getWsUrl,
  apiFetch
} from './config';

export default function App() {
  const [token, setToken] = useState(() => getAuthToken());
  const [user, setUser] = useState(() => getStoredUser());
  const [permissionNotice, setPermissionNotice] = useState('');

  const [twinData, setTwinData] = useState({
    reported: {
      temperature: 28.5,
      humidity: 65.0,
      light_level: 12,
      rssi: -62,
      light_living: 0,
      light_bed: 0,
      light_kitchen: 0,
      light_balcony: 0,
      fan_kitchen: 0,
      fan_speed: 0,
      fire_alarm: 0
    },
    desired: {},
    mismatch: { detected: false },
    automation: { mode: 'MANUAL' },
    health_score: 100
  });

  // viewMode: 'overview' | 'top' | 'walkthrough' | 'living' | 'bedroom' | 'kitchen' | 'balcony'
  const [viewMode, setViewMode] = useState('overview');
  const [autoRotate, setAutoRotate] = useState(false);
  const [currentRoomLabel, setCurrentRoomLabel] = useState('PHÒNG KHÁCH');

  const handleLogout = useCallback(() => {
    clearAuthSession();
    setToken('');
    setUser(null);
  }, []);

  const handleLoginSuccess = (newToken, newUser) => {
    setToken(newToken);
    setUser(newUser);
  };

  // Kiểm tra phiên JWT còn hạn khi mở lại trang / app
  useEffect(() => {
    if (!token) return;
    apiFetch('/api/auth/me', {}, handleLogout)
      .then((res) => {
        if (res.ok) return res.json();
        return null;
      })
      .then((data) => {
        if (data?.user) {
          setUser(data.user);
        }
      })
      .catch(() => {
        // Giữ nguyên nếu chỉ mất mạng tạm thời
      });
  }, [token, handleLogout]);

  // Kết nối WebSocket thời gian thực có xác thực JWT
  useEffect(() => {
    if (!token) return undefined;

    let socket;
    let reconnectTimer;
    let isUnmounted = false;

    const connectWs = () => {
      if (isUnmounted) return;
      try {
        socket = new WebSocket(getWsUrl(token));
        socket.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            setTwinData(data);
          } catch (e) {
            console.error('[WS Parse Error]', e);
          }
        };
        socket.onclose = (event) => {
          if (event.code === 4001) {
            handleLogout();
            return;
          }
          if (!isUnmounted) {
            reconnectTimer = setTimeout(connectWs, 3000);
          }
        };
        socket.onerror = (err) => {
          console.warn('[WS Warning] Không thể kết nối ngay tới WebSocket Backend:', err);
        };
      } catch (err) {
        console.warn('[WS Init Warning]', err);
      }
    };

    connectWs();

    return () => {
      isUnmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket) socket.close();
    };
  }, [token, handleLogout]);

  // Gửi lệnh điều khiển hai chiều RPC tới Backend (chỉ Admin)
  const handleToggle = async (method, state) => {
    if (user?.role !== 'admin') {
      setPermissionNotice('Tài khoản Viewer chỉ có quyền xem, không thể điều khiển thiết bị!');
      setTimeout(() => setPermissionNotice(''), 2800);
      return;
    }

    const mapping = {
      setLiving: 'light_living',
      setBed: 'light_bed',
      setKitchen: 'light_kitchen',
      setBalcony: 'light_balcony',
      setFan: 'fan_kitchen',
      setAlarm: 'fire_alarm'
    };
    const key = mapping[method];

    if (key) {
      setTwinData((prev) => ({
        ...prev,
        reported: {
          ...prev.reported,
          [key]: typeof state === 'number' ? (state > 0 ? 1 : 0) : (state ? 1 : 0),
          ...(method === 'setFan' ? { fan_speed: typeof state === 'number' ? state : (state ? 3 : 0) } : {})
        }
      }));
    }

    try {
      const res = await apiFetch(
        '/api/rpc',
        {
          method: 'POST',
          body: JSON.stringify({ method, params: state })
        },
        handleLogout
      );
      if (res.status === 403) {
        setPermissionNotice('Bạn không có quyền điều khiển thiết bị (403 Forbidden)');
        setTimeout(() => setPermissionNotice(''), 2800);
      }
    } catch (err) {
      console.error('[RPC Error]', err);
    }
  };

  // Hàm mô phỏng / kiểm thử hiện tượng Sai lệch vật lý (Actuator Mismatch)
  const handleToggleMismatch = (zoneKey) => {
    setTwinData((prev) => {
      const isMismatchActive = prev.mismatch?.detected && prev.mismatch?.zone === zoneKey;
      return {
        ...prev,
        mismatch: isMismatchActive
          ? { detected: false }
          : { detected: true, zone: zoneKey },
        health_score: isMismatchActive ? 100 : 60
      };
    });
  };

  if (!token || !user) {
    return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div
      style={{
        width: '100vw',
        height: '100dvh',
        position: 'relative',
        overflow: 'hidden',
        overscrollBehavior: 'none',
        touchAction: 'none',
        background: 'radial-gradient(circle at 50% 35%, #0f172a 0%, #020617 100%)',
        userSelect: 'none',
        WebkitUserSelect: 'none'
      }}
    >
      {/* Thông báo phân quyền khi tài khoản Viewer bấm điều khiển */}
      {permissionNotice && (
        <div
          style={{
            position: 'absolute',
            bottom: '84px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 80,
            padding: '8px 16px',
            borderRadius: '14px',
            backgroundColor: 'rgba(239, 68, 68, 0.9)',
            color: '#ffffff',
            fontSize: '12px',
            fontWeight: 700,
            boxShadow: '0 10px 25px rgba(0,0,0,0.5)'
          }}
        >
          {permissionNotice}
        </div>
      )}

      {/* Lớp hiển thị 2D Glassmorphism HUD Overlay */}
      <TwinHUD
        twinData={twinData}
        onToggle={handleToggle}
        viewMode={viewMode}
        setViewMode={setViewMode}
        autoRotate={autoRotate}
        setAutoRotate={setAutoRotate}
        currentRoomLabel={currentRoomLabel}
        user={user}
        onLogout={handleLogout}
        onAuthError={handleLogout}
      />

      {/* Không gian đồ họa 3D Three.js Digital Twin & Villa Architecture */}
      <Apartment3D
        twinData={twinData}
        onToggle={handleToggle}
        onToggleMismatch={handleToggleMismatch}
        viewMode={viewMode}
        setViewMode={setViewMode}
        autoRotate={autoRotate}
        onRoomChange={setCurrentRoomLabel}
      />
    </div>
  );
}
