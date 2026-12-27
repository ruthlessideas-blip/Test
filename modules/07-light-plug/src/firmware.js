import { INPUTS, MAX_STROBE_HZ, PATTERNS, SNAP_AT } from './engine.js';

export const SERVICE = '7d5f0001-3a1c-4b7e-9c55-0f2a6c1e9b10';
export const CONTROL = '7d5f0002-3a1c-4b7e-9c55-0f2a6c1e9b10';
// BLE messages, first byte is the kind:
//   1, pattern, bpm, brightness(0-255)     scene
//   2, bass, mid, high (0-255)             live beat levels from the browser
//   3, index, snap(0/1), band(0-2)         one plug's settings

export const plugio = () => `[platformio]
default_envs = leader, follower

[env]
platform = espressif32@6.9.0
board = esp32dev
framework = arduino
monitor_speed = 115200

[env:leader]
build_src_filter = +<leader/>
build_flags = -I include
lib_deps = h2zero/NimBLE-Arduino@^1.4.3
board_build.partitions = huge_app.csv

[env:follower]
build_src_filter = +<follower/>
build_flags = -I include
`;

export const common = () => `// Shared by leader and follower.
#pragma once
#include <Arduino.h>
#include <WiFi.h>
#include <esp_now.h>
#include <esp_wifi.h>
#include <Preferences.h>

// ---- Wiring (ESP32 dev board). Mains side MUST be opto-isolated from these pins.
#define PIN_ZERO_CROSS 27   // from an isolated zero-cross detector, rising edge at each crossing
#define PIN_GATE       26   // to an isolated MOSFET gate driver, HIGH = conducting
#define PIN_PAIR        0   // BOOT button, hold to pair

#define PLUGS 8
#define CHANNEL 1
#define MAGIC 0x4C50        // "LP"

enum Kind : uint8_t { FRAME = 1, PAIR = 2 };
struct __attribute__((packed)) Packet {
  uint16_t magic; uint8_t kind; uint8_t snapMask; uint32_t seq; uint8_t level[PLUGS];
};

static const uint8_t ALL_PEERS[6] = {255, 255, 255, 255, 255, 255};

// ---- Trailing-edge dimmer. The gate opens at the zero crossing and closes part way
// through the half cycle. If crossings stop arriving the gate is forced off.
static volatile uint32_t onMicros = 0;      // 0 = off, >= halfCycle = fully on
static volatile uint32_t lastCross = 0;
static volatile uint32_t halfCycle = 8333;  // 60 Hz mains, measured live below
static hw_timer_t *cutTimer = nullptr;

static void IRAM_ATTR onCut() { digitalWrite(PIN_GATE, LOW); }

static void IRAM_ATTR onZeroCross() {
  uint32_t now = micros(), gap = now - lastCross;
  if (gap < 6000) return;                    // ringing or noise on the detector
  if (gap < 12000) halfCycle = gap;
  lastCross = now;
  uint32_t on = onMicros;
  if (on == 0) { digitalWrite(PIN_GATE, LOW); return; }
  digitalWrite(PIN_GATE, HIGH);
  if (on >= halfCycle - 300) return;         // fully on, no cut this half cycle
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  timerWrite(cutTimer, 0); timerAlarm(cutTimer, on, false, 0);
#else
  timerWrite(cutTimer, 0); timerAlarmWrite(cutTimer, on, false); timerAlarmEnable(cutTimer);
#endif
}

static void dimmerBegin() {
  pinMode(PIN_GATE, OUTPUT); digitalWrite(PIN_GATE, LOW);
  pinMode(PIN_ZERO_CROSS, INPUT); pinMode(PIN_PAIR, INPUT_PULLUP);
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  cutTimer = timerBegin(1000000); timerAttachInterrupt(cutTimer, &onCut);
#else
  cutTimer = timerBegin(0, 80, true); timerAttachInterrupt(cutTimer, &onCut, true);
#endif
  attachInterrupt(digitalPinToInterrupt(PIN_ZERO_CROSS), onZeroCross, RISING);
}

// level 0-255. Snap plugs never dim: they are full on or off, changed at a zero crossing.
static void setLevel(uint8_t level, bool snap) {
  if (snap) { onMicros = level >= ${Math.round(SNAP_AT * 255)} ? 20000 : 0; return; }
  if (level < 6) { onMicros = 0; return; }
  if (level > 249) { onMicros = 20000; return; }
  onMicros = 1200 + (uint32_t)((halfCycle - 1800) * (level / 255.0f));
}

static void dimmerWatchdog() {
  if (micros() - lastCross > 100000) { onMicros = 0; digitalWrite(PIN_GATE, LOW); }
}

static bool radioBegin() {
  WiFi.mode(WIFI_STA);
  esp_wifi_set_channel(CHANNEL, WIFI_SECOND_CHAN_NONE);
  return esp_now_init() == ESP_OK;
}
`;

