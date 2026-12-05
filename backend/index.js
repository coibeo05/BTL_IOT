const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const mqtt = require('mqtt');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const db = require('./db');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = process.env.PORT || 5000;
const MQTT_BROKER_URL = process.env.MQTT_BROKER_URL || 'mqtt://broker.hivemq.com:1883';
const TOPIC_PREFIX = process.env.MQTT_TOPIC_PREFIX || 'smarthome/dt_10_1';
const JWT_SECRET = process.env.JWT_SECRET || 'smarthome_dt_10_1_secret_2026';

// Middleware xác thực JWT & phân quyền RBAC
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Yêu cầu đăng nhập (Thiếu JWT token)' });
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Phiên đăng nhập hết hạn hoặc không hợp lệ' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Tài khoản Viewer chỉ có quyền xem, không được phép điều khiển/chỉnh sửa' });
  }
  return next();
}

const TOPIC_TELEMETRY = `${TOPIC_PREFIX}/telemetry`;
const TOPIC_RPC = `${TOPIC_PREFIX}/rpc`;
const TOPIC_STATUS = `${TOPIC_PREFIX}/status`;

const ZONE_LABELS = {
  light_living: 'Đèn Phòng khách',
  light_bed: 'Đèn Phòng ngủ',
  light_kitchen: 'Đèn Bếp',
  light_balcony: 'Đèn Ban công',
  fan_kitchen: 'Quạt hút mùi bếp'
};

// Nạp cấu hình Rule Engine từ SQLite lúc khởi động
const initialSettings = db.getAutomationSettings();

// Trạng thái trung tâm của Bản sao số (Digital Twin State)
const twinState = {
  reported: {
    light_living: 0,
    light_bed: 0,
    light_kitchen: 0,
    light_balcony: 0,
    fan_kitchen: 0,
    fan_speed: 0,
    fire_alarm: 0,
    temperature: 27.8,
    humidity: 66.3,
    light_level: 10,
    rssi: -65
  },
  desired: {
    light_living: 0,
    light_bed: 0,
    light_kitchen: 0,
    light_balcony: 0,
    fan_kitchen: 0,
    fan_speed: 0,
    fire_alarm: 0
  },
  mismatch: {
    detected: false,
    zone: null
  },
  automation: {
    ...initialSettings,
    active_rules: {
      fire: false,
      fan: false,
      light: false
    },
    last_action: null
  },
  health_score: 100,
  device_online: false,
  mqtt_connected: false,
  lastUpdate: Date.now()
};

// Theo dõi trạng thái mismatch đã ghi vào DB để chỉ ghi khi chuyển trạng thái
let lastRpcAt = 0;
let loggedMismatch = {
  detected: false,
  zone: null
};

// Phát sóng trạng thái mới nhất tới toàn bộ giao diện Web/App đang mở qua WebSocket
function broadcastTwinUpdate() {
  const payload = JSON.stringify(twinState);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  });
}

// Thuật toán đối soát sai lệch phần cứng (Actuator Mismatch Detection)
function evaluateMismatch(allowPersistLog = false) {
  const keys = ['light_living', 'light_bed', 'light_kitchen', 'light_balcony', 'fan_kitchen'];
  let isMismatch = false;
  let mismatchedRoom = null;

  for (const k of keys) {
    if (twinState.desired[k] !== undefined && twinState.desired[k] !== twinState.reported[k]) {
      isMismatch = true;
      mismatchedRoom = k;
      break;
    }
  }

  twinState.mismatch.detected = isMismatch;
  twinState.mismatch.zone = mismatchedRoom;
  twinState.health_score = isMismatch ? 60 : 100;

  if (!allowPersistLog) {
    return;
  }

  // Bỏ qua sai lệch tạm thời < 2 giây ngay sau khi Web/Rule Engine vừa gửi RPC
  const inRpcGraceWindow = Date.now() - lastRpcAt < 2000;

  if (isMismatch && !inRpcGraceWindow) {
    if (!loggedMismatch.detected || loggedMismatch.zone !== mismatchedRoom) {
      const zoneLabel = ZONE_LABELS[mismatchedRoom] || mismatchedRoom;
      const desiredVal = twinState.desired[mismatchedRoom];
      const reportedVal = twinState.reported[mismatchedRoom];

      db.insertMismatchEvent({
        zone: mismatchedRoom,
        desiredValue: desiredVal,
        reportedValue: reportedVal,
        healthScore: twinState.health_score,
        eventType: 'DETECTED',
        message: `${zoneLabel} lệch trạng thái (Web: ${desiredVal ? 'BẬT' : 'TẮT'} | Thực tế: ${reportedVal ? 'BẬT' : 'TẮT'})`
      });

      loggedMismatch = { detected: true, zone: mismatchedRoom };
    }
  } else if (!isMismatch && loggedMismatch.detected) {
    const prevZone = loggedMismatch.zone;
    const zoneLabel = ZONE_LABELS[prevZone] || prevZone;

    db.insertMismatchEvent({
      zone: prevZone,
      desiredValue: twinState.desired[prevZone],
      reportedValue: twinState.reported[prevZone],
      healthScore: twinState.health_score,
      eventType: 'RESOLVED',
      message: `${zoneLabel} đã đồng bộ lại trạng thái`
    });

    loggedMismatch = { detected: false, zone: null };
  }
}

