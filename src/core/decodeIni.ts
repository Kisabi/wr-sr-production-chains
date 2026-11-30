/**
 * Декодирует байты ini-файла в строку.
 * Сначала строгий UTF-8; при невалидных байтах — windows-1250 (польские строки в модах).
 * BOM убирается в любом случае. Без node:* — работает и в Node, и в браузере.
 */
export function decodeIni(bytes: Uint8Array): string {
  // UTF-8 BOM (EF BB BF) отрезаем до декодирования, иначе в windows-1250 он превратился бы в «ďťż».
  let data = bytes;
  if (data.length >= 3 && data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) {
    data = data.subarray(3);
  }

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    text = new TextDecoder("windows-1250").decode(data);
  }

  // Подстраховка: U+FEFF в начале (например, BOM, оставшийся после двойного кодирования).
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}
