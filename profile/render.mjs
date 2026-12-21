import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as simpleIcons from 'simple-icons';

const require = createRequire(import.meta.url);
const profileDir = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(profileDir, '..');
const config = JSON.parse(await readFile(resolve(profileDir, 'config.json'), 'utf8'));
const fontPath = require.resolve('@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2');
const fontBuffer = await readFile(fontPath);
const cardDir = resolve(profileDir, 'cards');
const githubDataPath = resolve(profileDir, 'data/github.json');
const themes = config.colors;
const animationSeconds = 12;

if (config.name.length > 8) throw new Error('The header name must be 8 characters or fewer.');
if (config.stack.length > 16) throw new Error('The stack can contain no more than 16 tools.');
if (config.projects.length !== 4) throw new Error('Exactly four projects are required.');
if (config.links.length !== 4) throw new Error('Exactly four links are required.');

await mkdir(cardDir, { recursive: true });

const sampleDays = Array.from({ length: 365 }, (_, index) => {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() - (364 - index));
  return {
    date: date.toISOString().slice(0, 10),
    contributionCount: index % 8 === 0 ? 0 : (index % 6) + 1,
    weekday: date.getUTCDay()
  };
});

const sampleData = {
  sample: true,
  stats: { commits: 128, pullRequests: 14, issues: 24, stars: 0, repositories: 2 },
  contributions: {
    total: sampleDays.reduce((total, day) => total + day.contributionCount, 0),
    days: sampleDays
  },
  languages: [
    { name: 'Python', bytes: 45 },
    { name: 'JavaScript', bytes: 30 },
    { name: 'HTML', bytes: 15 },
    { name: 'CSS', bytes: 10 }
  ]
};

