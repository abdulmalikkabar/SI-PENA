function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/\uFFFD/g, '-');
}

function extractParagraphText(pXml) {
  const withBreaks = pXml
    .replace(/<w:tab\b[^>]*\/>/g, ' ')
    .replace(/<w:(?:br|cr)\b[^>]*\/>/g, '\n');
  const parts = [];
  const re = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
  let m;
  while ((m = re.exec(withBreaks)) !== null) {
    parts.push(decodeXmlEntities(m[1]));
  }
  return parts.join('').replace(/[ \t]+/g, ' ').trim();
}

function extractCellText(tcXml) {
  const paras = [];
  const re = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  let m;
  while ((m = re.exec(tcXml)) !== null) {
    const txt = extractParagraphText(m[1]);
    if (txt) paras.push(txt);
  }
  return paras.join('\n').trim();
}

export function parseWordDocumentXml(xmlString) {
  const xml = String(xmlString || '');
  const rows = [];
  const textBlocks = [];

  const tblRe = /<w:tbl\b[^>]*>([\s\S]*?)<\/w:tbl>/g;
  let tblMatch;
  while ((tblMatch = tblRe.exec(xml)) !== null) {
    const trRe = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g;
    let trMatch;
    while ((trMatch = trRe.exec(tblMatch[1])) !== null) {
      const cells = [];
      const tcRe = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g;
      let tcMatch;
      while ((tcMatch = tcRe.exec(trMatch[1])) !== null) {
        cells.push(extractCellText(tcMatch[1]));
      }
      if (cells.some(Boolean)) {
        rows.push(cells);
        textBlocks.push(cells.join(' | '));
      }
    }
  }

  // Fallback paragraf di luar tabel bila dokumen tidak memakai tabel
  if (textBlocks.length === 0) {
    const pRe = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
    let pMatch;
    while ((pMatch = pRe.exec(xml)) !== null) {
      const txt = extractParagraphText(pMatch[1]);
      if (txt) textBlocks.push(txt);
    }
  }

  return {
    rows,
    plainText: textBlocks.join('\n')
  };
}

async function inflateRawBytes(compressed) {
  if (typeof DecompressionStream === 'function') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(compressed);
    writer.close();
    const res = new Response(ds.readable);
    return new Uint8Array(await res.arrayBuffer());
  }
  const { inflateRawSync } = await import('node:zlib');
  return new Uint8Array(inflateRawSync(compressed));
}

export async function extractDocxFromBuffer(arrayBuffer) {
  const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Cari End of Central Directory (0x06054b50) dari belakang
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Berkas Word (.docx) tidak valid atau rusak. Pastikan formatnya .docx (bukan .doc lama).');
  }

  const cdEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');

  for (let i = 0; i < cdEntries; i++) {
    if (cdOffset + 46 > bytes.length || view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);
    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));

    if (name === 'word/document.xml') {
      const lhNameLen = view.getUint16(localHeaderOffset + 26, true);
      const lhExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
      const compBytes = bytes.subarray(dataStart, dataStart + compSize);

      let xmlBytes;
      if (method === 0) {
        xmlBytes = compBytes;
      } else if (method === 8) {
        xmlBytes = await inflateRawBytes(compBytes);
      } else {
        throw new Error(`Metode kompresi ZIP (.docx) tidak didukung (${method}).`);
      }
      return parseWordDocumentXml(decoder.decode(xmlBytes));
    }
    cdOffset += 46 + nameLen + extraLen + commentLen;
  }

  throw new Error('Isi dokumen (word/document.xml) tidak ditemukan di dalam berkas .docx.');
}
