'use client';
// Screen sharing for the AI Screen Helper.
// The person picks "Entire screen" once; frames are taken only when the AI needs to look
// (when the person finishes speaking or presses Look), so it keeps working while this tab
// is minimised or another app is in front.

export function screenShareSupported() {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
}

export async function startScreenShare() {
  if (!screenShareSupported()) throw new Error('Screen sharing needs Google Chrome or Microsoft Edge on a computer');
  try {
    return await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: 'monitor', frameRate: { ideal: 5, max: 10 }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: false,
      selfBrowserSurface: 'include',
      surfaceSwitching: 'include',
      monitorTypeSurfaces: 'include',
    });
  } catch (e) {
    if (e?.name === 'NotAllowedError') throw new Error('Screen sharing was cancelled');
    throw new Error('Could not start screen sharing: ' + (e?.message || e));
  }
}

export function shareKind(stream) {
  const t = stream?.getVideoTracks?.()[0];
  const ds = t?.getSettings?.().displaySurface;
  return ds === 'monitor' ? 'Entire screen' : ds === 'window' ? 'One window' : ds === 'browser' ? 'One browser tab' : 'Screen';
}

// Grab the current frame as a JPEG data URL (max 1600 px wide)
export async function grabFrame(stream, video) {
  const track = stream?.getVideoTracks?.()[0];
  if (!track || track.readyState !== 'live') return null;
  let source = null;
  let w = 0;
  let h = 0;
  try {
    if (typeof window.ImageCapture !== 'undefined') {
      const bmp = await new window.ImageCapture(track).grabFrame();
      source = bmp;
      w = bmp.width;
      h = bmp.height;
    }
  } catch {}
  if (!source && video && video.videoWidth) {
    source = video;
    w = video.videoWidth;
    h = video.videoHeight;
  }
  if (!source || !w) return null;
  const scale = Math.min(1, 1600 / w);
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  try {
    source.close?.();
  } catch {}
  return c.toDataURL('image/jpeg', 0.72);
}