// Plain C++ with no Arduino in it, so the test suite can compile and run it.
export const artnet = () => `// Reads Art-Net lighting data and keeps flashes at a safe rate.
#pragma once
#include <stdint.h>
#include <string.h>

// Copies \`count\` channels from DMX address \`first\` (1-512). Returns false if the packet is not usable.
static bool readArtNet(const uint8_t *b, int len, uint16_t universe, uint16_t first, uint8_t *out, uint8_t count) {
  if (len < 18 || memcmp(b, "Art-Net\\0", 8) != 0) return false;
  if (b[8] != 0x00 || b[9] != 0x50) return false;                       // ArtDmx only
  if ((uint16_t)(b[14] | (b[15] << 8)) != universe) return false;
  int size = (b[16] << 8) | b[17];
  if (size > 512 || size > len - 18 || first < 1 || first - 1 + count > size) return false;
  memcpy(out, b + 18 + first - 1, count);
  return true;
}

// Allows each plug at most ${MAX_STROBE_HZ} dark-to-bright flashes a second. Extra ones stay dark.
struct FlashCap {
  uint32_t last = 0; bool bright = false, started = false;
  uint8_t limit(uint8_t v, uint32_t now) {
    if (v < 96) { bright = false; return v; }
    if (!bright) {
      if (started && now - last < ${Math.ceil(1000 / MAX_STROBE_HZ)}) return 0;
      bright = started = true; last = now;
    }
    return v;
  }
};
`;

