// Grabs still frames from a clip that is already on the page.

// ~150-300 KB as JPEG: sharp on a phone, and a few seconds to send from abroad
// where uploads run at ~40 KB/s.
const LONG_SIDE = 1280;

export function frameSize(w: number, h: number): { w: number; h: number } {
  const k = Math.min(1, LONG_SIDE / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

function once(target: HTMLMediaElement, event: string, ms: number): Promise<boolean> {
  return new Promise(resolve => {
    const finish = (ok: boolean) => { clearTimeout(timer); target.removeEventListener(event, yes); target.removeEventListener("error", no); resolve(ok); };
    const yes = () => finish(true), no = () => finish(false);
    const timer = setTimeout(no, ms);
    target.addEventListener(event, yes); target.addEventListener("error", no);
  });
}

/** Shows the frame at `time`. Resolves once the picture has actually changed. */
export async function seekTo(video: HTMLVideoElement, time: number): Promise<boolean> {
  const end = Number.isFinite(video.duration) ? Math.max(0, video.duration - 0.04) : time;
  const target = Math.max(0, Math.min(end, time));
  if (Math.abs(video.currentTime - target) < 0.001 && !video.seeking && video.readyState >= 2) return true;
  const landed = once(video, "seeked", 8000);
  video.currentTime = target;
  return landed;
}

/** Copies the frame on screen. Throws when the browser will not let us read it
 *  back (a clip served from the media hostname taints the canvas). */
export async function grabFrame(video: HTMLVideoElement): Promise<HTMLCanvasElement> {
  if (video.readyState < 2 && !(await once(video, "loadeddata", 8000))) throw new Error("not loaded");
  if (!video.videoWidth) throw new Error("no picture");
  const size = frameSize(video.videoWidth, video.videoHeight);
  const canvas = document.createElement("canvas");
  canvas.width = size.w; canvas.height = size.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.drawImage(video, 0, 0, size.w, size.h);
  ctx.getImageData(0, 0, 1, 1);
  return canvas;
}

/** Same clip, read through our own address so its frames can be saved. */
export async function readableCopy(url: string): Promise<{ video: HTMLVideoElement; release: () => void }> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("clip not available");
  const href = URL.createObjectURL(await response.blob());
  const video = document.createElement("video");
  video.muted = true; video.playsInline = true; video.preload = "auto"; video.src = href;
  const release = () => { video.removeAttribute("src"); video.load(); URL.revokeObjectURL(href); };
  video.load();
  if (video.readyState < 2 && !(await once(video, "loadeddata", 15000))) { release(); throw new Error("clip not readable"); }
  return { video, release };
}
