#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <DHT.h>

// =========================================================================
// 1. CẤU HÌNH WIFI & MQTT BROKER (KHÔNG CẦN IP LAN TĨNH)
// =========================================================================
const char* WIFI_SSID = "Manh Cuong";            // Tên Wi-Fi 2.4GHz của bạn
const char* WIFI_PASS = "00001111";        // Mật khẩu Wi-Fi

// Mặc định dùng Broker công cộng HiveMQ (hoạt động mọi mạng Wi-Fi / 4G không cần đổi IP).
// Nếu chạy offline hoàn toàn với Mosquitto trong Docker, đổi thành IP LAN máy tính chạy Docker.
const char* MQTT_BROKER = "broker.hivemq.com";
const int   MQTT_PORT   = 1883;

// Namespace Topic đồng bộ 100% với biến MQTT_TOPIC_PREFIX trong docker-compose.yml
const char* TOPIC_TELEMETRY = "smarthome/dt_10_1/telemetry";
const char* TOPIC_RPC       = "smarthome/dt_10_1/rpc";
const char* TOPIC_STATUS    = "smarthome/dt_10_1/status";

// =========================================================================
// 2. ĐỊNH NGHĨA CHÂN GPIO THIẾT BỊ VẬT LÝ (GIỮ NGUYÊN 100%)
// =========================================================================
#define PIN_LED_LIVING   19   // Đèn LED Phòng khách
#define PIN_LED_BED      18   // Đèn LED Phòng ngủ
#define PIN_LED_KIT       5   // Đèn LED Bếp
#define PIN_LED_BAL      17   // Đèn LED Ban công
#define PIN_FAN_PWM      16   // Quạt 4010 qua MOSFET D4184 (PWM)
#define PIN_BUZZER_ALARM 23   // Còi chíp Active Buzzer báo cháy
#define PIN_DHT          15   // Cảm biến nhiệt ẩm DHT11
#define PIN_LDR          34   // Cảm biến quang trở LDR (Analog 0-4095)

// 4 Công tắc cơ vật lý tại 4 phòng
#define PIN_BTN_LIVING    4   // Công tắc Phòng khách
#define PIN_BTN_BED      21   // Công tắc Phòng ngủ
#define PIN_BTN_KIT      22   // Công tắc Bếp
#define PIN_BTN_BAL      27   // Công tắc Ban công

// =========================================================================
// 3. CẤU HÌNH PWM QUẠT BRUSHLESS 4010 (CHỐNG KÊU RÍT)
// =========================================================================
#define PWM_CHANNEL       0
#define PWM_FREQ         30   // Tần số 30 Hz để chip quạt Brushless không bị nghẽn
#define PWM_RESOLUTION    8   // Độ phân giải 8-bit (0 - 255)

// Khởi tạo cảm biến DHT11
#define DHTTYPE DHT11
DHT dht(PIN_DHT, DHTTYPE);

// MQTT Client
WiFiClient espClient;
PubSubClient client(espClient);

// Biến trạng thái Actuator & Timer
unsigned long lastSend = 0;
bool st_living = false;
bool st_bed    = false;
bool st_kit    = false;
bool st_bal    = false;
int  fan_speed = 0;           // Cấp độ gió: 0 (Tắt), 1 (Êm), 2 (Vừa), 3 (Turbo)
bool st_alarm  = false;

// =========================================================================
// 4. HÀM ĐIỀU KHIỂN TỐC ĐỘ QUẠT (KICK-START CHỐNG KẸT)
// =========================================================================
void setFanSpeed(int level) {
  if (level < 0) level = 0;
  if (level > 3) level = 3;
  fan_speed = level;

  if (fan_speed == 0) {
    #if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
      ledcWrite(PIN_FAN_PWM, 0);
    #else
      ledcWrite(PWM_CHANNEL, 0);
    #endif
    Serial.println(">> [QUẠT 4010] Đã TẮT (0%)");
    return;
  }

  // Kick-start 150ms để quạt thắng ma sát tĩnh ban đầu
  #if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
    ledcWrite(PIN_FAN_PWM, 255);
    delay(150);
  #else
    ledcWrite(PWM_CHANNEL, 255);
    delay(150);
  #endif

  int dutyCycle = 0;
  switch (fan_speed) {
    case 1: dutyCycle = 150; break; // Mức 1: Êm dịu (~60% PWM)
    case 2: dutyCycle = 200; break; // Mức 2: Tiêu chuẩn (~80% PWM)
    case 3: dutyCycle = 255; break; // Mức 3: Turbo cực đại (100% PWM)
  }

  #if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
    ledcWrite(PIN_FAN_PWM, dutyCycle);
  #else
    ledcWrite(PWM_CHANNEL, dutyCycle);
  #endif

  Serial.printf(">> [QUẠT 4010] Cấp độ: %d | PWM Duty: %d/255\n", fan_speed, dutyCycle);
}

