/**
 * Rozšíření poptávkového formuláře (InquiryForm.astro). Bez závislostí.
 * Úspěch se zobrazí JEN při HTTP 200 a JSON {ok:true} ze serveru; cokoli jiného je chyba
 * a vyplněné údaje i soubory zůstávají ve formuláři.
 */

const EMAIL_RE = /^[^\s@"(),:;<>[\]\\]+@[^\s@"(),:;<>[\]\\]+\.[^\s@"(),:;<>[\]\\]+$/;
const ALLOWED_EXT = ['pdf', 'step', 'stp', 'dxf'];
const DANGEROUS_INNER = ['php', 'phtml', 'phar', 'exe', 'js', 'html', 'htm', 'svg', 'sh', 'bat', 'cmd', 'asp', 'jsp', 'cgi'];
const PHONE_TEXT = '602 536 359, Po–Pá 7:00–14:00';
/** Hodnoty ?typ= z CTA na webu (kontrakt s ostatními stránkami). */
const TYPE_PARAM: Record<string, string> = {
  soustruzeni: 'Soustružení',
  frezovani: 'Frézování',
  kusova: 'Kusová a malosériová výroba',
  prototyp: 'Vývoj a výroba prototypů',
  zamecnicke: 'Zámečnické práce',
  piskovani: 'Jemné pískování',
  konstrukce: 'Konstrukční spolupráce',
  poradenstvi: 'Technologické poradenství',
};

type Entry = { file: File; error: string };
type FieldEl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
type Reply = { ok?: boolean; code?: string; message?: string; errors?: Record<string, string> };

const slug = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function size(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} kB`;
  const mb = bytes / 1048576;
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1).replace('.', ',')} MB`;
}

