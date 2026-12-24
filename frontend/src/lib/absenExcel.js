const NAMA_BULAN_INDO = [
  '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const THIN_BORDER = {
  top: { style: 'thin', color: { argb: 'FF333333' } },
  left: { style: 'thin', color: { argb: 'FF333333' } },
  bottom: { style: 'thin', color: { argb: 'FF333333' } },
  right: { style: 'thin', color: { argb: 'FF333333' } }
};

function colIndexToLetter(colIdx) {
  let n = colIdx;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function buildMonthWorksheet(workbook, bData, {
  config = {},
  tampilkanRekap = true,
  modeIsi = 'TERISI',
  labelGuru = 'Guru Kelas',
  namaGuru = '',
  nipGuru = '',
  tempatKota = 'Bunga Pasang'
}) {
  const sheetTitle = `${NAMA_BULAN_INDO[bData.bulan]} ${bData.tahun}`.slice(0, 31);
  const ws = workbook.addWorksheet(sheetTitle, {
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.28, right: 0.28, top: 0.3, bottom: 0.3, header: 0.1, footer: 0.1 }
    }
  });

  const totalCols = tampilkanRekap ? 39 : 35;
  const lastColLetter = colIndexToLetter(totalCols);
  const namaSekolah = config.nama_sekolah || 'SDN 15 BUNGA PASANG';
  const npsn = config.npsn || '10302160';

  const widths = [
    { width: 4.5 },  // A: No
    { width: 13.5 }, // B: NISN/NIS
    { width: 29 },   // C: Nama Siswa
    { width: 5 }     // D: L/P
  ];
  for (let d = 1; d <= 31; d++) widths.push({ width: 3.2 });
  if (tampilkanRekap) {
    widths.push({ width: 4.2 }, { width: 4.2 }, { width: 4.2 }, { width: 4.8 });
  }
  ws.columns = widths;

  // Judul Kop
  ws.mergeCells(`A1:${lastColLetter}1`);
  ws.getCell('A1').value = `DAFTAR HADIR PESERTA DIDIK - ${namaSekolah} (NPSN: ${npsn})`;
  ws.getCell('A1').font = { name: 'Arial', size: 12, bold: true, color: { argb: 'FF16294D' } };

  ws.mergeCells(`A2:${lastColLetter}2`);
  ws.getCell('A2').value =
    `Kelas: ${bData.kelas} | Bulan: ${NAMA_BULAN_INDO[bData.bulan]} ${bData.tahun} | Semester ${bData.semester} TP ${bData.tahunPelajaran} | Hari Efektif (6 Hari): ${(bData.kalender && bData.kalender.hariEfektif) || 0} hari`;
  ws.getCell('A2').font = { name: 'Arial', size: 9, bold: true };

  // Header Tabel (Baris 4 & 5)
  ws.mergeCells('A4:A5');
  ws.mergeCells('B4:B5');
  ws.mergeCells('C4:C5');
  ws.mergeCells('D4:D5');
  ws.mergeCells('E4:AI4');

  ws.getCell('A4').value = 'No';
  ws.getCell('B4').value = 'NISN / NIS';
  ws.getCell('C4').value = 'Nama Peserta Didik';
  ws.getCell('D4').value = 'L/P';
  ws.getCell('E4').value = `Tanggal (${NAMA_BULAN_INDO[bData.bulan]} ${bData.tahun})`;

  if (tampilkanRekap) {
    ws.mergeCells('AJ4:AM4');
    ws.getCell('AJ4').value = 'Rekap';
    ws.getCell('AJ5').value = 'S';
    ws.getCell('AK5').value = 'I';
    ws.getCell('AL5').value = 'A';
    ws.getCell('AM5').value = 'Jml';
  }

  const detailHari = (bData.kalender && bData.kalender.detailHari) || [];
  const dayMap = {};
  detailHari.forEach((dh) => { dayMap[dh.hari] = dh; });

  for (let d = 1; d <= 31; d++) {
    const colIdx = 4 + d;
    const cell = ws.getRow(5).getCell(colIdx);
    cell.value = d;
  }

  [4, 5].forEach((rNum) => {
    const row = ws.getRow(rNum);
    row.height = 17;
    for (let c = 1; c <= totalCols; c++) {
      const cell = row.getCell(c);
      cell.border = THIN_BORDER;
      cell.font = { name: 'Arial', size: 8, bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };

      const dayNum = c - 4;
      const dh = dayNum >= 1 && dayNum <= 31 ? dayMap[dayNum] : null;
      if (rNum === 5 && dayNum >= 1 && dayNum <= 31) {
        if (!dh) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
        } else if (dh.dow === 0) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4D6D6' } };
        } else if (dh.isLibur) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDE8B9' } };
        } else {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5ECF6' } };
        }
      } else {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5ECF6' } };
      }
    }
  });

  // Baris Peserta Didik mulai baris 6
  const siswaList = bData.siswa || [];
  siswaList.forEach((s, idx) => {
    const rNum = 6 + idx;
    const row = ws.getRow(rNum);
    row.height = 16.5;

    const sKey = s.nisn || s.kunci;
    const logs = (bData.logHarian && bData.logHarian[sKey]) || {};
    const rek = (bData.rekapPerSiswa && bData.rekapPerSiswa[sKey]) || { sakit: 0, izin: 0, alpa: 0 };
    const mark = s.statusRoster === 'AKTIF_NON_DAPODIK' ? ' *' : '';

    row.getCell(1).value = idx + 1;
    row.getCell(2).value = s.nisn || s.nis || '-';
    row.getCell(3).value = s.nama + mark;
    row.getCell(4).value = s.jk || '-';

    for (let d = 1; d <= 31; d++) {
      const colIdx = 4 + d;
      const cell = row.getCell(colIdx);
      const dh = dayMap[d];

      if (!dh) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
      } else if ((s.arsirSebelumHari && d < s.arsirSebelumHari) || (s.arsirSetelahHari && d > s.arsirSetelahHari)) {
        cell.value = '-';
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCBD5E1' } };
      } else if (dh.dow === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4D6D6' } };
      } else if (dh.isLibur) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDE8B9' } };
      } else if (modeIsi !== 'BLANKO') {
        const entry = logs[d];
        cell.value = entry ? entry.status : '.';
      }
    }

    if (tampilkanRekap) {
      if (modeIsi === 'TERISI' && rek.modeInput === 'REKAP_MANUAL') {
        row.getCell(36).value = rek.sakit || 0;
        row.getCell(37).value = rek.izin || 0;
        row.getCell(38).value = rek.alpa || 0;
      } else {
        row.getCell(36).value = { formula: `COUNTIF(E${rNum}:AI${rNum},"S")` };
        row.getCell(37).value = { formula: `COUNTIF(E${rNum}:AI${rNum},"I")` };
        row.getCell(38).value = { formula: `COUNTIF(E${rNum}:AI${rNum},"A")` };
      }
      row.getCell(39).value = { formula: `SUM(AJ${rNum}:AL${rNum})` };
    }

    for (let c = 1; c <= totalCols; c++) {
      const cell = row.getCell(c);
      cell.border = THIN_BORDER;
      cell.font = {
        name: c === 2 ? 'Consolas' : 'Arial',
        size: 8,
        bold: c === 39
      };
      cell.alignment = {
        horizontal: c === 3 ? 'left' : 'center',
        vertical: 'middle',
        wrapText: c === 3
      };
    }
  });

  // Kotak Rekap L/P/Total & TTD Simetris
  const baseFootRow = 6 + Math.max(1, siswaList.length) + 2;
  const st = bData.statistikSiswa || { L: 0, P: 0, belumDiisi: 0, total: 0, belumDapodik: 0 };
  const wali = bData.waliKelas || { nama: '.........................', nip: '-' };
  const ks = bData.kepsek || { jabatan: 'Plt. Kepala Sekolah', nama: '.........................', nip: '-' };
  const ttdNama = namaGuru || wali.nama;
  const ttdNip = nipGuru || wali.nip;
  const akhirTgl = new Date(bData.tahun, bData.bulan, 0).getDate();

  ws.mergeCells(`A${baseFootRow}:N${baseFootRow}`);
  ws.getCell(`A${baseFootRow}`).value =
    `Rekap Peserta Didik: Laki-laki = ${st.L} | Perempuan = ${st.P} | Belum diisi = ${st.belumDiisi} | Total = ${st.total}`;
  ws.getCell(`A${baseFootRow}`).font = { name: 'Arial', size: 8.5, bold: true };

  ws.mergeCells(`A${baseFootRow + 1}:N${baseFootRow + 1}`);
  ws.getCell(`A${baseFootRow + 1}`).value =
    st.belumDapodik > 0
      ? `Catatan: (*) Peserta didik Belum Dapodik = ${st.belumDapodik} siswa. Arsir merah = Minggu, kuning = Libur, abu = Mutasi.`
      : 'Keterangan: Arsir merah muda = Minggu, kuning = Libur Kalender, abu-abu = Di luar masa aktif mutasi.';
  ws.getCell(`A${baseFootRow + 1}`).font = { name: 'Arial', size: 8 };

  // TTD Simetris Kiri (Kepsek) & Kanan (Guru)
  ws.mergeCells(`P${baseFootRow}:X${baseFootRow}`);
  ws.getCell(`P${baseFootRow}`).value = 'Mengetahui,';
  ws.getCell(`P${baseFootRow}`).alignment = { horizontal: 'center' };

  ws.mergeCells(`P${baseFootRow + 1}:X${baseFootRow + 1}`);
  ws.getCell(`P${baseFootRow + 1}`).value = ks.jabatan || 'Plt. Kepala Sekolah';
  ws.getCell(`P${baseFootRow + 1}`).alignment = { horizontal: 'center' };

  ws.mergeCells(`P${baseFootRow + 5}:X${baseFootRow + 5}`);
  ws.getCell(`P${baseFootRow + 5}`).value = ks.nama || '.........................';
  ws.getCell(`P${baseFootRow + 5}`).font = { name: 'Arial', size: 9, bold: true, underline: true };
  ws.getCell(`P${baseFootRow + 5}`).alignment = { horizontal: 'center' };

  ws.mergeCells(`P${baseFootRow + 6}:X${baseFootRow + 6}`);
  ws.getCell(`P${baseFootRow + 6}`).value = `NIP. ${ks.nip || '-'}`;
  ws.getCell(`P${baseFootRow + 6}`).alignment = { horizontal: 'center' };

  const rightEndCol = lastColLetter;
  ws.mergeCells(`AA${baseFootRow}:${rightEndCol}${baseFootRow}`);
  ws.getCell(`AA${baseFootRow}`).value = `${tempatKota}, ${akhirTgl} ${NAMA_BULAN_INDO[bData.bulan]} ${bData.tahun}`;
  ws.getCell(`AA${baseFootRow}`).alignment = { horizontal: 'center' };

  ws.mergeCells(`AA${baseFootRow + 1}:${rightEndCol}${baseFootRow + 1}`);
  ws.getCell(`AA${baseFootRow + 1}`).value = labelGuru || 'Guru Kelas';
  ws.getCell(`AA${baseFootRow + 1}`).alignment = { horizontal: 'center' };

  ws.mergeCells(`AA${baseFootRow + 5}:${rightEndCol}${baseFootRow + 5}`);
  ws.getCell(`AA${baseFootRow + 5}`).value = ttdNama;
  ws.getCell(`AA${baseFootRow + 5}`).font = { name: 'Arial', size: 9, bold: true, underline: true };
  ws.getCell(`AA${baseFootRow + 5}`).alignment = { horizontal: 'center' };

  ws.mergeCells(`AA${baseFootRow + 6}:${rightEndCol}${baseFootRow + 6}`);
  ws.getCell(`AA${baseFootRow + 6}`).value = `NIP. ${ttdNip}`;
  ws.getCell(`AA${baseFootRow + 6}`).alignment = { horizontal: 'center' };
}

export async function downloadAbsenExcel({
  bulanDataList = [],
  config = {},
  tampilkanRekap = true,
  modeIsi = 'TERISI',
  labelGuru = 'Guru Kelas',
  namaGuru = '',
  nipGuru = '',
  fileName = 'Daftar_Hadir_SDN15BP.xlsx'
}) {
  if (!bulanDataList || bulanDataList.length === 0) {
    throw new Error('Data absensi belum tersedia untuk diekspor.');
  }

  const excelMod = await import('exceljs');
  const ExcelJS = excelMod.default || excelMod;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = config.nama_sekolah || 'SDN 15 BUNGA PASANG';
  workbook.created = new Date();

  bulanDataList.forEach((bData) => {
    buildMonthWorksheet(workbook, bData, {
      config,
      tampilkanRekap,
      modeIsi,
      labelGuru,
      namaGuru,
      nipGuru
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