// Hàm dùng chung gửi lệnh RPC qua MQTT và cập nhật đồng bộ `desired` (chống báo lệch giả)
function dispatchRpc(method, params, source = 'WEB') {
  const mapping = {
    setLiving: 'light_living',
    setBed: 'light_bed',
    setKitchen: 'light_kitchen',
    setBalcony: 'light_balcony',
    setFan: 'fan_kitchen',
    setFanSpeed: 'fan_kitchen',
    setAlarm: 'fire_alarm'
  };

  const targetKey = mapping[method];
  if (targetKey) {
    twinState.desired[targetKey] = typeof params === 'number' ? (params > 0 ? 1 : 0) : (params ? 1 : 0);
  }
  if (method === 'setFan' || method === 'setFanSpeed') {
    twinState.desired.fan_speed = typeof params === 'number' ? params : (params ? 3 : 0);
  }

  lastRpcAt = Date.now();
  const normalizedParam = typeof params === 'boolean' ? (params ? 1 : 0) : params;
  const rpcPayload = JSON.stringify({ method, params: normalizedParam });

  if (mqttClient.connected) {
    mqttClient.publish(TOPIC_RPC, rpcPayload, { qos: 1 }, (err) => {
      if (err) {
        console.error(`[MQTT RPC - ${source}] Gửi lệnh thất bại:`, err.message);
      } else {
        console.log(`[MQTT RPC - ${source}] Topic: ${TOPIC_RPC} | Payload: ${rpcPayload}`);
      }
    });
  } else {
    console.warn(`[MQTT RPC - ${source}] Broker chưa kết nối, chỉ cập nhật desired.`);
  }

  evaluateMismatch(false);
  return normalizedParam;
}

