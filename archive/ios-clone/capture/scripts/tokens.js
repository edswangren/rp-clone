async () => {
  await document.fonts.ready;
  const root = getComputedStyle(document.documentElement), vars = {};
  for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules; } catch { continue; } // cross-origin sheet
    const walk = rs => { for (const r of rs) { if (r.cssRules) walk(r.cssRules);
      if (r.style) for (const p of r.style) if (p.startsWith('--')) (vars[p] ??= new Set()).add(`${r.selectorText ?? r.conditionText ?? ''} => ${r.style.getPropertyValue(p).trim()}`); } };
    walk(rules); }
  const props = ['color','background-color','border-top-color','font-family','font-size','font-weight','line-height','letter-spacing','border-radius','box-shadow','padding','gap','text-transform'];
  const hist = Object.fromEntries(props.map(p => [p, {}]));
  for (const el of document.querySelectorAll('body *')) { const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el); for (const p of props) { const v = cs.getPropertyValue(p); hist[p][v] = (hist[p][v] ?? 0) + 1; } }
  const sort = o => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]));
  return { url: location.href, scheme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    viewport: [innerWidth, innerHeight, devicePixelRatio],
    rootVars: Object.fromEntries(Object.keys(vars).map(k => [k, root.getPropertyValue(k).trim()])),
    varDefinitions: Object.fromEntries(Object.entries(vars).map(([k, s]) => [k, [...s]])),
    fonts: [...document.fonts].map(f => `${f.family} ${f.weight} ${f.style} ${f.status}`),
    usage: Object.fromEntries(props.map(p => [p, sort(hist[p])])) };
}
