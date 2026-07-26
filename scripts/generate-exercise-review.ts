// scripts/generate-exercise-review.ts
//
// One-off tool: emits a standalone HTML page listing every exercise that is
// currently eligible for the workout-generation rotation pool (mirrors the
// exact filtering `src/db/seed.ts` + `src/features/workout/api.ts` use), so
// the exercises can be reviewed by hand and re-tagged as:
//   - "priority1" / "priority2" — a manual curation tier, independent of the
//     existing algorithmic `priority` column (see enrichment.ts's
//     classifyPriority) which stays untouched by this tool.
//   - "excluded" — candidate to drop from the pool entirely.
//
// Run: npx tsx scripts/generate-exercise-review.ts
// Output: a single self-contained HTML file (path printed on completion).
// Images are referenced via absolute file:// URLs into assets/exercises/,
// so the output file can live anywhere (e.g. an OS temp dir) and still
// render pictures without a server — this deliberately does NOT reuse the
// app's R2/bundled-asset split (see CLAUDE.md "Exercise images"); every
// exercise photo already exists on disk in assets/exercises/, which is the
// simplest correct source for a local-only review tool.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { exerciseMusclesSeed, exercisesSeed, muscleGroupsSeed } from '../src/db/seed/data.generated';
import { enrichAll, poolExercises, shouldRemoveFromDatabase, type RawExercise } from '../src/db/seed/enrichment';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(REPO_ROOT, 'assets', 'exercises');

// Mirrors src/db/seed.ts's buildRawExercises() exactly (duplicated here
// rather than imported since that function isn't exported — it's a small,
// stable reconstruction step).
function buildRawExercises(): RawExercise[] {
  const muscleNameById = new Map(muscleGroupsSeed.map((m) => [m.id, m.name]));
  const primaryMuscles = new Map<string, string[]>();
  const secondaryMuscles = new Map<string, string[]>();
  for (const link of exerciseMusclesSeed) {
    const name = muscleNameById.get(link.muscleGroupId);
    if (!name) continue;
    const target = link.role === 'primary' ? primaryMuscles : secondaryMuscles;
    const list = target.get(link.exerciseId) ?? [];
    list.push(name);
    target.set(link.exerciseId, list);
  }

  return exercisesSeed.map((e) => ({
    id: e.id,
    name: e.name,
    force: e.force as RawExercise['force'],
    level: e.level as RawExercise['level'],
    mechanic: e.mechanic as RawExercise['mechanic'],
    equipment: e.equipment ?? null,
    category: e.category,
    primaryMuscles: primaryMuscles.get(e.id) ?? [],
    secondaryMuscles: secondaryMuscles.get(e.id) ?? [],
  }));
}

const enriched = enrichAll(buildRawExercises());
const removedIds = new Set(enriched.filter(shouldRemoveFromDatabase).map((e) => e.id));
const kept = enriched.filter((e) => !removedIds.has(e.id));
const pool = poolExercises(kept);

type ReviewRow = {
  id: string;
  name: string;
  category: string;
  equipment: string | null;
  level: string;
  muscles: string[];
  algPriority: 1 | 2 | 3;
  imageUrl: string;
};

function imageUrlFor(id: string): string {
  const file = path.join(ASSETS_DIR, `${id}.webp`);
  return pathToFileURL(file).href;
}

const rows: ReviewRow[] = pool
  .map((e) => ({
    id: e.id,
    name: e.name,
    category: e.category,
    equipment: e.equipment,
    level: e.level,
    muscles: e.primaryMuscles,
    algPriority: e.priority,
    imageUrl: imageUrlFor(e.id),
  }))
  .sort((a, b) => (a.muscles[0] ?? '').localeCompare(b.muscles[0] ?? '') || a.name.localeCompare(b.name));

const missingImages = rows.filter((r) => !fs.existsSync(fileURLToPath(r.imageUrl)));
if (missingImages.length > 0) {
  console.warn(`Warning: ${missingImages.length} exercises have no local image file (will show a placeholder):`);
  for (const m of missingImages.slice(0, 10)) console.warn(`  - ${m.id}`);
  if (missingImages.length > 10) console.warn(`  ...and ${missingImages.length - 10} more`);
}

const dataJson = JSON.stringify(rows);

