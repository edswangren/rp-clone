import { hideToast, useToast } from './toast.js';
import './Toast.css';

export function Toast() {
  const t = useToast();
  if (!t) return null;
  return (
    <div id="toast" key={t.id}>
      <span>{t.msg}</span>
      {t.undo && <button onClick={() => { hideToast(); t.undo(); }}>Undo</button>}
    </div>
  );
}