export const leader = (scene, plugs, password) => `// Light Plug LEADER. Generated by the Light Plug app.
// Phone -> BLE -> this plug -> ESP-NOW -> followers.
#include "light_plug.h"
#include <NimBLEDevice.h>
#include <driver/i2s.h>
#include <math.h>

#define AUDIO_IN ${INPUTS.indexOf(scene.input)}         // 0 none, 1 INMP441 microphone, 2 line-in from a mixer
#define PIN_I2S_SCK 14      // microphone
#define PIN_I2S_WS  15
#define PIN_I2S_SD  32
// Line-in goes to GPIO 34 through a 1 uF capacitor, biased to 1.65 V by two 10k resistors
// (3.3 V to pin, pin to ground), with 10k in series. Never above 3.3 V, never straight from the mixer.
#define LINE_CHANNEL ADC1_CHANNEL_6

#define ART_NET ${scene.artnet ? 1 : 0}           // 1 = the leader makes its own Wi-Fi and listens for lighting software
#if ART_NET
#include <WiFiUdp.h>
#include "art_net.h"
#define ART_SSID "Light Plug"
#define ART_PASS "${password}"
#define ART_UNIVERSE 0
#define ART_FIRST 1         // plug 1 is this DMX channel, plug 8 is seven later
static WiFiUDP udp;
static uint8_t dmx[PLUGS] = {0};
static FlashCap flash[PLUGS];
static uint32_t dmxAt = 0;
static bool dmxSeen = false;
static void artNetBegin() {
  WiFi.mode(WIFI_AP_STA);
  // Same channel as ESP-NOW. The radio can only be on one.
  WiFi.softAP(ART_SSID, ART_PASS, CHANNEL);
  udp.begin(6454);
}
static bool artNetLive() {
  static uint8_t buf[530];
  while (udp.parsePacket() > 0) {
    int len = udp.read(buf, sizeof buf);
    if (readArtNet(buf, len, ART_UNIVERSE, ART_FIRST, dmx, PLUGS)) { dmxAt = millis(); dmxSeen = true; }
  }
  return dmxSeen && millis() - dmxAt < 1500;  // back to the app's pattern when the software stops
}
#endif

enum Pattern : uint8_t { ${PATTERNS.map(p => p.toUpperCase()).join(', ')} };
static volatile uint8_t pattern = ${PATTERNS.indexOf(scene.pattern)}, bpm = ${scene.bpm}, brightness = ${Math.round(scene.brightness * 255)};
static volatile uint8_t snapMask = 0x${plugs.reduce((m, p, i) => m | (p.snap ? 1 << i : 0), 0).toString(16).padStart(2, '0')};
static volatile uint8_t bandOf[PLUGS] = {${plugs.map(p => p.band).join(', ')}};
static volatile float bands[3] = {0, 0, 0};
static volatile uint32_t phoneBeatAt = 0;    // browser levels win while they are arriving

static float frac(float x) { return x - floorf(x); }
static float hash01(uint32_t a, uint32_t b) {
  uint32_t h = ((a + 1) * 73856093u) ^ ((b + 1) * 19349663u);
  h = (h ^ (h >> 13)) * 1274126177u;
  return (h >> 24) / 255.0f;
}
static float levelFor(uint8_t i, float t) {
  float beats = t * bpm / 60.0f;
  switch (pattern) {
    case STEADY: return 1;
    case CHASE: { float d = frac((beats - i) / PLUGS) * PLUGS; return d < 1 ? 1 : fmaxf(0, 1 - (d - 1) * 0.7f); }
    case WAVE: return 0.5f + 0.5f * sinf(2 * PI * (beats / 4 - (float)i / PLUGS));
    case FADE: return 0.5f - 0.5f * cosf(2 * PI * beats / 8);
    case TWINKLE: { uint32_t s = (uint32_t)(beats * 2); float f = frac(beats * 2); return hash01(i, s) * (1 - f) + hash01(i, s + 1) * f; }
    case STROBE: return frac(t * fminf(${MAX_STROBE_HZ}.0f, bpm / 60.0f)) < 0.25f ? 1 : 0;
    case MUSIC: return bands[bandOf[i]];
  }
  return 0;
}

// ---- BLE control
class Control : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic *c) override {
    std::string v = c->getValue();
    if (v.size() < 4) return;
    const uint8_t *b = (const uint8_t *)v.data();
    if (b[0] == 1 && b[1] < ${PATTERNS.length} && b[2] >= 40 && b[2] <= 180) { pattern = b[1]; bpm = b[2]; brightness = b[3]; }
    if (b[0] == 2) { for (int k = 0; k < 3; k++) bands[k] = b[1 + k] / 255.0f; phoneBeatAt = millis(); }
    if (b[0] == 3 && b[1] < PLUGS && b[3] < 3) {
      if (b[2]) snapMask |= 1 << b[1]; else snapMask &= ~(1 << b[1]);
      bandOf[b[1]] = b[3];
    }
  }
};
static void bleBegin() {
  NimBLEDevice::init("Light Plug");
  NimBLEServer *s = NimBLEDevice::createServer();
  s->advertiseOnDisconnect(true);
  NimBLEService *svc = s->createService("${SERVICE}");
  svc->createCharacteristic("${CONTROL}", NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_NR)->setCallbacks(new Control());
  svc->start();
  NimBLEAdvertising *a = NimBLEDevice::getAdvertising();
  a->addServiceUUID("${SERVICE}");
  a->start();
}

// ---- Sound: 256 samples at 48 kHz (5.3 ms), radix-2 FFT, three bands
#if AUDIO_IN
#define N 256
static float re[N], im[N];
static void fft() {
  for (int i = 1, j = 0; i < N; i++) {
    int bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { float t = re[i]; re[i] = re[j]; re[j] = t; }
  }
  for (int len = 2; len <= N; len <<= 1) {
    float a = -2 * PI / len, wr = cosf(a), wi = sinf(a);
    for (int i = 0; i < N; i += len) {
      float cr = 1, ci = 0;
      for (int k = 0; k < len / 2; k++) {
        int p = i + k, q = p + len / 2;
        float xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
        float n = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = n;
      }
    }
  }
}
static void soundTask(void *) {
  i2s_config_t cfg = {};
  cfg.sample_rate = 48000; cfg.channel_format = I2S_CHANNEL_FMT_ONLY_LEFT; cfg.communication_format = I2S_COMM_FORMAT_STAND_I2S;
  cfg.dma_buf_count = 4; cfg.dma_buf_len = N;
#if AUDIO_IN == 2
  cfg.mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX | I2S_MODE_ADC_BUILT_IN);
  cfg.bits_per_sample = I2S_BITS_PER_SAMPLE_16BIT;
  adc1_config_width(ADC_WIDTH_BIT_12); adc1_config_channel_atten(LINE_CHANNEL, ADC_ATTEN_DB_11);
  if (i2s_driver_install(I2S_NUM_0, &cfg, 0, nullptr) != ESP_OK || i2s_set_adc_mode(ADC_UNIT_1, LINE_CHANNEL) != ESP_OK || i2s_adc_enable(I2S_NUM_0) != ESP_OK) vTaskDelete(nullptr);
  static uint16_t raw[N];
#define SAMPLE(i) (((raw[(i) ^ 1] & 0x0FFF) - 2048) / 2048.0f)   // samples arrive in swapped pairs
#else
  cfg.mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX);
  cfg.bits_per_sample = I2S_BITS_PER_SAMPLE_32BIT;
  i2s_pin_config_t pins = {};
  pins.mck_io_num = I2S_PIN_NO_CHANGE; pins.bck_io_num = PIN_I2S_SCK; pins.ws_io_num = PIN_I2S_WS;
  pins.data_out_num = I2S_PIN_NO_CHANGE; pins.data_in_num = PIN_I2S_SD;
  if (i2s_driver_install(I2S_NUM_0, &cfg, 0, nullptr) != ESP_OK || i2s_set_pin(I2S_NUM_0, &pins) != ESP_OK) vTaskDelete(nullptr);
  static int32_t raw[N];
#define SAMPLE(i) (raw[i] / 2147483648.0f)
#endif
  static const int edge[4] = {1, 2, 11, 64};   // 187 Hz per bin
  float peak[3] = {0.001f, 0.001f, 0.001f};
  for (;;) {
    size_t got = 0;
    i2s_read(I2S_NUM_0, raw, sizeof raw, &got, portMAX_DELAY);
    if (got < sizeof raw || millis() - phoneBeatAt < 500) continue;
    float mean = 0;
    for (int i = 0; i < N; i++) mean += SAMPLE(i) / N;
    for (int i = 0; i < N; i++) { re[i] = (SAMPLE(i) - mean) * (0.5f - 0.5f * cosf(2 * PI * i / (N - 1))); im[i] = 0; }
    fft();
    for (int k = 0; k < 3; k++) {
      float e = 0;
      for (int b = edge[k]; b < edge[k + 1]; b++) e += sqrtf(re[b] * re[b] + im[b] * im[b]);
      e /= edge[k + 1] - edge[k];
      peak[k] = fmaxf(fmaxf(e, 0.001f), peak[k] * 0.9991f);
      float v = powf(e / peak[k], 2), held = bands[k] * 0.957f;
      bands[k] = v > held ? v : held;
    }
  }
}
#endif

void setup() {
  Serial.begin(115200);
  dimmerBegin();
  if (!radioBegin()) { Serial.println("ESP-NOW failed, restarting"); delay(1000); ESP.restart(); }
  esp_now_peer_info_t peer = {};
  memcpy(peer.peer_addr, ALL_PEERS, 6); peer.channel = CHANNEL;
  esp_now_add_peer(&peer);
#if ART_NET
  artNetBegin();
#endif
  bleBegin();
#if AUDIO_IN
  xTaskCreatePinnedToCore(soundTask, "sound", 4096, nullptr, 2, nullptr, 1);
#endif
  Serial.println("Leader ready. Hold BOOT to pair followers.");
}

void loop() {
  static uint32_t seq = 0, next = 0;
  dimmerWatchdog();
  uint32_t now = millis();
  if ((int32_t)(now - next) < 0) { delay(1); return; }
  next = now + 16;                             // about 60 frames a second
  float t = now / 1000.0f;
  Packet p = {MAGIC, (uint8_t)(digitalRead(PIN_PAIR) == LOW ? PAIR : FRAME), snapMask, seq++, {0}};
#if ART_NET
  bool live = artNetLive();
#endif
  for (uint8_t i = 0; i < PLUGS; i++) {
    bool snap = snapMask & (1 << i);
#if ART_NET
    if (live) { p.level[i] = flash[i].limit(dmx[i], now); continue; }
#endif
    float v = levelFor(i, t);
    p.level[i] = (uint8_t)(255 * constrain(snap ? v : v * brightness / 255.0f, 0.0f, 1.0f));
  }
  esp_now_send(ALL_PEERS, (uint8_t *)&p, sizeof p);
  setLevel(p.level[0], p.snapMask & 1);
}
`;

