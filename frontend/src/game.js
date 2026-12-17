/**
 * Cyber Coin Dash — Interactive Play-to-Earn Mini-Game (HTML5 Canvas)
 */
export class CyberCoinGame {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.callbacks = callbacks || {};

    this.width = canvas.width;
    this.height = canvas.height;
    this.running = false;
    this.rafId = null;

    this.score = 0;
    this.lives = 3;
    this.timeLeft = 30;
    this.maxScore = 1000;

    this.player = { x: this.width / 2, y: this.height - 54, r: 18, speed: 6.5 };
    this.keys = {};
    this.mouseX = null;
    this.items = [];
    this.particles = [];
    this.stars = Array.from({ length: 55 }, () => ({
      x: Math.random() * this.width,
      y: Math.random() * this.height,
      s: Math.random() * 2 + 0.5,
      v: Math.random() * 1.2 + 0.4,
    }));

    this.spawnTimer = 0;
    this.lastFrameTime = 0;
    this.secondAccumulator = 0;

    this._bindInput();
    this._drawIdle();
  }

  _bindInput() {
    window.addEventListener("keydown", (e) => {
      if (["ArrowLeft", "ArrowRight", "a", "d", "A", "D"].includes(e.key)) {
        this.keys[e.key.toLowerCase()] = true;
        this.mouseX = null;
      }
    });
    window.addEventListener("keyup", (e) => {
      this.keys[e.key.toLowerCase()] = false;
    });

    this.canvas.addEventListener("mousemove", (e) => {
      if (!this.running) return;
      const rect = this.canvas.getBoundingClientRect();
      const scaleX = this.width / rect.width;
      this.mouseX = (e.clientX - rect.left) * scaleX;
    });

    this.canvas.addEventListener(
      "touchmove",
      (e) => {
        if (!this.running) return;
        e.preventDefault();
        const rect = this.canvas.getBoundingClientRect();
        const scaleX = this.width / rect.width;
        this.mouseX = (e.touches[0].clientX - rect.left) * scaleX;
      },
      { passive: false }
    );
  }

  start(maxScore = 1000) {
    this.maxScore = maxScore;
    this.score = 0;
    this.lives = 3;
    this.timeLeft = 30;
    this.items = [];
    this.particles = [];
    this.player.x = this.width / 2;
    this.mouseX = null;
    this.spawnTimer = 0;
    this.secondAccumulator = 0;
    this.running = true;
    this.lastFrameTime = performance.now();

    this._notifyHud();
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = requestAnimationFrame((t) => this._loop(t));
  }

  stop() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    if (this.callbacks.onGameOver) {
      this.callbacks.onGameOver(Math.min(this.score, this.maxScore));
    }
  }

  _notifyHud() {
    if (this.callbacks.onHudUpdate) {
      this.callbacks.onHudUpdate({
        score: this.score,
        timeLeft: this.timeLeft,
        lives: this.lives,
      });
    }
  }

  _spawnItem() {
    const roll = Math.random();
    let type = "coin"; // +10
    let r = 13;
    let speed = 2.6 + Math.random() * 2.1;

    if (roll > 0.86) {
      type = "gem"; // +30
      r = 14;
      speed = 3.5 + Math.random() * 2.0;
    } else if (roll < 0.30) {
      type = "hazard"; // -1 life
      r = 16;
      speed = 3.2 + Math.random() * 2.4;
    }

    this.items.push({
      type,
      x: 24 + Math.random() * (this.width - 48),
      y: -20,
      r,
      speed,
      rot: Math.random() * Math.PI * 2,
    });
  }

  _burst(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 1.5 + Math.random() * 3.5;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        life: 1,
        color,
      });
    }
  }

  _loop(now) {
    if (!this.running) return;
    const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = now;

    this._update(dt);
    this._render();

    if (this.running) {
      this.rafId = requestAnimationFrame((t) => this._loop(t));
    }
  }

  _update(dt) {
    // Timer
    this.secondAccumulator += dt;
    if (this.secondAccumulator >= 1) {
      this.secondAccumulator -= 1;
      this.timeLeft -= 1;
      this._notifyHud();
      if (this.timeLeft <= 0) {
        this.stop();
        return;
      }
    }

    // Player movement
    if (this.mouseX !== null) {
      const dx = this.mouseX - this.player.x;
      this.player.x += dx * 0.22;
    } else {
      if (this.keys["arrowleft"] || this.keys["a"]) this.player.x -= this.player.speed;
      if (this.keys["arrowright"] || this.keys["d"]) this.player.x += this.player.speed;
    }
    this.player.x = Math.max(this.player.r + 6, Math.min(this.width - this.player.r - 6, this.player.x));

    // Stars
    for (const s of this.stars) {
      s.y += s.v;
      if (s.y > this.height) {
        s.y = 0;
        s.x = Math.random() * this.width;
      }
    }

    // Spawn items
    this.spawnTimer += dt;
    if (this.spawnTimer >= 0.42) {
      this.spawnTimer = 0;
      this._spawnItem();
    }

    // Update items & collisions
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.y += it.speed;
      it.rot += 0.05;

      const dist = Math.hypot(it.x - this.player.x, it.y - this.player.y);
      if (dist < it.r + this.player.r) {
        if (it.type === "coin") {
          this.score = Math.min(this.score + 10, this.maxScore);
          this._burst(it.x, it.y, "#f59e0b", 10);
        } else if (it.type === "gem") {
          this.score = Math.min(this.score + 30, this.maxScore);
          this._burst(it.x, it.y, "#c084fc", 16);
        } else {
          this.lives -= 1;
          this._burst(it.x, it.y, "#ef4444", 18);
        }
        this.items.splice(i, 1);
        this._notifyHud();

        if (this.lives <= 0) {
          this.stop();
          return;
        }
        continue;
      }

      if (it.y > this.height + 30) {
        this.items.splice(i, 1);
      }
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.life -= dt * 2.2;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  _render() {
    const ctx = this.ctx;
    ctx.fillStyle = "#050811";
    ctx.fillRect(0, 0, this.width, this.height);

    // Stars
    ctx.fillStyle = "rgba(148, 163, 184, 0.55)";
    for (const s of this.stars) {
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.s, 0, Math.PI * 2);
      ctx.fill();
    }

    // Items
    for (const it of this.items) {
      ctx.save();
      ctx.translate(it.x, it.y);
      ctx.rotate(it.rot);

      if (it.type === "coin") {
        ctx.fillStyle = "#f59e0b";
        ctx.shadowColor = "#f59e0b";
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(0, 0, it.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fef3c7";
        ctx.font = "bold 12px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("A", 0, 1);
      } else if (it.type === "gem") {
        ctx.fillStyle = "#c084fc";
        ctx.shadowColor = "#a855f7";
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.moveTo(0, -it.r);
        ctx.lineTo(it.r, 0);
        ctx.lineTo(0, it.r);
        ctx.lineTo(-it.r, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = "#ef4444";
        ctx.shadowColor = "#ef4444";
        ctx.shadowBlur = 14;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (k * Math.PI) / 3;
          const rad = k % 2 === 0 ? it.r : it.r * 0.65;
          if (k === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
          else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Player Ship
    ctx.save();
    ctx.translate(this.player.x, this.player.y);
    ctx.fillStyle = "#22d3ee";
    ctx.shadowColor = "#22d3ee";
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(18, 16);
    ctx.lineTo(0, 8);
    ctx.lineTo(-18, 16);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Particles
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawIdle() {
    this._render();
  }
}
