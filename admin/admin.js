/* RoadWise PH moderator console: publish official advisories, review community reports, manage moderators. */
(() => {
'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const HEX = { closure: '#d42020', construction: '#e0620b', obstruction: '#e0620b', incident: '#1d5ad1', flood: '#7537d6', warning: '#e2b100', passable: '#12843c', correction: '#8a8f98' };
const KIND = { closure: 'Road closure', construction: 'Construction', obstruction: 'Obstruction', incident: 'Incident', flood: 'Flooding', warning: 'Road warning', passable: 'Verified passable', correction: 'Data correction' };
const STATUS = { official: 'In effect', scheduled: 'Scheduled', expired: 'Ended', lifted: 'Lifted', single: 'Single-user report', community: 'Community confirmed', conflict: 'Conflicting', review: 'Needs review' };
const VEH = { moto: 'Motorcycle', car: 'Car', suv: 'SUV / pickup', truck: 'Truck', bus: 'Bus' };
const ERR = { moderator_only: 'This account is not a moderator.', admin_only: 'Only admins can do this.', no_such_user: 'No account with that email. Create it first in Supabase under Authentication > Users.', outside_philippines: 'Every point must be in the Philippines.', bad_path: 'Draw the affected segment on the map.', issued_in_future: 'The issue time cannot be in the future.', reason_required: 'Give a reason.', not_found_or_lifted: 'It was already lifted.', cannot_remove_self: 'You cannot remove yourself.' };
const errText = m => { for (const k in ERR) if (String(m).includes(k)) return ERR[k]; return String(m || 'Something went wrong.'); };
const dt = t => t ? new Date(t).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const toLocal = t => { if (!t) return ''; const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const fromLocal = v => v ? new Date(v).toISOString() : null;
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 4000); }

const CFG = window.RW_CONFIG || {};
if (!CFG.supabaseUrl || !CFG.supabaseAnonKey || !window.supabase) { $('#setup').hidden = false; return; }
const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, storageKey: 'rw-moderator-auth' } });
let me = null, advs = [], editing = null, pts = [], queue = 'recent', reports = [];

/* ---------- sign in ---------- */
async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session || session.user.is_anonymous) return showLogin();
  const { data, error } = await sb.from('moderators').select('display_name, organization, is_admin').eq('user_id', session.user.id).maybeSingle();
  if (error || !data) { await sb.auth.signOut(); return showLogin('This account is not a moderator. Ask an admin to add it.'); }
  me = Object.assign({ id: session.user.id, email: session.user.email }, data);
  $('#who').textContent = `${me.display_name}${me.organization ? ' Â· ' + me.organization : ''}${me.is_admin ? ' Â· admin' : ''}`;
  $('#outBtn').hidden = false; $('#signin').hidden = true; $('#app').hidden = false; $('#t-mods').hidden = !me.is_admin;
  initMap(); loadAdvs(); loadReports(); if (me.is_admin) loadMods();
}
function showLogin(msg) { $('#signin').hidden = false; $('#app').hidden = true; $('#outBtn').hidden = true; $('#who').textContent = ''; $('#loginErr').textContent = msg || ''; }
$('#loginForm').addEventListener('submit', async ev => {
  ev.preventDefault(); $('#loginErr').textContent = '';
  const { error } = await sb.auth.signInWithPassword({ email: $('#email').value.trim(), password: $('#pw').value });
  if (error) { $('#loginErr').textContent = error.message; return; }
  $('#pw').value = ''; start();
});
$('#outBtn').onclick = async () => { await sb.auth.signOut(); location.reload(); };

/* ---------- tabs ---------- */
function tab(id) { $$('[role=tab]').forEach(t => { const on = t.id === id; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; $('#' + t.getAttribute('aria-controls')).hidden = !on; }); $('#mapHint').hidden = id !== 't-form'; }
$('.tabs').addEventListener('click', ev => { const t = ev.target.closest('[role=tab]'); if (t) tab(t.id); });