export const follower = () => `// Light Plug FOLLOWER. Generated by the Light Plug app.
// First use: open Serial Monitor at 115200 and send this plug's number, 2 to ${8}.
// Then hold BOOT on this plug and on the leader together to pair.
#include "light_plug.h"

static Preferences prefs;
static uint8_t leaderMac[6];
static bool paired = false;
static uint8_t plugIndex = 1;
static volatile uint8_t want = 0;
static volatile bool snap = true;             // until told otherwise, never dim
static volatile uint32_t lastFrame = 0;
static volatile bool savePairing = false;

static void handle(const uint8_t *mac, const uint8_t *data, int len) {
  if (len != sizeof(Packet)) return;
  Packet p; memcpy(&p, data, sizeof p);
  if (p.magic != MAGIC) return;
  if (p.kind == PAIR && digitalRead(PIN_PAIR) == LOW) { memcpy(leaderMac, mac, 6); paired = true; savePairing = true; }
  if (!paired || memcmp(mac, leaderMac, 6) != 0) return;
  want = p.level[plugIndex]; snap = p.snapMask & (1 << plugIndex);
  lastFrame = millis();
  setLevel(want, snap);
}
#if ESP_ARDUINO_VERSION_MAJOR >= 3
static void onReceive(const esp_now_recv_info_t *info, const uint8_t *data, int len) { handle(info->src_addr, data, len); }
#else
static void onReceive(const uint8_t *mac, const uint8_t *data, int len) { handle(mac, data, len); }
#endif

void setup() {
  Serial.begin(115200);
  dimmerBegin();
  prefs.begin("plug", false);
  plugIndex = prefs.getUChar("index", 1);
  paired = prefs.getBytes("leader", leaderMac, 6) == 6;
  if (!radioBegin()) { Serial.println("ESP-NOW failed, restarting"); delay(1000); ESP.restart(); }
  esp_now_register_recv_cb(onReceive);
  Serial.printf("Follower ready. Plug %u, %s.\\n", plugIndex + 1, paired ? "paired" : "not paired");
}

void loop() {
  dimmerWatchdog();
  if (millis() - lastFrame > 2000) setLevel(0, true);   // leader gone: go dark
  if (savePairing) { savePairing = false; prefs.putBytes("leader", leaderMac, 6); Serial.println("Paired."); }
  if (Serial.available()) {
    int n = Serial.parseInt();
    if (n >= 2 && n <= PLUGS) { plugIndex = n - 1; prefs.putUChar("index", plugIndex); Serial.printf("Now plug %d.\\n", n); }
  }
  delay(5);
}
`;

