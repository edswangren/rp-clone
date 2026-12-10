// #/settings: backup export/import and a link to the exercise library. Export goes through the iOS
// shell's native bridge when present, else the share sheet, else a download.
import * as APP from '../core/index.js';
import { getMeta, getState, replaceState, setMeta } from '../lib/store.js';
import { forgetFolder, native, onStorageChange, pickFolder, storageInfo } from '../lib/storage.js';
import { syncTime } from '../lib/format.js';
import { useEffect, useState } from 'preact/hooks';
import { go, href } from '../lib/router.js';
import { Icon } from '../ui/icons.jsx';
import { TopBar } from '../ui/TopBar.jsx';
import { confirm } from '../ui/sheets.jsx';
import { toast } from '../ui/toast.js';
import './Settings.css';

function exportBackup() {
  const json = JSON.stringify(getState(), null, 1);
  const name = 'rp-clone-backup-' + APP.today() + '.json';
  const mark = () => setMeta('lastExport', APP.today());
  if (native) { native.exportFile(name, json); mark(); return; }
  const file = typeof File !== 'undefined' ? new File([json], name, { type: 'application/json' }) : null;
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: name }).then(mark).catch(() => {});
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  mark();
}

async function importBackup(e) {
  const input = e.currentTarget;
  const file = input.files && input.files[0];
  if (!file) return;
  const text = await file.text();
  input.value = ''; // choosing the same file again fires change again
  let next;
  try { next = APP.loadState(JSON.parse(text)); } catch (err) { toast(err.message || 'Could not read that file.'); return; }
  confirm('Replace all data on this device with ' + next.mesos.length + ' mesos from ' + file.name + '?', 'Replace', () => {
    replaceState(next, 'Imported.');
    go(href.today());
  });
}

// The data folder (iOS shell only): the state file is also kept in a folder the user picks in Files
// (iCloud Drive, Google Drive, ...). Hidden on the web and in shells without the bridge call.
function DataFolder() {
  const [info, setInfo] = useState(storageInfo);
  useEffect(() => onStorageChange(setInfo), []);
  if (!info || !native.pickFolder) return null;
  const stop = () => confirm('Stop saving to ' + info.folder + '? Data stays on this phone and in the folder.', 'Stop', forgetFolder);
  const sub = info.error ? <div class="sub bad">{info.error}</div>
    : info.folder ? <div class="sub">{info.folder}. {info.lastSync ? 'Synced ' + syncTime(info.lastSync) + '.' : 'Not synced yet.'}</div>
      : <div class="sub">Keep the data file in a folder in Files (iCloud Drive or another provider), not only on this phone.</div>;
  return (
    <div class="item">
      <div class="grow">Data folder{sub}</div>
      <div class="btns">
        {info.folder && <button class="btn" onClick={stop}>Stop</button>}
        <button class="btn" onClick={pickFolder}>{info.folder ? 'Change' : 'Choose'}</button>
      </div>
    </div>
  );
}

export function Settings() {
  const md = getMeta();
  const count = APP.libraryEntries(getState()).length;
  return (
    <>
      <TopBar title="Settings" plain />
      <h2>Backup</h2>
      <div class="list">
        <DataFolder />
        <div class="item">
          <div class="grow">
            Export backup
            <div class="sub">
              {md.lastExport ? 'Last export ' + md.lastExport : 'Never exported'}.{' '}
              {native ? 'Saved continuously to ' + native.where + '.' : 'Data lives only on this device.'}
            </div>
          </div>
          <button class="btn" onClick={exportBackup}>Export</button>
        </div>
        <div class="item">
          <div class="grow">Import backup<div class="sub">Replaces everything on this device.</div></div>
          <label class="btn">Import<input type="file" accept=".json,application/json" hidden onChange={importBackup} /></label>
        </div>
      </div>
      <h2>Workout</h2>
      <div class="list">
        <div class="item">
          <div class="grow">Confetti<div class="sub">Celebrate each set that hits its rep target.</div></div>
          <button class={'switch' + (md.confetti ? ' on' : '')} role="switch" aria-checked={md.confetti ? 'true' : 'false'}
            aria-label="Confetti" onClick={() => setMeta('confetti', !md.confetti)}><span /></button>
        </div>
      </div>
      <h2>Exercises</h2>
      <div class="list">
        <a class="item link" href={href.library()}>
          <div class="grow">Exercise library<div class="sub">{count} exercises. Search, history, custom names.</div></div>
          <span class="chev"><Icon name="chevron" /></span>
        </a>
      </div>
      <p class="muted page">
        Targets follow the progression model in this repo (one step harder per week ≈ +1 rep ≈ −1 RIR ≈ +2.5% load).
        Undo: the workout menu or the toast after a change.
      </p>
    </>
  );
}
