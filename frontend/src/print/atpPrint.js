import { escapeHtml } from '../lib/ui.js';
import { printHtmlDocument } from './absenPrint.js';

function parseKktpList(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  return raw
    .split(/\r?\n/)
    .map(l => l.replace(/^\d+[.)]\s*/, '').replace(/^[-*•]\s*/, '').trim())
    .filter(Boolean);
}

export function printAtpOrKktp({
  mode = 'atp',
  tahunPelajaran = '2026/2027',
  semester = 'I',
  kelas = '',
  fase = '',
  mapel = '',
  items = [],
  audit = null,
  config = {},
  kepsek = null,
  guru = null
}) {
  const isKktp = mode === 'kktp';
  const sekolah = String(config.nama_sekolah || 'SDN 15 BUNGA PASANG').replace(/^UPT\s+/i, '');
  const alamat = config.alamat_sekolah || 'Jl. Bunga Pasang I';
  const npsn = config.npsn || '10302160';
  const totalJp = items.reduce((s, r) => s + (parseInt(r.alokasiJp || 0, 10) || 0), 0);
  const cpUnique = Array.from(new Set(items.map(r => String(r.capaianPembelajaran || '').trim()).filter(Boolean)));
  const ks = kepsek || { jabatan: 'Plt. Kepala Sekolah', nama: '.........................', nip: '-' };
  const gr = guru || { nama: '.........................', nip: '-', label: 'Guru Kelas / Mata Pelajaran' };
  const semLabel = semester === 'II' ? 'II (Genap)' : 'I (Ganjil)';

  const jjmInfo = audit?.hasSchedule
    ? `${audit.jpPerMinggu} JP/minggu (Pola ${(audit.polaPertemuan || []).join('+') || '-'} | Target: ${audit.targetJp} JP)`
    : 'Belum tertaut ke Jadwal Pelajaran';

  const bodyHtml = !isKktp ? `
    ${cpUnique.length > 0 ? `
      <div class="callout-box">
        <div class="callout-title">Capaian Pembelajaran (CP)</div>
        <div class="callout-text">${cpUnique.map(c => escapeHtml(c)).join('<br>')}</div>
      </div>
    ` : ''}
    <table class="data-tbl">
      <thead>
        <tr>
          <th class="th-dark" style="width:9%;text-align:center;">No. ATP</th>
          <th style="width:30%;">Tujuan Pembelajaran (TP)</th>
          <th style="width:20%;">Materi / Submateri</th>
          <th style="width:33%;">KKTP (Indikator Ketercapaian)</th>
          <th style="width:8%;text-align:center;">Alokasi</th>
        </tr>
      </thead>
      <tbody>
        ${items.length === 0
          ? '<tr><td colspan="5" style="text-align:center;padding:8mm;color:#64748b;">Belum ada data ATP untuk semester ini.</td></tr>'
          : items.map((it, idx) => {
            const kktpLines = parseKktpList(it.kktp);
            const kktpHtml = kktpLines.length > 0
              ? `<ol class="kktp-list">${kktpLines.map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ol>`
              : '<span class="muted">-</span>';
            return `
              <tr class="${idx % 2 === 1 ? 'row-alt' : ''}">
                <td class="col-code">${escapeHtml(it.noAtp)}</td>
                <td>${escapeHtml(it.tp)}</td>
                <td>
                  <div class="materi-main">${escapeHtml(it.materi || '-')}</div>
                  ${it.subMateri ? `<div class="materi-sub">${escapeHtml(it.subMateri)}</div>` : ''}
                </td>
                <td>${kktpHtml}</td>
                <td class="col-jp"><span class="jp-pill">${it.alokasiJp} JP</span></td>
              </tr>
            `;
          }).join('')}
        <tr class="row-total">
          <td colspan="4" style="text-align:right;">Total Alokasi Waktu Semester ${escapeHtml(semLabel)} (1 JP = 35 Menit)</td>
          <td style="text-align:center;">${totalJp} JP</td>
        </tr>
      </tbody>
    </table>
  ` : `
    <div class="callout-box">
      <div class="callout-title">Pedoman Skala Ketercapaian (KKTP)</div>
      <div class="scale-pills">
        <span class="sc-pill sc-1"><strong>1</strong> Belum Berkembang</span>
        <span class="sc-pill sc-2"><strong>2</strong> Mulai Berkembang</span>
        <span class="sc-pill sc-3"><strong>3</strong> Berkembang Sesuai Harapan (Tuntas)</span>
        <span class="sc-pill sc-4"><strong>4</strong> Sangat Berkembang</span>
      </div>
    </div>
    ${items.length === 0
      ? '<div class="empty-box">Belum ada data ATP / KKTP untuk semester ini.</div>'
      : items.map(it => {
        const kktpLines = parseKktpList(it.kktp);
        const list = kktpLines.length > 0 ? kktpLines : [it.tp];
        return `
          <div class="kktp-card">
            <div class="kktp-card-head">
              <div class="kktp-card-left">
                <span class="code-badge">${escapeHtml(it.noAtp)}</span>
                <strong>${escapeHtml(it.materi || '-')}</strong>
                ${it.subMateri ? `<span class="kktp-sub-sep">· ${escapeHtml(it.subMateri)}</span>` : ''}
              </div>
              <span class="jp-pill">${it.alokasiJp} JP</span>
            </div>
            <div class="kktp-tp-line"><strong>Tujuan Pembelajaran:</strong> ${escapeHtml(it.tp)}</div>
            <table class="data-tbl kktp-tbl">
              <thead>
                <tr>
                  <th class="th-dark" style="width:4.5%;text-align:center;">No</th>
                  <th style="width:31.5%;">Indikator Ketercapaian</th>
                  <th class="th-s1" style="width:16%;">Belum Berkembang (1)</th>
                  <th class="th-s2" style="width:16%;">Mulai Berkembang (2)</th>
                  <th class="th-s3" style="width:16%;">Sesuai Harapan (3)</th>
                  <th class="th-s4" style="width:16%;">Sangat Berkembang (4)</th>
                </tr>
              </thead>
              <tbody>
                ${list.map((ind, idx) => `
                  <tr class="${idx % 2 === 1 ? 'row-alt' : ''}">
                    <td style="text-align:center;font-weight:700;color:#475569;">${idx + 1}</td>
                    <td>${escapeHtml(ind)}</td>
                    <td>Memerlukan bimbingan penuh pada indikator ini.</td>
                    <td>Mampu menunjukkan sebagian indikator dengan arahan.</td>
                    <td>Mampu menunjukkan indikator secara mandiri dan tepat.</td>
                    <td>Mampu menunjukkan indikator dengan sangat baik dan konsisten.</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
      }).join('')}
  `;

  const docTitle = isKktp
    ? 'KRITERIA KETERCAPAIAN TUJUAN PEMBELAJARAN (KKTP)'
    : 'ALUR TUJUAN PEMBELAJARAN (ATP)';

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${isKktp ? 'KKTP' : 'ATP'} - ${escapeHtml(mapel)} ${escapeHtml(kelas)} Sem ${escapeHtml(semester)}</title>
  <style>
    @page { size: A4 landscape; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #191c21;
      font-family: 'Segoe UI Variable', 'Segoe UI', Arial, sans-serif;
      font-size: 8.6pt;
      line-height: 1.32;
    }
    .hdr-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6mm;
      padding: 3.2mm 4.8mm;
      background: #16294d;
      color: #ffffff;
      border-radius: 6px;
      border-bottom: 2.5pt solid #a97c26;
      margin-bottom: 3mm;
    }
    .hdr-left h1 {
      margin: 0;
      font-size: 12.6pt;
      font-weight: 700;
      letter-spacing: 0.4px;
      color: #ffffff;
    }
    .hdr-sub {
      margin-top: 0.8mm;
      font-size: 8pt;
      color: #dbe6f7;
    }
    .hdr-badges {
      display: flex;
      align-items: center;
      gap: 2mm;
      flex-shrink: 0;
    }
    .hdr-pill {
      background: rgba(255, 255, 255, 0.14);
      border: 0.8pt solid rgba(255, 255, 255, 0.28);
      border-radius: 5px;
      padding: 1.4mm 3mm;
      text-align: center;
      line-height: 1.22;
    }
    .hdr-pill small {
      display: block;
      font-size: 6.4pt;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #cbd9f2;
    }
    .hdr-pill strong {
      font-size: 9pt;
      color: #ffffff;
    }
    .meta-strip {
      display: grid;
      grid-template-columns: 1.2fr 0.9fr 1.4fr;
      gap: 2.4mm;
      margin-bottom: 3mm;
    }
    .meta-item {
      background: #f8fafc;
      border: 0.7pt solid #cbd5e1;
      border-left: 2.6pt solid #1b4b91;
      border-radius: 4px;
      padding: 1.6mm 2.8mm;
    }
    .meta-item small {
      display: block;
      font-size: 6.8pt;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #64748b;
      font-weight: 600;
    }
    .meta-item strong {
      display: block;
      margin-top: 0.4mm;
      font-size: 8.6pt;
      color: #16294d;
    }
    .callout-box {
      background: #f8fafc;
      border: 0.7pt solid #cbd5e1;
      border-left: 3pt solid #a97c26;
      border-radius: 4px;
      padding: 2mm 3mm;
      margin-bottom: 3mm;
    }
    .callout-title {
      font-size: 8pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      color: #16294d;
      margin-bottom: 1mm;
    }
    .callout-text {
      font-size: 8.3pt;
      color: #334155;
      line-height: 1.35;
    }
    .scale-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 2mm;
    }
    .sc-pill {
      display: inline-flex;
      align-items: center;
      gap: 1.2mm;
      font-size: 7.8pt;
      padding: 0.6mm 2.2mm;
      border-radius: 4px;
      border: 0.6pt solid #cbd5e1;
    }
    .sc-1 { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
    .sc-2 { background: #fffbeb; border-color: #fde68a; color: #92400e; }
    .sc-3 { background: #eff6ff; border-color: #bfdbfe; color: #1e3a8a; }
    .sc-4 { background: #f0fdf4; border-color: #bbf7d0; color: #166534; }
    .data-tbl {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      border: 0.9pt solid #16294d;
      margin-bottom: 3mm;
    }
    .data-tbl thead { display: table-header-group; }
    .data-tbl tr { page-break-inside: avoid; break-inside: avoid; }
    .data-tbl th, .data-tbl td {
      border: 0.6pt solid #cbd5e1;
      padding: 1.8mm 2.2mm;
      vertical-align: top;
      overflow-wrap: break-word;
      word-break: break-word;
    }
    .data-tbl thead th {
      background: #1b4b91;
      color: #ffffff;
      font-weight: 700;
      font-size: 8.3pt;
      text-align: left;
      border-color: #163d78;
      padding: 2mm 2.2mm;
    }
    .data-tbl thead th.th-dark { background: #16294d; }
    .data-tbl thead th.th-s1 { background: #991b1b; text-align: center; font-size: 7.8pt; }
    .data-tbl thead th.th-s2 { background: #b45309; text-align: center; font-size: 7.8pt; }
    .data-tbl thead th.th-s3 { background: #1b4b91; text-align: center; font-size: 7.8pt; }
    .data-tbl thead th.th-s4 { background: #166534; text-align: center; font-size: 7.8pt; }
    .row-alt td { background: #f8fafc; }
    .row-total td {
      background: #eef5ff;
      color: #16294d;
      font-weight: 700;
      border-top: 1pt solid #16294d;
    }
    .col-code {
      text-align: center;
      font-weight: 700;
      font-family: 'Cascadia Mono', Consolas, monospace;
      font-size: 8.2pt;
      color: #16294d;
    }
    .col-jp { text-align: center; vertical-align: middle !important; }
    .jp-pill {
      display: inline-block;
      padding: 0.5mm 2mm;
      background: #eef5ff;
      border: 0.6pt solid #bfdbfe;
      border-radius: 99px;
      font-weight: 700;
      font-size: 7.9pt;
      color: #1b4b91;
      white-space: nowrap;
    }
    .materi-main { font-weight: 700; color: #16294d; }
    .materi-sub { font-size: 7.8pt; color: #475569; margin-top: 0.6mm; }
    .kktp-list { margin: 0; padding-left: 4.2mm; }
    .kktp-list li { margin-bottom: 0.6mm; }
    .kktp-list li:last-child { margin-bottom: 0; }
    .muted { color: #94a3b8; }
    .kktp-card {
      break-inside: avoid;
      page-break-inside: avoid;
      border: 0.8pt solid #cbd5e1;
      border-radius: 5px;
      overflow: hidden;
      margin-bottom: 3.5mm;
    }
    .kktp-card-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 3mm;
      padding: 1.8mm 2.8mm;
      background: #eef5ff;
      border-bottom: 0.7pt solid #cbd5e1;
      border-left: 3pt solid #16294d;
      color: #16294d;
    }
    .kktp-card-left {
      display: flex;
      align-items: center;
      gap: 2mm;
      flex-wrap: wrap;
      font-size: 8.6pt;
    }
    .code-badge {
      font-family: 'Cascadia Mono', Consolas, monospace;
      font-size: 7.8pt;
      font-weight: 700;
      padding: 0.4mm 1.8mm;
      background: #16294d;
      color: #ffffff;
      border-radius: 3px;
    }
    .kktp-sub-sep { font-size: 8.2pt; color: #475569; font-weight: 500; }
    .kktp-tp-line {
      padding: 1.6mm 2.8mm;
      background: #ffffff;
      border-bottom: 0.6pt solid #e2e8f0;
      font-size: 8.3pt;
      color: #334155;
    }
    .kktp-tbl { border: 0; margin-bottom: 0; font-size: 8pt; }
    .empty-box {
      border: 0.8pt dashed #cbd5e1;
      padding: 8mm;
      text-align: center;
      color: #64748b;
      border-radius: 5px;
      margin-bottom: 4mm;
    }
    .ttd-wrap {
      display: flex;
      justify-content: space-between;
      padding: 0 18mm;
      margin-top: 5mm;
      font-size: 8.6pt;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .ttd-col {
      width: 74mm;
      text-align: center;
      line-height: 1.32;
    }
    .ttd-space { height: 14mm; }
    .ttd-name { font-weight: 700; text-decoration: underline; color: #16294d; }
    .ttd-nip { font-size: 8pt; color: #334155; margin-top: 0.4mm; }
  </style>
</head>
<body>
  <header class="hdr-banner">
    <div class="hdr-left">
      <h1>${docTitle}</h1>
      <div class="hdr-sub">${escapeHtml(sekolah)}${alamat ? ' · ' + escapeHtml(alamat) : ''}${npsn ? ' · NPSN ' + escapeHtml(npsn) : ''}</div>
    </div>
    <div class="hdr-badges">
      <div class="hdr-pill">
        <small>Kelas / Fase</small>
        <strong>${escapeHtml(kelas)} · Fase ${escapeHtml(fase || '-')}</strong>
      </div>
      <div class="hdr-pill">
        <small>Semester</small>
        <strong>${escapeHtml(semLabel)}</strong>
      </div>
      <div class="hdr-pill">
        <small>Tahun Pelajaran</small>
        <strong>${escapeHtml(tahunPelajaran)}</strong>
      </div>
    </div>
  </header>

  <div class="meta-strip">
    <div class="meta-item">
      <small>Mata Pelajaran</small>
      <strong>${escapeHtml(mapel)}</strong>
    </div>
    <div class="meta-item">
      <small>Ringkasan ATP Semester ${escapeHtml(semester)}</small>
      <strong>${items.length} TP · Total ${totalJp} JP</strong>
    </div>
    <div class="meta-item">
      <small>Acuan JJM Jadwal Pelajaran</small>
      <strong>${escapeHtml(jjmInfo)}</strong>
    </div>
  </div>

  ${bodyHtml}

  <div class="ttd-wrap">
    <div class="ttd-col">
      <div>Mengetahui,</div>
      <div>${escapeHtml(ks.jabatan || 'Plt. Kepala Sekolah')}</div>
      <div class="ttd-space"></div>
      <div class="ttd-name">${escapeHtml(ks.nama || '.........................')}</div>
      <div class="ttd-nip">NIP. ${escapeHtml(ks.nip || '-')}</div>
    </div>
    <div class="ttd-col">
      <div>Bunga Pasang, ...........................</div>
      <div>${escapeHtml(gr.label || 'Guru Kelas / Mata Pelajaran')}</div>
      <div class="ttd-space"></div>
      <div class="ttd-name">${escapeHtml(gr.nama || '.........................')}</div>
      <div class="ttd-nip">NIP. ${escapeHtml(gr.nip || '-')}</div>
    </div>
  </div>
</body>
</html>`;

  printHtmlDocument(html, {
    title: `${isKktp ? 'KKTP' : 'ATP'} - ${mapel} ${kelas} Sem ${semester}`,
    skipKop: true
  });
}
