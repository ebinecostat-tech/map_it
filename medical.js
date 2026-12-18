(() => {
  'use strict';

  function initMedicalModule() {
    if (!window.mapIT || window.__medInit) return;
    window.__medInit = true;

    const { map, getMe, toast, esc } = window.mapIT;
    const STORE_ITEMS = 'mapIT_med_items_v1';
    const STORE_REG = 'mapIT_med_reg_v1';
    const STORE_GEO = 'mapIT_med_geo_v1';

    let items = loadJSON(STORE_ITEMS, []);
    let registry = loadJSON(STORE_REG, []);
    let geoData = loadJSON(STORE_GEO, { erathu: null, kadampanad: null });

    let activePanchayat = 'both';
    let pickMode = null; // 'new' | { regIdx }
    let medVisible = true;

    const boundaryLayer = L.layerGroup().addTo(map);
    const medPinLayer = L.layerGroup().addTo(map);

    function loadJSON(k, fb) {
      try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; }
      catch { return fb; }
    }
    function saveAll() {
      try {
        localStorage.setItem(STORE_ITEMS, JSON.stringify(items));
        localStorage.setItem(STORE_REG, JSON.stringify(registry));
      } catch { toast('Storage full — export Excel backup'); }
    }

    /* ---------- STYLES ---------- */
    const style = document.createElement('style');
    style.textContent = `
      #medBtn{
        top:calc(110px + env(safe-area-inset-top)); right:10px;
        width:43px; height:43px; border-radius:14px;
        background:#dc2626; color:#fff; border:2px solid #fff;
        font-size:20px; font-weight:900;
      }
      @media(max-width:600px){
        #medBtn{ right:8px; top:calc(100px + env(safe-area-inset-top)); width:40px; height:40px; }
      }
      #medDialog{ width:min(96vw,540px); max-height:88vh; padding:14px; }
      .med-tabs{ display:grid; grid-template-columns:repeat(3,1fr); gap:4px; background:#eef2f7; padding:3px; border-radius:11px; margin-bottom:10px; }
      .med-tabs button{ border:0; background:transparent; padding:8px 4px; border-radius:9px; font-weight:700; font-size:12px; cursor:pointer; color:#64748b; }
      .med-tabs button.on{ background:#fff; color:#172033; box-shadow:0 1px 4px #0002; }
      .med-list{ display:grid; gap:7px; max-height:48vh; overflow:auto; margin-top:8px; }
      .med-card{ border:1px solid #dce3ec; border-radius:11px; padding:9px 10px; background:#fff; font-size:12px; }
      .med-card.done{ opacity:.6; text-decoration:line-through; }
      .med-row{ display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; }
      .med-badge{ padding:2px 7px; border-radius:999px; font-size:10px; font-weight:800; color:#fff; }
      .st-todo{ background:#dc2626; }
      .st-visited{ background:#16a34a; }
      .st-revisit{ background:#d97706; }
      .st-closed{ background:#64748b; }
      .med-mini-btns{ display:flex; gap:5px; margin-top:6px; flex-wrap:wrap; }
      .med-mini-btns button, .med-mini-btns a{
        border:1px solid #dce3ec; background:#f8fafc; color:#172033;
        border-radius:7px; padding:4px 8px; font-size:11px; font-weight:700;
        text-decoration:none; cursor:pointer;
      }
      .med-pin{
        width:18px; height:18px; border-radius:50%; border:2.5px solid #fff;
        box-shadow:0 1px 6px #0008; display:grid; place-items:center;
        color:#fff; font-size:10px; font-weight:900;
      }
      .ward-lbl{
        background:rgba(23,32,51,.78); color:#facc15; border:0;
        font-size:10px; font-weight:800; padding:1px 5px; border-radius:4px;
      }
    `;
    document.head.appendChild(style);

    /* ---------- RED MEDICAL FAB ---------- */
    const medBtn = document.createElement('button');
    medBtn.id = 'medBtn';
    medBtn.className = 'fab';
    medBtn.title = 'Private Medical Survey';
    medBtn.textContent = '✚';
    document.body.appendChild(medBtn);

    /* ---------- DIALOG UI ---------- */
    const dlg = document.createElement('dialog');
    dlg.id = 'medDialog';
    dlg.innerHTML = `
      <div class="med-row" style="margin-bottom:10px">
        <h2 style="margin:0;font-size:17px">🏥 Private Medical Survey</h2>
        <button type="button" id="medClose" style="border:1px solid #dce3ec;background:#fff;border-radius:8px;padding:5px 10px;font-weight:700;cursor:pointer">✕</button>
      </div>

      <div class="med-tabs">
        <button type="button" class="on" data-mtab="map">Boundary & Scan</button>
        <button type="button" data-mtab="table">Table (<span id="medCount">0</span>)</button>
        <button type="button" data-mtab="reg">Registry (<span id="regCount">0</span>)</button>
      </div>

      <div id="mtab-map">
        <div class="field">
          <label>Panchayat Boundary</label>
          <select id="medPanchayat">
            <option value="both">Erathu + Kadampanad</option>
            <option value="erathu">Erathu GP only</option>
            <option value="kadampanad">Kadampanad GP only</option>
          </select>
        </div>

        <label class="check" style="margin:6px 0">
          <input type="checkbox" id="medToggleVis" checked> Show boundary & medical pins on map
        </label>

        <div class="tool-grid" style="margin-top:8px">
          <button type="button" class="panel-btn primary" id="medScanOsm">🔎 Scan OSM Clinics</button>
          <button type="button" class="panel-btn" id="medOpenGmaps">🗺 Check Google Maps</button>
          <button type="button" class="panel-btn" id="medAddGps">◎ + Add at GPS</button>
          <button type="button" class="panel-btn" id="medAddTap">📍 + Tap Map to Add</button>
        </div>

        <div class="panel-section">
          <div class="field" style="margin:4px 0">
            <label>Load / Update Ward GeoJSON (if not in repo)</label>
            <div class="srow">
              <select id="medGeoTarget" style="max-width:130px">
                <option value="erathu">Erathu GP</option>
                <option value="kadampanad">Kadampanad GP</option>
              </select>
              <input type="file" id="medGeoFile" accept=".geojson,.json" style="font-size:11px">
            </div>
          </div>
          <div class="panel-hint" id="medGeoStatus">Checking boundary files…</div>
        </div>
      </div>

      <div id="mtab-table" hidden>
        <div class="srow" style="margin-bottom:6px">
          <select id="medFilterStatus" class="sinput" style="padding:7px">
            <option value="all">All Status</option>
            <option value="todo">To Visit</option>
            <option value="visited">Visited</option>
            <option value="revisit">Revisit</option>
            <option value="closed">Not Found / Closed</option>
          </select>
          <button type="button" class="panel-btn primary" id="medExportXlsx" style="min-height:36px">⇩ Excel</button>
        </div>
        <div class="med-list" id="medTableList"></div>
      </div>

      <div id="mtab-reg" hidden>
        <div class="field" style="margin:0 0 6px">
          <label>Import K-SMART / Clinical Establishment Excel (.xlsx / .csv)</label>
          <input type="file" id="medRegFile" accept=".xlsx,.xls,.csv">
        </div>
        <div class="med-list" id="medRegList"></div>
      </div>
    `;
    document.body.appendChild(dlg);

    const $m = id => dlg.querySelector('#' + id);

    /* ---------- AUTO-LOAD REPO GEOJSON ---------- */
    async function tryLoadRepoGeo(key, filename) {
      if (geoData[key]) return;
      try {
        const res = await fetch(filename);
        if (res.ok) {
          geoData[key] = await res.json();
          localStorage.setItem(STORE_GEO, JSON.stringify(geoData));
        }
      } catch {}
    }

    function getActiveFeatures() {
      const feats = [];
      const add = (fc, pName) => {
        if (!fc || !fc.features) return;
        fc.features.forEach(f => {
          const clone = JSON.parse(JSON.stringify(f));
          clone.properties = clone.properties || {};
          clone.properties._panchayat = pName;
          feats.push(clone);
        });
      };
      if (activePanchayat === 'both' || activePanchayat === 'erathu') add(geoData.erathu, 'Erathu');
      if (activePanchayat === 'both' || activePanchayat === 'kadampanad') add(geoData.kadampanad, 'Kadampanad');
      return feats;
    }

    function updateGeoStatus() {
      const eOk = geoData.erathu ? `Erathu (${geoData.erathu.features?.length || 0} wards)` : 'Erathu: missing';
      const kOk = geoData.kadampanad ? `Kadampanad (${geoData.kadampanad.features?.length || 0} wards)` : 'Kadampanad: missing';
      $m('medGeoStatus').textContent = `${eOk} · ${kOk}`;
    }

    function drawBoundaries(fit = false) {
      boundaryLayer.clearLayers();
      if (!medVisible) return;

      const feats = getActiveFeatures();
      if (!feats.length) return;

      const fc = { type: 'FeatureCollection', features: feats };
      const gj = L.geoJSON(fc, {
        style: f => ({
          color: f.properties._panchayat === 'Erathu' ? '#ef4444' : '#f59e0b',
          weight: 2.5,
          fillOpacity: 0.04
        }),
        onEachFeature: (f, layer) => {
          const p = f.properties || {};
          const wName = p.ward_name || p.Ward_Name || p.NAME || p.ward_no || p.WARD_NO || '';
          if (wName) {
            layer.bindTooltip(esc(String(wName)), {
              permanent: false,
              direction: 'center',
              className: 'ward-lbl'
            });
          }
        }
      }).addTo(boundaryLayer);

      if (fit && gj.getBounds().isValid()) {
        map.fitBounds(gj.getBounds(), { padding: [25, 25] });
      }
    }

    function detectWard(lat, lng) {
      if (!window.turf) return { panchayat: '', ward: '' };
      const pt = turf.point([lng, lat]);
      for (const f of getActiveFeatures()) {
        try {
          if (turf.booleanPointInPolygon(pt, f)) {
            const p = f.properties || {};
            const w = p.ward_name || p.Ward_Name || p.NAME || p.ward_no || p.WARD_NO || 'Ward';
            return { panchayat: p._panchayat || '', ward: String(w) };
          }
        } catch {}
      }
      return null; // outside active boundary
    }

    /* ---------- DRAW MEDICAL PINS ---------- */
    const STATUS_META = {
      todo: { label: 'To Visit', color: '#dc2626', next: 'visited' },
      visited: { label: 'Visited', color: '#16a34a', next: 'revisit' },
      revisit: { label: 'Revisit', color: '#d97706', next: 'closed' },
      closed: { label: 'Not Found', color: '#64748b', next: 'todo' }
    };

    function drawMedPins() {
      medPinLayer.clearLayers();
      if (!medVisible) return;

      items.forEach(it => {
        const st = STATUS_META[it.status] || STATUS_META.todo;
        const m = L.marker([it.lat, it.lng], {
          icon: L.divIcon({
            className: '',
            html: `<div class="med-pin" style="background:${st.color}">+</div>`,
            iconSize: [18, 18],
            iconAnchor: [9, 9]
          })
        });

        const popHtml = `
          <div class="plot-popup">
            <b>${esc(it.name)}</b><br>
            ${esc(it.system || 'Medical')} · <b>${st.label}</b><br>
            ${it.panchayat ? esc(it.panchayat + ' - ' + it.ward) + '<br>' : ''}
            ${it.regNo ? 'Reg: ' + esc(it.regNo) + '<br>' : ''}
            ${it.phone ? 'Ph: ' + esc(it.phone) + '<br>' : ''}
            <a target="_blank" href="https://www.google.com/maps/dir/?api=1&destination=${it.lat},${it.lng}">Navigate ↗</a>
          </div>
        `;
        m.bindPopup(popHtml).addTo(medPinLayer);
      });

      $m('medCount').textContent = items.length;
    }

    /* ---------- ADD / EDIT ITEM ---------- */
    function promptAddItem(lat, lng, preset = {}) {
      const name = prompt('Institution Name:', preset.name || '');
      if (!name || !name.trim()) return null;

      const system = prompt('System (Allopathy / Ayurveda / Homeo / Dental / Lab):', preset.system || 'Allopathy') || 'Allopathy';
      const regNo = prompt('Registration No (optional):', preset.regNo || '') || '';
      const phone = prompt('Phone (optional):', preset.phone || '') || '';
      const loc = detectWard(lat, lng) || { panchayat: '', ward: '' };

      const rec = {
        id: Date.now() + Math.random(),
        name: name.trim(),
        system: system.trim(),
        regNo: regNo.trim(),
        phone: phone.trim(),
        panchayat: loc.panchayat,
        ward: loc.ward,
        status: 'todo',
        lat,
        lng,
        source: preset.source || 'Field'
      };
      items.push(rec);
      saveAll();
      drawMedPins();
      renderTable();
      toast('Added: ' + rec.name);
      return rec;
    }

    /* ---------- OSM OVERPASS SCAN ---------- */
    async function scanOsm() {
      const feats = getActiveFeatures();
      if (!feats.length) {
        toast('Load Erathu or Kadampanad GeoJSON first');
        return;
      }
      const b = L.geoJSON({ type: 'FeatureCollection', features: feats }).getBounds();
      const bbox = `${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()}`;
      toast('Scanning OSM hospitals & clinics…');

      const query = `[out:json][timeout:25];(
        node["amenity"~"hospital|clinic|doctors|dentist"](${bbox});
        way["amenity"~"hospital|clinic|doctors|dentist"](${bbox});
        node["healthcare"](${bbox});
        way["healthcare"](${bbox});
      );out center;`;

      try {
        const res = await fetch('https://overpass-api.de/api/interpreter', {
          method: 'POST',
          body: query
        });
        const data = await res.json();
        let added = 0;

        (data.elements || []).forEach(el => {
          const lat = el.lat ?? el.center?.lat;
          const lng = el.lon ?? el.center?.lon;
          if (!lat || !lng) return;

          const inside = detectWard(lat, lng);
          if (!inside) return; // strictly clip outside panchayats

          const t = el.tags || {};
          const name = t.name || t['name:en'] || t.healthcare || t.amenity || 'Unnamed Clinic';
          const dup = items.some(x => Math.abs(x.lat - lat) < 0.0002 && Math.abs(x.lng - lng) < 0.0002);
          if (dup) return;

          items.push({
            id: Date.now() + Math.random(),
            name,
            system: t.healthcare || t.amenity || 'Clinic',
            regNo: '',
            phone: t.phone || t['contact:phone'] || '',
            panchayat: inside.panchayat,
            ward: inside.ward,
            status: 'todo',
            lat,
            lng,
            source: 'OSM'
          });
          added++;
        });

        saveAll();
        drawMedPins();
        renderTable();
        toast(`Scan complete: ${added} new institutions inside boundary`);
      } catch (err) {
        toast('OSM scan failed — check internet');
      }
    }

    /* ---------- TABLE TAB ---------- */
    function renderTable() {
      const f = $m('medFilterStatus').value;
      const list = items.filter(it => f === 'all' || it.status === f);
      $m('medCount').textContent = items.length;

      if (!list.length) {
        $m('medTableList').innerHTML = '<p class="panel-hint">No institutions in this view.</p>';
        return;
      }

      $m('medTableList').innerHTML = list.map(it => {
        const st = STATUS_META[it.status] || STATUS_META.todo;
        return `
          <div class="med-card">
            <div class="med-row">
              <b>${esc(it.name)}</b>
              <span class="med-badge st-${it.status}">${st.label}</span>
            </div>
            <div style="color:#64748b;margin-top:2px">
              ${esc(it.system)} ${it.panchayat ? '· ' + esc(it.panchayat + ' (' + it.ward + ')') : ''}
              ${it.phone ? '· ' + esc(it.phone) : ''}
            </div>
            <div class="med-mini-btns">
              <button type="button" data-cycle="${it.id}">Status ↻</button>
              <button type="button" data-go="${it.id}">Show</button>
              <a target="_blank" href="https://www.google.com/maps/dir/?api=1&destination=${it.lat},${it.lng}">Navigate ↗</a>
              <button type="button" data-del="${it.id}" style="color:#b91c1c">Delete</button>
            </div>
          </div>
        `;
      }).join('');

      $m('medTableList').querySelectorAll('[data-cycle]').forEach(b => {
        b.onclick = () => {
          const it = items.find(x => String(x.id) === b.dataset.cycle);
          if (!it) return;
          it.status = (STATUS_META[it.status] || STATUS_META.todo).next;
          saveAll(); drawMedPins(); renderTable();
        };
      });
      $m('medTableList').querySelectorAll('[data-go]').forEach(b => {
        b.onclick = () => {
          const it = items.find(x => String(x.id) === b.dataset.go);
          if (!it) return;
          dlg.close();
          map.setView([it.lat, it.lng], 18);
        };
      });
      $m('medTableList').querySelectorAll('[data-del]').forEach(b => {
        b.onclick = () => {
          items = items.filter(x => String(x.id) !== b.dataset.del);
          saveAll(); drawMedPins(); renderTable();
        };
      });
    }

    /* ---------- REGISTRY / K-SMART TAB ---------- */
    function renderRegistry() {
      $m('regCount').textContent = registry.length;
      if (!registry.length) {
        $m('medRegList').innerHTML = '<p class="panel-hint">Import a K-SMART or Clinical Establishment Excel file to cross-check & pin.</p>';
        return;
      }

      $m('medRegList').innerHTML = registry.map((r, i) => `
        <div class="med-card ${r.done ? 'done' : ''}">
          <div class="med-row">
            <label style="display:flex;align-items:center;gap:6px;cursor:pointer">
              <input type="checkbox" data-rdone="${i}" ${r.done ? 'checked' : ''}>
              <b>${esc(r.name)}</b>
            </label>
          </div>
          <div style="color:#64748b;margin-top:2px">
            ${r.regNo ? 'Reg: ' + esc(r.regNo) + ' · ' : ''}${r.phone ? 'Ph: ' + esc(r.phone) : ''}
          </div>
          <div class="med-mini-btns">
            <button type="button" data-rpin="${i}">📍 Pin on Map</button>
            <button type="button" data-rgps="${i}">◎ Pin at GPS</button>
          </div>
        </div>
      `).join('');

      $m('medRegList').querySelectorAll('[data-rdone]').forEach(cb => {
        cb.onchange = () => {
          registry[+cb.dataset.rdone].done = cb.checked;
          saveAll(); renderRegistry();
        };
      });
      $m('medRegList').querySelectorAll('[data-rpin]').forEach(b => {
        b.onclick = () => {
          pickMode = { regIdx: +b.dataset.rpin };
          dlg.close();
          toast('Tap the map to pin: ' + registry[pickMode.regIdx].name);
        };
      });
      $m('medRegList').querySelectorAll('[data-rgps]').forEach(b => {
        b.onclick = () => {
          const me = getMe();
          if (!me) return toast('GPS not ready yet');
          const r = registry[+b.dataset.rgps];
          promptAddItem(me.lat, me.lng, { ...r, source: 'Registry' });
        };
      });
    }

    /* ---------- EXCEL IMPORT & EXPORT ---------- */
    $m('medRegFile').onchange = async e => {
      const f = e.target.files?.[0];
      if (!f || !window.XLSX) return;
      const buf = await f.arrayBuffer();
      const wb = XLSX.read(buf);
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });

      registry = rows.map(row => {
        const keys = Object.keys(row);
        const pick = rx => { const k = keys.find(x => rx.test(x)); return k ? String(row[k]).trim() : ''; };
        return {
          name: pick(/name|institution|hospital|clinic|establishment/i) || Object.values(row)[0] || 'Unnamed',
          regNo: pick(/reg|license|id/i),
          phone: pick(/phone|mobile|contact/i),
          system: pick(/system|type|category/i) || 'Allopathy',
          done: false
        };
      });
      saveAll();
      renderRegistry();
      toast(`Imported ${registry.length} registry rows`);
      e.target.value = '';
    };

    $m('medExportXlsx').onclick = () => {
      if (!items.length) return toast('No survey items to export');
      if (!window.XLSX) return toast('Excel library still loading');
      const ws = XLSX.utils.json_to_sheet(items.map(it => ({
        Name: it.name,
        System: it.system,
        Panchayat: it.panchayat,
        Ward: it.ward,
        Status: (STATUS_META[it.status] || STATUS_META.todo).label,
        RegNo: it.regNo,
        Phone: it.phone,
        Latitude: it.lat,
        Longitude: it.lng,
        Source: it.source
      })));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Medical_Survey');
      XLSX.writeFile(wb, `medical-survey-${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast('Excel exported');
    };

    /* ---------- EVENTS ---------- */
    medBtn.onclick = () => {
      updateGeoStatus();
      renderTable();
      renderRegistry();
      dlg.showModal();
    };
    $m('medClose').onclick = () => dlg.close();

    dlg.querySelectorAll('[data-mtab]').forEach(btn => {
      btn.onclick = () => {
        dlg.querySelectorAll('[data-mtab]').forEach(b => b.classList.toggle('on', b === btn));
        ['map', 'table', 'reg'].forEach(t => $m('mtab-' + t).hidden = t !== btn.dataset.mtab);
      };
    });

    $m('medPanchayat').onchange = e => {
      activePanchayat = e.target.value;
      drawBoundaries(true);
    };

    $m('medToggleVis').onchange = e => {
      medVisible = e.target.checked;
      drawBoundaries(false);
      drawMedPins();
    };

    $m('medScanOsm').onclick = scanOsm;

    $m('medOpenGmaps').onclick = () => {
      const c = map.getCenter();
      window.open(`https://www.google.com/maps/search/Hospitals+and+clinics/@${c.lat},${c.lng},14z`, '_blank');
    };

    $m('medAddGps').onclick = () => {
      const me = getMe();
      if (!me) return toast('GPS not ready yet');
      dlg.close();
      promptAddItem(me.lat, me.lng);
    };

    $m('medAddTap').onclick = () => {
      pickMode = 'new';
      dlg.close();
      toast('Tap anywhere on the map to add a clinic/hospital');
    };

    $m('medFilterStatus').onchange = renderTable;

    $m('medGeoFile').onchange = async e => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const key = $m('medGeoTarget').value;
        geoData[key] = JSON.parse(await f.text());
        localStorage.setItem(STORE_GEO, JSON.stringify(geoData));
        updateGeoStatus();
        drawBoundaries(true);
        toast(`Loaded ${key} ward boundaries`);
      } catch {
        toast('Invalid GeoJSON file');
      }
      e.target.value = '';
    };

    map.on('click', e => {
      if (!pickMode) return;
      const mode = pickMode;
      pickMode = null;
      if (mode === 'new') {
        promptAddItem(e.latlng.lat, e.latlng.lng);
      } else if (typeof mode.regIdx === 'number') {
        const r = registry[mode.regIdx];
        if (r) promptAddItem(e.latlng.lat, e.latlng.lng, { ...r, source: 'Registry' });
      }
    });

    /* ---------- BOOT ---------- */
    Promise.all([
      tryLoadRepoGeo('erathu', 'erathu_wards.geojson'),
      tryLoadRepoGeo('kadampanad', 'kadampanad_wards.geojson')
    ]).then(() => {
      updateGeoStatus();
      drawBoundaries(false);
      drawMedPins();
    });
  }

  if (window.mapIT) initMedicalModule();
  else window.addEventListener('mapit:ready', initMedicalModule, { once: true });
})();