let data = sampleData;
try {
  data = JSON.parse(await readFile(githubDataPath, 'utf8'));
  if (!Array.isArray(data.contributions?.days) || !data.stats || !Array.isArray(data.languages)) {
    throw new Error('GitHub data is missing required fields.');
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const escapeXml = (value) => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&apos;');

const escapeHtml = (value) => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

const text = (value, x, y, size = 18, fill, extra = '') =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${extra}>${escapeXml(value)}</text>`;

const multiline = (value, x, y, maxChars, size, fill, lineHeight = size * 1.55) => {
  const words = String(value).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines.map((item, index) => text(item, x, y + index * lineHeight, size, fill)).join('');
};

const getIcon = (key) => simpleIcons[`si${key[0].toUpperCase()}${key.slice(1)}`];
const iconMap = {
  'C++': 'cplusplus',
  'JavaScript': 'javascript',
  'HTML5': 'html5',
  'CSS3': 'css',
  'React.js': 'react',
  'Tailwind CSS': 'tailwindcss',
  'Node.js': 'nodedotjs',
  'Git & GitHub': 'github',
  'AWS': 'amazonaws'
};
const fallbackIcon = (x, y, size, color) =>
  `<g transform="translate(${x} ${y})" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="${size / 2}" cy="${size / 2}" r="${size * 0.34}"/><path d="M${size * 0.28} ${size * 0.5}h${size * 0.44}M${size * 0.5} ${size * 0.28}v${size * 0.44}"/></g>`;

const iconMarkup = (name, x, y, size, color) => {
  const slug = iconMap[name] ?? name.toLowerCase().replaceAll(/[^a-z0-9]/g, '');
  const icon = getIcon(slug);
  if (!icon) return fallbackIcon(x, y, size, color);
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path fill="${color}" d="${icon.path}"/></svg>`;
};

const lineIconMarkup = (name, x, y, size, color) => {
  const common = `transform="translate(${x} ${y})" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"`;
  if (name === 'AWS') {
    return `<g ${common}><path d="M7 25h27a8 8 0 0 0 0-16 12 12 0 0 0-23-1A9 9 0 0 0 7 25Z"/><path d="m12 31 5 3 12-4"/></g>`;
  }
  if (name === 'LinkedIn') {
    return `<g ${common}><rect x="5" y="5" width="30" height="30" rx="5"/><circle cx="13" cy="14" r="1.5" fill="${color}"/><path d="M13 19v10m8 0v-6a4 4 0 0 1 8 0v6m-8-10v10"/></g>`;
  }
  if (name === 'Email') {
    return `<g ${common}><rect x="4" y="7" width="32" height="24" rx="4"/><path d="m6 11 14 10 14-10"/></g>`;
  }
  if (name === 'Java') {
    return `<g ${common}><path d="M20 5c-8 5 7 6 0 11M25 4c-9 7 8 8 0 13M11 20h18l-2 7H14Z"/><path d="M10 31c6 3 16 3 22 0"/></g>`;
  }
  return fallbackIcon(x, y, size, color);
};

const fontStyle = async (cardText) => {
  const chars = [...new Set(String(cardText))].join('');
  const subset = await subsetFont(fontBuffer, chars, { targetFormat: 'woff2' });
  return `@font-face{font-family:JetBrainsMono;src:url(data:font/woff2;base64,${subset.toString('base64')}) format('woff2');font-style:normal;font-weight:400;}`;
};

const commonCss = (font) => `${font}
  text{font-family:JetBrainsMono,monospace}
  .pop{transform-box:fill-box;transform-origin:center;animation:pop ${animationSeconds}s cubic-bezier(.2,.8,.2,1) infinite}
  .flip{transform-box:fill-box;transform-origin:center;animation:flip ${animationSeconds}s cubic-bezier(.2,.8,.2,1) infinite}
  .drop{transform-box:fill-box;transform-origin:center;animation:drop ${animationSeconds}s cubic-bezier(.2,.8,.2,1) infinite}
  .branch{stroke-dasharray:4 8;stroke-dashoffset:0;animation:branch ${animationSeconds}s ease-in-out infinite}
  .sweep{opacity:0;animation:sweep ${animationSeconds}s ease-in-out infinite}
  @keyframes pop{0%{opacity:0;transform:scale(.25)}14%{opacity:1;transform:scale(1)}78%{opacity:1;transform:scale(1)}88%{opacity:0;transform:scale(.25)}100%{opacity:0;transform:scale(.25)}}
  @keyframes flip{0%{opacity:0;transform:rotateY(90deg) scale(.8)}14%{opacity:1;transform:rotateY(0) scale(1)}78%{opacity:1;transform:rotateY(0) scale(1)}88%{opacity:0;transform:rotateY(90deg) scale(.8)}100%{opacity:0;transform:rotateY(90deg) scale(.8)}}
  @keyframes drop{0%{opacity:0;transform:translateY(-22px) scale(.7)}14%{opacity:1;transform:translateY(0) scale(1)}78%{opacity:1;transform:translateY(0) scale(1)}88%{opacity:0;transform:translateY(-22px) scale(.7)}100%{opacity:0;transform:translateY(-22px) scale(.7)}}
  @keyframes branch{0%{stroke-dashoffset:312}30%,78%{stroke-dashoffset:0}88%,100%{stroke-dashoffset:312}}
  @keyframes sweep{0%,15%{opacity:0;transform:translateX(-520px)}20%{opacity:.6}38%,100%{opacity:0;transform:translateX(520px)}}
  @media(prefers-reduced-motion:reduce){.pop,.flip,.drop,.branch,.sweep{animation:none!important}.pop,.flip,.drop{opacity:1!important;transform:none!important}.branch{stroke-dashoffset:0}.sweep{opacity:0}}
`;

const square = (x, y, size, fill, delay = 0, radius = 3, extra = '') =>
  `<rect class="pop" x="${x}" y="${y}" width="${size}" height="${size}" rx="${radius}" fill="${fill}" style="animation-delay:${delay.toFixed(2)}s" ${extra}/>`;

const cardStart = (width, height, theme, css) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img"><title>${escapeXml(config.name)} profile card</title><style>${css}</style><rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="28" fill="${theme.card}" stroke="${theme.border}" stroke-width="2"/>`;

const saveCard = async (name, themeName, svg) =>
  writeFile(resolve(cardDir, `${name}-${themeName}.svg`), svg);

const facePixels = async () => {
  const avatarPath = resolve(profileDir, config.avatar);
  const image = sharp(avatarPath);
  const metadata = await image.metadata();
  const crop = config.avatarCrop;
  const left = crop
    ? Math.max(0, Math.min(metadata.width - 1, crop.left))
    : Math.round(metadata.width * 0.28);
  const top = crop
    ? Math.max(0, Math.min(metadata.height - 1, crop.top))
    : Math.round(metadata.height * 0.22);
  const width = crop
    ? Math.max(1, Math.min(metadata.width - left, crop.width))
    : Math.round(metadata.width * 0.44);
  const height = crop
    ? Math.max(1, Math.min(metadata.height - top, crop.height))
    : Math.round(metadata.height * 0.48);
  const result = await image.extract({ left, top, width, height })
    .resize(40, 40, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer();
  return Array.from({ length: 40 * 40 }, (_, index) => {
    const offset = index * 3;
    return Math.round(result[offset] * 0.2126 + result[offset + 1] * 0.7152 + result[offset + 2] * 0.0722);
  });
};

const faceColors = (theme) => {
  const source = theme.squares.slice(1);
  const rgb = source.map((hex) => hex.match(/[a-f\d]{2}/gi).map((part) => parseInt(part, 16)));
  return Array.from({ length: 7 }, (_, index) => {
    const position = index / 6 * (rgb.length - 1);
    const low = Math.floor(position);
    const high = Math.min(rgb.length - 1, low + 1);
    const mix = position - low;
    const color = rgb[low].map((value, channel) =>
      Math.round(value + (rgb[high][channel] - value) * mix)
    );
    return `#${color.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
  });
};

const pixelGlyphs = {
  'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  'B': ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  'C': ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  'D': ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  'F': ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  'G': ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  'H': ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  'I': ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  'J': ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  'K': ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  'L': ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  'N': ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  'O': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  'P': ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  'Q': ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  'R': ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  'U': ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  'V': ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  'W': ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  'X': ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  'Y': ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  'Z': ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00110', '00110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ' ': ['000', '000', '000', '000', '000', '000', '000']
};

const pixelName = (name, x, y, size, fill, total) => {
  let markup = '';
  let column = 0;
  for (const char of name.toUpperCase()) {
    const glyph = pixelGlyphs[char] ?? pixelGlyphs[' '];
    for (let row = 0; row < glyph.length; row += 1) {
      for (let col = 0; col < glyph[row].length; col += 1) {
        if (glyph[row][col] !== '1') continue;
        const index = total.value++;
        markup += square(x + (column + col) * size, y + row * size, size - 2, fill, index / 60 * 3, 2);
      }
    }
    column += glyph[0].length + 1;
  }
  return markup;
};

const renderHeader = async (themeName) => {
  const theme = themes[themeName];
  const avatar = await facePixels();
  const facePalette = faceColors(theme);
  if (themeName === 'dark') facePalette.reverse();
  const chars = `${config.name}${config.role}${config.location}${config.status}ABCDEFGHIJKLMNOPQRSTUVWXYZ`;
  const css = commonCss(await fontStyle(chars));
  let svg = cardStart(1280, 420, theme, css);
  svg += text('HELLO, I AM', 520, 67, 14, theme.secondary, 'letter-spacing="3"');
  svg += '<g>';
  for (let row = 0; row < 40; row += 1) {
    for (let col = 0; col < 40; col += 1) {
      const luminance = avatar[row * 40 + col];
      const isBackground = luminance > 246;
      const shade = Math.min(6, Math.floor(luminance / 247 * 7));
      const fill = isBackground ? theme.squares[0] : facePalette[shade];
      svg += square(34 + col * 9.9, 12 + row * 9.9, 8.1, fill, (row * 40 + col) / 1600 * 2.3, 2.4);
    }
  }
  svg += '</g>';
  for (let row = 0; row < 7; row += 1) {
    for (let col = 0; col < 52; col += 1) {
      const active = ((row * 13 + col * 7 + row * col) % 17) < 6;
      if (active) {
        svg += square(520 + col * 10, 112 + row * 10, 7, theme.squares[(row + col) % theme.squares.length], (row * 52 + col) / 364 * 2.1, 2);
      }
    }
  }
  svg += pixelName(config.name, 520, 112, 10, theme.text, { value: 0 });
  svg += `<defs><linearGradient id="soft-sweep" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${theme.card}" stop-opacity="0"/><stop offset=".5" stop-color="${theme.text}" stop-opacity=".55"/><stop offset="1" stop-color="${theme.card}" stop-opacity="0"/></linearGradient></defs><rect class="sweep" x="520" y="106" width="520" height="82" fill="url(#soft-sweep)"/>`;
  svg += text(config.role, 520, 238, 20, theme.text);
  svg += text(config.location, 520, 277, 16, theme.secondary);
  svg += text(config.status.toUpperCase(), 520, 350, 13, theme.text, 'letter-spacing="2"');
  svg += `<rect x="520" y="372" width="160" height="4" rx="2" fill="${theme.squares[3]}"/>`;
  return saveCard('header', themeName, `${svg}</svg>`);
};

const renderAbout = async (themeName) => {
  const theme = themes[themeName];
  const contents = config.about.map((item) => `${item.date} ${item.message}`).join(' ');
  let svg = cardStart(1280, 500, theme, commonCss(await fontStyle(`git log --graph --oneline ${contents} HEAD -> main`)));
  svg += text('ABOUT / git log --graph', 56, 64, 22, theme.text);
  svg += text('4 commits', 1090, 64, 13, theme.secondary);
  svg += `<path class="branch" d="M78 104 V416" fill="none" stroke="${theme.border}" stroke-width="3"/>`;
  config.about.forEach((entry, index) => {
    const y = 132 + index * 88;
    const hash = createHash('sha1').update(`${entry.date}:${entry.message}`).digest('hex').slice(0, 7);
    const current = index === 0;
    svg += square(68, y - 10, 20, current ? theme.squares[3] : theme.squares[1 + (index % 3)], index * 0.3, 4);
    svg += `<g class="pop" style="animation-delay:${(index * 0.3).toFixed(2)}s">`;
    svg += text(hash, 112, y + 4, 13, theme.secondary);
    svg += multiline(entry.message, 210, y + 4, 94, 14, theme.text, 18);
    svg += text(entry.date, 210, y + 51, 11, theme.secondary);
    if (current) svg += text('(HEAD -> main)', 1060, y + 51, 11, theme.squares[3]);
    svg += '</g>';
  });
  return saveCard('about', themeName, `${svg}</svg>`);
};

const renderStack = async (themeName) => {
  const theme = themes[themeName];
  let svg = cardStart(1280, 390, theme, commonCss(await fontStyle(`STACK / tools I reach for ${config.stack.join(' ')}`)));
  svg += text('STACK / tools I reach for', 56, 54, 22, theme.text);
  config.stack.forEach((name, index) => {
    const col = index % 8;
    const row = Math.floor(index / 8);
    const x = 56 + col * 148;
    const y = 82 + row * 142;
    const tileWidth = 136;
    const iconSlug = iconMap[name] ?? name.toLowerCase().replaceAll(/[^a-z0-9]/g, '');
    const icon = getIcon(iconSlug);
    const logoColor = icon?.hex && !(themeName === 'dark' && icon.hex === '181717')
      ? `#${icon.hex}`
      : theme.squares[3];
    const tileDelay = (index * 0.15).toFixed(2);
    svg += `<g class="flip" style="animation-delay:${tileDelay}s"><rect x="${x}" y="${y}" width="${tileWidth}" height="124" rx="15" fill="${theme.card}" stroke="${theme.squares[3]}" stroke-width="2"/>`;
    svg += icon ? iconMarkup(name, x + 47, y + 20, 42, logoColor) : lineIconMarkup(name, x + 47, y + 20, 42, logoColor);
    svg += text(name, x + 68, y + 91, 11, theme.text, 'text-anchor="middle"');
    svg += '</g>';
  });
  return saveCard('stack', themeName, `${svg}</svg>`);
};

const calculateStreaks = (days) => {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  let longest = { count: 0, start: null, end: null };
  let current = { count: 0, start: null, end: null };
  let runStart = null;
  let runLength = 0;
  let previousDate = null;
  for (const day of sorted) {
    const date = new Date(`${day.date}T00:00:00Z`);
    const consecutive = previousDate && (date - previousDate) / 86400000 === 1;
    if (day.contributionCount > 0) {
      runLength = consecutive ? runLength + 1 : 1;
      runStart = runLength === 1 ? day.date : runStart;
      if (runLength > longest.count) longest = { count: runLength, start: runStart, end: day.date };
    } else {
      runLength = 0;
      runStart = null;
    }
    previousDate = date;
  }
  if (sorted.length) {
    let end = sorted.at(-1).date;
    let lastDate = new Date(`${end}T00:00:00Z`);
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    if ((today - lastDate) / 86400000 > 1) return { longest, current };
    for (let index = sorted.length - 1; index >= 0; index -= 1) {
      const day = sorted[index];
      const date = new Date(`${day.date}T00:00:00Z`);
      if (day.contributionCount === 0) break;
      if ((lastDate - date) / 86400000 > 1) break;
      current.count += 1;
      current.start = day.date;
      current.end = end;
      lastDate = date;
    }
  }
  return { longest, current };
};

const formatDate = (date) => date ? new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '—';
const formatNumber = (value) => Number(value ?? 0).toLocaleString('en-US');
const renderStats = async (themeName) => {
  const theme = themes[themeName];
  const metrics = [
    ['Commits', data.stats.commits],
    ['PRs', data.stats.pullRequests],
    ['Issues', data.stats.issues],
    ['Stars', data.stats.stars],
    ['Repos', data.stats.repositories]
  ];
  const max = Math.max(1, ...metrics.map(([, value]) => Number(value) || 0));
  let svg = cardStart(630, 350, theme, commonCss(await fontStyle(`STATS / public activity ${data.sample ? 'SAMPLE DATA' : ''} ${metrics.map(([label, value]) => `${label} ${formatNumber(value)}`).join(' ')}`)));
  svg += text('STATS / public activity', 32, 48, 18, theme.text);
  if (data.sample) svg += text('SAMPLE DATA', 462, 48, 10, theme.secondary, 'letter-spacing="1"');
  metrics.forEach(([label, value], index) => {
    const x = 46 + index * 113;
    const height = Number(value) > 0
      ? 28 + Math.log1p(Number(value)) / Math.log1p(max) * 145
      : 0;
    const blockSize = 11;
    const blocks = Math.ceil(height / blockSize);
    const baseY = 280;
    svg += text(formatNumber(value), x + 22, baseY - blocks * blockSize - 12, 14, theme.text, 'text-anchor="middle"');
    for (let block = 0; block < blocks; block += 1) {
      const delay = index * 0.35 + block * 0.025;
      const fill = theme.squares[Math.min(4, Math.floor(block / Math.max(1, blocks / 5)))];
      svg += `<rect class="drop" x="${x + 13}" y="${baseY - (block + 1) * blockSize}" width="20" height="20" rx="3" fill="${fill}" style="animation-delay:${delay.toFixed(2)}s"/>`;
    }
    svg += text(label, x + 22, 312, 11, theme.secondary, 'text-anchor="middle"');
  });
  return saveCard('stats', themeName, `${svg}</svg>`);
};

const renderLanguages = async (themeName) => {
  const theme = themes[themeName];
  const sorted = [...data.languages].sort((a, b) => b.bytes - a.bytes);
  const grouped = sorted.length > 5
    ? [
      ...sorted.slice(0, 4),
      { name: 'Other', bytes: sorted.slice(4).reduce((sum, language) => sum + language.bytes, 0) }
    ]
    : sorted;
  const total = sorted.reduce((sum, language) => sum + language.bytes, 0);
  const shares = grouped.map((language) => {
    const exact = total ? language.bytes / total * 100 : 0;
    return { ...language, exact, percent: Math.floor(exact) };
  });
  let remainder = total > 0 ? 100 - shares.reduce((sum, language) => sum + language.percent, 0) : 0;
  for (const language of [...shares].sort((a, b) => (b.exact - b.percent) - (a.exact - a.percent))) {
    if (total === 0) break;
    if (remainder <= 0) break;
    language.percent += 1;
    remainder -= 1;
  }
  for (const language of shares) {
    if (language.bytes > 0 && language.percent === 0) {
      const donor = [...shares].sort((a, b) => b.percent - a.percent)[0];
      if (donor.percent > 1) {
        donor.percent -= 1;
        language.percent = 1;
      }
    }
  }
  const buckets = [];
  for (const language of shares) buckets.push(...Array(language.percent).fill(language.name));
  while (buckets.length < 100 && shares.length) buckets.push(shares.at(-1).name);
  buckets.length = 100;
  const colors = [theme.squares[4], theme.squares[3], theme.squares[2], theme.squares[1], theme.squares[0]];
  const languageIndex = new Map(shares.map((language, index) => [language.name, index]));
  const noLanguageMessage = shares.length ? '' : 'No public language data';
  let svg = cardStart(630, 350, theme, commonCss(await fontStyle(`LANGUAGES / source mix ${data.sample ? 'SAMPLE DATA' : ''} ${shares.map((language) => language.name).join(' ')} ${shares.map((language) => `${language.percent}%`).join(' ')} ${noLanguageMessage}`)));
  svg += text('LANGUAGES / source mix', 32, 48, 18, theme.text);
  if (data.sample) svg += text('SAMPLE DATA', 462, 48, 10, theme.secondary, 'letter-spacing="1"');
  for (let index = 0; index < 100; index += 1) {
    const row = Math.floor(index / 10);
    const col = index % 10;
    const language = buckets[index];
    const fill = language ? colors[Math.min(4, languageIndex.get(language))] : theme.squares[0];
    svg += square(34 + col * 26, 82 + row * 26, 20, fill, index / 100 * 2.7, 4);
  }
  const legend = shares.slice(0, 5);
  legend.forEach((language, index) => {
    const y = 100 + index * 43;
    svg += `<circle cx="330" cy="${y - 5}" r="6" fill="${colors[Math.min(4, index)]}"/>`;
    svg += text(language.name, 348, y, 13, theme.text);
    svg += text(`${language.percent}%`, 570, y, 12, theme.secondary, 'text-anchor="end"');
  });
  if (!sorted.length) svg += text('No public language data', 330, 100, 12, theme.secondary);
  return saveCard('languages', themeName, `${svg}</svg>`);
};

const renderStreak = async (themeName) => {
  const theme = themes[themeName];
  const days = [...data.contributions.days].sort((a, b) => a.date.localeCompare(b.date));
  const { longest, current } = calculateStreaks(days);
  const maxCount = Math.max(1, ...days.map((day) => day.contributionCount));
  const palette = theme.squares;
  const firstDay = days[0]?.date;
  const streakLabels = [
    'STREAK / contribution year',
    data.sample ? 'SAMPLE DATA' : '',
    'TOTAL',
    formatNumber(data.contributions.total),
    'CONTRIBUTIONS',
    `CURRENT ${current.count} days`,
    `${formatDate(current.start)} — ${formatDate(current.end)}`,
    `LONGEST ${longest.count} days`,
    `${formatDate(longest.start)} — ${formatDate(longest.end)}`
  ].join(' ');
  let svg = cardStart(1280, 320, theme, commonCss(await fontStyle(streakLabels)));
  svg += text('STREAK / contribution year', 52, 50, 20, theme.text);
  if (data.sample) svg += text('SAMPLE DATA', 1040, 50, 10, theme.secondary, 'letter-spacing="1"');
  if (firstDay) {
    const first = new Date(`${firstDay}T00:00:00Z`);
    const firstWeekday = first.getUTCDay();
    const firstMillis = first.getTime() - firstWeekday * 86400000;
    days.forEach((day, index) => {
      const date = new Date(`${day.date}T00:00:00Z`);
      const week = Math.floor((date.getTime() - firstMillis) / (7 * 86400000));
      const count = Number(day.contributionCount);
      const shade = count === 0 ? 0 : Math.min(4, Math.ceil(count / maxCount * 4));
      const x = 54 + week * 14;
      const y = 94 + date.getUTCDay() * 14;
      svg += square(x, y, 10, palette[shade], index / Math.max(days.length, 1) * 2.7, 2);
      if (longest.start && day.date >= longest.start && day.date <= longest.end && count > 0) {
        svg += `<rect class="pop" x="${x}" y="${y}" width="10" height="10" rx="2" fill="${palette[4]}" stroke="${theme.card}" stroke-width="1" style="animation-delay:${(index / Math.max(days.length, 1) * 2.7).toFixed(2)}s"/>`;
      }
    });
  }
  svg += text('TOTAL', 850, 119, 11, theme.secondary, 'letter-spacing="1"');
  svg += text(formatNumber(data.contributions.total), 850, 153, 27, theme.text);
  svg += text('CONTRIBUTIONS', 850, 174, 10, theme.secondary);
  svg += text(`CURRENT  ${current.count} days`, 850, 218, 13, theme.text);
  svg += text(`${formatDate(current.start)} — ${formatDate(current.end)}`, 850, 237, 10, theme.secondary);
  svg += text(`LONGEST  ${longest.count} days`, 850, 270, 13, theme.text);
  svg += text(`${formatDate(longest.start)} — ${formatDate(longest.end)}`, 850, 289, 10, theme.secondary);
  return saveCard('streak', themeName, `${svg}</svg>`);
};

const renderProjectHeading = async (themeName) => {
  const theme = themes[themeName];
  let svg = `${cardStart(1280, 112, theme, commonCss(await fontStyle('PROJECTS / selected work 4 builds • open a card to explore')))}${text('PROJECTS / selected work', 56, 67, 24, theme.text)}${text('4 builds • open a card to explore', 840, 67, 13, theme.secondary)}`;
  svg += square(1170, 48, 12, theme.squares[1], 0, 3);
  svg += square(1190, 48, 12, theme.squares[3], 0.2, 3);
  return saveCard('projects-heading', themeName, `${svg}</svg>`);
};

const renderProject = async (project, index, themeName) => {
  const theme = themes[themeName];
  const body = `${project.name} ${project.description} ${project.language} ${project.tags.join(' ')} OPEN REPOSITORY ↗`;
  let svg = cardStart(630, 254, theme, commonCss(await fontStyle(body)));
  svg += text(`0${index + 1}`, 32, 48, 12, theme.squares[3]);
  svg += text(project.name, 32, 82, 20, theme.text);
  svg += multiline(project.description, 32, 117, 62, 12, theme.secondary, 19);
  const chipY = 205;
  svg += `<circle cx="40" cy="${chipY + 1}" r="6" fill="${theme.squares[3]}"/>`;
  svg += text(project.language, 55, chipY + 5, 11, theme.text);
  let tagX = 180;
  project.tags.forEach((tag) => {
    const chipWidth = Math.max(48, tag.length * 7 + 18);
    svg += `<rect class="pop" x="${tagX}" y="${chipY - 12}" width="${chipWidth}" height="24" rx="12" fill="${theme.squares[0]}" stroke="${theme.border}" style="animation-delay:${(index * 0.18).toFixed(2)}s"/>`;
    svg += text(tag, tagX + chipWidth / 2, chipY + 4, 9, theme.secondary, 'text-anchor="middle"');
    tagX += chipWidth + 8;
  });
  svg += text('OPEN REPOSITORY  ↗', 32, 236, 10, theme.squares[3], 'letter-spacing="1"');
  return saveCard(`project-${index + 1}`, themeName, `${svg}</svg>`);
};

const renderLink = async (link, index, themeName) => {
  const theme = themes[themeName];
  const icon = getIcon(link.icon);
  const logo = icon
    ? iconMarkup(link.icon, 28, 29, 34, theme.squares[3])
    : lineIconMarkup(link.label, 28, 29, 34, theme.squares[3]);
  const svg = `${cardStart(286, 96, theme, commonCss(await fontStyle(link.label)))}${logo}${text(link.label, 80, 57, 14, theme.text)}<path d="M252 40h14m-6-6 6 6-6 6" fill="none" stroke="${theme.secondary}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><rect class="pop" x="1" y="1" width="284" height="94" rx="28" fill="none" stroke="${theme.squares[3]}" stroke-width="2" style="animation-delay:${(index * 0.2).toFixed(2)}s"/></svg>`;
  return saveCard(`link-${index + 1}`, themeName, svg);
};

const renderFooter = async (themeName) => {
  const theme = themes[themeName];
  let svg = cardStart(1280, 142, theme, commonCss(await fontStyle('$ git push origin main Everything up-to-date ✓')));
  svg += text('$ git push origin main', 56, 50, 15, theme.text);
  for (let index = 0; index < 48; index += 1) {
    svg += square(56 + index * 18, 74, 12, theme.squares[1 + (index % 4)], index / 48 * 2.2, 3);
  }
  svg += text('Everything up-to-date', 56, 119, 13, theme.secondary);
  svg += text('✓', 1223, 119, 18, theme.squares[3]);
  return saveCard('footer', themeName, `${svg}</svg>`);
};

const renderReadme = () => {
  const picture = (card, alt, width = '100%') =>
    `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${card}-dark.svg"><img src="profile/cards/${card}-light.svg" alt="${escapeHtml(alt)}" width="${width}"></picture>`;
  const projectImages = config.projects.map((project, index) =>
    `<a href="${escapeHtml(project.url)}">${picture(`project-${index + 1}`, `${project.name}: ${project.description}`, '49%')}</a>`
  ).join('&nbsp;');
  const linkImages = config.links.map((link, index) =>
    `<a href="${escapeHtml(link.url)}">${picture(`link-${index + 1}`, `${link.label} profile link`, '23%')}</a>`
  ).join('&nbsp;');
  return `<!-- Generated by profile/render.mjs. Edit profile/config.json, not this file. -->
${picture('header', `${config.name} — ${config.role} in ${config.location}`)}

${picture('about', 'Commit-style timeline of recent work and learning')}

${picture('stack', 'Sixteen technology stack tiles')}

<p>${picture('stats', 'Public GitHub activity statistics', '49%')}&nbsp;${picture('languages', 'Programming language percentages', '49%')}</p>

${picture('streak', 'Full-year contribution graph with current and longest streak')}

${picture('projects-heading', 'Selected projects')}

<p>${projectImages}</p>

<p>${linkImages}</p>

${picture('footer', 'Git push status: Everything up-to-date')}
`;
};

const renderPreview = () => {
  const cardNames = [
    ['header', 'Header'],
    ['about', 'About / commit log'],
    ['stack', 'Stack'],
    ['stats', 'Stats'],
    ['languages', 'Languages'],
    ['streak', 'Streak'],
    ['projects-heading', 'Projects'],
    ...config.projects.map((project, index) => [`project-${index + 1}`, project.name]),
    ...config.links.map((link, index) => [`link-${index + 1}`, link.label]),
    ['footer', 'Footer']
  ];
  const section = (themeName) => {
    const cards = cardNames.map(([name, label]) => {
      const isHalf = name === 'stats' || name === 'languages' || name.startsWith('project-');
      const isLink = name.startsWith('link-');
      const width = isHalf ? '49%' : isLink ? '23%' : '100%';
      const image = `<img src="cards/${name}-${themeName}.svg" alt="${escapeHtml(label)}" style="width:${width};height:auto">`;
      if (name.startsWith('project-')) {
        const index = Number(name.split('-')[1]) - 1;
        return `<a class="item half" href="${escapeHtml(config.projects[index].url)}">${image}</a>`;
      }
      if (name.startsWith('link-')) {
        const index = Number(name.split('-')[1]) - 1;
        return `<a class="item link" href="${escapeHtml(config.links[index].url)}">${image}</a>`;
      }
      return `<div class="item${isHalf ? ' half' : ''}">${image}</div>`;
    }).join('');
    return `<section class="theme ${themeName}"><h2>${themeName === 'light' ? 'Light theme' : 'Dark theme'}</h2><div class="cards">${cards}</div></section>`;
  };
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(config.name)} — profile cards preview</title>
  <style>
    *{box-sizing:border-box}body{margin:0;background:#eee;color:#222;font:14px system-ui,sans-serif}
    main{max-width:1376px;margin:0 auto;padding:24px}.theme{padding:24px;margin:0 0 28px;border-radius:20px}
    .light{background:#fff;color:#1e0b0c}.dark{background:#0b0809;color:#fbf3ec}
    h1{font-size:22px;margin:0 0 22px}h2{font-size:16px;margin:0 0 18px}
    .cards{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start}
    .item{display:block;width:100%;line-height:0}.half{width:calc(50% - 6px)}.link{width:calc(25% - 9px)}
    .item img{display:block;width:100%!important;border-radius:28px}
    .note{opacity:.68;margin:0 0 16px}
    @media(max-width:700px){.half{width:100%}.link{width:calc(50% - 6px)}main{padding:12px}.theme{padding:14px}}
  </style>
</head>
<body><main><h1>${escapeHtml(config.name)} / animated SVG card preview</h1><p class="note">Both themes are shown at a 1280px README width. SVG motion respects reduced-motion preferences.</p>${section('light')}${section('dark')}</main></body>
</html>
`;
};

for (const themeName of ['light', 'dark']) {
  await renderHeader(themeName);
  await renderAbout(themeName);
  await renderStack(themeName);
  await renderStats(themeName);
  await renderLanguages(themeName);
  await renderStreak(themeName);
  await renderProjectHeading(themeName);
  for (const [index, project] of config.projects.entries()) {
    await renderProject(project, index, themeName);
  }
  for (const [index, link] of config.links.entries()) {
    await renderLink(link, index, themeName);
  }
  await renderFooter(themeName);
}

await writeFile(resolve(rootDir, 'README.md'), renderReadme());
await writeFile(resolve(profileDir, 'preview.html'), renderPreview());
console.log(`Rendered animated SVG cards to ${cardDir}`);
