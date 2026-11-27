/* Kovovýroba Frank – jen funkční chování: menu, filtr ukázek,
   náhled fotek, dokreslení kót a příprava e-mailu s poptávkou.
   Obsah stránky je čitelný i bez JavaScriptu. */
(function () {
  "use strict";

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  document.documentElement.classList.replace("no-js", "js");

  /* ---------- Menu na mobilu ---------- */
  const toggle = $(".menu-toggle");
  const nav = $("#nav");
  toggle.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? "Zavřít" : "Menu";
    nav.classList.toggle("is-open", open);
  });
  $$("a", nav).forEach((a) =>
    a.addEventListener("click", () => {
      toggle.setAttribute("aria-expanded", "false");
      toggle.textContent = "Menu";
      nav.classList.remove("is-open");
    })
  );

  /* ---------- Kóty ve schématu se dokreslí při zobrazení ---------- */
  const drawing = $(".drawing");
  if (drawing && "IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          drawing.classList.add("is-drawn");
          io.disconnect();
        }
      },
      { threshold: 0.5 }
    );
    io.observe(drawing);
  } else if (drawing) {
    drawing.classList.add("is-drawn");
  }

  /* ---------- Filtr ukázek ---------- */
  const filters = $$(".filter");
  const items = $$(".gallery__item");
  filters.forEach((btn) =>
    btn.addEventListener("click", () => {
      const f = btn.dataset.filter;
      filters.forEach((b) => {
        b.classList.toggle("is-active", b === btn);
        b.setAttribute("aria-pressed", String(b === btn));
      });
      items.forEach((el) => {
        el.hidden = f !== "all" && el.dataset.cat !== f;
      });
    })
  );

  /* ---------- Náhled fotky ---------- */
  const lb = $("#lightbox");
  const sheet = $(".sheet");
  const lbImg = $("img", lb);
  const lbTitle = $(".lightbox__title", lb);
  let list = [];
  let current = 0;
  let lastFocus = null;

  function show(i) {
    current = (i + list.length) % list.length;
    const link = list[current];
    lbImg.src = link.href;
    lbImg.alt = link.dataset.caption;
    lbTitle.textContent = link.dataset.caption;
  }

  function open(link) {
    // listovat jen mezi fotkami ve stejném bloku, které jsou vidět
    const scope = link.closest(".gallery, .threads__photos, .certs");
    list = $$(".zoom", scope).filter((a) => !a.closest("[hidden]"));
    lastFocus = link;
    show(list.indexOf(link));
    lb.hidden = false;
    sheet.inert = true;
    document.body.classList.add("no-scroll");
    requestAnimationFrame(() => lb.classList.add("is-open"));
    $(".lightbox__close", lb).focus();
  }

  function close() {
    lb.classList.remove("is-open");
    lb.hidden = true;
    sheet.inert = false;
    document.body.classList.remove("no-scroll");
    if (lastFocus) lastFocus.focus();
  }

  document.addEventListener("click", (e) => {
    const link = e.target.closest(".zoom");
    if (!link || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    open(link);
  });
  $(".lightbox__close", lb).addEventListener("click", close);
  $(".lightbox__prev", lb).addEventListener("click", () => show(current - 1));
  $(".lightbox__next", lb).addEventListener("click", () => show(current + 1));
  lb.addEventListener("click", (e) => { if (e.target === lb) close(); });
  document.addEventListener("keydown", (e) => {
    if (lb.hidden) return;
    if (e.key === "Escape") close();
    if (e.key === "ArrowLeft") show(current - 1);
    if (e.key === "ArrowRight") show(current + 1);
  });

  /* ---------- Poptávka → e-mail ---------- */
  const form = $("#poptavka");
  const note = $("#form-note");
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const invalid = $$("[required]", form).filter((input) => {
      const value = input.value.trim();
      const valid = input.type === "email" ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) : value !== "";
      input.closest(".cell").classList.toggle("has-error", !valid);
      input.setAttribute("aria-invalid", String(!valid));
      return !valid;
    });
    if (invalid.length) {
      invalid[0].focus();
      note.textContent = "Vyplňte prosím e-mail a název dílu.";
      note.classList.add("is-error");
      return;
    }
    note.classList.remove("is-error");

    const v = (name) => form.elements.namedItem(name).value.trim();
    const lines = [
      ["Díl", v("dil")],
      ["Materiál", v("material")],
      ["Počet kusů", v("kusy")],
      ["", v("zprava")],
      ["", ""],
      ["Jméno / firma", v("jmeno")],
      ["Telefon", v("telefon")],
      ["E-mail", v("email")],
    ]
      .filter(([label, value]) => value || !label)
      .map(([label, value]) => (label ? `${label}: ${value}` : value));

    const subject = `Poptávka: ${v("dil")}`;
    window.location.href =
      "mailto:info@kovofrank.cz?subject=" + encodeURIComponent(subject) +
      "&body=" + encodeURIComponent(lines.join("\n"));
    note.textContent = "Pokud se e-mailový program neotevřel, napište přímo na info@kovofrank.cz. Výkres přiložte jako přílohu.";
  });
  $$("input, textarea", form).forEach((input) =>
    input.addEventListener("input", () => {
      input.closest(".cell").classList.remove("has-error");
      input.removeAttribute("aria-invalid");
    })
  );

  const year = $("#year");
  if (year) year.textContent = new Date().getFullYear();
})();
