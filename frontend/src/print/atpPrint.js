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
  const sekolah = config.nama_sekolah || 'SDN 15 BUNGA PASANG';
  const alamat = config.alamat_sekolah || '';
  const totalJp = items.reduce((s, r) => s + (parseInt(r.alokasiJp || 0, 10) || 0), 0);
  const cpUnique = Array.from(new Set(items.map(r => String(r.capaianPembelajaran || '').trim()).filter(Boolean)));
  const ks = kepsek || { nama: '.........................', nip: '-' };
  const gr = guru || { nama: '.........................', nip: '-' };

  const jjmInfo = audit?.hasSchedule
    ? `${audit.jpPerMinggu} JP/minggu (Pola: ${(audit.polaPertemuan || []).join('+') || '-'} | Target Sem. ${semester}: ${audit.targetJp} JP)`
    : 'Belum tertaut ke Jadwal Pelajaran';

  const bodyHtml = !isKktp ? `
    ${cpUnique.length > 0 ? `
      <div class="box">
        <strong>Capaian Pembelajaran (CP):</strong>
        <p style="margin:4px 0 0;">${cpUnique.map(c => escapeHtml(c)).join('<br>')}</p>
      </div>
    ` : ''}
    <table>
      <thead>
        <tr>
          <th style="width:18mm;text-align:center;">No. ATP</th>
          <th style="width:82mm;">Tujuan Pembelajaran (TP)</th>
          <th style="width:54mm;">Materi / Submateri</th>
          <th style="width:94mm;">KKTP (Indikator Ketercapaian)</th>
          <th style="width:20mm;text-align:center;">Alokasi</th>
        </tr>
      </thead>
      <tbody>
        ${items.map(it => {
          const kktpLines = parseKktpList(it.kktp);
          const kktpHtml = kktpLines.length > 0
            ? `<ol style="margin:0;padding-left:16px;">${kktpLines.map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ol>`
            : '-';
          return `
            <tr>
              <td style="text-align:center;font-weight:700;">${escapeHtml(it.noAtp)}</td>
              <td>${escapeHtml(it.tp)}</td>
              <td>
                <strong>${escapeHtml(it.materi || '-')}</strong>
                ${it.subMateri ? `<div style="font-size:8pt;color:#444;margin-top:2px;">${escapeHtml(it.subMateri)}</div>` : ''}
              </td>
              <td>${kktpHtml}</td>
              <td style="text-align:center;font-weight:700;">${it.alokasiJp} JP</td>
            </tr>
          `;
        }).join('')}
        <tr style="background:#eef2f7;font-weight:700;">
          <td colspan="4" style="text-align:right;">Total Alokasi Waktu Semester ${escapeHtml(semester)} (1 JP = 35 Menit)</td>
          <td style="text-align:center;">${totalJp} JP</td>
        </tr>
      </tbody>
    </table>
  ` : `
    <div class="box">
      <strong>Pedoman Skala Ketercapaian (KKTP):</strong>
      Skala 1 = Belum Berkembang | Skala 2 = Mulai Berkembang | Skala 3 = Berkembang Sesuai Harapan (Tuntas) | Skala 4 = Sangat Berkembang
    </div>
    ${items.map(it => {
      const kktpLines = parseKktpList(it.kktp);
      const list = kktpLines.length > 0 ? kktpLines : [it.tp];
      return `
        <div class="kktp-block">
          <div style="font-weight:700;margin-bottom:4px;">
            ${escapeHtml(it.noAtp)} | ${escapeHtml(it.materi || '-')} (${it.alokasiJp} JP)
          </div>
          <div style="margin-bottom:6px;font-size:8.6pt;"><strong>TP:</strong> ${escapeHtml(it.tp)}</div>
          <table>
            <thead>
              <tr>
                <th style="width:10mm;text-align:center;">No</th>
                <th style="width:92mm;">Indikator Ketercapaian</th>
                <th style="width:42mm;">Belum Berkembang (1)</th>
                <th style="width:42mm;">Mulai Berkembang (2)</th>
                <th style="width:42mm;">Sesuai Harapan (3)</th>
                <th style="width:42mm;">Sangat Berkembang (4)</th>
              </tr>
            </thead>
            <tbody>
              ${list.map((ind, idx) => `
                <tr>
                  <td style="text-align:center;">${idx + 1}</td>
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

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${isKktp ? 'KKTP' : 'ATP'} - ${escapeHtml(mapel)} ${escapeHtml(kelas)}</title>
  <style>
    @page { size: A4 landscape; margin: 11mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { margin: 0; font-family: Arial, Helvetica, sans-serif; font-size: 8.8pt; color: #111; }
    .head { border-bottom: 2px solid #111; padding-bottom: 6px; margin-bottom: 8px; text-align: center; }
    .head h1 { font-size: 12.5pt; margin: 0 0 2px; text-transform: uppercase; }
    .head .sub { font-size: 9pt; color: #333; }
    .meta { width: 100%; border-collapse: collapse; margin-bottom: 8px; font-size: 8.6pt; }
    .meta td { border: 0.5pt solid #cbd5e1; padding: 3px 6px; background: #f8fafc; }
    .box { border: 0.6pt solid #94a3b8; background: #f8fafc; padding: 6px 8px; margin-bottom: 8px; font-size: 8.5pt; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    th, td { border: 0.6pt solid #333; padding: 4px 6px; vertical-align: top; word-wrap: break-word; }
    thead { display: table-header-group; }
    thead th { background: #e8eef7; font-weight: 700; text-align: left; }
    tr { break-inside: avoid; }
    .kktp-block { break-inside: avoid; margin-bottom: 10px; }
    .ttd { width: 100%; border-collapse: collapse; margin-top: 12px; break-inside: avoid; }
    .ttd td { border: none; width: 50%; text-align: center; vertical-align: top; padding-top: 4px; }
  </style>
</head>
<body>
  <div class="head">
    <h1>${isKktp ? 'KRITERIA KETERCAPAIAN TUJUAN PEMBELAJARAN (KKTP)' : 'ALUR TUJUAN PEMBELAJARAN (ATP)'}</h1>
    <div class="sub">${escapeHtml(sekolah)}${alamat ? ' | ' + escapeHtml(alamat) : ''}</div>
  </div>
  <table class="meta">
    <tr>
      <td><strong>Mata Pelajaran:</strong> ${escapeHtml(mapel)}</td>
      <td><strong>Kelas / Fase:</strong> ${escapeHtml(kelas)} / Fase ${escapeHtml(fase || '-')}</td>
      <td><strong>Tahun Pelajaran:</strong> ${escapeHtml(tahunPelajaran)} (Sem. ${escapeHtml(semester)})</td>
    </tr>
    <tr>
      <td><strong>Jumlah TP:</strong> ${items.length} TP</td>
      <td><strong>Total Alokasi ATP:</strong> ${totalJp} JP</td>
      <td><strong>Acuan JJM Jadwal:</strong> ${escapeHtml(jjmInfo)}</td>
    </tr>
  </table>
  ${bodyHtml}
  <table class="ttd">
    <tr>
      <td>Mengetahui,<br>Kepala Sekolah<br><br><br><br><strong>${escapeHtml(ks.nama || '.........................')}</strong><br>NIP. ${escapeHtml(ks.nip || '-')}</td>
      <td>Bunga Pasang, .........................<br>Guru Kelas / Mata Pelajaran<br><br><br><br><strong>${escapeHtml(gr.nama || '.........................')}</strong><br>NIP. ${escapeHtml(gr.nip || '-')}</td>
    </tr>
  </table>
</body>
</html>`;

  printHtmlDocument(html, `${isKktp ? 'KKTP' : 'ATP'}_${mapel}_${kelas}_Sem${semester}`);
}
