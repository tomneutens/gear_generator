// renderer.js — SVG rendering, pan/zoom, animation

const SVG_NS = 'http://www.w3.org/2000/svg';

export class Renderer {
  constructor(container) {
    this.container = container;
    this.svg = document.createElementNS(SVG_NS, 'svg');
    this.svg.setAttribute('width', '100%');
    this.svg.setAttribute('height', '100%');
    this.svg.style.display = 'block';
    container.appendChild(this.svg);

    this.worldGroup = createSVGElement('g'); // pan/zoom transform
    this.svg.appendChild(this.worldGroup);

    // View state
    this.viewX = 0;
    this.viewY = 0;
    this.zoom = 2; // pixels per mm
    this.showRefCircles = false;

    // Animation state
    this.animating = false;
    this.animSpeed = 1;
    this.animTime = 0;    // accumulated time in seconds
    this.lastTime = null;
    this._animFrame = null;

    /** @type {import('./gear-train.js').GearTrain|null} */
    this.gearTrain = null;

    this._gearGroups = new Map(); // gearId → SVG <g>

    this._setupInteraction();
    this._updateTransform();
  }

  setGearTrain(train) {
    this.gearTrain = train;
  }

  // ─── Rendering ───────────────────────────────────────────

  render() {
    // Clear
    while (this.worldGroup.firstChild) {
      this.worldGroup.removeChild(this.worldGroup.firstChild);
    }
    this._gearGroups.clear();

    if (!this.gearTrain) return;

    // Apply mesh phases to rotation for correct initial interleaving
    this._applyMeshRotations();

    for (const gear of this.gearTrain.gears) {
      const g = createSVGElement('g');
      this._gearGroups.set(gear.id, g);
      this.worldGroup.appendChild(g);
      this._renderGear(g, gear);
    }

    // System-level shapes (belt lines, etc.)
    this._renderSystemShapes();
  }

  _applyMeshRotations() {
    if (!this.gearTrain) return;
    const data = this.gearTrain.getRotationSpeeds(this.animSpeed);
    for (let i = 0; i < this.gearTrain.gears.length; i++) {
      const gear = this.gearTrain.gears[i];
      gear.rotation = data[i].meshPhase + data[i].speed * this.animTime;
    }
  }

  _renderGear(group, gear) {
    while (group.firstChild) group.removeChild(group.firstChild);

    // Gear profile path
    const path = createSVGElement('path');
    path.setAttribute('d', profileToPathD(gear.profile));
    path.setAttribute('fill', gear.color + '18'); // very transparent fill
    path.setAttribute('stroke', gear.color);
    path.setAttribute('stroke-width', String(gear.m * 0.08));
    path.setAttribute('stroke-linejoin', 'round');
    group.appendChild(path);

    // Center marker (small cross)
    const cs = gear.m * 0.8;
    const line1 = createSVGElement('line');
    line1.setAttribute('x1', String(-cs)); line1.setAttribute('y1', '0');
    line1.setAttribute('x2', String(cs));  line1.setAttribute('y2', '0');
    line1.setAttribute('stroke', gear.color); line1.setAttribute('stroke-width', String(gear.m * 0.06));
    group.appendChild(line1);
    const line2 = createSVGElement('line');
    line2.setAttribute('x1', '0'); line2.setAttribute('y1', String(-cs));
    line2.setAttribute('x2', '0'); line2.setAttribute('y2', String(cs));
    line2.setAttribute('stroke', gear.color); line2.setAttribute('stroke-width', String(gear.m * 0.06));
    group.appendChild(line2);

    // Center bore
    const bore = createSVGElement('circle');
    bore.setAttribute('cx', '0'); bore.setAttribute('cy', '0');
    bore.setAttribute('r', String(gear.m * 1.5));
    bore.setAttribute('fill', 'none');
    bore.setAttribute('stroke', gear.color);
    bore.setAttribute('stroke-width', String(gear.m * 0.06));
    group.appendChild(bore);

    // Reference circles (optional)
    if (this.showRefCircles) {
      this._addCircle(group, gear.dims.pitchRadius, gear.color, '0.6', [gear.m * 0.3, gear.m * 0.3]);
      this._addCircle(group, gear.dims.baseRadius, '#888', '0.4', [gear.m * 0.2, gear.m * 0.2]);
      this._addCircle(group, gear.dims.tipRadius, gear.color, '0.3', [gear.m * 0.15, gear.m * 0.15]);
      this._addCircle(group, gear.dims.rootRadius, '#666', '0.3', [gear.m * 0.15, gear.m * 0.15]);
    }

    // Extra shapes (type-specific decorations)
    if (gear.extraShapes) {
      for (const s of gear.extraShapes) this._drawShape(group, s);
    }

    // Apply position + rotation
    this._updateGearTransform(gear);
  }

