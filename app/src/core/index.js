// The app's logic, one namespace: `import * as APP from '../core/index.js'`. Pure functions over plain
// JSON state (shape in state.js). UI code never changes state except through these functions, called
// inside store.act() (lib/store.js) so every change is saved and undoable.
export * from './state.js';
export * from './exercises.js';
export * from './days.js';
export * from './edits.js';
export * from './mesos.js';
export * from './history.js';
export * from './importer.js';
export * from './stopwatch.js';
