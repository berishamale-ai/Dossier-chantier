/* Dossier de chantier – application (PWA) */
'use strict';
{
const VERSION = '1.2.2';
const ABSENT = 'Le client ou son représentant n\'était pas présent pour la signature. Le présent rapport lui est transmis pour information.';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad2 = n => String(n).padStart(2, '0');
const today = () => { const t = new Date(); return `${t.getFullYear()}-${pad2(t.getMonth()+1)}-${pad2(t.getDate())}`; };
const fdate = v => { const p = (v || '').split('-'); return p.length === 3 ? `${p[2]}.${p[1]}.${p[0]}` : (v || ''); };
const nowTxt = () => { const t = new Date(); return `${fdate(today())} à ${pad2(t.getHours())}:${pad2(t.getMinutes())}`; };
const clean = s => String(s || '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...');
const coarse = matchMedia('(pointer:coarse)').matches;
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

/* ---------- contenu de base ---------- */
const TASKS = [
  ['Préparation', ['Livraison et contrôle du matériel', 'Protection des lieux (sols, meubles)', "Démontage de l'ancien plan / ancienne cuisine", 'Contrôle niveau et aplomb des meubles']],
  ['Plan de travail', ['Pose du plan de travail', 'Pose du retour / angle', 'Collage et finition des joints', 'Découpe évier', "Pose et fixation de l'évier", 'Découpe plaque de cuisson / vitrocéramique', 'Perçage robinetterie', 'Pose de la crédence', 'Pose des chants / rebords / plinthes', 'Joints silicone périphériques']],
  ['Cuisine et raccordements', ['Montage des meubles bas / hauts', 'Réglage des portes, tiroirs et façades', 'Pose des électroménagers', 'Pose de la hotte et évacuation', 'Raccordement sanitaire (évier, robinet, lave-vaisselle)', 'Raccordement électrique (plaque, four, hotte)', 'Essais de fonctionnement']],
  ['Fin de chantier', ['Nettoyage et évacuation des déchets', "Explications d'entretien au client", 'Remise des notices et garanties']]
];
const ST = { 'Conforme': [30,138,60], 'Défaut': [198,40,40], 'Information': [90,106,138] };
const STATUS = { brouillon: 'Brouillon', signe: 'Validé', envoye: 'Envoyé' };
const F = ['affaire','rapport','client','adresse','date','auteur','entreprise','email','travaux','reserves','prochaine','signom','dest','subj','body'];
const ME = ['auteur','entreprise','email'];
const LOCKED_OK = ['dest','subj','body'];   // champs modifiables après verrouillage

/* ---------- stockage local ---------- */
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
let me = ls.get('chantier-me', {});
let TPL = ls.get('chantier-tpl', {});

let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open('chantier', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('dossiers', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('dossiers', mode); const st = t.objectStore('dossiers');
    const out = fn(st); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error);
  });
}
const dbAll = () => tx('readonly', s => s.getAll());
const dbGet = id => tx('readonly', s => s.get(id));
const dbPut = o => tx('readwrite', s => s.put(o));
const dbDel = id => tx('readwrite', s => s.delete(id));
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ---------- état ---------- */
let D = null;            // dossier ouvert
let saveT = null, warned = false, dl = null;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function newDossier(base) {
  return {
    id: uid(), created: Date.now(), updated: Date.now(), status: 'brouillon', locked: false,
    affaire: '', rapport: '', rapportAuto: true, client: '', adresse: '', date: today(),
    auteur: me.auteur || '', entreprise: me.entreprise || '', email: me.email || '',
    tasks: [], travaux: '', reserves: '', prochaine: '', photos: [],
    clientPresent: false, signom: '', sig: null, sigAr: 0, sigAt: '', hash: '', sentAt: '',
    dest: '', subj: '', body: '', edited: false, ...(base || {})
  };
}

function scheduleSave() {
  if (!D) return;
  D.updated = Date.now();
  $('saved').textContent = 'Enregistrement…';
  clearTimeout(saveT);
  saveT = setTimeout(saveNow, 400);
}
async function saveNow() {
  clearTimeout(saveT);
  if (!D) return;
  try { await dbPut(D); $('saved').textContent = 'Enregistré'; }
  catch (e) { $('saved').textContent = 'Non enregistré : mémoire pleine ?'; }
}

/* ---------- navigation ---------- */
function showList() {
  if (D) saveNow();
  closeCam();
  D = null;
  $('vEdit').hidden = true; $('vList').hidden = false; $('backBtn').hidden = true;
  $('hsub').textContent = 'Mes dossiers';
  if (location.hash) history.replaceState(null, '', location.pathname);
  renderList(); scrollTo(0, 0);
}
async function openDossier(id) {
  const d = await dbGet(id);
  if (!d) { showList(); return; }
  D = d; warned = false;
  if (D.clientPresent === undefined) D.clientPresent = !!D.sig;
  $('vList').hidden = true; $('vEdit').hidden = false; $('backBtn').hidden = false;
  if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
  fill(); renderPhotos(); drawSig(); applyLock(); scrollTo(0, 0);
  $('msg').textContent = ''; $('iosSteps').hidden = true; $('saved').textContent = 'Enregistré';
}
$('backBtn').addEventListener('click', showList);
window.addEventListener('popstate', () => { if (!location.hash && D) showList(); });

/* ---------- liste ---------- */
async function renderList() {
  let all = [];
  try { all = await dbAll(); } catch (e) { $('dlist').innerHTML = '<div class="empty">Stockage indisponible sur ce navigateur (navigation privée ?).</div>'; return; }
  all.sort((a, b) => b.updated - a.updated);
  const q = $('search').value.trim().toLowerCase();
  const rows = all.filter(d => !q || [d.affaire, d.client, d.adresse].join(' ').toLowerCase().includes(q));
  $('dlist').innerHTML = rows.length ? rows.map(d => {
    const st = d.status === 'envoye' ? 'envoye' : d.status === 'signe' ? 'signe' : 'brouillon';
    const title = [d.affaire ? 'Affaire ' + d.affaire : 'Sans n° d\'affaire', d.rapport ? 'rapport ' + d.rapport : ''].filter(Boolean).join(' · ');
    return `<div class="dcard"><div class="l1"><b>${esc(title)}</b><span class="chip ${st}">${STATUS[st]}${st === 'envoye' && d.sentAt ? ' le ' + esc(d.sentAt.split(' à ')[0]) : ''}</span></div>
      <div class="meta">${esc(d.client || 'Client non renseigné')} · ${esc(fdate(d.date))} · ${d.photos.length} photo(s)</div>
      ${d.adresse ? `<div class="meta">${esc(d.adresse)}</div>` : ''}
      <div class="acts2"><button data-open="${esc(d.id)}">Ouvrir</button><button class="sec" data-dup="${esc(d.id)}">Nouveau rapport</button><button class="sec danger" data-del="${esc(d.id)}">Supprimer</button></div></div>`;
  }).join('') : `<div class="empty">${q ? 'Aucun dossier trouvé.' : 'Aucun dossier. Touchez « + Nouveau dossier ».'}</div>`;
  backupInfo(all.length);
}
$('search').addEventListener('input', renderList);
$('newBtn').addEventListener('click', async () => { const d = newDossier(); await dbPut(d); openDossier(d.id); });
$('dlist').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.open) openDossier(b.dataset.open);
  if (b.dataset.dup) { const src = await dbGet(b.dataset.dup); if (src) { const d = await nextReport(src); openDossier(d.id); } }
  if (b.dataset.del) {
    if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Confirmer la suppression'; setTimeout(() => { b.dataset.ok = ''; b.textContent = 'Supprimer'; }, 4000); return; }
    await dbDel(b.dataset.del); renderList();
  }
});
async function nextReport(src) {
  const d = newDossier({ affaire: src.affaire, client: src.client, adresse: src.adresse, dest: src.dest });
  d.rapport = String(await reportNo(d.affaire, d.id));
  await dbPut(d); return d;
}
async function reportNo(affaire, selfId) {
  if (!affaire) return '';
  const all = await dbAll();
  const nums = all.filter(x => x.id !== selfId && (x.affaire || '').trim().toLowerCase() === affaire.trim().toLowerCase()).map(x => parseInt(x.rapport, 10) || 0);
  return (nums.length ? Math.max(...nums) : 0) + 1;
}