// =========================================================================
// 5. GỬI TELEMETRY QUA MQTT BROKER ĐẾN BACKEND DIGITAL TWIN
// =========================================================================
void sendReadBackState() {
  float temp = dht.readTemperature();
  float hum  = dht.readHumidity();
  if (isnan(temp)) temp = 27.8;
  if (isnan(hum))  hum  = 66.0;

  int rawLdr = analogRead(PIN_LDR);
  int lightPercent = map(rawLdr, 0, 4095, 100, 0);
  if (lightPercent < 0) lightPercent = 0;
  if (lightPercent > 100) lightPercent = 100;

  int rssi = (WiFi.status() == WL_CONNECTED) ? WiFi.RSSI() : -100;

  StaticJsonDocument<400> doc;
  doc["light_living"]  = digitalRead(PIN_LED_LIVING) == HIGH ? 1 : 0;
  doc["light_bed"]     = digitalRead(PIN_LED_BED)    == HIGH ? 1 : 0;
  doc["light_kitchen"] = digitalRead(PIN_LED_KIT)    == HIGH ? 1 : 0;
  doc["light_balcony"] = digitalRead(PIN_LED_BAL)    == HIGH ? 1 : 0;
  doc["fan_kitchen"]   = (fan_speed > 0) ? 1 : 0;
  doc["fan_speed"]     = fan_speed;
  doc["fire_alarm"]    = digitalRead(PIN_BUZZER_ALARM) == HIGH ? 1 : 0;
  doc["temperature"]   = round(temp * 10.0) / 10.0;
  doc["humidity"]      = round(hum * 10.0) / 10.0;
  doc["light_level"]   = lightPercent;
  doc["rssi"]          = rssi;

  char buffer[450];
  size_t len = serializeJson(doc, buffer);

  if (client.connected()) {
    bool ok = client.publish(TOPIC_TELEMETRY, (const uint8_t*)buffer, len, false);
    Serial.printf(">> [MQTT Telemetry -> %s] (%s): %s\n",
                  TOPIC_TELEMETRY, ok ? "OK" : "FAIL", buffer);
  } else {
    Serial.println(">> [MQTT Telemetry] Bỏ qua vì chưa kết nối Broker.");
  }
}

// =========================================================================
// 6. XỬ LÝ LỆNH ĐIỀU KHIỂN RPC TỪ BACKEND QUA MQTT
// =========================================================================
void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  if (String(topic) != TOPIC_RPC) {
    return;
  }

  StaticJsonDocument<256> doc;
  DeserializationError err = deserializeJson(doc, payload, length);
  if (err) {
    Serial.printf("<< [MQTT RPC] Lỗi parse JSON: %s\n", err.c_str());
    return;
  }

  String method = doc["method"] | "";
  bool boolVal = false;
  if (doc["params"].is<bool>()) {
    boolVal = doc["params"].as<bool>();
  } else {
    boolVal = doc["params"].as<int>() != 0;
  }

  Serial.printf("<< [MQTT RPC]: method=%s | boolVal=%d\n", method.c_str(), boolVal ? 1 : 0);

  if (method == "setLiving") {
    st_living = boolVal;
    digitalWrite(PIN_LED_LIVING, st_living ? HIGH : LOW);
  } else if (method == "setBed") {
    st_bed = boolVal;
    digitalWrite(PIN_LED_BED, st_bed ? HIGH : LOW);
  } else if (method == "setKitchen") {
    st_kit = boolVal;
    digitalWrite(PIN_LED_KIT, st_kit ? HIGH : LOW);
  } else if (method == "setBalcony") {
    st_bal = boolVal;
    digitalWrite(PIN_LED_BAL, st_bal ? HIGH : LOW);
  } else if (method == "setFan" || method == "setFanSpeed") {
    if (doc["params"].is<bool>()) {
      setFanSpeed(doc["params"].as<bool>() ? 3 : 0);
    } else {
      setFanSpeed(doc["params"].as<int>());
    }
  } else if (method == "setAlarm") {
    st_alarm = boolVal;
    digitalWrite(PIN_BUZZER_ALARM, st_alarm ? HIGH : LOW);
  } else {
    Serial.printf("<< [MQTT RPC] Bỏ qua method không hỗ trợ: %s\n", method.c_str());
    return;
  }

  // Phản hồi trạng thái thực tế ngay lập tức lên Broker để Backend đối soát
  sendReadBackState();
}

