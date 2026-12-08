export function applyMobileLayout(layout) {
  const mobile = matchMedia('(max-width: 600px)');
  const tools = document.querySelector('.flow-tools');
  const menu = document.createElement('details');
  const summary = document.createElement('summary');
  menu.className = 'mobile-review-menu';
  summary.textContent = '設定';
  menu.append(summary);

  const home = document.getElementById('screen-home');
  const board = home.querySelector('.c-tblock');
  const action = home.querySelector('a.c-btn');
  const note = home.querySelector('.c-body');

  function updateLayout() {
    if (mobile.matches) {
      document.documentElement.dataset.mobileLayout = layout;
      tools.before(menu);
      menu.append(tools);
      if (layout === 'map-first') home.append(note, action, board);
    } else {
      delete document.documentElement.dataset.mobileLayout;
      if (menu.isConnected) {
        menu.before(tools);
        menu.remove();
        menu.open = false;
      }
      if (layout === 'map-first') {
        home.prepend(board);
        home.append(note, action);
      }
    }
  }

  mobile.addEventListener('change', updateLayout);
  updateLayout();
}