  _addCircle(group, r, color, opacity, dashArray) {
    const c = createSVGElement('circle');
    c.setAttribute('cx', '0'); c.setAttribute('cy', '0');
    c.setAttribute('r', String(r));
    c.setAttribute('fill', 'none');
    c.setAttribute('stroke', color);
    c.setAttribute('stroke-opacity', opacity);
    c.setAttribute('stroke-width', String(dashArray[0] * 0.3));
    c.setAttribute('stroke-dasharray', dashArray.join(' '));
    group.appendChild(c);
  }

  _drawShape(group, s) {
    if (s.type === 'circle') {
      const c = createSVGElement('circle');
      c.setAttribute('cx', String(s.cx || 0));
      c.setAttribute('cy', String(s.cy || 0));
      c.setAttribute('r', String(s.r));
      c.setAttribute('fill', s.fill || 'none');
      c.setAttribute('stroke', s.stroke || '#888');
      c.setAttribute('stroke-width', String(s.strokeWidth || 0.5));
      if (s.strokeOpacity != null) c.setAttribute('stroke-opacity', String(s.strokeOpacity));
      if (s.strokeDasharray) c.setAttribute('stroke-dasharray', s.strokeDasharray);
      group.appendChild(c);
    } else if (s.type === 'line') {
      const l = createSVGElement('line');
      l.setAttribute('x1', String(s.x1)); l.setAttribute('y1', String(s.y1));
      l.setAttribute('x2', String(s.x2)); l.setAttribute('y2', String(s.y2));
      l.setAttribute('stroke', s.stroke || '#888');
      l.setAttribute('stroke-width', String(s.strokeWidth || 0.5));
      if (s.strokeOpacity != null) l.setAttribute('stroke-opacity', String(s.strokeOpacity));
      group.appendChild(l);
    } else if (s.type === 'path') {
      const p = createSVGElement('path');
      p.setAttribute('d', s.d);
      p.setAttribute('fill', s.fill || 'none');
      p.setAttribute('stroke', s.stroke || '#888');
      p.setAttribute('stroke-width', String(s.strokeWidth || 0.5));
      group.appendChild(p);
    }
  }

  _renderSystemShapes() {
    // Remove existing system shape group
    if (this._systemGroup) {
      this.worldGroup.removeChild(this._systemGroup);
    }
    this._systemGroup = createSVGElement('g');
    this.worldGroup.appendChild(this._systemGroup);

    if (!this.gearTrain) return;
    const shapes = this.gearTrain.getSystemShapes();
    for (const s of shapes) this._drawShape(this._systemGroup, s);
  }

  _updateGearTransform(gear) {
    const g = this._gearGroups.get(gear.id);
    if (!g) return;
    const rotDeg = (gear.rotation * 180) / Math.PI;
    g.setAttribute('transform',
      `translate(${gear.posX}, ${gear.posY}) rotate(${rotDeg})`
    );
  }

  // ─── Pan & Zoom ──────────────────────────────────────────

