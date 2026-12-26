const FORMULA_INJECTION_REGEX = /^[\s\u0000-\u001F\u007F\u00A0\u200B\uFEFF]*[=+\-@\t\r]/;
const CSV_QUOTE_NEEDED_REGEX = /[",\n\r]/;

/**
 * Neutralizes potential spreadsheet formula payloads (CWE-1236) before CSV quoting.
 */
export const neutralizeCsvFormula = (value) => {
  if (value === null || value === undefined) {
    return '';
  }

  const text = String(value);
  return FORMULA_INJECTION_REGEX.test(text) ? `'${text}` : text;
};

/**
 * Escapes a single CSV field using formula neutralization and RFC 4180 quoting.
 */
export const escapeCsvCell = (value) => {
  const safe = neutralizeCsvFormula(value);
  if (CSV_QUOTE_NEEDED_REGEX.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
};

/**
 * Serializes headers and data rows into an RFC 4180 CSV document.
 * Always emits the header row, including when rows is empty.
 */
export const buildCsvDocument = (headers, rows = []) => {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
};
