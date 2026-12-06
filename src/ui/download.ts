// Скачивание текста файлом: Blob + <a download>. Только браузер.

export function downloadText(fileName: string, text: string, type = "application/json"): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Ссылку освобождаем после того, как браузер начал скачивание.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
