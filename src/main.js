import * as math from 'mathjs';
import { WaveformCanvas } from './canvas.js';

// --- Global State ---
let isDark = document.documentElement.classList.contains('dark');
let lastTime = performance.now();
let hasInvalidMath = false;
let globalTime = 0;
let modulateActive = false; // Modulated signal is shown only after Modulate/Reset is pressed

// --- Initialize Canvases ---
const msgCanvas = new WaveformCanvas('message-canvas');
const carCanvas = new WaveformCanvas('carrier-canvas');
const modCanvas = new WaveformCanvas('modulated-canvas');

modCanvas.setModulated(msgCanvas, carCanvas);

const canvases = [msgCanvas, carCanvas, modCanvas];

// --- DOM references (grabbed up front so handler functions can use them) ---
const acInput = document.getElementById('carrier-ac');
const wcInput = document.getElementById('carrier-wc');
const typeInput = document.getElementById('carrier-type');
const mathInput = document.getElementById('message-math-input');
const modOutputText = document.getElementById('modulated-function-output');
const msgError = document.getElementById('message-error');
const modError = document.getElementById('modulated-error');

// --- Theme Toggle ---
const themeBtn = document.getElementById('theme-toggle');
const themeIcon = document.getElementById('theme-icon');

function updateThemeIcon() {
  themeIcon.innerHTML = isDark 
    ? `<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"></path>` // Sun
    : `<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"></path>`; // Moon
}

themeBtn.addEventListener('click', () => {
  isDark = !isDark;
  document.documentElement.classList.toggle('dark', isDark);
  updateThemeIcon();
  canvases.forEach(c => c.setTheme(isDark));
});
updateThemeIcon();

// --- Expand Logic ---
const expandBackdrop = document.createElement('div');
expandBackdrop.className = 'expand-backdrop';
document.body.appendChild(expandBackdrop);

document.querySelectorAll('.expand-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    const targetId = btn.getAttribute('data-target');
    const container = document.getElementById(targetId);
    
    if (container.classList.contains('canvas-expanded')) {
      container.classList.remove('canvas-expanded');
      expandBackdrop.classList.remove('active');
    } else {
      // Remove from others first
      document.querySelectorAll('.canvas-expanded').forEach(el => el.classList.remove('canvas-expanded'));
      container.classList.add('canvas-expanded');
      expandBackdrop.classList.add('active');
    }
    setTimeout(() => {
      canvases.forEach(c => c.resize());
    }, 50);
  });
});

expandBackdrop.addEventListener('click', () => {
  document.querySelectorAll('.canvas-expanded').forEach(el => el.classList.remove('canvas-expanded'));
  expandBackdrop.classList.remove('active');
  setTimeout(() => canvases.forEach(c => c.resize()), 50);
});

document.querySelectorAll('.close-expanded-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const container = btn.parentElement;
    container.classList.remove('canvas-expanded');
    expandBackdrop.classList.remove('active');
    setTimeout(() => {
      canvases.forEach(c => c.resize());
    }, 50);
  });
});

// --- Carrier Inputs ---
function updateCarrier() {
  const Ac = parseFloat(acInput.value);
  const wc = parseFloat(wcInput.value);
  const type = typeInput.value;
  
  let invalid = false;
  if (isNaN(Ac) || Ac <= 0) {
    acInput.classList.add('text-red-500', 'dark:text-red-400');
    invalid = true;
  } else {
    acInput.classList.remove('text-red-500', 'dark:text-red-400');
  }
  
  if (isNaN(wc) || wc <= 0) {
    wcInput.classList.add('text-red-500', 'dark:text-red-400');
    invalid = true;
  } else {
    wcInput.classList.remove('text-red-500', 'dark:text-red-400');
  }
  
  if (invalid) {
    hasInvalidMath = true;
  } else {
    carCanvas.setCarrier(Ac, wc, type);
    // If the math function is also fine, unfreeze
    if (msgCanvas.signalType !== 'math' || msgCanvas.mathFunc !== null) {
      hasInvalidMath = false;
    }
  }
  // User edited the carrier input -> blank the modulated signal until Modulate is pressed
  modulateActive = false;
  updateModulatedDisplay();
  updateModulatedFunctionText();
}

[acInput, wcInput, typeInput].forEach(input => {
  input.addEventListener('input', updateCarrier);
});
updateCarrier(); // Init