/* ---------- map ---------- */
let map, mapReady = false;
function initMap() {
  if (map) return;
  map = new maplibregl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/liberty', center: [121.03, 14.59], zoom: 11.5 });
  map.addControl(new maplibregl.NavigationControl(), 'top-right');
  map.on('load', () => {
    map.addSource('advs', { type: 'geojson', data: fc([]) });
    map.addLayer({ id: 'advs', type: 'line', source: 'advs', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': 7, 'line-opacity': ['get', 'o'] } });
    map.addLayer({ id: 'advs-pt', type: 'circle', source: 'advs', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': ['get', 'c'], 'circle-radius': 8, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
    map.addSource('draw', { type: 'geojson', data: fc([]) });
    map.addLayer({ id: 'draw-line', type: 'line', source: 'draw', paint: { 'line-color': '#111', 'line-width': 4, 'line-dasharray': [2, 1] } });
    map.addLayer({ id: 'draw-pt', type: 'circle', source: 'draw', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': '#fff', 'circle-radius': 6, 'circle-stroke-color': '#111', 'circle-stroke-width': 2 } });
    mapReady = true; drawAdvs(); drawPts();
  });
  map.on('click', e => { if ($('#p-form').hidden) return; pts.push([+e.lngLat.lng.toFixed(6), +e.lngLat.lat.toFixed(6)]); drawPts(); });
}
const fc = f => ({ type: 'FeatureCollection', features: f });
const geom = p => p.length === 1 ? { type: 'Point', coordinates: p[0] } : { type: 'LineString', coordinates: p };
function drawAdvs() { if (mapReady) map.getSource('advs').setData(fc(advs.filter(a => a.id !== (editing && editing.id)).map(a => ({ type: 'Feature', properties: { c: HEX[a.kind], o: a.status === 'official' ? .9 : .45 }, geometry: geom(a.path) })))); }
function drawPts() {
  $('#segTxt').textContent = pts.length ? `${pts.length} point${pts.length > 1 ? 's' : ''} placed. Keep clicking along the road, or save.` : 'Click along the road on the map, from one end of the affected part to the other.';
  if (!mapReady) return;
  const f = pts.map(p => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } }));
  if (pts.length > 1) f.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts } });
  map.getSource('draw').setData(fc(f));
}
$('#undoPt').onclick = () => { pts.pop(); drawPts(); };
$('#clearPt').onclick = () => { pts = []; drawPts(); };
function fit(path) { if (!map || !path.length) return; const b = path.reduce((bb, c) => bb.extend(c), new maplibregl.LngLatBounds(path[0], path[0])); map.fitBounds(b, { padding: 80, maxZoom: 16 }); }