// Rule Engine (Giai đoạn 3): Đánh giá ngưỡng nhiệt độ & ánh sáng ở chế độ AUTO
function evaluateAutomationRules(trigger = 'TELEMETRY') {
  const cfg = twinState.automation;

  if (cfg.mode !== 'AUTO') {
    cfg.active_rules = { fire: false, fan: false, light: false };
    return;
  }

  const temp = Number(twinState.reported.temperature ?? 27.8);
  const light = Number(twinState.reported.light_level ?? 50);
  const prevActive = { ...cfg.active_rules };

  // Dùng độ trễ (hysteresis) khi đọc cảm biến thực tế để tránh đóng/ngắt liên tục tại ngưỡng
  const isConfigUpdate = trigger === 'CONFIG_UPDATE';
  const fireOffLimit = isConfigUpdate ? cfg.fire_temp_threshold : cfg.fire_temp_threshold - 3;
  const fanOffLimit = isConfigUpdate ? cfg.fan_temp_threshold : cfg.fan_temp_threshold - 1.5;
  const lightOffLimit = isConfigUpdate ? cfg.light_threshold : cfg.light_threshold + 5;

  // 1. Luật PCCC khẩn cấp (ưu tiên cao nhất)
  let nextFire = false;
  if (cfg.enable_fire_rule) {
    nextFire = prevActive.fire ? temp >= fireOffLimit : temp >= cfg.fire_temp_threshold;
  }

  // 2. Luật làm mát bếp theo nhiệt độ
  let nextFan = false;
  if (cfg.enable_fan_rule) {
    nextFan = prevActive.fan ? temp >= fanOffLimit : temp >= cfg.fan_temp_threshold;
  }

  // 3. Luật bật đèn ban công khi trời tối (LDR < ngưỡng)
  let nextLight = false;
  if (cfg.enable_light_rule) {
    nextLight = prevActive.light ? light < lightOffLimit : light < cfg.light_threshold;
  }

  const logAction = (ruleName, summary) => {
    db.insertAutomationLog(ruleName, summary);
    cfg.last_action = { rule_name: ruleName, summary, timestamp: Date.now() };
  };

  // Thực thi chuyển trạng thái Luật PCCC
  if (nextFire !== prevActive.fire) {
    if (nextFire) {
      dispatchRpc('setAlarm', 1, 'AUTO_RULE');
      dispatchRpc('setFan', 3, 'AUTO_RULE');
      logAction(
        'PCCC Tự động',
        `Nhiệt độ ${temp}°C ≥ ${cfg.fire_temp_threshold}°C → Bật còi & Quạt Turbo`
      );
    } else {
      dispatchRpc('setAlarm', 0, 'AUTO_RULE');
      const targetFan = nextFan ? cfg.auto_fan_level : 0;
      dispatchRpc('setFan', targetFan, 'AUTO_RULE');
      logAction(
        'PCCC Tự động',
        `Nhiệt độ giảm còn ${temp}°C → Tắt còi báo động`
      );
    }
  } else if (!nextFire) {
    // Thực thi Luật Quạt bếp khi không có cháy
    if (nextFan !== prevActive.fan) {
      if (nextFan) {
        dispatchRpc('setFan', cfg.auto_fan_level, 'AUTO_RULE');
        logAction(
          'Làm mát tự động',
          `Nhiệt độ ${temp}°C ≥ ${cfg.fan_temp_threshold}°C → Bật quạt cấp ${cfg.auto_fan_level}`
        );
      } else {
        dispatchRpc('setFan', 0, 'AUTO_RULE');
        logAction(
          'Làm mát tự động',
          `Nhiệt độ còn ${temp}°C → Tắt quạt bếp`
        );
      }
    } else if (
      nextFan &&
      isConfigUpdate &&
      twinState.desired.fan_speed !== cfg.auto_fan_level
    ) {
      dispatchRpc('setFan', cfg.auto_fan_level, 'AUTO_RULE');
      logAction(
        'Làm mát tự động',
        `Cập nhật tốc độ quạt tự động sang cấp ${cfg.auto_fan_level}`
      );
    }
  }

  // Thực thi Luật Đèn ban công
  if (nextLight !== prevActive.light) {
    if (nextLight) {
      dispatchRpc('setBalcony', 1, 'AUTO_RULE');
      logAction(
        'Đèn ban công tự động',
        `Ánh sáng ${light}% < ${cfg.light_threshold}% → Bật đèn ban công`
      );
    } else {
      dispatchRpc('setBalcony', 0, 'AUTO_RULE');
      logAction(
        'Đèn ban công tự động',
        `Ánh sáng đạt ${light}% → Tắt đèn ban công`
      );
    }
  }

  cfg.active_rules = {
    fire: nextFire,
    fan: nextFan,
    light: nextLight
  };
}

// Dọn dẹp log cũ quá 7 ngày lúc khởi động và định kỳ mỗi 6 giờ
const pruned = db.pruneOldTelemetry(7);
if (pruned > 0) {
  console.log(`[SQLite] Đã dọn ${pruned} bản ghi telemetry cũ hơn 7 ngày.`);
}
setInterval(() => {
  db.pruneOldTelemetry(7);
}, 6 * 60 * 60 * 1000);

// Kết nối MQTT Broker
const mqttClientId = `twin_backend_${Math.random().toString(16).slice(2, 8)}`;
const mqttClient = mqtt.connect(MQTT_BROKER_URL, {
  clientId: mqttClientId,
  clean: true,
  reconnectPeriod: 3000,
  connectTimeout: 10000
});