// --- Message Signal: Math Input ---
// Centralised handler that shows the right overlay on the modulated graph
// (or hides it) and tells the modulated canvas whether to draw its waveform.
function updateModulatedDisplay() {
  if (hasInvalidMath) {
    modError.textContent = 'Invalid Function';
    modError.classList.remove('hidden');
    modCanvas.showModulated = false;
  } else if (!modulateActive) {
    modError.textContent = 'No Result';
    modError.classList.remove('hidden');
    modCanvas.showModulated = false;
  } else {
    modError.classList.add('hidden');
    modCanvas.showModulated = true;
  }
}

function compileMathFunction() {
  const expr = mathInput.value.trim();
  if (!expr) {
    msgCanvas.setMathFunction(() => 0);
    hasInvalidMath = false;
  } else {
    try {
      const compiled = math.compile(expr);
      // Test evaluation
      const testVal = compiled.evaluate({ t: 1 });
      if (typeof testVal !== 'number' || !isFinite(testVal)) {
        throw new Error("Evaluation returned non-finite value");
      }
      
      msgCanvas.setMathFunction((t) => {
        const val = compiled.evaluate({ t: t });
        if (typeof val !== 'number' || !isFinite(val)) {
          throw new Error("Value not finite");
        }
        return val;
      });
      hasInvalidMath = false;
      
    } catch (err) {
      // Parsing or evaluation error
      msgCanvas.setMathFunction(null);
      hasInvalidMath = true;
    }
  }
  // User edited the message input -> blank the modulated signal until Modulate is pressed
  modulateActive = false;
  updateModulatedDisplay();
  updateModulatedFunctionText();
}

mathInput.addEventListener('input', compileMathFunction);
compileMathFunction();

function updateModulatedFunctionText() {
  if (msgCanvas.signalType !== 'math') {
    modOutputText.textContent = '[Custom input mode]';
    return;
  }
  
  if (hasInvalidMath) {
    modOutputText.textContent = 'Invalid Message Function';
    return;
  }

  const Ac = parseFloat(acInput.value) || 1;
  const wc = parseFloat(wcInput.value) || 20;
  const type = typeInput.value;
  const msgExpr = mathInput.value || '0';
  
  // y(t) = (Ac + m(t)) * cos(wc*t)
  modOutputText.textContent = `(${Ac} + (${msgExpr})) * ${type}(${wc}t)`;
}

// --- Scientific Keyboard ---
const keyboardBtn = document.getElementById('keyboard-btn');
const keyboardOverlay = document.getElementById('keyboard-overlay');
const closeKeyboardBtn = document.getElementById('close-keyboard-btn');
const keyboardKeys = document.getElementById('keyboard-keys');

const keys = [
  '7', '8', '9', '/', 'sin', 'asin',
  '4', '5', '6', '*', 'cos', 'acos',
  '1', '2', '3', '-', 'tan', 'atan',
  '0', '.', 'pi', '+', 'log', 'ln',
  'e', '^', '(', ')', 'sqrt', 't',
  'DEL', 'CLR', 'SPACE'
];

keys.forEach(k => {
  const btn = document.createElement('button');
  let colSpanClass = '';
  if (k === 'DEL' || k === 'CLR' || k === 'SPACE') {
    colSpanClass = ' col-span-2';
  }
  btn.className = 'p-2.5 bg-orange-100 dark:bg-gray-800 text-orange-900 dark:text-gray-200 rounded-lg hover:bg-orange-200 dark:hover:bg-gray-700 font-mono font-bold shadow-sm transition active:scale-95' + colSpanClass;
  btn.textContent = k;
  
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    const start = mathInput.selectionStart;
    const end = mathInput.selectionEnd;
    const text = mathInput.value;
    
    let insertText = k;
    let cursorOffset = k.length;
    
    if (k === 'DEL') {
      if (start === end) {
        if (start > 0) {
          mathInput.value = text.substring(0, start - 1) + text.substring(end);
          mathInput.selectionStart = mathInput.selectionEnd = start - 1;
        }
      } else {
        mathInput.value = text.substring(0, start) + text.substring(end);
        mathInput.selectionStart = mathInput.selectionEnd = start;
      }
      compileMathFunction();
      mathInput.focus();
      return;
    }
    
    if (k === 'CLR') {
      mathInput.value = '';
      mathInput.selectionStart = mathInput.selectionEnd = 0;
      compileMathFunction();
      mathInput.focus();
      return;
    }
    
    if (k === 'SPACE') {
      insertText = ' ';
      cursorOffset = 1;
    } else if (['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'log', 'ln', 'sqrt'].includes(k)) {
      insertText = k + '(';
      cursorOffset = k.length + 1;
    }
    
    mathInput.value = text.substring(0, start) + insertText + text.substring(end);
    mathInput.selectionStart = mathInput.selectionEnd = start + cursorOffset;
    
    compileMathFunction();
    mathInput.focus();
  });
  
  keyboardKeys.appendChild(btn);
});