/* ---------- sauvegarde ---------- */
const BK_DAYS = 30;
function backupInfo(n) {
  const last = ls.get('chantier-lastbackup', 0);
  const days = last ? Math.floor((Date.now() - last) / 86400000) : null;
  $('bkInfo').textContent = last ? `Dernière sauvegarde : ${new Date(last).toLocaleDateString('fr-CH')} (il y a ${days} jour${days > 1 ? 's' : ''}).` : 'Aucune sauvegarde faite sur cet appareil.';
  const warn = n > 0 && (!last || days >= BK_DAYS);
  $('bkWarn').hidden = !warn;
  if (warn) $('bkWarnTxt').textContent = last ? `Dernière sauvegarde il y a ${days} jours : pensez à sauvegarder vos ${n} dossier(s).` : `Vos ${n} dossier(s) ne sont pas encore sauvegardés.`;
}
async function exportBackup() {
  const all = await dbAll();
  if (!all.length) { $('bkMsg').textContent = 'Aucun dossier à sauvegarder.'; return; }
  const data = { app: 'dossier-chantier', format: 1, version: VERSION, exported: new Date().toISOString(), me, tpl: TPL, dossiers: all };
  const name = `Sauvegarde chantier ${fdate(today())}.json`;
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const mb = (blob.size / 1048576).toFixed(1);
  const file = new File([blob], name, { type: 'application/json' });
  let done = false;
  if (canShareFiles && !framed && coarse) {
    try { if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); done = true; } }
    catch (e) { if (e.name === 'AbortError') { $('bkMsg').textContent = 'Sauvegarde annulée.'; return; } }
  }
  if (!done) {
    if (dl) { try { await dl.save({ filename: name, data: blob }); } catch (e) { $('bkMsg').textContent = 'Enregistrement annulé.'; return; } }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  }
  ls.set('chantier-lastbackup', Date.now());
  $('bkMsg').textContent = `Sauvegarde créée : ${all.length} dossier(s), ${mb} Mo.${coarse ? ' Choisissez « Enregistrer dans Fichiers » (iCloud Drive ou OneDrive).' : ''}`;
  backupInfo(all.length);
}
async function importBackup(file) {
  $('bkMsg').textContent = 'Lecture de la sauvegarde…';
  let data;
  try { data = JSON.parse(await file.text()); } catch (e) { $('bkMsg').textContent = 'Fichier illisible : ce n\'est pas une sauvegarde de l\'app.'; return; }
  if (!data || data.app !== 'dossier-chantier' || !Array.isArray(data.dossiers)) { $('bkMsg').textContent = 'Ce fichier n\'est pas une sauvegarde « Dossier de chantier ».'; return; }
  const cur = new Map((await dbAll()).map(d => [d.id, d]));
  let added = 0, updated = 0, same = 0;
  for (const d of data.dossiers) {
    if (!d || !d.id || !Array.isArray(d.photos)) continue;
    const old = cur.get(d.id);
    const fixed = { ...newDossier(), ...d };
    if (!old) { await dbPut(fixed); added++; }
    else if ((d.updated || 0) > (old.updated || 0)) { await dbPut(fixed); updated++; }
    else same++;
  }
  if (data.tpl && typeof data.tpl === 'object') {
    for (const [g, l] of Object.entries(data.tpl)) if (Array.isArray(l)) TPL[g] = [...new Set([...(TPL[g] || []), ...l])];
    ls.set('chantier-tpl', TPL);
  }
  if (data.me && !me.auteur) { me = { ...data.me, ...Object.fromEntries(Object.entries(me).filter(([, v]) => v)) }; ls.set('chantier-me', me); }
  $('bkMsg').textContent = `Sauvegarde importée : ${added} ajouté(s), ${updated} mis à jour, ${same} déjà présent(s).`;
  renderList();
}
$('bkExp').addEventListener('click', exportBackup);
$('bkWarnBtn').addEventListener('click', exportBackup);
$('bkFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) importBackup(f); });

/* ---------- formulaire ---------- */
function fill() {
  F.forEach(k => { $(k).value = D[k] || ''; });
  $('present').checked = !!D.clientPresent; $('sigArea').hidden = !D.clientPresent; $('absentTxt').hidden = !!D.clientPresent; $('absentTxt').textContent = ABSENT;
  renderTasks(); auto(); statusLine();
}
F.forEach(k => $(k).addEventListener('input', async () => {
  if (!D) return;
  D[k] = $(k).value;
  if (ME.includes(k)) { me[k] = D[k]; ls.set('chantier-me', me); }
  if (k === 'subj' || k === 'body') D.edited = true;
  if (k === 'rapport') D.rapportAuto = false;
  if (k === 'affaire' && D.rapportAuto) { const n = await reportNo(D.affaire, D.id); D.rapport = String(n || ''); $('rapport').value = D.rapport; }
  auto(); scheduleSave();
}));
$('regen').addEventListener('click', () => { D.edited = false; auto(); scheduleSave(); });

const mails = t => [...new Set((String(t).match(/[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []).map(m => m.toLowerCase()))];
['dest', 'email'].forEach(k => {
  const el = $(k);
  el.addEventListener('paste', e => {
    const t = e.clipboardData && e.clipboardData.getData('text'); if (!t) return;
    const m = mails(t); if (!m.length) return; e.preventDefault();
    const cur = k === 'dest' ? mails(el.value) : [];
    el.value = [...new Set([...cur, ...m])].slice(0, k === 'email' ? 1 : 50).join(', ');
    el.dispatchEvent(new Event('input'));
  });
  el.addEventListener('blur', () => {
    const m = mails(el.value);
    if (m.length && el.value.trim() !== m.join(', ')) { el.value = (k === 'email' ? m.slice(0, 1) : m).join(', '); el.dispatchEvent(new Event('input')); }
  });
});

function sentBtn() {
  const b = $('sentBtn'), on = D.status === 'envoye';
  b.textContent = on ? '✓ Envoyé le ' + (D.sentAt || '') : 'Marquer comme envoyé';
  b.classList.toggle('done', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
}
function statusLine() {
  if (!D) return;
  sentBtn();
  const st = D.status === 'envoye' ? 'envoye' : D.status === 'signe' ? 'signe' : 'brouillon';
  $('stLine').innerHTML = `<span class="chip ${st}">${STATUS[st]}</span> ${D.locked ? (D.clientPresent ? 'Verrouillé – signé le ' + esc(D.sigAt) : 'Verrouillé le ' + esc(D.lockAt || '')) : 'En cours de saisie'}${D.sentAt ? ' · envoyé le ' + esc(D.sentAt) : ''}`;
  $('hsub').textContent = [D.affaire ? 'Affaire ' + D.affaire : 'Nouveau dossier', D.rapport ? 'rapport ' + D.rapport : ''].filter(Boolean).join(' · ');
}

/* ---------- travaux ---------- */
const item = (t, gi) => `<label><input type="checkbox" value="${esc(t)}"${D.tasks.includes(t) ? ' checked' : ''}><span>${esc(t)}</span>${gi != null ? `<button type="button" class="rm" data-rmg="${gi}" data-t="${esc(t)}" aria-label="Retirer ce point">✕</button>` : ''}</label>`;
function renderTasks() {
  const extra = D.tasks.filter(t => !TASKS.some(g => g[1].includes(t)) && !Object.values(TPL).flat().includes(t));
  $('tasks').innerHTML = TASKS.map(([g, l], gi) => `<h3>${esc(g)}</h3><div class="chk">${l.map(t => item(t)).join('')}${(TPL[gi] || []).map(t => item(t, gi)).join('')}${gi === TASKS.length - 1 ? extra.map(t => item(t)).join('') : ''}</div>
    <div class="addpt"><input data-ng="${gi}" placeholder="Ajouter un point de contrôle…" aria-label="Ajouter un point de contrôle : ${esc(g)}"><button type="button" class="sec" data-addg="${gi}">+ Ajouter</button></div>`).join('');
  applyLock();
}
function addPoint(gi) {
  const inp = $('tasks').querySelector(`[data-ng="${gi}"]`); const t = inp.value.trim().replace(/\s+/g, ' '); if (!t) return;
  const all = [...TASKS.flatMap(x => x[1]), ...Object.values(TPL).flat()];
  if (!all.includes(t)) { (TPL[gi] = TPL[gi] || []).push(t); ls.set('chantier-tpl', TPL); }
  if (!D.tasks.includes(t)) D.tasks.push(t);
  renderTasks(); auto(); scheduleSave(); $('tasks').querySelector(`[data-ng="${gi}"]`).focus();
}
$('tasks').addEventListener('click', e => {
  const a = e.target.closest('[data-addg]'); if (a) { addPoint(+a.dataset.addg); return; }
  const r = e.target.closest('[data-rmg]');
  if (r) { e.preventDefault(); const gi = r.dataset.rmg, t = r.dataset.t; TPL[gi] = (TPL[gi] || []).filter(x => x !== t); ls.set('chantier-tpl', TPL); D.tasks = D.tasks.filter(x => x !== t); renderTasks(); auto(); scheduleSave(); }
});
$('tasks').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.ng != null) { e.preventDefault(); addPoint(+e.target.dataset.ng); } });
$('tasks').addEventListener('change', e => { if (e.target.type !== 'checkbox') return; D.tasks = [...$('tasks').querySelectorAll('input:checked')].map(i => i.value); auto(); scheduleSave(); });

/* ---------- photos ---------- */
const MAXP = 30;
function renderPhotos() {
  const P = D.photos;
  $('list').innerHTML = P.length ? P.map((p, i) => `<div class="card"><img src="${p.src}" alt="Photo ${i + 1}"><div>
    <div class="top">Photo ${i + 1}<select data-s="${i}" aria-label="Statut photo ${i + 1}">${Object.keys(ST).map(k => `<option${k === p.s ? ' selected' : ''}>${k}</option>`).join('')}</select><button class="sec" data-rm="${i}">Supprimer</button></div>
    <textarea rows="3" data-i="${i}" placeholder="Commentaire" aria-label="Commentaire photo ${i + 1}">${esc(p.c)}</textarea></div></div>`).join('')
    : '<div class="empty">Aucune photo</div>';
  applyLock();
}
$('list').addEventListener('input', e => { const d = e.target.dataset; if (d.i != null) { D.photos[d.i].c = e.target.value; auto(); scheduleSave(); } });
$('list').addEventListener('change', e => { const d = e.target.dataset; if (d.s != null) { D.photos[d.s].s = e.target.value; auto(); scheduleSave(); } });
$('list').addEventListener('click', e => {
  const b = e.target.closest('[data-rm]'); if (!b) return;
  if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Confirmer'; setTimeout(() => { b.dataset.ok = ''; b.textContent = 'Supprimer'; }, 3000); return; }
  D.photos.splice(+b.dataset.rm, 1); renderPhotos(); auto(); scheduleSave();
});
async function load(file) {
  const url = URL.createObjectURL(file); const img = new Image(); img.src = url; await img.decode();
  const s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)); const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url); return { src: c.toDataURL('image/jpeg', .72), w: c.width, h: c.height, c: '', s: 'Information' };
}
async function addFiles(fs) {
  if (!D || D.locked) return;
  fs = fs.filter(f => f && (f.type || '').startsWith('image/'));
  for (const f of fs) {
    if (D.photos.length >= MAXP) { $('camMsg').textContent = `Maximum ${MAXP} photos par rapport : créez un nouveau rapport pour la suite.`; $('camMsg').hidden = false; break; }
    try { D.photos.push(await load(f)); } catch (err) { $('camMsg').textContent = 'Image illisible : ' + f.name; $('camMsg').hidden = false; }
  }
  renderPhotos(); auto(); await saveNow();
  const t = $('list').lastElementChild && $('list').lastElementChild.querySelector('textarea'); if (t && fs.length) t.focus();
}
const onPick = e => { const fs = [...e.target.files]; e.target.value = ''; addFiles(fs); };
$('cam').addEventListener('change', onPick); $('gal').addEventListener('change', onPick);
const dz = $('drop');
['dragenter', 'dragover'].forEach(k => dz.addEventListener(k, e => { e.preventDefault(); dz.classList.add('on'); }));
['dragleave', 'drop'].forEach(k => dz.addEventListener(k, () => dz.classList.remove('on')));
dz.addEventListener('drop', e => { e.preventDefault(); addFiles([...e.dataTransfer.files]); });
document.addEventListener('paste', e => {
  if (!D) return;
  const fs = [...((e.clipboardData && e.clipboardData.items) || [])].filter(i => i.kind === 'file').map(i => i.getAsFile()).filter(Boolean);
  if (fs.length) { e.preventDefault(); addFiles(fs); }
});
// webcam du PC
let stream = null, shots = 0;
async function openCam() {
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }); }
  catch (e) { $('camMsg').textContent = 'Caméra du PC inaccessible (pas de webcam ou accès refusé). Choisissez une photo existante.'; $('camMsg').hidden = false; $('gal').click(); return; }
  shots = 0; $('camInfo').textContent = ''; $('vid').srcObject = stream; $('camBox').hidden = false; $('snap').focus();
}
function closeCam() { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $('camBox').hidden = true; if (D) renderPhotos(); }
$('camBtn').addEventListener('click', e => { if (!coarse) { e.preventDefault(); openCam(); } });
$('camClose').addEventListener('click', () => { closeCam(); saveNow(); });
$('snap').addEventListener('click', () => {
  const v = $('vid'); if (!v.videoWidth || D.photos.length >= MAXP) return;
  const s = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight)); const c = document.createElement('canvas');
  c.width = Math.round(v.videoWidth * s); c.height = Math.round(v.videoHeight * s); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  D.photos.push({ src: c.toDataURL('image/jpeg', .78), w: c.width, h: c.height, c: '', s: 'Information' }); shots++;
  $('camInfo').textContent = `${shots} photo(s) prise(s). Ajoutez les commentaires après « Terminer ».`; scheduleSave();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('camBox').hidden) closeCam(); });

