export interface CsvColumn<T = any> {
  id: string;
  header: string;
  getValue?: (item: T) => string | number | boolean | null | undefined;
}

/**
 * Escapes a single CSV value following RFC 4180.
 */
export function escapeCsvValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }

  let str: string;
  if (typeof value === "object") {
    if (value instanceof Date) {
      str = value.toISOString();
    } else {
      try {
        str = JSON.stringify(value);
      } catch {
        str = String(value);
      }
    }
  } else {
    str = String(value);
  }

  // Prepend single quote if string starts with formula characters (=, +, -, @) to prevent CSV formula execution
  if (
    str.startsWith("=") ||
    str.startsWith("+") ||
    str.startsWith("-") ||
    str.startsWith("@")
  ) {
    str = `'${str}`;
  }

  // If contains delimiter, quote, or newlines, quote the field and double internal quotes
  if (
    str.includes(",") ||
    str.includes('"') ||
    str.includes("\n") ||
    str.includes("\r")
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

/**
 * Generates the raw CSV content with UTF-8 BOM.
 */
export function generateCsvContent<T = any>(
  data: T[],
  visibleColumns: CsvColumn<T>[],
): string {
  const BOM = "\uFEFF";
  const headerRow = visibleColumns
    .map((col) => escapeCsvValue(col.header))
    .join(",");
  const rows = data.map((item) =>
    visibleColumns
      .map((col) => {
        const val = col.getValue ? col.getValue(item) : (item as any)[col.id];
        return escapeCsvValue(val);
      })
      .join(","),
  );

  return `${BOM}${headerRow}\r\n${rows.join("\r\n")}`;
}

/**
 * Exports data to CSV and triggers browser download.
 * Generates CSV with BOM for Excel/UTF-8 support.
 */
export function exportTableToCSV<T = any>(
  data: T[],
  visibleColumns: CsvColumn<T>[],
  filename: string,
): string {
  const csvContent = generateCsvContent(data, visibleColumns);

  if (typeof window !== "undefined" && typeof document !== "undefined") {
    try {
      const blob = new Blob([csvContent], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const safeFilename = filename.toLowerCase().endsWith(".csv")
        ? filename
        : `${filename}.csv`;

      link.setAttribute("href", url);
      link.setAttribute("download", safeFilename);
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Falha ao descarregar ficheiro CSV:", err);
    }
  }

  return csvContent;
}