mqttClient.on('connect', () => {
  twinState.mqtt_connected = true;
  console.log(`[MQTT] Đã kết nối Broker: ${MQTT_BROKER_URL} (ClientId: ${mqttClientId})`);

  mqttClient.subscribe([TOPIC_TELEMETRY, TOPIC_STATUS], { qos: 1 }, (err) => {
    if (err) {
      console.error('[MQTT] Lỗi subscribe topic:', err.message);
    } else {
      console.log(`[MQTT] Đang lắng nghe: ${TOPIC_TELEMETRY} & ${TOPIC_STATUS}`);
    }
  });

  broadcastTwinUpdate();
});

mqttClient.on('reconnect', () => {
  console.log('[MQTT] Đang thử kết nối lại Broker...');
});

mqttClient.on('offline', () => {
  twinState.mqtt_connected = false;
  console.warn('[MQTT] Mất kết nối tới Broker.');
  broadcastTwinUpdate();
});

mqttClient.on('error', (err) => {
  console.error('[MQTT] Lỗi kết nối:', err.message);
});

mqttClient.on('message', (topic, messageBuffer) => {
  const rawMessage = messageBuffer.toString().trim();

  if (topic === TOPIC_STATUS) {
    const isOnline = rawMessage.toLowerCase() === 'online';
    twinState.device_online = isOnline;
    twinState.lastUpdate = Date.now();
    console.log(`[MQTT Status] ESP32 hiện tại: ${isOnline ? 'ONLINE' : 'OFFLINE'}`);
    broadcastTwinUpdate();
    return;
  }

  if (topic === TOPIC_TELEMETRY) {
    try {
      const telemetry = JSON.parse(rawMessage);
      Object.assign(twinState.reported, telemetry);
      twinState.device_online = true;
      twinState.lastUpdate = Date.now();

      evaluateMismatch(true);
      evaluateAutomationRules('TELEMETRY');
      db.insertTelemetry(twinState.reported, twinState.health_score);
      broadcastTwinUpdate();
    } catch (err) {
      console.warn('[MQTT Telemetry] JSON không hợp lệ:', rawMessage);
    }
  }
});

// API REST (Giai đoạn 4): Đăng nhập JWT & lấy thông tin người dùng
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu' });
  }

  const user = db.findUserByUsername(String(username).trim());
  if (!user || !bcrypt.compareSync(String(password), user.password_hash)) {
    return res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu' });
  }

  const payload = {
    id: user.id,
    username: user.username,
    display_name: user.display_name,
    role: user.role
  };

  const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
  return res.json({ token, user: payload });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// API REST: Nhận lệnh điều khiển từ giao diện Web 3D và phát hành qua MQTT (Chỉ Admin)
app.post('/api/rpc', requireAuth, requireAdmin, (req, res) => {
  const { method, params } = req.body;
  if (!method || params === undefined) {
    return res.status(400).json({ error: 'Thiếu tham số method hoặc params' });
  }

  if (!mqttClient.connected) {
    return res.status(503).json({ error: 'Backend chưa kết nối được MQTT Broker' });
  }

  const normalizedParam = dispatchRpc(method, params, 'WEB');
  broadcastTwinUpdate();
  return res.json({ status: 'success', method, params: normalizedParam });
});

// API REST: Lấy toàn bộ trạng thái hiện tại của Digital Twin
app.get('/api/state', requireAuth, (req, res) => {
  res.json(twinState);
});

// API REST: Kiểm tra sức khỏe hệ thống (Công khai để App/Web kiểm tra kết nối Server)
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    mqtt_connected: twinState.mqtt_connected,
    device_online: twinState.device_online,
    mode: twinState.automation.mode,
    broker: MQTT_BROKER_URL,
    topic_prefix: TOPIC_PREFIX
  });
});

// API REST (Giai đoạn 2): Truy vấn lịch sử cảm biến cho biểu đồ
app.get('/api/history/telemetry', requireAuth, (req, res) => {
  const range = String(req.query.range || '1h');
  const limit = Math.min(Math.max(parseInt(req.query.limit || '90', 10) || 90, 10), 500);

  const now = Date.now();
  const rangeMsMap = {
    '15m': 15 * 60 * 1000,
    '1h': 60 * 60 * 1000,
    '6h': 6 * 60 * 60 * 1000,
    '24h': 24 * 60 * 60 * 1000
  };
  const sinceMs = range === 'all' ? 0 : now - (rangeMsMap[range] || rangeMsMap['1h']);

  const items = db.getTelemetryHistory(sinceMs, limit);
  const summary = db.getTelemetrySummary(sinceMs);
  res.json({ range, items, summary });
});

