import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { marked } from 'marked';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const ROOT = process.cwd();
const TEMPLATES_DIR = path.join(ROOT, 'templates');
const OUTPUT_DIR = path.join(ROOT, 'about', 'articles');

const SITE_TITLE = 'Reoptimize Life';
const THEME_COLOR = '#172B3A';
const CANONICAL_BASE = 'https://reoptimizelife.com';

// Calculator entries (name, href, label)
const CALCULATORS = [
  ['Financial Freedom Calculator', 'financial-freedom-calculator/', 'Financial Freedom Calculator'],
  ['Geo Arbitrage Calculator', 'geographic-arbitrage-calculator/', 'Geo Arbitrage Calculator'],
  ['Rent vs. Buy Calculator', 'rent-vs-buy-calculator/', 'Rent vs. Buy Calculator'],
  ['Roth Conversion Ladder', 'roth-conversion-ladder/', 'Roth Conversion Ladder'],
  ['Tax & Marriage Calculator', 'tax-marriage-calculator/', 'Tax & Marriage Calculator'],
];

// About links (href, label)
const ABOUT_LINKS = [
  ['about/philosophy/', 'Philosophy'],
  ['about/getting-started/', 'Getting Started'],
];

// Footer links (href, label) — mirrors desktop nav + calculators
const FOOTER_LINKS = [
  ['index.html', 'Home'],
  ['financial-freedom-calculator/', 'Financial Freedom Calculator'],
  ['geographic-arbitrage-calculator/', 'Geo Arbitrage Calculator'],
  ['rent-vs-buy-calculator/', 'Rent vs. Buy Calculator'],
  ['roth-conversion-ladder/', 'Roth Conversion Ladder'],
  ['tax-marriage-calculator/', 'Tax & Marriage Calculator'],
  ['about/philosophy/', 'Philosophy'],
  ['about/articles/', 'Articles'],
];