/* ---------- signature ---------- */
const cv = $('sig'), cx = cv.getContext('2d'); let drawing = false, last = null, inked = false;
function setupPad() {
  const r = cv.getBoundingClientRect(); if (!r.width) return;
  const d = window.devicePixelRatio || 1;
  cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
  cx.setTransform(d, 0, 0, d, 0, 0); cx.lineWidth = 2.4; cx.lineCap = 'round'; cx.lineJoin = 'round'; cx.strokeStyle = '#1a1a1a'; cx.fillStyle = '#1a1a1a';
  drawSig();
}
function drawSig() {
  const r = cv.getBoundingClientRect();
  cx.clearRect(0, 0, cv.width, cv.height); inked = false;
  const has = !!(D && D.sig);
  $('sighint').hidden = has;
  $('sigok').textContent = has ? 'Signé le ' + (D.sigAt || '') : '';
  if (has && r.width) { const im = new Image(); im.onload = () => { cx.drawImage(im, 0, 0, r.width, r.height); }; im.src = D.sig; }
}
new ResizeObserver(setupPad).observe(cv);
const pt = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
cv.addEventListener('pointerdown', e => {
  if (!D || D.locked) return;
  drawing = true; last = pt(e); cv.setPointerCapture(e.pointerId);
  cx.beginPath(); cx.arc(last[0], last[1], 1.1, 0, 7); cx.fill();
});
cv.addEventListener('pointermove', e => {
  if (!drawing) return; const p = pt(e);
  cx.beginPath(); cx.moveTo(last[0], last[1]); cx.lineTo(p[0], p[1]); cx.stroke(); last = p;
  if (!inked) { inked = true; $('sighint').hidden = true; }
});
const endStroke = () => {
  if (drawing && inked) {
    const r = cv.getBoundingClientRect();
    const k = Math.min(1, 700 / cv.width), c2 = document.createElement('canvas'); c2.width = Math.round(cv.width * k); c2.height = Math.round(cv.height * k);
    const g = c2.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c2.width, c2.height); g.drawImage(cv, 0, 0, c2.width, c2.height);
    D.sig = c2.toDataURL('image/jpeg', .85); D.sigAr = r.width / r.height; D.sigAt = nowTxt();
    $('sigok').textContent = 'Signé le ' + D.sigAt; auto(); scheduleSave();
  }
  drawing = false;
};
cv.addEventListener('pointerup', endStroke); cv.addEventListener('pointercancel', endStroke);
['touchstart', 'touchmove'].forEach(k => cv.addEventListener(k, e => e.preventDefault(), { passive: false }));
$('sigclr').addEventListener('click', () => { if (!D || D.locked) return; D.sig = null; D.sigAt = ''; drawSig(); auto(); scheduleSave(); });

