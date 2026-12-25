function setupSisfoBridge() {
  return setupSisfoBridge_();
}

function setupSisfoBridge_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) throw new Error('Server sibuk. Coba lagi nanti.');
  try {
    const props = PropertiesService.getScriptProperties();
    if (!String(props.getProperty('SS_ID') || '').trim()) {
      throw new Error('SS_ID belum diatur. Periksa Script Properties sebelum melanjutkan.');
    }
    const ss = getSpreadsheet_();
    const missing = [EXISTING_SHEETS.SISWA, EXISTING_SHEETS.GTK, EXISTING_SHEETS.MASUK, EXISTING_SHEETS.KELUAR]
      .filter(name => !ss.getSheetByName(name));
    if (missing.length) throw new Error('Tab SISFO tidak ditemukan: ' + missing.join(', '));

    const key = 'SISFO_BRIDGE_SECRET';
    const existing = props.getProperty(key);
    if (existing === null) {
      const secret = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
      props.setProperty(key, secret);
      if (props.getProperty(key) !== secret) throw new Error('Kunci belum tersimpan. Periksa Script Properties.');
    } else if (existing.trim() !== existing || existing.length < 32) {
      throw new Error('Kunci lama tidak diubah. Periksa panjang kunci minimal 32 karakter tanpa spasi di awal atau akhir.');
    }
    const status = existing === null ? 'Kunci penghubung dibuat.' : 'Kunci penghubung lama dipertahankan.';
    Logger.log('Empat tab SISFO ditemukan. ' + status + ' Tidak ada data yang disalin.');
  } finally {
    lock.releaseLock();
  }
}
