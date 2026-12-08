/* Screen-relative steering. The game owns its countdown, animation and pause state. */
(() => {
  'use strict';

  const radians = Math.PI / 180;
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

  function screenAngle() {
    const angle = window.screen.orientation?.angle ?? window.orientation ?? 0;
    return ((angle % 360) + 360) % 360;
  }

  // Vertical component of the screen's right axis, from the W3C Z-X'-Y'' matrix.
  // Positive means that the right edge is lower. Heading and compass are unused.
  function bankAngle(beta, gamma, orientation) {
    const b = beta * radians, g = gamma * radians, a = orientation * radians;
    const downhillX = Math.cos(b) * Math.sin(g);
    const downhillY = -Math.sin(b);
    const screenRight = downhillX * Math.cos(a) - downhillY * Math.sin(a);
    return Math.asin(clamp(screenRight, -1, 1)) / radians;
  }

  class VoyageHelm {
    constructor({onFallback, onRotate, deadZone = 5, fullAngle = 20, smoothingMs = 90} = {}) {
      this.onFallback = onFallback;
      this.onRotate = onRotate;
      this.deadZone = Math.max(0, deadZone);
      this.fullAngle = Math.max(this.deadZone + 1, fullAngle);
      this.smoothingMs = Math.max(0, smoothingMs);
      this.permitted = false;
      this.phase = 'idle';
      this.generation = 0;
      this.samples = [];
      this.target = 0;
      this.value = 0;
      this.handleReading = this.handleReading.bind(this);
      this.handleRotation = this.handleRotation.bind(this);
    }

    // Call directly from a click. In WebKit, requesting after a timer or
    // awaiting unrelated work can consume the user's transient activation.
    async request() {
      this.stop();
      this.permitted = false;
      const generation = this.generation;
      if (window.isSecureContext === false) {
        return {ok: false, reason: '当前地址无法读取姿态。手机可用 HTTPS 打开，此次可点航道操舵。'};
      }
      const api = window.DeviceOrientationEvent;
      if (!api) {
        return {ok: false, reason: '此浏览器没有提供姿态感应，可点航道或使用方向键。'};
      }
      try {
        if (typeof api.requestPermission === 'function') {
          const result = await api.requestPermission();
          if (generation !== this.generation) return {ok: false, reason: ''};
          if (result !== 'granted') {
            return {ok: false, reason: '体感权限未开启，此次可点航道操舵。'};
          }
        }
      } catch {
        if (generation !== this.generation) return {ok: false, reason: ''};
        return {ok: false, reason: '浏览器未能开启体感权限，可点航道或使用方向键。'};
      }
      this.permitted = true;
      return {ok: true, reason: ''};
    }

    // Bind only for the game's three-second departure / resume countdown.
    calibrate() {
      this.stop();
      if (!this.permitted) return false;
      this.phase = 'calibrating';
      this.orientation = screenAngle();
      window.addEventListener('deviceorientation', this.handleReading, {passive: true});
      window.screen.orientation?.addEventListener?.('change', this.handleRotation);
      window.addEventListener('orientationchange', this.handleRotation);
      return true;
    }

    handleRotation() {
      if (this.phase === 'idle' || this.orientation === screenAngle()) return;
      this.stop();
      this.onRotate?.();
    }

    handleReading(event) {
      if (this.phase === 'idle') return;
      if (screenAngle() !== this.orientation) {
        this.handleRotation();
        return;
      }
      if (!Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) {
        if (this.phase === 'running' && this.invalidSince === null) {
          this.invalidSince = performance.now();
          this.target = this.value = 0;
        }
        return;
      }
      this.invalidSince = null;
      const bank = bankAngle(event.beta, event.gamma, this.orientation);
      if (this.phase === 'calibrating') {
        this.samples.push(bank);
        if (this.samples.length > 120) this.samples.shift();
        return;
      }
      const delta = bank - this.center;
      const magnitude = clamp((Math.abs(delta) - this.deadZone) / (this.fullAngle - this.deadZone), 0, 1);
      this.target = Math.sign(delta) * magnitude;
      // Returning to neutral ends user input exactly. The ship model can then
      // apply the tank container's own short lateral drift.
      if (magnitude === 0) this.value = 0;
    }

    // Deadline is the end of the visible countdown. Some browsers dispatch
    // only when a reading changes, so a single valid neutral sample suffices.
    engage() {
      if (this.phase === 'running') return true;
      if (this.phase !== 'calibrating') return false;
      if (!this.samples.length) {
        this.stop();
        this.onFallback?.('校准期间未收到有效姿态，请点航道操舵。');
        return false;
      }
      this.samples.sort((a, b) => a - b);
      const mid = Math.floor(this.samples.length / 2);
      this.center = this.samples.length % 2 ? this.samples[mid] : (this.samples[mid - 1] + this.samples[mid]) / 2;
      this.samples.length = 0;
      this.lastRead = performance.now();
      this.phase = 'running';
      return true;
    }

    read() {
      if (this.phase !== 'running') return 0;
      const now = performance.now();
      // No events can simply mean the phone is held still. Fall back only
      // after the sensor explicitly reported missing values and did not recover.
      if (this.invalidSince !== null && now - this.invalidSince >= 1200) {
        this.stop();
        this.onFallback?.('姿态信号已中断，可点航道继续。');
        return 0;
      }
      const elapsed = Math.max(0, now - this.lastRead);
      this.lastRead = now;
      const blend = this.smoothingMs > 0 ? 1 - Math.exp(-elapsed / this.smoothingMs) : 1;
      this.value += (this.target - this.value) * blend;
      return this.value;
    }

    stop() {
      ++this.generation;
      if (this.phase !== 'idle') {
        window.removeEventListener('deviceorientation', this.handleReading);
        window.screen.orientation?.removeEventListener?.('change', this.handleRotation);
        window.removeEventListener('orientationchange', this.handleRotation);
      }
      this.phase = 'idle';
      this.samples.length = 0;
      this.invalidSince = null;
      this.center = this.target = this.value = 0;
    }
  }

  window.VoyageHelm = VoyageHelm;
})();