$('present').addEventListener('change', () => {
  if (!D || D.locked) { $('present').checked = !!(D && D.clientPresent); return; }
  D.clientPresent = $('present').checked; $('sigArea').hidden = !D.clientPresent; $('absentTxt').hidden = D.clientPresent;
  if (!D.clientPresent) { D.sig = null; D.sigAt = ''; drawSig(); }
  applyLock(); auto(); scheduleSave();
});

/* ---------- verrouillage ---------- */
async function contentHash(d) {
  try {
    const data = JSON.stringify([d.affaire, d.rapport, d.client, d.adresse, d.date, d.auteur, d.entreprise, d.tasks, d.travaux, d.reserves, d.prochaine, d.photos.map(p => [p.src.length, p.src.slice(-64), p.s, p.c]), d.clientPresent, d.signom, d.sig, d.sigAt]);
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
    return [...new Uint8Array(buf)].slice(0, 6).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  } catch (e) { return ''; }
}
function applyLock() {
  if (!D) return;
  const L = D.locked;
  document.querySelectorAll('.lk input, .lk textarea, .lk select, .lk button').forEach(el => { el.disabled = L; });
  $('signom').disabled = L; $('sigclr').disabled = L; $('present').disabled = L;
  $('addBox').hidden = L; $('drop').hidden = L;
  $('pad').classList.toggle('locked', L);
  const P = !!D.clientPresent;
  $('lockTxt').textContent = L
    ? (P ? `Rapport verrouillé (signé le ${D.sigAt}). Pour corriger, déverrouillez : la signature sera effacée.`
         : `Rapport verrouillé le ${D.lockAt || ''} (sans signature du client). Pour corriger, déverrouillez.`)
    : (P ? 'Une fois signé, validez : le rapport est verrouillé et ne peut plus être modifié.' : 'Client absent : validez pour verrouiller le rapport sans signature.');
  const b = $('lockBtn'); b.textContent = L ? (P ? 'Déverrouiller (annule la signature)' : 'Déverrouiller le rapport') : (P ? 'Valider la signature et verrouiller' : 'Valider et verrouiller le rapport');
  b.classList.toggle('sec', L); b.classList.toggle('danger', L); b.dataset.ok = '';
}
$('lockBtn').addEventListener('click', async () => {
  const b = $('lockBtn');
  if (!D.locked) {
    if (D.clientPresent && !D.sig) { $('lockTxt').textContent = 'Faites d\'abord signer le client dans le cadre ci-dessus.'; return; }
    if (D.clientPresent && !D.signom.trim() && b.dataset.ok !== '1') { b.dataset.ok = '1'; $('lockTxt').textContent = 'Le nom du signataire est vide. Touchez à nouveau pour verrouiller quand même.'; return; }
    D.locked = true; D.lockAt = nowTxt(); D.status = D.status === 'envoye' ? 'envoye' : 'signe'; D.hash = await contentHash(D);
  } else {
    if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = D.clientPresent ? 'Confirmer : effacer la signature et déverrouiller' : 'Confirmer le déverrouillage'; return; }
    D.locked = false; D.sig = null; D.sigAt = ''; D.hash = ''; D.status = 'brouillon'; D.sentAt = ''; drawSig();
  }
  applyLock(); statusLine(); auto(); await saveNow();
});