// Auto-open scientific keyboard on text field focus or click
mathInput.addEventListener('focus', () => {
  keyboardOverlay.classList.remove('translate-y-full');
  compileMathFunction();
});
mathInput.addEventListener('click', () => {
  keyboardOverlay.classList.remove('translate-y-full');
  compileMathFunction();
});

keyboardBtn.addEventListener('click', (e) => {
  e.preventDefault();
  keyboardOverlay.classList.remove('translate-y-full');
  mathInput.focus();
  compileMathFunction();
});

closeKeyboardBtn.addEventListener('click', () => {
  keyboardOverlay.classList.add('translate-y-full');
});

// --- Audio Recording ---
const voiceBtn = document.getElementById('voice-btn');
const voiceBtnText = document.getElementById('voice-btn-text');
let isRecording = false;
let mediaRecorder;
let audioChunks = [];
let voiceTimerInterval;
let voiceStartTime;

voiceBtn.addEventListener('click', async () => {
  if (isRecording) {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.stop();
    }
    return;
  }
  
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaRecorder = new MediaRecorder(stream);
    
    mediaRecorder.ondataavailable = e => {
      audioChunks.push(e.data);
    };
    
    mediaRecorder.onstop = async () => {
      isRecording = false;
      clearInterval(voiceTimerInterval);
      voiceBtnText.textContent = 'Record Voice';
      voiceBtn.classList.remove('animate-pulse', 'bg-red-500', 'text-white');
      voiceBtn.classList.add('bg-orange-100', 'text-orange-600');
      
      const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
      audioChunks = [];
      stream.getTracks().forEach(track => track.stop());
      
      const arrayBuffer = await audioBlob.arrayBuffer();
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
      
      const channelData = audioBuffer.getChannelData(0); // Float32Array
      const duration = audioBuffer.duration;
      
      // Downsample for performance (we don't need 44.1kHz for graphing)
      const targetPoints = Math.min(channelData.length, Math.floor(duration * 1000)); // 1000 pts per sec max
      const step = Math.floor(channelData.length / targetPoints) || 1;
      
      const downsampled = [];
      for (let i = 0; i < channelData.length; i += step) {
        downsampled.push(channelData[i]);
      }
      
      msgCanvas.setDataArray(downsampled, duration);
      updateModulatedFunctionText();
      
      // A new message input means the previous modulated result is stale
      modulateActive = false;
      updateModulatedDisplay();

      // Reset global time to 0 to show the new recording from the start
      globalTime = 0;
      canvases.forEach(c => c.t = 0);
    };
    
    audioChunks = [];
    mediaRecorder.start();
    isRecording = true;
    voiceStartTime = performance.now();
    voiceBtnText.textContent = 'Recording (0s)';
    voiceBtn.classList.add('animate-pulse', 'bg-red-500', 'text-white');
    voiceBtn.classList.remove('bg-orange-100', 'text-orange-600');
    
    voiceTimerInterval = setInterval(() => {
      const elapsed = Math.floor((performance.now() - voiceStartTime) / 1000);
      voiceBtnText.textContent = `Recording (${elapsed}s)`;
      if (elapsed >= 60) {
        if (mediaRecorder && mediaRecorder.state !== 'inactive') {
          mediaRecorder.stop();
        }
      }
    }, 1000);
    
  } catch (err) {
    console.error("Microphone access denied", err);
    alert("Microphone access is required to record a message signal.");
  }
});

// --- Drawing Canvas Modal ---
const drawBtn = document.getElementById('draw-btn');
const drawingModal = document.getElementById('drawing-modal');
const drawingCanvas = document.getElementById('drawing-canvas');
const clearDrawBtn = document.getElementById('clear-drawing-btn');
const cancelDrawBtn = document.getElementById('cancel-drawing-btn');
const doneDrawBtn = document.getElementById('done-drawing-btn');

let dCtx = drawingCanvas.getContext('2d');
let isDrawing = false;
let drawnPoints = []; // {x, y}
const drawDuration = 60; // Represents 60 seconds across the width

