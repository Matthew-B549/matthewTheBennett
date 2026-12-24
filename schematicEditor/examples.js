window.FZ = window.FZ || {};

(function (FZ) {
  // Breadboard origin is (224, 288), PITCH = 16
  // Col c (1-based) -> x = 224 + c*16
  // Row a..e -> y = 288 + (4..8)*16 = 352, 368, 384, 400, 416
  // Row f..j -> y = 288 + (11..15)*16 = 464, 480, 496, 512, 528
  // Top - rail: y = 304, Top + rail: y = 320
  // Bot + rail: y = 560, Bot - rail: y = 576
  const bbX = (col) => 224 + col * 16;
  const bbY = (rowIdx) => 288 + rowIdx * 16; // 1=top-, 2=top+, 4=a..8=e, 11=f..15=j, 17=bot+, 18=bot-

  FZ.CODE_TEMPLATES = {
    blink: `// Arduino LED Blink — Pin 13
const int LED_PIN = 13;

void setup() {
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Blink sketch initialized!");
}

void loop() {
  digitalWrite(LED_PIN, HIGH);
  Serial.println("LED ON");
  delay(600);

  digitalWrite(LED_PIN, LOW);
  Serial.println("LED OFF");
  delay(600);
}`,

    traffic: `// Arduino Traffic Light Controller
const int RED_PIN = 13;
const int YELLOW_PIN = 12;
const int GREEN_PIN = 11;

void setup() {
  pinMode(RED_PIN, OUTPUT);
  pinMode(YELLOW_PIN, OUTPUT);
  pinMode(GREEN_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Traffic Light Ready");
}

void loop() {
  digitalWrite(GREEN_PIN, HIGH);
  digitalWrite(YELLOW_PIN, LOW);
  digitalWrite(RED_PIN, LOW);
  Serial.println("GREEN — Go");
  delay(1200);

  digitalWrite(GREEN_PIN, LOW);
  digitalWrite(YELLOW_PIN, HIGH);
  Serial.println("YELLOW — Caution");
  delay(600);

  digitalWrite(YELLOW_PIN, LOW);
  digitalWrite(RED_PIN, HIGH);
  Serial.println("RED — Stop");
  delay(1200);
}`,

    button: `// Read Pushbutton on Pin 2, control LED on Pin 13
const int BTN_PIN = 2;
const int LED_PIN = 13;

void setup() {
  pinMode(BTN_PIN, INPUT);
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int state = digitalRead(BTN_PIN);
  digitalWrite(LED_PIN, state);
  delay(60);
}`,

    pwm: `// Smooth PWM LED Fade on Pin 9
const int LED_PIN = 9;

void setup() {
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  for (int b = 0; b <= 255; b = b + 25) {
    analogWrite(LED_PIN, b);
    delay(80);
  }
  for (int b = 255; b >= 0; b = b - 25) {
    analogWrite(LED_PIN, b);
    delay(80);
  }
}`,
  };

  FZ.EXAMPLES = {
    'arduino-blink': {
      projectName: 'Arduino LED Blink',
      breadboardCols: 30,
      components: [
        {
          id: 'c_uno', type: 'arduino-uno', designator: 'U1',
          x: 288, y: 64, rot: 0,
          schX: 280, schY: 320, schRot: 0,
          pcbX: 224, pcbY: 160, pcbRot: 0,
          props: { value: 'ATmega328P' },
        },
        {
          id: 'c_r1', type: 'resistor', designator: 'R1',
          x: bbX(8), y: bbY(6), rot: 0, // col 8..12 row c
          schX: 520, schY: 224, schRot: 0,
          pcbX: 528, pcbY: 224, pcbRot: 0,
          props: { value: '220 Ω' },
        },
        {
          id: 'c_led1', type: 'led', designator: 'LED1',
          x: bbX(12), y: bbY(7), rot: 0, // A at col 12 row d, K at col 13 row d
          schX: 640, schY: 224, schRot: 0,
          pcbX: 624, pcbY: 224, pcbRot: 0,
          props: { color: 'red', value: '2.0V 20mA' },
        },
      ],
      wires: [
        // Uno D13 (288+16=304, 64) -> breadboard col 8 row a (bbX(8), bbY(4))
        {
          id: 'w1', color: '#eab308', style: 'curved',
          points: [{ x: 304, y: 64 }, { x: bbX(8), y: bbY(4) }],
        },
        // Uno GND (288, 64) -> breadboard top - rail col 4
        {
          id: 'w2', color: '#1e293b', style: 'curved',
          points: [{ x: 288, y: 64 }, { x: bbX(4), y: bbY(1) }],
        },
        // LED Cathode col 13 row e -> top - rail col 13
        {
          id: 'w3', color: '#1e293b', style: 'curved',
          points: [{ x: bbX(13), y: bbY(8) }, { x: bbX(13), y: bbY(1) }],
        },
      ],
      pcb: { x: 170, y: 120, width: 520, height: 280, color: 'green', traces: [] },
      code: FZ.CODE_TEMPLATES.blink,
    },

    'button-led': {
      projectName: '9V Tactile Switch + LED',
      breadboardCols: 30,
      components: [
        {
          id: 'c_bat', type: 'battery-9v', designator: 'BT1',
          x: 96, y: 336, rot: 0,
          schX: 200, schY: 300, schRot: 0,
          pcbX: 224, pcbY: 240, pcbRot: 0,
          props: { value: '9V DC', voltage: 9 },
        },
        {
          id: 'c_sw1', type: 'button', designator: 'SW1',
          x: bbX(7), y: bbY(8), rot: 0, // straddles ravine e->f, cols 7 & 9
          schX: 360, schY: 224, schRot: 0,
          pcbX: 336, pcbY: 224, pcbRot: 0,
          props: { value: 'Tactile SPST' },
        },
        {
          id: 'c_r1', type: 'resistor', designator: 'R1',
          x: bbX(9), y: bbY(6), rot: 0, // cols 9..13 row c
          schX: 500, schY: 224, schRot: 0,
          pcbX: 432, pcbY: 240, pcbRot: 0,
          props: { value: '330 Ω' },
        },
        {
          id: 'c_led1', type: 'led', designator: 'LED1',
          x: bbX(13), y: bbY(7), rot: 0, // A=col13, K=col14
          schX: 620, schY: 224, schRot: 0,
          pcbX: 544, pcbY: 240, pcbRot: 0,
          props: { color: 'green', value: '2.1V 20mA' },
        },
      ],
      wires: [
        { id: 'w1', color: '#ef4444', style: 'curved', points: [{ x: 96, y: 336 }, { x: bbX(2), y: bbY(2) }] },
        { id: 'w2', color: '#1e293b', style: 'curved', points: [{ x: 128, y: 336 }, { x: bbX(2), y: bbY(1) }] },
        { id: 'w3', color: '#ef4444', style: 'curved', points: [{ x: bbX(7), y: bbY(2) }, { x: bbX(7), y: bbY(5) }] },
        { id: 'w4', color: '#1e293b', style: 'curved', points: [{ x: bbX(14), y: bbY(5) }, { x: bbX(14), y: bbY(1) }] },
      ],
      pcb: { x: 180, y: 150, width: 440, height: 220, color: 'blue', traces: [] },
      code: '// Pure DC Circuit — Click "Simulate" and press SW1 on the breadboard!\n',
    },

    'traffic-light': {
      projectName: 'Arduino Traffic Light',
      breadboardCols: 30,
      components: [
        {
          id: 'c_uno', type: 'arduino-uno', designator: 'U1',
          x: 288, y: 64, rot: 0,
          schX: 260, schY: 320, schRot: 0,
          pcbX: 208, pcbY: 160, pcbRot: 0,
          props: { value: 'ATmega328P' },
        },
        {
          id: 'c_r1', type: 'resistor', designator: 'R1',
          x: bbX(5), y: bbY(6), rot: 0,
          schX: 480, schY: 220, schRot: 0,
          pcbX: 512, pcbY: 176, pcbRot: 0,
          props: { value: '220 Ω' },
        },
        {
          id: 'c_led_r', type: 'led', designator: 'LED1',
          x: bbX(9), y: bbY(7), rot: 0,
          schX: 600, schY: 220, schRot: 0,
          pcbX: 608, pcbY: 176, pcbRot: 0,
          props: { color: 'red', value: 'Red' },
        },
        {
          id: 'c_r2', type: 'resistor', designator: 'R2',
          x: bbX(12), y: bbY(6), rot: 0,
          schX: 480, schY: 300, schRot: 0,
          pcbX: 512, pcbY: 240, pcbRot: 0,
          props: { value: '220 Ω' },
        },
        {
          id: 'c_led_y', type: 'led', designator: 'LED2',
          x: bbX(16), y: bbY(7), rot: 0,
          schX: 600, schY: 300, schRot: 0,
          pcbX: 608, pcbY: 240, pcbRot: 0,
          props: { color: 'yellow', value: 'Yellow' },
        },
        {
          id: 'c_r3', type: 'resistor', designator: 'R3',
          x: bbX(19), y: bbY(6), rot: 0,
          schX: 480, schY: 380, schRot: 0,
          pcbX: 512, pcbY: 304, pcbRot: 0,
          props: { value: '220 Ω' },
        },
        {
          id: 'c_led_g', type: 'led', designator: 'LED3',
          x: bbX(23), y: bbY(7), rot: 0,
          schX: 600, schY: 380, schRot: 0,
          pcbX: 608, pcbY: 304, pcbRot: 0,
          props: { color: 'green', value: 'Green' },
        },
      ],
      wires: [
        { id: 'w_gnd', color: '#1e293b', style: 'curved', points: [{ x: 288, y: 64 }, { x: bbX(2), y: bbY(1) }] },
        { id: 'w_d13', color: '#ef4444', style: 'curved', points: [{ x: 304, y: 64 }, { x: bbX(5), y: bbY(4) }] },
        { id: 'w_d12', color: '#eab308', style: 'curved', points: [{ x: 320, y: 64 }, { x: bbX(12), y: bbY(4) }] },
        { id: 'w_d11', color: '#22c55e', style: 'curved', points: [{ x: 336, y: 64 }, { x: bbX(19), y: bbY(4) }] },
        { id: 'w_k1', color: '#1e293b', style: 'curved', points: [{ x: bbX(10), y: bbY(8) }, { x: bbX(10), y: bbY(1) }] },
        { id: 'w_k2', color: '#1e293b', style: 'curved', points: [{ x: bbX(17), y: bbY(8) }, { x: bbX(17), y: bbY(1) }] },
        { id: 'w_k3', color: '#1e293b', style: 'curved', points: [{ x: bbX(24), y: bbY(8) }, { x: bbX(24), y: bbY(1) }] },
      ],
      pcb: { x: 160, y: 120, width: 520, height: 270, color: 'purple', traces: [] },
      code: FZ.CODE_TEMPLATES.traffic,
    },

    '555-blinker': {
      projectName: 'NE555 Astable Blinker',
      breadboardCols: 30,
      components: [
        {
          id: 'c_bat', type: 'battery-9v', designator: 'BT1',
          x: 96, y: 336, rot: 0,
          schX: 180, schY: 300, schRot: 0,
          pcbX: 224, pcbY: 240, pcbRot: 0,
          props: { value: '9V DC', voltage: 9 },
        },
        {
          id: 'c_555', type: 'ic-555', designator: 'U1',
          x: bbX(10), y: bbY(8), rot: 0, // straddles ravine e->f, cols 10..13
          schX: 380, schY: 300, schRot: 0,
          pcbX: 352, pcbY: 224, pcbRot: 0,
          props: { value: 'NE555P' },
        },
        {
          id: 'c_r1', type: 'resistor', designator: 'R1',
          x: bbX(12), y: bbY(13), rot: 0, // OUT (col 12 bot) -> col 16 bot
          schX: 520, schY: 300, schRot: 0,
          pcbX: 464, pcbY: 240, pcbRot: 0,
          props: { value: '330 Ω' },
        },
        {
          id: 'c_led', type: 'led', designator: 'LED1',
          x: bbX(16), y: bbY(14), rot: 0, // A=col16, K=col17
          schX: 640, schY: 300, schRot: 0,
          pcbX: 560, pcbY: 240, pcbRot: 0,
          props: { color: 'blue', value: '3.0V 20mA' },
        },
        {
          id: 'c_cap', type: 'electrolytic', designator: 'C1',
          x: bbX(7), y: bbY(13), rot: 0,
          schX: 280, schY: 400, schRot: 0,
          pcbX: 304, pcbY: 304, pcbRot: 0,
          props: { value: '10 µF' },
        },
      ],
      wires: [
        { id: 'w1', color: '#ef4444', style: 'curved', points: [{ x: 96, y: 336 }, { x: bbX(2), y: bbY(2) }] },
        { id: 'w2', color: '#1e293b', style: 'curved', points: [{ x: 128, y: 336 }, { x: bbX(2), y: bbY(18) }] },
        // Pin 8 VCC (col 10 top) -> top + rail
        { id: 'w3', color: '#ef4444', style: 'curved', points: [{ x: bbX(10), y: bbY(5) }, { x: bbX(10), y: bbY(2) }] },
        // Pin 1 GND (col 10 bot) -> bot - rail
        { id: 'w4', color: '#1e293b', style: 'curved', points: [{ x: bbX(10), y: bbY(14) }, { x: bbX(10), y: bbY(18) }] },
        // LED Cathode (col 17 bot) -> bot - rail
        { id: 'w5', color: '#1e293b', style: 'curved', points: [{ x: bbX(17), y: bbY(15) }, { x: bbX(17), y: bbY(18) }] },
      ],
      pcb: { x: 180, y: 160, width: 450, height: 220, color: 'green', traces: [] },
      code: '// NE555 Hardware Oscillator — Click "Simulate" to watch LED1 blink!\n',
    },
  };
})(window.FZ);
