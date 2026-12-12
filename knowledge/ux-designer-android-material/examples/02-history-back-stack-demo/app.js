// In-app back stack on the History API.
// Rule: every in-app "level" (screen or open sheet) is one history entry,
// so system back / predictive back pops exactly one level.
// state shape: { screen: 'home' | 'pack', sheet: boolean }
const $ = (id) => document.getElementById(id);
let lastOpener = null;

function render(state) {
  $('home').hidden = state.screen !== 'home';
  $('pack').hidden = state.screen !== 'pack';
  $('up').hidden = state.screen === 'home'; // Up never shown on start destination
  $('title').textContent = state.screen === 'home' ? 'Home' : 'Document pack';
  $('sheet').hidden = $('scrim').hidden = !state.sheet;
  if (state.sheet) $('close-sheet').focus();
  else if (lastOpener && !$('pack').hidden) { lastOpener.focus(); lastOpener = null; }
  else $('title').focus();
  document.body.dataset.depth = history.length; // test aid only
  document.body.dataset.view = state.sheet ? 'sheet' : state.screen;
}

function go(next) { history.pushState(next, ''); render(next); }

history.replaceState({ screen: 'home', sheet: false }, ''); // fixed start destination
render(history.state);

window.addEventListener('popstate', (e) => render(e.state ?? { screen: 'home', sheet: false }));

$('open-pack').onclick = () => go({ screen: 'pack', sheet: false });
$('open-sheet').onclick = (e) => { lastOpener = e.currentTarget; go({ screen: 'pack', sheet: true }); };
// Closing UI routes through history.back() so UI close == system back.
$('close-sheet').onclick = () => history.back();
$('scrim').onclick = () => history.back();
$('up').onclick = () => history.back(); // Up == Back inside the app's task
