// gear-train.js — Type-aware drive system manager

let nextId = 1;

export class GearTrain {
  constructor() {
    /** @type {any[]} */
    this.gears = [];
    this.type = null;
    this.onChange = null;
  }

  _notify() {
    if (this.onChange) this.onChange();
  }

  /**
   * Set the active drive type and optionally initialize with default elements.
   */
  setType(type, addDefaults = true) {
    this.type = type;
    this.gears = [];
    if (addDefaults) {
      const defaults = type.getDefaultElements ? type.getDefaultElements() : [{}];
      for (const d of defaults) {
        this._addElementInternal(d);
      }
    }
    this._recompute();
    this._notify();
  }

  addGear(params = {}) {
    if (!this.type) return null;
    const gear = this._addElementInternal(params);
    this._recompute();
    this._notify();
    return gear;
  }

  _addElementInternal(params) {
    const raw = this.type.createElement(params, this.gears);
    const gear = {
      id: nextId++,
      posX: 0,
      posY: 0,
      rotation: 0,
      meshPhase: 0,
      profile: null,
      dims: null,
      validation: null,
      extraShapes: [],
      ...raw,
    };
    this._updateProfile(gear);
    this.gears.push(gear);
    return gear;
  }

  removeGear(id) {
    const idx = this.gears.findIndex(g => g.id === id);
    if (idx < 0) return;

    // For types with minimum elements, don't remove below min
    if (this.type.minElements && this.gears.length <= this.type.minElements) return;

    // For planetary, don't remove sun or ring
    const el = this.gears[idx];
    if (el.elementType === 'sun' || el.elementType === 'ring') return;

    this.gears.splice(idx, 1);
    this._recompute();
    this._notify();
  }

  updateGear(id, changes) {
    const gear = this.gears.find(g => g.id === id);
    if (!gear) return;
    Object.assign(gear, changes);
    this._updateProfile(gear);

    // Propagate shared params
    if (this.type.propagateParams) {
      const toPropagate = {};
      let needsUpdate = false;
      for (const key of this.type.propagateParams) {
        if (key in changes) {
          toPropagate[key] = changes[key];
          needsUpdate = true;
        }
      }
      if (needsUpdate) {
        for (const g of this.gears) {
          if (g.id !== id) {
            Object.assign(g, toPropagate);
            this._updateProfile(g);
          }
        }
      }
    }

    // Type-specific post-update hook (e.g., planetary constraint maintenance)
    if (this.type.afterUpdate) {
      this.type.afterUpdate(id, this.gears);
      // Re-update profiles after constraint maintenance
      for (const g of this.gears) {
        this._updateProfile(g);
      }
    }

    this._recompute();
    this._notify();
  }

  _updateProfile(gear) {
    if (!this.type) return;
    const result = this.type.generateProfile(gear);
    gear.profile = result.profile;
    gear.dims = result.dims;
    gear.extraShapes = result.extraShapes || [];
    gear.validation = this.type.validate(gear, this.gears);
  }

  _recompute() {
    if (!this.type) return;
    this.type.computePositions(this.gears);
    this.type.computeMeshPhases(this.gears);
  }

  getRatios() {
    if (!this.type) return { pairs: [], overall: 1 };
    return this.type.getRatios(this.gears);
  }

  getRotationSpeeds(baseSpeed = 1) {
    if (!this.type) return [];
    return this.type.getRotationSpeeds(this.gears, baseSpeed);
  }

  getMeshingStatus() {
    if (!this.type) return [];
    return this.type.getMeshingStatus(this.gears);
  }

  /** Get system-level shapes (e.g., belt lines) */
  getSystemShapes() {
    if (this.type && this.type.getSystemShapes) {
      return this.type.getSystemShapes(this.gears);
    }
    return [];
  }
}
