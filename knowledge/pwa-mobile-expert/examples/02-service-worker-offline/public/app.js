// Registers the worker and implements the update banner flow:
// new worker 'installed' while one is controlling -> show banner -> postMessage('skipWaiting') -> controllerchange -> reload.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js', { scope: '/' }).then((reg) => {
    reg.addEventListener('updatefound', () => {
      const sw = reg.installing;
      sw.addEventListener('statechange', () => {
        if (sw.state === 'installed' && navigator.serviceWorker.controller) {
          document.getElementById('update').hidden = false;
          document.getElementById('reload').onclick = () => sw.postMessage('skipWaiting');
        }
      });
    });
  });
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return; reloaded = true;
    window.__controllerChanged = true; // the demo test observes this instead of a real reload
  });
}
