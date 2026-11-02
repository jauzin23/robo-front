/**
 * Utilitários auxiliares para gestão de servidores e modelos YOLO.
 */

/**
 * Transforma uma string de nome num slug de ID compatível com URLs e identificadores de servidor.
 * Ex: "Fearless Roleplay 2.0" -> "fearless-roleplay-20"
 */
export function slugify(text: string): string {
  return text
    .toString()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-_]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Incrementa versão SemVer (patch, minor ou major).
 * Ex: "1.0.0" com "patch" -> "1.0.1"
 */
export function bumpSemver(
  version: string,
  type: "patch" | "minor" | "major" = "patch",
): string {
  const match = version.match(/^v?(\d+)\.(\d+)\.(\d+)/);
  if (!match) return "1.0.0";
  const [, majorStr, minorStr, patchStr] = match;
  let major = parseInt(majorStr, 10);
  let minor = parseInt(minorStr, 10);
  let patch = parseInt(patchStr, 10);

  if (type === "major") {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (type === "minor") {
    minor += 1;
    patch = 0;
  } else {
    patch += 1;
  }
  return `${major}.${minor}.${patch}`;
}

/**
 * Validação do formato SemVer simples (ex: "1.0.0" ou "v1.0.0").
 */
export function isValidSemver(version: string): boolean {
  return /^v?\d+\.\d+\.\d+$/.test(version.trim());
}

/**
 * Formata tamanho de bytes para exibição amigável em MB ou GB.
 */
export function formatBytes(bytes?: number, decimals: number = 1): string {
  if (!bytes || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1000) {
    return `${(mb / 1024).toFixed(decimals)} GB`;
  }
  return `${mb.toFixed(decimals)} MB`;
}
