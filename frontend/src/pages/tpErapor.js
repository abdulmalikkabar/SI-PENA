import { callApi, getSession } from '../lib/api.js';
import { escapeHtml as esc } from '../lib/ui.js';
import { triggerExcelDownload } from '../lib/eraporExcel.js';
import { isMapelApplicableForKelas } from '../../lib/jadwalEngine.js';
import { isiFormTp, pilihTp, rekomendasikan } from '../../lib/tpErapor.js';

export function renderTpErapor(host, { kelasList, mapelMeta, selectedKelas, selectedMapel, tp, sem, tpDrafts, canUseAi }) {
  const keyOf = m => m.mapel_db_gtk || m.nama_cetak_pts;
  host.innerHTML = `<div class="toolbar-row">
    <div class="field"><label for="et-kelas">Kelas</label><select id="et-kelas">${kelasList.map(k => `<option>${esc(k)}</option>`).join('')}</select></div>
    <div class="field"><label for="et-mapel">Mata pelajaran</label><select id="et-mapel"></select></div>
    <div class="field"><label for="et-sem">Semester</label><select id="et-sem"><option value="I">I</option><option value="II">II</option><option value="all">I dan II</option></select></div>
  </div><div id="et-body"></div>`;
  const kelas = host.querySelector('#et-kelas');
  const mapel = host.querySelector('#et-mapel');
  const semester = host.querySelector('#et-sem');
  const body = host.querySelector('#et-body');
  kelas.value = selectedKelas;
  semester.value = sem;
  let request = 0;
  function setMapel() {
    const prev = mapel.value || selectedMapel;
    const options = mapelMeta.filter(m => isMapelApplicableForKelas(m, kelas.value));
    mapel.innerHTML = options.map(m => `<option value="${esc(keyOf(m))}">${esc(m.nama_cetak_pts || keyOf(m))}</option>`).join('');
    if (options.some(m => keyOf(m) === prev)) mapel.value = prev;
    load();
  }
  async function load() {
    const id = ++request;
    const meta = mapelMeta.find(m => keyOf(m) === mapel.value);
    if (!meta) { body.textContent = 'Tidak ada mata pelajaran untuk kelas ini.'; return; }
    const params = { kelas: kelas.value, mapel: mapel.value, tahunPelajaran: tp };
    const periods = semester.value === 'all' ? ['I','II'] : [semester.value];
    body.innerHTML = '<div class="state-box" aria-busy="true"><div class="state-box-title" role="status">Memuat tujuan pembelajaran...</div></div>';
    try {
      const groups = await Promise.all(periods.map(async period => {
        const query = { ...params, semester: period };
        const key = JSON.stringify(query);
        if (tpDrafts.has(key)) return tpDrafts.get(key);
        const data = await callApi('getAtpList', query);
        let rows = pilihTp(data.items || []);
        const fromAtp = rows.length > 0;
        if (!fromAtp) rows = pilihTp(await callApi('getMasterTp', query));
        const group = { period, rows, fromAtp, metode: canUseAi ? 'ai' : 'jp', jumlah: Math.min(2, rows.length) };
        if (canUseAi) rows.forEach(row => { row.dipilih = false; });
        if (id === request && body.isConnected && rows.length) tpDrafts.set(key, group);
        return group;
      }));
      if (id !== request || !body.isConnected) return;
      body.replaceChildren();
      body.innerHTML = '<p class="section-desc">Pilih TP yang sudah diajarkan dan dinilai serta mewakili kompetensi utama semester ini. Jumlah dan urutan rekomendasi bukan ketentuan wajib.</p>';
      for (const group of groups) renderGroup(group);
      if (!groups.some(g => g.rows.length)) return;
      body.insertAdjacentHTML('beforeend', `<form class="toolbar-row" aria-label="Unduh TP e-Rapor">
        <div class="field"><label for="et-file">Formulir kosong e-Rapor untuk ${esc(meta.nama_cetak_pts)} (.xlsx)</label>
        <input type="file" id="et-file" name="formulir" required accept=".xlsx"></div>
        <button class="btn btn-primary" type="submit">Unduh TP terpilih</button>
        <div role="status"></div></form>`);
      const form = body.querySelector('form');
      const status = form.querySelector('[role=status]');
      form.onsubmit = async event => {
        event.preventDefault();
        const rows = groups.flatMap(g => g.rows.filter(r => r.dipilih).map(r => ({ semester: g.period === 'I' ? 1 : 2, teks: r.teks })));
        const invalid = [...body.querySelectorAll('textarea')].find(el => el.closest('.et-row').querySelector('input').checked && !valid(el));
        if (invalid) { invalid.focus(); return; }
        if (!rows.length) { status.textContent = 'Pilih minimal satu TP.'; return; }
        const button = form.querySelector('button');
        button.disabled = true;
        status.textContent = 'Menyiapkan formulir...';
        try {
          const file = form.elements.formulir.files[0];
          const result = await isiFormTp(await file.arrayBuffer(), params.kelas, meta, rows);
          if (!form.isConnected) return;
          triggerExcelDownload(result, `TP_${params.kelas}_${file.name}`);
          status.textContent = `${rows.length} TP siap diimpor ke e-Rapor.`;
        } catch (err) { status.textContent = err.message; }
        finally { button.disabled = false; }
      };
    } catch (err) {
      if (id !== request) return;
      body.innerHTML = `<div class="state-box">${esc(err.message)} <button type="button" class="btn btn-secondary">Coba lagi</button></div>`;
      body.querySelector('button').onclick = load;
    }
  }
  function valid(el) {
    const n = el.value.trim().length;
    const error = !n ? 'Isi tujuan pembelajaran.' : n > 100 ? 'Ringkas TP hingga maksimal 100 karakter.' : '';
    el.setAttribute('aria-invalid', String(Boolean(error)));
    el.nextElementSibling.textContent = `${n}/100 ${error}`;
    return !error;
  }
  function renderGroup(group) {
    const { period, rows, fromAtp } = group;
    const section = document.createElement('section');
    section.className = 'panel et-group';
    body.append(section);
    if (!rows.length) { section.textContent = `Semester ${period}: belum ada TP di Data ATP atau Master TP.`; return; }
    section.innerHTML = `<div class="toolbar-row">
      <div><h2 class="section-title">Semester ${period}</h2><p class="field-hint">${fromAtp ? 'Data ATP' : 'Master TP'}. Perubahan hanya untuk ekspor.</p></div>
      <div class="field"><label for="et-method-${period}">Metode pemilihan</label>
        <select id="et-method-${period}">${canUseAi ? '<option value="ai">TP Esensial (AI)</option>' : ''}
          <option value="jp">${fromAtp ? 'JP terbesar' : 'Bobot terbesar'}</option><option value="manual">Pilih manual</option>
        </select></div>
      <div class="field"><label for="et-count-${period}">Jumlah rekomendasi</label><input type="number" min="1" max="${Math.min(100,rows.length)}" required value="${group.jumlah}" id="et-count-${period}"></div>
      <button type="button" class="btn btn-secondary">Pilih otomatis</button><span role="status"></span></div>
      <p class="field-hint et-guide" role="status"></p>
      ${rows.map((r,i) => `<div class="et-row">
        <label><input type="checkbox" ${r.dipilih ? 'checked' : ''}> TP ${esc(r.kode)} (${fromAtp ? `${r.jp} JP` : `${r.bobot}%`})</label>
        <div class="field"><textarea rows="2" aria-label="Tujuan pembelajaran ${esc(r.kode)}, semester ${period}" aria-describedby="et-hint-${period}-${i}">${esc(r.teks)}</textarea><span class="field-hint" id="et-hint-${period}-${i}"></span>
          <span class="field-hint et-reason"></span>
          <div class="et-tools">
            <span class="et-method"></span>
            <button type="button" class="btn btn-tertiary btn-sm et-ai" hidden>Ringkas dengan AI</button>
            <button type="button" class="btn btn-ghost btn-sm et-reset" hidden>Pulihkan TP asli</button>
          </div>
          <details hidden><summary>Bandingkan dengan TP asli</summary>${esc(r.asli)}</details>
          <span role="status" class="field-hint"></span></div>
        <button type="button" class="btn btn-ghost">Salin</button></div>`).join('')}`;
    const status = section.querySelector('[role=status]');
    const count = section.querySelector('input[type=number]');
    const checks = section.querySelectorAll('input[type=checkbox]');
    const update = () => { status.textContent = `${rows.filter(r => r.dipilih).length} dari ${rows.length} TP dipilih`; };
    const method = section.querySelector('select');
    const run = section.querySelector('button');
    const guide = section.querySelector('.et-guide');
    const reasons = section.querySelectorAll('.et-reason');
    method.value = group.metode;
    const sync = () => {
      checks.forEach((check, i) => {
        check.checked = rows[i].dipilih;
        reasons[i].textContent = rows[i].alasan ? `Alasan AI: ${rows[i].alasan}` : '';
      });
      update();
    };
    method.onchange = () => {
      group.metode = method.value;
      const manual = method.value === 'manual';
      count.parentElement.hidden = run.hidden = manual;
      run.textContent = method.value === 'ai' ? 'Minta rekomendasi AI' : 'Pilih otomatis';
      guide.textContent = manual ? 'Centang atau hapus centang TP sesuai kebutuhan.' : method.value === 'ai'
        ? 'Gemini menilai TP asli dan data pendukung saat diminta. Periksa alasan dan sesuaikan centang sebelum mengunduh.'
        : 'Klik Pilih otomatis untuk mengganti centang berdasarkan urutan terbesar tanpa AI.';
    };
    method.onchange();
    sync();
    count.onchange = () => { if (count.validity.valid) group.jumlah = count.valueAsNumber; };
    run.onclick = async () => {
      if (!count.reportValidity()) return;
      group.jumlah = count.valueAsNumber;
      if (method.value === 'jp') {
        rekomendasikan(rows, group.jumlah);
        rows.forEach(r => { r.alasan = ''; });
        sync();
        guide.textContent = 'Pilihan diperbarui. Centang dapat diubah sebelum ekspor.';
        return;
      }
      const label = run.textContent;
      run.disabled = count.disabled = method.disabled = true;
      run.setAttribute('aria-busy', 'true');
      run.textContent = 'Menganalisis TP...';
      checks.forEach(c => { c.disabled = true; });
      guide.textContent = 'Gemini sedang membandingkan tujuan pembelajaran...';
      try {
        const response = await fetch('/api/ai', {
          method: 'POST', mode: 'same-origin', redirect: 'error', cache: 'no-store',
          headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(65000),
          body: JSON.stringify({ action: 'pilihTpEsensial', token: getSession()?.token,
            kelas: kelas.value, mapel: mapel.selectedOptions[0].text, semester: period, jumlah: group.jumlah,
            items: rows.map(r => ({ tp: r.asli, ...r.konteks })) })
        });
        const json = await response.json();
        if (!json.ok) throw new Error(json.error || 'Rekomendasi belum tersedia.');
        if (!section.isConnected) return;
        const picks = new Map(json.data.pilihan.map(p => [p.id, p.alasan]));
        rows.forEach((row,i) => {
          row.dipilih = picks.has(i+1);
          row.alasan = picks.get(i+1) || '';
        });
        sync();
        guide.textContent = 'Periksa alasan AI dan sesuaikan centang dengan hasil asesmen kelas.';
      } catch (err) {
        guide.textContent = `${err.message} Pilihan tidak berubah. Gunakan metode tanpa AI jika perlu.`;
      } finally {
        run.removeAttribute('aria-busy');
        run.textContent = label;
        run.disabled = count.disabled = method.disabled = false;
        checks.forEach(c => { c.disabled = false; });
      }
    };
    section.querySelectorAll('.et-row').forEach((line,i) => {
      const row = rows[i];
      const el = line.querySelector('textarea');
      checks[i].onchange = () => { row.dipilih = checks[i].checked; update(); };
      const ai = line.querySelector('.et-ai');
      const reset = line.querySelector('.et-reset');
      const notice = line.querySelector('[role=status]');
      function refresh() {
        valid(el);
        reset.hidden = row.teks === row.asli;
        line.querySelector('details').hidden = reset.hidden;
        line.querySelector('.et-method').textContent = row.metode;
        ai.hidden = !canUseAi || row.teks.trim().length <= 100;
      }
      function apply(text, method = '') {
        row.teks = text;
        row.metode = method;
        if (el.value !== text) el.value = text;
        notice.textContent = '';
        refresh();
      }
      el.oninput = () => apply(el.value);
      reset.onclick = () => { apply(row.asli); el.focus(); };
      ai.onclick = async () => {
        const teks = row.teks;
        ai.disabled = true;
        notice.textContent = 'Gemini sedang meringkas TP...';
        try {
          const response = await fetch('/api/ai', {
            method: 'POST', mode: 'same-origin', redirect: 'error', cache: 'no-store',
            headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(65000),
            body: JSON.stringify({ action: 'ringkasTp', token: getSession()?.token, teks })
          });
          const json = await response.json();
          if (!json.ok) throw new Error(json.error || 'Gagal meringkas TP.');
          if (line.isConnected && row.teks === teks) {
            apply(json.data.teks, 'Diringkas oleh AI');
            notice.textContent = 'Periksa kembali kompetensi dan materi sebelum menyalin.';
          }
        } catch (err) {
          if (row.teks === teks) notice.textContent = err.message;
        } finally { ai.disabled = false; }
      };
      refresh();
      line.querySelector('.btn-ghost:not(.et-reset)').onclick = async () => {
        if (!valid(el)) { el.focus(); return; }
        try {
          await navigator.clipboard.writeText(row.teks.trim());
          status.textContent = `TP ${row.kode} disalin.`;
        } catch { el.focus(); el.select(); status.textContent = 'Teks dipilih. Gunakan perintah Salin.'; }
      };
    });
    update();
  }
  kelas.onchange = setMapel;
  mapel.onchange = semester.onchange = load;
  setMapel();
}
