export function resolveBlankoTpList(masterTp = [], atpItems = [], fallbackCount = 5) {
  const cleanMaster = (Array.isArray(masterTp) ? masterTp : [])
    .filter(t => t && (String(t.kodeTp || '').trim() || String(t.deskripsiTp || '').trim()))
    .map((t, i) => ({
      kodeTp: String(t.kodeTp || '').trim() || `TP ${i + 1}`,
      deskripsiTp: String(t.deskripsiTp || '').trim(),
      bobotPersen: Number.isFinite(Number(t.bobotPersen)) ? Number(t.bobotPersen) : '',
      masukPts: t.masukPts !== false
    }));

  if (cleanMaster.length > 0) {
    return { source: 'MASTER_TP', label: 'Master TP', items: cleanMaster };
  }

  const cleanAtp = (Array.isArray(atpItems) ? atpItems : [])
    .filter(a => a && (String(a.tp || a.deskripsiTp || '').trim() || String(a.noAtp || '').trim()))
    .map((a, i) => {
      const no = String(a.noAtp || '').trim();
      const kode = no ? (/^TP\b/i.test(no) ? no : `TP ${no}`) : `TP ${i + 1}`;
      return {
        kodeTp: kode,
        deskripsiTp: String(a.tp || a.deskripsiTp || '').trim(),
        bobotPersen: '',
        masukPts: true
      };
    });

  if (cleanAtp.length > 0) {
    return { source: 'ATP', label: 'Data ATP', items: cleanAtp };
  }

  const count = Math.max(1, Math.min(10, Number(fallbackCount) || 5));
  return {
    source: 'KOSONG',
    label: 'Kolom Kosong',
    items: Array.from({ length: count }, (_, i) => ({
      kodeTp: `TP ${i + 1}`,
      deskripsiTp: '',
      bobotPersen: '',
      masukPts: true
    }))
  };
}
