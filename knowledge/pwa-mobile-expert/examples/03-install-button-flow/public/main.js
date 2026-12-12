import { createInstallController, shouldShowIosHelp } from './install.js';
const btn = document.getElementById('install');
const ctl = createInstallController({
  win: window,
  ui: { show: () => btn.removeAttribute('hidden'), hide: () => btn.setAttribute('hidden', '') },
  onOutcome: (o) => { window.__outcome = o; },
});
btn.addEventListener('click', () => ctl.install());
const help = document.getElementById('ios-help');
if (shouldShowIosHelp({ win: window, storage: localStorage })) help.hidden = false;
document.getElementById('ios-dismiss').addEventListener('click', () => { localStorage.setItem('iosHelpDismissed', '1'); help.hidden = true; });