/* ---------- mail ---------- */
const refTxt = () => [D.affaire ? 'affaire ' + D.affaire : '', D.rapport ? 'rapport n° ' + D.rapport : ''].filter(Boolean).join(', ');
const subject = () => `Dossier de chantier${refTxt() ? ' - ' + refTxt() : ''} du ${fdate(D.date)}${D.client ? ' - ' + D.client : ''}`;
function gen() {
  const res = (D.reserves || '').trim();
  let b = `Bonjour,\n\nVous trouverez ci-joint le dossier de chantier${refTxt() ? ` (${refTxt()})` : ''} du ${fdate(D.date)}${D.adresse ? ` (${D.adresse})` : ''}, ${D.clientPresent && D.sig ? `signé${D.signom ? ' par ' + D.signom : ''} pour prise de connaissance et accord` : 'pour information'}.\n`;
  const tr = [...D.tasks.map(t => '- ' + t), ...(D.travaux.trim() ? ['- ' + D.travaux.trim()] : [])];
  if (tr.length) b += `\nTravaux réalisés :\n${tr.join('\n')}\n`;
  if (D.photos.length) {
    const nd = D.photos.filter(p => p.s === 'Défaut').length;
    b += `\nPhotos (${D.photos.length}, dans le PDF joint)${nd ? ` - dont ${nd} défaut(s)` : ''} :\n${D.photos.map((p, i) => `- Photo ${i + 1} (${p.s || 'Information'})${p.c ? ' : ' + p.c.trim() : ''}`).join('\n')}\n`;
  }
  b += res ? `\nRéserves / remarques :\n${res}\n` : `\nAucune réserve.\n`;
  if (D.prochaine) b += `\nProchaine intervention prévue le ${fdate(D.prochaine)}.\n`;
  if (!D.clientPresent) b += `\n${ABSENT}\n`;
  const sig = [D.auteur, D.entreprise, D.email].map(s => (s || '').trim()).filter(Boolean);
  return b + `\nMeilleures salutations\n\n${sig.join('\n')}`;
}
const toList = () => (D.dest || '').split(/[,;\s]+/).filter(Boolean);
const enc = encodeURIComponent;
function mailApps() {
  const to = toList(), toS = to.join(','), su = D.subj || '', bo = D.body || '';
  const mailto = `mailto:${to.map(a => enc(a).replace(/%40/g, '@')).join(',')}?subject=${enc(su)}&body=${enc(bo)}`;
  const list = coarse ? [
    ['mail', isIOS ? 'Mail (app iPhone)' : 'Application mail par défaut', mailto],
    ['', 'Outlook', `ms-outlook://compose?to=${enc(toS)}&subject=${enc(su)}&body=${enc(bo)}`],
    ['', 'Gmail', `googlegmail://co?to=${enc(toS)}&subject=${enc(su)}&body=${enc(bo)}`]
  ] : [
    ['mail', 'Application mail du PC (Outlook bureau…)', mailto],
    ['', 'Outlook web (Microsoft 365)', `https://outlook.office.com/mail/deeplink/compose?to=${enc(toS)}&subject=${enc(su)}&body=${enc(bo)}`],
    ['', 'Outlook.com / Hotmail', `https://outlook.live.com/mail/0/deeplink/compose?to=${enc(toS)}&subject=${enc(su)}&body=${enc(bo)}`],
    ['', 'Gmail', `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(toS)}&su=${enc(su)}&body=${enc(bo)}`]
  ];
  $('mailLinks').innerHTML = list.map(([id, l, u]) => `<a class="btn sec"${id ? ` id="${id}"` : ''} href="${esc(u)}"${u.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${esc(l)}</a>`).join('');
}
function upd() {
  mailApps();
  $('olk').href = `ms-outlook://compose?to=${encodeURIComponent(toList().join(','))}&subject=${encodeURIComponent(D.subj || '')}&body=${encodeURIComponent(D.body || '')}`;
}
function auto() { if (!D) return; if (!D.edited) { D.subj = subject(); D.body = gen(); $('subj').value = D.subj; $('body').value = D.body; } upd(); }

