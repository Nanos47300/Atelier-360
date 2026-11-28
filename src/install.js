const button = document.getElementById('install-app');
const standalone = matchMedia('(display-mode: standalone)');
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let promptEvent;
let installed = false;

function updateButton() {
  button.hidden = installed || standalone.matches || navigator.standalone ||
    (!promptEvent && !ios);
}

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  promptEvent = event;
  updateButton();
});

window.addEventListener('appinstalled', () => {
  installed = true;
  promptEvent = undefined;
  updateButton();
});

standalone.addEventListener('change', updateButton);
button.addEventListener('click', async () => {
  if (promptEvent) {
    const event = promptEvent;
    promptEvent = undefined;
    updateButton();
    await event.prompt();
  } else if (ios) {
    alert('Dans Safari, touche Partager, puis « Sur l’écran d’accueil » et « Ajouter ».');
  }
});

updateButton();
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const scope = new URL(import.meta.env.BASE_URL, location.href);
  navigator.serviceWorker.register(new URL('sw.js', scope), { scope: scope.pathname })
    .catch(error => console.error('Impossible d’activer le mode hors ligne', error));
}
