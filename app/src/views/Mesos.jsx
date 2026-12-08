// #/mesos: every mesocycle, newest first. Tap one to open its next (or last) day; the kebab menu makes it
// current, renames, starts a new meso from it, ends/reopens or deletes it. "+" starts a new meso.
import * as APP from '../core/index.js';
import { act, getState } from '../lib/store.js';
import { go, href } from '../lib/router.js';
import { longDate } from '../lib/format.js';
import { Icon } from '../ui/icons.jsx';
import { TopBar } from '../ui/TopBar.jsx';
import { confirm, menu, prompt } from '../ui/sheets.jsx';

function newMenu() {
  const state = getState();
  const cur = state.currentMesoId ? APP.getMeso(state, state.currentMesoId) : null;
  menu('New meso', [
    { label: 'From ' + (cur ? cur.name : 'current meso'), disabled: !cur, fn: () => go(href.newMeso(cur.id)) },
    { label: 'Blank', fn: () => go(href.newMeso()) },
  ]);
}

function mesoMenu(id) {
  const state = getState();
  const m = APP.getMeso(state, id);
  menu(m.name, [
    { label: 'Make current', disabled: id === state.currentMesoId, fn: () => act((st) => { APP.makeCurrent(st, id); }) },
    { label: 'Rename', fn: () => prompt('Name', m.name, (v) => act((st) => APP.renameMeso(st, id, v))) },
    { label: 'New meso from this', fn: () => go(href.newMeso(id)) },
    m.endedAt
      ? { label: 'Reopen meso', fn: () => act((st) => { APP.setEnded(st, id, false); }) }
      : { label: 'End meso', fn: () => act((st) => { APP.setEnded(st, id, true); }) },
    { label: 'Delete meso', danger: true,
      fn: () => confirm('Delete ' + m.name + ' and all its logged sets?', 'Delete',
        () => act((st) => { APP.deleteMeso(st, id); }, { undoToast: 'Meso deleted.' })) },
  ]);
}

function MesoItem({ meso, current }) {
  const cur = APP.currentDay(meso);
  const to = cur || { week: APP.weekCount(meso), day: meso.daysPerWeek };
  let status = null;
  if (current) status = <span class="badge">Current</span>;
  else if (meso.endedAt || !cur) {
    status = (
      <span class="donemark" title={meso.endedAt ? 'Ended ' + longDate(meso.endedAt) : 'Complete'}><Icon name="check" /></span>
    );
  }
  return (
    <div class="item">
      <a class="grow" href={href.day(meso.id, to.week, to.day)}>
        <div class="title">{meso.name}</div>
        <div class="sub caps"><b>{APP.weekCount(meso)}</b> weeks - <b>{meso.daysPerWeek}</b> days/week</div>
      </a>
      {status}
      <button class="icon" aria-label="Meso menu" onClick={() => mesoMenu(meso.id)}><Icon name="kebab" /></button>
    </div>
  );
}

export function Mesos() {
  const state = getState();
  return (
    <>
      <TopBar title="Mesocycles" plain>
        <button class="icon" aria-label="New meso" onClick={newMenu}><Icon name="plus" /></button>
      </TopBar>
      {state.mesos.length ? (
        <div class="list first">
          {state.mesos.slice().reverse().map((m) => <MesoItem key={m.id} meso={m} current={m.id === state.currentMesoId} />)}
        </div>
      ) : (
        <div class="empty">No mesocycles yet.<br /><br /><a class="btn primary" href={href.newMeso()}>New meso</a></div>
      )}
    </>
  );
}
