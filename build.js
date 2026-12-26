import { readFileSync, writeFileSync, cpSync, mkdirSync, rmSync } from 'fs';
import { resolve, dirname } from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';
import { services } from './services.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(__dirname, 'dist');
const read = (f) => readFileSync(resolve(__dirname, f), 'utf-8');
const SITE = 'https://aewaz.com';
// Last commit date touching these files, so dates only move when the page does
const changed = (...files) => { try { return execSync(`git log -1 --format=%cs -- ${files.join(' ')}`, { cwd: __dirname }).toString().trim(); } catch { return ''; } };
const shared = ['sections', 'site.css', 'tokens.css', 'base.css'];
const svcDate = changed('services.js', 'build.js', ...shared);

rmSync(outDir, { recursive: true, force: true });
mkdirSync(resolve(outDir, 'services'), { recursive: true });

// Inline the stylesheet so first paint doesn't wait on a separate CSS request
// tokens.css and base.css are @imported for dev; the build inlines them in place
const css = read('site.css').replace(/@import url\("\.\/(tokens|base)\.css"\);/g, (_, f) => read(`${f}.css`));
const finish = (page) => page.replace('<link href="/site.css" rel="stylesheet" />', () => `<style>${css}</style>`);
const includes = (page) => page.replace(/<!--\s*include:\s*([\w/.-]+)\s*-->/g, (_, file) => includes(read(file)));

// FAQPage schema, built from the same Q&A the page shows
const faqLd = (pairs) => ({ '@type': 'FAQPage', mainEntity: pairs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const text = (h) => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();
const homeFaqs = [...read('sections/faq.html').matchAll(/<dt>([\s\S]*?)<\/dt><dd>([\s\S]*?)<\/dd>/g)].map((m) => [text(m[1]), text(m[2])]);
const homeLd = { '@context': 'https://schema.org', '@id': `${SITE}/#faq`, ...faqLd(homeFaqs), isPartOf: { '@id': `${SITE}/#webpage` } };
writeFileSync(resolve(outDir, 'index.html'), finish(includes(read('index.html')).replace('</head>', () => `  <script type="application/ld+json">${JSON.stringify(homeLd)}</script>\n  </head>`)));

// Service pages: /services/<slug>/ from services.js
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
// On sub-pages, section links point back to the homepage (except ones that exist on the page)
const toHome = (h) => h.replace(/href="#(?!main|home|contact)/g, 'href="/#');
const header = toHome(read('sections/header.html'));
const footer = toHome(read('sections/footer.html'));
const scripts = read('sections/scripts.html');

const serviceLd = (s, url) => ({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Service', '@id': `${url}#service`, name: s.h1, serviceType: s.nav, description: s.description, url, provider: { '@type': 'ProfessionalService', '@id': `${SITE}/#organization`, name: 'Aewaz Technologies', url: `${SITE}/` }, areaServed: [{ '@type': 'City', name: 'Mumbai' }, { '@type': 'Country', name: 'India' }] },
      { '@type': 'WebPage', '@id': url, url, name: s.title, description: s.description, inLanguage: 'en', isPartOf: { '@id': `${SITE}/#website` }, about: { '@id': `${url}#service` }, primaryImageOfPage: { '@type': 'ImageObject', url: `${SITE}/src/images/og-image.jpg`, width: 1200, height: 630 }, breadcrumb: { '@id': `${url}#breadcrumb` }, ...(svcDate && { dateModified: svcDate }) },
      { '@id': `${url}#faq`, ...faqLd(s.faqs) },
      { '@type': 'BreadcrumbList', '@id': `${url}#breadcrumb`, itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: s.nav, item: url },
      ] },
    ],
  });

function head(s, url, ld) {
  const t = esc(s.title), d = esc(s.description);
  return read('sections/head.html')
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${t}</title>`)
    .replace(/(name="description"\s+content=")[^"]*/, `$1${d}`)
    .replace(/(rel="canonical" href=")[^"]*/, `$1${url}`)
    .replace(/((?:og|twitter):url" content=")[^"]*/g, `$1${url}`)
    .replace(/((?:og|twitter):title"\s+content=")[^"]*/g, `$1${t}`)
    .replace(/((?:og|twitter):description"\s+content=")[^"]*/g, `$1${d}`)
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${JSON.stringify(ld)}</script>`);
}

