// ui.js — Type-aware parameter panels, controls, event binding

import { TYPES } from './types/registry.js';

export class UI {
  constructor(gearTrain, renderer, exporter) {
    this.gearTrain = gearTrain;
    this.renderer = renderer;
    this.exporter = exporter;
    this.selectedGearId = null;
    this.lockedParams = new Map();

    this.typeSelector = document.getElementById('type-selector');
    this.typeDesc = document.getElementById('type-description');
    this.gearListEl = document.getElementById('gear-list');
    this.paramPanel = document.getElementById('param-panel');
    this.derivedPanel = document.getElementById('derived-panel');
    this.ratioPanel = document.getElementById('ratio-panel');
    this.meshPanel = document.getElementById('mesh-panel');
    this.warningsEl = document.getElementById('warnings');

    this._populateTypeSelector();
    this._setupButtons();
    this._setupAnimControls();
    this._setupTooltip();
  }

  get type() { return this.gearTrain.type; }

  _getLockedSet(gearId) {
    if (!this.lockedParams.has(gearId)) this.lockedParams.set(gearId, new Set());
    return this.lockedParams.get(gearId);
  }

  // ─── Type selector ────────────────────────────────────

  _populateTypeSelector() {
    for (const t of TYPES) {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = t.icon + ' ' + t.name;
      this.typeSelector.appendChild(opt);
    }
    this.typeSelector.addEventListener('change', () => {
      const t = TYPES.find(x => x.id === this.typeSelector.value);
      if (!t) return;
      this.gearTrain.setType(t);
      this.lockedParams.clear();
      this.selectedGearId = this.gearTrain.gears.length > 0 ? this.gearTrain.gears[0].id : null;
      this._updateTypeDesc(t);
      this._updateAddRemoveButtons();
      this.refresh();
      this.renderer.render();
      this.renderer.fitView();
    });
  }

  setType(type) {
    this.typeSelector.value = type.id;
    this._updateTypeDesc(type);
    this._updateAddRemoveButtons();
  }

  _updateTypeDesc(t) {
    this.typeDesc.textContent = t.description || '';
  }

  _updateAddRemoveButtons() {
    const t = this.type;
    const addBtn = document.getElementById('btn-add-gear');
    const removeBtn = document.getElementById('btn-remove-gear');
    if (t) {
      addBtn.style.display = t.canAdd ? '' : 'none';
      addBtn.textContent = t.addLabel || '+ Add';
      removeBtn.style.display = t.canRemove ? '' : 'none';
    }
  }

  // ─── Buttons ──────────────────────────────────────────

  _setupButtons() {
    document.getElementById('btn-add-gear').addEventListener('click', () => {
      const gear = this.gearTrain.addGear();
      if (gear) {
        this.selectedGearId = gear.id;
        this.refresh();
        this.renderer.render();
        this.renderer.fitView();
      }
    });

    document.getElementById('btn-remove-gear').addEventListener('click', () => {
      if (this.selectedGearId !== null) {
        this.lockedParams.delete(this.selectedGearId);
        this.gearTrain.removeGear(this.selectedGearId);
        this.selectedGearId = this.gearTrain.gears.length > 0
          ? this.gearTrain.gears[this.gearTrain.gears.length - 1].id
          : null;
        this.refresh();
        this.renderer.render();
        this.renderer.fitView();
      }
    });

    document.getElementById('btn-fit-view').addEventListener('click', () => {
      this.renderer.fitView();
    });

    document.getElementById('btn-export-svg').addEventListener('click', () => {
      this.exporter.exportSVG(this.renderer);
    });

    document.getElementById('btn-export-dxf').addEventListener('click', () => {
      this.exporter.exportDXF(this.gearTrain);
    });

    document.getElementById('chk-ref-circles').addEventListener('change', (e) => {
      this.renderer.showRefCircles = e.target.checked;
      this.renderer.render();
    });
  }

  // ─── Animation controls ───────────────────────────────

  _setupAnimControls() {
    const btnAnim = document.getElementById('btn-animate');
    btnAnim.addEventListener('click', () => {
      this.renderer.toggleAnimation();
      btnAnim.textContent = this.renderer.animating ? '⏸ Pause' : '▶ Animate';
      btnAnim.classList.toggle('active', this.renderer.animating);
    });

    const speedSlider = document.getElementById('anim-speed');
    const speedLabel = document.getElementById('anim-speed-label');
    speedSlider.addEventListener('input', (e) => {
      this.renderer.animSpeed = parseFloat(e.target.value);
      speedLabel.textContent = `${this.renderer.animSpeed.toFixed(1)}x`;
    });
  }

  // ─── Floating tooltip ─────────────────────────────────

  _setupTooltip() {
    this.tooltipEl = document.createElement('div');
    this.tooltipEl.className = 'param-tooltip';
    this.tooltipEl.style.display = 'none';
    document.body.appendChild(this.tooltipEl);

    document.addEventListener('mousemove', (e) => {
      if (this.tooltipEl.style.display === 'none') return;
      this._positionTooltip(e.clientX, e.clientY);
    });
  }