/* ---------- PDF ---------- */
const AN = [65,64,63], SA = [183,161,133], BR = [74,54,30];
function build() {
  const { jsPDF } = window.jspdf; const doc = new jsPDF({ unit: 'mm', format: 'a4' }); const W = 210, M = 16, CW = W - 2 * M; let y;
  const ref = [D.affaire ? 'Affaire ' + D.affaire : '', D.rapport ? 'Rapport n° ' + D.rapport : '', D.client].filter(Boolean).join(' - ');
  const head = () => {
    doc.setFillColor(...AN); doc.rect(0, 0, W, 24, 'F'); doc.setFillColor(...SA); doc.rect(0, 24, W, 1.6, 'F');
    doc.setTextColor(255); doc.setFont('times', 'bold'); doc.setFontSize(18); doc.text('Dossier de chantier', M, 12);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(217, 205, 187); doc.text(doc.splitTextToSize(clean(ref), 120)[0] || '', M, 19);
    doc.text(fdate(D.date), W - M, 12, { align: 'right' }); if (D.locked) doc.text(D.clientPresent ? 'Signé - verrouillé' : 'Validé - verrouillé', W - M, 19, { align: 'right' });
    doc.setTextColor(40); y = 36;
  };
  const need = h => { if (y + h > 278) { doc.addPage(); head(); } };
  const title = s => { need(14); doc.setFont('times', 'bold'); doc.setFontSize(13); doc.setTextColor(...BR); doc.text(s, M, y); doc.setDrawColor(...SA); doc.setLineWidth(.5); doc.line(M, y + 2, W - M, y + 2); doc.setTextColor(40); y += 9; };
  const para = t => { doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.splitTextToSize(clean(t), CW).forEach(l => { need(5); doc.text(l, M, y); y += 5; }); y += 4; };
  head(); title('Chantier');
  [['N° d\'affaire', D.affaire], ['N° de rapport', D.rapport], ['Client', D.client], ['Adresse', D.adresse], ['Date', fdate(D.date)], ['Établi par', [D.auteur, D.entreprise].filter(Boolean).join(' - ')], ['E-mail', D.email]]
    .filter(r => r[1]).forEach(([l, v]) => {
      const ls2 = doc.splitTextToSize(clean(v), CW - 34); need(ls2.length * 4.8 + 3); doc.setFontSize(10);
      doc.setFont('helvetica', 'bold'); doc.text(l, M, y); doc.setFont('helvetica', 'normal'); doc.text(ls2, M + 34, y); y += ls2.length * 4.8 + 2;
    });
  y += 4; title('Travaux réalisés');
  if (D.tasks.length) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); const cw2 = (CW - 6) / 2; const L = D.tasks.map(t => doc.splitTextToSize(clean(t), cw2 - 8));
    for (let k = 0; k < L.length; k += 2) {
      const h = Math.max(L[k].length, (L[k + 1] || []).length) * 4.6 + 1.8; need(h);
      [0, 1].forEach(c => { const l2 = L[k + c]; if (!l2) return; const x = M + c * (cw2 + 6);
        doc.setFillColor(...AN); doc.rect(x, y - 3.1, 3.4, 3.4, 'F'); doc.setDrawColor(255); doc.setLineWidth(.45); doc.line(x + .7, y - 1.4, x + 1.4, y - .6); doc.line(x + 1.4, y - .6, x + 2.8, y - 2.5); doc.setLineWidth(.2); doc.text(l2, x + 6, y); });
      y += h;
    }
    y += 3;
  }
  if (D.travaux.trim()) para(D.travaux); else if (!D.tasks.length) para('-'); else y += 2;
  title('Réserves / remarques'); para((D.reserves || '').trim() || 'Aucune réserve.');
  if (D.prochaine) { doc.setFont('helvetica', 'bold'); doc.setFontSize(10); need(8); doc.text('Prochaine intervention : ' + fdate(D.prochaine), M, y - 1); y += 7; }
  if (D.photos.length) { const p0 = D.photos[0]; need(14 + 6 + p0.h * Math.min(CW / p0.w, 95 / p0.h) + 14); title('Photos'); }
  D.photos.forEach((p, i) => {
    const r = Math.min(CW / p.w, 95 / p.h), w = p.w * r, h = p.h * r; doc.setFontSize(10); const cl = doc.splitTextToSize(clean(p.c) || '', CW);
    need(6 + h + cl.length * 5 + 8); doc.setFont('helvetica', 'bold'); doc.setTextColor(...BR); doc.text(`Photo ${i + 1}`, M, y);
    const col = ST[p.s] || ST.Information; doc.setFontSize(8.5); const tw = doc.getTextWidth(p.s || 'Information') + 6;
    doc.setFillColor(...col); doc.roundedRect(M + 18, y - 3.9, tw, 5.4, 1.2, 1.2, 'F'); doc.setTextColor(255); doc.text(p.s || 'Information', M + 21, y); doc.setFontSize(10); doc.setTextColor(40); y += 3;
    doc.addImage(p.src, 'JPEG', M, y, w, h); y += h + 5; doc.setFont('helvetica', 'normal'); if (cl.length) { doc.text(cl, M, y); y += cl.length * 5; } y += 6;
  });
  if (D.clientPresent) {
  need(78); title('Prise de connaissance et accord du client');
  doc.setFillColor(248, 243, 236); doc.rect(M, y - 4, CW, 10, 'F'); doc.setFontSize(10); doc.setFont('helvetica', 'italic');
  doc.text('Le client déclare avoir pris connaissance du présent rapport et en accepter le contenu.', M + 3, y + 2); y += 14;
  doc.setFont('helvetica', 'bold'); doc.text('Nom :', M, y); doc.setFont('helvetica', 'normal'); doc.text(clean(D.signom) || '', M + 22, y); y += 6;
  doc.setFont('helvetica', 'bold'); doc.text('Date :', M, y); doc.setFont('helvetica', 'normal'); doc.text(D.sig ? D.sigAt : '', M + 22, y); y += 5;
  doc.setDrawColor(...AN); doc.setLineWidth(.3); doc.rect(M, y, 90, 40); doc.setFontSize(8); doc.setTextColor(130); doc.text('Signature', M + 2, y + 4); doc.setTextColor(40);
  if (D.sig) { let w = 86, h = w / (D.sigAr || 3.5); if (h > 34) { h = 34; w = h * (D.sigAr || 3.5); } doc.addImage(D.sig, D.sig.startsWith('data:image/png') ? 'PNG' : 'JPEG', M + 2, y + 5, w, h); }
  } else {
    need(30); title('Signature du client');
    doc.setFillColor(248, 243, 236); const al = doc.splitTextToSize(clean(ABSENT), CW - 6); doc.rect(M, y - 4, CW, al.length * 5 + 5, 'F');
    doc.setFontSize(10); doc.setFont('helvetica', 'italic'); doc.text(al, M + 3, y + 1.5); y += al.length * 5 + 6; doc.setFont('helvetica', 'normal');
    if (D.locked) { doc.setFontSize(8); doc.setTextColor(120); doc.text('Rapport validé le ' + D.lockAt, M, y + 2); doc.setTextColor(40); }
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setTextColor(125); doc.setFont('helvetica', 'normal');
    doc.text(clean([D.auteur, D.entreprise, D.email].filter(Boolean).join(' - ')), M, 289); doc.text(`Page ${i} / ${n}`, W - M, 289, { align: 'right' });
  }
  return doc.output('blob');
}
const safe = t => String(t || '').normalize('NFC').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim();
/* aperçu */
let pdfjsP = null;
function loadPdfjs() {
  if (pdfjsP) return pdfjsP;
  pdfjsP = new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'lib/pdfjs/pdf.min.js';
    sc.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdfjs/pdf.worker.min.js'; res(window.pdfjsLib); };
    sc.onerror = () => { pdfjsP = null; rej(new Error('lecteur PDF indisponible')); }; document.head.appendChild(sc); });
  return pdfjsP;
}
async function preview() {
  let blob; try { blob = build(); } catch (e) { $('msg').textContent = 'Erreur PDF : ' + e.message; return; }
  $('pvBox').hidden = false; document.body.style.overflow = 'hidden'; $('pvTitle').textContent = 'Aperçu'; $('pvPages').innerHTML = '<p>Préparation de l\'aperçu…</p>';
  try {
    const lib = await loadPdfjs(); const pdf = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    $('pvTitle').textContent = `Aperçu – ${pdf.numPages} page${pdf.numPages > 1 ? 's' : ''}`; $('pvPages').innerHTML = '';
    const w = Math.min(820, $('pvPages').clientWidth - 28) * (window.devicePixelRatio || 1);
    for (let i = 1; i <= pdf.numPages; i++) {
      if ($('pvBox').hidden) return;
      const pg = await pdf.getPage(i); const v1 = pg.getViewport({ scale: 1 }); const vp = pg.getViewport({ scale: w / v1.width });
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      const img = new Image(); img.alt = 'Page ' + i; img.src = c.toDataURL('image/jpeg', .85); $('pvPages').appendChild(img);
    }
  } catch (e) {
    const url = URL.createObjectURL(blob); $('pvPages').innerHTML = '<p>Aperçu intégré indisponible.</p>';
    const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.className = 'btn'; a.textContent = 'Ouvrir le PDF'; $('pvPages').appendChild(a);
  }
}
function closePreview() { $('pvBox').hidden = true; $('pvPages').innerHTML = ''; document.body.style.overflow = ''; }
$('prevBtn').addEventListener('click', preview);
$('pvClose').addEventListener('click', closePreview);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('pvBox').hidden) closePreview(); });