/* ---------- advisories ---------- */
async function loadAdvs() {
  const { data, error } = await sb.rpc('mod_advisories', { p_include_ended: $('#showEnded').checked });
  if (error) { $('#advList').innerHTML = `<li class="err">${esc(errText(error.message))}</li>`; return; }
  advs = data; renderAdvs(); drawAdvs();
}
$('#showEnded').onchange = loadAdvs; $('#reloadBtn').onclick = () => { loadAdvs(); loadReports(); };
function renderAdvs() {
  $('#advList').innerHTML = advs.length ? advs.map(a => `<li class="it" style="--c:${HEX[a.kind]}" data-id="${esc(a.id)}">
    <h3>${esc(a.sub)}</h3><div class="meta">${esc(KIND[a.kind])} Â· ${esc(a.road)}</div>
    <div><span class="bd${a.status === 'official' ? ' on' : ''}">${esc(STATUS[a.status] || a.status)}</span>${a.partial ? '<span class="bd">Partial</span>' : ''}${a.vehicles ? `<span class="bd">${esc(a.vehicles.map(v => VEH[v]).join(', '))} only</span>` : ''}</div>
    <div class="meta">${esc(a.source)}${a.source_detail ? ' Â· ' + esc(a.source_detail) : ''} Â· issued ${esc(dt(a.issued_at))} Â· <a href="${esc(a.source_url)}" target="_blank" rel="noopener">official post</a></div>
    <div class="meta">${a.starts_at ? 'From ' + esc(dt(a.starts_at)) + ' ' : ''}${a.ends_at ? 'until ' + esc(dt(a.ends_at)) : 'until lifted'}${a.water_level_cm != null ? ` Â· water ${a.water_level_cm} cm, checked ${esc(dt(a.last_verified_at))}, renew every ${a.reconfirm_minutes} min` : ''}</div>
    <div class="meta">Last change ${esc(dt(a.updated_at))}${a.changed_by ? ' by ' + esc(a.changed_by) : ''}</div>
    <div class="row2"><button class="btn" data-a="show">Show</button>${a.status === 'official' || a.status === 'scheduled' || a.status === 'expired' && !a.lifted_at ? `<button class="btn" data-a="edit">Edit</button>${a.reconfirm_minutes ? '<button class="btn" data-a="verify">Renew reading</button>' : ''}<button class="btn warn" data-a="lift">Lift</button>` : ''}</div></li>`).join('') : '<li class="muted">No advisories yet. Use "New advisory" to publish one from an official post.</li>';
}
$('#advList').addEventListener('click', async ev => {
  const b = ev.target.closest('button[data-a]'); if (!b) return;
  const a = advs.find(x => x.id === b.closest('.it').dataset.id); if (!a) return;
  if (b.dataset.a === 'show') return fit(a.path);
  if (b.dataset.a === 'edit') return startEdit(a);
  if (b.dataset.a === 'lift') {
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Confirm lift'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'Lift'; }, 5000); return; }
    const { error } = await sb.rpc('lift_advisory', { p_id: a.id }); if (error) return toast(errText(error.message));
    toast('Lifted. Drivers see it as lifted for 24 hours.'); loadAdvs();
  }
  if (b.dataset.a === 'verify') {
    // Renewing confirms the current reading; a new water level is entered through Edit.
    const { error } = await sb.rpc('verify_advisory', { p_id: a.id, p_water_level_cm: null }); if (error) return toast(errText(error.message));
    toast('Reading renewed.'); loadAdvs();
  }
});