// API REST (Giai đoạn 2): Truy vấn nhật ký sai lệch phần cứng (Mismatch)
app.get('/api/history/mismatches', requireAuth, (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit || '50', 10) || 50, 5), 200);
  const data = db.getMismatchLogs(limit);
  res.json({
    ...data,
    activeMismatch: twinState.mismatch
  });
});

// API REST (Giai đoạn 2): Xóa toàn bộ dữ liệu lịch sử test (Chỉ Admin)
app.delete('/api/history', requireAuth, requireAdmin, (req, res) => {
  db.clearAllHistory();
  loggedMismatch = { detected: false, zone: null };
  twinState.automation.last_action = null;
  broadcastTwinUpdate();
  res.json({ status: 'cleared' });
});

// API REST (Giai đoạn 3): Lấy cấu hình Rule Engine và nhật ký tự động hóa
app.get('/api/rules', requireAuth, (req, res) => {
  res.json({
    settings: twinState.automation,
    logs: db.getAutomationLogs(25)
  });
});

// API REST (Giai đoạn 3): Cập nhật chế độ AUTO/MANUAL và ngưỡng Rule Engine (Chỉ Admin)
app.put('/api/rules', requireAuth, requireAdmin, (req, res) => {
  const current = twinState.automation;
  const payload = req.body || {};

  const fanTemp = Number(payload.fan_temp_threshold ?? current.fan_temp_threshold);
  const fireTemp = Number(payload.fire_temp_threshold ?? current.fire_temp_threshold);
  const lightPct = Number(payload.light_threshold ?? current.light_threshold);
  const fanLvl = Number(payload.auto_fan_level ?? current.auto_fan_level);

  if (Number.isNaN(fanTemp) || Number.isNaN(fireTemp) || Number.isNaN(lightPct)) {
    return res.status(400).json({ error: 'Giá trị ngưỡng phải là số hợp lệ' });
  }
  if (fireTemp <= fanTemp) {
    return res.status(400).json({ error: 'Ngưỡng báo cháy phải lớn hơn ngưỡng bật quạt mát' });
  }

  const saved = db.saveAutomationSettings({
    mode: payload.mode !== undefined ? payload.mode : current.mode,
    fan_temp_threshold: fanTemp,
    auto_fan_level: fanLvl,
    fire_temp_threshold: fireTemp,
    light_threshold: lightPct,
    enable_fan_rule: payload.enable_fan_rule !== undefined ? payload.enable_fan_rule : current.enable_fan_rule,
    enable_fire_rule: payload.enable_fire_rule !== undefined ? payload.enable_fire_rule : current.enable_fire_rule,
    enable_light_rule: payload.enable_light_rule !== undefined ? payload.enable_light_rule : current.enable_light_rule
  });

  twinState.automation = {
    ...twinState.automation,
    ...saved
  };

  evaluateAutomationRules('CONFIG_UPDATE');
  broadcastTwinUpdate();

  return res.json({
    status: 'updated',
    settings: twinState.automation,
    logs: db.getAutomationLogs(25)
  });
});

// Quản lý kết nối WebSocket (có kiểm tra JWT token)
wss.on('connection', (ws, req) => {
  try {
    const reqUrl = new URL(req.url || '/', 'http://localhost');
    const token = reqUrl.searchParams.get('token');
    if (!token) {
      ws.close(4001, 'Unauthorized');
      return;
    }
    jwt.verify(token, JWT_SECRET);
    ws.send(JSON.stringify(twinState));
  } catch (err) {
    ws.close(4001, 'Unauthorized');
  }
});

server.listen(PORT, () => {
  console.log(`[Backend] Dịch vụ Digital Twin đang lắng nghe trên cổng ${PORT}`);
  console.log(`[Backend] MQTT Broker: ${MQTT_BROKER_URL} | Prefix: ${TOPIC_PREFIX}`);
});
