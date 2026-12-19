let promptEvent;
let installed = window.navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
const listeners = new Set();
const notify = () => listeners.forEach(fn => fn());

export function subscribeInstall(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getInstallState() {
  return installed ? 'installed' : promptEvent ? 'ready' : 'manual';
}

export async function promptInstall() {
  const pending = promptEvent;
  if (!pending) return;
  promptEvent = undefined;
  try {
    await pending.prompt();
    if ((await pending.userChoice).outcome === 'accepted') installed = true;
  } finally {
    notify();
  }
}

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  promptEvent = event;
  notify();
});
window.addEventListener('appinstalled', () => {
  promptEvent = undefined;
  installed = true;
  notify();
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(error => {
    console.warn('Offline page unavailable', error);
  });
}
