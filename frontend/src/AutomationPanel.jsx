import React, { useState, useEffect, useCallback } from 'react';
import {
  Zap,
  Hand,
  Fan,
  Flame,
  SunMedium,
  Save,
  CheckCircle2,
  AlertCircle,
  Clock
} from 'lucide-react';
import { apiFetch } from './config';

function formatLogTime(ts) {
  return new Date(ts).toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    day: '2-digit',
    month: '2-digit'
  });
}

export default function AutomationPanel({ automation, reported, isAdmin, onAuthError }) {
  const [form, setForm] = useState({
    mode: automation?.mode || 'MANUAL',
    fan_temp_threshold: automation?.fan_temp_threshold ?? 32,
    auto_fan_level: automation?.auto_fan_level ?? 2,
    fire_temp_threshold: automation?.fire_temp_threshold ?? 45,
    light_threshold: automation?.light_threshold ?? 20,
    enable_fan_rule: automation?.enable_fan_rule ?? true,
    enable_fire_rule: automation?.enable_fire_rule ?? true,
    enable_light_rule: automation?.enable_light_rule ?? true
  });

  const [logs, setLogs] = useState([]);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Đồng bộ form khi nhận cập nhật mới từ WebSocket
  useEffect(() => {
    if (!automation) return;
    setForm((prev) => ({
      ...prev,
      mode: automation.mode || prev.mode,
      fan_temp_threshold: automation.fan_temp_threshold ?? prev.fan_temp_threshold,
      auto_fan_level: automation.auto_fan_level ?? prev.auto_fan_level,
      fire_temp_threshold: automation.fire_temp_threshold ?? prev.fire_temp_threshold,
      light_threshold: automation.light_threshold ?? prev.light_threshold,
      enable_fan_rule: automation.enable_fan_rule ?? prev.enable_fan_rule,
      enable_fire_rule: automation.enable_fire_rule ?? prev.enable_fire_rule,
      enable_light_rule: automation.enable_light_rule ?? prev.enable_light_rule
    }));
  }, [
    automation?.mode,
    automation?.updated_at
  ]);

  const fetchRuleLogs = useCallback(async () => {
    try {
      const res = await apiFetch('/api/rules', {}, onAuthError);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs || []);
      }
    } catch (err) {
      console.error('[AutomationPanel] Lỗi tải nhật ký Rule:', err);
    }
  }, [onAuthError]);

  useEffect(() => {
    fetchRuleLogs();
  }, [fetchRuleLogs, automation?.last_action?.timestamp]);

  const saveConfig = async (nextConfig) => {
    if (!isAdmin) {
      setFeedback({ type: 'error', text: 'Tài khoản Viewer chỉ có quyền xem, không thể chỉnh Rule Engine' });
      return;
    }
    setSaving(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await apiFetch(
        '/api/rules',
        {
          method: 'PUT',
          body: JSON.stringify(nextConfig)
        },
        onAuthError
      );
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Không thể lưu cấu hình' });
      } else {
        setLogs(data.logs || []);
        setFeedback({ type: 'ok', text: 'Đã lưu & áp dụng Rule Engine!' });
        setTimeout(() => setFeedback({ type: '', text: '' }), 2500);
      }
    } catch (err) {
      setFeedback({ type: 'error', text: 'Lỗi kết nối Backend khi lưu Rule' });
    } finally {
      setSaving(false);
    }
  };

  const handleModeSwitch = (newMode) => {
    const updated = { ...form, mode: newMode };
    setForm(updated);
    saveConfig(updated);
  };

  const activeRules = automation?.active_rules || {};
  const isAuto = form.mode === 'AUTO';

  return (
    <div style={autoStyles.container}>
      {/* Bộ chọn chế độ vận hành MANUAL / AUTO */}
      <div style={autoStyles.modeCard}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
          <span style={{ fontSize: '11px', fontWeight: 800, color: '#cbd5e1' }}>
            CHẾ ĐỘ VẬN HÀNH HỆ THỐNG
          </span>
          <span
            style={{
              fontSize: '10px',
              fontWeight: 800,
              padding: '2px 8px',
              borderRadius: '999px',
              backgroundColor: isAuto ? 'rgba(16, 185, 129, 0.2)' : 'rgba(148, 163, 184, 0.2)',
              color: isAuto ? '#34d399' : '#cbd5e1'
            }}
          >
            {isAuto ? 'ĐANG CHẠY AUTO' : 'ĐANG CHẠY MANUAL'}
          </span>
        </div>

        <div style={autoStyles.modeGrid}>
          <button
            onClick={() => handleModeSwitch('MANUAL')}
            style={{
              ...autoStyles.modeBtn,
              backgroundColor: !isAuto ? '#334155' : 'rgba(15, 23, 42, 0.65)',
              borderColor: !isAuto ? '#94a3b8' : 'rgba(255,255,255,0.08)',
              color: !isAuto ? '#ffffff' : '#94a3b8'
            }}
          >
            <Hand size={14} />
            <span>THỦ CÔNG (MANUAL)</span>
          </button>

          <button
            onClick={() => handleModeSwitch('AUTO')}
            style={{
              ...autoStyles.modeBtn,
              backgroundColor: isAuto ? '#059669' : 'rgba(15, 23, 42, 0.65)',
              borderColor: isAuto ? '#34d399' : 'rgba(255,255,255,0.08)',
              color: isAuto ? '#ffffff' : '#94a3b8'
            }}
          >
            <Zap size={14} />
            <span>TỰ ĐỘNG (AUTO)</span>
          </button>
        </div>

        <div style={{ fontSize: '10px', color: '#94a3b8', marginTop: '7px', lineHeight: 1.35 }}>
          Hiện tại: Nhiệt độ <b style={{ color: '#fb7185' }}>{reported?.temperature ?? '--'}°C</b> • Ánh sáng{' '}
          <b style={{ color: '#facc15' }}>{reported?.light_level ?? '--'}%</b>. Khi Rule kích hoạt, Backend tự đồng bộ{' '}
          <code style={{ color: '#38bdf8' }}>desired</code> để không báo lệch giả.
        </div>
      </div>

      {/* Rule 1: Làm mát bếp tự động */}
      <div
        style={{
          ...autoStyles.ruleCard,
          borderColor: isAuto && activeRules.fan ? 'rgba(56, 189, 248, 0.6)' : 'rgba(255,255,255,0.08)'
        }}
      >
        <div style={autoStyles.ruleHeader}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
            <Fan size={15} color="#38bdf8" />
            <span style={autoStyles.ruleTitle}>1. Tự động bật Quạt bếp</span>
          </div>
          <label style={autoStyles.toggleLabel}>
            <input
              type="checkbox"
              checked={form.enable_fan_rule}
              onChange={(e) => setForm({ ...form, enable_fan_rule: e.target.checked })}
            />
            <span>{form.enable_fan_rule ? 'Bật' : 'Tắt'}</span>
          </label>
        </div>

        <div style={autoStyles.ruleBody}>
          <div style={autoStyles.inputRow}>
            <span style={autoStyles.inputLabel}>Ngưỡng nhiệt độ ≥ (°C)</span>
            <input
              type="number"
              step="0.5"
              min="15"
              max="60"
              value={form.fan_temp_threshold}
              onChange={(e) => setForm({ ...form, fan_temp_threshold: Number(e.target.value) })}
              style={autoStyles.numInput}
            />
          </div>

          <div style={autoStyles.inputRow}>
            <span style={autoStyles.inputLabel}>Cấp gió khi kích hoạt</span>
            <div style={{ display: 'flex', gap: '4px' }}>
              {[1, 2, 3].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setForm({ ...form, auto_fan_level: lvl })}
                  style={{
                    ...autoStyles.lvlBtn,
                    backgroundColor: form.auto_fan_level === lvl ? '#0284c7' : 'rgba(15,23,42,0.8)',
                    borderColor: form.auto_fan_level === lvl ? '#38bdf8' : 'rgba(255,255,255,0.1)',
                    color: form.auto_fan_level === lvl ? '#fff' : '#94a3b8'
                  }}
                >
                  {lvl === 3 ? 'Turbo' : `Mức ${lvl}`}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Rule 2: Cảnh báo cháy PCCC */}
      <div
        style={{
          ...autoStyles.ruleCard,
          borderColor: isAuto && activeRules.fire ? 'rgba(239, 68, 68, 0.7)' : 'rgba(255,255,255,0.08)'
        }}
      >
        <div style={autoStyles.ruleHeader}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
            <Flame size={15} color="#f87171" />
            <span style={autoStyles.ruleTitle}>2. Báo cháy & Quạt Turbo</span>
          </div>
          <label style={autoStyles.toggleLabel}>
            <input
              type="checkbox"
              checked={form.enable_fire_rule}
              onChange={(e) => setForm({ ...form, enable_fire_rule: e.target.checked })}
            />
            <span>{form.enable_fire_rule ? 'Bật' : 'Tắt'}</span>
          </label>
        </div>

        <div style={autoStyles.ruleBody}>
          <div style={autoStyles.inputRow}>
            <span style={autoStyles.inputLabel}>Ngưỡng nguy hiểm ≥ (°C)</span>
            <input
              type="number"
              step="0.5"
              min="25"
              max="80"
              value={form.fire_temp_threshold}
              onChange={(e) => setForm({ ...form, fire_temp_threshold: Number(e.target.value) })}
              style={autoStyles.numInput}
            />
          </div>
          <div style={{ fontSize: '10px', color: '#94a3b8' }}>
            Tự động hú còi báo cháy (GPIO 23) + bật quạt Turbo mức 3 (GPIO 16).
          </div>
        </div>
      </div>

      {/* Rule 3: Đèn Ban công tự động */}
      <div
        style={{
          ...autoStyles.ruleCard,
          borderColor: isAuto && activeRules.light ? 'rgba(250, 204, 21, 0.6)' : 'rgba(255,255,255,0.08)'
        }}
      >
        <div style={autoStyles.ruleHeader}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
            <SunMedium size={15} color="#facc15" />
            <span style={autoStyles.ruleTitle}>3. Tự bật Đèn Ban công (LDR)</span>
          </div>
          <label style={autoStyles.toggleLabel}>
            <input
              type="checkbox"
              checked={form.enable_light_rule}
              onChange={(e) => setForm({ ...form, enable_light_rule: e.target.checked })}
            />
            <span>{form.enable_light_rule ? 'Bật' : 'Tắt'}</span>
          </label>
        </div>

        <div style={autoStyles.ruleBody}>
          <div style={autoStyles.inputRow}>
            <span style={autoStyles.inputLabel}>Bật đèn khi ánh sáng &lt; (%)</span>
            <input
              type="number"
              step="1"
              min="1"
              max="95"
              value={form.light_threshold}
              onChange={(e) => setForm({ ...form, light_threshold: Number(e.target.value) })}
              style={autoStyles.numInput}
            />
          </div>
        </div>
      </div>

      {/* Nút Lưu cấu hình */}
      {isAdmin ? (
        <button
          onClick={() => saveConfig(form)}
          disabled={saving}
          style={autoStyles.saveBtn}
        >
          <Save size={14} />
          <span>{saving ? 'Đang lưu cấu hình...' : 'Lưu & Áp dụng ngưỡng Rule Engine'}</span>
        </button>
      ) : (
        <div
          style={{
            padding: '8px 10px',
            borderRadius: '9px',
            backgroundColor: 'rgba(245, 158, 11, 0.14)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            color: '#fcd34d',
            fontSize: '11px',
            fontWeight: 700,
            textAlign: 'center'
          }}
        >
          Chế độ Viewer: Chỉ xem cấu hình Rule Engine
        </div>
      )}

      {feedback.text && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '11px',
            fontWeight: 700,
            padding: '7px 10px',
            borderRadius: '9px',
            backgroundColor: feedback.type === 'error' ? 'rgba(239,68,68,0.16)' : 'rgba(16,185,129,0.16)',
            color: feedback.type === 'error' ? '#fca5a5' : '#6ee7b7',
            border: feedback.type === 'error' ? '1px solid rgba(239,68,68,0.4)' : '1px solid rgba(16,185,129,0.4)'
          }}
        >
          {feedback.type === 'error' ? <AlertCircle size={13} /> : <CheckCircle2 size={13} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Nhật ký kích hoạt Rule Engine */}
      <div style={autoStyles.logBox}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '7px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Clock size={13} color="#34d399" />
            <span style={{ fontSize: '11px', fontWeight: 800, color: '#cbd5e1' }}>
              NHẬT KÝ TỰ ĐỘNG HÓA
            </span>
          </div>
          <span style={{ fontSize: '10px', color: '#64748b' }}>{logs.length} sự kiện</span>
        </div>

        <div style={autoStyles.logList}>
          {logs.length === 0 ? (
            <div style={{ fontSize: '11px', color: '#64748b', textAlign: 'center', padding: '12px 6px' }}>
              Chưa có hành động tự động nào được kích hoạt.
            </div>
          ) : (
            logs.map((item) => (
              <div key={item.id} style={autoStyles.logItem}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '10px', fontWeight: 800, color: '#38bdf8' }}>
                    {item.rule_name}
                  </span>
                  <span style={{ fontSize: '9.5px', color: '#94a3b8', fontFamily: "'JetBrains Mono', monospace" }}>
                    {formatLogTime(item.created_at)}
                  </span>
                </div>
                <div style={{ fontSize: '11px', color: '#e2e8f0', marginTop: '2px' }}>
                  {item.action_summary}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

const autoStyles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '9px'
  },
  modeCard: {
    background: 'rgba(15, 23, 42, 0.72)',
    border: '1px solid rgba(56, 189, 248, 0.25)',
    borderRadius: '12px',
    padding: '10px'
  },
  modeGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '6px'
  },
  modeBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    padding: '8px 6px',
    borderRadius: '9px',
    border: '1px solid',
    fontSize: '10.5px',
    fontWeight: 800,
    cursor: 'pointer',
    transition: 'all 0.2s ease'
  },
  ruleCard: {
    background: 'rgba(30, 41, 59, 0.5)',
    border: '1px solid',
    borderRadius: '11px',
    padding: '9px 10px'
  },
  ruleHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '7px'
  },
  ruleTitle: {
    fontSize: '11.5px',
    fontWeight: 700,
    color: '#f8fafc'
  },
  toggleLabel: {
    display: 'flex',
    alignItems: 'center',
    gap: '5px',
    fontSize: '10.5px',
    fontWeight: 700,
    color: '#cbd5e1',
    cursor: 'pointer'
  },
  ruleBody: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px'
  },
  inputRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '8px'
  },
  inputLabel: {
    fontSize: '11px',
    color: '#cbd5e1'
  },
  numInput: {
    width: '74px',
    padding: '4px 7px',
    borderRadius: '7px',
    border: '1px solid rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    color: '#ffffff',
    fontSize: '12px',
    fontWeight: 700,
    fontFamily: "'JetBrains Mono', monospace",
    textAlign: 'right',
    userSelect: 'text',
    WebkitUserSelect: 'text'
  },
  lvlBtn: {
    padding: '4px 8px',
    borderRadius: '7px',
    border: '1px solid',
    fontSize: '10px',
    fontWeight: 700,
    cursor: 'pointer'
  },
  saveBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '7px',
    padding: '9px 12px',
    borderRadius: '10px',
    border: 'none',
    background: 'linear-gradient(135deg, #0284c7, #0ea5e9)',
    color: '#ffffff',
    fontSize: '11.5px',
    fontWeight: 800,
    cursor: 'pointer',
    boxShadow: '0 6px 18px rgba(2, 132, 199, 0.35)'
  },
  logBox: {
    background: 'rgba(15, 23, 42, 0.65)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '12px',
    padding: '10px'
  },
  logList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    maxHeight: '140px',
    overflowY: 'auto'
  },
  logItem: {
    backgroundColor: 'rgba(30, 41, 59, 0.55)',
    border: '1px solid rgba(255, 255, 255, 0.07)',
    borderRadius: '8px',
    padding: '6px 8px'
  }
};
