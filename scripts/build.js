import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { marked } from 'marked';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const ROOT = process.cwd();
const CONTENT_DIR = path.join(ROOT, 'content', 'articles');
const TEMPLATES_DIR = path.join(ROOT, 'templates');
const SCRIPTS_DIR = path.join(ROOT, 'scripts');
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
  ['about/articles/', 'Collection'],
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
// Navigation HTML builders
// ---------------------------------------------------------------------------

function buildLink(href, label, rootPrefix, activeRoute) {
  const isActive = activeRoute && href === activeRoute;
  const activeAttr = isActive ? ' aria-current="page"' : '';
  return `<li><a href="${rootPrefix}${href}"${activeAttr}>${escapeHtml(label)}</a></li>`;
}

function buildCalculatorsList(rootPrefix, activeRoute) {
  return CALCULATORS.map(([, href, label]) => buildLink(href, label, rootPrefix, activeRoute)).join('\n            ');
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

function buildMobileNavList(rootPrefix, articles, activeRoute) {
  const items = [];
  items.push(buildLink('index.html', 'Home', rootPrefix, activeRoute));
  CALCULATORS.forEach(([, href, label]) => items.push(buildLink(href, label, rootPrefix, activeRoute)));
  items.push(buildLink('about/articles/', 'Articles', rootPrefix, activeRoute));
  items.push(buildLink('about/philosophy/', 'Philosophy', rootPrefix, activeRoute));
  items.push(buildLink('about/articles/', 'Collection', rootPrefix, activeRoute));
  return items.join('\n      ');
}

function buildFooterList(rootPrefix, activeRoute) {
  return FOOTER_LINKS.map(([href, label]) => buildLink(href, label, rootPrefix, activeRoute)).join('\n          ');
}

function buildArticlesGrid(articles, rootPrefix) {
  const published = articles.filter((a) => !a.draft).sort((a, b) => new Date(b.data.date) - new Date(a.data.date));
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

  // Discover and parse all articles
  const articleDirs = fs.readdirSync(CONTENT_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);

  const articles = [];

  for (const slug of articleDirs) {
    const mdPath = path.join(CONTENT_DIR, slug, 'index.md');
    if (!fs.existsSync(mdPath)) continue;

    const mdSource = fs.readFileSync(mdPath, 'utf8');
    const { data, content } = matter(mdSource);

    // Convert markdown to HTML and post-process for CSS class mapping
    const bodyHtml = postProcessHtml(marked.parse(content));

    // Determine output path and rootPrefix
    const outputRelPath = `about/articles/${slug}/index.html`;
    const outputAbsPath = path.join(ROOT, outputRelPath);
    const rootPrefix = computeRootPrefix(outputRelPath);

    // Build active route for this article
    const activeRoute = `about/articles/${slug}/`;

    // Format date
    const formattedDate = data.date ? formatDate(data.date) : '';

    // Disclaimer HTML
    const disclaimerHtml = data.disclaimer
      ? '<p style="color:var(--rl-ink-soft); font-size:0.9rem; max-width:46rem; margin-inline:auto; margin-top:1.5rem;">This is educational content, not financial advice. All figures are estimates; speak with a qualified professional before making investment decisions.</p>'
      : '';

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

    // Render base template
    const pageTitle = `${escapeHtml(data.title || slug)} — ${SITE_TITLE}`;
    const pageDescription = escapeHtml(data.description || '');
    const ogTitle = `${escapeHtml(data.title || slug)} — ${SITE_TITLE}`;
    const ogDescription = escapeHtml(data.description || '');
    const pageCanonical = `/about/articles/${slug}/`;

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
      .replace(/{{articlesList}}/g, buildArticlesList([{ slug, data }], rootPrefix, activeRoute))
      .replace(/{{philosophyActive}}/g, '')
      .replace(/{{articlesActive}}/g, '')
      .replace(/{{mobileNavList}}/g, buildMobileNavList(rootPrefix, [{ slug, data }], activeRoute))
      .replace(/{{footerList}}/g, buildFooterList(rootPrefix, activeRoute))
      .replace(/{{content}}/g, articleHtml);

    fs.mkdirSync(path.dirname(outputAbsPath), { recursive: true });
    fs.writeFileSync(outputAbsPath, html);
    console.log(`Generated: ${outputRelPath}`);

    // Copy non-md assets (images, etc.) from content dir to output dir
    const contentDirAbs = path.join(CONTENT_DIR, slug);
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

    articles.push({ slug, data });
  }

  // Generate articles collection index page
  const indexOutputRel = 'about/articles/index.html';
  const indexOutputAbs = path.join(ROOT, indexOutputRel);
  const indexRootPrefix = computeRootPrefix(indexOutputRel);
  const indexActiveRoute = 'about/articles/';

  const published = articles.filter((a) => !a.draft).sort((a, b) => new Date(b.data.date) - new Date(a.data.date));

  let indexHtml = indexTpl
    .replace(/{{articlesGrid}}/g, buildArticlesGridPublished(published, indexRootPrefix));

  indexHtml = baseTpl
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
    .replace(/{{footerList}}/g, buildFooterList(indexRootPrefix, indexActiveRoute))
    .replace(/{{content}}/g, indexHtml);

  fs.mkdirSync(path.dirname(indexOutputAbs), { recursive: true });
  fs.writeFileSync(indexOutputAbs, indexHtml);
  console.log(`Generated: ${indexOutputRel}`);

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