/* ---------- advisory form ---------- */
$('#f-veh').innerHTML = Object.entries(VEH).map(([k, v]) => `<label><input type="checkbox" value="${k}"> ${v}</label>`).join('');
const floodToggle = () => { $('#floodBox').hidden = $('#f-kind').value !== 'flood'; };
$('#f-kind').onchange = floodToggle;
function resetForm(prefill) {
  editing = null; $('#advForm').reset(); pts = []; $('#formTitle').textContent = 'New advisory'; $('#saveBtn').textContent = 'Publish advisory'; $('#cancelEdit').hidden = true;
  $('#f-issued').value = toLocal(new Date()); $('#f-radius').value = 30; $('#formErr').textContent = '';
  if (prefill) { $('#f-kind').value = prefill.kind; $('#f-sub').value = prefill.sub; $('#f-desc').value = prefill.desc || ''; pts = [prefill.ll]; fit(pts); }
  floodToggle(); drawPts(); drawAdvs();
}
function startEdit(a) {
  resetForm(); editing = a; tab('t-form');
  $('#formTitle').textContent = 'Edit advisory'; $('#saveBtn').textContent = 'Save changes'; $('#cancelEdit').hidden = false;
  $('#f-source').value = a.source; $('#f-detail').value = a.source_detail; $('#f-url').value = a.source_url; $('#f-issued').value = toLocal(a.issued_at);
  $('#f-kind').value = a.kind; $('#f-road').value = a.road; $('#f-sub').value = a.sub; $('#f-desc').value = a.description; $('#f-partial').checked = a.partial;
  $$('#f-veh input').forEach(i => { i.checked = !!(a.vehicles && a.vehicles.includes(i.value)); });
  $('#f-water').value = a.water_level_cm ?? ''; $('#f-reconf').value = a.reconfirm_minutes ?? 60; $('#f-start').value = toLocal(a.starts_at); $('#f-end').value = toLocal(a.ends_at); $('#f-radius').value = a.radius_m;
  pts = a.path.map(p => p.slice()); floodToggle(); drawPts(); drawAdvs(); fit(pts);
}
$('#cancelEdit').onclick = () => { resetForm(); tab('t-list'); };
$('#advForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const v = id => $(id).value.trim(), errs = [];
  if (!/^https:\/\/\S+$/.test(v('#f-url'))) errs.push('Add the https link to the official post.');
  if (!v('#f-issued')) errs.push('Add when the agency issued it.');
  if (!v('#f-road')) errs.push('Name the road.'); if (!v('#f-sub')) errs.push('Add a short title.');
  if (!pts.length) errs.push('Draw the affected segment on the map.');
  const water = v('#f-water') === '' ? null : +v('#f-water');
  const flood = $('#f-kind').value === 'flood';
  if (v('#f-start') && v('#f-end') && new Date(v('#f-end')) <= new Date(v('#f-start'))) errs.push('The end must be after the start.');
  if (errs.length) { $('#formErr').textContent = errs.join(' '); return; }
  const vehs = $$('#f-veh input:checked').map(i => i.value);
  const row = { source: $('#f-source').value, source_detail: v('#f-detail'), source_url: v('#f-url'), issued_at: fromLocal(v('#f-issued')), kind: $('#f-kind').value, road: v('#f-road'), sub: v('#f-sub'), description: v('#f-desc'),
    partial: $('#f-partial').checked, vehicles: vehs.length ? vehs : null, water_level_cm: flood ? water : null, reconfirm_minutes: flood && water != null ? (+v('#f-reconf') || 60) : null,
    starts_at: fromLocal(v('#f-start')), ends_at: fromLocal(v('#f-end')), path: pts, radius_m: Math.max(10, Math.min(1000, +v('#f-radius') || 30)) };
  $('#saveBtn').disabled = true;
  const q = editing ? sb.from('advisories').update(row).eq('id', editing.id) : sb.from('advisories').insert(row);
  const { error } = await q.select('id').single();
  $('#saveBtn').disabled = false;
  if (error) { $('#formErr').textContent = errText(error.message); return; }
  toast(editing ? 'Changes published. Drivers see them now.' : 'Advisory published. Drivers see it now.');
  resetForm(); tab('t-list'); loadAdvs();
});

