// Apply saved theme immediately to minimize flash
(function initTheme() {
  const saved = localStorage.getItem('site-theme');
  if (saved === 'dark' || saved === 'light') {
    document.documentElement.setAttribute('data-theme', saved);
  }
})();

class SiteNav extends HTMLElement {
  connectedCallback() {
    const normalize = (path) =>
      path.replace(/\/$/, '').split('/').pop().replace(/\.html$/i, '').toLowerCase() || 'index';

    const current = normalize(window.location.pathname);

    const links = [
      { href: 'index.html', label: 'Home' },
      { href: 'aboutMe.html', label: 'About Me' },
      { href: 'customHandheldConsole.html', label: 'Handheld Console' },
      { href: 'codingProjects.html', label: 'Coding Projects' },
      { href: 'antigravityApps.html', label: 'Antigravity Apps' },
      { href: 'contactMe.html', label: 'Contact' },
      { href: 'feedback.html', label: 'Feedback' },
    ];

    const linkHTML = links
      .map(({ href, label }) => {
        const isActive = current === normalize(href);
        return `<a href="${href}" class="nav-link${isActive ? ' active' : ''}"${
          isActive ? ' aria-current="page"' : ''
        }>${label}</a>`;
      })
      .join('');

    this.innerHTML = `
      <header class="site-header">
        <div class="nav-inner">
          <a href="contactMe.html" class="nav-brand">
            <span class="brand-mark" aria-hidden="true">MB</span>
            <span>Matthew Bennett</span>
          </a>

          <nav class="nav-links" aria-label="Main navigation">
            ${linkHTML}
          </nav>

          <div class="nav-actions">
            <button type="button" class="icon-btn theme-toggle" aria-label="Toggle dark mode" title="Toggle light / dark theme">
              <svg class="icon-sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:none">
                <circle cx="12" cy="12" r="4"></circle>
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path>
              </svg>
              <svg class="icon-moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path>
              </svg>
            </button>

            <button type="button" class="icon-btn nav-toggle" aria-label="Toggle menu" aria-expanded="false">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <line x1="4" y1="7" x2="20" y2="7"></line>
                <line x1="4" y1="12" x2="20" y2="12"></line>
                <line x1="4" y1="17" x2="20" y2="17"></line>
              </svg>
            </button>
          </div>
        </div>
      </header>
    `;

    // Theme toggle logic
    const themeBtn = this.querySelector('.theme-toggle');
    const sunIcon = this.querySelector('.icon-sun');
    const moonIcon = this.querySelector('.icon-moon');

    const syncThemeIcon = () => {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      sunIcon.style.display = isDark ? 'block' : 'none';
      moonIcon.style.display = isDark ? 'none' : 'block';
    };

    syncThemeIcon();

    themeBtn.addEventListener('click', () => {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      const next = isDark ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('site-theme', next);
      syncThemeIcon();
    });

    // Mobile menu toggle
    const menuBtn = this.querySelector('.nav-toggle');
    const navLinks = this.querySelector('.nav-links');

    menuBtn.addEventListener('click', () => {
      const open = navLinks.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', String(open));
    });
  }
}

class SiteFooter extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `
      <footer class="site-footer">
        <div class="footer-inner">
          <span>&copy; Matthew Bennett &mdash; Hardware &amp; Software Projects</span>
          <div class="footer-links">
            <a href="index.html">Home</a>
            <a href="aboutMe.html">About</a>
            <a href="customHandheldConsole.html">Handheld Console</a>
            <a href="codingProjects.html">Coding</a>
            <a href="antigravityApps.html">Antigravity Apps</a>
            <a href="contactMe.html">Contact</a>
            <a href="feedback.html">Feedback</a>
          </div>
        </div>
      </footer>
    `;
  }
}

customElements.define('site-nav', SiteNav);
customElements.define('site-footer', SiteFooter);

// Optional image lightbox for any .media-figure img
document.addEventListener('DOMContentLoaded', () => {
  const zoomableImages = document.querySelectorAll('.media-figure img');
  if (!zoomableImages.length) return;

  const lightbox = document.createElement('div');
  lightbox.className = 'lightbox';
  lightbox.setAttribute('role', 'dialog');
  lightbox.setAttribute('aria-modal', 'true');
  lightbox.setAttribute('aria-label', 'Image preview');
  lightbox.innerHTML = `
    <button type="button" class="lightbox-close" aria-label="Close preview">&times;</button>
    <div class="lightbox-content">
      <img class="lightbox-img" src="" alt="">
      <div class="lightbox-caption"></div>
    </div>
  `;
  document.body.appendChild(lightbox);

  const lbImg = lightbox.querySelector('.lightbox-img');
  const lbCaption = lightbox.querySelector('.lightbox-caption');
  const lbClose = lightbox.querySelector('.lightbox-close');

  const close = () => lightbox.classList.remove('open');

  zoomableImages.forEach((img) => {
    img.addEventListener('click', () => {
      lbImg.src = img.src;
      lbImg.alt = img.alt;
      const fig = img.closest('figure');
      const cap = fig ? fig.querySelector('figcaption span:first-child') || fig.querySelector('figcaption') : null;
      lbCaption.textContent = cap ? cap.textContent.trim() : img.alt;
      lightbox.classList.add('open');
    });
  });

  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox || e.target === lbClose) close();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && lightbox.classList.contains('open')) close();
  });
});
