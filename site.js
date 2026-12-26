/* Folquill website settings. Change these two lines, then commit and push. */
const SITE = {
  // Your support email. Required before selling: buyers need it for refunds and privacy requests.
  SUPPORT_EMAIL: 'wagma.support@gmail.com',
  // Your checkout link (Gumroad). The Buy button turns on when this is filled in.
  BUY_URL: 'https://shshmirr.gumroad.com/l/brmip',
  DOWNLOAD_URL: 'https://github.com/xardarii/folquill/releases/latest/download/Folquill.zip',
  ISSUES_URL: 'https://github.com/xardarii/folquill/issues',
};

/* Contact details: show the email once it exists, otherwise point to GitHub Issues. */
document.querySelectorAll('[data-contact]').forEach((el) => {
  el.textContent = '';
  const a = document.createElement('a');
  if (SITE.SUPPORT_EMAIL) { a.href = 'mailto:' + SITE.SUPPORT_EMAIL; a.textContent = SITE.SUPPORT_EMAIL; }
  else { a.href = SITE.ISSUES_URL; a.textContent = 'GitHub Issues (a support email is coming soon)'; }
  el.append(a);
});

/* Mobile menu */
(() => {
  const btn = document.getElementById('menuBtn'), menu = document.getElementById('mobileMenu');
  if (!btn || !menu) return;
  const close = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); document.body.style.overflow = ''; btn.focus(); };
  btn.addEventListener('click', () => {
    const open = menu.hidden;
    menu.hidden = !open; btn.setAttribute('aria-expanded', String(open));
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) menu.querySelector('a, button').focus();
  });
  menu.addEventListener('click', (e) => { if (e.target.closest('a') || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) close(); });
})();
