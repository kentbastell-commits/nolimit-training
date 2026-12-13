// Coach live mode helpers: the coach runs an athlete's session on the coach's
// own phone, beside the athlete. Clips and notes are written into the
// athlete's history as feedback already given (never the review queue).

/** Label stored on the session-level coach note; athletes see the zh form. */
export const COACH_SESSION_NOTE = { en: "Session notes", zh: "整节课点评" };

/**
 * Upload one clip with live progress. Times out on STALL, never on total
 * elapsed (CLAUDE.md #67): a healthy slow upload from abroad must finish.
 * XMLHttpRequest bypasses the app's fetch wrapper, so the coach key is set
 * here by hand; without it the upload route answers 401 once the lock is on.
 */
export function uploadClipWithProgress(
  file: File,
  onProgress: (percent: number) => void
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/uploadFormVideoFile?name=${encodeURIComponent(file.name || "clip.mp4")}`);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    try {
      const key = window.localStorage.getItem("nl_coach_key");
      if (key) xhr.setRequestHeader("x-coach-key", key);
    } catch {
      // storage unavailable: the server answers 401 and the caller reports it
    }
    let stallTimer: ReturnType<typeof setTimeout> | undefined;
    const armStall = () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        xhr.abort();
        reject(new Error("stalled"));
      }, 3 * 60 * 1000);
    };
    xhr.upload.onprogress = (event) => {
      armStall();
      if (event.lengthComputable) onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
    };
    xhr.onload = () => {
      let data: { url?: string; error?: string } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        // non-JSON answer (proxy error page): reported as a failed upload
      }
      if (xhr.status === 200 && data.url) resolve(String(data.url));
      else reject(new Error(data.error || `upload ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error("network"));
    xhr.onloadend = () => {
      if (stallTimer) clearTimeout(stallTimer);
    };
    armStall();
    xhr.send(file);
  });
}

/** Text appended to an entry that already carries an earlier note. */
export function appendCoachNote(previous: string, next: string): string {
  const a = String(previous || "").trim();
  const b = String(next || "").trim();
  return a && b ? `${a}\n${b}` : a || b;
}
