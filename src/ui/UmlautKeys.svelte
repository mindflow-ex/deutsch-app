<script>
  // Немецкая экранная клавиатура (QWERTZ) под полем ввода:
  // все буквы, ä ö ü ß, Shift, пробел и стирание.
  let { input, onchange = () => {} } = $props();
  let shift = $state(false);
  const rows = [
    ['q', 'w', 'e', 'r', 't', 'z', 'u', 'i', 'o', 'p', 'ü'],
    ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'ö', 'ä'],
    ['y', 'x', 'c', 'v', 'b', 'n', 'm', 'ß', '-', '?', '.'],
  ];
  const label = (k) => (shift && k !== 'ß' ? k.toUpperCase() : k);

  function edit(fn) {
    if (!input || input.disabled) return;
    const s = input.selectionStart ?? input.value.length;
    const e = input.selectionEnd ?? s;
    const [text, pos] = fn(input.value, s, e);
    input.value = text;
    input.focus();
    input.setSelectionRange(pos, pos);
    onchange(input.value);
  }
  function put(k) {
    const ch = label(k);
    edit((v, s, e) => [v.slice(0, s) + ch + v.slice(e), s + ch.length]);
    shift = false;
  }
  function back() {
    edit((v, s, e) => (s !== e ? [v.slice(0, s) + v.slice(e), s] : s > 0 ? [v.slice(0, s - 1) + v.slice(s), s - 1] : [v, 0]));
  }
</script>
<div class="kb" onmousedown={(e) => e.preventDefault()} role="group" aria-label="Немецкая клавиатура">
  {#each rows as row}
    <div class="row">
      {#each row as k}
        <button type="button" class:uml={'äöüß'.includes(k)} onclick={() => put(k)}>{label(k)}</button>
      {/each}
    </div>
  {/each}
  <div class="row">
    <button type="button" class="wide" class:on={shift} onclick={() => (shift = !shift)} aria-label="Заглавная">⇧</button>
    <button type="button" class="space" onclick={() => put(' ')} aria-label="Пробел">пробел</button>
    <button type="button" class="wide" onclick={back} aria-label="Стереть">⌫</button>
  </div>
</div>
<style>
  .kb { display: flex; flex-direction: column; gap: 5px; margin-top: 10px; user-select: none; -webkit-user-select: none; }
  .row { display: flex; gap: 4px; justify-content: center; }
  button {
    flex: 1 1 0; min-width: 0; max-width: 46px; min-height: 42px; padding: 0;
    border-radius: 8px; border: 2px solid var(--line); background: var(--card); color: var(--ink);
    font-size: 18px; touch-action: manipulation;
  }
  button.uml { border-color: var(--accent); }
  button.wide { max-width: 70px; flex-grow: 1.5; }
  button.space { max-width: 260px; flex-grow: 6; font-size: 14px; }
  button.on { background: var(--accent-soft); border-color: var(--accent); }
</style>