const readme = (scene, plugs, password) => `Light Plug firmware

Flash with PlatformIO:
  pio run -e leader   -t upload
  pio run -e follower -t upload

Arduino IDE: copy src/leader/leader.ino into its own "leader" folder with
include/light_plug.h and include/art_net.h beside it (same for follower). Install
NimBLE-Arduino 1.4.x and the ESP32 boards package 2.0.x. Version 3 is not supported.

Plug order
${plugs.map((p, i) => `  ${i + 1}. ${p.name} (${p.role}, ${p.snap ? 'snap only' : 'dimmable'})`).join('\n')}
${scene.input === 'line' ? `
Line-in
  Mixer record or booth out -> 10k resistor -> 1 uF capacitor -> GPIO 34.
  Bias GPIO 34 to 1.65 V with two 10k resistors, one to 3.3 V and one to ground.
  Keep it isolated from the mains side.
` : ''}${scene.artnet ? `
Art-Net
  Join the "Light Plug" Wi-Fi. Password: ${password}
  Send Art-Net to 192.168.4.1, universe 0. Channels 1 to 8 are plugs 1 to 8.
  Lighting software takes over while it is sending. The app takes over 1.5 seconds after it stops.
  Flashes are held to ${MAX_STROBE_HZ} a second per plug.
` : ''}
SAFETY
The output stage switches 120V AC. Test this code first with a low-voltage AC
transformer. The mains board needs isolation, a fuse, correct creepage and
clearance, and a sealed enclosure outdoors, checked by someone qualified.
`;

export const newPassword = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
export const files = (scene, plugs, password = newPassword()) => ({
  'light-plug/platformio.ini': plugio(),
  'light-plug/include/light_plug.h': common(),
  'light-plug/src/leader/leader.ino': leader(scene, plugs, password),
  'light-plug/include/art_net.h': artnet(),
  'light-plug/src/follower/follower.ino': follower(),
  // PlatformIO needs a .cpp when each sketch is in a subfolder.
  'light-plug/src/leader/main.cpp': '#include "leader.ino"\n',
  'light-plug/src/follower/main.cpp': '#include "follower.ino"\n',
  'light-plug/README.txt': readme(scene, plugs, password),
});