  _setupInteraction() {
    let dragging = false;
    let lastX = 0, lastY = 0;

    this.svg.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      this.svg.style.cursor = 'grabbing';
    });

    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      this.viewX += dx / this.zoom;
      this.viewY += dy / this.zoom;
      this._updateTransform();
    });

    window.addEventListener('mouseup', () => {
      dragging = false;
      this.svg.style.cursor = 'grab';
    });

    this.svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.9 : 1.1;
      // Zoom toward mouse position
      const rect = this.svg.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const wx = mx / this.zoom - this.viewX;
      const wy = my / this.zoom - this.viewY;
      this.zoom *= factor;
      this.zoom = Math.max(0.05, Math.min(200, this.zoom));
      this.viewX = mx / this.zoom - wx;
      this.viewY = my / this.zoom - wy;
      this._updateTransform();
    }, { passive: false });

    this.svg.style.cursor = 'grab';
  }

  _updateTransform() {
    this.worldGroup.setAttribute('transform',
      `scale(${this.zoom}, ${-this.zoom}) translate(${this.viewX}, ${this.viewY})`
    );
  }

  /**
   * Center view on the gear train.
   */
  fitView() {
    if (!this.gearTrain || this.gearTrain.gears.length === 0) return;
    const gears = this.gearTrain.gears;
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    for (const g of gears) {
      const r = Math.max(g.dims.tipRadius, g.dims.rootRadius, g.dims.outerRingRadius || 0);
      minX = Math.min(minX, g.posX - r);
      maxX = Math.max(maxX, g.posX + r);
      minY = Math.min(minY, g.posY - r);
      maxY = Math.max(maxY, g.posY + r);
    }
    const rect = this.svg.getBoundingClientRect();
    const w = rect.width || 800;
    const h = rect.height || 600;
    const padding = 1.15;
    const rangeX = (maxX - minX) * padding;
    const rangeY = (maxY - minY) * padding;
    this.zoom = Math.min(w / rangeX, h / rangeY);
    this.zoom = Math.max(0.05, Math.min(200, this.zoom));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    this.viewX = (w / 2) / this.zoom - cx;
    this.viewY = -(h / 2) / this.zoom - cy;
    this._updateTransform();
  }

  // ─── Animation ───────────────────────────────────────────

  startAnimation() {
    if (this.animating) return;
    this.animating = true;
    this.lastTime = null;
    this._tick();
  }

  stopAnimation() {
    this.animating = false;
    if (this._animFrame) {
      cancelAnimationFrame(this._animFrame);
      this._animFrame = null;
    }
  }

  toggleAnimation() {
    if (this.animating) this.stopAnimation();
    else this.startAnimation();
  }

  _tick() {
    if (!this.animating) return;
    this._animFrame = requestAnimationFrame((time) => {
      if (this.lastTime === null) this.lastTime = time;
      const dt = (time - this.lastTime) / 1000; // seconds
      this.lastTime = time;
      this.animTime += dt;

      if (this.gearTrain) {
        const data = this.gearTrain.getRotationSpeeds(this.animSpeed);
        for (let i = 0; i < this.gearTrain.gears.length; i++) {
          const gear = this.gearTrain.gears[i];
          const d = data[i];
          // Orbital motion (e.g., planetary planets)
          if (d.orbit) {
            const o = d.orbit;
            const orbAngle = o.phase + o.speed * this.animTime;
            gear.posX = o.cx + o.r * Math.cos(orbAngle);
            gear.posY = o.cy + o.r * Math.sin(orbAngle);
          }
          gear.rotation = d.meshPhase + d.speed * this.animTime;
          this._updateGearTransform(gear);
        }
      }

      this._tick();
    });
  }

  // ─── For export (clean SVG without UI) ───────────────────

  getExportSVG() {
    if (!this.gearTrain || this.gearTrain.gears.length === 0) return '';
    const gears = this.gearTrain.gears;

    // Compute bounds
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    for (const g of gears) {
      const r = Math.max(g.dims.tipRadius, g.dims.rootRadius, g.dims.outerRingRadius || 0);
      minX = Math.min(minX, g.posX - r);
      maxX = Math.max(maxX, g.posX + r);
      minY = Math.min(minY, g.posY - r);
      maxY = Math.max(maxY, g.posY + r);
    }
    const pad = (maxX - minX) * 0.05;
    const vx = minX - pad;
    const vy = -(maxY + pad); // flip Y
    const vw = maxX - minX + pad * 2;
    const vh = maxY - minY + pad * 2;

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}mm" height="${vh}mm">\n`;
    svg += `<g transform="scale(1,-1)">\n`;

    for (const gear of gears) {
      const rotDeg = (gear.rotation * 180) / Math.PI;
      svg += `  <g transform="translate(${gear.posX},${gear.posY}) rotate(${rotDeg})">\n`;
      svg += `    <path d="${profileToPathD(gear.profile)}" fill="none" stroke="black" stroke-width="${gear.m * 0.05}"/>\n`;
      svg += `  </g>\n`;
    }

    svg += `</g>\n</svg>`;
    return svg;
  }
}

// ─── Helpers ───────────────────────────────────────────────

function createSVGElement(tag) {
  return document.createElementNS(SVG_NS, tag);
}

function profileToPathD(points) {
  if (!points || points.length === 0) return '';
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    d += ` L ${points[i].x} ${points[i].y}`;
  }
  d += ' Z';
  return d;
}
