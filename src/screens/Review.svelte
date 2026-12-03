<script>
  // Повторение: сначала слова (FSRS), потом правила, в которых были ошибки.
  import Listen from '../ui/Listen.svelte';
  import RuleCard from '../ui/RuleCard.svelte';
  import Mascot from '../mascots/Mascot.svelte';
  import Exercise from '../exercises/Exercise.svelte';
  import { line } from '../mascots/mascots.js';
  import { wordsById, rulesById, wordLabel, chapters } from '../lib/content.js';
  import { dueCards, dueRules, gradeCard, gradeRule, get, all, markDay } from '../lib/db.js';
  import { preview } from '../lib/srs.js';
  import { profile, go } from '../lib/state.svelte.js';
  import { say, beep } from '../lib/audio.js';
  import { shuffle } from '../lib/text.js';
  let { params } = $props();

  const MAX_WORDS = 30;
  const MAX_RULES = 5;
  const RULE_TYPES = new Set(['choice', 'fill', 'order', 'conjugation']);

  let cards = $state([]);
  let rules = $state([]);
  let i = $state(0);
  let phase = $state('words'); // words | rules | done
  let flipped = $state(false);
  let picked = $state(null); // ответ в режиме «артикль»
  let labels = $state({});
  let loaded = $state(false);
  let mistakes = $state([]);
  let ruleResult = $state(null);
  let showRule = $state(false);
  let stats = $state({ words: 0, rules: 0, ok: 0 });
  const started = Date.now();

  // Все задания курса, которые можно проверить автоматически, по id правила.
  const byRule = new Map();
  for (const ch of chapters)
    for (const l of ch.lessons)
      for (const ex of l.exercises) {
        if (!RULE_TYPES.has(ex.type)) continue;
        const id = ex.rule || (l.rules.length === 1 ? l.rules[0] : null);
        if (!id) continue;
        if (!byRule.has(id)) byRule.set(id, []);
        byRule.get(id).push(ex);
      }

  function pickMode(w) {
    const r = Math.random();
    if (w.pos === 'noun' && w.article && r < 0.3) return 'article';
    if (r < 0.45) return 'listen';
    return r < 0.75 ? 'de' : 'ru';
  }

  (async () => {
    const ids = shuffle(await dueCards()).slice(0, MAX_WORDS);
    const out = [];
    for (const id of ids) {
      const rec = await get('cards', id);
      const w = wordsById.get(id) || rec?.word;
      if (w) out.push({ id, w, rec, mode: id.startsWith('x:') ? (Math.random() < 0.5 ? 'de' : 'ru') : pickMode(w) });
    }
    cards = out;
    const rIds = shuffle(await dueRules()).filter((id) => rulesById.has(id) && byRule.has(id)).slice(0, MAX_RULES);
    const rOut = [];
    for (const id of rIds) rOut.push({ id, rule: rulesById.get(id), ex: shuffle(byRule.get(id))[0], rec: await get('rules', id) });
    rules = rOut;
    mistakes = (await all('mistakes')).slice(-8).reverse();
    phase = cards.length ? 'words' : rules.length ? 'rules' : 'done';
    loaded = true;
    if (phase === 'words') start();
  })();

  const cur = $derived(phase === 'words' ? cards[i] : null);
  const rcur = $derived(phase === 'rules' ? rules[i] : null);
  const label = (w) => (w.article ? wordLabel(w) : w.de);

  function start() {
    flipped = false;
    picked = null;
    const c = cards[i];
    if (!c) return;
    labels = preview(c.rec);
    if (c.mode === 'de' || c.mode === 'listen') say(label(c.w));
  }
  function flip() { flipped = true; if (cur.mode !== 'de' && cur.mode !== 'listen') say(label(cur.w)); }

  async function grade(g) {
    await gradeCard(cur.id, g);
    stats.words++;
    if (g === 'know' || g === 'easy') stats.ok++;
    next();
  }
  function pickArticle(a) {
    if (picked) return;
    picked = a;
    const ok = a === cur.w.article;
    beep(ok);
    say(label(cur.w));
  }
  async function next() {
    i++;
    if (phase === 'words' && i < cards.length) return start();
    if (phase === 'words' && rules.length) { phase = 'rules'; i = 0; ruleResult = null; showRule = false; return; }
    if (phase === 'rules' && i < rules.length) { ruleResult = null; showRule = false; return; }
    phase = 'done';
    await markDay(Math.max(1, Math.round((Date.now() - started) / 60000)), 0);
  }
  async function ruleDone(r) {
    ruleResult = r;
    beep(r.ok);
    stats.rules++;
    if (r.ok) stats.ok++;
    await gradeRule(rcur.id, r.ok ? 'know' : 'forgot');
  }