/* ---------- review community reports ---------- */
const QUEUES = [['recent', 'Last 48 h'], ['corrections', 'Corrections'], ['conflicting', 'Conflicting'], ['hidden', 'Hidden']];
async function loadReports() {
  $('#queues').innerHTML = QUEUES.map(([k, l]) => `<button data-q="${k}" aria-pressed="${queue === k}">${l}</button>`).join('');
  const { data, error } = await sb.rpc('mod_reports', { p_queue: queue });
  if (error) { $('#revList').innerHTML = `<li class="err">${esc(errText(error.message))}</li>`; return; }
  reports = data;
  $('#revList').innerHTML = data.length ? data.map(r => `<li class="it" style="--c:${HEX[r.kind]}" data-id="${esc(r.id)}">
    <h3>${esc(r.sub)}</h3><div class="meta">${esc(KIND[r.kind])} Â· ${r.lat.toFixed(5)}, ${r.lng.toFixed(5)} Â· seen ${esc(dt(r.observed_at))}</div>
    <div><span class="bd">${esc(STATUS[r.status] || r.status)}</span>${r.hidden ? '<span class="bd on">Hidden</span>' : ''}<span class="bd">${r.confirms} yes Â· ${r.denies} no</span></div>
    <div class="meta">By ${esc(r.reporter_label)} Â· ${r.reporter_reports_24h} report${r.reporter_reports_24h === 1 ? '' : 's'} from this account in 24 h</div>
    ${r.description ? `<p>${esc(r.description)}</p>` : ''}
    ${r.photos && r.photos.length ? `<div class="photos">${r.photos.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Report photo"></a>`).join('')}</div>` : ''}
    <div class="row2"><button class="btn" data-a="show">Show</button>${r.hidden ? '<button class="btn" data-a="unhide">Unhide</button>' : `<button class="btn warn" data-a="hide">Hide</button>${r.kind === 'correction' ? '<button class="btn" data-a="dismiss_correction">Done, close</button>' : ''}<button class="btn" data-a="promote">Make official advisory</button>`}</div>
    <div class="reason" hidden><input maxlength="300" placeholder="Reason (kept in the log)" aria-label="Reason"><button class="btn pri" data-a="go">Confirm</button></div></li>`).join('') : '<li class="muted">Nothing in this queue.</li>';
}
$('#queues').addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) { queue = b.dataset.q; loadReports(); } });
$('#revList').addEventListener('click', async ev => {
  const b = ev.target.closest('button[data-a]'); if (!b) return;
  const li = b.closest('.it'), r = reports.find(x => x.id === li.dataset.id); if (!r) return;
  const act = b.dataset.a;
  if (act === 'show') { initMap(); return map.flyTo({ center: [r.lng, r.lat], zoom: 16 }); }
  if (act === 'promote') { resetForm({ kind: r.kind === 'correction' ? 'warning' : r.kind, sub: r.sub, desc: r.description, ll: [r.lng, r.lat] }); tab('t-form'); toast('Find the official post first, then link it. A community report alone is not an official advisory.'); return; }
  if (act !== 'go') { const box = li.querySelector('.reason'); box.hidden = false; box.dataset.act = act; box.querySelector('input').focus(); return; }
  const box = li.querySelector('.reason'), reason = box.querySelector('input').value.trim();
  const { error } = await sb.rpc('moderate_report', { p_report: r.id, p_action: box.dataset.act, p_reason: reason });
  if (error) return toast(errText(error.message));
  toast(box.dataset.act === 'unhide' ? 'Report visible again.' : 'Done. Drivers no longer see it.'); loadReports();
});

/* ---------- moderators (admins) ---------- */
async function loadMods() {
  const { data, error } = await sb.rpc('list_moderators'); if (error) return;
  $('#modList').innerHTML = data.map(m => `<li class="it" data-id="${esc(m.user_id)}"><h3>${esc(m.display_name)}${m.is_admin ? ' <span class="bd on">Admin</span>' : ''}</h3>
    <div class="meta">${esc(m.email)}${m.organization ? ' Â· ' + esc(m.organization) : ''} Â· since ${esc(dt(m.added_at))}</div>
    ${m.user_id === me.id ? '' : '<div class="row2"><button class="btn warn" data-a="rm">Remove</button></div>'}</li>`).join('');
}
$('#modForm').addEventListener('submit', async ev => {
  ev.preventDefault(); $('#modErr').textContent = '';
  const { error } = await sb.rpc('add_moderator', { p_email: $('#m-email').value.trim(), p_name: $('#m-name').value.trim(), p_org: $('#m-org').value.trim(), p_admin: $('#m-admin').checked });
  if (error) { $('#modErr').textContent = errText(error.message); return; }
  $('#modForm').reset(); toast('Moderator added.'); loadMods();
});
$('#modList').addEventListener('click', async ev => {
  const b = ev.target.closest('button[data-a=rm]'); if (!b) return;
  if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Confirm remove'; return; }
  const { error } = await sb.rpc('remove_moderator', { p_user: b.closest('.it').dataset.id }); if (error) return toast(errText(error.message));
  toast('Moderator removed.'); loadMods();
});

resetForm(); start();
})();