function resizeDrawCanvas() {
  const rect = drawingCanvas.parentElement.getBoundingClientRect();
  drawingCanvas.width = rect.width;
  drawingCanvas.height = rect.height;
  redrawCanvas();
}

function redrawCanvas() {
  const isDarkCurrent = document.documentElement.classList.contains('dark');
  dCtx.clearRect(0, 0, drawingCanvas.width, drawingCanvas.height);
  
  const w = drawingCanvas.width;
  const h = drawingCanvas.height;
  const midY = h / 2;
  
  // Choose colors based on theme
  const gridColor = isDarkCurrent ? '#374151' : '#e2e8f0';
  const mainAxisColor = isDarkCurrent ? '#ef4444' : '#c2410c';
  const waveColor = isDarkCurrent ? '#ffffff' : '#000000';
  
  // 1. Draw grid lines
  dCtx.lineWidth = 1;
  dCtx.strokeStyle = gridColor;
  
  // Horizontal grid lines
  dCtx.beginPath();
  for (let i = 1; i < 6; i++) {
    const y = (i / 6) * h;
    if (Math.abs(y - midY) < 1) continue; // Skip midY since it's the axis
    dCtx.moveTo(0, y);
    dCtx.lineTo(w, y);
  }
  dCtx.stroke();
  
  // Vertical grid lines (every 5 seconds, max 60s -> 12 intervals)
  dCtx.beginPath();
  for (let i = 1; i < 12; i++) {
    const x = (i / 12) * w;
    dCtx.moveTo(x, 0);
    dCtx.lineTo(x, h);
  }
  dCtx.stroke();
  
  // 2. Draw A=0 axis
  dCtx.strokeStyle = mainAxisColor;
  dCtx.lineWidth = 2;
  dCtx.beginPath();
  dCtx.moveTo(0, midY);
  dCtx.lineTo(w, midY);
  dCtx.stroke();
  
  // 3. Draw t=0 axis (at x = 0)
  dCtx.beginPath();
  dCtx.moveTo(0, 0);
  dCtx.lineTo(0, h);
  dCtx.stroke();
  
  // 4. Draw drawn points
  if (drawnPoints.length === 0) return;
  
  dCtx.strokeStyle = waveColor;
  dCtx.lineWidth = 3;
  dCtx.lineCap = 'round';
  dCtx.lineJoin = 'round';
  dCtx.beginPath();
  dCtx.moveTo(drawnPoints[0].x, drawnPoints[0].y);
  for (let i = 1; i < drawnPoints.length; i++) {
    dCtx.lineTo(drawnPoints[i].x, drawnPoints[i].y);
  }
  dCtx.stroke();
}

drawBtn.addEventListener('click', () => {
  drawingModal.classList.remove('hidden');
  // Trigger reflow
  void drawingModal.offsetWidth;
  drawingModal.classList.remove('opacity-0');
  drawingModal.querySelector('div').classList.remove('scale-95');
  resizeDrawCanvas();
  drawnPoints = [];
  redrawCanvas();
});

function closeDrawModal() {
  drawingModal.classList.add('opacity-0');
  drawingModal.querySelector('div').classList.add('scale-95');
  setTimeout(() => {
    drawingModal.classList.add('hidden');
  }, 300);
}

cancelDrawBtn.addEventListener('click', closeDrawModal);
clearDrawBtn.addEventListener('click', () => {
  drawnPoints = [];
  redrawCanvas();
});

drawingCanvas.addEventListener('pointerdown', (e) => {
  isDrawing = true;
  const rect = drawingCanvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  
  if (drawnPoints.length > 0) {
    const lastX = drawnPoints[drawnPoints.length - 1].x;
    if (x <= lastX) return; // Prevent drawing backwards
  }
  
  drawnPoints.push({x, y});
  redrawCanvas();
});

drawingCanvas.addEventListener('pointermove', (e) => {
  if (!isDrawing) return;
  const rect = drawingCanvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  
  if (drawnPoints.length > 0) {
    const lastX = drawnPoints[drawnPoints.length - 1].x;
    if (x <= lastX) return; // Prevent drawing backwards
  }
  
  drawnPoints.push({x, y});
  redrawCanvas();
});

drawingCanvas.addEventListener('pointerup', () => {
  isDrawing = false;
});
drawingCanvas.addEventListener('pointerleave', () => {
  isDrawing = false;
});

