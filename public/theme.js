/* Tema per perangkat. Dimuat di <head> supaya warna sudah benar sejak gambar pertama. */
(function () {
  'use strict';
  const KEY = 'bm-theme';
  const SKINS = [['klasik', 'Klasik', '#0F7350'], ['samudra', 'Samudra', '#1258A8'], ['senja', 'Senja', '#BC4A1F'], ['anggur', 'Anggur', '#8B2159'], ['grafit', 'Grafit', '#2A2A26']];
  const root = document.documentElement;
  const dark = matchMedia('(prefers-color-scheme: dark)');
  let pref = { skin: 'klasik', mode: 'auto', size: 'm', motion: 'on', color: '#7A5C00' };
  try { Object.assign(pref, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}

  // campur dua warna hex; hasilnya tetap hex supaya bisa dipakai grafik
  const mix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
  const lum = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4)).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);

  function apply() {
    const isDark = pref.mode === 'dark' || (pref.mode === 'auto' && dark.matches);
    const vars = ['--accent', '--accent-2', '--accent-fg', '--accent-soft', '--accent-ink'];
    vars.forEach(v => root.style.removeProperty(v));
    if (pref.skin === 'custom' && /^#[0-9a-f]{6}$/i.test(pref.color)) {
      const c = isDark ? mix(pref.color, '#ffffff', .3) : pref.color;
      const values = [c, mix(pref.color, '#000000', .3), lum(c) > .35 ? '#111111' : '#ffffff', mix(c, isDark ? '#101510' : '#fffbf0', .82), mix(c, isDark ? '#ffffff' : '#000000', .35)];
      vars.forEach((v, i) => root.style.setProperty(v, values[i]));
    }
    root.dataset.skin = pref.skin;
    root.dataset.theme = isDark ? 'dark' : 'light';
    root.dataset.size = pref.size;
    root.dataset.motion = pref.motion;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(root).getPropertyValue('--bg').trim() || meta.content;
  }
  function save(patch) {
    Object.assign(pref, patch);
    try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch (e) {}
    apply();
  }
  dark.addEventListener && dark.addEventListener('change', apply);
  apply();

  const seg = (key, items) => `<div class="seg">${items.map(([v, l]) => `<button type="button" data-set="${key}" data-v="${v}" aria-pressed="${pref[key] === v}">${l}</button>`).join('')}</div>`;
  const body = () => `<fieldset><legend>Warna</legend><div class="swatches">${SKINS.map(([k, l, c]) => `<button type="button" class="swatch" data-set="skin" data-v="${k}" aria-pressed="${pref.skin === k}" style="--sw:${c}"><i></i>${l}</button>`).join('')}
      <label class="swatch" aria-pressed="${pref.skin === 'custom'}" style="--sw:${pref.color}"><i></i>Pilih sendiri<input type="color" id="thColor" value="${pref.color}" aria-label="Pilih warna sendiri"></label></div></fieldset>
    <fieldset><legend>Mode</legend>${seg('mode', [['auto', 'Otomatis'], ['light', 'Terang'], ['dark', 'Gelap']])}</fieldset>
    <fieldset><legend>Ukuran teks</legend>${seg('size', [['s', 'Kecil'], ['m', 'Normal'], ['l', 'Besar']])}</fieldset>
    <fieldset><legend>Animasi</legend>${seg('motion', [['on', 'Aktif'], ['off', 'Mati']])}</fieldset>`;

  let sheet = null;
  function draw() {
    const box = sheet.querySelector('[data-body]');
    box.innerHTML = body();
    box.querySelector('#thColor').addEventListener('input', e => {
      save({ skin: 'custom', color: e.target.value });
      e.target.closest('.swatch').style.setProperty('--sw', e.target.value);
      box.querySelectorAll('.swatch').forEach(s => s.setAttribute('aria-pressed', String(s.contains(e.target))));
    });
  }
  function open() {
    if (!sheet) {
      sheet = document.createElement('section');
      sheet.id = 'themeSheet';
      sheet.className = 'panel sheet top2';
      sheet.setAttribute('aria-label', 'Tampilan');
      sheet.hidden = true;
      sheet.innerHTML = '<div class="phead"><h2>Tampilan</h2><button type="button" class="btn ghost sm" data-close>Selesai</button></div><div class="stack" style="gap:18px" data-body></div>';
      sheet.addEventListener('click', e => {
        const b = e.target.closest('[data-set]');
        if (b) { save({ [b.dataset.set]: b.dataset.v }); draw(); }
        if (e.target.closest('[data-close]')) sheet.hidden = true;
      });
      document.body.appendChild(sheet);
    }
    draw();
    sheet.hidden = false;
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-theme-open]')) open(); });
})();