  _showTooltip(anchorEl, tooltipData) {
    let html = `<div class="tt-title">${tooltipData.title || ''}</div>`;
    html += `<div class="tt-desc">${tooltipData.desc}</div>`;
    if (tooltipData.formula) html += `<div class="tt-formula">${tooltipData.formula}</div>`;
    if (tooltipData.diagram) {
      const diag = typeof tooltipData.diagram === 'function' ? tooltipData.diagram() : tooltipData.diagram;
      html += `<div class="tt-diagram-wrap">${diag}</div>`;
    }
    this.tooltipEl.innerHTML = html;
    this.tooltipEl.style.display = 'block';
    const rect = anchorEl.getBoundingClientRect();
    this._positionTooltip(rect.right + 10, rect.top);
  }

  _positionTooltip(x, y) {
    const tt = this.tooltipEl;
    const pad = 12;
    const w = tt.offsetWidth || 260;
    const h = tt.offsetHeight || 150;
    let left = x + pad;
    let top = y;
    if (left + w > window.innerWidth - pad) left = x - w - pad;
    if (top + h > window.innerHeight - pad) top = window.innerHeight - h - pad;
    if (top < pad) top = pad;
    tt.style.left = left + 'px';
    tt.style.top = top + 'px';
  }

  _hideTooltip() { this.tooltipEl.style.display = 'none'; }

  _attachTooltip(el, tooltipData) {
    el.addEventListener('mouseenter', () => this._showTooltip(el, tooltipData));
    el.addEventListener('mouseleave', () => this._hideTooltip());
  }

  // ─── Refresh ──────────────────────────────────────────

  refresh() {
    this._updateAddRemoveButtons();
    this._renderGearList();
    this._renderParamPanel();
    this._renderDerived();
    this._renderRatios();
    this._renderMeshing();
  }

  _renderGearList() {
    this.gearListEl.innerHTML = '';
    const t = this.type;
    for (const gear of this.gearTrain.gears) {
      const item = document.createElement('div');
      item.className = 'gear-list-item' + (gear.id === this.selectedGearId ? ' selected' : '');
      const label = t && t.getElementLabel ? t.getElementLabel(gear) : `Element ${gear.id}`;
      item.innerHTML = `<span class="gear-color-dot" style="background:${gear.color}"></span><span>${label}</span>`;
      item.addEventListener('click', () => {
        this.selectedGearId = gear.id;
        this.refresh();
      });
      this.gearListEl.appendChild(item);
    }
  }

  _renderParamPanel() {
    this.paramPanel.innerHTML = '';
    this.warningsEl.innerHTML = '';
    const t = this.type;
    if (!t) return;

    const gear = this.gearTrain.gears.find(g => g.id === this.selectedGearId);
    if (!gear) {
      this.paramPanel.innerHTML = '<div class="no-selection">Select an element to configure</div>';
      return;
    }

    const locked = this._getLockedSet(gear.id);
    const fields = t.getParamFields(gear);
    const tooltips = t.paramTooltips || {};

    for (const f of fields) {
      const row = document.createElement('div');
      row.className = 'param-row';

      const labelRow = document.createElement('div');
      labelRow.className = 'param-label-row';

      const label = document.createElement('label');
      label.textContent = f.label;
      if (f.unit) label.textContent += ` (${f.unit})`;

      // Lock toggle (only for lockable params)
      const isLockable = !f.readonly && f.key !== 'diameter' && f.key !== 'wormDiameter' && f.key !== 'beta' && f.key !== 'shaftAngle';
      if (isLockable) {
        const lockBtn = document.createElement('button');
        lockBtn.className = 'lock-btn' + (locked.has(f.key) ? ' locked' : '');
        lockBtn.textContent = locked.has(f.key) ? '🔒' : '🔓';
        lockBtn.title = locked.has(f.key) ? 'Locked — click to unlock' : 'Unlocked — click to lock';
        lockBtn.addEventListener('click', () => {
          if (locked.has(f.key)) locked.delete(f.key);
          else locked.add(f.key);
          this._renderParamPanel();
        });
        labelRow.appendChild(lockBtn);
      }

      // Info icon
      const infoIcon = document.createElement('span');
      infoIcon.className = 'info-icon';
      infoIcon.textContent = 'ⓘ';
      if (tooltips[f.key]) this._attachTooltip(infoIcon, tooltips[f.key]);

      labelRow.appendChild(label);
      labelRow.appendChild(infoIcon);

      // Input
      const input = document.createElement('input');
      input.type = 'number';
      input.min = f.min;
      input.max = f.max;
      input.step = f.step;

      const rawVal = t.getParamValue ? t.getParamValue(gear, f.key) : gear[f.key];
      input.value = t.formatParamValue ? t.formatParamValue(f.key, rawVal) : rawVal;

      if (f.readonly) {
        input.readOnly = true;
        input.classList.add('input-locked');
      }
      if (locked.has(f.key)) input.classList.add('input-locked');

      input.addEventListener('change', () => {
        if (f.readonly) return;
        let val = parseFloat(input.value);
        if (isNaN(val)) return;
        val = Math.max(f.min, Math.min(f.max, val));
        if (f.key === 'z') val = Math.round(val);

        // Run through type's constraint solver if available
        if (t.solveConstraints && isLockable) {
          const params = {};
          for (const ff of fields) {
            params[ff.key] = t.getParamValue ? t.getParamValue(gear, ff.key) : gear[ff.key];
          }
          params[f.key] = val;
          const solved = t.solveConstraints(f.key, params, locked);
          if (solved.error) {
            this.warningsEl.innerHTML = '';
            const div = document.createElement('div');
            div.className = 'warning error';
            div.textContent = '⛔ ' + solved.error;
            this.warningsEl.appendChild(div);
            return;
          }
          // Apply solved values
          const changes = {};
          for (const ff of fields) {
            if (ff.key in solved && !ff.readonly) changes[ff.key] = solved[ff.key];
          }
          this.gearTrain.updateGear(gear.id, changes);
        } else {
          this.gearTrain.updateGear(gear.id, { [f.key]: val });
        }

        this.refresh();
        this.renderer.render();
        this.renderer.fitView();
      });

      row.appendChild(labelRow);
      row.appendChild(input);
      this.paramPanel.appendChild(row);
    }

    // Constraint hint
    const constraintKeys = fields.filter(f => !f.readonly && f.key !== 'x' && f.key !== 'diameter' && f.key !== 'wormDiameter' && f.key !== 'beta' && f.key !== 'shaftAngle').map(f => f.key);
    const unlocked = constraintKeys.filter(k => !locked.has(k));
    if (constraintKeys.length > 1) {
      const hint = document.createElement('div');
      hint.className = 'constraint-hint' + (unlocked.length === 0 ? ' warn' : '');
      hint.textContent = unlocked.length > 0
        ? `Auto-adjusts: ${unlocked[0]}`
        : '⚠ All constraint params locked — changes may fail';
      this.paramPanel.appendChild(hint);
    }

    // Validation warnings
    if (gear.validation && !gear.validation.valid) {
      for (const w of gear.validation.warnings) {
        const div = document.createElement('div');
        div.className = 'warning';
        div.textContent = '⚠ ' + w;
        this.warningsEl.appendChild(div);
      }
    }
  }