function files(n: number): string {
  return n === 1 ? 'soubor' : n >= 2 && n <= 4 ? 'soubory' : 'souborů';
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, cls?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function init(root: HTMLElement): void {
  const found = root.querySelector<HTMLFormElement>('[data-form]');
  if (!found || !('FormData' in window)) return;
  const form: HTMLFormElement = found;
  const q = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;

  const maxFiles = Number(root.dataset.maxFiles) || 5;
  const maxTotal = Number(root.dataset.maxTotal) || 15 * 1048576;
  const maxFile = Number(root.dataset.maxFile) || maxTotal;
  const recipient = root.dataset.recipient || 'info@kovofrank.cz';

  const summary = q<HTMLElement>('[data-summary]');
  const fileInput = q<HTMLInputElement>('#pf-vykres');
  const drop = q<HTMLElement>('[data-drop]');
  const list = q<HTMLUListElement>('[data-files]');
  const totalEl = q<HTMLElement>('[data-files-total]');
  const filesStatus = q<HTMLElement>('[data-files-status]');
  const fileErr = q<HTMLElement>('#pf-vykres-err');
  const submit = q<HTMLButtonElement>('[data-submit]');
  const progress = q<HTMLElement>('[data-progress]');
  const bar = q<HTMLProgressElement>('[data-progress-bar]');
  const barText = q<HTMLElement>('[data-progress-text]');
  const cancel = q<HTMLButtonElement>('[data-cancel]');
  const status = q<HTMLElement>('[data-status]');
  const failure = q<HTMLElement>('[data-failure]');
  const success = q<HTMLElement>('[data-success]');
  const refBox = q<HTMLElement>('[data-ref]');
  const refInput = q<HTMLInputElement>('[data-ref-input]');

  const fieldNames = ['popis', 'typ_vyroby', 'material', 'mnozstvi', 'termin', 'jmeno', 'email', 'firma', 'telefon'];
  const field = (name: string) => form.elements.namedItem(name) as FieldEl | null;

  let entries: Entry[] = [];
  let submitted = false;
  let busy = false;
  let xhr: XMLHttpRequest | null = null;
  const touched = new Set<string>();

  form.noValidate = true;

  // iOS Safari u neznámých přípon (STEP, DXF) soubory ve výběru zašedí; kontrolu dělá skript i server.
  if (/iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) {
    fileInput.removeAttribute('accept');
  }

  /* ---------- kontrola polí ---------- */

  const accepted = () => entries.filter((e) => !e.error);

  function check(name: string): string {
    const f = field(name);
    if (!f) return '';
    const v = f.value.trim();
    if (name === 'jmeno' && !v) return 'Napište jméno a příjmení.';
    if (name === 'email') {
      if (!v) return 'Napište e-mail.';
      if (!EMAIL_RE.test(v)) return 'E-mail nemá správný tvar. Zkontrolujte zavináč a doménu.';
    }
    if (name === 'telefon' && v) {
      const digits = v.replace(/\D/g, '').length;
      if (!/^\+?[0-9 ()/.-]+$/.test(v) || digits < 9 || digits > 15) {
        return 'Telefon nemá správný tvar. Použijte číslice, například 602 536 359.';
      }
    }
    if (name === 'mnozstvi' && v && !/[1-9]/.test(v)) return 'Počet kusů musí být číslo od 1 výš.';
    if (name === 'popis' && !v && accepted().length === 0) return 'Přiložte výkres, nebo popište díl v tomto poli.';
    const max = Number(f.dataset.max || (f as HTMLInputElement).maxLength);
    if (max > 0 && [...v].length > max) return `Text je příliš dlouhý. Zkraťte ho na ${max} znaků.`;
    return '';
  }

  function describe(control: HTMLElement, errId: string, on: boolean): void {
    const ids = (control.getAttribute('aria-describedby') || '').split(/\s+/).filter((i) => i && i !== errId);
    if (on) ids.push(errId);
    if (ids.length) control.setAttribute('aria-describedby', ids.join(' '));
    else control.removeAttribute('aria-describedby');
  }

  function setError(name: string, msg: string): void {
    const f = field(name);
    if (!f) return;
    const err = document.getElementById(`${f.id}-err`);
    if (!err) return;
    err.textContent = msg;
    err.hidden = !msg;
    if (msg) f.setAttribute('aria-invalid', 'true');
    else f.removeAttribute('aria-invalid');
    describe(f, err.id, Boolean(msg));
  }

  function setFileError(msg: string): void {
    fileErr.textContent = msg;
    fileErr.hidden = !msg;
    drop.classList.toggle('is-invalid', Boolean(msg));
    if (msg) fileInput.setAttribute('aria-invalid', 'true');
    else fileInput.removeAttribute('aria-invalid');
    describe(fileInput, fileErr.id, Boolean(msg));
  }

  function validate(name: string): boolean {
    const msg = check(name);
    setError(name, msg);
    return !msg;
  }

  function renderSummary(invalid: FieldEl[], heading = 'Poptávku jsme neodeslali. Opravte označená pole.'): void {
    summary.textContent = '';
    if (!invalid.length) return;
    summary.append(el('p', heading));
    const ul = el('ul');
    for (const f of invalid) {
      const a = el('a', f.dataset.label || f.name, 'link');
      a.href = `#${f.id}`;
      a.addEventListener('click', (ev) => {
        ev.preventDefault();
        f.focus();
      });
      const li = el('li');
      li.append(a);
      ul.append(li);
    }
    summary.append(ul);
  }

  function invalidFields(): FieldEl[] {
    return fieldNames.map(field).filter((f): f is FieldEl => Boolean(f && f.getAttribute('aria-invalid') === 'true'));
  }

  form.addEventListener('input', (ev) => {
    const t = ev.target as FieldEl;
    if (!t.name || t.type === 'file') return;
    touched.add(t.name);
    if (submitted || t.getAttribute('aria-invalid') === 'true') {
      validate(t.name);
      if (submitted) renderSummary(invalidFields());
    }
  });
  form.addEventListener('focusout', (ev) => {
    const t = ev.target as FieldEl;
    if (t.name && t.type !== 'file' && (touched.has(t.name) || submitted)) validate(t.name);
  });

  /* ---------- soubory ---------- */

  function renderFiles(): void {
    list.textContent = '';
    entries.forEach((entry, index) => {
      const li = el('li', undefined, entry.error ? 'is-rejected' : '');
      li.append(el('span', entry.file.name, 'pf-file-name'), el('span', size(entry.file.size), 'pf-file-size num'));
      const rm = el('button', 'Odebrat soubor', 'pf-textbtn');
      rm.type = 'button';
      rm.disabled = busy;
      rm.setAttribute('aria-label', `Odebrat soubor ${entry.file.name}`);
      rm.addEventListener('click', () => removeFile(index));
      li.append(rm);
      if (entry.error) li.append(el('p', entry.error, 'pf-file-msg'));
      list.append(li);
    });
    list.hidden = entries.length === 0;
    const ok = accepted();
    const total = ok.reduce((s, e) => s + e.file.size, 0);
    totalEl.hidden = ok.length === 0;
    totalEl.textContent = `${ok.length} ${files(ok.length)}, celkem ${size(total)} z ${size(maxTotal)}`;
  }

  function addFiles(incoming: FileList | File[]): void {
    const added: string[] = [];
    const refused: string[] = [];
    for (const file of Array.from(incoming)) {
      const parts = file.name.toLowerCase().split('.');
      const ext = parts.length > 1 ? parts[parts.length - 1] : '';
      const inner = parts.slice(1, -1);
      const ok = accepted();
      const total = ok.reduce((s, e) => s + e.file.size, 0);
      if (entries.some((e) => !e.error && e.file.name === file.name && e.file.size === file.size && e.file.lastModified === file.lastModified)) {
        continue;
      }
      let error = '';
      if (!ALLOWED_EXT.includes(ext) || inner.some((p) => DANGEROUS_INNER.includes(p))) {
        error = `Soubor ${file.name} nejde nahrát. Použijte PDF, STEP, STP nebo DXF.`;
      } else if (file.size === 0) {
        error = `Soubor ${file.name} je prázdný. Vyberte ho znovu.`;
      } else if (file.size > maxFile) {
        error = `Soubor ${file.name} je větší než ${size(maxFile)}. Pošlete ho na ${recipient}.`;
      } else if (ok.length >= maxFiles) {
        error = `Soubor ${file.name} se už nevejde. Nahrát jde nejvýše ${maxFiles} souborů, další pošlete na ${recipient}.`;
      } else if (total + file.size > maxTotal) {
        error = `Soubor ${file.name} se už nevejde do limitu ${size(maxTotal)} celkem. Pošlete ho na ${recipient}.`;
      }
      entries.push({ file, error });
      (error ? refused : added).push(file.name);
    }
    fileInput.value = '';
    setFileError('');
    renderFiles();
    const parts = [];
    if (added.length) parts.push(`Přidáno: ${added.join(', ')}.`);
    if (refused.length) parts.push(`Nepřidáno: ${refused.join(', ')}. Důvod je u souboru.`);
    filesStatus.textContent = parts.join(' ');
    if (field('popis')?.getAttribute('aria-invalid') === 'true' || submitted) validate('popis');
  }

  function removeFile(index: number): void {
    const [gone] = entries.splice(index, 1);
    renderFiles();
    filesStatus.textContent = gone ? `Odebráno: ${gone.file.name}.` : '';
    const buttons = list.querySelectorAll<HTMLButtonElement>('button');
    (buttons[Math.min(index, buttons.length - 1)] || fileInput).focus();
    if (submitted) validate('popis');
  }

  fileInput.addEventListener('change', () => {
    if (fileInput.files && fileInput.files.length) addFiles(fileInput.files);
  });

  const hasFiles = (ev: DragEvent) => Array.from(ev.dataTransfer?.types || []).includes('Files');
  drop.addEventListener('dragenter', (ev) => {
    if (hasFiles(ev)) drop.classList.add('is-over');
  });
  drop.addEventListener('dragover', (ev) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
    drop.classList.add('is-over');
  });
  drop.addEventListener('dragleave', (ev) => {
    if (!drop.contains(ev.relatedTarget as Node | null)) drop.classList.remove('is-over');
  });
  drop.addEventListener('drop', (ev) => {
    ev.preventDefault();
    drop.classList.remove('is-over');
    if (ev.dataTransfer?.files.length && !busy) addFiles(ev.dataTransfer.files);
  });
  // Soubor puštěný vedle zóny nesmí prohlížeč otevřít místo stránky (ztratila by se data).
  for (const type of ['dragover', 'drop'] as const) {
    window.addEventListener(type, (ev) => {
      if (hasFiles(ev) && !drop.contains(ev.target as Node)) ev.preventDefault();
    });
  }

  /* ---------- odkaz na podobný výrobek a předvyplnění ---------- */

  function setRef(title: string, value = title): void {
    refInput.value = title ? value : '';
    q<HTMLElement>('[data-ref-title]').textContent = title;
    q<HTMLElement>('[data-ref-remove]').setAttribute('aria-label', `Odebrat odkaz na výrobek ${title}`);
    refBox.hidden = !title;
  }
  q<HTMLButtonElement>('[data-ref-remove]').addEventListener('click', () => {
    setRef('');
    fileInput.focus();
  });

  const params = new URLSearchParams(location.search);
  // ?vyrobek=<slug>: název se dohledá v <script type="application/json" id="vyrobky-data"> ze stránky.
  // Neznámý slug se ignoruje. Skryté pole nese „Název (slug)“, aby byl e-mail čitelný.
  const vyrobek = (params.get('vyrobek') || '').trim().toLowerCase();
  if (/^[a-z0-9-]{1,120}$/.test(vyrobek)) {
    let titles: Record<string, unknown> = {};
    try {
      titles = JSON.parse(document.getElementById('vyrobky-data')?.textContent || '{}') as Record<string, unknown>;
    } catch {
      titles = {};
    }
    const title = titles[vyrobek];
    if (typeof title === 'string' && title.trim()) {
      const clean = [...title.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim()].slice(0, 196 - vyrobek.length).join('');
      setRef(clean, `${clean} (${vyrobek})`);
    }
  }
  const typSelect = field('typ_vyroby') as HTMLSelectElement | null;
  const typ = slug(params.get('typ') || '');
  if (typ && typSelect) {
    const wanted = TYPE_PARAM[typ];
    const match = Array.from(typSelect.options).find((o) => o.value === wanted || slug(o.value) === typ);
    if (match) typSelect.value = match.value;
  }

  /* ---------- odeslání ---------- */

  function setBusy(on: boolean, label = 'Odeslat poptávku'): void {
    busy = on;
    submit.disabled = on;
    submit.textContent = on ? 'Odesíláme poptávku' : label;
    form.setAttribute('aria-busy', String(on));
    progress.hidden = !on;
    cancel.hidden = !on;
    list.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.disabled = on));
    if (on) {
      bar.value = 0;
      barText.textContent = '0 %';
    }
  }

  function showFailure(text: string, title = 'Poptávka se neodeslala.'): void {
    q<HTMLElement>('[data-failure-title]').textContent = title;
    q<HTMLElement>('[data-failure-text]').textContent = text;
    failure.hidden = false;
    failure.focus();
  }

  function applyServerErrors(errors: Record<string, string>): boolean {
    let any = false;
    for (const [name, msg] of Object.entries(errors)) {
      if (name === 'vykres') {
        setFileError(msg);
        any = true;
      } else if (field(name)) {
        setError(name, msg);
        any = true;
      }
    }
    if (!any) return false;
    const invalid = invalidFields();
    if (errors.vykres) invalid.unshift(fileInput);
    renderSummary(invalid);
    (invalid[0] || summary).focus();
    return true;
  }

  function handleReply(code: number, reply: Reply | null): void {
    if (code === 200 && reply && reply.ok === true) {
      showSuccess();
      return;
    }
    setBusy(false, 'Odeslat znovu');
    status.textContent = '';
    const kept = ' Vyplněné údaje zůstaly ve formuláři.';
    if (reply && reply.errors && (code === 422 || code === 413) && applyServerErrors(reply.errors)) return;
    if (code === 413) {
      showFailure(`Soubory jsou pro server příliš velké. Nahrajte menší soubory, nebo výkres pošlete na ${recipient}.${kept}`);
      return;
    }
    if (reply && reply.message && code >= 400 && code < 500) {
      showFailure(reply.message + kept);
      return;
    }
    showFailure(
      `Chyba je na naší straně. Vyplněné údaje zůstaly ve formuláři. Zkuste to znovu, nebo volejte ${PHONE_TEXT}. Výkres můžete poslat na ${recipient}.`,
    );
  }

  function send(): void {
    const data = new FormData(form);
    data.delete('vykres[]');
    for (const e of accepted()) data.append('vykres[]', e.file, e.file.name);
    data.set('rozsireno', '1');

    const req = new XMLHttpRequest();
    xhr = req;
    req.open('POST', form.getAttribute('action') || `${import.meta.env.BASE_URL.replace(/\/$/, '')}/api/poptavka.php`);
    req.setRequestHeader('Accept', 'application/json');
    req.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
    req.timeout = 180000;
    req.upload.addEventListener('progress', (ev) => {
      if (!ev.lengthComputable) return;
      const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
      bar.value = pct;
      barText.textContent = `${pct} %`;
    });
    req.upload.addEventListener('load', () => {
      bar.value = 100;
      barText.textContent = '100 %';
      cancel.hidden = true; // po nahrání už server zprávu zpracovává, zrušení by nic nezaručilo
      status.textContent = 'Odesíláme poptávku.';
    });
    req.addEventListener('load', () => {
      let reply: Reply | null = null;
      try {
        reply = JSON.parse(req.responseText) as Reply;
      } catch {
        reply = null;
      }
      xhr = null;
      handleReply(req.status, reply);
    });
    req.addEventListener('error', () => {
      xhr = null;
      setBusy(false, 'Odeslat znovu');
      status.textContent = '';
      showFailure(`Spojení se serverem se přerušilo a poptávka se neodeslala. Vyplněné údaje zůstaly ve formuláři. Zkuste to znovu, nebo volejte ${PHONE_TEXT}.`);
    });
    req.addEventListener('timeout', () => {
      xhr = null;
      setBusy(false, 'Odeslat znovu');
      status.textContent = '';
      showFailure(`Server neodpověděl včas, takže nevíme, jestli poptávka dorazila. Vyplněné údaje zůstaly ve formuláři. Než ji pošlete znovu, zavolejte na ${PHONE_TEXT}.`);
    });
    req.addEventListener('abort', () => {
      xhr = null;
      setBusy(false);
      status.textContent = 'Odesílání jste zrušili. Vyplněné údaje zůstaly ve formuláři.';
      submit.focus();
    });

    setBusy(true);
    status.textContent = 'Odesíláme poptávku.';
    status.focus();
    req.send(data);
  }

  cancel.addEventListener('click', () => xhr?.abort());

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (busy) return;
    submitted = true;
    failure.hidden = true;
    fieldNames.forEach(validate);
    const invalid = invalidFields();
    if (invalid.length) {
      renderSummary(invalid);
      invalid[0].focus();
      return;
    }
    summary.textContent = '';
    send();
  });

  /* ---------- úspěch ---------- */

  function showSuccess(): void {
    const recap = q<HTMLElement>('[data-recap]');
    recap.textContent = '';
    const v = (n: string) => field(n)?.value.trim() || '';
    const phone = v('telefon');
    const rows: [string, string][] = [
      ['Odesláno na', recipient],
      ['Odpovíme na', v('email') + (phone ? `, tel. ${phone}` : '')],
      ['Služba', v('typ_vyroby')],
      ['Materiál', v('material')],
    ];
    if (v('mnozstvi')) rows.push(['Počet kusů', v('mnozstvi')]);
    if (v('termin')) rows.push(['Kdy díly potřebujete', v('termin')]);
    if (refInput.value) rows.push(['Podobný výrobek', q<HTMLElement>('[data-ref-title]').textContent || refInput.value]);
    const ok = accepted();
    rows.push(['Přílohy', ok.length ? ok.map((e) => `${e.file.name} (${size(e.file.size)})`).join(', ') : 'žádné']);
    if (v('popis')) rows.push(['Popis dílu', [...v('popis')].length > 240 ? `${[...v('popis')].slice(0, 240).join('')}…` : v('popis')]);
    for (const [k, val] of rows) recap.append(el('dt', k), el('dd', val));

    busy = false;
    form.hidden = true;
    success.hidden = false;
    const h = success.querySelector<HTMLElement>('h2');
    h?.focus();
    success.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  q<HTMLButtonElement>('[data-again]').addEventListener('click', () => {
    form.reset();
    entries = [];
    renderFiles();
    setRef('');
    setFileError('');
    fieldNames.forEach((n) => setError(n, ''));
    touched.clear();
    submitted = false;
    summary.textContent = '';
    status.textContent = '';
    failure.hidden = true;
    setBusy(false);
    success.hidden = true;
    form.hidden = false;
    fileInput.focus();
  });
}

document.querySelectorAll<HTMLElement>('[data-inquiry]').forEach(init);