const fname = () => {
  const parts = ['Dossier de chantier', D.affaire ? 'Affaire ' + D.affaire : '', D.rapport ? 'Rapport ' + D.rapport : '', fdate(D.date), D.client].map(safe).filter(Boolean);
  return parts.join(' - ').slice(0, 120) + '.pdf';
};
function makePdf() {
  if (!window.jspdf) { $('msg').textContent = 'Bibliothèque PDF non chargée.'; return null; }
  if (D.clientPresent && !D.sig && !warned) { warned = true; $('msg').textContent = 'Pas encore de signature du client. Touchez à nouveau pour continuer quand même.'; return null; }
  try { return build(); } catch (e) { $('msg').textContent = 'Erreur PDF : ' + e.message; return null; }
}
async function saveFile(name, blob, okMsg) {
  if (dl) { try { await dl.save({ filename: name, data: blob }); $('msg').textContent = okMsg; } catch (e) { $('msg').textContent = 'Enregistrement annulé ou refusé.'; } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000); $('msg').textContent = okMsg;
}
async function markSent() {
  if (D.status !== 'envoye') { D.status = 'envoye'; D.sentAt = nowTxt(); statusLine(); await saveNow(); }
}
$('sentBtn').addEventListener('click', async () => {
  const b = $('sentBtn');
  if (D.status !== 'envoye') { await markSent(); $('msg').textContent = 'Dossier marqué comme envoyé.'; return; }
  if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Annuler « envoyé » ?'; setTimeout(() => { b.dataset.ok = ''; sentBtn(); }, 3000); return; }
  b.dataset.ok = ''; D.status = D.locked ? 'signe' : 'brouillon'; D.sentAt = ''; statusLine(); await saveNow();
});
$('dupBtn').addEventListener('click', async () => { await saveNow(); const d = await nextReport(D); openDossier(d.id); });
async function saveAs(name, blob, kind, okMsg) {
  const types = kind === 'pdf' ? [{ description: 'Document PDF', accept: { 'application/pdf': ['.pdf'] } }] : [{ description: 'Sauvegarde', accept: { 'application/json': ['.json'] } }];
  if (window.showSaveFilePicker && !coarse && !framed) {
    try { const fh = await window.showSaveFilePicker({ suggestedName: name, types }); const w = await fh.createWritable(); await w.write(blob); await w.close(); $('msg').textContent = okMsg; return 'ok'; }
    catch (e) { if (e.name === 'AbortError') { $('msg').textContent = 'Enregistrement annulé.'; return 'cancel'; } }
  }
  if (canShareFiles && coarse && !framed) {
    const f = new File([blob], name, { type: blob.type });
    try { if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); $('msg').textContent = 'Choisissez « Enregistrer dans Fichiers » pour choisir le dossier (iCloud Drive, OneDrive…).'; return 'ok'; } }
    catch (e) { if (e.name === 'AbortError') { $('msg').textContent = 'Enregistrement annulé.'; return 'cancel'; } }
  }
  await saveFile(name, blob, okMsg + (window.showSaveFilePicker ? '' : ' (dossier Téléchargements).')); return 'ok';
}
$('pdf').addEventListener('click', () => { const b = makePdf(); if (b) saveAs(fname(), b, 'pdf', `PDF enregistré : ${fname()} (${Math.round(b.size / 1024)} Ko).`); });
const ascii = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
const u8b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const wrap76 = t => t.replace(/.{1,76}/g, '$&\r\n');
$('eml').addEventListener('click', async () => {
  const b = makePdf(); if (!b) return; const name = fname(), bd = '----=_Dossier_' + Date.now();
  const pdf64 = u8b64(new Uint8Array(await b.arrayBuffer())), enc = new TextEncoder();
  const eml = ['X-Unsent: 1', `To: ${toList().join(', ')}`, `Subject: =?UTF-8?B?${u8b64(enc.encode(D.subj))}?=`, 'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${bd}"`, '',
    `--${bd}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap76(u8b64(enc.encode(D.body.replace(/\r?\n/g, '\r\n')))),
    `--${bd}`, `Content-Type: application/pdf; name="${ascii(name)}"`, `Content-Disposition: attachment; filename="${ascii(name)}"; filename*=UTF-8''${encodeURIComponent(name)}`, 'Content-Transfer-Encoding: base64', '', wrap76(pdf64), `--${bd}--`, ''].join('\r\n');
  await saveFile(name.replace(/\.pdf$/, '.eml'), new Blob([eml], { type: 'message/rfc822' }), 'Mail prêt : ouvrez le fichier .eml téléchargé, il s\'ouvre dans Outlook avec le PDF joint. Vérifiez puis Envoyer.');
  markSent();
});
$('share').addEventListener('click', async () => {
  const b = makePdf(); if (!b) return;
  // Outlook (iPhone) place le texte partagé dans l'objet : le texte du mail est copié pour être collé dans le corps
  const to = toList().join(', ');
  let copied = copySync(D.body);
  try { if (navigator.clipboard) { navigator.clipboard.writeText(D.body).catch(() => {}); copied = true; } } catch (e) {}
  try {
    await navigator.share({ files: [new File([b], fname(), { type: 'application/pdf' })], text: D.subj + '\n\n' + D.body });
    $('msg').textContent = (copied ? 'Texte du mail copié : si le corps du mail est vide, appui long → Coller. ' : '') + (to ? `Destinataire : ${to}.` : 'Ajoutez le destinataire.');
    markSent();
  } catch (e) { if (e.name !== 'AbortError') $('msg').textContent = 'Partage impossible ici : utilisez « Télécharger le PDF ».'; }
});
$('ios').addEventListener('click', async () => {
  const c = await copyText(D.body); const b = makePdf(); if (!b) return;
  await saveFile(fname(), b, (c ? 'Texte du mail copié. ' : 'Copie bloquée : utilisez « Copier le mail ». ') + `PDF enregistré : ${fname()}.`);
  $('iosSteps').hidden = false; $('iosSteps').scrollIntoView({ behavior: 'smooth', block: 'center' }); markSent();
});
$('mailBtn').addEventListener('click', () => { const o = $('mailApps').hidden; $('mailApps').hidden = !o; $('mailBtn').setAttribute('aria-expanded', String(o)); if (o) $('mailApps').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
$('mailLinks').addEventListener('click', e => { if (e.target.closest('a')) setTimeout(markSent, 500); });
function copySync(t) {
  const ta = document.createElement('textarea'); ta.value = t;
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0';
  document.body.appendChild(ta); const sel = getSelection();
  if (isIOS) { ta.contentEditable = 'true'; ta.readOnly = false; const r = document.createRange(); r.selectNodeContents(ta); sel.removeAllRanges(); sel.addRange(r); ta.setSelectionRange(0, t.length); }
  else { ta.focus({ preventScroll: true }); ta.select(); }
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
  sel.removeAllRanges(); ta.remove(); return ok;
}
async function copyText(t) { const a = copySync(t); let b = false; try { if (navigator.clipboard) { await navigator.clipboard.writeText(t); b = true; } } catch (e) {} return a || b; }
$('copy').addEventListener('click', async () => {
  const t = `Objet : ${D.subj}\n\n${D.body}`;
  if (await copyText(t)) $('msg').textContent = 'Mail copié : collez-le dans votre mail (appui long → Coller).';
  else { const b = $('body'); b.focus(); b.setSelectionRange(0, b.value.length); $('msg').textContent = 'Copie bloquée : le texte est sélectionné, touchez « Copier ».'; }
});

/* ---------- Outlook / Microsoft 365 (brouillon avec PDF joint) ---------- */
const CFG = window.CHANTIER_CONFIG || {};
const MS_ON = !!CFG.msClientId;
const SCOPES = ['User.Read', 'Mail.ReadWrite'];
let msalP = null;
function loadMsal() {
  if (msalP) return msalP;
  msalP = new Promise((res, rej) => {
    const go = async () => {
      try {
        const app = new window.msal.PublicClientApplication({
          auth: { clientId: CFG.msClientId, authority: 'https://login.microsoftonline.com/common', redirectUri: location.origin + location.pathname, navigateToLoginRequestUrl: false },
          cache: { cacheLocation: 'localStorage' }
        });
        await app.initialize(); res(app);
      } catch (e) { msalP = null; rej(e); }
    };
    if (window.msal) { go(); return; }
    const sc = document.createElement('script'); sc.src = 'lib/msal-browser.min.js'; sc.onload = go;
    sc.onerror = () => { msalP = null; rej(new Error('connexion Microsoft indisponible (hors connexion ?)')); };
    document.head.appendChild(sc);
  });
  return msalP;
}
async function msAccount() { const app = await loadMsal(); const a = app.getActiveAccount() || app.getAllAccounts()[0] || null; if (a) app.setActiveAccount(a); return a; }
async function msToken() {
  const app = await loadMsal(); const acc = await msAccount();
  if (acc) { try { return (await app.acquireTokenSilent({ scopes: SCOPES, account: acc })).accessToken; } catch (e) {} }
  ls.set('chantier-pending', { id: D.id, at: Date.now() }); await saveNow();
  $('msg').textContent = 'Connexion à votre compte Microsoft…';
  await app.acquireTokenRedirect({ scopes: SCOPES, account: acc || undefined, prompt: acc ? undefined : 'select_account' });
  return null;
}
async function showAcc() {
  if (!MS_ON) return;
  try { const a = await msAccount(); $('msAcc').hidden = !a; if (a) $('msAcc').innerHTML = `Compte Outlook : ${esc(a.username)} · <a href="#" id="msOut">changer de compte</a>`; } catch (e) {}
}
document.addEventListener('click', async e => {
  if (e.target.id !== 'msOut') return; e.preventDefault();
  try { const app = await loadMsal(); const a = await msAccount(); if (a) await app.clearCache({ account: a }); } catch (er) {}
  try { Object.keys(localStorage).filter(k => k.includes('login.windows.net') || k.startsWith('msal.')).forEach(k => localStorage.removeItem(k)); } catch (er) {}
  $('msAcc').hidden = true; $('msg').textContent = 'Compte déconnecté : le prochain envoi demandera le compte.';
});
async function graph(tk, url, opt) {
  const r = await fetch('https://graph.microsoft.com/v1.0' + url, { ...opt, headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json', ...(opt && opt.headers) } });
  if (!r.ok) { let m = ''; try { m = (await r.json()).error.message; } catch (e) {} const er = new Error(m || ('erreur ' + r.status)); er.status = r.status; throw er; }
  return r.status === 204 ? null : r.json();
}
async function createDraft(resumed) {
  if (!toList().length) { $('msg').textContent = 'Indiquez d\'abord l\'e-mail du client.'; $('dest').focus(); return; }
  if (resumed) warned = true;
  const b = makePdf(); if (!b) return;
  if (!navigator.onLine) { $('msg').textContent = 'Pas de connexion internet : réessayez quand le réseau revient.'; return; }
  $('olDone').hidden = true;
  let tk;
  try { tk = await msToken(); } catch (e) { $('msg').textContent = 'Connexion Microsoft impossible : ' + e.message; return; }
  if (!tk) return;
  ls.set('chantier-pending', null);
  $('msg').textContent = 'Création du brouillon dans Outlook…';
  try {
    const name = fname(), pdf64 = u8b64(new Uint8Array(await b.arrayBuffer())), big = b.size > 2.8 * 1048576;
    const m = { subject: D.subj, body: { contentType: 'Text', content: D.body }, toRecipients: toList().map(a => ({ emailAddress: { address: a } })) };
    if (!big) m.attachments = [{ '@odata.type': '#microsoft.graph.fileAttachment', name, contentType: 'application/pdf', contentBytes: pdf64 }];
    const msg = await graph(tk, '/me/messages', { method: 'POST', body: JSON.stringify(m) });
    if (big) {
      const ses = await graph(tk, `/me/messages/${msg.id}/attachments/createUploadSession`, { method: 'POST', body: JSON.stringify({ AttachmentItem: { attachmentType: 'file', name, size: b.size, contentType: 'application/pdf' } }) });
      const CH = 3 * 1048576;
      for (let a = 0; a < b.size; a += CH) {
        const z = Math.min(b.size, a + CH);
        const r = await fetch(ses.uploadUrl, { method: 'PUT', headers: { 'Content-Range': `bytes ${a}-${z - 1}/${b.size}`, 'Content-Type': 'application/octet-stream' }, body: b.slice(a, z) });
        if (!r.ok) throw new Error('envoi du PDF interrompu (' + r.status + ')');
        $('msg').textContent = `Envoi du PDF vers Outlook… ${Math.round(z / b.size * 100)} %`;
      }
    }
    D.draftAt = nowTxt();
    $('olOpen').href = coarse ? 'ms-outlook://' : (msg.webLink || 'https://outlook.office.com/mail/drafts');
    if (!coarse) { $('olOpen').target = '_blank'; $('olOpen').rel = 'noopener'; }
    $('olDone').hidden = false; $('olDone').scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('msg').textContent = `Brouillon prêt dans Outlook avec le PDF joint (${Math.round(b.size / 1024)} Ko).`;
    await markSent(); showAcc();
  } catch (e) {
    if (e.status === 401) { ls.set('chantier-pending', null); $('msg').textContent = 'Session Microsoft expirée : touchez à nouveau « Préparer dans Outlook ».'; try { const app = await loadMsal(); const a = await msAccount(); if (a) await app.clearCache({ account: a }); } catch (er) {} return; }
    if (e.status === 403) { $('msg').textContent = 'Votre compte refuse l\'accès aux mails pour cette app (autorisation à demander à l\'informaticien).'; return; }
    $('msg').textContent = 'Brouillon non créé : ' + e.message;
  }
}
$('olDraft').addEventListener('click', () => createDraft(false));

/* ---------- capacités de l'appareil ---------- */
const canShareFiles = (() => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 't.pdf', { type: 'application/pdf' })] })); } catch (e) { return false; } })();
const framed = window.self !== window.top || !!(window.claude && window.claude.use);
$('share').hidden = !(canShareFiles && !framed);
$('olDraft').hidden = !(MS_ON && !framed);
if (MS_ON) $('share').classList.remove('main');
$('ios').hidden = !(isIOS && $('share').hidden);
if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { dl = d; }).catch(() => {});

/* installation / mises à jour */
if (isIOS && !standalone && !framed && !ls.get('chantier-installx', false)) $('installBar').hidden = false;
$('installX').addEventListener('click', () => { $('installBar').hidden = true; ls.set('chantier-installx', true); });
if ('serviceWorker' in navigator && !framed && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').then(reg => {
    const ask = w => { $('updBar').hidden = false; $('updBtn').onclick = () => w.postMessage('skipWaiting'); };
    if (reg.waiting && navigator.serviceWorker.controller) ask(reg.waiting);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ask(w); }); });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
window.addEventListener('pagehide', () => saveNow());

/* démarrage */
$('ver').textContent = 'Dossier de chantier · version ' + VERSION;
(async () => {
  if (!MS_ON) { ls.set('chantier-pending', null); try { Object.keys(localStorage).filter(k => k.startsWith('msal.') || k.includes('login.windows.net')).forEach(k => localStorage.removeItem(k)); } catch (e) {} }
  let pending = ls.get('chantier-pending', null);
  if (pending && Date.now() - pending.at > 15 * 60000) { pending = null; ls.set('chantier-pending', null); }
  const authBack = /[#&?](code|error)=/.test(location.hash + location.search);
  if (MS_ON && (authBack || pending)) {
    try { const app = await loadMsal(); const r = await app.handleRedirectPromise(); if (r && r.account) app.setActiveAccount(r.account); }
    catch (e) { ls.set('chantier-pending', null); pending = null; setTimeout(() => { $('msg').textContent = 'Connexion Microsoft annulée ou refusée.'; }, 300); }
    if (authBack) history.replaceState(null, '', location.pathname + (pending ? '#' + pending.id : ''));
  }
  const id = pending ? pending.id : location.hash.slice(1);
  if (id && await dbGet(id).catch(() => null)) {
    await openDossier(id);
    if (pending && authBack) createDraft(true);
  } else showList();
  showAcc();
})();
}
