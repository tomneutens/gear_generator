// Type registry — exports all available gear/drive types

import spur from './spur.js';
import helical from './helical.js';
import bevel from './bevel.js';
import worm from './worm.js';
import planetary from './planetary.js';
import belt from './belt.js';

// Only spur is fully verified; others are hidden until ready
export const TYPES = [spur /*, helical, bevel, worm, planetary, belt */];

export const TYPE_MAP = Object.fromEntries(TYPES.map(t => [t.id, t]));

export function getType(id) {
  return TYPE_MAP[id] || spur;
}
