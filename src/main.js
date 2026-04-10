// main.js — Entry point: wire up GearTrain, Renderer, UI, Types

import './style.css';
import { GearTrain } from './gear-train.js';
import { Renderer } from './renderer.js';
import { UI } from './ui.js';
import { exportSVG, exportDXF } from './exporter.js';
import { TYPES } from './types/registry.js';

// Initialize
const gearTrain = new GearTrain();
const renderer = new Renderer(document.getElementById('viewer'));
renderer.setGearTrain(gearTrain);

const ui = new UI(gearTrain, renderer, { exportSVG, exportDXF });

// Set default type (spur)
const defaultType = TYPES[0];
gearTrain.setType(defaultType);
ui.setType(defaultType);

// Select first element
if (gearTrain.gears.length > 0) {
  ui.selectedGearId = gearTrain.gears[0].id;
}

// Initial render
ui.refresh();
renderer.render();

// Center view after layout settles
requestAnimationFrame(() => {
  renderer.fitView();
});

// Re-render on resize
window.addEventListener('resize', () => {
  renderer.fitView();
});