doneDrawBtn.addEventListener('click', () => {
  if (drawnPoints.length > 1) {
    // Convert points to data array
    const w = drawingCanvas.width;
    const h = drawingCanvas.height;
    const midY = h / 2;
    
    // Normalize to amplitude [-1, 1] mapped to height
    const data = [];
    const lastX = drawnPoints[drawnPoints.length - 1].x;
    const actualDuration = (lastX / w) * drawDuration;
    
    // We want a uniform array of points.
    // The points are not evenly spaced in x, so we interpolate.
    const numPoints = Math.floor(actualDuration * 60); // 60 points per second
    for (let i = 0; i < numPoints; i++) {
      const targetX = (i / numPoints) * lastX;
      // Find bounding points
      let p1 = drawnPoints[0], p2 = drawnPoints[0];
      for (let j = 0; j < drawnPoints.length - 1; j++) {
        if (drawnPoints[j].x <= targetX && drawnPoints[j+1].x >= targetX) {
          p1 = drawnPoints[j];
          p2 = drawnPoints[j+1];
          break;
        }
      }
      
      let interpY;
      if (p1.x === p2.x) {
        interpY = p1.y;
      } else {
        const frac = (targetX - p1.x) / (p2.x - p1.x);
        interpY = p1.y * (1 - frac) + p2.y * frac;
      }
      
      // Convert canvas Y to amplitude
      // Y goes 0 to h. midY is 0. 
      const amplitude = -(interpY - midY) / midY; // -1 to 1 roughly, max 1 at top.
      data.push(amplitude);
    }
    
    msgCanvas.setDataArray(data, actualDuration);
    updateModulatedFunctionText();
    // A new message input means the previous modulated result is stale
    modulateActive = false;
    updateModulatedDisplay();
    canvases.forEach(c => c.t = 0);
  }
  
  closeDrawModal();
});


// --- Reset, Modulate, and t=0 Buttons ---
const resetBtn = document.getElementById('reset-btn');
const modulateBtn = document.getElementById('modulate-btn');
const tZeroBtn = document.getElementById('t-zero-btn');

function restartTime() {
  // Restart all three graphs from t = 0 without touching any other state
  globalTime = 0;
  canvases.forEach(c => c.t = 0);
}

function resetAllSignals() {
  // Generic message signal: low-frequency sine
  mathInput.value = 'sin(2*pi*t)';
  compileMathFunction();

  // Generic carrier signal: 1 * cos(20*t)
  acInput.value = '1';
  wcInput.value = '20';
  typeInput.value = 'cos';
  updateCarrier();

  // Restart all three graphs from t = 0
  restartTime();

  // Show the freshly computed modulated signal
  modulateActive = true;
  updateModulatedDisplay();
  updateModulatedFunctionText();
}

function computeModulated() {
  // Restart all three graphs from t = 0
  restartTime();

  // Reveal the modulated signal for the current message + carrier inputs
  modulateActive = true;
  updateModulatedDisplay();
}

resetBtn.addEventListener('click', resetAllSignals);
modulateBtn.addEventListener('click', computeModulated);
tZeroBtn.addEventListener('click', restartTime);

// On initial page load, the modulated signal is blank until the user
// explicitly asks for it via the Modulate (or Reset) button.
updateModulatedDisplay();


function animate(time) {
  const dt = (time - lastTime) / 1000;
  lastTime = time;
  
  if (dt < 0.1) { // Prevent huge jumps if tab was inactive
    // If there is an invalid math function, we freeze time (stay still)
    if (!hasInvalidMath) {
      globalTime += dt;
      
      // If the message signal is custom (drawn or voice), we loop back after [length + 5s]
      if (msgCanvas.signalType === 'array') {
        const maxD = msgCanvas.duration;
        if (maxD > 0 && globalTime > maxD + 5) {
          globalTime = 0;
        }
      }
    }
    
    // Synchronize all canvases with the global time
    canvases.forEach(c => c.updateTime(globalTime));
    
    // Draw all canvases and check if any evaluations failed (like infinity values)
    const msgInvalid = msgCanvas.draw();
    const carInvalid = carCanvas.draw();
    const modInvalid = modCanvas.draw();
    
    const invalidFound = msgInvalid || carInvalid || modInvalid;
    
    if (invalidFound && msgCanvas.signalType === 'math') {
      hasInvalidMath = true; // freeze immediately
    } else if (!invalidFound && msgCanvas.signalType === 'math' && hasInvalidMath) {
      hasInvalidMath = false;
    }
    updateModulatedDisplay();
  }
  
  requestAnimationFrame(animate);
}

requestAnimationFrame(animate);
