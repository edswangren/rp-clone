// Node-only adapter: RP Hypertrophy data export (JSON) -> model inputs.
// progression.js stays standalone; this file is only for Node tools and tests.
//
// Mapping (see SPEC.md §1):
// - Slot key = meso + day position + exercise name. Each meso holds a Map "day|exercise" -> slot.
// - Weeks, days and set positions become 1-based (RP stores 0-based week/position).
// - microRirs is kept as a string; digit 8 marks the deload week (RP.weekInfo).
// - Set status is copied as is ('complete' | 'skipped' | 'ready'); skipped rows have reps -1, and their
//   weight is whatever the user typed (RP's repsTarget on them is recomputed for that weight).
// - The day's bodyweight is copied to every row and is what prescribeWeek wants as bodyweightNow.
// - daysPerWeek = meso.days (falls back to the highest day position seen).
// - Exercises with zero sets in a week are kept: the slot exists and slot.setCounts[week] = 0.
'use strict';
const fs = require('node:fs');

/**
 * Slot key used in meso.slots.
 * @param {number} day  1-based day position
 * @param {string} exercise
 * @returns {string}
 */
function slotKey(day, exercise) {
  return `${day}|${exercise}`;
}

/**
 * One RP set -> one model set record (plus RP's stored targets for comparison).
 * @param {Object} s     raw RP set
 * @param {{week:number, day:number, exercise:string, bodyweight:(number|null)}} ctx
 * @returns {{week:number, day:number, exercise:string, setPos:number, weight:(number|null), reps:(number|null),
 *   status:string, bodyweight:(number|null), weightTarget:(number|null), weightTargetMin:(number|null),
 *   weightTargetMax:(number|null), repsTarget:(number|null), label:(string|null)}}
 */
function mapSet(s, ctx) {
  const v = (x) => (x === undefined ? null : x);
  return {
    week: ctx.week, day: ctx.day, exercise: ctx.exercise, setPos: s.position + 1,
    weight: v(s.weight), reps: v(s.reps), status: s.status, bodyweight: v(ctx.bodyweight),
    weightTarget: v(s.weightTarget), weightTargetMin: v(s.weightTargetMin), weightTargetMax: v(s.weightTargetMax),
    repsTarget: v(s.repsTarget), label: s.progressiveOverload || null,
  };
}

/**
 * One RP meso -> { id, name, sourceMesoId, createdAt, microRirs, daysPerWeek, slots, bodyweights }.
 * slots: Map key -> { key, day, exercise, muscleGroupId, history: set records sorted by week then setPos,
 * setCounts: { [week]: number of RP rows that week, 0 for zero-set appearances } }.
 * bodyweights: { "week|day": bodyweight }.
 * @param {Object} m  raw RP meso
 * @returns {Object}
 */
function mapMeso(m) {
  const slots = new Map();
  const bodyweights = {};
  let maxDay = 0;
  for (const wk of m.weeks || []) {
    for (const d of wk.days || []) {
      const week = d.week + 1;
      const day = d.position + 1;
      maxDay = Math.max(maxDay, day);
      bodyweights[`${week}|${day}`] = d.bodyweight == null ? null : d.bodyweight;
      for (const e of d.exercises || []) {
        const key = slotKey(day, e.name);
        if (!slots.has(key)) slots.set(key, { key, day, exercise: e.name, muscleGroupId: e.muscleGroupId, history: [], setCounts: {} });
        const slot = slots.get(key);
        const sets = e.sets || [];
        slot.setCounts[week] = (slot.setCounts[week] || 0) + sets.length;
        for (const s of sets) slot.history.push(mapSet(s, { week, day, exercise: e.name, bodyweight: d.bodyweight }));
      }
    }
  }
  for (const slot of slots.values()) slot.history.sort((a, b) => a.week - b.week || a.setPos - b.setPos);
  return {
    id: m.id, name: m.name, sourceMesoId: m.sourceMesoId == null ? null : m.sourceMesoId, createdAt: m.createdAt,
    microRirs: String(m.microRirs), daysPerWeek: m.days || maxDay, slots, bodyweights,
  };
}

/**
 * Parse an export (JSON text or already-parsed array) into mapped mesos, oldest first.
 * @param {string|Array<Object>} json
 * @returns {Array<Object>}
 */
function parseExport(json) {
  const raw = typeof json === 'string' ? JSON.parse(json) : json;
  return raw.slice().sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).map(mapMeso);
}

/**
 * Read and parse an export file (rp-training-data.json).
 * @param {string} file
 * @returns {Array<Object>}
 */
function loadExport(file) {
  return parseExport(fs.readFileSync(file, 'utf8'));
}

/**
 * Set records for one slot (empty array when the slot does not exist).
 * @param {Object} meso  mapped meso
 * @param {number} day   1-based day position
 * @param {string} exercise
 * @returns {Array<Object>}
 */
function slotHistory(meso, day, exercise) {
  const slot = meso.slots.get(slotKey(day, exercise));
  return slot ? slot.history : [];
}

/**
 * The meso this one was copied from (RP's sourceMesoId), or null.
 * @param {Array<Object>} mesos  mapped mesos
 * @param {Object} meso
 * @returns {Object|null}
 */
function sourceMesoOf(mesos, meso) {
  if (meso.sourceMesoId == null) return null;
  return mesos.find((m) => m.id === meso.sourceMesoId) || null;
}

/**
 * The day's logged bodyweight (null when unknown).
 * @param {Object} meso
 * @param {number} week  1-based
 * @param {number} day   1-based
 * @returns {number|null}
 */
function bodyweightOn(meso, week, day) {
  const bw = meso.bodyweights[`${week}|${day}`];
  return bw == null ? null : bw;
}

module.exports = { slotKey, mapSet, mapMeso, parseExport, loadExport, slotHistory, sourceMesoOf, bodyweightOn };
