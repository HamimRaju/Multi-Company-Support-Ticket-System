export const cx = (...p: (string | false | undefined)[]) => p.filter(Boolean).join(" ");
export const initials = (name: string) =>
  name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();

const pad = (n: number) => String(n).padStart(2, "0");
export function formatCountdown(sec: number): string {
  const abs = Math.abs(sec), h = Math.floor(abs / 3600), m = Math.floor((abs % 3600) / 60), s = abs % 60;
  const body = h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  return sec < 0 ? `-${body}` : body;
}
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }) + " UTC";
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

/** Compact relative SLA text, e.g. "18m", "2h 05m", "1d 3h". */
export function formatDurationShort(ms: number): string {
  const abs = Math.abs(ms);
  const m = Math.floor(abs / 60000);
  if (m < 60) return `${Math.max(1, m)}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${pad(m % 60)}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function slaLabel(remainingSec: number | null): string {
  if (remainingSec === null) return "Met";
  if (remainingSec <= 0) return `Breached ${formatCountdown(remainingSec)}`;
  if (remainingSec <= 3600) return `Due ${formatCountdown(remainingSec)}`;
  return formatCountdown(remainingSec);
}