// Calculator footer metadata (Pattern B): unique description + link subset per calculator.
// Descriptions stored unescaped; renderFooter escapes them on insert.
const CALCULATOR_FOOTERS = {
  'financial-freedom-calculator/': {
    description: 'Financial Freedom Calculator. Project whether your income and investable assets can sustain your expenses, now and at retirement. All figures are local estimates, not financial advice.',
    links: [],
  },
  'geographic-arbitrage-calculator/': {
    description: 'Geographic Arbitrage & Remote Work Calculator. Compare take-home pay, taxes, cost of living, and long-term wealth across locations. All figures are local estimates, not tax or financial advice.',
    links: ['index.html', 'financial-freedom-calculator/', 'geographic-arbitrage-calculator/', 'roth-conversion-ladder/'],
  },
  'rent-vs-buy-calculator/': {
    description: 'Rent vs. Buy Calculator. Compare total wealth from renting versus purchasing a home. All figures are local estimates, not financial advice. Nothing is sent to a server; your inputs stay in your browser.',
    links: ['index.html', 'financial-freedom-calculator/', 'rent-vs-buy-calculator/', 'roth-conversion-ladder/'],
  },
  'roth-conversion-ladder/': {
    description: 'Traditional \u2192 Roth IRA Conversion Ladder. Plan penalty-free early access to Traditional retirement dollars. All figures are local estimates, not tax or financial advice.',
    links: ['index.html', 'financial-freedom-calculator/', 'geographic-arbitrage-calculator/', 'roth-conversion-ladder/', 'tax-marriage-calculator/'],
  },
  'tax-marriage-calculator/': {
    description: 'Tax & Marriage Calculator. Compare filing statuses and see how marriage affects your taxes and take-home pay. All figures are local estimates, not tax advice.',
    links: ['index.html', 'financial-freedom-calculator/', 'roth-conversion-ladder/', 'tax-marriage-calculator/'],
  },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function escapeHtml(unsafe) {
  if (unsafe == null) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatDate(isoDate) {
  // Parse YYYY-MM-DD numerically to avoid UTC/local timezone off-by-one shifts.
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
}

function readTemplate(name) {
  return fs.readFileSync(path.join(TEMPLATES_DIR, name), 'utf8');
}

function computeRootPrefix(outputPath) {
  // outputPath is relative to site root, e.g. "about/articles/index.html"
  // Count directory depth to compute relative prefix to site root.
  const dir = path.dirname(outputPath).replace(/\\/g, '/');
  const depth = dir.split('/').filter(Boolean).length;
  return '../'.repeat(depth) || './';
}

// ---------------------------------------------------------------------------
// Marked post-processing: map markdown elements to existing CSS classes
// marked v15 renderer API passes token objects, so we post-process the HTML
// string instead of customizing the renderer.
// ---------------------------------------------------------------------------

function postProcessHtml(html) {
  // Wrap tables with .comparison-table class
  html = html.replace(/<table>/g, '<table class="comparison-table">');
  // Convert blockquotes to .key-quote divs (preserves inner <p> tags, CSS handles them)
  html = html.replace(/<blockquote>/g, '<div class="key-quote">');
  html = html.replace(/<\/blockquote>/g, '</div>');
  return html;
}

// ---------------------------------------------------------------------------
// Shortcode pre-processing: convert {{timeline ...}}...{{/timeline}} blocks
// into reusable timeline diagram HTML before marked parses the article.
// ---------------------------------------------------------------------------

function preprocessShortcodes(markdown) {
  return markdown.replace(
    /\{\{timeline\b([^}]*)\}\}([\s\S]*?)\{\{\/timeline\}\}/g,
    (match, attrsStr, body) => {
      // Parse key="value" attributes from the opening tag
      const attrs = {};
      for (const [, key, value] of attrsStr.matchAll(/(\w+)="([^"]*)"/g)) {
        attrs[key] = value;
      }

      // Validate / default CSS attribute values before inline injection
      const colorOk = /^(#[\da-fA-F]{3,8}|var\(--[\w-]+\)|[a-z]+)$/.test(attrs.lineColor || '');
      const widthOk = /^[\d.]+(px|rem|em|%)$/i.test(attrs.lineWidth || '');
      const styleOk = ['solid', 'dashed', 'dotted'].includes(attrs.lineStyle || '');
      const gapOk = /^[\d.]+(px|rem|em|%)$/i.test(attrs.gap || '');

      const lineColor = colorOk ? attrs.lineColor : 'var(--rl-accent)';
      const lineWidth = widthOk ? attrs.lineWidth : '6px';
      const lineStyle = styleOk ? attrs.lineStyle : 'solid';
      const gap = gapOk ? attrs.gap : '2rem';
      const caption = attrs.caption || '';

      const styleAttr = `style="--tl-color: ${lineColor}; --tl-width: ${lineWidth}; --tl-style: ${lineStyle}; --tl-gap: ${gap};"`;

      // Split body into panels on ### headings; run marked on each panel body
      // so links, bold, italics, and multiple paragraphs render correctly.
      const panels = [];
      const parts = body.split(/\n###\s+/);
      for (let i = 1; i < parts.length; i++) {
        const section = parts[i];
        const newlineIdx = section.indexOf('\n');
        const title = newlineIdx === -1 ? section.trim() : section.slice(0, newlineIdx).trim();
        const bodyText = newlineIdx === -1 ? '' : section.slice(newlineIdx + 1).trimStart();
        const bodyHtml = postProcessHtml(marked.parse(bodyText)).replace(/\n{2,}/g, '\n').trim();
        panels.push({ title, bodyHtml });
      }

      // Build the timeline figure HTML with NO blank lines (marked v15 treats
      // blank lines inside raw HTML blocks as terminators and would emit raw text).
      let html = `<figure class="timeline" ${styleAttr}>`;
      html += `<div class="timeline-track">`;
      html += `<div class="timeline-line"></div>`;
      html += `<div class="timeline-items">`;
      for (const panel of panels) {
        html += `<div class="timeline-item">`;
        html += `<div class="timeline-dot"></div>`;
        html += `<div class="timeline-connector"></div>`;
        html += `<div class="timeline-panel">`;
        html += `<h4>${escapeHtml(panel.title)}</h4>`;
        html += panel.bodyHtml;
        html += `</div>`;
        html += `</div>`;
      }
      html += `</div>`;
      html += `</div>`;
      if (caption) {
        html += `<figcaption class="timeline-caption">${escapeHtml(caption)}</figcaption>`;
      }
      html += `</figure>`;
      return html;
    }
  );
}

// ---------------------------------------------------------------------------
// Navigation HTML builders
// ---------------------------------------------------------------------------

function buildLink(href, label, rootPrefix, activeRoute, opts = {}) {
  const isActive = opts.selfLink || (activeRoute && href === activeRoute);
  const activeAttr = isActive ? ' aria-current="page"' : '';
  const finalHref = opts.selfLink ? 'index.html' : `${rootPrefix}${href}`;
  const anchor = `<a href="${finalHref}"${activeAttr}>${escapeHtml(label)}</a>`;
  return opts.mobile ? anchor : `<li>${anchor}</li>`;
}

function buildCalculatorsList(rootPrefix, activeRoute, opts = {}) {
  const { exclude = [] } = opts;
  return CALCULATORS.filter(([, href]) => !exclude.includes(href))
    .map(([, href, label]) => buildLink(href, label, rootPrefix, activeRoute, { selfLink: href === activeRoute }))
    .join('\n            ');
}

function buildArticlesList(articles, rootPrefix, activeRoute) {
  const published = articles.filter((a) => !a.draft).sort((a, b) => new Date(b.data.date) - new Date(a.data.data ? b.data.date : b.data.date));
  return published.map((a) => {
    const slug = a.slug;
    return buildLink(`about/articles/${slug}/`, a.data.title || slug, rootPrefix, activeRoute);
  }).join('\n            ');
}

function buildAboutList(rootPrefix, activeRoute) {
  return ABOUT_LINKS.map(([href, label]) => buildLink(href, label, rootPrefix, activeRoute)).join('\n            ');
}

function buildMobileNavList(rootPrefix, articles, activeRoute, opts = {}) {
  const { li = true, exclude = [], aboutStyle = 'rootPrefix' } = opts;
  // (route, label) — route is site-root-relative and drives active-state matching.
  const entries = [
    ['index.html', 'Home'],
    ['planning-tools/', 'Planning Tools'],
    ['about/articles/', 'Articles'],
    ['about/philosophy/', 'Philosophy'],
    ['about/getting-started/', 'Getting Started'],
  ];
  const items = entries.map(([route, label]) => {
    const active = activeRoute && route === activeRoute ? ' aria-current="page"' : '';
    let href;
    if (route === 'index.html') {
      href = `${rootPrefix}index.html`;
    } else if (route === activeRoute && CALCULATORS.some(([, calcHref]) => calcHref === route)) {
      // Calculator's own page: link to itself as index.html (no prefix).
      href = 'index.html';
    } else if (aboutStyle === 'pageRelative' && route.startsWith('about/')) {
      href = `../${route.slice('about/'.length)}`;
    } else {
      href = `${rootPrefix}${route}`;
    }
    const anchor = `<a href="${href}"${active}>${escapeHtml(label)}</a>`;
    return li ? `<li>${anchor}</li>` : anchor;
  });
  return items.join('\n      ');
}

function buildFooterList(rootPrefix, activeRoute, opts = {}) {
  const { links = FOOTER_LINKS, exclude = [], aboutStyle = 'rootPrefix', labelOverrides = {} } = opts;
  const filtered = links.filter(([href]) => !exclude.includes(href));
  return filtered.map(([href, label]) => {
    const finalLabel = labelOverrides[href] || label;
    let finalHref;
    if (aboutStyle === 'pageRelative' && href.startsWith('about/')) {
      finalHref = `../${href.slice('about/'.length)}`;
    } else {
      finalHref = `${rootPrefix}${href}`;
    }
    const isActive = activeRoute && href === activeRoute;
    const activeAttr = isActive ? ' aria-current="page"' : '';
    const anchor = `<a href="${finalHref}"${activeAttr}>${escapeHtml(finalLabel)}</a>`;
    return `<li>${anchor}</li>`;
  }).join('\n          ');
}

function buildArticlesGrid(articles, rootPrefix) {
  return published.map((a) => {
    const data = a.data;
    const slug = a.slug;
    const badgeHtml = data.badge
      ? `<span style="font-size:0.75rem; font-weight:700; letter-spacing:0.16em; text-transform:uppercase; color:var(--rl-muted); margin-bottom:0.5rem; display:block;">${escapeHtml(data.badge)}</span>`
      : '';
    const iconHtml = data.icon ? `<span class="quicklink-icon">${data.icon}</span>` : '';
    return `
          <a href="${rootPrefix}about/articles/${slug}/" class="quicklink-card">
            ${iconHtml}
            ${badgeHtml}
            <h3>${escapeHtml(data.title)}</h3>
            <p>${escapeHtml(data.summary || data.description || '')}</p>
            <span class="quicklink-arrow" aria-hidden="true">→</span>
          </a>
    `;
  }).join('\n');
}

const navTpl = readTemplate('nav.html');
const navScriptHtml = readTemplate('nav-script.html');
const footerTpl = readTemplate('footer.html');
const footerCalcTpl = readTemplate('footer-calculator.html');

// ---------------------------------------------------------------------------
// Shared nav fragment rendering
// ---------------------------------------------------------------------------

function renderNav(articles, rootPrefix, activeRoute, opts = {}) {
  const {
    aboutStyle = 'rootPrefix',
    excludeCalcs = [],
    philosophyActive = '',
    articlesActive = '',
    homeActive = '',
    mobileLi = true,
  } = opts;

  const planningToolsActive = activeRoute === 'planning-tools/' ? ' aria-current="page"' : '';

  const aboutPhilosophyHref = aboutStyle === 'pageRelative'
    ? '../philosophy/'
    : `${rootPrefix}about/philosophy/`;
  const aboutArticlesHref = aboutStyle === 'pageRelative'
    ? '../articles/'
    : `${rootPrefix}about/articles/`;

  return navTpl
    .replace(/{{rootPrefix}}/g, rootPrefix)
    .replace(/{{homeActive}}/g, homeActive)
    .replace(/{{planningToolsActive}}/g, planningToolsActive)
    .replace(/{{calculatorsList}}/g, buildCalculatorsList(rootPrefix, activeRoute, { exclude: excludeCalcs }))
    .replace(/{{articlesList}}/g, buildArticlesList(articles, rootPrefix, activeRoute))
    .replace(/{{aboutList}}/g, buildAboutList(rootPrefix, activeRoute))
    .replace(/{{aboutPhilosophyHref}}/g, aboutPhilosophyHref)
    .replace(/{{philosophyActive}}/g, philosophyActive)
    .replace(/{{aboutArticlesHref}}/g, aboutArticlesHref)
    .replace(/{{articlesActive}}/g, articlesActive)
      .replace(/{{mobileNavList}}/g, buildMobileNavList(rootPrefix, articles, activeRoute, {
        li: mobileLi,
        exclude: excludeCalcs,
        aboutStyle,
      }));
}

// ---------------------------------------------------------------------------
// Shared footer fragment rendering
// ---------------------------------------------------------------------------

function renderFooter(rootPrefix, activeRoute, opts = {}) {
  const { footerVariant = 'standard', links, footerExclude = [], aboutStyle = 'rootPrefix', footerActiveRoute, footerLabelOverrides = {} } = opts;
  const effActiveRoute = footerActiveRoute ?? activeRoute;

  if (footerVariant === 'calculator') {
    const meta = CALCULATOR_FOOTERS[activeRoute];
    if (!meta) throw new Error(`No calculator footer metadata for ${activeRoute}`);
    let footerNav = '';
    if (meta.links.length) {
      const items = meta.links.map((route) => {
        const isSelf = route === activeRoute;
        const href = isSelf ? 'index.html' : `${rootPrefix}${route}`;
        const active = isSelf ? ' aria-current="page"' : '';
        const label = FOOTER_LINKS.find(([r]) => r === route)?.[1] || route;
        return `<li><a href="${href}"${active}>${escapeHtml(label)}</a></li>`;
      }).join('\n          ');
      footerNav = `<nav aria-label="Footer links">\n        <ul>\n          ${items}\n        </ul>\n      </nav>`;
    }
    let out = footerCalcTpl;
    if (footerNav) {
      out = out.replace(/      {{footerNav}}\r?\n/, `      ${footerNav}\n`);
    } else {
      out = out.replace(/      {{footerNav}}\r?\n/, '');
    }
    return out
      .replace(/{{rootPrefix}}/g, rootPrefix)
      .replace(/{{footerDescription}}/g, escapeHtml(meta.description));
  }

  // Standard footer (Pattern A)
  const footerList = buildFooterList(rootPrefix, effActiveRoute, { links, exclude: footerExclude, aboutStyle, labelOverrides: footerLabelOverrides });
  return footerTpl
    .replace(/{{rootPrefix}}/g, rootPrefix)
    .replace(/{{footerList}}/g, footerList);
}

// ---------------------------------------------------------------------------
// Main build
// ---------------------------------------------------------------------------

function main() {
  // Ensure output directory exists
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  // Load templates
  const baseTpl = readTemplate('base.html');
  const articleTpl = readTemplate('article.html');
  const indexTpl = readTemplate('articles-index.html');

  // Discover and parse all markdown content under content/
  const contentRoot = path.join(ROOT, 'content');

  function findMarkdownFiles(dir) {
    const results = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...findMarkdownFiles(full));
      } else if (entry.name === 'index.md') {
        results.push(full);
      }
    }
    return results;
  }

  const mdFiles = findMarkdownFiles(contentRoot);
  const articles = [];
  const pages = [];

  for (const mdPath of mdFiles) {
    // Relative path from content root, e.g. "articles/slug/index.md" or "about/philosophy/index.md"
    const relPath = path.relative(contentRoot, mdPath).replace(/\\/g, '/');

    // Map content path to output path:
    //   content/articles/slug/index.md      -> about/articles/slug/index.html
    //   content/about/philosophy/index.md   -> about/philosophy/index.html
    let outputRelPath = 'about/' + relPath.replace(/index\.md$/, 'index.html');
    if (outputRelPath.startsWith('about/about/')) {
      outputRelPath = outputRelPath.replace('about/about/', 'about/');
    }

    const outputAbsPath = path.join(ROOT, outputRelPath);
    const rootPrefix = computeRootPrefix(outputRelPath);

    // Active route matches the nav href, e.g. "about/articles/slug/" or "about/philosophy/"
    const activeRoute = outputRelPath.replace(/index\.html$/, '');

    // Derive section and slug from rel path
    const parts = relPath.split('/');
    const section = parts[0];
    const slug = parts.slice(1, -1).join('/') || section;

    const mdSource = fs.readFileSync(mdPath, 'utf8');
    const { data, content } = matter(mdSource);

    // Convert markdown to HTML and post-process for CSS class mapping
    const bodyHtml = postProcessHtml(marked.parse(preprocessShortcodes(content)));

    // Format date
    const formattedDate = data.date ? formatDate(data.date) : '';

    // Disclaimer HTML
    const disclaimerHtml = data.disclaimer
      ? '<p style="color:var(--rl-ink-soft); font-size:0.9rem; max-width:46rem; margin-inline:auto; margin-top:1.5rem;">This is educational content, not financial advice. All figures are estimates; speak with a qualified professional before making investment decisions.</p>'
      : '';

    // Set active flags based on route
    const philosophyActive = activeRoute === 'about/philosophy/' ? ' aria-current="page"' : '';
    const articlesActive = activeRoute === 'about/articles/' ? ' aria-current="page"' : '';

    // Collect this parsed page into pages; rendering happens in Pass 2 so every
    // page sees the complete, final articles list in its Articles navbar dropdown.
    pages.push({
      mdPath,
      relPath,
      outputRelPath,
      outputAbsPath,
      rootPrefix,
      activeRoute,
      section,
      slug,
      data,
      bodyHtml,
      formattedDate,
      disclaimerHtml,
      philosophyActive,
      articlesActive,
    });
    if (section === 'articles') {
      articles.push({ slug, data });
    }
  }

  // ---------------------------------------------------------------------------
  // Pass 2: render every page with the complete articles list so the Articles
  // navbar dropdown shows all published articles on every page (not just on
  // article pages).
  // ---------------------------------------------------------------------------
  for (const {
    mdPath,
    relPath,
    outputRelPath,
    outputAbsPath,
    rootPrefix,
    activeRoute,
    section,
    slug,
    data,
    bodyHtml,
    formattedDate,
    disclaimerHtml,
    philosophyActive,
    articlesActive,
  } of pages) {
    // Render article template
    let articleHtml = articleTpl
      .replace(/{{sectionId}}/g, slug)
      .replace(/{{eyebrow}}/g, escapeHtml(data.eyebrow || 'Articles'))
      .replace(/{{title}}/g, escapeHtml(data.title || slug))
      .replace(/{{author}}/g, escapeHtml(data.author || 'Reoptimize Life'))
      .replace(/{{formattedDate}}/g, formattedDate)
      .replace(/{{rootPrefix}}/g, rootPrefix)
      .replace(/{{body}}/g, bodyHtml)
      .replace(/{{disclaimerHtml}}/g, disclaimerHtml);

    // Conditionally hide byline and/or back button per frontmatter flags
    if (data.hideByline) {
      articleHtml = articleHtml.replace(
        /<p class="byline">Written by [^<]*&bull; [^<]*<\/p>\n?/,
        ''
      );
    }
    if (data.hideBackButton) {
      articleHtml = articleHtml.replace(
        /<a href="[^"]*about\/articles\/" class="btn btn--ghost">&larr; Back to Articles<\/a>\n?/,
        ''
      );
    }

    // Render base template
    const pageTitle = `${escapeHtml(data.title || slug)} — ${SITE_TITLE}`;
    const pageDescription = escapeHtml(data.description || '');
    const ogTitle = `${escapeHtml(data.title || slug)} — ${SITE_TITLE}`;
    const ogDescription = escapeHtml(data.description || '');
    const pageCanonical = `/${outputRelPath.replace('index.html', '')}`;

    let html = baseTpl
      .replace(/{{pageTitle}}/g, pageTitle)
      .replace(/{{pageDescription}}/g, pageDescription)
      .replace(/{{themeColor}}/g, THEME_COLOR)
      .replace(/{{ogTitle}}/g, ogTitle)
      .replace(/{{ogDescription}}/g, ogDescription)
      .replace(/{{pageCanonical}}/g, pageCanonical)
      .replace(/{{rootPrefix}}/g, rootPrefix)
      .replace(/{{homeActive}}/g, '')
      .replace(/{{calculatorsList}}/g, buildCalculatorsList(rootPrefix, activeRoute))
      .replace(/{{articlesList}}/g, buildArticlesList(articles, rootPrefix, activeRoute))
      .replace(/{{philosophyActive}}/g, philosophyActive)
      .replace(/{{articlesActive}}/g, articlesActive)
      .replace(/{{mobileNavList}}/g, buildMobileNavList(rootPrefix, articles, activeRoute))
      .replace(/{{footer}}/g, renderFooter(rootPrefix, activeRoute))
      .replace(/{{content}}/g, articleHtml)
      .replace(/{{nav}}/g, renderNav(articles, rootPrefix, activeRoute, { mobileLi: true }))
      .replace(/{{navScript}}/g, navScriptHtml);

    fs.mkdirSync(path.dirname(outputAbsPath), { recursive: true });
    fs.writeFileSync(outputAbsPath, html);
    console.log(`Generated: ${outputRelPath}`);

    // Copy non-md assets (images, etc.) from content dir to output dir
    const contentDirAbs = path.dirname(mdPath);
    const outputDirAbs = path.dirname(outputAbsPath);
    for (const entry of fs.readdirSync(contentDirAbs)) {
      const src = path.join(contentDirAbs, entry);
      const dest = path.join(outputDirAbs, entry);
      if (entry === 'index.md') continue;
      if (fs.statSync(src).isFile()) {
        fs.copyFileSync(src, dest);
        console.log(`Copied asset: ${entry}`);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Generate articles collection index page
  const indexOutputRel = 'about/articles/index.html';
  const indexOutputAbs = path.join(ROOT, indexOutputRel);
  const indexRootPrefix = computeRootPrefix(indexOutputRel);
  const indexActiveRoute = 'about/articles/';

  const published = articles.filter((a) => !a.draft).sort((a, b) => new Date(b.data.date) - new Date(a.data.date));

  let indexSectionHtml = indexTpl
    .replace(/{{articlesGrid}}/g, buildArticlesGridPublished(published, indexRootPrefix));

  let indexHtml = baseTpl
    .replace(/{{pageTitle}}/g, `Articles — ${SITE_TITLE}`)
    .replace(/{{pageDescription}}/g, 'Thoughts on money, time, and the trade-offs between them.')
    .replace(/{{themeColor}}/g, THEME_COLOR)
    .replace(/{{ogTitle}}/g, `Articles — ${SITE_TITLE}`)
    .replace(/{{ogDescription}}/g, 'Thoughts on money, time, and the trade-offs between them.')
    .replace(/{{pageCanonical}}/g, '/about/articles/')
    .replace(/{{rootPrefix}}/g, indexRootPrefix)
    .replace(/{{homeActive}}/g, '')
    .replace(/{{calculatorsList}}/g, buildCalculatorsList(indexRootPrefix, indexActiveRoute))
    .replace(/{{articlesList}}/g, buildArticlesList(articles, indexRootPrefix, indexActiveRoute))
    .replace(/{{philosophyActive}}/g, '')
    .replace(/{{articlesActive}}/g, ' aria-current="page"')
    .replace(/{{mobileNavList}}/g, buildMobileNavList(indexRootPrefix, articles, indexActiveRoute))
    .replace(/{{footer}}/g, renderFooter(indexRootPrefix, indexActiveRoute))
    .replace(/{{content}}/g, indexSectionHtml)
    .replace(/{{nav}}/g, renderNav(articles, indexRootPrefix, indexActiveRoute, { mobileLi: true, articlesActive: ' aria-current="page"' }))
    .replace(/{{navScript}}/g, navScriptHtml);

  fs.mkdirSync(path.dirname(indexOutputAbs), { recursive: true });
  fs.writeFileSync(indexOutputAbs, indexHtml);
  console.log(`Generated: ${indexOutputRel}`);

  // ---------------------------------------------------------------------------
  // Static pages phase: splice the shared nav fragment into the pages that still
  // hand-copy it, in place. Idempotent — re-running produces no diff.
  // ---------------------------------------------------------------------------

  const MANUAL_PAGES = [
    { relPath: 'index.html', activeRoute: 'index.html', rootPrefix: '', aboutStyle: 'rootPrefix', excludeCalcs: [], philosophyActive: '', articlesActive: '', mobileLi: false, footerVariant: 'standard', footerExclude: ['about/philosophy/', 'about/articles/'], footerActiveRoute: '' },
    { relPath: 'financial-freedom-calculator/index.html', activeRoute: 'financial-freedom-calculator/', rootPrefix: '../', aboutStyle: 'rootPrefix', excludeCalcs: [], philosophyActive: '', articlesActive: '', mobileLi: false, footerVariant: 'calculator' },
    { relPath: 'geographic-arbitrage-calculator/index.html', activeRoute: 'geographic-arbitrage-calculator/', rootPrefix: '../', aboutStyle: 'rootPrefix', excludeCalcs: ['tax-marriage-calculator/'], philosophyActive: '', articlesActive: '', mobileLi: false, footerVariant: 'calculator' },
    { relPath: 'rent-vs-buy-calculator/index.html', activeRoute: 'rent-vs-buy-calculator/', rootPrefix: '../', aboutStyle: 'rootPrefix', excludeCalcs: ['tax-marriage-calculator/'], philosophyActive: '', articlesActive: '', mobileLi: false, footerVariant: 'calculator' },
    { relPath: 'roth-conversion-ladder/index.html', activeRoute: 'roth-conversion-ladder/', rootPrefix: '../', aboutStyle: 'rootPrefix', excludeCalcs: [], philosophyActive: '', articlesActive: '', mobileLi: false, footerVariant: 'calculator' },
    { relPath: 'tax-marriage-calculator/index.html', activeRoute: 'tax-marriage-calculator/', rootPrefix: '../', aboutStyle: 'rootPrefix', excludeCalcs: [], philosophyActive: '', articlesActive: '', mobileLi: false, footerVariant: 'calculator' },
    { relPath: 'planning-tools/index.html', activeRoute: 'planning-tools/', rootPrefix: '../', aboutStyle: 'rootPrefix', excludeCalcs: [], philosophyActive: '', articlesActive: '', mobileLi: false, footerVariant: 'standard', footerExclude: [], footerActiveRoute: '' },
  ];

  function spliceLayoutIntoPage(fileHtml, rootPrefix, activeRoute, opts) {
    const nav = renderNav(articles, rootPrefix, activeRoute, opts);
    const footer = renderFooter(rootPrefix, activeRoute, opts);

    const headerRegex = /[ \t]*<header class="site-header" id="siteHeader" role="banner">[\s\S]*?<\/header>/;
    if (!headerRegex.test(fileHtml)) {
      throw new Error(`site-header block not found in ${opts.relPath}`);
    }
    let out = fileHtml.replace(headerRegex, nav);

    const footerRegex = /[ \t]*<footer\b[^>]*role="contentinfo"[^>]*>[\s\S]*?<\/footer>/;
    if (!footerRegex.test(out)) {
      throw new Error(`footer block not found in ${opts.relPath}`);
    }
    out = out.replace(footerRegex, footer);

    const scriptRegex = /[ \t]*<script>(?:(?!<script)[\s\S])*?document\.querySelector\('\.menu-toggle'\)[\s\S]*?<\/script>/;
    if (!scriptRegex.test(out)) {
      throw new Error(`nav script block not found in ${opts.relPath}`);
    }
    out = out.replace(scriptRegex, navScriptHtml);

    return out;
  }

  for (const page of MANUAL_PAGES) {
    const absPath = path.join(ROOT, page.relPath);
    const fileHtml = fs.readFileSync(absPath, 'utf8');
    const out = spliceLayoutIntoPage(fileHtml, page.rootPrefix, page.activeRoute, {
      ...page,
      relPath: page.relPath,
    });
    fs.writeFileSync(absPath, out);
    console.log(`Rewrote layout: ${page.relPath}`);
  }

  console.log(`\nBuild complete. ${articles.length} article(s) processed.`);
}

function buildArticlesGridPublished(articles, rootPrefix) {
  return articles.map((a) => {
    const data = a.data;
    const slug = a.slug;
    const badgeHtml = data.badge
      ? `<span style="font-size:0.75rem; font-weight:700; letter-spacing:0.16em; text-transform:uppercase; color:var(--rl-muted); margin-bottom:0.5rem; display:block;">${escapeHtml(data.badge)}</span>`
      : '';
    const iconHtml = data.icon ? `<span class="quicklink-icon">${data.icon}</span>` : '';
    return `
          <a href="${rootPrefix}about/articles/${slug}/" class="quicklink-card">
            ${iconHtml}
            ${badgeHtml}
            <h3>${escapeHtml(data.title)}</h3>
            <p>${escapeHtml(data.summary || data.description || '')}</p>
            <span class="quicklink-arrow" aria-hidden="true">→</span>
          </a>
    `;
  }).join('\n');
}

main();