const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<title>Ревью упражнений — ротация</title>
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  :root {
    --bg: #f4f5f7; --panel: #ffffff; --text: #1b1d22; --muted: #6b7280;
    --border: #e2e4e9; --accent: #4f46e5;
    --p1: #2563eb; --p2: #16a34a; --exc: #dc2626;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #15161a; --panel: #1e2025; --text: #eceef1; --muted: #9aa0ab;
      --border: #2c2f36; --accent: #818cf8;
      --p1: #60a5fa; --p2: #4ade80; --exc: #f87171;
    }
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text); font-family: -apple-system, Segoe UI, Roboto, Arial, sans-serif; }
  header {
    position: sticky; top: 0; z-index: 10; background: var(--panel);
    border-bottom: 1px solid var(--border); padding: 12px 16px;
    display: flex; flex-wrap: wrap; gap: 10px; align-items: center;
  }
  header h1 { font-size: 15px; margin: 0 12px 0 0; white-space: nowrap; }
  .stats { font-size: 13px; color: var(--muted); white-space: nowrap; }
  input[type=text] {
    background: var(--bg); border: 1px solid var(--border); color: var(--text);
    border-radius: 8px; padding: 7px 10px; font-size: 13px; min-width: 160px;
  }
  select {
    background: var(--bg); border: 1px solid var(--border); color: var(--text);
    border-radius: 8px; padding: 7px 8px; font-size: 13px;
  }
  .filterbtn {
    border: 1px solid var(--border); background: var(--bg); color: var(--text);
    border-radius: 8px; padding: 7px 10px; font-size: 13px; cursor: pointer;
  }
  .filterbtn.active { background: var(--accent); color: #fff; border-color: var(--accent); }
  .spacer { flex: 1; }
  .actionbtn {
    border: 1px solid var(--border); background: var(--panel); color: var(--text);
    border-radius: 8px; padding: 7px 12px; font-size: 13px; cursor: pointer; font-weight: 600;
  }
  .actionbtn.primary { background: var(--accent); color: #fff; border-color: var(--accent); }
  .actionbtn.danger { color: var(--exc); }
  main { padding: 16px; max-width: 1400px; margin: 0 auto; }
  .group { margin-bottom: 22px; }
  .group h2 {
    position: sticky; top: 53px; z-index: 5; background: var(--bg);
    font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em;
    color: var(--muted); padding: 8px 2px; margin: 0;
  }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
  .card {
    background: var(--panel); border: 2px solid var(--border); border-radius: 12px;
    padding: 10px; display: flex; flex-direction: column; gap: 6px; transition: border-color .15s;
  }
  .card.hidden { display: none; }
  .card[data-decision="priority1"] { border-color: var(--p1); }
  .card[data-decision="priority2"] { border-color: var(--p2); }
  .card[data-decision="excluded"] { border-color: var(--exc); opacity: 0.55; }
  .thumb {
    width: 100%; aspect-ratio: 1 / 1; border-radius: 8px; overflow: hidden;
    background: var(--bg); display: flex; align-items: center; justify-content: center;
  }
  .thumb img { width: 100%; height: 100%; object-fit: cover; }
  .thumb .noimg { font-size: 11px; color: var(--muted); text-align: center; padding: 8px; }
  .name { font-size: 13px; font-weight: 600; line-height: 1.3; min-height: 2.6em; }
  .meta { font-size: 11px; color: var(--muted); display: flex; flex-wrap: wrap; gap: 4px; }
  .meta span { background: var(--bg); border-radius: 5px; padding: 1px 6px; }
  .btnrow { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 5px; margin-top: 2px; }
  .decbtn {
    border: 1px solid var(--border); background: var(--bg); color: var(--text);
    border-radius: 7px; padding: 6px 2px; font-size: 11px; cursor: pointer; font-weight: 600;
  }
  .decbtn[data-dec="priority1"].on { background: var(--p1); color: #fff; border-color: var(--p1); }
  .decbtn[data-dec="priority2"].on { background: var(--p2); color: #fff; border-color: var(--p2); }
  .decbtn[data-dec="excluded"].on { background: var(--exc); color: #fff; border-color: var(--exc); }
  footer { text-align: center; color: var(--muted); font-size: 12px; padding: 24px; }
</style>
</head>
<body>
<header>
  <h1>Ревью упражнений (ротация)</h1>
  <span class="stats" id="stats"></span>
  <input type="text" id="search" placeholder="Поиск по названию…" />
  <select id="muscleFilter"><option value="">Все группы мышц</option></select>
  <button class="filterbtn active" data-filter="all">Все</button>
  <button class="filterbtn" data-filter="undecided">Не размечено</button>
  <button class="filterbtn" data-filter="priority1">Приоритет 1</button>
  <button class="filterbtn" data-filter="priority2">Приоритет 2</button>
  <button class="filterbtn" data-filter="excluded">Исключено</button>
  <div class="spacer"></div>
  <label class="actionbtn" style="cursor:pointer;">
    Импорт JSON
    <input type="file" id="importFile" accept="application/json" style="display:none;" />
  </label>
  <button class="actionbtn danger" id="resetBtn">Сбросить</button>
  <button class="actionbtn primary" id="exportBtn">Экспорт JSON</button>
</header>
<main id="main"></main>
<footer>Сгенерировано generate-exercise-review.ts · ${rows.length} упражнений в пуле ротации</footer>
<script>
const DATA = ${dataJson};
const STORAGE_KEY = 'exerciseReviewDecisions_v1';

function loadDecisions() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { return {}; }
}
function saveDecisions(d) { localStorage.setItem(STORAGE_KEY, JSON.stringify(d)); }

let decisions = loadDecisions();
let activeFilter = 'all';
let searchTerm = '';
let muscleTerm = '';

const mainEl = document.getElementById('main');
const statsEl = document.getElementById('stats');
const muscleFilterEl = document.getElementById('muscleFilter');

// Build muscle-group filter options
const muscleSet = [...new Set(DATA.flatMap(r => r.muscles))].sort();
for (const m of muscleSet) {
  const opt = document.createElement('option');
  opt.value = m; opt.textContent = m;
  muscleFilterEl.appendChild(opt);
}

// Group rows by primary muscle (first entry), matching server-side sort order
const groups = new Map();
for (const row of DATA) {
  const key = row.muscles[0] || 'other';
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(row);
}

function decBtn(dec, label) {
  return \`<button class="decbtn" data-dec="\${dec}">\${label}</button>\`;
}

function render() {
  mainEl.innerHTML = '';
  for (const [muscle, items] of groups) {
    const groupEl = document.createElement('div');
    groupEl.className = 'group';
    groupEl.innerHTML = \`<h2>\${muscle} (\${items.length})</h2><div class="grid"></div>\`;
    const gridEl = groupEl.querySelector('.grid');

    for (const row of items) {
      const card = document.createElement('div');
      card.className = 'card';
      card.dataset.id = row.id;
      const dec = decisions[row.id] || '';
      if (dec) card.dataset.decision = dec;

      card.innerHTML = \`
        <div class="thumb"><img src="\${row.imageUrl}" loading="lazy" onerror="this.parentElement.innerHTML='<div class=noimg>нет фото</div>'" /></div>
        <div class="name">\${row.name}</div>
        <div class="meta"><span>\${row.category}</span><span>\${row.equipment || '—'}</span><span>\${row.level}</span></div>
        <div class="btnrow">
          \${decBtn('priority1', 'П1')}
          \${decBtn('priority2', 'П2')}
          \${decBtn('excluded', 'Искл.')}
        </div>
      \`;

      for (const btn of card.querySelectorAll('.decbtn')) {
        if (btn.dataset.dec === dec) btn.classList.add('on');
        btn.addEventListener('click', () => {
          const chosen = btn.dataset.dec;
          const current = decisions[row.id];
          if (current === chosen) {
            delete decisions[row.id];
            card.removeAttribute('data-decision');
          } else {
            decisions[row.id] = chosen;
            card.dataset.decision = chosen;
          }
          saveDecisions(decisions);
          for (const b of card.querySelectorAll('.decbtn')) {
            b.classList.toggle('on', decisions[row.id] === b.dataset.dec);
          }
          updateStats();
        });
      }

      gridEl.appendChild(card);
    }
    mainEl.appendChild(groupEl);
  }
  applyFilters();
  updateStats();
}

function applyFilters() {
  const term = searchTerm.trim().toLowerCase();
  document.querySelectorAll('.card').forEach(card => {
    const row = DATA.find(r => r.id === card.dataset.id);
    const dec = decisions[row.id] || '';
    let visible = true;
    if (activeFilter === 'undecided') visible = !dec;
    else if (activeFilter !== 'all') visible = dec === activeFilter;
    if (visible && term) visible = row.name.toLowerCase().includes(term);
    if (visible && muscleTerm) visible = row.muscles.includes(muscleTerm);
    card.classList.toggle('hidden', !visible);
  });
  document.querySelectorAll('.group').forEach(g => {
    const anyVisible = [...g.querySelectorAll('.card')].some(c => !c.classList.contains('hidden'));
    g.style.display = anyVisible ? '' : 'none';
  });
}

function updateStats() {
  const total = DATA.length;
  const done = Object.keys(decisions).length;
  statsEl.textContent = \`Размечено: \${done} / \${total}\`;
}

document.getElementById('search').addEventListener('input', (e) => {
  searchTerm = e.target.value;
  applyFilters();
});
muscleFilterEl.addEventListener('change', (e) => {
  muscleTerm = e.target.value;
  applyFilters();
});
document.querySelectorAll('.filterbtn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.filterbtn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    activeFilter = btn.dataset.filter;
    applyFilters();
  });
});

document.getElementById('exportBtn').addEventListener('click', () => {
  const out = {
    generatedAt: new Date().toISOString(),
    totalExercises: DATA.length,
    decisions,
  };
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = \`exercise-review-\${stamp}.json\`;
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById('resetBtn').addEventListener('click', () => {
  if (!confirm('Сбросить всю разметку? Действие необратимо (если не экспортировали JSON).')) return;
  decisions = {};
  saveDecisions(decisions);
  render();
});

document.getElementById('importFile').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      decisions = parsed.decisions || parsed;
      saveDecisions(decisions);
      render();
    } catch (err) {
      alert('Не удалось прочитать файл: ' + err.message);
    }
  };
  reader.readAsText(file);
  e.target.value = '';
});

render();
</script>
</body>
</html>
`;

const outPath = path.join(REPO_ROOT, '.exercise-review.html');
fs.writeFileSync(outPath, html, 'utf-8');
console.log(`Wrote ${rows.length} pool exercises to: ${outPath}`);
