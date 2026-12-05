import React, { useState, useEffect, useCallback } from 'react';
import {
  Thermometer,
  Droplets,
  Sun,
  RefreshCw,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Database,
  Clock
} from 'lucide-react';
import { apiFetch } from './config';

const RANGES = [
  { key: '15m', label: '15 phút' },
  { key: '1h', label: '1 giờ' },
  { key: '24h', label: '24 giờ' },
  { key: 'all', label: 'Tất cả' }
];

const METRICS = [
  { key: 'all', label: 'Tổng hợp', color: '#e2e8f0' },
  { key: 'temperature', label: 'Nhiệt độ (°C)', color: '#fb7185' },
  { key: 'humidity', label: 'Độ ẩm (%)', color: '#38bdf8' },
  { key: 'light_level', label: 'Ánh sáng (%)', color: '#facc15' }
];

function formatTimeLabel(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

function formatDateTime(ts) {
  const d = new Date(ts);
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    day: '2-digit',
    month: '2-digit'
  });
}

export default function StatsPanel({ lastUpdate, isAdmin, onAuthError }) {
  const [range, setRange] = useState('1h');
  const [metric, setMetric] = useState('all');
  const [telemetry, setTelemetry] = useState([]);
  const [summary, setSummary] = useState({});
  const [mismatches, setMismatches] = useState([]);
  const [mismatchStats, setMismatchStats] = useState({ totalDetected: 0, totalResolved: 0 });
  const [loading, setLoading] = useState(false);
  const [hoverIdx, setHoverIdx] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    try {
      const [telRes, misRes] = await Promise.all([
        apiFetch(`/api/history/telemetry?range=${range}&limit=80`, {}, onAuthError),
        apiFetch('/api/history/mismatches?limit=30', {}, onAuthError)
      ]);

      if (telRes.ok) {
        const telData = await telRes.json();
        setTelemetry(telData.items || []);
        setSummary(telData.summary || {});
      }
      if (misRes.ok) {
        const misData = await misRes.json();
        setMismatches(misData.items || []);
        setMismatchStats(misData.stats || { totalDetected: 0, totalResolved: 0 });
      }
    } catch (err) {
      console.error('[StatsPanel] Lỗi tải dữ liệu lịch sử:', err);
    } finally {
      setLoading(false);
    }
  }, [range, onAuthError]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory, lastUpdate]);

  const handleClearHistory = async () => {
    if (!isAdmin) return;
    if (!confirmClear) {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 3000);
      return;
    }
    try {
      await apiFetch('/api/history', { method: 'DELETE' }, onAuthError);
      setConfirmClear(false);
      fetchHistory();
    } catch (err) {
      console.error('[StatsPanel] Lỗi xóa lịch sử:', err);
    }
  };

  // Tính toán tọa độ SVG Chart
  const chartW = 360;
  const chartH = 155;
  const pad = { top: 14, right: 12, bottom: 22, left: 32 };
  const plotW = chartW - pad.left - pad.right;
  const plotH = chartH - pad.top - pad.bottom;

  const getBounds = () => {
    if (metric === 'temperature' && telemetry.length > 0) {
      const temps = telemetry.map((p) => Number(p.temperature));
      const minT = Math.floor(Math.min(...temps) - 2);
      const maxT = Math.ceil(Math.max(...temps) + 2);
      return { min: Math.max(0, minT), max: Math.max(minT + 4, maxT), unit: '°C' };
    }
    if (metric === 'humidity' || metric === 'light_level') {
      return { min: 0, max: 100, unit: '%' };
    }
    return { min: 0, max: 100, unit: '' };
  };

  const bounds = getBounds();

  const buildPolyline = (field, scaleFactor = 1) => {
    if (telemetry.length === 0) return '';
    return telemetry
      .map((item, idx) => {
        const x =
          telemetry.length === 1
            ? pad.left + plotW / 2
            : pad.left + (idx / (telemetry.length - 1)) * plotW;
        const rawVal = Number(item[field] ?? 0) * scaleFactor;
        const clamped = Math.min(bounds.max, Math.max(bounds.min, rawVal));
        const ratio = (clamped - bounds.min) / (bounds.max - bounds.min || 1);
        const y = pad.top + plotH - ratio * plotH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const getPointX = (idx) => {
    if (telemetry.length <= 1) return pad.left + plotW / 2;
    return pad.left + (idx / (telemetry.length - 1)) * plotW;
  };

  const hoveredItem = hoverIdx !== null && telemetry[hoverIdx] ? telemetry[hoverIdx] : null;

  return (
    <div style={panelStyles.container}>
      {/* Bộ lọc khoảng thời gian & nút thao tác */}
      <div style={panelStyles.toolbar}>
        <div style={panelStyles.rangeGroup}>
          {RANGES.map((r) => (
            <button
              key={r.key}
              onClick={() => setRange(r.key)}
              style={{
                ...panelStyles.rangeBtn,
                backgroundColor: range === r.key ? '#0284c7' : 'rgba(15, 23, 42, 0.7)',
                color: range === r.key ? '#ffffff' : '#94a3b8',
                borderColor: range === r.key ? '#38bdf8' : 'rgba(255,255,255,0.08)'
              }}
            >
              {r.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            onClick={fetchHistory}
            style={panelStyles.iconBtn}
            title="Làm mới dữ liệu"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
          {isAdmin && (
            <button
              onClick={handleClearHistory}
              style={{
                ...panelStyles.iconBtn,
                borderColor: confirmClear ? 'rgba(239,68,68,0.7)' : 'rgba(255,255,255,0.1)',
                color: confirmClear ? '#fca5a5' : '#94a3b8',
                backgroundColor: confirmClear ? 'rgba(239,68,68,0.2)' : 'rgba(15, 23, 42, 0.7)'
              }}
              title={confirmClear ? 'Nhấn lần nữa để xác nhận xóa' : 'Xóa dữ liệu lịch sử test'}
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Thẻ tóm tắt thống kê từ SQLite */}
      <div style={panelStyles.summaryGrid}>
        <div style={panelStyles.summaryCard}>
          <div style={panelStyles.summaryLabel}>
            <Thermometer size={12} color="#fb7185" />
            <span>Nhiệt độ TB</span>
          </div>
          <div style={panelStyles.summaryValue}>
            {summary.avgTemp !== null && summary.avgTemp !== undefined ? `${summary.avgTemp}°C` : '--'}
          </div>
          <div style={panelStyles.summarySub}>
            Min {summary.minTemp ?? '--'}° / Max {summary.maxTemp ?? '--'}°
          </div>
        </div>

        <div style={panelStyles.summaryCard}>
          <div style={panelStyles.summaryLabel}>
            <Droplets size={12} color="#38bdf8" />
            <span>Độ ẩm TB</span>
          </div>
          <div style={panelStyles.summaryValue}>
            {summary.avgHum !== null && summary.avgHum !== undefined ? `${summary.avgHum}%` : '--'}
          </div>
          <div style={panelStyles.summarySub}>Ánh sáng TB: {summary.avgLight ?? '--'}%</div>
        </div>

        <div style={panelStyles.summaryCard}>
          <div style={panelStyles.summaryLabel}>
            <Database size={12} color="#34d399" />
            <span>Mẫu đã lưu</span>
          </div>
          <div style={panelStyles.summaryValue}>{summary.totalSamples || 0}</div>
          <div style={panelStyles.summarySub}>Lỗi lệch: {mismatchStats.totalDetected} lần</div>
        </div>
      </div>

      {/* Bộ chọn chỉ số hiển thị trên biểu đồ */}
      <div style={panelStyles.metricTabs}>
        {METRICS.map((m) => (
          <button
            key={m.key}
            onClick={() => setMetric(m.key)}
            style={{
              ...panelStyles.metricBtn,
              borderColor: metric === m.key ? m.color : 'rgba(255,255,255,0.08)',
              backgroundColor: metric === m.key ? 'rgba(30, 41, 59, 0.95)' : 'rgba(15, 23, 42, 0.5)',
              color: metric === m.key ? m.color : '#94a3b8'
            }}
          >
            <span
              style={{
                width: '7px',
                height: '7px',
                borderRadius: '50%',
                backgroundColor: m.color
              }}
            />
            <span>{m.label}</span>
          </button>
        ))}
      </div>

      {/* Biểu đồ SVG thời gian thực */}
      <div style={panelStyles.chartBox}>
        <div style={panelStyles.chartHeader}>
          <span style={{ fontSize: '11px', fontWeight: 700, color: '#cbd5e1' }}>
            BIỂU ĐỒ LỊCH SỬ CẢM BIẾN
          </span>
          {hoveredItem ? (
            <span style={{ fontSize: '10px', color: '#38bdf8', fontFamily: "'JetBrains Mono', monospace" }}>
              {formatTimeLabel(hoveredItem.created_at)} | {hoveredItem.temperature}°C | {hoveredItem.humidity}% | {hoveredItem.light_level}%
            </span>
          ) : (
            <span style={{ fontSize: '10px', color: '#64748b' }}>
              {metric === 'all' ? 'Nhiệt độ x2 để cùng thang 0-100' : 'Rê chuột vào đồ thị để xem chi tiết'}
            </span>
          )}
        </div>

        {telemetry.length === 0 ? (
          <div style={panelStyles.emptyState}>
            Chưa có dữ liệu cảm biến trong khoảng thời gian này.
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            style={{ width: '100%', height: 'auto', display: 'block' }}
            onMouseLeave={() => setHoverIdx(null)}
          >
            {/* Lưới ngang */}
            {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
              const y = pad.top + plotH - t * plotH;
              const val = Math.round(bounds.min + t * (bounds.max - bounds.min));
              return (
                <g key={i}>
                  <line
                    x1={pad.left}
                    y1={y}
                    x2={chartW - pad.right}
                    y2={y}
                    stroke="rgba(148, 163, 184, 0.14)"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={pad.left - 5}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="8.5"
                    fill="#64748b"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Nhãn trục thời gian đầu - giữa - cuối */}
            <text x={pad.left} y={chartH - 5} fontSize="8" fill="#64748b">
              {formatTimeLabel(telemetry[0].created_at)}
            </text>
            <text
              x={chartW - pad.right}
              y={chartH - 5}
              textAnchor="end"
              fontSize="8"
              fill="#64748b"
            >
              {formatTimeLabel(telemetry[telemetry.length - 1].created_at)}
            </text>

            {/* Các đường dữ liệu */}
            {(metric === 'all' || metric === 'humidity') && (
              <polyline
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2"
                strokeLinejoin="round"
                points={buildPolyline('humidity', 1)}
              />
            )}
            {(metric === 'all' || metric === 'light_level') && (
              <polyline
                fill="none"
                stroke="#facc15"
                strokeWidth="2"
                strokeLinejoin="round"
                points={buildPolyline('light_level', 1)}
              />
            )}
            {(metric === 'all' || metric === 'temperature') && (
              <polyline
                fill="none"
                stroke="#fb7185"
                strokeWidth="2.2"
                strokeLinejoin="round"
                points={buildPolyline('temperature', metric === 'all' ? 2 : 1)}
              />
            )}

            {/* Đường dóng dọc khi hover */}
            {hoverIdx !== null && telemetry[hoverIdx] && (
              <line
                x1={getPointX(hoverIdx)}
                y1={pad.top}
                x2={getPointX(hoverIdx)}
                y2={pad.top + plotH}
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="1"
              />
            )}

            {/* Vùng bắt sự kiện rê chuột theo từng điểm */}
            {telemetry.map((_, idx) => {
              const segW = plotW / Math.max(telemetry.length, 1);
              const x = getPointX(idx) - segW / 2;
              return (
                <rect
                  key={idx}
                  x={Math.max(pad.left, x)}
                  y={pad.top}
                  width={Math.max(segW, 4)}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoverIdx(idx)}
                />
              );
            })}
          </svg>
        )}
      </div>

      {/* Nhật ký cảnh báo sai lệch phần cứng (Actuator Mismatch Logs) */}
      <div style={panelStyles.logBox}>
        <div style={panelStyles.logHeader}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Clock size={13} color="#f59e0b" />
            <span style={{ fontSize: '11px', fontWeight: 800, color: '#cbd5e1' }}>
              NHẬT KÝ SAI LỆCH PHẦN CỨNG (MISMATCH LOG)
            </span>
          </div>
          <span style={{ fontSize: '10px', color: '#64748b' }}>{mismatches.length} sự kiện</span>
        </div>

        <div style={panelStyles.logList}>
          {mismatches.length === 0 ? (
            <div style={panelStyles.emptyState}>
              Hệ thống đồng bộ hoàn hảo, chưa ghi nhận sai lệch nào.
            </div>
          ) : (
            mismatches.map((log) => {
              const isDetected = log.event_type === 'DETECTED';
              return (
                <div
                  key={log.id}
                  style={{
                    ...panelStyles.logItem,
                    borderColor: isDetected
                      ? 'rgba(239, 68, 68, 0.35)'
                      : 'rgba(16, 185, 129, 0.3)',
                    backgroundColor: isDetected
                      ? 'rgba(239, 68, 68, 0.08)'
                      : 'rgba(16, 185, 129, 0.08)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '10px',
                        fontWeight: 800,
                        color: isDetected ? '#f87171' : '#34d399'
                      }}
                    >
                      {isDetected ? <AlertTriangle size={11} /> : <CheckCircle2 size={11} />}
                      {isDetected ? 'PHÁT HIỆN LỆCH' : 'ĐÃ ĐỒNG BỘ'} • H(t)={log.health_score}%
                    </span>
                    <span style={{ fontSize: '9.5px', color: '#94a3b8', fontFamily: "'JetBrains Mono', monospace" }}>
                      {formatDateTime(log.created_at)}
                    </span>
                  </div>
                  <div style={{ fontSize: '11px', color: '#e2e8f0', marginTop: '3px', lineHeight: 1.35 }}>
                    {log.message}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

const panelStyles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px'
  },
  toolbar: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '6px'
  },
  rangeGroup: {
    display: 'flex',
    gap: '4px',
    flexWrap: 'wrap'
  },
  rangeBtn: {
    padding: '4px 9px',
    borderRadius: '8px',
    border: '1px solid',
    fontSize: '10.5px',
    fontWeight: 700,
    cursor: 'pointer',
    transition: 'all 0.2s ease'
  },
  iconBtn: {
    width: '28px',
    height: '26px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '8px',
    border: '1px solid rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    color: '#94a3b8',
    cursor: 'pointer'
  },
  summaryGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: '6px'
  },
  summaryCard: {
    background: 'rgba(30, 41, 59, 0.5)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '10px',
    padding: '7px 8px'
  },
  summaryLabel: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    fontSize: '9.5px',
    color: '#94a3b8',
    fontWeight: 600
  },
  summaryValue: {
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: '14px',
    fontWeight: 800,
    color: '#f8fafc',
    marginTop: '2px'
  },
  summarySub: {
    fontSize: '9px',
    color: '#64748b',
    marginTop: '2px'
  },
  metricTabs: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap: '5px'
  },
  metricBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '5px 8px',
    borderRadius: '8px',
    border: '1px solid',
    fontSize: '10.5px',
    fontWeight: 700,
    cursor: 'pointer'
  },
  chartBox: {
    background: 'rgba(15, 23, 42, 0.65)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '12px',
    padding: '10px'
  },
  chartHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '6px',
    gap: '6px',
    flexWrap: 'wrap'
  },
  emptyState: {
    fontSize: '11px',
    color: '#64748b',
    textAlign: 'center',
    padding: '18px 8px'
  },
  logBox: {
    background: 'rgba(15, 23, 42, 0.65)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '12px',
    padding: '10px'
  },
  logHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '8px'
  },
  logList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    maxHeight: '190px',
    overflowY: 'auto',
    paddingRight: '2px'
  },
  logItem: {
    border: '1px solid',
    borderRadius: '9px',
    padding: '7px 9px'
  }
};