function servicePage(s) {
  const url = `${SITE}/services/${s.slug}`;
  const facts = `<dl class="facts">${s.facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
  const body = `
    <main id="main">
      <section class="svcp-hero" id="home" aria-labelledby="svc-title">
        <div class="container svcp-grid">
          <div class="svcp-intro">
            <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span><a href="/#services">Services</a><span aria-hidden="true">/</span><span aria-current="page">${esc(s.nav)}</span></nav>
            <h1 id="svc-title">${esc(s.h1)}</h1>
            <p class="lead">${esc(s.lede)}</p>
          </div>
          <aside class="svcp-card" aria-label="Quick facts">
            ${facts}
            <a class="btn btn-accent" href="#contact">Get a quote</a>
            <a class="btn btn-ghost" href="https://wa.me/917977578589" target="_blank" rel="noopener">WhatsApp us<span class="sr-only"> (opens in a new tab)</span></a>
          </aside>
        </div>
      </section>
      <section class="svcp-sec" aria-labelledby="inc"><div class="container"><h2 id="inc">What&rsquo;s included</h2><ul class="incl body">${s.includes.map(([h, p]) => `<li><b>${esc(h)}</b>: ${esc(p)}.</li>`).join('')}</ul></div></section>
      ${s.work ? `<section class="svcp-sec" aria-labelledby="work"><div class="container"><h2 id="work">Recent work</h2><ul class="wlist body">${s.work.map(([n, d, u]) => `<li><a href="${u}"${u.startsWith(SITE) ? '' : ' target="_blank" rel="noopener"'}>${esc(n)}${u.startsWith(SITE) ? '' : '<span class="sr-only"> (opens in a new tab)</span>'}</a><span>${esc(d)}</span></li>`).join('')}</ul></div></section>` : ''}
      <section class="svcp-sec" aria-labelledby="rel"><div class="container"><h2 id="rel">Related services</h2><ul class="wlist body">${services.filter((o) => o !== s).map((o) => `<li><a href="/services/${o.slug}">${esc(o.nav)}</a><span>${esc(o.h1)}</span></li>`).join('')}</ul></div></section>
      <section class="svcp-sec" aria-labelledby="how"><div class="container"><h2 id="how">How it works</h2><ol class="plain-steps body">
        <li><span><b>Call.</b> A 30-minute call or WhatsApp chat about what you need.</span></li>
        <li><span><b>Quote.</b> A written scope, timeline and price before work starts.</span></li>
        <li><span><b>Build.</b> You see working software early and give feedback as we go.</span></li>
        <li><span><b>Launch.</b> We put it live and stay on for fixes and updates.</span></li>
      </ol></div></section>
      <section class="svcp-sec" aria-labelledby="faq"><div class="container"><h2 id="faq">${esc(s.nav)}: common questions</h2><dl class="chat body">${s.faqs.map(([q, a]) => `<div><dt><span>You</span>${esc(q)}</dt><dd><img src="/src/images/logo/aewaz.svg" alt="" width="28" height="28" loading="lazy" /><p><span>Aewaz</span>${esc(a)}</p></dd></div>`).join('')}</dl></div></section>
      <section class="svcp-sec svcp-contact" id="contact" aria-labelledby="talk">
        <div class="container">
          <h2 id="talk">Talk to us</h2>
          <div class="body">
            <p class="lead">Tell us what you need. We reply with questions, a rough plan and a quote.</p>
            <p class="contact-lines"><a href="tel:+917977578589">+91 79775 78589</a><a href="mailto:aewaztechnologies@gmail.com">aewaztechnologies@gmail.com</a><a href="https://wa.me/917977578589" target="_blank" rel="noopener">WhatsApp<span class="sr-only"> (opens in a new tab)</span></a></p>
            <p class="muted">502, Corporate Arena, Sitaram Patkar Rd, Goregaon West, Mumbai 400104</p>
          </div>
        </div>
      </section>
    </main>`;
  return finish(`<!DOCTYPE html>\n<html lang="en">\n${head(s, url, serviceLd(s, url))}\n  <body>\n${header}${body}\n${footer}${scripts}  </body>\n</html>\n`);
}

// Served at /privacy-policy: GitHub Pages (and the preview server) resolve extensionless paths to .html
writeFileSync(resolve(outDir, 'privacy-policy.html'), toHome(includes(read('privacy-policy.html'))).replace(/href="#contact"/g, 'href="/#contact"'));

for (const s of services) {
  // served at /services/<slug> (no trailing slash): extensionless paths resolve to .html
  writeFileSync(resolve(outDir, 'services', `${s.slug}.html`), servicePage(s));
}

// Interactive pages: play/<slug>.html, served at /<slug>. They bring their own look, so no site header or footer
const plays = [
  { slug: 'play', ga: 'G-QQ4Y5C3DQZ', type: 'CollectionPage', color: '#10203f', font: 'yatra-one-devanagari', title: 'Stuck in Mumbai Traffic? Play Something. | Aewaz', alt: 'Marathi and English sign asking if you are stuck in Mumbai traffic, above a vada pav stall, rickshaw, bus and taxi', description: 'मुंबईच्या ट्रॅफिकमध्ये अडकलात? काहीतरी वाजवा! Paint your name on a truck and press the horn, or make a beat from the local train, taxi and dhol. Free, no sign-up.' },
  { slug: 'horn-ok-please', ga: 'G-HPRY7D9947', color: '#17625c', font: 'yatra-one-latin', title: 'Horn OK Please: Meaning, and Paint Your Own Truck | Aewaz', alt: 'Hand-painted Indian truck with Horn OK Please and a name on the back', description: 'What Horn OK Please means on Indian trucks, and a free tool to paint your name or shop on one, press the horn and share the picture.' },
  { slug: 'mumbai-ki-awaaz', ga: 'G-YZC51WT8F0', color: '#10203f', font: 'yatra-one-devanagari', altNames: ['मुंबई की आवाज़', 'Mumbai ki Awaz'], features: ['20 Mumbai sounds: 5 tunes and 15 street sounds', 'Slow and fast tempo', 'Random mix', 'Save the beat as a WAV clip', 'Share on WhatsApp'], title: 'Mumbai ki Awaaz: Free Beat Maker With Mumbai Sounds | Aewaz', alt: 'Mumbai street scene with a local train, taxi, BEST bus and buttons for city sounds', description: 'Free online beat maker with 20 Mumbai sounds. Mix the local train, kaali peeli taxi, BEST bus and dhol tasha, then share it on WhatsApp. No sign-up.' },
];
for (const p of plays) {
  const url = `${SITE}/${p.slug}`, img = `${SITE}/src/images/play/${p.slug}.jpg`;
  const ld = { '@context': 'https://schema.org', '@type': p.type || 'WebApplication', '@id': `${url}#app`, name: p.title.split(/:| \|/)[0], ...(p.altNames && { alternateName: p.altNames, featureList: p.features }), description: p.description, url, image: img, inLanguage: ['en', 'hi', 'mr'], isAccessibleForFree: true, isPartOf: { '@id': `${SITE}/#website` }, publisher: { '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'Aewaz Technologies', url: `${SITE}/` }, ...(p.type && { hasPart: ['mumbai-ki-awaaz', 'horn-ok-please'].map((g) => ({ '@id': `${SITE}/${g}#app` })) }), ...(!p.type && { offers: { '@type': 'Offer', price: 0, priceCurrency: 'INR' }, applicationCategory: 'EntertainmentApplication', operatingSystem: 'Any' }) };
  const h = finish(head(p, url, ld))
    .replaceAll(`${SITE}/src/images/og-image.jpg`, img)
    .replace(/(og:image:alt"\s+content=")[^"]*/, `$1${esc(p.alt)}`)
    .replace(/(name="theme-color" content=")[^"]*/, `$1${p.color}`)
    .replace('/src/fonts/funnel-display.woff2" as', `/src/fonts/${p.font}.woff2" as`)
    // Each page reports to its own Analytics property; Tag Manager picks up the same gtag events for the aewaz.com one, so don't push them twice
    .replace('</head>', () => `<style>${read('play/shared.css')}</style>\n    <script>window.dataLayer = window.dataLayer || []; function gtag() { dataLayer.push(arguments); } gtag("js", new Date()); gtag("config", "${p.ga}"); const track = (name) => { gtag("event", "cta_" + name, { send_to: "${p.ga}" }); };</script>\n  </head>`);
  const body = includes(read(`play/${p.slug}.html`)).replace('/* include: play/sounds.js */', () => read('play/sounds.js'));
  writeFileSync(resolve(outDir, `${p.slug}.html`), `<!DOCTYPE html>\n<html lang="en">\n${h}\n  <body>\n${body}  </body>\n</html>\n`);
}

// Sitemap, always dated to this build
// lastmod = the last commit that touched a page's sources, so it only moves when the page does
const today = new Date().toISOString().slice(0, 10);
const pages = [
  ['/', changed('index.html', ...shared)],
  ['/privacy-policy', changed('privacy-policy.html', 'sections/footer.html')],
  ...plays.map((p) => [`/${p.slug}`, changed(`play/${p.slug}.html`, 'play/sounds.js', 'play/shared.css')]),
  ...services.map((s) => [`/services/${s.slug}`, svcDate]),
];
writeFileSync(
  resolve(outDir, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(([u, d]) => `  <url><loc>${SITE}${u}</loc><lastmod>${d || today}</lastmod></url>`).join('\n')}\n</urlset>\n`
);

for (const f of ['site.css', 'tokens.css', 'base.css', 'favicon.ico', 'CNAME', 'robots.txt', 'llms.txt', '404.html']) {
  cpSync(resolve(__dirname, f), resolve(outDir, f));
}
cpSync(resolve(__dirname, 'src'), resolve(outDir, 'src'), { recursive: true });

console.log(`Build complete → dist/ (${services.length} service pages)`);
