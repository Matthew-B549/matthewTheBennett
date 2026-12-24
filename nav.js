class SiteNav extends HTMLElement {
  connectedCallback() {
    const current = window.location.pathname.split('/').pop() || 'index.html';
    const links = [
      { href: 'index.html', label: 'Home' },
      { href: 'aboutMe.html', label: 'About Me' },
      { href: 'customHandheldConsole.html', label: 'Custom Handheld Console' },
      { href: 'codingProjects.html', label: 'Coding Projects' },
    ];

    const linkHTML = links.map(({ href, label }) => {
      const isActive = current === href;
      return `<a href="${href}" style="
        color: ${isActive ? '#4da6ff' : 'white'};
        font-weight: ${isActive ? 'bold' : 'normal'};
        text-decoration: none;
      ">${label}</a>`;
    }).join('');

    this.innerHTML = `
      <nav style="
        position: sticky;
        top: 0;
        z-index: 1000;
        background: #222;
        padding: 14px 24px;
        display: flex;
        gap: 20px;
        font-family: sans-serif;
      ">
        ${linkHTML}
      </nav>
    `;
  }
}

customElements.define('site-nav', SiteNav);