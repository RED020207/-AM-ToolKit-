export class WaveformCanvas {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d');
    this.isDark = document.documentElement.classList.contains('dark');
    
    // Waveform data generator or fixed array
    this.signalType = 'math'; // 'math', 'audio', 'draw'
    this.mathFunc = null; // Evaluates a value at t
    this.dataPoints = []; // For audio/draw
    this.duration = 0; // Length of data in seconds
    
    this.t = 0; // Current time
    this.windowSize = 5; // Show 5 seconds
    this.timeScale = 1; // Pixels per second (calculated in resize)
    this.ampScale = 1; // Pixels per amplitude unit
    this.maxAmp = 1; // Expected max amplitude for scaling
    
    this.isRunning = true;
    this.showModulated = true;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const parent = this.canvas.parentElement;
    // Set actual resolution based on display size and device pixel ratio for crisp lines
    const dpr = window.devicePixelRatio || 1;
    const rect = parent.getBoundingClientRect();
    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;
    this.ctx.scale(dpr, dpr);
    this.width = rect.width;
    this.height = rect.height;
    
    this.timeScale = this.width / this.windowSize;
    this.updateAmpScale();
  }

  updateAmpScale() {
    // Leave 10% padding on top and bottom
    const availableHeight = this.height * 0.8;
    this.ampScale = (availableHeight / 2) / (this.maxAmp || 1);
  }

  setTheme(isDark) {
    this.isDark = isDark;
  }

  setMathFunction(func) {
    this.signalType = 'math';
    this.mathFunc = func;
    
    if (func) {
      // Scan the function to find its peak amplitude in a representative 10s window
      let maxVal = 0.1;
      const numSamples = 200;
      for (let i = 0; i <= numSamples; i++) {
        const testT = (i / numSamples) * 10;
        try {
          const val = Math.abs(func(testT));
          if (isFinite(val) && val > maxVal) {
            maxVal = val;
          }
        } catch (e) {}
      }
      this.maxAmp = maxVal;
    } else {
      this.maxAmp = 1;
    }
    this.updateAmpScale();
  }

  setDataArray(data, duration) {
    this.signalType = 'array';
    this.dataPoints = data;
    this.duration = duration;
    
    // Find max amplitude in data
    let max = 0.1; // minimum scale
    for (let i = 0; i < data.length; i++) {
      if (Math.abs(data[i]) > max) max = Math.abs(data[i]);
    }
    this.maxAmp = max;
    this.updateAmpScale();
  }

  setCarrier(Ac, wc, type) {
    this.signalType = 'carrier';
    this.Ac = Ac;
    this.wc = wc;
    this.type = type; // 'sin' or 'cos'
    this.maxAmp = Ac * 1.5 || 1; // Padding
    this.updateAmpScale();
  }
  
  setModulated(messageCanvas, carrierCanvas) {
    this.signalType = 'modulated';
    this.messageCanvas = messageCanvas;
    this.carrierCanvas = carrierCanvas;
  }

  getValueAtTime(time) {
    if (this.signalType === 'math') {
      if (!this.mathFunc) return 0;
      try {
        const val = this.mathFunc(time);
        if (typeof val !== 'number' || !isFinite(val)) return null;
        return val;
      } catch (e) {
        return null;
      }
    } else if (this.signalType === 'array') {
      if (time < 0 || time > this.duration || this.dataPoints.length === 0) return 0;
      // Interpolate
      const index = (time / this.duration) * (this.dataPoints.length - 1);
      const i1 = Math.floor(index);
      const i2 = Math.ceil(index);
      if (i1 === i2) return this.dataPoints[i1];
      if (i2 >= this.dataPoints.length) return this.dataPoints[i1];
      const frac = index - i1;
      return this.dataPoints[i1] * (1 - frac) + this.dataPoints[i2] * frac;
    } else if (this.signalType === 'carrier') {
      if (this.type === 'sin') return this.Ac * Math.sin(this.wc * time);
      else return this.Ac * Math.cos(this.wc * time);
    } else if (this.signalType === 'modulated') {
      const m = this.messageCanvas.getValueAtTime(time);
      if (m === null) return null; // Invalid
      const c = this.carrierCanvas.getValueAtTime(time);
      // Standard AM: (Ac + m(t)) * cos(wc*t)
      const normalizedC = c / (this.carrierCanvas.Ac || 1);
      return (this.carrierCanvas.Ac + m) * normalizedC;
    }
    return 0;
  }

  updateTime(t) {
    this.t = t;
  }

  draw() {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    // If this canvas is the modulated one and it has been told to stay blank
    // (e.g. before the user presses the Modulate button or after a new input),
    // just clear the canvas and exit without drawing a waveform.
    if (this.showModulated === false) {
      ctx.clearRect(0, 0, w, h);
      return false;
    }

    ctx.clearRect(0, 0, w, h);
    
    // Colors
    const gridColor = this.isDark ? '#374151' : '#e2e8f0'; // gray-700 / slate-200
    const mainAxisColor = this.isDark ? '#ef4444' : '#c2410c'; // red-500 / orange-700
    const waveColor = this.isDark ? '#ffffff' : '#000000'; // white / black
    
    // Draw grid
    ctx.lineWidth = 1;
    ctx.strokeStyle = gridColor;
    
    // Horizontal grid lines (amplitude)
    const midY = h / 2;
    ctx.beginPath();
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const y = midY - (i * this.maxAmp / 3) * this.ampScale;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
    
    // Vertical grid lines (time)
    // Moving grid relative to time
    ctx.beginPath();
    const tStart = this.t - this.windowSize;
    const firstTick = Math.ceil(tStart);
    for (let tick = firstTick; tick <= this.t; tick++) {
      if (tick === 0) continue; // main axis
      const x = w - (this.t - tick) * this.timeScale;
      if (x >= 0 && x <= w) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
    }
    ctx.stroke();
    
    // Draw A=0 axis
    ctx.lineWidth = 2;
    ctx.strokeStyle = mainAxisColor;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();
    
    // Draw t=0 axis if in view
    if (this.t >= 0 && this.t <= this.windowSize) {
      const x0 = w - this.t * this.timeScale;
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0, h);
      ctx.stroke();
    }
    
    // Dynamic max amplitude calculation for modulated signal or math
    if (this.signalType === 'modulated' || this.signalType === 'math') {
       // Estimate max amplitude for scaling in current window to prevent shooting out of bounds constantly, 
       // but we want stable scale. We'll set a reasonable fixed scale or update it slowly.
       if (this.signalType === 'modulated') {
         const carrierAc = this.carrierCanvas.Ac || 1;
         let messageMaxAmp = this.messageCanvas.maxAmp || 1;
         this.maxAmp = carrierAc + messageMaxAmp;
         this.updateAmpScale();
       }
    }

    // Draw Waveform
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = waveColor;
    ctx.beginPath();
    
    let hasInvalid = false;
    
    // Sample points across the canvas width
    const step = 2; // pixels per step for performance
    for (let x = 0; x <= w; x += step) {
      const timeAtX = this.t - (w - x) / this.timeScale;
      
      const val = this.getValueAtTime(timeAtX);
      if (val === null) {
        hasInvalid = true;
        break;
      }
      
      const y = midY - val * this.ampScale;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    
    if (!hasInvalid) {
      ctx.stroke();
    }
    
    return hasInvalid;
  }
}