// =========================================================================
// 7. QUÉT 4 CÔNG TẮC CƠ VẬT LÝ TẠI 4 PHÒNG (DEBOUNCE 40MS)
// =========================================================================
void checkPhysicalButtons() {
  static int lastLiving = HIGH;
  static int lastBed    = HIGH;
  static int lastKit    = HIGH;
  static int lastBal    = HIGH;

  int bLiving = digitalRead(PIN_BTN_LIVING);
  int bBed    = digitalRead(PIN_BTN_BED);
  int bKit    = digitalRead(PIN_BTN_KIT);
  int bBal    = digitalRead(PIN_BTN_BAL);

  bool changed = false;

  // 1. Công tắc Phòng khách (GPIO 4)
  if (bLiving == LOW && lastLiving == HIGH) {
    delay(40);
    if (digitalRead(PIN_BTN_LIVING) == LOW) {
      st_living = !st_living;
      digitalWrite(PIN_LED_LIVING, st_living ? HIGH : LOW);
      Serial.printf(">> [NÚT NHẤN VẬT LÝ] GPIO 4 (Phòng khách) -> %s\n", st_living ? "BẬT" : "TẮT");
      changed = true;
    }
  }
  lastLiving = bLiving;

  // 2. Công tắc Phòng ngủ (GPIO 21)
  if (bBed == LOW && lastBed == HIGH) {
    delay(40);
    if (digitalRead(PIN_BTN_BED) == LOW) {
      st_bed = !st_bed;
      digitalWrite(PIN_LED_BED, st_bed ? HIGH : LOW);
      Serial.printf(">> [NÚT NHẤN VẬT LÝ] GPIO 21 (Phòng ngủ) -> %s\n", st_bed ? "BẬT" : "TẮT");
      changed = true;
    }
  }
  lastBed = bBed;

  // 3. Công tắc Bếp (GPIO 22)
  if (bKit == LOW && lastKit == HIGH) {
    delay(40);
    if (digitalRead(PIN_BTN_KIT) == LOW) {
      st_kit = !st_kit;
      digitalWrite(PIN_LED_KIT, st_kit ? HIGH : LOW);
      Serial.printf(">> [NÚT NHẤN VẬT LÝ] GPIO 22 (Bếp) -> %s\n", st_kit ? "BẬT" : "TẮT");
      changed = true;
    }
  }
  lastKit = bKit;

  // 4. Công tắc Ban công (GPIO 27)
  if (bBal == LOW && lastBal == HIGH) {
    delay(40);
    if (digitalRead(PIN_BTN_BAL) == LOW) {
      st_bal = !st_bal;
      digitalWrite(PIN_LED_BAL, st_bal ? HIGH : LOW);
      Serial.printf(">> [NÚT NHẤN VẬT LÝ] GPIO 27 (Ban công) -> %s\n", st_bal ? "BẬT" : "TẮT");
      changed = true;
    }
  }
  lastBal = bBal;

  if (changed) {
    sendReadBackState();
  }
}

// =========================================================================
// 8. KẾT NỐI VÀ TÁI KẾT NỐI MQTT BROKER (CÓ LAST WILL & TESTAMENT)
// =========================================================================
void reconnectMqtt() {
  if (WiFi.status() != WL_CONNECTED || client.connected()) {
    return;
  }

  String clientId = "ESP32_Twin_10_1_" + String((uint32_t)ESP.getEfuseMac(), HEX);
  Serial.printf("[MQTT] Đang kết nối %s:%d (ClientId: %s)...",
                MQTT_BROKER, MQTT_PORT, clientId.c_str());

  // Cấu hình Last Will: nếu ESP32 mất điện/mất mạng đột ngột, Broker tự gửi "offline"
  bool connected = client.connect(
    clientId.c_str(),
    NULL,
    NULL,
    TOPIC_STATUS,
    1,
    true,
    "offline"
  );

  if (connected) {
    Serial.println(" THÀNH CÔNG!");
    client.publish(TOPIC_STATUS, "online", true);
    client.subscribe(TOPIC_RPC, 1);
    Serial.printf("[MQTT] Đã subscribe lệnh RPC tại: %s\n", TOPIC_RPC);
    sendReadBackState();
  } else {
    Serial.printf(" THẤT BẠI (rc=%d). Thử lại sau 5 giây...\n", client.state());
  }
}

