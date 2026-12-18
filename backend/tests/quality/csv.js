// backend/tests/quality/csv.js
// Minimal RFC-4180 CSV parser and writer (no external dependencies).
// Handles quoted fields, escaped quotes (""), commas, and embedded CR/LF newlines.

/**
 * Escapes a single CSV field value according to RFC-4180.
 * Quotes the field when it contains a comma, double quote, CR, or LF.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function escapeCsvField(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serialises an array of row objects (or arrays) into an RFC-4180 CSV string
 * with CRLF line endings and a header row.
 *
 * @param {Array<Object|Array<unknown>>} rows
 * @param {string[]} columns
 * @returns {string}
 */
export function stringifyCsv(rows, columns) {
  const headerLine = columns.map((col) => escapeCsvField(col)).join(',');
  const dataLines = rows.map((row) =>
    Array.isArray(row)
      ? columns.map((_col, idx) => escapeCsvField(row[idx])).join(',')
      : columns.map((col) => escapeCsvField(row?.[col])).join(',')
  );
  return [headerLine, ...dataLines].join('\r\n') + '\r\n';
}

/**
 * Parses an RFC-4180 CSV string into raw string records (array of arrays).
 * Throws on unclosed quoted fields.
 *
 * @param {string} text
 * @returns {string[][]}
 */
export function parseCsvRecords(text) {
  const input = typeof text === 'string' ? text.replace(/^\uFEFF/, '') : '';
  if (input.length === 0) return [];

  const records = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 2;
        } else {
          inQuotes = false;
          i += 1;
        }
      } else {
        field += ch;
        i += 1;
      }
      continue;
    }

    if (ch === '"') {
      if (field.length > 0) {
        throw new Error(`Malformed CSV: unexpected quote inside unquoted field at index ${i}`);
      }
      inQuotes = true;
      i += 1;
    } else if (ch === ',') {
      row.push(field);
      field = '';
      i += 1;
    } else if (ch === '\r') {
      row.push(field);
      records.push(row);
      row = [];
      field = '';
      i += input[i + 1] === '\n' ? 2 : 1;
    } else if (ch === '\n') {
      row.push(field);
      records.push(row);
      row = [];
      field = '';
      i += 1;
    } else {
      field += ch;
      i += 1;
    }
  }

  if (inQuotes) {
    throw new Error('Malformed CSV: unclosed quoted field at end of input');
  }

  // Push final row unless we just ended on a newline with no trailing content
  if (row.length > 0 || field.length > 0) {
    row.push(field);
    records.push(row);
  }

  return records;
}

/**
 * Parses an RFC-4180 CSV string whose first row is a header into
 * `{ headers, rows }` where each row is an object keyed by header name.
 *
 * @param {string} text
 * @returns {{ headers: string[], rows: Array<Record<string, string>> }}
 */
export function parseCsv(text) {
  const records = parseCsvRecords(text);
  if (records.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = records[0].map((h) => h.trim());
  const rows = [];

  for (let r = 1; r < records.length; r++) {
    const rec = records[r];
    // Skip completely empty trailing lines
    if (rec.length === 1 && rec[0] === '') continue;
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = rec[c] ?? '';
    }
    rows.push(obj);
  }

  return { headers, rows };
}