  _renderDerived() {
    this.derivedPanel.innerHTML = '';
    const t = this.type;
    if (!t) return;
    const gear = this.gearTrain.gears.find(g => g.id === this.selectedGearId);
    if (!gear) return;

    const items = t.getDerivedValues(gear, this.gearTrain.gears);
    const tooltips = t.derivedTooltips || {};

    for (const [label, value] of items) {
      const row = document.createElement('div');
      row.className = 'derived-row';

      const labelSpan = document.createElement('span');
      labelSpan.className = 'derived-label';
      labelSpan.textContent = label;

      if (tooltips[label]) {
        const infoIcon = document.createElement('span');
        infoIcon.className = 'info-icon small';
        infoIcon.textContent = 'ⓘ';
        this._attachTooltip(infoIcon, { title: label, ...tooltips[label] });
        labelSpan.appendChild(infoIcon);
      }

      const valueSpan = document.createElement('span');
      valueSpan.className = 'derived-value';
      valueSpan.textContent = value;

      row.appendChild(labelSpan);
      row.appendChild(valueSpan);
      this.derivedPanel.appendChild(row);
    }
  }

  _renderRatios() {
    this.ratioPanel.innerHTML = '';
    const { pairs, overall, overallLabel } = this.gearTrain.getRatios();
    if (pairs.length === 0) {
      this.ratioPanel.innerHTML = '<div class="no-selection">Add 2+ elements for ratios</div>';
      return;
    }

    for (const p of pairs) {
      const row = document.createElement('div');
      row.className = 'ratio-row';
      const lbl = p.label || `${p.from} → ${p.to}`;
      row.textContent = `${lbl}: ${p.ratio.toFixed(4)} (1:${p.ratio.toFixed(2)})`;
      this.ratioPanel.appendChild(row);
    }
    const oRow = document.createElement('div');
    oRow.className = 'ratio-row overall';
    const oLabel = overallLabel || 'Overall ratio';
    oRow.textContent = `${oLabel}: ${overall.toFixed(4)} (1:${overall.toFixed(2)})`;
    this.ratioPanel.appendChild(oRow);
  }

  _renderMeshing() {
    this.meshPanel.innerHTML = '';
    const status = this.gearTrain.getMeshingStatus();
    if (status.length === 0) return;

    for (const s of status) {
      const row = document.createElement('div');
      row.className = 'mesh-row ' + (s.valid ? 'mesh-ok' : 'mesh-warn');
      const lbl = s.label || `${s.gearA} ↔ ${s.gearB}`;
      row.textContent = s.valid ? `✓ ${lbl}: OK` : `⚠ ${lbl}: ${s.issues.join(', ')}`;
      this.meshPanel.appendChild(row);
    }
  }
}