</script>

<div class="page">
  <h1>Повторение</h1>
  {#if !loaded}<p class="soft">…</p>

  {:else if phase === 'words' && cur}
    <p class="soft small">Слова {i + 1} / {cards.length}{rules.length ? ` · потом правила: ${rules.length}` : ''}</p>

    {#if cur.mode === 'article'}
      <p class="soft small">Какой артикль?</p>
      <div class="flash card"><span class="de">{cur.w.de}</span><span class="ru soft">{cur.w.ru}</span></div>
      <div class="arts">
        {#each ['der', 'das', 'die'] as a}
          <button class="art" style="--c: var(--{a})" class:good={picked && a === cur.w.article} class:bad={picked === a && a !== cur.w.article} onclick={() => pickArticle(a)}>{a}</button>
        {/each}
      </div>
      {#if picked}
        <p class="center">{#if picked === cur.w.article}✅{:else}❌{/if} <b style="color:var(--{cur.w.article})">{cur.w.article}</b> {cur.w.de}{#if cur.w.plural && cur.w.plural !== '–'} · мн. die {cur.w.plural}{/if}</p>
        <button class="primary" onclick={() => grade(picked === cur.w.article ? 'know' : 'forgot')}>Дальше</button>
      {/if}

    {:else}
      <p class="soft small">
        {cur.mode === 'de' ? 'Вспомните перевод' : cur.mode === 'listen' ? 'Послушайте и вспомните, что это' : cur.w.article ? 'Вспомните немецкое слово с артиклем' : 'Вспомните по-немецки'}
      </p>
      <button class="flash card" onclick={flip}>
        {#if cur.mode === 'listen' && !flipped}
          <span class="big">🔊</span>
        {/if}
        {#if cur.mode === 'de' || flipped}
          <span class="de">{#if cur.w.article}<span style="color:var(--{cur.w.article})">{cur.w.article}</span> {/if}{cur.w.de}</span>
          {#if flipped && cur.w.plural && cur.w.plural !== '–'}<span class="soft small">мн. die {cur.w.plural}</span>{/if}
        {/if}
        {#if cur.mode === 'ru' || flipped}<span class="ru">{cur.w.ru}</span>{/if}
        {#if !flipped}<span class="soft small">нажмите, чтобы проверить</span>{/if}
      </button>
      <div class="center"><Listen text={label(cur.w)} /></div>
      {#if flipped}
        <div class="grades">
          <button class="g forgot" onclick={() => grade('forgot')}>Не помню<small>{labels.forgot}</small></button>
          <button class="g unsure" onclick={() => grade('unsure')}>Сомневаюсь<small>{labels.unsure}</small></button>
          <button class="g know" onclick={() => grade('know')}>Знаю<small>{labels.know}</small></button>
        </div>
        <button class="link small easy" onclick={() => grade('easy')}>Слишком легко · {labels.easy}</button>
      {/if}
    {/if}

  {:else if phase === 'rules' && rcur}
    <p class="soft small">Правила с ошибками {i + 1} / {rules.length} · ошибок было: {rcur.rec?.errors || 1}</p>
    <h2>📘 {rcur.rule.title}</h2>
    {#if showRule}<RuleCard rule={rcur.rule} />{:else}<button class="link" onclick={() => (showRule = true)}>Сначала перечитать правило</button>{/if}
    {#key i}
      <div class="exercise"><Exercise ex={rcur.ex} done={ruleDone} /></div>
    {/key}
    {#if ruleResult}
      <div class="feedback {ruleResult.ok ? 'ok' : 'no'}">
        <b>{ruleResult.ok ? 'Верно! Правило вернётся позже.' : 'Не совсем. Повторим это правило ещё.'}</b>
        {#if !ruleResult.ok && ruleResult.expected}<p class="small">Правильно: <b>{ruleResult.expected}</b></p>{/if}
        {#if rcur.ex.explain}<p class="small">{rcur.ex.explain}</p>{/if}
        {#if !ruleResult.ok && !showRule}<button class="link small" onclick={() => (showRule = true)}>Открыть правило</button>{/if}
      </div>
      <button class="primary" onclick={next}>Дальше</button>
    {/if}

  {:else}
    <Mascot id={profile.mascot} emotion="happy" size={100} say={stats.words + stats.rules ? line(profile.mascot, 'done') : 'На сегодня повторять нечего. Новые слова появятся после уроков, а правила — если в них будут ошибки.'} />
    {#if stats.words + stats.rules}
      <div class="card">
        <p>Слов повторено: <b>{stats.words}</b>{#if stats.rules}, правил: <b>{stats.rules}</b>{/if}</p>
        <p class="soft small">Уверенно: {stats.ok} из {stats.words + stats.rules}. FSRS сам решит, когда показать каждую карточку снова.</p>
      </div>
    {/if}
    {#if params?.then}<button class="primary" onclick={() => go('course', 'lesson', { id: params.then })}>Дальше: новый урок</button>{/if}
  {/if}

  {#if mistakes.length && phase === 'done'}
    <h2>Последние ошибки</h2>
    <div class="card">
      {#each mistakes as m}
        <div class="list-item small"><span class="bad-t">{m.given || '—'}</span> → <b>{m.expected}</b></div>
      {/each}
    </div>
    <p class="soft small">Разобрать их можно с репетитором: режим «Разбор ошибок».</p>
  {/if}
  <p class="soft small">Повторение работает на FSRS, как в Anki: чем легче вспомнили, тем дольше перерыв. Правила с ошибками повторяются отдельно.</p>
</div>
<style>
  .flash { width: 100%; min-height: 200px; display: grid; place-items: center; align-content: center; gap: 10px; text-align: center; }
  .de { font-size: 32px; font-weight: 800; } .ru { font-size: 22px; } .big { font-size: 56px; }
  .grades { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 12px; }
  .g { border: 0; border-radius: 14px; padding: 12px 4px; font-weight: 700; color: #fff; display: grid; gap: 2px; }
  .g small { font-weight: 500; opacity: .85; font-size: 12px; }
  .forgot { background: var(--bad); } .unsure { background: #d49a2a; } .know { background: var(--good); }
  .easy { display: block; margin: 8px auto 0; }
  .arts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 12px 0; }
  .art { border: 3px solid var(--c); color: var(--c); background: var(--card); border-radius: 14px; padding: 14px 4px; font-size: 22px; font-weight: 800; }
  .art.good { background: var(--c); color: #fff; }
  .art.bad { opacity: .45; text-decoration: line-through; }
  .exercise { min-height: 200px; }
  .feedback { border-radius: 16px; padding: 10px 12px; margin-top: 14px; }
  .feedback.ok { background: var(--good-soft); } .feedback.no { background: var(--bad-soft); }
  .feedback p { margin: 4px 0; }
  .bad-t { color: var(--bad); text-decoration: line-through; }
</style>
