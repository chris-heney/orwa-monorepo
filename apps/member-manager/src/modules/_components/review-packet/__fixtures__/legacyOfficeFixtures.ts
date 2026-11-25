/** Test-only helpers for the legacy Office specs (not imported by app code). */
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Real Word 97-2003 output (Microsoft Office Word, code page 1252, UTF-16
 * pieces for the smart quotes / box glyphs): the blank ORWA travel-voucher
 * template an applicant uploaded as a Board / Employee List. Author names in
 * the document properties and the saved-by table were overwritten in place
 * with same-length placeholders; the body is an unfilled form.
 */
export const loadVoucherDoc = async () =>
  new Uint8Array(await readFile(resolve(here, "travel-voucher.doc")));

/** Flip the FIB `fEncrypted` bit of the WordDocument stream (first 512-byte sector that starts with the Word magic). */
export const encryptedVariantOf = (bytes: Uint8Array) => {
  const copy = Uint8Array.from(bytes);
  for (let offset = 512; offset + 0x0c < copy.length; offset += 512) {
    if (copy[offset] === 0xec && copy[offset + 1] === 0xa5) {
      copy[offset + 0x0b] |= 0x01; // 0x0100 fEncrypted (little-endian high byte)
      return copy;
    }
  }
  throw new Error("WordDocument stream not found");
};

/** Two-sheet board/staff workbook written by SheetJS in the requested format (BIFF8 for "xls"). */
export const makeWorkbook = async (bookType: "xls" | "xlsx" | "csv") => {
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ["Name", "Position", "Years"],
      ["Jane Doe", "Chair", 12],
      ["John Roe", "Operator", 3.5],
    ]),
    "Board"
  );
  if (bookType !== "csv") {
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([["Employee", "Role"], ["Ada Lovelace", "Clerk"]]),
      "Staff"
    );
  }
  return new Uint8Array(XLSX.write(workbook, { bookType, type: "array" }) as ArrayBuffer);
};

/** Smallest DOCX mammoth will read: content types, package rels, one paragraph. */
export const makeDocx = async (paragraph: string) => {
  const CFB = await import("cfb");
  const zip = CFB.utils.cfb_new();
  const add = (name: string, xml: string) =>
    CFB.utils.cfb_add(zip, name, new TextEncoder().encode(xml));
  add(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  );
  add(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  );
  add(
    "word/document.xml",
    '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      `<w:body><w:p><w:r><w:t>${paragraph}</w:t></w:r></w:p></w:body></w:document>`
  );
  return new Uint8Array(CFB.write(zip, { fileType: "zip", type: "array" }) as number[]);
};

/** Solid-grey PNG of the given size (stored, unfiltered scanlines). */
export const makePng = async (width: number, height: number) => {
  const { deflateSync } = await import("node:zlib");
  const crc32 = (data: Buffer) => {
    let crc = 0xffffffff;
    for (let index = 0; index < data.length; index += 1) {
      crc ^= data[index];
      for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 0; // greyscale
  const rows = Buffer.alloc((width + 1) * height, 0x99);
  for (let y = 0; y < height; y += 1) rows[y * (width + 1)] = 0; // filter: none
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(rows)),
      chunk("IEND", Buffer.alloc(0)),
    ])
  );
};

type DocxPart =
  | { text: string }
  | { picture: Uint8Array; contentType?: string; ext?: string }
  | { bookmark: string; text: string }
  | { mailto: string };

/**
 * DOCX with paragraphs and pasted pictures in the given order — the shape of
 * an applicant pasting a transcript screenshot into Word. Bookmarks mimic the
 * `_heading=h.*` anchors Google Docs exports; `mailto` adds a hyperlink.
 */
export const makeDocxWithParts = async (parts: DocxPart[]) => {
  const CFB = await import("cfb");
  const zip = CFB.utils.cfb_new();
  const add = (name: string, data: string | Uint8Array) =>
    CFB.utils.cfb_add(zip, name, typeof data === "string" ? new TextEncoder().encode(data) : data);
  const rels: string[] = [];
  const body: string[] = [];
  parts.forEach((part, index) => {
    if ("picture" in part) {
      const id = `rIdImg${index}`;
      const target = `media/image${index}${part.ext ?? ".png"}`;
      add(`word/${target}`, part.picture);
      rels.push(
        `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${target}"/>`
      );
      body.push(
        `<w:p><w:r><w:drawing><wp:inline><wp:extent cx="914400" cy="914400"/><wp:docPr id="${index + 1}" name="Picture ${index + 1}"/>` +
          `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>` +
          `<pic:nvPicPr><pic:cNvPr id="${index + 1}" name="Picture ${index + 1}"/><pic:cNvPicPr/></pic:nvPicPr>` +
          `<pic:blipFill><a:blip r:embed="${id}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
      );
    } else if ("bookmark" in part) {
      body.push(
        `<w:p><w:bookmarkStart w:id="${index}" w:name="${part.bookmark}"/><w:bookmarkEnd w:id="${index}"/><w:r><w:t>${part.text}</w:t></w:r></w:p>`
      );
    } else if ("mailto" in part) {
      const id = `rIdLink${index}`;
      rels.push(
        `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="mailto:${part.mailto}" TargetMode="External"/>`
      );
      body.push(`<w:p><w:hyperlink r:id="${id}"><w:r><w:t>${part.mailto}</w:t></w:r></w:hyperlink></w:p>`);
    } else {
      body.push(`<w:p><w:r><w:t>${part.text}</w:t></w:r></w:p>`);
    }
  });
  add(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Default Extension="png" ContentType="image/png"/>' +
      '<Default Extension="emf" ContentType="image/x-emf"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  );
  add(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  );
  add(
    "word/_rels/document.xml.rels",
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      rels.join("") +
      "</Relationships>"
  );
  add(
    "word/document.xml",
    '<?xml version="1.0" encoding="UTF-8"?><w:document ' +
      'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
      'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
      'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
      'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      `<w:body>${body.join("")}</w:body></w:document>`
  );
  return new Uint8Array(CFB.write(zip, { fileType: "zip", type: "array" }) as number[]);
};