// =========================================================================
// 9. SETUP KHỞI ĐỘNG HỆ THỐNG
// =========================================================================
void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n==============================================");
  Serial.println("   SMART HOME DIGITAL TWIN - MQTT EDITION     ");
  Serial.println("==============================================");

  dht.begin();

  // Cấu hình chân Đèn & Còi
  pinMode(PIN_LED_LIVING,   OUTPUT);
  pinMode(PIN_LED_BED,      OUTPUT);
  pinMode(PIN_LED_KIT,      OUTPUT);
  pinMode(PIN_LED_BAL,      OUTPUT);
  pinMode(PIN_BUZZER_ALARM, OUTPUT);

  // HARDWARE POWER-ON SELF-TEST (Kiểm tra 4 LED)
  Serial.println(">> [HARDWARE TEST] Bật sáng 4 LED 600ms để kiểm tra phần cứng...");
  digitalWrite(PIN_LED_LIVING, HIGH);
  digitalWrite(PIN_LED_BED,    HIGH);
  digitalWrite(PIN_LED_KIT,    HIGH);
  digitalWrite(PIN_LED_BAL,    HIGH);
  delay(600);
  digitalWrite(PIN_LED_LIVING, LOW);
  digitalWrite(PIN_LED_BED,    LOW);
  digitalWrite(PIN_LED_KIT,    LOW);
  digitalWrite(PIN_LED_BAL,    LOW);
  digitalWrite(PIN_BUZZER_ALARM, LOW);

  // 4 Công tắc cơ kích hoạt trở kéo lên nội (INPUT_PULLUP)
  pinMode(PIN_BTN_LIVING, INPUT_PULLUP);
  pinMode(PIN_BTN_BED,    INPUT_PULLUP);
  pinMode(PIN_BTN_KIT,    INPUT_PULLUP);
  pinMode(PIN_BTN_BAL,    INPUT_PULLUP);

  // Khởi tạo PWM điều khiển Quạt Brushless 4010
  #if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
    ledcAttach(PIN_FAN_PWM, PWM_FREQ, PWM_RESOLUTION);
  #else
    ledcSetup(PWM_CHANNEL, PWM_FREQ, PWM_RESOLUTION);
    ledcAttachPin(PIN_FAN_PWM, PWM_CHANNEL);
  #endif
  setFanSpeed(0);

  // Kết nối Wi-Fi
  Serial.printf("\n[WIFI] Đang kết nối WiFi: '%s'", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  int retryCount = 0;
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
    retryCount++;
    if (retryCount % 24 == 0) {
      Serial.println("\n[!] Cảnh báo: Chưa vào được Wi-Fi 2.4GHz. Đang thử tiếp...");
    }
  }
  Serial.println("\n>> WiFi đã kết nối thành công!");
  Serial.print(">> [ESP32 IP]: ");
  Serial.println(WiFi.localIP());

  // Cấu hình MQTT Broker (tăng buffer lên 512 byte để không bị cắt gói Telemetry)
  client.setServer(MQTT_BROKER, MQTT_PORT);
  client.setCallback(onMqttMessage);
  client.setBufferSize(512);
  client.setKeepAlive(15);

  reconnectMqtt();
}

// =========================================================================
// 10. VÒNG LẶP CHÍNH (LOOP)
// =========================================================================
void loop() {
  // 1. Giữ kết nối Wi-Fi ổn định (tự nối lại nếu rớt mạng)
  if (WiFi.status() != WL_CONNECTED) {
    static unsigned long lastWifiRetry = 0;
    if (millis() - lastWifiRetry > 10000) {
      lastWifiRetry = millis();
      Serial.println("[WIFI] Mất kết nối, đang thử kết nối lại...");
      WiFi.reconnect();
    }
  } else {
    // 2. Duy trì kết nối MQTT
    if (!client.connected()) {
      static unsigned long lastMqttRetry = 0;
      if (millis() - lastMqttRetry > 5000) {
        lastMqttRetry = millis();
        reconnectMqtt();
      }
    } else {
      client.loop();
    }
  }

  // 3. Luôn quét 4 công tắc cơ trên mạch (hoạt động kể cả khi mất mạng tạm thời)
  checkPhysicalButtons();

  // 4. Định kỳ gửi Telemetry mỗi 5 giây
  unsigned long now = millis();
  if (now - lastSend > 5000) {
    lastSend = now;
    sendReadBackState();
  }
}
