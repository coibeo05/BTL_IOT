import React, { useState, useEffect, useRef } from 'react';
import {
  Activity,
  AlertTriangle,
  Fan,
  Lightbulb,
  Bell,
  Wifi,
  Thermometer,
  Droplets,
  Sun,
  Sliders,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Compass,
  Eye,
  Tv,
  Bed,
  Utensils,
  Flower2,
  RotateCw,
  BarChart3,
  Zap,
  LogOut,
  Navigation,
  X
} from 'lucide-react';
import StatsPanel from './StatsPanel';
import AutomationPanel from './AutomationPanel';

export default function TwinHUD({
  twinData,
  onToggle,
  viewMode,
  setViewMode,
  autoRotate,
  setAutoRotate,
  currentRoomLabel,
  user,
  onLogout,
  onAuthError
}) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState('control');
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 768
  );
  const [isSheetExpanded, setIsSheetExpanded] = useState(false);
  const [alertDismissed, setAlertDismissed] = useState(false);
  const sheetTouchStartY = useRef(null);

  const reported = twinData.reported || {};
  const mismatch = twinData.mismatch || {};
  const automation = twinData.automation || {};
  const isAutoMode = automation.mode === 'AUTO';
  const isAdmin = user?.role === 'admin';
  const healthScore = twinData.health_score !== undefined ? twinData.health_score : 100;
  const deviceOnline = Boolean(twinData.device_online);
  const mqttConnected = Boolean(twinData.mqtt_connected);
  const hasAlert = Boolean(mismatch.detected || reported.fire_alarm === 1);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Tự mở lại banner cảnh báo khi có sự cố mới
  useEffect(() => {
    if (hasAlert) {
      setAlertDismissed(false);
    }
  }, [mismatch.detected, mismatch.zone, reported.fire_alarm]);

  // Danh mục 6 thiết bị Smart Home điều khiển hai chiều RPC
  const smartDevices = [
    {
      id: 'living',
      label: 'Đèn Phòng khách',
      room: 'Khu vực tiếp khách',
      method: 'setLiving',
      isLit: reported.light_living === 1,
      type: 'light'
    },
    {
      id: 'bed',
      label: 'Đèn Phòng ngủ',
      room: 'Khu vực nghỉ ngơi',
      method: 'setBed',
      isLit: reported.light_bed === 1,
      type: 'light'
    },
    {
      id: 'kitchen',
      label: 'Đèn Bếp',
      room: 'Khu vực nấu nướng',
      method: 'setKitchen',
      isLit: reported.light_kitchen === 1,
      type: 'light'
    },
    {
      id: 'fan',
      label: 'Quạt hút mùi bếp (PWM)',
      room: 'Điều tốc MOSFET 3 cấp',
      method: 'setFan',
      isLit: reported.fan_kitchen === 1 || (reported.fan_speed && reported.fan_speed > 0),
      type: 'fan'
    },
    {
      id: 'balcony',
      label: 'Đèn Ban công',
      room: 'Khu vực thư giãn ngoài trời',
      method: 'setBalcony',
      isLit: reported.light_balcony === 1,
      type: 'light'
    },
    {
      id: 'alarm',
      label: 'Còi chíp Báo động',
      room: 'Hệ thống an ninh PCCC',
      method: 'setAlarm',
      isLit: reported.fire_alarm === 1,
      type: 'alarm'
    }
  ];

  const getRoomDisplayName = () => {
    switch (viewMode) {
      case 'living':
        return 'PHÒNG KHÁCH';
      case 'bedroom':
        return 'PHÒNG NGỦ';
      case 'kitchen':
        return 'PHÒNG BẾP';
      case 'balcony':
        return 'BAN CÔNG';
      default:
        return '';
    }
  };

  const isRoomMode = ['living', 'bedroom', 'kitchen', 'balcony'].includes(viewMode);
  const isWalkMode = viewMode === 'walkthrough' || viewMode === 'walk';
  const isIndoorMode = isWalkMode || isRoomMode;
  const activeRoomName = currentRoomLabel || getRoomDisplayName() || 'PHÒNG KHÁCH';

  const cameraButtons = [
    { key: 'overview', label: isMobile ? 'Toàn cảnh' : 'Toàn cảnh 3D', icon: Compass, activeBg: '#0284c7' },
    { key: 'top', label: isMobile ? 'Mặt bằng' : 'Mặt bằng 2D', icon: Eye, activeBg: '#0284c7' },
    { key: 'walkthrough', label: isMobile ? 'Đi dạo 3D' : 'Đi dạo 3D (Walkthrough)', icon: Navigation, activeBg: '#059669' },
    { key: 'living', label: isMobile ? 'P. Khách' : 'Vào Phòng khách', icon: Tv, activeBg: '#0284c7' },
    { key: 'bedroom', label: isMobile ? 'P. Ngủ' : 'Vào Phòng ngủ', icon: Bed, activeBg: '#0284c7' },
    { key: 'kitchen', label: isMobile ? 'P. Bếp' : 'Vào Phòng bếp', icon: Utensils, activeBg: '#0284c7' },
    { key: 'balcony', label: isMobile ? 'Ban công' : 'Ra Ban công', icon: Flower2, activeBg: '#0284c7' }
  ];

  const renderActuators = (touchFriendly = false) => (
    <div style={styles.actuatorList}>
      {smartDevices.map((dev) => {
        const isFan = dev.type === 'fan';
        const isAlarm = dev.type === 'alarm';
        const activeColor = isAlarm ? '#ef4444' : isFan ? '#38bdf8' : '#facc15';
        const currentFanSpeed =
          reported.fan_speed !== undefined
            ? reported.fan_speed
            : reported.fan_kitchen
            ? 3
            : 0;

        if (isFan) {
          const fanSpeedBadgeText = () => {
            switch (currentFanSpeed) {
              case 1:
                return 'MỨC 1 (PWM 40%)';
              case 2:
                return 'MỨC 2 (PWM 75%)';
              case 3:
                return 'TURBO (PWM 100%)';
              default:
                return 'ĐANG TẮT';
            }
          };

          return (
            <div
              key={dev.id}
              style={{
                ...styles.actuatorCard,
                flexDirection: 'column',
                alignItems: 'stretch',
                gap: '8px',
                padding: touchFriendly ? '10px 12px' : '7px 11px',
                borderColor:
                  currentFanSpeed > 0
                    ? 'rgba(56, 189, 248, 0.45)'
                    : 'rgba(255, 255, 255, 0.08)',
                background:
                  currentFanSpeed > 0
                    ? 'rgba(14, 165, 233, 0.12)'
                    : 'rgba(30, 41, 59, 0.45)'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={styles.actuatorLeft}>
                  <div
                    style={{
                      ...styles.actuatorIconBox,
                      backgroundColor:
                        currentFanSpeed > 0
                          ? 'rgba(56, 189, 248, 0.2)'
                          : 'rgba(15, 23, 42, 0.6)',
                      boxShadow: currentFanSpeed > 0 ? '0 0 12px #38bdf8' : 'none'
                    }}
                  >
                    <Fan
                      size={15}
                      color={currentFanSpeed > 0 ? '#38bdf8' : '#64748b'}
                      style={
                        currentFanSpeed > 0
                          ? { animation: `spin ${2.2 / currentFanSpeed}s linear infinite` }
                          : {}
                      }
                    />
                  </div>
                  <div>
                    <div style={styles.actuatorTitle}>{dev.label}</div>
                    <div style={styles.actuatorSub}>{dev.room}</div>
                  </div>
                </div>
                <span
                  style={{
                    fontSize: '10px',
                    fontWeight: 800,
                    color: currentFanSpeed > 0 ? '#38bdf8' : '#64748b'
                  }}
                >
                  {fanSpeedBadgeText()}
                </span>
              </div>

              {/* 4 Nút Chọn Cấp Độ Gió PWM */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', marginTop: '2px' }}>
                {[
                  { lvl: 0, label: 'Tắt' },
                  { lvl: 1, label: 'Mức 1' },
                  { lvl: 2, label: 'Mức 2' },
                  { lvl: 3, label: 'Turbo' }
                ].map((item) => {
                  const isSelected = currentFanSpeed === item.lvl;
                  return (
                    <button
                      key={item.lvl}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggle('setFan', item.lvl);
                      }}
                      style={{
                        minHeight: touchFriendly ? '44px' : '28px',
                        padding: touchFriendly ? '8px 6px' : '4px 6px',
                        borderRadius: '9px',
                        border: isSelected
                          ? '1px solid #38bdf8'
                          : '1px solid rgba(255, 255, 255, 0.1)',
                        backgroundColor: isSelected ? '#0284c7' : 'rgba(15, 23, 42, 0.6)',
                        color: isSelected ? '#ffffff' : '#94a3b8',
                        fontSize: touchFriendly ? '11.5px' : '10px',
                        fontWeight: isSelected ? 800 : 600,
                        cursor: 'pointer',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        }

        return (
          <div
            key={dev.id}
            onClick={() => onToggle(dev.method, !dev.isLit)}
            style={{
              ...styles.actuatorCard,
              minHeight: touchFriendly ? '52px' : 'auto',
              padding: touchFriendly ? '10px 12px' : '7px 11px',
              borderColor: dev.isLit
                ? isAlarm
                  ? 'rgba(239, 68, 68, 0.6)'
                  : 'rgba(250, 204, 21, 0.5)'
                : 'rgba(255, 255, 255, 0.08)',
              background: dev.isLit
                ? isAlarm
                  ? 'rgba(239, 68, 68, 0.18)'
                  : 'rgba(234, 179, 8, 0.1)'
                : 'rgba(30, 41, 59, 0.45)'
            }}
          >
            <div style={styles.actuatorLeft}>
              <div
                style={{
                  ...styles.actuatorIconBox,
                  backgroundColor: dev.isLit
                    ? isAlarm
                      ? 'rgba(239, 68, 68, 0.25)'
                      : 'rgba(250, 204, 21, 0.2)'
                    : 'rgba(15, 23, 42, 0.6)',
                  boxShadow: dev.isLit ? `0 0 12px ${activeColor}` : 'none'
                }}
              >
                {isAlarm ? (
                  <Bell
                    size={15}
                    color={dev.isLit ? '#ef4444' : '#64748b'}
                    style={dev.isLit ? { animation: 'pulse 0.8s infinite' } : {}}
                  />
                ) : (
                  <Lightbulb size={15} color={dev.isLit ? '#facc15' : '#64748b'} />
                )}
              </div>
              <div>
                <div style={styles.actuatorTitle}>{dev.label}</div>
                <div style={styles.actuatorSub}>{dev.room}</div>
              </div>
            </div>

            <div style={styles.actuatorRight}>
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 800,
                  color: dev.isLit ? activeColor : '#64748b',
                  marginRight: '8px'
                }}
              >
                {dev.isLit ? 'ĐANG BẬT' : 'ĐANG TẮT'}
              </span>
              <div
                style={{
                  ...styles.switchTrack,
                  backgroundColor: dev.isLit ? activeColor : '#334155'
                }}
              >
                <div
                  style={{
                    ...styles.switchThumb,
                    transform: dev.isLit ? 'translateX(16px)' : 'translateX(0)'
                  }}
                />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  // =========================================================================
  // GIAO DIỆN MOBILE-FIRST (< 768px): TOP BAR + BOTTOM SHEET
  // =========================================================================
  if (isMobile) {
    const tempDisplay = Number(reported.temperature !== undefined ? reported.temperature : 27.5).toFixed(1);
    const humDisplay = Number(reported.humidity !== undefined ? reported.humidity : 66.0).toFixed(0);
    const lightDisplay = reported.light_level !== undefined ? reported.light_level : 18;
    const rssiDisplay = reported.rssi !== undefined ? reported.rssi : -65;

    const mobileModeHint =
      isWalkMode
        ? `🚶 Đi dạo 3D (${activeRoomName}) • Joystick trái + vuốt xoay`
        : isRoomMode
        ? `🚶 ${activeRoomName} • Joystick trái đi lại, chạm công tắc 3D`
        : viewMode === 'top'
        ? '📐 Mặt bằng 2D • Chạm chọn phòng hoặc kéo xoay'
        : '🌐 Toàn cảnh 3D • 1 ngón xoay, 2 ngón zoom';

    const handleSheetTouchStart = (e) => {
      if (e.touches && e.touches.length === 1) {
        sheetTouchStartY.current = e.touches[0].clientY;
      }
    };

    const handleSheetTouchEnd = (e) => {
      if (sheetTouchStartY.current === null || !e.changedTouches?.[0]) return;
      const dy = e.changedTouches[0].clientY - sheetTouchStartY.current;
      sheetTouchStartY.current = null;
      if (dy < -32) setIsSheetExpanded(true);
      if (dy > 32) setIsSheetExpanded(false);
    };

    return (
      <>
        {/* 1. TOP BAR MOBILE (HỖ TRỢ SAFE AREA TAI THỎ) */}
        <div style={mobileStyles.topContainer}>
          <div style={mobileStyles.topBar}>
            <div style={mobileStyles.topRow}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                <span
                  style={{
                    ...styles.livePulse,
                    flexShrink: 0,
                    backgroundColor: deviceOnline ? '#34d399' : '#f59e0b',
                    boxShadow: deviceOnline ? '0 0 8px #34d399' : '0 0 8px #f59e0b'
                  }}
                />
                <span style={mobileStyles.brandText}>SMART HOME 3D</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
                <span
                  style={{
                    ...mobileStyles.miniBadge,
                    backgroundColor: isAdmin ? 'rgba(56, 189, 248, 0.2)' : 'rgba(245, 158, 11, 0.2)',
                    color: isAdmin ? '#38bdf8' : '#fbbf24'
                  }}
                >
                  {isAdmin ? 'ADMIN' : 'VIEWER'}
                </span>
                <span
                  style={{
                    ...mobileStyles.miniBadge,
                    backgroundColor: isAutoMode ? 'rgba(16, 185, 129, 0.2)' : 'rgba(148, 163, 184, 0.18)',
                    color: isAutoMode ? '#34d399' : '#cbd5e1'
                  }}
                >
                  {isAutoMode ? 'AUTO' : 'MANUAL'}
                </span>
                <button
                  onClick={onLogout}
                  style={mobileStyles.logoutBtn}
                  title="Đăng xuất"
                >
                  <LogOut size={14} />
                </button>
              </div>
            </div>

            <div style={mobileStyles.subStatusLine}>{mobileModeHint}</div>
          </div>

          {/* Banner Cảnh báo Mismatch / Cháy (có nút đóng tạm) */}
          {hasAlert && !alertDismissed && (
            <div style={mobileStyles.alertBanner}>
              <AlertTriangle size={16} color="#fca5a5" style={{ flexShrink: 0 }} />
              <span style={{ flex: 1, fontSize: '11px', lineHeight: 1.3 }}>
                {reported.fire_alarm === 1
                  ? 'BÁO CHÁY ĐANG KÍCH HOẠT! Kiểm tra nhiệt độ & còi báo động.'
                  : 'CẢNH BÁO SAI LỆCH: Công tắc cơ lệch với lệnh App! H(t) = 60%.'}
              </span>
              <button
                onClick={() => setAlertDismissed(true)}
                style={mobileStyles.alertCloseBtn}
                title="Thu gọn cảnh báo"
              >
                <X size={14} />
              </button>
            </div>
          )}
        </div>

        {/* 2. BOTTOM SHEET ĐIỀU KHIỂN MOBILE */}
        <section
          style={{
            ...mobileStyles.bottomSheet,
            height: isSheetExpanded ? '68dvh' : 'auto',
            maxHeight: isSheetExpanded ? '72dvh' : '28dvh'
          }}
        >
          {/* Thanh nắm kéo + nút Mở rộng / Thu gọn */}
          <div
            onTouchStart={handleSheetTouchStart}
            onTouchEnd={handleSheetTouchEnd}
            onClick={() => setIsSheetExpanded(!isSheetExpanded)}
            style={mobileStyles.sheetHandleBar}
          >
            <div style={mobileStyles.dragPill} />
            <div style={mobileStyles.sheetHeaderRow}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1 }}>
                <Activity size={14} color={healthScore >= 80 ? '#34d399' : '#f87171'} />
                <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#e2e8f0' }}>
                  Twin H(t):{' '}
                  <b style={{ color: healthScore >= 80 ? '#34d399' : '#f87171', fontFamily: "'JetBrains Mono', monospace" }}>
                    {healthScore}%
                  </b>
                </span>
                <div style={mobileStyles.inlineHealthTrack}>
                  <div
                    style={{
                      width: `${healthScore}%`,
                      height: '100%',
                      borderRadius: '4px',
                      backgroundColor: healthScore >= 80 ? '#10b981' : '#ef4444',
                      transition: 'width 0.35s ease'
                    }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsSheetExpanded(!isSheetExpanded);
                }}
                style={mobileStyles.expandBtn}
              >
                {isSheetExpanded ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
                <span>{isSheetExpanded ? 'Thu gọn' : 'Điều khiển'}</span>
              </button>
            </div>
          </div>

          {/* Nội dung khi THU GỌN (~22-25% đáy màn hình): 4 thẻ cảm biến ngang gọn + dải góc nhìn camera */}
          {!isSheetExpanded ? (
            <div style={mobileStyles.collapsedBody}>
              <div style={mobileStyles.compactSensorRow}>
                <div style={mobileStyles.compactSensorChip}>
                  <Thermometer size={12} color="#fb7185" />
                  <span style={mobileStyles.compactSensorVal}>{tempDisplay}°C</span>
                </div>
                <div style={mobileStyles.compactSensorChip}>
                  <Droplets size={12} color="#38bdf8" />
                  <span style={mobileStyles.compactSensorVal}>{humDisplay}%</span>
                </div>
                <div style={mobileStyles.compactSensorChip}>
                  <Sun size={12} color="#facc15" />
                  <span style={mobileStyles.compactSensorVal}>{lightDisplay}%</span>
                </div>
                <div style={mobileStyles.compactSensorChip}>
                  <Wifi size={12} color="#4ade80" />
                  <span style={mobileStyles.compactSensorVal}>{rssiDisplay}dB</span>
                </div>
              </div>

              {/* Thanh trượt ngang chọn góc nhìn camera (nút tối thiểu 44px) */}
              <div style={mobileStyles.cameraStrip}>
                {cameraButtons.map((btn) => {
                  const Icon = btn.icon;
                  const active = viewMode === btn.key;
                  return (
                    <button
                      key={btn.key}
                      onClick={() => setViewMode(btn.key)}
                      style={{
                        ...mobileStyles.camStripBtn,
                        backgroundColor: active ? btn.activeBg : 'rgba(30, 41, 59, 0.75)',
                        borderColor: active ? '#7dd3fc' : 'rgba(255, 255, 255, 0.1)',
                        color: active ? '#ffffff' : '#cbd5e1'
                      }}
                    >
                      <Icon size={14} />
                      <span>{btn.label}</span>
                    </button>
                  );
                })}
                {viewMode === 'overview' && (
                  <button
                    onClick={() => setAutoRotate(!autoRotate)}
                    style={{
                      ...mobileStyles.camStripBtn,
                      backgroundColor: autoRotate ? '#10b981' : 'rgba(30, 41, 59, 0.75)',
                      borderColor: autoRotate ? '#6ee7b7' : 'rgba(255, 255, 255, 0.1)',
                      color: autoRotate ? '#ffffff' : '#94a3b8'
                    }}
                  >
                    <RotateCw size={14} style={autoRotate ? { animation: 'spin 3s linear infinite' } : {}} />
                    <span>{autoRotate ? 'Dừng' : 'Tự xoay'}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* Nội dung khi MỞ RỘNG (68% màn hình): Tab Điều khiển | Tự động | Biểu đồ + Dải Camera */
            <div style={mobileStyles.expandedBody}>
              <div style={{ ...styles.tabBar, marginBottom: '10px', flexShrink: 0 }}>
                <button
                  onClick={() => setActiveTab('control')}
                  style={{
                    ...styles.tabBtn,
                    minHeight: '44px',
                    backgroundColor: activeTab === 'control' ? '#0284c7' : 'transparent',
                    color: activeTab === 'control' ? '#ffffff' : '#94a3b8'
                  }}
                >
                  <Sliders size={14} />
                  <span>Điều khiển</span>
                </button>
                <button
                  onClick={() => setActiveTab('auto')}
                  style={{
                    ...styles.tabBtn,
                    minHeight: '44px',
                    backgroundColor: activeTab === 'auto' ? '#059669' : 'transparent',
                    color: activeTab === 'auto' ? '#ffffff' : '#94a3b8'
                  }}
                >
                  <Zap size={14} />
                  <span>Tự động</span>
                </button>
                <button
                  onClick={() => setActiveTab('stats')}
                  style={{
                    ...styles.tabBtn,
                    minHeight: '44px',
                    backgroundColor: activeTab === 'stats' ? '#0284c7' : 'transparent',
                    color: activeTab === 'stats' ? '#ffffff' : '#94a3b8'
                  }}
                >
                  <BarChart3 size={14} />
                  <span>Biểu đồ</span>
                </button>
              </div>

              <div style={mobileStyles.scrollContent}>
                {activeTab === 'stats' ? (
                  <StatsPanel lastUpdate={twinData.lastUpdate} isAdmin={isAdmin} onAuthError={onAuthError} />
                ) : activeTab === 'auto' ? (
                  <AutomationPanel automation={automation} reported={reported} isAdmin={isAdmin} onAuthError={onAuthError} />
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={styles.telemetryGrid}>
                      <div style={styles.sensorCard}>
                        <div style={styles.sensorIconRow}>
                          <Thermometer size={14} color="#fb7185" />
                          <span style={styles.sensorLabel}>Nhiệt độ</span>
                        </div>
                        <div style={styles.sensorValue}>
                          {tempDisplay}
                          <span style={styles.sensorUnit}>°C</span>
                        </div>
                      </div>
                      <div style={styles.sensorCard}>
                        <div style={styles.sensorIconRow}>
                          <Droplets size={14} color="#38bdf8" />
                          <span style={styles.sensorLabel}>Độ ẩm</span>
                        </div>
                        <div style={styles.sensorValue}>
                          {humDisplay}
                          <span style={styles.sensorUnit}>%</span>
                        </div>
                      </div>
                      <div style={styles.sensorCard}>
                        <div style={styles.sensorIconRow}>
                          <Sun size={14} color="#facc15" />
                          <span style={styles.sensorLabel}>Ánh sáng</span>
                        </div>
                        <div style={styles.sensorValue}>
                          {lightDisplay}
                          <span style={styles.sensorUnit}>%</span>
                        </div>
                      </div>
                      <div style={styles.sensorCard}>
                        <div style={styles.sensorIconRow}>
                          <Wifi size={14} color="#4ade80" />
                          <span style={styles.sensorLabel}>Tín hiệu</span>
                        </div>
                        <div style={styles.sensorValue}>
                          {rssiDisplay}
                          <span style={styles.sensorUnit}>dBm</span>
                        </div>
                      </div>
                    </div>

                    <div style={styles.controlsHeader}>
                      <span style={{ fontSize: '11px', fontWeight: 800, color: '#94a3b8' }}>
                        ĐIỀU KHIỂN THIẾT BỊ (RPC)
                      </span>
                      <span style={{ fontSize: '9.5px', fontWeight: 700, color: isAdmin ? '#38bdf8' : '#fbbf24' }}>
                        {isAdmin ? 'ĐỒNG BỘ 2 CHIỀU' : 'CHỈ XEM'}
                      </span>
                    </div>

                    {renderActuators(true)}
                  </div>
                )}
              </div>

              <div style={{ ...mobileStyles.cameraStrip, marginTop: '8px', flexShrink: 0 }}>
                {cameraButtons.map((btn) => {
                  const Icon = btn.icon;
                  const active = viewMode === btn.key;
                  return (
                    <button
                      key={btn.key}
                      onClick={() => {
                        setViewMode(btn.key);
                        setIsSheetExpanded(false);
                      }}
                      style={{
                        ...mobileStyles.camStripBtn,
                        backgroundColor: active ? btn.activeBg : 'rgba(30, 41, 59, 0.75)',
                        borderColor: active ? '#7dd3fc' : 'rgba(255, 255, 255, 0.1)',
                        color: active ? '#ffffff' : '#cbd5e1'
                      }}
                    >
                      <Icon size={14} />
                      <span>{btn.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </>
    );
  }

  // =========================================================================
  // GIAO DIỆN DESKTOP (>= 768px): GIỮ NGUYÊN HOÀN TOÀN NHƯ BẢN GỐC
  // =========================================================================
  return (
    <>
      {/* 1. NÚT ĐÓNG / MỞ BẢNG ĐIỀU KHIỂN GÓC TRÁI (TOP-LEFT COLLAPSIBLE BUTTON) */}
      <button
        onClick={() => setIsCollapsed(!isCollapsed)}
        style={{
          ...styles.collapseBtn,
          left: isCollapsed
            ? '14px'
            : activeTab === 'control'
            ? 'min(385px, calc(100vw - 138px))'
            : 'min(455px, calc(100vw - 138px))'
        }}
        title={isCollapsed ? 'Mở bảng điều khiển' : 'Thu gọn bảng điều khiển'}
      >
        {isCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        <span>{isCollapsed ? 'Mở bảng điều khiển' : 'Thu gọn bảng'}</span>
      </button>

      {/* 2. THANH TRẠNG THÁI GÓC NHÌN ĐỈNH TRANG (TOP-CENTER STATUS PILL) */}
      <div style={styles.topStatusPillContainer}>
        <div style={styles.topStatusPill}>
          {isWalkMode ? (
            <>
              <div style={styles.topStatusPillLeft}>
                <span style={{ fontSize: '14px', color: '#34d399' }}>🚶</span>
                <span style={{ fontSize: '13px', fontWeight: 600, color: '#f8fafc' }}>
                  Đi dạo 3D • Khu vực: <b style={{ color: '#34d399', fontWeight: 800 }}>{activeRoomName}</b>
                </span>
              </div>
              <div style={styles.topStatusPillDivider} />
              <div style={styles.topStatusPillRight}>
                <div>• Dùng W/A/S/D hoặc Joystick ảo để đi qua các phòng •</div>
                <div>• Kéo màn hình để xoay 360° • Chạm vào công tắc 3D, quạt, đèn, nhiệt kế</div>
              </div>
            </>
          ) : isRoomMode ? (
            <>
              <div style={styles.topStatusPillLeft}>
                <span style={{ fontSize: '14px', color: '#f59e0b' }}>🚶</span>
                <span style={{ fontSize: '13px', fontWeight: 600, color: '#f8fafc' }}>
                  Đang đứng trong: <b style={{ color: '#38bdf8', fontWeight: 800 }}>{activeRoomName}</b>
                </span>
              </div>
              <div style={styles.topStatusPillDivider} />
              <div style={styles.topStatusPillRight}>
                <div>• Kéo chuột để xoay 360°, dùng W/A/S/D để đi sang phòng khác •</div>
                <div>• Chạm trực tiếp vào công tắc 3D gắn tường hoặc bóng đèn</div>
              </div>
            </>
          ) : viewMode === 'top' ? (
            <>
              <div style={styles.topStatusPillLeft}>
                <span style={{ fontSize: '14px' }}>📐</span>
                <span style={{ fontSize: '13px', fontWeight: 600, color: '#f8fafc' }}>
                  Chế độ: <b style={{ color: '#38bdf8', fontWeight: 800 }}>MẶT BẰNG 2D</b>
                </span>
              </div>
              <div style={styles.topStatusPillDivider} />
              <div style={styles.topStatusPillRight}>
                <div>• Góc nhìn mặt cắt vuông góc từ trên cao xuống •</div>
                <div>• Chọn phòng ở thanh điều hướng bên dưới để vào phòng</div>
              </div>
            </>
          ) : (
            <>
              <div style={styles.topStatusPillLeft}>
                <span style={{ fontSize: '14px' }}>🌐</span>
                <span style={{ fontSize: '13px', fontWeight: 600, color: '#f8fafc' }}>
                  Chế độ: <b style={{ color: '#38bdf8', fontWeight: 800 }}>TOÀN CẢNH 3D</b>
                </span>
              </div>
              <div style={styles.topStatusPillDivider} />
              <div style={styles.topStatusPillRight}>
                <div>• Nhấp 'Vào phòng' hoặc dùng thanh điều hướng bên dưới •</div>
                <div>• Kéo chuột để xoay toàn cảnh, cuộn để zoom</div>
              </div>
            </>
          )}
        </div>

        {/* CẢNH BÁO SAI LỆCH VẬT LÝ MISMATCH */}
        {mismatch.detected && (
          <div style={styles.topAlertBanner}>
            <AlertTriangle size={17} color="#f87171" style={{ animation: 'pulse 1s infinite' }} />
            <span>
              <b>CẢNH BÁO SAI LỆCH (ACTUATOR MISMATCH):</b> Trạng thái công tắc cơ tại phòng lệch với lệnh trên Web! Điểm sức khỏe H(t) hạ còn 60%.
            </span>
          </div>
        )}
      </div>

      {/* 3. BẢNG ĐIỀU KHIỂN GLASSMORPHISM CAO CẤP GÓC TRÁI */}
      <aside
        style={{
          ...styles.hudSidebar,
          maxHeight: isIndoorMode ? 'calc(100vh - 230px)' : 'calc(100vh - 40px)',
          width:
            activeTab === 'control'
              ? 'min(350px, calc(100vw - 24px))'
              : 'min(420px, calc(100vw - 24px))',
          transform: isCollapsed ? 'translateX(-480px)' : 'translateX(0)',
          opacity: isCollapsed ? 0 : 1,
          pointerEvents: isCollapsed ? 'none' : 'auto'
        }}
      >
        {/* Header thông tin căn hộ & người dùng đang đăng nhập */}
        <div style={styles.header}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
            <div style={styles.titleRow}>
              <span
                style={{
                  ...styles.livePulse,
                  backgroundColor: deviceOnline ? '#34d399' : '#f59e0b',
                  boxShadow: deviceOnline ? '0 0 10px #34d399' : '0 0 10px #f59e0b'
                }}
              />
              <h1 style={styles.mainTitle}>SMART HOME DIGITAL TWIN</h1>
            </div>
            <button
              onClick={onLogout}
              style={styles.logoutBtn}
              title="Đăng xuất khỏi hệ thống"
            >
              <LogOut size={12} />
            </button>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '5px', gap: '6px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              <span style={{ fontSize: '10px', color: '#94a3b8' }}>
                {user?.username}
              </span>
              <span
                style={{
                  fontSize: '9px',
                  fontWeight: 800,
                  padding: '1px 6px',
                  borderRadius: '999px',
                  backgroundColor: isAdmin ? 'rgba(56, 189, 248, 0.2)' : 'rgba(245, 158, 11, 0.2)',
                  color: isAdmin ? '#38bdf8' : '#fbbf24'
                }}
              >
                {isAdmin ? 'ADMIN' : 'VIEWER'}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span
                style={{
                  fontSize: '9px',
                  fontWeight: 800,
                  padding: '1px 6px',
                  borderRadius: '999px',
                  backgroundColor: isAutoMode ? 'rgba(16, 185, 129, 0.2)' : 'rgba(148, 163, 184, 0.18)',
                  color: isAutoMode ? '#34d399' : '#cbd5e1'
                }}
              >
                {isAutoMode ? 'AUTO' : 'MANUAL'}
              </span>
              <span
                style={{
                  fontSize: '9.5px',
                  fontWeight: 700,
                  color: deviceOnline ? '#34d399' : mqttConnected ? '#fbbf24' : '#f87171'
                }}
              >
                {deviceOnline ? 'ESP32 ONLINE' : mqttConnected ? 'ESP32 OFFLINE' : 'MQTT OFFLINE'}
              </span>
            </div>
          </div>
        </div>

        {/* Bộ chuyển 3 tab: Điều khiển | Tự động | Biểu đồ */}
        <div style={styles.tabBar}>
          <button
            onClick={() => setActiveTab('control')}
            style={{
              ...styles.tabBtn,
              backgroundColor: activeTab === 'control' ? '#0284c7' : 'transparent',
              color: activeTab === 'control' ? '#ffffff' : '#94a3b8'
            }}
          >
            <Sliders size={12} />
            <span>Điều khiển</span>
          </button>
          <button
            onClick={() => setActiveTab('auto')}
            style={{
              ...styles.tabBtn,
              backgroundColor: activeTab === 'auto' ? '#059669' : 'transparent',
              color: activeTab === 'auto' ? '#ffffff' : '#94a3b8'
            }}
          >
            <Zap size={12} />
            <span>Tự động</span>
          </button>
          <button
            onClick={() => setActiveTab('stats')}
            style={{
              ...styles.tabBtn,
              backgroundColor: activeTab === 'stats' ? '#0284c7' : 'transparent',
              color: activeTab === 'stats' ? '#ffffff' : '#94a3b8'
            }}
          >
            <BarChart3 size={12} />
            <span>Biểu đồ</span>
          </button>
        </div>

        {activeTab === 'stats' ? (
          <StatsPanel lastUpdate={twinData.lastUpdate} isAdmin={isAdmin} onAuthError={onAuthError} />
        ) : activeTab === 'auto' ? (
          <AutomationPanel automation={automation} reported={reported} isAdmin={isAdmin} onAuthError={onAuthError} />
        ) : (
          <>
            {/* Thanh trạng thái Sức khỏe bản sao số H(t) */}
            <div style={styles.healthCard}>
              <div style={styles.healthTopRow}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Activity size={16} color={healthScore >= 80 ? '#34d399' : '#f87171'} />
                  <span style={{ fontSize: '12px', fontWeight: 600, color: '#e2e8f0' }}>Sức khỏe Twin H(t)</span>
                </div>
                <span
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '13px',
                    fontWeight: 800,
                    color: healthScore >= 80 ? '#34d399' : '#f87171'
                  }}
                >
                  {healthScore}%
                </span>
              </div>
              <div style={styles.healthBarBg}>
                <div
                  style={{
                    ...styles.healthBarFill,
                    width: `${healthScore}%`,
                    backgroundColor: healthScore >= 80 ? '#10b981' : '#ef4444',
                    boxShadow: healthScore >= 80 ? '0 0 10px #10b981' : '0 0 10px #ef4444'
                  }}
                />
              </div>
            </div>

            {/* Lưới 2x2 Cảm biến Môi trường Thông minh */}
            <div style={styles.telemetryGrid}>
              <div style={styles.sensorCard}>
                <div style={styles.sensorIconRow}>
                  <Thermometer size={15} color="#fb7185" />
                  <span style={styles.sensorLabel}>Nhiệt độ phòng</span>
                </div>
                <div style={styles.sensorValue}>
                  {Number(reported.temperature !== undefined ? reported.temperature : 27.5).toFixed(1)}
                  <span style={styles.sensorUnit}>°C</span>
                </div>
                <div style={styles.miniBarBg}>
                  <div
                    style={{
                      ...styles.miniBarFill,
                      width: `${Math.min(100, ((reported.temperature || 27.5) / 45) * 100)}%`,
                      background: 'linear-gradient(90deg, #f43f5e, #fb7185)'
                    }}
                  />
                </div>
              </div>

              <div style={styles.sensorCard}>
                <div style={styles.sensorIconRow}>
                  <Droplets size={15} color="#38bdf8" />
                  <span style={styles.sensorLabel}>Độ ẩm không khí</span>
                </div>
                <div style={styles.sensorValue}>
                  {Number(reported.humidity !== undefined ? reported.humidity : 66.0).toFixed(0)}
                  <span style={styles.sensorUnit}>%</span>
                </div>
                <div style={styles.miniBarBg}>
                  <div
                    style={{
                      ...styles.miniBarFill,
                      width: `${Math.min(100, reported.humidity || 66)}%`,
                      background: 'linear-gradient(90deg, #0284c7, #38bdf8)'
                    }}
                  />
                </div>
              </div>

              <div style={styles.sensorCard}>
                <div style={styles.sensorIconRow}>
                  <Sun size={15} color="#facc15" />
                  <span style={styles.sensorLabel}>Ánh sáng tự nhiên</span>
                </div>
                <div style={styles.sensorValue}>
                  {reported.light_level !== undefined ? reported.light_level : 18}
                  <span style={styles.sensorUnit}>%</span>
                </div>
                <div style={styles.miniBarBg}>
                  <div
                    style={{
                      ...styles.miniBarFill,
                      width: `${Math.min(100, reported.light_level || 18)}%`,
                      background: 'linear-gradient(90deg, #ca8a04, #facc15)'
                    }}
                  />
                </div>
              </div>

              <div style={styles.sensorCard}>
                <div style={styles.sensorIconRow}>
                  <Wifi size={15} color="#4ade80" />
                  <span style={styles.sensorLabel}>Kết nối IoT</span>
                </div>
                <div style={styles.sensorValue}>
                  {reported.rssi !== undefined ? reported.rssi : -65}
                  <span style={styles.sensorUnit}>dBm</span>
                </div>
                <div style={styles.miniBarBg}>
                  <div
                    style={{
                      ...styles.miniBarFill,
                      width: '75%',
                      background: 'linear-gradient(90deg, #16a34a, #4ade80)'
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Tiêu đề cụm điều khiển thiết bị */}
            <div style={styles.controlsHeader}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Sliders size={13} color="#38bdf8" />
                <span style={{ fontSize: '11px', fontWeight: 800, letterSpacing: '0.4px', color: '#94a3b8' }}>
                  ĐIỀU KHIỂN THIẾT BỊ (RPC)
                </span>
              </div>
              <span style={{ fontSize: '9px', fontWeight: 600, color: isAdmin ? '#64748b' : '#fbbf24' }}>
                {isAdmin ? 'ĐỒNG BỘ 2 CHIỀU' : 'CHẾ ĐỘ CHỈ XEM'}
              </span>
            </div>

            {renderActuators(false)}
          </>
        )}
      </aside>

      {/* 4. THANH ĐIỀU HƯỚNG GÓC NHÌN ĐÁY TRANG */}
      <nav style={styles.cameraToolbar}>
        {cameraButtons.map((btn) => {
          const Icon = btn.icon;
          const active = viewMode === btn.key;
          return (
            <button
              key={btn.key}
              onClick={() => setViewMode(btn.key)}
              style={{
                ...styles.camBtn,
                backgroundColor: active ? btn.activeBg : 'transparent',
                color: active ? '#ffffff' : '#cbd5e1',
                boxShadow: active && (btn.key === 'walkthrough' || btn.key === 'balcony') ? `0 0 15px ${btn.activeBg}` : 'none'
              }}
            >
              <Icon size={14} />
              <span>{btn.label}</span>
            </button>
          );
        })}

        {viewMode === 'overview' && (
          <button
            onClick={() => setAutoRotate(!autoRotate)}
            style={{
              ...styles.camBtn,
              backgroundColor: autoRotate ? '#10b981' : 'transparent',
              color: autoRotate ? '#ffffff' : '#94a3b8',
              marginLeft: '4px'
            }}
            title="Tự động xoay 360 độ góc nhìn toàn cảnh"
          >
            <RotateCw size={13} style={autoRotate ? { animation: 'spin 3s linear infinite' } : {}} />
            <span>{autoRotate ? 'Dừng xoay' : 'Tự xoay'}</span>
          </button>
        )}
      </nav>
    </>
  );
}

const mobileStyles = {
  topContainer: {
    position: 'fixed',
    top: 'calc(8px + env(safe-area-inset-top, 0px))',
    left: '10px',
    right: '10px',
    zIndex: 65,
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    pointerEvents: 'none'
  },
  topBar: {
    background: 'rgba(15, 23, 42, 0.86)',
    backdropFilter: 'blur(18px)',
    WebkitBackdropFilter: 'blur(18px)',
    border: '1px solid rgba(56, 189, 248, 0.28)',
    borderRadius: '16px',
    padding: '8px 11px',
    boxShadow: '0 10px 28px rgba(0, 0, 0, 0.5)',
    pointerEvents: 'auto'
  },
  topRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px'
  },
  brandText: {
    fontSize: '12.5px',
    fontWeight: 800,
    color: '#f8fafc',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  miniBadge: {
    fontSize: '9px',
    fontWeight: 800,
    padding: '2px 6px',
    borderRadius: '999px',
    whiteSpace: 'nowrap'
  },
  logoutBtn: {
    width: '34px',
    height: '34px',
    borderRadius: '9px',
    border: '1px solid rgba(239, 68, 68, 0.35)',
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    color: '#fca5a5',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer'
  },
  subStatusLine: {
    marginTop: '3px',
    fontSize: '10.5px',
    color: '#94a3b8',
    fontWeight: 500,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  alertBanner: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '8px 10px',
    borderRadius: '14px',
    background: 'rgba(185, 28, 28, 0.88)',
    backdropFilter: 'blur(14px)',
    WebkitBackdropFilter: 'blur(14px)',
    border: '1px solid rgba(252, 165, 165, 0.6)',
    color: '#fef2f2',
    boxShadow: '0 8px 22px rgba(239, 68, 68, 0.45)',
    pointerEvents: 'auto'
  },
  alertCloseBtn: {
    width: '30px',
    height: '30px',
    borderRadius: '8px',
    border: '1px solid rgba(255,255,255,0.25)',
    backgroundColor: 'rgba(0,0,0,0.25)',
    color: '#ffffff',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    cursor: 'pointer'
  },
  bottomSheet: {
    position: 'fixed',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 60,
    background: 'rgba(15, 23, 42, 0.92)',
    backdropFilter: 'blur(22px)',
    WebkitBackdropFilter: 'blur(22px)',
    borderTop: '1px solid rgba(56, 189, 248, 0.28)',
    borderTopLeftRadius: '22px',
    borderTopRightRadius: '22px',
    paddingLeft: '12px',
    paddingRight: '12px',
    paddingBottom: 'calc(10px + env(safe-area-inset-bottom, 0px))',
    boxShadow: '0 -16px 40px rgba(0, 0, 0, 0.65)',
    display: 'flex',
    flexDirection: 'column',
    transition: 'height 0.28s cubic-bezier(0.4, 0, 0.2, 1)',
    pointerEvents: 'auto'
  },
  sheetHandleBar: {
    paddingTop: '8px',
    paddingBottom: '6px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '6px',
    flexShrink: 0,
    cursor: 'pointer'
  },
  dragPill: {
    width: '40px',
    height: '4px',
    borderRadius: '999px',
    backgroundColor: 'rgba(148, 163, 184, 0.45)'
  },
  sheetHeaderRow: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '10px'
  },
  inlineHealthTrack: {
    flex: 1,
    height: '5px',
    backgroundColor: 'rgba(30, 41, 59, 0.9)',
    borderRadius: '4px',
    overflow: 'hidden'
  },
  expandBtn: {
    minHeight: '36px',
    padding: '0 12px',
    borderRadius: '10px',
    border: '1px solid rgba(56, 189, 248, 0.35)',
    backgroundColor: 'rgba(2, 132, 199, 0.25)',
    color: '#7dd3fc',
    fontSize: '11.5px',
    fontWeight: 700,
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    cursor: 'pointer',
    flexShrink: 0
  },
  collapsedBody: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px'
  },
  compactSensorRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, 1fr)',
    gap: '6px'
  },
  compactSensorChip: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '4px',
    padding: '6px 4px',
    borderRadius: '9px',
    backgroundColor: 'rgba(30, 41, 59, 0.65)',
    border: '1px solid rgba(255, 255, 255, 0.08)'
  },
  compactSensorVal: {
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: '11px',
    fontWeight: 700,
    color: '#f8fafc'
  },
  cameraStrip: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    overflowX: 'auto',
    paddingBottom: '2px',
    WebkitOverflowScrolling: 'touch'
  },
  camStripBtn: {
    minHeight: '44px',
    padding: '0 12px',
    borderRadius: '12px',
    border: '1px solid',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '12px',
    fontWeight: 700,
    whiteSpace: 'nowrap',
    flexShrink: 0,
    cursor: 'pointer'
  },
  expandedBody: {
    flex: 1,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column'
  },
  scrollContent: {
    flex: 1,
    minHeight: 0,
    overflowY: 'auto',
    paddingRight: '2px',
    WebkitOverflowScrolling: 'touch'
  }
};

const styles = {
  collapseBtn: {
    position: 'absolute',
    top: '20px',
    zIndex: 60,
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '7px 13px',
    background: 'rgba(15, 23, 42, 0.85)',
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)',
    border: '1px solid rgba(255, 255, 255, 0.16)',
    borderRadius: '18px',
    color: '#e2e8f0',
    fontSize: '12px',
    fontWeight: 700,
    cursor: 'pointer',
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.4)',
    transition: 'all 0.35s cubic-bezier(0.4, 0, 0.2, 1)',
    pointerEvents: 'auto'
  },

  topStatusPillContainer: {
    position: 'absolute',
    top: '20px',
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 50,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '8px',
    pointerEvents: 'none',
    maxWidth: '90vw'
  },
  topStatusPill: {
    background: 'rgba(15, 23, 42, 0.85)',
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)',
    border: '1px solid rgba(56, 189, 248, 0.35)',
    borderRadius: '24px',
    padding: '8px 20px',
    boxShadow: '0 8px 30px rgba(0, 0, 0, 0.6), 0 0 15px rgba(56, 189, 248, 0.2)',
    pointerEvents: 'auto',
    display: 'flex',
    alignItems: 'center',
    gap: '14px'
  },
  topStatusPillLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    whiteSpace: 'nowrap'
  },
  topStatusPillDivider: {
    width: '1px',
    height: '24px',
    backgroundColor: 'rgba(255, 255, 255, 0.15)'
  },
  topStatusPillRight: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    fontSize: '11px',
    color: '#94a3b8',
    fontWeight: 500,
    lineHeight: '1.25',
    whiteSpace: 'nowrap'
  },

  topAlertBanner: {
    background: 'rgba(239, 68, 68, 0.25)',
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)',
    border: '1px solid rgba(239, 68, 68, 0.65)',
    borderRadius: '24px',
    padding: '7px 20px',
    boxShadow: '0 0 25px rgba(239, 68, 68, 0.4)',
    pointerEvents: 'auto',
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    color: '#fee2e2',
    fontSize: '12px'
  },

  hudSidebar: {
    position: 'absolute',
    top: '20px',
    left: '20px',
    width: '350px',
    maxHeight: 'calc(100vh - 40px)',
    overflowY: 'auto',
    background: 'rgba(15, 23, 42, 0.85)',
    backdropFilter: 'blur(24px)',
    WebkitBackdropFilter: 'blur(24px)',
    border: '1px solid rgba(255, 255, 255, 0.12)',
    borderRadius: '24px',
    padding: '18px',
    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7)',
    zIndex: 50,
    display: 'flex',
    flexDirection: 'column',
    gap: '11px',
    transition: 'transform 0.35s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.3s ease'
  },

  header: {
    paddingBottom: '8px',
    borderBottom: '1px solid rgba(255, 255, 255, 0.08)'
  },
  logoutBtn: {
    width: '26px',
    height: '26px',
    borderRadius: '8px',
    border: '1px solid rgba(239, 68, 68, 0.35)',
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    color: '#fca5a5',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer'
  },
  tabBar: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr 1fr',
    gap: '4px',
    padding: '3px',
    borderRadius: '11px',
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    border: '1px solid rgba(255, 255, 255, 0.08)'
  },
  tabBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    padding: '6px 8px',
    border: 'none',
    borderRadius: '8px',
    fontSize: '11px',
    fontWeight: 700,
    cursor: 'pointer',
    transition: 'all 0.2s ease'
  },
  titleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px'
  },
  livePulse: {
    width: '9px',
    height: '9px',
    borderRadius: '50%',
    backgroundColor: '#34d399',
    boxShadow: '0 0 10px #34d399'
  },
  mainTitle: {
    fontSize: '14px',
    fontWeight: 800,
    letterSpacing: '0.4px',
    background: 'linear-gradient(135deg, #ffffff 0%, #cbd5e1 100%)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    margin: 0
  },
  subTitle: {
    fontSize: '10px',
    color: '#94a3b8',
    marginTop: '3px'
  },

  healthCard: {
    background: 'rgba(30, 41, 59, 0.5)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '13px',
    padding: '9px 13px'
  },
  healthTopRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '7px'
  },
  healthBarBg: {
    width: '100%',
    height: '6px',
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    borderRadius: '4px',
    overflow: 'hidden'
  },
  healthBarFill: {
    height: '100%',
    transition: 'all 0.5s ease',
    borderRadius: '4px'
  },

  telemetryGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '7px'
  },
  sensorCard: {
    background: 'rgba(30, 41, 59, 0.45)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '11px',
    padding: '7px 9px',
    display: 'flex',
    flexDirection: 'column',
    gap: '2px'
  },
  sensorIconRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px'
  },
  sensorLabel: {
    fontSize: '10px',
    color: '#94a3b8',
    fontWeight: 600
  },
  sensorValue: {
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: '16px',
    fontWeight: 700,
    color: '#ffffff',
    display: 'flex',
    alignItems: 'baseline',
    gap: '4px'
  },
  sensorUnit: {
    fontSize: '10px',
    color: '#64748b',
    fontWeight: 500
  },
  miniBarBg: {
    width: '100%',
    height: '3px',
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    borderRadius: '2px',
    overflow: 'hidden',
    marginTop: '3px'
  },
  miniBarFill: {
    height: '100%',
    borderRadius: '2px',
    transition: 'width 0.4s ease'
  },

  controlsHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: '2px'
  },
  actuatorList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px'
  },
  actuatorCard: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    border: '1px solid',
    borderRadius: '11px',
    padding: '7px 11px',
    cursor: 'pointer',
    transition: 'all 0.25s ease'
  },
  actuatorLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '9px'
  },
  actuatorIconBox: {
    width: '28px',
    height: '28px',
    borderRadius: '7px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'all 0.25s ease'
  },
  actuatorTitle: {
    fontSize: '11px',
    fontWeight: 700,
    color: '#ffffff'
  },
  actuatorSub: {
    fontSize: '9px',
    color: '#64748b'
  },
  actuatorRight: {
    display: 'flex',
    alignItems: 'center'
  },
  switchTrack: {
    width: '32px',
    height: '17px',
    borderRadius: '11px',
    padding: '2px',
    transition: 'background-color 0.25s ease',
    display: 'flex',
    alignItems: 'center'
  },
  switchThumb: {
    width: '13px',
    height: '13px',
    borderRadius: '50%',
    backgroundColor: '#ffffff',
    boxShadow: '0 2px 4px rgba(0,0,0,0.4)',
    transition: 'transform 0.25s cubic-bezier(0.4, 0, 0.2, 1)'
  },

  cameraToolbar: {
    position: 'absolute',
    bottom: '22px',
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 50,
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    background: 'rgba(15, 23, 42, 0.88)',
    backdropFilter: 'blur(20px)',
    WebkitBackdropFilter: 'blur(20px)',
    border: '1px solid rgba(255, 255, 255, 0.14)',
    borderRadius: '26px',
    padding: '5px 8px',
    boxShadow: '0 12px 35px rgba(0, 0, 0, 0.6), 0 0 20px rgba(2, 132, 199, 0.2)',
    pointerEvents: 'auto',
    maxWidth: '96vw',
    overflowX: 'auto'
  },
  camBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    border: 'none',
    borderRadius: '18px',
    padding: '7px 13px',
    fontSize: '12px',
    fontWeight: 700,
    cursor: 'pointer',
    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
    whiteSpace: 'nowrap'
  }
};
