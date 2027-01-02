/* peBs YouTube-Serien – Karte
 * Wird von der Integration ausgeliefert und auf allen Dashboards geladen: type: custom:pebs-youtube-serien-karte
 * Einstieg ist die Übersicht aller Abos (Suche, Sortierung, Buchstaben-Gruppen). Ein Abo zeigt oben die nächste Folge mit
 * „Weiterschauen“ am Fernseher, darunter alle Folgen; dazu Einstellungen (Schlüssel, neue Abos, Fernseher).
 * Daten über die Websocket-Befehle pebs_youtube_serien/daten (Übersicht ohne Folgen) und …/serie (ein Abo mit Folgen),
 * Änderungen über …/abonnieren, Aktionen über die Dienste.
 * Optionen: serie (Name oder Kennung, zeigt nur diese), titel.
 */
const VERSION = "1.28.1";
const DOMAIN = "pebs_youtube_serien";
const HERKUNFT = "peBs YouTube-Serien";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const zeit = (sek) => {
  const s = Math.max(0, Math.floor(Number(sek) || 0)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
};
const spanne = (sek) => {
  const m = Math.round((Number(sek) || 0) / 60), h = Math.floor(m / 60);
  return m < 1 ? "unter 1 Min." : h >= 10 ? `${zahl(Math.round(m / 60))} Std.` : h ? `${h} Std.${m % 60 ? ` ${m % 60} Min.` : ""}` : `${m} Min.`;
};
// Gesamtdauer und, wenn schon angefangen, was noch übrig ist
const dauerText = (f) => `Dauer ${zeit(f.dauer)}${f.stelle > 0 && !f.gesehen ? ` · <b class="rest">noch ${f.geschaetzt ? "ca. " : ""}${zeit(f.dauer - f.stelle)}</b>` : ""}`;
const zeitpunkt = (iso) => {
  const d = new Date(iso);
  if (!iso || isNaN(d)) return "noch nie";
  const t = vorTagen(iso), uhr = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return `${t === 0 ? "heute" : t === 1 ? "gestern" : datum(iso)}, ${uhr} Uhr`;
};
const datum = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }); };
const bild = (id) => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/mqdefault.jpg`;
const ytLink = (f, vonVorn) => `https://www.youtube.com/watch?v=${encodeURIComponent(f.id)}${f.stelle && !vonVorn ? `&t=${f.stelle}s` : ""}`;
const GERAET_HOECHSTENS = 50; // mehr Videos nimmt YouTube in einem Link nicht an
/* Mehrere Folgen nacheinander in der YouTube-App; eine einzelne geht an ihrer Stelle weiter */
const ytReihe = (folgen) => (folgen.length === 1 ? ytLink(folgen[0]) : `https://www.youtube.com/watch_videos?video_ids=${folgen.slice(0, GERAET_HOECHSTENS).map((f) => encodeURIComponent(f.id)).join(",")}`);
const zahl = (n) => (Number(n) || 0).toLocaleString("de-DE");
const ABO_SORTIERUNG = { offen: "Einzelne Videos", name: "A–Z", video: "Neuestes ungesehen", alt: "Ältestes ungesehen", neu: "Hinzugefügt" };
// Diese Sortierungen richten sich nach einer noch nicht gesehenen Folge und zeigen sie auch in der Zeile
const SORT_FOLGE = { video: "offen_neu", alt: "offen_alt" };
const FILTER = { offen: "Offen", alle: "Alle", gesehen: "Gesehen" };
const LISTEN_SORTIERUNG = { dazu: "Zuletzt hinzugefügt", neu: "Neueste", alt: "Älteste" };
const PL_SORTIERUNG = { name: "A–Z", anzahl: "Meiste Videos", neu: "Zuletzt angelegt" };
const PL_GRUND = { name: "gleicher Name", aehnlich: "ähnlicher Name", inhalt: "großteils dieselben Videos" };
const PL_SICHT = { private: "privat", unlisted: "nicht gelistet", public: "öffentlich" };
// Wohin „Alle Abos“ in der Liste zurückführt
const ORT = { tv: "Fernseher", geraet: "Dieses Gerät" };
const RUECKSPRUNG = { herkunft: "Wo ich die Liste verlassen habe", zuletzt: "Zum zuletzt angesehenen Abo" };
// Sonderzeichen am Anfang zählen beim Sortieren nicht: „{ungeskriptet}“ steht unter U
const sortierName = (s) => norm(s.name || s.link).replace(/^[^\p{L}\p{N}]+/u, "");
const buchstabe = (s) => { const z = sortierName(s)[0] || "#"; return /\p{L}/u.test(z) ? z.toUpperCase() : "0–9"; };
const vorTagen = (iso) => { const d = new Date(iso); return isNaN(d) ? Infinity : Math.round((new Date().setHours(0, 0, 0, 0) - d.setHours(0, 0, 0, 0)) / 86400000); };
const zeitraum = (iso) => { const t = vorTagen(iso); return t <= 0 ? "Heute" : t === 1 ? "Gestern" : t < 7 ? "Letzte 7 Tage" : t < 30 ? "Letzte 30 Tage" : t === Infinity ? "Ohne Video" : "Älter"; };
// Jedes Wort muss vorkommen, die Reihenfolge ist egal
const enthaelt = (text, worte) => { const t = norm(text); return worte.every((w) => t.includes(w)); };
const REIHENFOLGE = { datum: "Älteste zuerst", datum_neu: "Neueste zuerst", playlist: "Wie in der Playlist", playlist_rueckwaerts: "Playlist rückwärts" };
// Kanäle haben nur die Reihenfolge nach Datum, Playlists auch ihre eigene
const reihenfolgen = (s) => Object.entries(REIHENFOLGE).filter(([id]) => s.art !== "kanal" || id.startsWith("datum"));

// ------------------------------------------------------------------ Position halten (gleich in allen peBs-Karten)
// Was man antippt, bleibt beim Neuzeichnen der Karte genau an seiner Stelle auf dem Bildschirm – auch wenn sie kurz
// nachlädt (solange hält die Karte ihre Höhe). Verschwindet es (z. B. ein erledigter Eintrag), rückt das Nächste an
// seine Stelle. Zeichnet die Karte ohne Tippen neu (neue Daten), bleibt stehen, was oben im Bild ist. Rollt man selbst
// (Wischen, Mausrad, Tasten), tippt man außerhalb der Karte oder ändert sich die Größe des Bildes (Tastatur auf dem
// Handy), hält der Baustein nichts mehr fest; Elemente in einem Fenster über der Seite hält er nie. Von selbst rollt
// eine Karte nie mehr ganz nach oben: PebsPosition.zeigen(el) bringt Aufgeklapptes nur so weit ins Bild, dass sein
// Anfang zu sehen ist ({ ganz: true }: das ganze Element, wenn es passt); nur Sprünge aus einer anderen Karte dürfen
// mit { oben: true } an den oberen Rand. Erkannt werden Elemente am Merkmal (data-…, id, name, for, href; sonst Tag und
// Klassen) und ihrer Nummer darunter – so übersteht der Halt das Neuzeichnen (innerHTML).
// „Weitere zeigen“ (Attribut data-pebs-weiter am Knopf, bei Umschaltern nur im zugeklappten Zustand): gehalten wird,
// was über dem Knopf steht, nicht der Knopf oder das Nächste – neue Zeilen wachsen nach unten, die Ansicht bleibt stehen.
// Einbinden: PebsPosition.anbinden(this.shadowRoot) direkt nach attachShadow; mehrfaches Anbinden schadet nicht.
class PebsPosition {
  static anbinden(wurzel) {
    if (!wurzel || typeof MutationObserver === "undefined" || typeof wurzel.addEventListener !== "function") return null;
    let p = PebsPosition.gebunden.get(wurzel);
    if (!p) {
      try {
        p = new PebsPosition(wurzel);
      } catch (_e) {
        return null; // Tests ohne echtes DOM: ohne Halt
      }
      PebsPosition.gebunden.set(wurzel, p);
    }
    return p;
  }

  // Element ins Bild bringen, ohne zu springen: nur wenn sein Anfang nicht zu sehen ist, und nur so weit wie nötig.
  static zeigen(el, { oben = false, ganz = false, glatt = true } = {}) {
    if (!el?.isConnected || typeof el.getBoundingClientRect !== "function") return;
    for (const w of [el.shadowRoot, el.getRootNode?.()]) {
      const p = w && PebsPosition.gebunden.get(w);
      if (!p) continue;
      p.loslassen(); // die Karte will selbst dorthin – nichts mehr festhalten …
      p.frei = Date.now() + 1200; // … auch nicht beim gleich folgenden Neuzeichnen
    }
    const r = el.getBoundingClientRect();
    if (!r.height && !r.width) return;
    const kopf = PebsPosition.kopf(el);
    const hoehe = window.innerHeight || document.documentElement.clientHeight || 0;
    let dy = 0;
    if (oben || r.top < kopf) dy = r.top - kopf - 8;
    else {
      // so viel vom Anfang soll zu sehen sein: ein Drittel des Bildes – mit ganz das ganze Element, wenn es passt
      const passt = ganz && r.height <= hoehe - kopf - 16;
      const anfang = passt ? r.height : Math.min(r.height, Math.max(80, (hoehe - kopf) * 0.33));
      if (r.top + anfang > hoehe) dy = Math.min(r.top + anfang - hoehe + 8, r.top - kopf - 8);
    }
    if (Math.abs(dy) >= 1) PebsPosition.rollen(el, dy, glatt);
  }

  // Unterkante der Kopfleiste von Home Assistant (Titel und Tabs) – darunter beginnt das Sichtbare
  static kopf(start) {
    let n = start;
    for (let i = 0; i < 40 && n; i += 1) {
      const host = n.getRootNode?.()?.host;
      if (!host) break;
      if (host.localName === "hui-root") {
        const r = host.shadowRoot?.querySelector(".header")?.getBoundingClientRect();
        if (r) return r.height > 0 ? Math.max(0, r.bottom) : 0;
        break;
      }
      n = host;
    }
    try {
      const h = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-height"));
      return Number.isFinite(h) && h > 0 ? h : 56;
    } catch (_e) {
      return 56;
    }
  }

  // Der Bereich, in dem die Karte rollt (in Home Assistant meist die ganze Seite)
  static rollbar(start) {
    for (let n = start; n;) {
      n = n.assignedSlot || n.parentElement || n.parentNode?.host || null;
      if (!n || n === document.body || n === document.documentElement) break;
      let oy = "";
      try {
        oy = getComputedStyle(n).overflowY;
      } catch (_e) {
        oy = "";
      }
      if (["auto", "scroll", "overlay"].includes(oy) && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return document.scrollingElement || document.documentElement;
  }

  // Rollen; gibt den Bereich zurück und wie weit er sich (sofort) bewegt hat
  static rollen(start, dy, glatt = false) {
    const s = PebsPosition.rollbar(start);
    const vorher = s.scrollTop;
    let ruhig = false;
    try {
      ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (_e) {
      ruhig = false;
    }
    try {
      s.scrollBy({ top: dy, behavior: glatt && !ruhig ? "smooth" : "instant" });
    } catch (_e) {
      s.scrollTop += dy;
    }
    return { s, bewegt: s.scrollTop - vorher };
  }

  // Merkmal eines Elements, das das Neuzeichnen übersteht (leer: keins)
  static merkmal(el) {
    if (!el || el.nodeType !== 1 || !el.attributes) return "";
    const teile = [];
    for (const a of el.attributes) {
      const stark = (a.name.startsWith("data-") && !a.name.startsWith("data-pebs")) ||
        ["id", "name", "for", "href"].includes(a.name);
      if (stark && a.value.length <= 300) teile.push(`[${a.name}="${window.CSS.escape(a.value)}"]`);
    }
    if (teile.length) return el.localName + teile.join("");
    const klassen = [...(el.classList || [])].filter((k) => !/^(auf|zu|offen|aktiv|an|aus|busy|laeuft|neu|gewaehlt|markiert)$/.test(k));
    return klassen.length ? el.localName + klassen.map((k) => `.${window.CSS.escape(k)}`).join("") : "";
  }

  static global() {
    if (PebsPosition.angemeldet) return;
    PebsPosition.angemeldet = true;
    const nutzer = () => {
      const t = Date.now();
      for (const p of PebsPosition.alle) {
        if (!p.wurzel.host?.isConnected) PebsPosition.alle.delete(p); // kommt beim nächsten Tippen wieder dazu
        p.bewegt = t;
        p.loslassen();
      }
    };
    let startY = null;
    window.addEventListener("wheel", nutzer, { passive: true, capture: true });
    window.addEventListener("touchstart", (ev) => { startY = ev.touches?.[0]?.clientY ?? null; }, { passive: true, capture: true });
    window.addEventListener("touchmove", (ev) => {
      const y = ev.touches?.[0]?.clientY;
      if (startY === null || y === undefined || Math.abs(y - startY) > 10) nutzer(); // kleines Zittern beim Tippen zählt nicht
    }, { passive: true, capture: true });
    window.addEventListener("keydown", (ev) => {
      const t = ev.composedPath?.()[0];
      if (t && (t.isContentEditable || ["input", "textarea", "select"].includes(t.localName))) return;
      if (["PageDown", "PageUp", "ArrowDown", "ArrowUp", "Home", "End", " "].includes(ev.key)) nutzer();
    }, true);
    // Ein Tipp außerhalb einer Karte (auch auf die Bildlaufleiste) beendet ihren Halt
    window.addEventListener("pointerdown", (ev) => {
      const pfad = ev.composedPath?.() || [];
      for (const p of PebsPosition.alle) if (!pfad.includes(p.wurzel)) p.loslassen();
    }, { passive: true, capture: true });
    // Tastatur auf dem Handy, Drehen, anderes Fenster: das Bild ändert sich – der Browser rollt dann selbst
    window.addEventListener("resize", nutzer, { passive: true });
    window.visualViewport?.addEventListener("resize", nutzer, { passive: true });
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    this.halt = null; // nach dem Tippen: { kette, seit, ende, max, hoehe }
    this.oben = null; // ohne Tippen: was oben im Bild ist
    this.bewegt = 0;
    this.gerollt = 0;
    this.min = null;
    this.box = null;
    this.uhr = null;
    this.bild = 0;
    this.frei = 0; // bis dahin hält der Baustein nichts fest (die Karte rollt selbst, zeigen)
    const merken = (ev) => this.tippen(ev);
    wurzel.addEventListener("pointerdown", merken, true);
    wurzel.addEventListener("click", merken, true);
    wurzel.addEventListener("change", merken, true);
    wurzel.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") merken(ev); }, true);
    PebsPosition.global();
    this.zeichnenAbfangen();
    this.beob = new MutationObserver(() => this.neu());
    this.beob.observe(wurzel, { childList: true, subtree: true });
  }

  // Zeichnet die Karte alles neu (wurzel.innerHTML = …), ist die neue ha-card einen Moment lang leer. Der Browser
  // rollte dann ganz nach oben. Deshalb vorher die Höhe festhalten; neu() gibt sie wieder frei.
  zeichnenAbfangen() {
    const art = typeof ShadowRoot === "undefined" ? null : Object.getOwnPropertyDescriptor(ShadowRoot.prototype, "innerHTML")
      || Object.getOwnPropertyDescriptor(window.Element?.prototype || {}, "innerHTML");
    if (!art?.set || !(this.wurzel instanceof ShadowRoot)) return;
    const p = this;
    Object.defineProperty(this.wurzel, "innerHTML", {
      configurable: true,
      get() { return art.get.call(this); },
      set(html) {
        const host = this.host;
        if (!p.min && host?.isConnected && host.style) {
          const h = host.getBoundingClientRect().height;
          if (h && PebsPosition.rollbar(host).scrollTop >= 1) {
            p.min = { alt: host.style.minHeight };
            host.style.minHeight = `${Math.round(h)}px`;
          }
        }
        art.set.call(this, html);
      },
    });
  }

  // Die neue ha-card, solange sie ihren Inhalt noch nicht zeigt (Lit zeichnet erst im nächsten Schritt)
  unfertig() {
    const k = this.wurzel.querySelector("ha-card");
    return k?.shadowRoot && !k.shadowRoot.querySelector("slot") ? k : null;
  }

  tippen(ev) {
    const jetzt = Date.now();
    if (ev.type !== "pointerdown" && this.halt && jetzt - this.halt.seit < 800) return; // schon gemerkt
    const host = this.wurzel.host;
    if (!host?.isConnected) return;
    const pfad = ev.composedPath?.() || [];
    const ziel = pfad.find((n) => n?.nodeType === 1 && n.getRootNode?.() === this.wurzel);
    const kette = [];
    for (let el = ziel; el && kette.length < 8; el = el.parentElement) {
      const k = this.eintrag(el);
      if (k) kette.push(k);
    }
    // Eindeutige Merkmale (data-…, id) zuerst: Klassen allein treffen nach dem Aufklappen leicht die nächste Zeile
    kette.sort((a, b) => b.sel.includes("[") - a.sel.includes("["));
    const oben = this.obenFinden();
    if (oben) kette.push(oben); // zur Not: was oben im Bild ist
    const weiter = pfad.find((n) => n?.nodeType === 1 && n.hasAttribute?.("data-pebs-weiter"));
    const fest = weiter ? this.darueber(weiter) : null;
    if (fest) kette.splice(0, kette.length, fest);
    if (!kette.length) return;
    PebsPosition.alle.add(this);
    this.anschliessen();
    this.mindestEnde();
    this.halt = { kette, seit: jetzt, ende: jetzt + PebsPosition.FENSTER, max: jetzt + PebsPosition.MAX,
      hoehe: host.getBoundingClientRect().height || 0 };
    this.wecker();
  }

  // Was über einem Knopf „Weitere zeigen“ steht (am Knopf hochsteigen, bis davor etwas mit Merkmal kommt)
  darueber(knopf) {
    for (let n = knopf; n && n.getRootNode?.() === this.wurzel; n = n.parentElement) {
      const oben = n.getBoundingClientRect().top;
      for (let v = n.previousElementSibling; v; v = v.previousElementSibling) {
        const k = v.getBoundingClientRect().bottom <= oben + 1 ? this.eintrag(v) : null;
        if (k) return { ...k, danach: null, davor: null };
      }
    }
    return null;
  }

  eintrag(el) {
    const sel = PebsPosition.merkmal(el);
    if (!sel) return null;
    const r = el.getBoundingClientRect();
    if (!r.height && !r.width) return null;
    return { sel, nr: this.nummer(el, sel), top: r.top, danach: this.nachbar(el, "nextElementSibling"),
      davor: this.nachbar(el, "previousElementSibling") };
  }

  nachbar(el, richtung) {
    let n = el[richtung];
    for (let i = 0; n && i < 6; i += 1, n = n[richtung]) {
      const sel = PebsPosition.merkmal(n);
      const r = n.getBoundingClientRect();
      if (sel && (r.height || r.width)) return { sel, nr: this.nummer(n, sel), top: r.top };
    }
    return null;
  }

  nummer(el, sel) {
    try {
      return Math.max(0, [...this.wurzel.querySelectorAll(sel)].indexOf(el));
    } catch (_e) {
      return 0;
    }
  }

  finden(sel, nr) {
    try {
      return this.wurzel.querySelectorAll(sel)[nr] || null;
    } catch (_e) {
      return null;
    }
  }

  // Nach dem Neuzeichnen (MutationObserver – noch vor dem nächsten Bild)
  neu(versuch = 0) {
    const jetzt = Date.now();
    if (this.halt && jetzt > this.halt.ende) this.loslassen(false);
    const host = this.wurzel.host;
    if (!host?.isConnected) {
      this.mindestEnde();
      return;
    }
    const karte = versuch < 5 ? this.unfertig() : null;
    if (karte) { // erst messen, wenn die ha-card fertig ist – noch vor dem nächsten Bild, notfalls im nächsten
      const weiter = () => this.neu(versuch + 1);
      if (versuch < 4) Promise.resolve(karte.updateComplete).then(weiter, weiter);
      else requestAnimationFrame(weiter);
      return;
    }
    PebsPosition.alle.add(this);
    this.anschliessen(); // ab jetzt merkt sich der Baustein beim Rollen, was oben im Bild ist
    if (jetzt < this.frei) {
      // die Karte rollt gerade selbst (zeigen) – nichts festhalten
    } else if (this.halt) {
      this.halt.ende = Math.min(this.halt.max, Math.max(this.halt.ende, jetzt + PebsPosition.NACHLAUF));
      this.mindestHalten(); // erst die Höhe halten, dann messen – sonst rollt der Browser schon nach oben
      if (this.halten(this.halt.kette, true)) this.mindestEnde();
      this.wecker();
    } else if (this.oben && jetzt - this.bewegt > 400 && jetzt - this.gerollt > 200) {
      this.halten([this.oben], false); // nicht, während die Seite noch rollt (Schwung nach dem Wischen)
    }
    if (!this.halt) this.mindestEnde();
    this.oben = this.obenFinden();
  }

  halten(kette, tipp) {
    for (const k of kette) {
      let el = this.finden(k.sel, k.nr);
      let soll = k.top;
      if (!el && k.danach) el = this.finden(k.danach.sel, k.danach.nr); // das Nächste rückt an die Stelle
      if (!el && k.davor) {
        el = this.finden(k.davor.sel, k.davor.nr);
        soll = k.davor.top;
      }
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (!r.height && !r.width) continue;
      const dy = r.top - soll;
      if (Math.abs(dy) < 1) return true;
      const { s, bewegt } = PebsPosition.rollen(this.wurzel.host, dy, false);
      if (Math.abs(bewegt) >= 1 && Math.abs(el.getBoundingClientRect().top - r.top) < 0.5) {
        // bleibt beim Rollen stehen (z. B. in einem Fenster über der Seite): zurück, das Nächste versuchen
        try {
          s.scrollBy({ top: -bewegt, behavior: "instant" });
        } catch (_e) {
          s.scrollTop -= bewegt;
        }
        continue;
      }
      return true;
    }
    return !tipp;
  }

  // Was oben im Bild ist (nur wenn die Karte oben aus dem Bild ragt)
  obenFinden() {
    const host = this.wurzel.host;
    if (!host?.isConnected || typeof this.wurzel.elementFromPoint !== "function") return null;
    const kopf = PebsPosition.kopf(host);
    const h = host.getBoundingClientRect();
    if (h.top >= kopf || h.bottom <= kopf + 20) return null;
    const x = Math.min(Math.max(h.left + h.width / 2, 1), (window.innerWidth || 1) - 1);
    let el = this.wurzel.elementFromPoint(x, kopf + 12);
    for (; el && el.getRootNode?.() === this.wurzel; el = el.parentElement) {
      const k = this.eintrag(el);
      if (k) return k;
    }
    return null;
  }

  anschliessen() {
    const s = PebsPosition.rollbar(this.wurzel.host);
    if (s === this.box) return;
    const auf = s === document.scrollingElement || s === document.documentElement ? window : s;
    if (this.box) (this.box === document.scrollingElement || this.box === document.documentElement ? window : this.box)
      .removeEventListener("scroll", this.beimRollen);
    this.beimRollen = this.beimRollen || (() => {
      this.gerollt = Date.now();
      if (this.bild) return;
      this.bild = requestAnimationFrame(() => {
        this.bild = 0;
        if (!this.halt) this.oben = this.obenFinden();
      });
    });
    auf.addEventListener("scroll", this.beimRollen, { passive: true });
    this.box = s;
  }

  mindestHalten() {
    const host = this.wurzel.host;
    if (this.min || !host?.style || !this.halt?.hoehe) return;
    this.min = { alt: host.style.minHeight };
    host.style.minHeight = `${Math.round(this.halt.hoehe)}px`;
  }

  mindestEnde() {
    const host = this.wurzel.host;
    if (!this.min) return;
    if (host?.style) host.style.minHeight = this.min.alt;
    this.min = null;
  }

  wecker() {
    clearTimeout(this.uhr);
    const h = this.halt;
    if (!h) return;
    this.uhr = setTimeout(() => {
      if (this.halt === h && Date.now() >= h.ende) this.loslassen();
      else if (this.halt === h) this.wecker();
    }, Math.max(50, h.ende - Date.now() + 20));
  }

  loslassen(freigeben = true) {
    this.halt = null;
    clearTimeout(this.uhr);
    if (freigeben) this.mindestEnde();
  }
}
PebsPosition.gebunden = new WeakMap();
PebsPosition.alle = new Set();
PebsPosition.angemeldet = false;
PebsPosition.FENSTER = 2500; // so lange nach dem Tippen hält der Baustein fest …
PebsPosition.NACHLAUF = 1500; // … und nach jedem Neuzeichnen noch so lange (die Antwort des Diensts kommt später) …
PebsPosition.MAX = 10000; // … höchstens aber so lange

// ------------------------------------------------------------------ Rückmeldung beim Speichern (gleich in allen peBs-Karten)
// Der gedrückte Knopf blinkt „Wird gespeichert …“, danach steht dort „✓ Gespeichert“ oder „✗ Nicht gespeichert“ mit dem
// Grund darunter. Der Zustand hängt am Merkmal des Knopfs (Aktion, Formular, Kennung, Beschriftung) und übersteht so
// das Neuzeichnen der Karte. arbeit() meldet: false = nicht gespeichert, Text = nicht gespeichert mit Grund,
// Fehler werfen = nicht gespeichert mit Fehlertext, null = abgebrochen bzw. Rückfrage (keine Anzeige),
// alles andere = gespeichert.
class PebsSpeichern {
  constructor(wurzel) {
    this.wurzel = wurzel;
    this.stand = null;
    this.geaendert = new Set();
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsSpeichern.STIL);
      wurzel.adoptedStyleSheets = [...wurzel.adoptedStyleSheets, blatt];
    } catch (e) {
      /* ohne eigenen Stil: nur der Text am Knopf wechselt */
    }
    this.beobachter = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => this.anwenden());
  }

  static merkmal(knopf) {
    const attr = (el) => [...el.attributes]
      .filter((a) => /^(data-|id$|name$|value$|type$)/.test(a.name))
      .map((a) => `${a.name}=${a.value}`).join(",");
    const teile = [`${knopf.tagName}[${attr(knopf)}]`];
    const form = knopf.closest("form");
    if (form) {
      teile.push(`form[${attr(form)}]`);
      form.querySelectorAll('input[type="hidden"]').forEach((i) => teile.push(`${i.name}=${i.value}`));
    }
    for (let el = knopf.parentElement; el; el = el.parentElement) {
      const d = el.dataset || {};
      if (el !== form && (d.id || d.key || d.uid)) {
        teile.push(`${el.tagName}[${d.id || ""},${d.key || ""},${d.uid || ""}]`);
        break;
      }
    }
    teile.push(knopf._pebsSp ? knopf._pebsSp.text : (knopf.textContent || "").trim());
    return teile.join("|");
  }

  // arbeit ausführen und den Stand am Knopf zeigen; texte: {laeuft, ok, fehler} ersetzt die Standardtexte
  async speichern(knopf, arbeit, texte = {}) {
    if (!knopf || !knopf.isConnected) return arbeit();
    const merkmal = PebsSpeichern.merkmal(knopf);
    if (this.stand && this.stand.merkmal === merkmal && this.stand.phase === "laeuft") return undefined; // läuft schon
    this.beenden();
    const s = {
      merkmal, phase: "laeuft", grund: "",
      texte: { laeuft: "Wird gespeichert …", ok: "✓ Gespeichert", fehler: "✗ Nicht gespeichert", ...texte },
    };
    this.stand = s;
    this.anwenden();
    const beginn = Date.now();
    let ergebnis;
    let grund = "";
    try {
      ergebnis = await arbeit();
    } catch (e) {
      ergebnis = false;
      grund = String(e?.message || e || "");
    }
    if (ergebnis === null && !grund) {
      if (this.stand === s) this.beenden();
      return null;
    }
    if (typeof ergebnis === "string") grund = ergebnis;
    const ok = ergebnis !== false && typeof ergebnis !== "string" && !grund;
    const rest = 450 - (Date.now() - beginn); // „Wird gespeichert …“ kurz sichtbar lassen
    if (rest > 0) await new Promise((fertig) => setTimeout(fertig, rest));
    if (this.stand !== s) return ergebnis;
    s.phase = ok ? "ok" : "fehler";
    s.grund = ok ? "" : grund;
    this.anwenden();
    clearTimeout(this.uhr);
    this.uhr = setTimeout(() => {
      if (this.stand === s) this.beenden();
    }, ok ? 2500 : 6000);
    return ergebnis;
  }

  anwenden() {
    const s = this.stand;
    if (!s || !this.wurzel) return;
    this.beobachter?.disconnect();
    try {
      for (const k of this.wurzel.querySelectorAll("button")) {
        const merk = k._pebsSp ? k._pebsSp.merkmal : PebsSpeichern.merkmal(k);
        if (merk === s.merkmal) this.zeigen(k, s);
      }
    } finally {
      this.beobachter?.observe(this.wurzel, { childList: true, subtree: true });
    }
  }

  zeigen(k, s) {
    if (!k._pebsSp) {
      k._pebsSp = { merkmal: s.merkmal, html: k.innerHTML, text: (k.textContent || "").trim(), phase: "" };
      this.geaendert.add(k);
    }
    if (k._pebsSp.phase === s.phase) return;
    k._pebsSp.phase = s.phase;
    k.classList.remove("pebs-sp-laeuft", "pebs-sp-ok", "pebs-sp-fehler");
    k.classList.add(`pebs-sp-${s.phase}`);
    k.textContent = s.texte[s.phase];
    if (s.phase === "laeuft") k.setAttribute("aria-busy", "true");
    else k.removeAttribute("aria-busy");
    // Liegt der Knopf nach dem Neuzeichnen in einem zugeklappten Bereich, steht der Stand an dessen Überschrift
    let zu = null;
    for (let el = k.parentElement; el && el !== this.wurzel; el = el.parentElement) {
      if (el.tagName === "DETAILS" && !el.open) zu = el;
    }
    const ueberschrift = zu && zu.querySelector(":scope > summary");
    k._pebsSpMarke?.remove();
    k._pebsSpMarke = null;
    if (ueberschrift) {
      const m = document.createElement("span");
      m.className = `pebs-sp-marke pebs-sp-${s.phase}`;
      m.textContent = s.texte[s.phase];
      ueberschrift.appendChild(m);
      k._pebsSpMarke = m;
    }
    k._pebsSpGrund?.remove();
    if (s.phase === "fehler" && s.grund) {
      const g = document.createElement("span");
      g.className = "pebs-sp-grund";
      g.setAttribute("role", "alert");
      g.textContent = s.grund;
      if (k.parentElement) k.parentElement.appendChild(g); // unter die Knopfreihe, nicht zwischen die Knöpfe
      else k.insertAdjacentElement("afterend", g);
      k._pebsSpGrund = g;
    }
  }

  beenden() {
    clearTimeout(this.uhr);
    this.stand = null;
    this.beobachter?.disconnect();
    for (const k of this.geaendert) {
      k._pebsSpGrund?.remove();
      k._pebsSpMarke?.remove();
      if (k.isConnected && k._pebsSp) {
        k.innerHTML = k._pebsSp.html;
        k.classList.remove("pebs-sp-laeuft", "pebs-sp-ok", "pebs-sp-fehler");
        k.removeAttribute("aria-busy");
      }
      delete k._pebsSp;
      delete k._pebsSpGrund;
      delete k._pebsSpMarke;
    }
    this.geaendert.clear();
  }
}
PebsSpeichern.STIL = `
  .pebs-sp-laeuft { pointer-events:none; cursor:progress; animation:pebs-sp-blinken .9s ease-in-out infinite; }
  .pebs-sp-ok { background:var(--success-color, #43a047) !important; border-color:var(--success-color, #43a047) !important; color:#fff !important; }
  .pebs-sp-fehler { background:var(--error-color, #db4437) !important; border-color:var(--error-color, #db4437) !important; color:#fff !important; }
  .pebs-sp-marke { display:inline-block; margin-left:8px; padding:1px 8px; border-radius:10px; font-size:.78rem; font-weight:600; vertical-align:middle; }
  .pebs-sp-grund { display:block; flex-basis:100%; margin-top:4px; color:var(--error-color, #db4437); font-size:.8rem; line-height:1.3; }
  @keyframes pebs-sp-blinken { 50% { opacity:.35; } }
  @media (prefers-reduced-motion: reduce) { .pebs-sp-laeuft { animation:none; opacity:.6; } }
`;

// ------------------------------------------------------------------ Animierter Aktualisieren-Knopf (gleich in allen peBs-Karten)
// Knöpfe, die Daten neu holen, tragen data-pebs-ak. Gedrückt dreht sich das ⟳, ein Lichtstreifen läuft über den Knopf und
// dort steht „Wird aktualisiert …“; danach steht kurz „Aktualisiert“ mit ✓ (grün) oder „Nicht aktualisiert“ (rot, Grund
// darunter). Läuft eine Aktualisierung im Hintergrund (Zeitplan, anderes Gerät), setzt die Karte data-pebs-ak="laeuft" –
// dann dreht sich der Knopf ebenso (ohne ✓ am Ende). Der Zustand hängt am Merkmal des Knopfs (Aktion,
// Kennung, Beschriftung) und übersteht das Neuzeichnen der Karte; die Drehung läuft dabei ohne Sprung weiter. Eigene
// Texte: data-pebs-ak-text="Wird eingelesen …|Eingelesen|Nicht eingelesen" am Knopf oder optionen beim Drücken.
// Einbinden: PebsAktualisieren.anbinden(shadowRoot) – auch für Fenster mit eigener Wurzel; mehrfaches Anbinden schadet nicht.
// Drücken: PebsAktualisieren.anbinden(wurzel).aktualisieren(knopf, arbeit, optionen). arbeit() meldet: false = nicht
// aktualisiert, Text = nicht aktualisiert mit Grund, Fehler werfen = nicht aktualisiert mit Fehlertext, null = abgebrochen
// (keine Anzeige), alles andere = aktualisiert. optionen: { laeuft, ok, fehler } ersetzt die Texte; warten (ms, Standard
// 15 s): so lange weiterdrehen, wie die Karte den Knopf danach noch als laufend zeigt.
class PebsAktualisieren {
  static anbinden(wurzel) {
    if (!wurzel) return null;
    let a = PebsAktualisieren.gebunden.get(wurzel);
    if (!a) {
      a = new PebsAktualisieren(wurzel);
      PebsAktualisieren.gebunden.set(wurzel, a);
    }
    return a;
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    this.staende = new Map(); // Merkmal → { phase, beginn, texte, grund }
    this.extern = new Map(); // Merkmal → Beginn einer Aktualisierung, die die Karte als laufend zeigt
    this.geaendert = new Set();
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsAktualisieren.STIL);
      wurzel.adoptedStyleSheets = [...wurzel.adoptedStyleSheets, blatt];
    } catch (e) {
      /* ohne eigenen Stil: nur Symbol und Text wechseln */
    }
    this.beobachter = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => this.anwenden());
    this.anwenden();
  }

  static merkmal(knopf) {
    if (knopf._pebsAk) return knopf._pebsAk.merkmal;
    const attr = (el) => [...el.attributes]
      .filter((a) => /^(data-|id$|name$|value$|type$)/.test(a.name) && !a.name.startsWith("data-pebs-"))
      .map((a) => `${a.name}=${a.value}`).join(",");
    const teile = [`${knopf.tagName}[${attr(knopf)}]`];
    for (let el = knopf.parentElement; el; el = el.parentElement) {
      const d = el.dataset || {};
      if (d.id || d.key || d.uid) {
        teile.push(`${el.tagName}[${d.id || ""},${d.key || ""},${d.uid || ""}]`);
        break;
      }
    }
    teile.push((knopf.textContent || "").trim());
    return teile.join("|");
  }

  static texte(knopf, s) {
    const [laeuft, ok, fehler] = String(knopf.getAttribute("data-pebs-ak-text") || "").split("|");
    const eigen = Object.fromEntries(Object.entries({ laeuft, ok, fehler }).filter(([, t]) => t));
    return { ...PebsAktualisieren.TEXTE, ...eigen, ...(s ? s.texte : {}) };
  }

  // Zeigt die Karte den Knopf (nach dem Neuzeichnen) als laufend?
  laeuftExtern(merkmal) {
    if (typeof this.wurzel.querySelectorAll !== "function") return false;
    return [...this.wurzel.querySelectorAll('[data-pebs-ak="laeuft"]')].some((k) => PebsAktualisieren.merkmal(k) === merkmal);
  }

  // arbeit ausführen und den Stand am Knopf zeigen
  async aktualisieren(knopf, arbeit, optionen = {}) {
    if (!knopf || !knopf.isConnected) return arbeit();
    if (!knopf.hasAttribute("data-pebs-ak")) knopf.setAttribute("data-pebs-ak", "");
    const merkmal = PebsAktualisieren.merkmal(knopf);
    const alt = this.staende.get(merkmal);
    if (alt && alt.phase === "laeuft") return undefined; // läuft schon
    clearTimeout(alt?.uhr);
    const { warten = 15000, ...texte } = optionen || {};
    const s = { merkmal, phase: "laeuft", beginn: this.extern.get(merkmal) ?? Date.now(), grund: "", texte };
    this.staende.set(merkmal, s);
    this.anwenden();
    const start = Date.now();
    let ergebnis;
    let grund = "";
    try {
      ergebnis = await arbeit();
    } catch (e) {
      ergebnis = false;
      grund = String(e?.message || e || "");
    }
    if (ergebnis === null && !grund) {
      if (this.staende.get(merkmal) === s) this.loesen(merkmal);
      return null;
    }
    if (typeof ergebnis === "string") grund = ergebnis;
    const ok = ergebnis !== false && typeof ergebnis !== "string" && !grund;
    const rest = 1000 - (Date.now() - start); // mindestens eine Umdrehung – man sieht, dass der Druck ankam
    if (rest > 0) await new Promise((fertig) => setTimeout(fertig, rest));
    // Zeigt die Karte noch „läuft“ (Arbeit im Hintergrund), weiterdrehen, bis sie fertig meldet
    const bis = Date.now() + warten;
    while (ok && this.staende.get(merkmal) === s && Date.now() < bis && this.laeuftExtern(merkmal)) {
      await new Promise((fertig) => setTimeout(fertig, 250));
    }
    if (this.staende.get(merkmal) !== s) return ergebnis;
    this.extern.delete(merkmal); // das ✓ kommt von hier, nicht noch einmal vom Ende im Hintergrund
    s.phase = ok ? "ok" : "fehler";
    s.grund = ok ? "" : grund;
    this.anwenden();
    s.uhr = setTimeout(() => {
      if (this.staende.get(merkmal) === s) this.loesen(merkmal);
    }, ok ? 2200 : 6000);
    return ergebnis;
  }

  loesen(merkmal) {
    clearTimeout(this.staende.get(merkmal)?.uhr);
    this.staende.delete(merkmal);
    this.anwenden();
  }

  anwenden() {
    if (!this.wurzel || typeof this.wurzel.querySelectorAll !== "function") return;
    this.beobachter?.disconnect();
    try {
      const jetzt = Date.now();
      const knoepfe = [...this.wurzel.querySelectorAll("[data-pebs-ak]")];
      const gesehen = new Map(); // Merkmal → läuft laut Karte
      for (const k of knoepfe) {
        const m = PebsAktualisieren.merkmal(k);
        gesehen.set(m, gesehen.get(m) || k.getAttribute("data-pebs-ak") === "laeuft");
      }
      // Lauf im Hintergrund zu Ende (oder Knopf nicht mehr zu sehen): einfach wieder normal – das ✓ gibt es nur nach dem Drücken
      for (const m of this.extern.keys()) {
        if (!gesehen.get(m)) this.extern.delete(m);
      }
      for (const [m, laeuft] of gesehen) {
        if (laeuft && !this.extern.has(m)) this.extern.set(m, this.staende.get(m)?.beginn ?? jetzt);
      }
      for (const k of this.geaendert) {
        if (!k.isConnected) {
          k._pebsAkGrund?.remove();
          this.geaendert.delete(k);
        }
      }
      for (const k of knoepfe) {
        const m = PebsAktualisieren.merkmal(k);
        const s = this.staende.get(m);
        const phase = s ? s.phase : this.extern.has(m) ? "laeuft" : "";
        this.zeigen(k, phase, s, s?.beginn ?? this.extern.get(m) ?? jetzt);
      }
    } finally {
      this.beobachter?.observe(this.wurzel, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-pebs-ak"] });
    }
  }

  zeigen(k, phase, s, beginn) {
    if (!phase) {
      if (k._pebsAk) this.zuruecksetzen(k);
      return;
    }
    const grund = phase === "fehler" && s ? s.grund : "";
    if (!k._pebsAk) {
      k._pebsAk = {
        merkmal: PebsAktualisieren.merkmal(k), html: k.innerHTML, phase: "", grund: "",
        titel: k.getAttribute("title"), aria: k.getAttribute("aria-label"),
      };
      this.geaendert.add(k);
    }
    if (k._pebsAk.phase === phase && k._pebsAk.grund === grund) return;
    if (phase === "laeuft" && k._pebsAk.phase !== "laeuft") {
      k.style.setProperty("--pebs-ak-phase", `-${(Date.now() - beginn) % 1000}ms`); // Drehung ohne Sprung fortsetzen
    }
    k._pebsAk.phase = phase;
    k._pebsAk.grund = grund;
    const texte = PebsAktualisieren.texte(k, s);
    const vorlage = document.createElement("template");
    vorlage.innerHTML = k._pebsAk.html;
    const inhalt = vorlage.content;
    const symbol = { laeuft: "mdi:refresh", ok: "mdi:check", fehler: "mdi:alert-circle-outline" }[phase];
    let ikon = inhalt.querySelector("ha-icon");
    if (!ikon) {
      ikon = document.createElement("ha-icon");
      const anderes = inhalt.querySelector("ha-svg-icon, svg");
      if (anderes) anderes.replaceWith(ikon);
      else inhalt.prepend(ikon);
    }
    ikon.setAttribute("icon", symbol);
    ikon.classList.add("pebs-ak-ikon");
    // Beschriftung: der erste Text außerhalb des Symbols bekommt den neuen Text (Leerzeichen davor und danach bleiben),
    // weitere Texte werden leer
    let beschriftet = false;
    const gang = document.createTreeWalker(inhalt, NodeFilter.SHOW_TEXT);
    for (let t = gang.nextNode(); t; t = gang.nextNode()) {
      if (ikon.contains(t) || !t.nodeValue.trim()) continue;
      const [, vor, , nach] = t.nodeValue.match(/^(\s*)([\s\S]*?)(\s*)$/);
      t.nodeValue = beschriftet ? "" : vor + texte[phase] + nach;
      beschriftet = true;
    }
    k.replaceChildren(inhalt);
    k.classList.remove("pebs-ak-laeuft", "pebs-ak-ok", "pebs-ak-fehler");
    k.classList.add(`pebs-ak-${phase}`);
    k.classList.toggle("pebs-ak-rund", !beschriftet);
    if (phase === "laeuft") k.setAttribute("aria-busy", "true");
    else k.removeAttribute("aria-busy");
    const titel = grund ? `${texte[phase]}: ${grund}` : texte[phase];
    k.setAttribute("title", titel);
    if (!beschriftet) k.setAttribute("aria-label", titel);
    k._pebsAkGrund?.remove();
    k._pebsAkGrund = null;
    if (grund && beschriftet) {
      const g = document.createElement("span");
      g.className = "pebs-ak-grund";
      g.setAttribute("role", "alert");
      g.textContent = grund;
      if (k.parentElement) k.parentElement.appendChild(g); // unter die Knopfreihe, nicht zwischen die Knöpfe
      else k.insertAdjacentElement("afterend", g);
      k._pebsAkGrund = g;
    }
  }

  zuruecksetzen(k) {
    const a = k._pebsAk;
    k._pebsAkGrund?.remove();
    k.innerHTML = a.html;
    k.classList.remove("pebs-ak-laeuft", "pebs-ak-ok", "pebs-ak-fehler", "pebs-ak-rund");
    k.removeAttribute("aria-busy");
    k.style.removeProperty("--pebs-ak-phase");
    if (a.titel === null) k.removeAttribute("title");
    else k.setAttribute("title", a.titel);
    if (a.aria === null) k.removeAttribute("aria-label");
    else k.setAttribute("aria-label", a.aria);
    delete k._pebsAk;
    delete k._pebsAkGrund;
    this.geaendert.delete(k);
  }
}
PebsAktualisieren.gebunden = new WeakMap();
PebsAktualisieren.TEXTE = { laeuft: "Wird aktualisiert …", ok: "Aktualisiert", fehler: "Nicht aktualisiert" };
PebsAktualisieren.STIL = `
  [data-pebs-ak] { transition:transform .12s ease, background-color .25s ease, border-color .25s ease, color .25s ease; }
  [data-pebs-ak]:active { transform:scale(.94); }
  [data-pebs-ak] ha-icon { display:inline-flex; transition:transform .45s ease; }
  @media (hover: hover) {
    [data-pebs-ak]:not(.pebs-ak-laeuft, .pebs-ak-ok, .pebs-ak-fehler, :disabled):hover ha-icon { transform:rotate(180deg); }
  }
  .pebs-ak-laeuft, .pebs-ak-ok, .pebs-ak-fehler { position:relative; overflow:hidden; opacity:1 !important; }
  .pebs-ak-laeuft { pointer-events:none; cursor:progress; }
  .pebs-ak-laeuft .pebs-ak-ikon { animation:pebs-ak-drehen 1s linear infinite; animation-delay:var(--pebs-ak-phase, 0ms); }
  .pebs-ak-laeuft:not(.pebs-ak-rund)::after {
    content:""; position:absolute; inset:0; border-radius:inherit; pointer-events:none;
    background:linear-gradient(105deg, transparent 30%, rgba(255,255,255,.5) 50%, transparent 70%) no-repeat;
    background:linear-gradient(105deg, transparent 30%, color-mix(in srgb, currentColor 40%, transparent) 50%, transparent 70%) no-repeat;
    background-size:250% 100%; animation:pebs-ak-streifen 1.4s ease-in-out infinite;
  }
  .pebs-ak-laeuft.pebs-ak-rund { color:var(--primary-color, #03a9f4) !important; animation:pebs-ak-puls 1.2s ease-out infinite; }
  .pebs-ak-ok { background:var(--success-color, #43a047) !important; border-color:var(--success-color, #43a047) !important; color:#fff !important; }
  .pebs-ak-fehler { background:var(--error-color, #db4437) !important; border-color:var(--error-color, #db4437) !important; color:#fff !important;
    animation:pebs-ak-wackeln .45s ease-in-out; }
  .pebs-ak-ok .pebs-ak-ikon { animation:pebs-ak-hupf .5s cubic-bezier(.3, 1.6, .5, 1) both; }
  .pebs-ak-grund { display:block; flex-basis:100%; margin-top:4px; color:var(--error-color, #db4437); font-size:.8rem; line-height:1.3; }
  @keyframes pebs-ak-drehen { to { transform:rotate(360deg); } }
  @keyframes pebs-ak-streifen { from { background-position:130% 0; } to { background-position:-30% 0; } }
  @keyframes pebs-ak-puls {
    from { box-shadow:0 0 0 0 rgba(3, 169, 244, .45); box-shadow:0 0 0 0 color-mix(in srgb, var(--primary-color, #03a9f4) 45%, transparent); }
    to { box-shadow:0 0 0 10px rgba(3, 169, 244, 0); box-shadow:0 0 0 10px color-mix(in srgb, var(--primary-color, #03a9f4) 0%, transparent); }
  }
  @keyframes pebs-ak-hupf { from { transform:scale(.2) rotate(-120deg); opacity:0; } to { transform:none; opacity:1; } }
  @keyframes pebs-ak-wackeln { 20%, 60% { transform:translateX(-3px); } 40%, 80% { transform:translateX(3px); } }
  @media (prefers-reduced-motion: reduce) {
    .pebs-ak-laeuft .pebs-ak-ikon { animation-duration:2.5s; }
    .pebs-ak-laeuft::after, .pebs-ak-laeuft.pebs-ak-rund, .pebs-ak-ok .pebs-ak-ikon, .pebs-ak-fehler { animation:none; }
  }
`;

// ------------------------------------------------------------------ Zeile „Zuletzt aktualisiert“ (gleich in allen peBs-Karten)
// Steht neben jedem Aktualisieren-Knopf: immer mit Datum und Uhrzeit, z. B. „Zuletzt aktualisiert: 27.12.2026, 17:13 Uhr“.
// zeit: ISO-Text, Millisekunden oder leer (dann „noch nie“). Reiner Text ohne HTML.
const pebsStand = (zeit) => {
  const d = new Date(typeof zeit === "string" ? zeit.trim().replace(/^(\d{4}-\d{2}-\d{2}) (?=\d)/, "$1T") : zeit || NaN);
  if (Number.isNaN(d.getTime())) return "Zuletzt aktualisiert: noch nie";
  const z = (n) => String(n).padStart(2, "0");
  return `Zuletzt aktualisiert: ${z(d.getDate())}.${z(d.getMonth() + 1)}.${d.getFullYear()}, ${z(d.getHours())}:${z(d.getMinutes())} Uhr`;
};
// ------------------------------------------------------------------ Ende „Animierter Aktualisieren-Knopf“

// ------------------------------------------------------------------ Auf- und Zuklappen (gleich in allen peBs-Karten)
// Jeder aufklappbare Bereich (<details>) zeigt rechts in seiner Überschrift einen Doppelpfeil als Markierung: nach unten =
// lässt sich aufklappen, nach oben = ist offen. Die ganze Zeile der Überschrift reagiert auf Tipp und Klick, ein Tipp auf
// eine offene Überschrift klappt den Bereich wieder zu. Ist ein Bereich offen, steht an seinem Ende die Zeile „Zuklappen“
// mit Doppelpfeil nach oben – auch sie reagiert auf ganzer Breite. Danach rollt die Überschrift wieder ins Bild, falls sie
// nach oben hinausgeschoben war. Am Aufbau der Karte ändert sich nichts: Pfeil und Zeile unten sind reine Gestaltung
// (::after), der Tipp auf die Zeile unten wird an der Wurzel abgefangen; die Karte erfährt das Zuklappen wie gewohnt über
// „toggle“. Ausnehmen: <details data-pebs-klapp="aus"> (z. B. Menüs, die nur wie ein Aufklapp-Bereich gebaut sind).
// Bereiche mit eigenem Verfahren (die Karte merkt sich selbst, was offen ist, und zeichnet neu; ab 02.01.2027): In die Zeile
// oben kommt ${PebsKlappen.kopf(offen)} – Doppelpfeil rechts, mit kopf(offen, true) steht davor „aufklappen“ bzw.
// „zuklappen“, mit kopf(offen, false, true) sitzt der Pfeil oben (der aufgeklappte Inhalt steckt in derselben Zeile). Ans
// Ende des offenen Bereichs kommt ${PebsKlappen.fuss(`data-aktion="…"`)} mit genau den data-Angaben der Zeile oben: eine
// Zeile über die ganze Breite, die dasselbe auslöst; danach rollt die Zeile oben wieder ins Bild. Ein kleiner Knopf oder Link,
// der darunter etwas aufklappt, bekommt ${PebsKlappen.kopfKlein(offen)}: kleiner Doppelpfeil hinter dem Text.
// Einbinden: PebsKlappen.anbinden(shadowRoot) – auch für Fenster mit eigener Wurzel; mehrfaches Anbinden schadet nicht.
class PebsKlappen {
  static anbinden(wurzel) {
    if (!wurzel) return null;
    let k = PebsKlappen.gebunden.get(wurzel);
    if (!k) {
      k = new PebsKlappen(wurzel);
      PebsKlappen.gebunden.set(wurzel, k);
    }
    return k;
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsKlappen.stil());
      wurzel.adoptedStyleSheets = [...(wurzel.adoptedStyleSheets || []), blatt];
    } catch (e) {
      return; // ältere Browser oder Tests ohne echtes DOM: ohne Pfeil und ohne Zeile unten
    }
    if (typeof wurzel.addEventListener !== "function") return;
    wurzel.addEventListener("click", (e) => this.klick(e));
    wurzel.addEventListener("click", (e) => this.fussKlick(e), true);
    wurzel.addEventListener("keydown", (e) => {
      if (e.defaultPrevented || (e.key !== "Enter" && e.key !== " ") || !e.target?.classList?.contains("pebs-klapp-fuss")) return;
      e.preventDefault();
      e.target.click();
    });
  }

  // Angaben für die Zeile oben eines Bereichs mit eigenem Verfahren
  static kopf(auf, wort = false, innen = false) {
    return ` data-pebs-kopf="${auf ? "auf" : "zu"}"${wort ? " data-pebs-wort" : ""}${innen ? " data-pebs-innen" : ""}`;
  }

  // kleiner Doppelpfeil hinter einem Knopf oder Link, der darunter etwas aufklappt
  static kopfKlein(auf) {
    return ` data-pebs-auf="${auf ? "auf" : "zu"}"`;
  }

  // Zeile „Zuklappen“ unten; angaben = dieselben data-Angaben wie in der Zeile oben
  static fuss(angaben, text = "Zuklappen") {
    return `<div class="pebs-klapp-fuss" role="button" tabindex="0" ${angaben}>${text}</div>`;
  }

  // Tipp auf „Zuklappen“ unten: Die Karte klappt selbst zu (gleiche data-Angaben) – hier rollt nur die Zeile oben ins Bild
  fussKlick(e) {
    const f = e.target?.closest?.(".pebs-klapp-fuss");
    if (!f || typeof requestAnimationFrame !== "function") return;
    const daten = [...f.attributes].filter((a) => a.name.startsWith("data-") && !/^data-pebs-(kopf|auf|wort|innen|weiter)$/.test(a.name));
    if (!daten.length) return;
    const passt = (el) => daten.every((a) => el.getAttribute(a.name) === a.value);
    const wahl = daten.map((a) => `[${a.name}]`).join("");
    const zeigen = (rest) => {
      const kopf = [...this.wurzel.querySelectorAll(`[data-pebs-kopf]${wahl}, [data-pebs-auf]${wahl}`)].find(passt);
      if (kopf && (kopf.getAttribute("data-pebs-kopf") || kopf.getAttribute("data-pebs-auf")) === "zu") {
        if (typeof PebsPosition !== "undefined" && PebsPosition.zeigen) return PebsPosition.zeigen(kopf);
        const r = kopf.getBoundingClientRect();
        const hoehe = window.innerHeight || document.documentElement.clientHeight;
        if (r.top < 64 || r.top > hoehe - 40) kopf.scrollIntoView({ block: "center", behavior: "auto" });
      } else if (rest) setTimeout(() => zeigen(rest - 1), 120);
    };
    requestAnimationFrame(() => requestAnimationFrame(() => zeigen(5)));
  }

  // Ein Klick, der den Bereich selbst trifft (nicht seinen Inhalt), und zwar in der Zeile ganz unten
  klick(e) {
    const d = e.target;
    if (!d || d.localName !== "details" || !d.open || d.getAttribute("data-pebs-klapp") === "aus") return;
    if (!PebsKlappen.inZeileUnten(d, e.clientY)) return;
    e.preventDefault();
    d.open = false;
    const kopf = d.querySelector(":scope > summary") || d;
    const zeigen = () => {
      const r = kopf.getBoundingClientRect();
      const hoehe = window.innerHeight || document.documentElement.clientHeight;
      if (r.top < 64 || r.bottom > hoehe) kopf.scrollIntoView({ block: "center", behavior: "auto" });
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(zeigen);
    else zeigen();
  }

  static inZeileUnten(d, y) {
    const r = d.getBoundingClientRect();
    let hoehe = 40, rand = 0;
    try {
      const zeile = getComputedStyle(d, "::after"), eigen = getComputedStyle(d);
      const px = (v) => parseFloat(v) || 0;
      hoehe = (px(zeile.height) || 20) + px(zeile.paddingTop) + px(zeile.paddingBottom) + px(zeile.borderTopWidth);
      rand = px(eigen.paddingBottom) + px(eigen.borderBottomWidth);
    } catch (e) {
      /* dann mit den üblichen Maßen */
    }
    return y >= r.bottom - rand - hoehe - 1 && y <= r.bottom;
  }

  static pfeil(pfad) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#8a8a8a" d="${pfad}"/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }

  static stil() {
    const K = `details:not([data-pebs-klapp="aus"])`;
    const runter = PebsKlappen.pfeil("M16.59,5.59L18,7L12,13L6,7L7.41,5.59L12,10.17L16.59,5.59M16.59,11.59L18,13L12,19L6,13L7.41,11.59L12,16.17L16.59,11.59Z");
    const hoch = PebsKlappen.pfeil("M7.41,18.41L6,17L12,11L18,17L16.59,18.41L12,13.83L7.41,18.41M7.41,12.41L6,11L12,5L18,11L16.59,12.41L12,7.83L7.41,12.41Z");
    return `
      ${K} > summary { cursor: pointer; list-style: none; position: relative; box-sizing: border-box; padding-right: 30px;
        min-height: 28px; -webkit-tap-highlight-color: transparent; }
      ${K} > summary::-webkit-details-marker { display: none; }
      ${K} > summary::marker { content: ""; }
      ${K} > summary::after { content: ""; position: absolute; right: 4px; top: 50%; width: 22px; height: 22px;
        margin: -11px 0 0; padding: 0; border: 0; transform: none; background: ${runter} center / 22px 22px no-repeat; }
      ${K}[open] > summary::after { background-image: ${hoch}; }
      ${K}[open]::after { content: "Zuklappen"; display: block; box-sizing: content-box; height: 20px; line-height: 20px;
        margin: 8px 0 0; padding: 10px 30px 10px 4px; border-top: 1px solid var(--divider-color, rgba(127, 127, 127, 0.3));
        color: var(--secondary-text-color, #727272); font-size: 13px; font-weight: 400; text-align: left; cursor: pointer;
        background: ${hoch} right 4px center / 22px 22px no-repeat; -webkit-tap-highlight-color: transparent; }
      [data-pebs-kopf] { position: relative; box-sizing: border-box; cursor: pointer; padding-right: 34px !important;
        -webkit-tap-highlight-color: transparent; }
      [data-pebs-kopf][data-pebs-innen] { padding-right: 0 !important; }
      [data-pebs-kopf]::after { content: ""; position: absolute; right: 6px; top: 50%; width: 22px; height: 22px; margin: -11px 0 0;
        padding: 0; border: 0; transform: none; background: #8a8a8a; pointer-events: none;
        -webkit-mask: ${runter} center / 22px 22px no-repeat; mask: ${runter} center / 22px 22px no-repeat; }
      [data-pebs-kopf="auf"]::after { -webkit-mask-image: ${hoch}; mask-image: ${hoch}; }
      [data-pebs-kopf][data-pebs-innen]::after { top: 10px; margin: 0; }
      [data-pebs-kopf][data-pebs-wort] { padding-right: 112px !important; }
      [data-pebs-kopf][data-pebs-wort]::before { content: "aufklappen"; position: absolute; right: 31px; top: 50%; height: 20px;
        margin: -10px 0 0; line-height: 20px; font-size: 12px; font-weight: 600; color: var(--primary-color, #03a9f4);
        white-space: nowrap; pointer-events: none; }
      [data-pebs-kopf="auf"][data-pebs-wort]::before { content: "zuklappen"; }
      [data-pebs-kopf][data-pebs-wort]::after { background: var(--primary-color, #03a9f4); }
      [data-pebs-auf]::after { content: ""; display: inline-block; flex: none; width: 16px; height: 16px; margin: 0 -2px 0 4px; padding: 0;
        border: 0; vertical-align: -3px; background: currentColor; -webkit-mask: ${runter} center / 16px 16px no-repeat;
        mask: ${runter} center / 16px 16px no-repeat; }
      [data-pebs-auf="auf"]::after { -webkit-mask-image: ${hoch}; mask-image: ${hoch}; }
      :is(.kpi, .kachel)[data-pebs-auf] { position: relative; }
      :is(.kpi, .kachel)[data-pebs-auf]::after { position: absolute; top: 7px; right: 8px; margin: 0; background: #8a8a8a; }
      .pebs-klapp-fuss { display: block; box-sizing: border-box; width: 100%; margin: 8px 0 2px; padding: 8px 34px 8px 10px;
        min-height: 36px; line-height: 20px; border: 0; border-radius: 8px; font-size: 13px; font-weight: 600; text-align: left;
        color: var(--secondary-text-color, #727272); cursor: pointer; user-select: none; -webkit-user-select: none;
        background: ${hoch} right 6px center / 22px 22px no-repeat rgba(127, 127, 127, 0.14);
        -webkit-tap-highlight-color: transparent; }
      @media (max-width: 480px) {
        [data-pebs-kopf][data-pebs-wort] { padding-right: 34px !important; }
        [data-pebs-kopf][data-pebs-wort]::before { display: none; }
      }
    `;
  }
}
PebsKlappen.gebunden = new WeakMap();
// ------------------------------------------------------------------ Ende „Auf- und Zuklappen“

// ------------------------------------------------------------------ Fragezeichen und Zahnrad (gleich in allen peBs-Karten)
// Über der Karte steht rechts außen eine schmale Zeile mit zwei Zeichen: Fragezeichen = Erklärungen (grün umrandet),
// Zahnrad = Einstellungen (blau umrandet). Nur die Zeichen öffnen (nicht die Zeile, kein Pfeil nach unten); der Bereich
// geht direkt darunter auf und schiebt die Karte nach unten. Oben und unten hat er je eine Zeile in der Rahmenfarbe mit
// Pfeil nach oben, die auf ganzer Breite schließt. Die Erklärungen sind nach Abschnitten gegliedert (Balken über die
// ganze Breite): „Zu den Einstellungen“ (nur solange sie offen sind), „Zum Reiter …“ (nur der gerade offene), „Allgemein“.
// Muster: peBs FRITZ!Box-Infos 1.14.0 (Wünsche des Nutzers vom 30.12.2026); Stand des Bausteins: 30.12.2026.
//
// Einbinden (Karten, die alles neu zeichnen – shadowRoot.innerHTML = …):
//   direkt nach dem Zeichnen, vor dem Anbinden der Klicks:
//     PebsLeiste.zeichnen(this, { hilfe: () => [[titel, html], …], einst: () => html, geaendert: bool, neu: () => this._render() });
//   hilfe  – Abschnitte der Erklärungen; leere fallen weg. Fehlt hilfe, gibt es kein Fragezeichen.
//   einst  – eigene Einstellungen der Karte als HTML (wird in den blauen Bereich gesetzt). Fehlt einst, zeigt die Karte
//            das Zahnrad nur, wenn „peBs Menü-Zahlen“ Schalter für sie hat (es fragt dann pebsEinstellungenPlatz() ab).
//   einstHilfe – Erklärung zu den Einstellungen (HTML), steht bei offenen Einstellungen als erster Abschnitt.
//   geaendert – oranger Punkt am Zahnrad (nicht gespeicherte Änderungen).
//   schonen – true: Erklärungen und Einstellungen nur bei Änderung neu setzen, die Einstellungen nie, während darin
//            getippt wird (für Karten, die nur Teile neu zeichnen und ihre Klicks an der Wurzel abfangen).
//   neu    – zeichnet die Karte neu, wenn ein Bereich auf- oder zugeht. Fehlt neu (Karten, die ihr Gerüst nur einmal bauen),
//            zeichnet nur der Baustein seine Zeile und Bereiche neu.
//   In der Karte außerdem: pebsEinstellungenPlatz() { return PebsLeiste.platz(this); }
// Der Baustein hält seine Zeile und die beiden Bereiche in einem eigenen Knoten und setzt ihn nach jedem Zeichnen wieder
// an den Anfang – so überleben die Schalter von „peBs Menü-Zahlen“ das Neuzeichnen. Offen/zu merkt er sich selbst:
// PebsLeiste.offen(karte, "einst" | "hilfe") und PebsLeiste.oeffnen(karte, name, auf = true, zeichnen = true).
class PebsLeiste {
  static stand(karte) {
    return (karte._pl ||= { hilfe: false, einst: false, mz: 0, knoten: null, opt: {}, gebunden: false });
  }

  static offen(karte, name) { return !!PebsLeiste.stand(karte)[name === "hilfe" ? "hilfe" : "einst"]; }

  static oeffnen(karte, name, auf = true, zeichnen = true) {
    const p = PebsLeiste.stand(karte), n = name === "hilfe" ? "hilfe" : "einst";
    if (p[n] === !!auf) return;
    p[n] = !!auf;
    if (!zeichnen) return;
    if (typeof p.opt.neu === "function") p.opt.neu(); else PebsLeiste.zeichnen(karte, p.opt); // ohne „neu“ zeichnet nur der Baustein neu
  }

  // Für „peBs Menü-Zahlen“ (ab 2.14.0): Platz für seine Schalter, solange die Einstellungen offen sind
  static platz(karte) {
    const p = PebsLeiste.stand(karte), neu = !PebsLeiste.mzDa(p);
    p.mz = Date.now();
    if (neu && p.knoten) PebsLeiste.leiste(karte); // jetzt ist bekannt, dass es Schalter gibt: Zahnrad zeigen
    return p.einst && p.knoten ? p.knoten.querySelector("#pl-mz") : null;
  }

  static mzDa(p) { return Date.now() - p.mz < 20000; }

  static esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  static bauen(karte) {
    const p = PebsLeiste.stand(karte);
    if (p.knoten) return p.knoten;
    const k = p.knoten = document.createElement("div");
    k.id = "pl";
    const zu = (name, icon, text) => `<div id="pl-${name}" class="pl pl-${name}" hidden><button type="button" class="pl-zu" data-pl="${name}-zu" title="${text} schließen"><ha-icon icon="${icon}"></ha-icon><span>${text}</span><i class="pl-version"></i><b>▴</b></button><div id="pl-${name}-inhalt" class="pl-inhalt"></div>${name === "einst" ? `<div id="pl-mz" class="pl-inhalt pl-mz"></div>` : ""}<button type="button" class="pl-zu unten" data-pl="${name}-zu" data-unten="1" title="${text} schließen"><b>▴</b>${text} schließen</button></div>`;
    k.innerHTML = `<style>${PebsLeiste.stil()}</style><div id="pl-leiste"></div>${zu("hilfe", "mdi:help-circle-outline", "Erklärungen")}${zu("einst", "mdi:cog-outline", "Einstellungen")}`;
    return k;
  }

  static binden(karte) {
    const p = PebsLeiste.stand(karte), w = karte.shadowRoot;
    if (p.gebunden || !w || typeof w.addEventListener !== "function") return;
    p.gebunden = true;
    w.addEventListener("click", (ev) => {
      const el = (ev.composedPath?.() || []).find((x) => x?.dataset?.pl);
      if (!el || !p.knoten?.contains(el)) return;
      ev.stopPropagation();
      const a = el.dataset.pl;
      if (a === "hilfe") PebsLeiste.oeffnen(karte, "hilfe", !p.hilfe);
      else if (a === "einst") PebsLeiste.oeffnen(karte, "einst", !p.einst);
      else if (a === "hilfe-zu" || a === "einst-zu") {
        PebsLeiste.oeffnen(karte, a.startsWith("hilfe") ? "hilfe" : "einst", false);
        // unten geschlossen: die Zeile mit den Zeichen wieder ins Bild holen (nur so weit wie nötig)
        if (el.dataset.unten) {
          const z = p.knoten.querySelector("#pl-leiste");
          if (typeof PebsPosition !== "undefined" && PebsPosition.zeigen) PebsPosition.zeigen(z);
        }
      }
    }, true);
  }

  static leiste(karte) {
    const p = PebsLeiste.stand(karte), o = p.opt, ziel = p.knoten.querySelector("#pl-leiste");
    const mitHilfe = typeof o.hilfe === "function", mitEinst = typeof o.einst === "function" || PebsLeiste.mzDa(p);
    if (!mitEinst && p.einst) p.einst = false;
    const html = !mitHilfe && !mitEinst ? "" : `<div class="pl-leiste">${mitHilfe ? `<button type="button" class="pl-knopf pl-k-hilfe${p.hilfe ? " an" : ""}" data-pl="hilfe" aria-expanded="${p.hilfe}" aria-label="Erklärungen" title="Erklärungen zu dem, was gerade offen ist"><ha-icon icon="mdi:help-circle-outline"></ha-icon></button>` : ""}${mitEinst ? `<button type="button" class="pl-knopf pl-k-einst${p.einst ? " an" : ""}" data-pl="einst" aria-expanded="${p.einst}" aria-label="Einstellungen" title="Einstellungen${o.geaendert ? " – nicht gespeicherte Änderungen" : ""}"><ha-icon icon="mdi:cog-outline"></ha-icon>${o.geaendert ? `<span class="pl-punkt">•</span>` : ""}</button>` : ""}</div>`;
    if (p.leisteHtml !== html) { ziel.innerHTML = html; p.leisteHtml = html; }
  }

  static zeichnen(karte, opt = {}) {
    const w = karte.shadowRoot;
    if (!w || typeof document === "undefined" || typeof w.insertBefore !== "function") return; // Tests ohne echtes DOM: ohne Zeile
    const p = PebsLeiste.stand(karte);
    p.opt = opt;
    const k = PebsLeiste.bauen(karte);
    PebsLeiste.binden(karte);
    if (w.firstChild !== k) w.insertBefore(k, w.firstChild);
    // Versionsnummer der Karte rechts in der Kopfzeile beider Bereiche (opt.version), statt unten in den Erklärungen
    k.querySelectorAll(".pl-version").forEach((v) => { const nr = opt.version || karte.pebsVersion; const s = nr ? `Version ${nr}` : ""; if (v.textContent !== s) v.textContent = s; });
    PebsLeiste.leiste(karte);
    const teil = (titel, html) => (html ? `<div class="pl-teil"><div class="pl-titel">${titel}</div>${html}</div>` : "");
    const hilfe = k.querySelector("#pl-hilfe"), einst = k.querySelector("#pl-einst");
    // zuerst die Einstellungen: Ihre Erklärung („Zu den Einstellungen“) kann dabei erst entstehen
    einst.hidden = !p.einst;
    const eigen = p.einst && typeof opt.einst === "function" ? opt.einst() || "" : "";
    const ziel = k.querySelector("#pl-einst-inhalt");
    // schonen: Bereich nur bei Änderung neu setzen und nie, während darin getippt wird (Karten, die nur Teile neu zeichnen)
    const aktiv = w.activeElement, tippt = opt.schonen && aktiv && ziel.contains(aktiv) && /^(INPUT|TEXTAREA|SELECT)$/.test(aktiv.tagName);
    if (!(opt.schonen && (tippt || p.einstHtml === eigen))) { ziel.innerHTML = eigen; p.einstHtml = eigen; }
    ziel.hidden = !eigen;
    const hilfeAuf = p.hilfe && typeof opt.hilfe === "function";
    hilfe.hidden = !hilfeAuf;
    const hilfeHtml = hilfeAuf
      ? (p.einst && opt.einstHilfe ? teil("Zu den Einstellungen", typeof opt.einstHilfe === "function" ? opt.einstHilfe() : opt.einstHilfe) : "")
        + (opt.hilfe() || []).filter(Boolean).map(([t, h]) => teil(t, h)).join("")
      : "";
    // schonen: Aufgeklapptes bleibt offen, solange sich der Text nicht ändert
    if (!(opt.schonen && p.hilfeHtml === hilfeHtml)) { k.querySelector("#pl-hilfe-inhalt").innerHTML = hilfeHtml; p.hilfeHtml = hilfeHtml; }
  }

  static stil() {
    const grund = "var(--card-background-color, var(--ha-card-background, #fff))";
    return `
      #pl { display: block; color: var(--primary-text-color); font-size: 14px; }
      .pl-leiste { display: flex; justify-content: flex-end; align-items: center; gap: 2px; min-height: 32px; padding: 0 8px; }
      .pl-knopf { position: relative; flex: none; display: flex; align-items: center; justify-content: center; width: 40px; height: 32px; padding: 0; border: 0; border-radius: 8px; background: none; color: var(--secondary-text-color); cursor: pointer; --mdc-icon-size: 20px; }
      .pl-knopf:hover, .pl-knopf:focus-visible { color: var(--primary-color); background: color-mix(in srgb, var(--primary-color) 10%, transparent); outline: none; }
      .pl-knopf.pl-k-einst.an { color: #1976d2; } .pl-knopf.pl-k-hilfe.an { color: var(--success-color, #43a047); }
      .pl-punkt { position: absolute; top: -2px; right: 4px; font-size: 20px; line-height: 1; color: var(--accent-color, #ff9800); }
      .pl { --pl-farbe: #1976d2; --pl-grund: color-mix(in srgb, var(--primary-text-color) 7%, ${grund}); --pl-kopf: color-mix(in srgb, var(--primary-text-color) 28%, ${grund});
        margin: 0 8px 8px; border: 2px solid var(--pl-farbe); border-radius: 12px; overflow: hidden; background: var(--pl-grund); color: var(--primary-text-color); }
      .pl[hidden], .pl-inhalt[hidden] { display: none; }
      .pl-hilfe { --pl-farbe: var(--success-color, #43a047); --pl-grund: color-mix(in srgb, var(--success-color, #43a047) 9%, ${grund}); --pl-kopf: color-mix(in srgb, var(--success-color, #43a047) 46%, ${grund}); }
      .pl-zu { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 26px; margin: 0; padding: 2px 12px; border: 0; border-radius: 0; background: var(--pl-farbe); font: inherit; font-size: 13px; font-weight: 600; color: #fff; cursor: pointer; text-align: left; --mdc-icon-size: 16px; }
      .pl-zu span { flex: 1; min-width: 0; } .pl-zu .pl-version { flex: none; font-style: normal; font-weight: 400; font-size: 12px; opacity: .9; } .pl-zu b { flex: none; font-size: 13px; padding: 0 6px; }
      .pl-zu.unten { justify-content: center; font-weight: 500; } .pl-zu.unten b { padding: 0 6px 0 0; }
      .pl-inhalt { padding: 6px 12px 8px; } .pl-mz:empty { display: none; } .pl-inhalt:not([hidden]) + .pl-mz { border-top: 1px solid var(--divider-color); }
      .pl-titel { margin: 10px -12px 4px; padding: 6px 12px; background: var(--pl-kopf); font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--primary-text-color); }
      .pl-hilfe .pl-inhalt { padding-top: 0; } .pl-hilfe .pl-teil:first-child > .pl-titel { margin-top: 0; }
      .pl-einst #pl-einst-inhalt h3, .pl-einst #pl-einst-inhalt h4 { margin: 14px -12px 8px; padding: 6px 12px; background: var(--pl-kopf); font-size: 13.5px; font-weight: 700; display: flex; align-items: center; gap: 6px; }
      .pl-einst #pl-einst-inhalt > :first-child > h4:first-child, .pl-einst #pl-einst-inhalt > h4:first-child { margin-top: -6px; }
      /* Einstellungen, die die Karte bisher als eigenen Kasten (.einst) in sich zeigte: ohne dessen Rahmen */
      #pl .pl-einst .einst { border: 0; border-radius: 0; padding: 0; margin: 0; background: none; }
      /* Einstellungen, die die Karte bisher als Fenster (.dialog) zeigte: hier ohne Kasten, Schatten und feste Breite */
      #pl .pl-einst .dialog { position: static; width: auto; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; background: none; overflow: visible; transform: none; animation: none; }
      /* … oder als Kasten in der Kopfzeile (.panel.settings mit eigener Überschrift .p-title) */
      #pl .pl-einst .panel { max-width: none; margin: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; background: none; }
      #pl .pl-einst .panel > .p-title:first-child { display: none; }
      /* Erklärungen als Zeilen – gleich, wie die Karte ihre zugeklappten Erklärungen baut (details.pebs-hilfe, .hilfe, .erkl …) */
      #pl .pl-hilfe details { margin: 0; padding: 0; border: 0; border-radius: 0; background: none; box-shadow: none; }
      #pl .pl-hilfe details + details { border-top: 1px solid color-mix(in srgb, var(--pl-farbe) 18%, transparent); }
      #pl .pl-hilfe details > summary { display: flex; align-items: center; gap: 6px; margin: 0; padding: 8px 0; font-size: 14px; font-weight: 400; color: var(--primary-text-color); cursor: pointer; list-style: none; }
      #pl .pl-hilfe details > summary::-webkit-details-marker { display: none; }
      #pl .pl-hilfe details > summary ha-icon { --mdc-icon-size: 18px; flex: none; color: var(--secondary-text-color); transform: none; }
      #pl .pl-hilfe details > summary .pebs-hilfe-pfeil, #pl .pl-hilfe details > summary .pfeil, #pl .pl-hilfe details > summary ha-icon[icon^="mdi:chevron"] { display: none; }
      #pl .pl-hilfe details > :not(summary) { font-size: 13.5px; line-height: 1.45; color: var(--primary-text-color); }
      #pl .pl-hilfe details ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 5px; }
      #pl .pl-hilfe details p { margin: 6px 0 0; }
      /* Aufklappbare Zeilen hinterlegt: zugeklappt grau, aufgeklappt oben und unten in der Farbe des Bereichs (hellgrün bzw. hellblau) */
      .pl { --pl-zeile: color-mix(in srgb, var(--primary-text-color) 9%, var(--pl-grund)); --pl-zeile-offen: color-mix(in srgb, var(--pl-farbe) 26%, var(--pl-grund)); }
      #pl .pl details > summary { background-color: var(--pl-zeile); }
      #pl .pl details[open] > summary, #pl .pl details[open]::after { background-color: var(--pl-zeile-offen); }
      #pl .pl details[open]::after { border-top: 0; color: var(--primary-text-color); }
      #pl .pl-hilfe details > summary { margin: 0 -12px; padding: 4px 42px 4px 12px; min-height: 0; }
      #pl .pl-hilfe details > summary::after { right: 12px; }
      #pl .pl-hilfe details[open]::after { margin: 10px -12px 0; padding: 2px 42px 2px 12px; background-position: right 12px center; }
      #pl .pl-einst details[open]::after { padding-top: 2px; padding-bottom: 2px; }
      /* Keine feinen Trennlinien zwischen den Abschnitten der Einstellungen: Die Überschriften-Balken trennen schon */
      #pl .pl-einst #pl-einst-inhalt section { border-top: 0; border-bottom: 0; margin: 0; padding: 0; }
      /* Kein Leerraum vor den Überschriften-Balken: oben direkt unter der Kopfzeile, dazwischen nur 6 px Luft zum Inhalt davor */
      #pl .pl-einst .pl-inhalt { padding-top: 0; }
      #pl .pl-einst #pl-einst-inhalt h3, #pl .pl-einst #pl-einst-inhalt h4 { margin-top: 6px; }
      #pl .pl-einst #pl-einst-inhalt > :first-child > h3:first-child, #pl .pl-einst #pl-einst-inhalt > :first-child > h4:first-child, #pl .pl-einst #pl-einst-inhalt > h3:first-child, #pl .pl-einst #pl-einst-inhalt > h4:first-child { margin-top: 0; }
      #pl .pl-einst #pl-einst-inhalt section > :last-child { margin-bottom: 0; }
      #pl .pl-einst #pl-einst-inhalt hr { display: none; }
      #pl .pl-hilfe details > :not(summary) { margin-top: 8px; }
      @media print { #pl { display: none; } }
    `;
  }
}
// ------------------------------------------------------------------ Ende „Fragezeichen und Zahnrad“

// ------------------------------------------------------------------ ✕ zum Leeren (gleich in allen peBs-Karten)
// Jedes Eingabe- und Suchfeld (Text, Zahl, Suche, E-Mail, Telefon, Passwort, mehrzeilig) zeigt rechts ein ✕, sobald etwas
// drinsteht: in Suchfeldern immer, in den anderen Feldern, solange man darin schreibt (am Rechner auch beim Darüberfahren).
// Ein Tipp aufs ✕ leert das Feld und meldet das der Karte wie getippt: „input“ sofort, „change“ beim Verlassen des Felds –
// oder sofort, wenn das Feld nicht ausgewählt war. Ein Suchfeld, das nicht ausgewählt war, wird dabei nicht ausgewählt
// (am Handy geht keine Tastatur auf). Strg+Z direkt danach holt den Text zurück. Am Aufbau der Karte ändert sich nichts:
// Das ✕ ist ein Hintergrundbild im Feld, ein Tipp in seinen Bereich wird abgefangen. Ohne ✕ bleiben Datum und Uhrzeit,
// schreibgeschützte Felder und Felder mit data-pebs-x="aus" (z. B. mit eigenem Knopf zum Leeren).
// Einbinden: PebsLeeren.anbinden(shadowRoot) – auch für Fenster mit eigener Wurzel; mehrfaches Anbinden schadet nicht.
class PebsLeeren {
  static anbinden(wurzel) {
    if (!wurzel) return null;
    let l = PebsLeeren.gebunden.get(wurzel);
    if (!l) {
      l = new PebsLeeren(wurzel);
      PebsLeeren.gebunden.set(wurzel, l);
    }
    return l;
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    this.treffer = null;
    this.ueber = null;
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsLeeren.stil());
      wurzel.adoptedStyleSheets = [...(wurzel.adoptedStyleSheets || []), blatt];
    } catch (e) {
      return; // ältere Browser oder Tests ohne echtes DOM: ohne ✕
    }
    if (typeof wurzel.addEventListener !== "function") return;
    this.markieren(wurzel);
    if (typeof MutationObserver !== "undefined") {
      new MutationObserver((liste) => {
        for (const m of liste) for (const n of m.addedNodes) if (n.nodeType === 1) this.markieren(n);
      }).observe(wurzel, { childList: true, subtree: true });
    }
    const an = (art, f) => wurzel.addEventListener(art, f, true);
    an("pointerdown", (e) => this.runter(e));
    an("mousedown", (e) => {
      // Ohne frisches pointerdown hier prüfen: Am Handy schluckt der Griff zum Vergrößern niedriger Textfelder (unten rechts,
      // für Finger größer) die Berührung, nur mousedown und click kommen an (seit 28.12.2026).
      const t = this.treffer;
      if (!t || t.el !== e.target || Date.now() - t.zeit > 2500) this.runter(e);
      if (this.treffer && this.treffer.el === e.target) e.preventDefault(); // Fokus und Einfügemarke bleiben, wo sie sind
    });
    an("click", (e) => this.klick(e));
    an("pointerover", (e) => {
      if (e.pointerType === "mouse") this.breite(e.target);
    });
    an("pointermove", (e) => this.zeiger(e));
    an("pointerout", (e) => {
      if (e.target === this.ueber) this.zeiger(null);
    });
    an("focusin", (e) => this.breite(e.target));
    an("focusout", (e) => this.verlassen(e.target));
    an("input", (e) => {
      if (e.isTrusted && e.target) delete e.target._pebsLeerAlt; // danach selbst getippt: Strg+Z wie gewohnt
      if (e.target && e.target.localName === "textarea") this.breite(e.target); // Rollbalken kann dazukommen
    });
    an("change", (e) => {
      if (e.target) delete e.target._pebsLeerOffen;
    });
    an("keydown", (e) => this.taste(e));
  }

  static feld(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.localName === "textarea") return true;
    return el.localName === "input" && PebsLeeren.TYPEN.includes(el.type);
  }

  static suche(el) {
    if (el.type === "search" || el.getAttribute("role") === "searchbox") return true;
    const d = el.dataset ? Object.values(el.dataset) : [];
    const text = [el.name, el.getAttribute("class"), el.getAttribute("aria-label"), el.getAttribute("placeholder"), ...d].join(" ");
    return /such|search|filter/i.test(text);
  }

  // Felder kennzeichnen; ohne Platzhalter bekommen sie einen leeren, damit :placeholder-shown „leer“ anzeigt
  markieren(knoten) {
    const liste = PebsLeeren.feld(knoten) ? [knoten] : knoten.querySelectorAll ? knoten.querySelectorAll("input, textarea") : [];
    for (const el of liste) {
      if (!PebsLeeren.feld(el) || el.hasAttribute("data-pebs-x")) continue;
      const suche = PebsLeeren.suche(el);
      el.setAttribute("data-pebs-x", suche ? "suche" : "");
      if (!(el.getAttribute("placeholder") || "").trim()) el.setAttribute("placeholder", " ");
      if (suche && el.isConnected) this.breite(el);
    }
  }

  aktiv(el) {
    const a = el && el.getAttribute("data-pebs-x");
    return a !== null && a !== undefined && a !== "aus";
  }

  // Schmale Felder bekommen ein kleineres ✕; in mehrzeiligen Feldern rückt es links neben den Rollbalken
  breite(el) {
    if (!PebsLeeren.feld(el) || !this.aktiv(el)) return;
    if (el.localName === "textarea") {
      const st = getComputedStyle(el);
      const rb = el.offsetWidth - el.clientWidth - (parseFloat(st.borderLeftWidth) || 0) - (parseFloat(st.borderRightWidth) || 0);
      const neu = rb > 0 ? `${rb}px` : "";
      if (el.style.getPropertyValue("--pebs-x-rb") !== neu) {
        if (neu) el.style.setProperty("--pebs-x-rb", neu);
        else el.style.removeProperty("--pebs-x-rb");
      }
      return;
    }
    const w = el.offsetWidth;
    if (w) el.toggleAttribute("data-pebs-x-eng", w < 110);
  }

  leer(el) {
    try {
      return el.matches(":placeholder-shown");
    } catch (e) {
      return !el.value;
    }
  }

  // Ist das ✕ gerade zu sehen?
  sichtbar(el, e) {
    if (!this.aktiv(el) || el.readOnly || el.disabled || this.leer(el)) return false;
    if (el.getAttribute("data-pebs-x") === "suche" || this.wurzel.activeElement === el) return true;
    if (!e || e.pointerType !== "mouse") return false;
    try {
      return matchMedia("(any-hover: hover)").matches;
    } catch (x) {
      return true;
    }
  }

  // Liegt der Zeiger auf dem ✕? Rechts im Feld, bei mehrzeiligen Feldern oben rechts
  imX(el, e) {
    const r = el.getBoundingClientRect();
    if (!r.width) return false;
    const st = getComputedStyle(el);
    const rechts = el.localName === "textarea" // mehrzeilig: links vom Rollbalken
      ? r.left + (parseFloat(st.borderLeftWidth) || 0) + el.clientWidth
      : r.right - (parseFloat(st.borderRightWidth) || 0);
    const breite = el.hasAttribute("data-pebs-x-eng") ? 26 : 34;
    if (e.clientX < rechts - breite || e.clientX > rechts + 1) return false;
    if (el.localName === "textarea") return e.clientY <= r.top + (parseFloat(st.borderTopWidth) || 0) + 34;
    return true;
  }

  runter(e) {
    this.treffer = null;
    const el = e.target;
    if (e.button || !PebsLeeren.feld(el) || !this.sichtbar(el, e) || !this.imX(el, e)) return;
    this.treffer = { el, fokus: this.wurzel.activeElement === el, zeit: Date.now() };
  }

  klick(e) {
    const t = this.treffer;
    this.treffer = null;
    if (!t || t.el !== e.target || e.button || Date.now() - t.zeit > 2500 || !this.imX(t.el, e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.leeren(t.el, t.fokus);
  }

  leeren(el, fokus) {
    el._pebsLeerAlt = el.value;
    el.value = "";
    this.melden(el, fokus);
    if (fokus && !el.isConnected) this.wiederfinden(el); // die Karte hat das Feld neu gezeichnet: dort weiterschreiben
  }

  // input sofort; change beim Verlassen des Felds wie beim Tippen – oder sofort, wenn es nicht ausgewählt ist
  melden(el, fokus) {
    let ereignis;
    try {
      ereignis = new InputEvent("input", { bubbles: true, composed: true, inputType: "deleteContentBackward" });
    } catch (x) {
      ereignis = new Event("input", { bubbles: true, composed: true });
    }
    el.dispatchEvent(ereignis);
    if (fokus && el.isConnected && this.wurzel.activeElement === el) el._pebsLeerOffen = true;
    else el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  verlassen(el) {
    if (!el || !el._pebsLeerOffen) return;
    delete el._pebsLeerOffen;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  wiederfinden(alt) {
    const merkmal = (el) => [el.localName, el.type, el.name, el.getAttribute("class"),
      ...[...el.attributes].filter((a) => a.name.startsWith("data-") && !a.name.startsWith("data-pebs-x")).map((a) => `${a.name}=${a.value}`)].join("|");
    const m = merkmal(alt);
    const gleich = [...this.wurzel.querySelectorAll("input, textarea")].filter((el) => merkmal(el) === m);
    if (gleich.length === 1) {
      try {
        gleich[0].focus({ preventScroll: true });
      } catch (x) {
        /* nichts */
      }
    }
  }

  // Strg+Z gleich nach dem Leeren holt den Text zurück
  taste(e) {
    const el = e.target;
    if (!el || el._pebsLeerAlt === undefined || el.value !== "") return;
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || String(e.key).toLowerCase() !== "z") return;
    e.preventDefault();
    const alt = el._pebsLeerAlt;
    delete el._pebsLeerAlt;
    el.value = alt;
    const offen = el._pebsLeerOffen;
    delete el._pebsLeerOffen;
    el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    if (!offen) el.dispatchEvent(new Event("change", { bubbles: true })); // war das Leeren schon gemeldet, auch das Zurückholen
  }

  // Maus über dem ✕: Hand als Zeiger, ✕ dunkler
  zeiger(e) {
    const el = e && e.pointerType === "mouse" && PebsLeeren.feld(e.target) && this.sichtbar(e.target, e) && this.imX(e.target, e)
      ? e.target : null;
    if (el === this.ueber) return;
    if (this.ueber) this.ueber.removeAttribute("data-pebs-x-ueber");
    this.ueber = el;
    if (el) el.setAttribute("data-pebs-x-ueber", "");
  }

  static stil() {
    const bild = (deckung) => `url("data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><circle cx='12' cy='12' r='10' fill='#7a7a7a' fill-opacity='${deckung}'/>`
      + "<path d='M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6' stroke='#fff' stroke-width='2.2' stroke-linecap='round'/></svg>")}")`;
    const v = '[data-pebs-x]:not([data-pebs-x="aus"]):not(:placeholder-shown):read-write';
    const zu = (z) => [`${v}:is(:focus, [data-pebs-x="suche"])${z}`];
    const ueber = (z) => [`${v}:hover${z}`];
    const regel = (sel, inhalt) => `${sel.join(", ")} { ${inhalt} }`;
    const an = `padding-right:30px !important; background-image:${bild(0.6)} !important; background-repeat:no-repeat !important;
      background-size:18px 18px !important; background-position:right 7px center !important; background-origin:padding-box !important;`;
    const eng = "padding-right:24px !important; background-size:15px 15px !important; background-position:right 5px center !important;";
    const oben = "background-position:right calc(7px + var(--pebs-x-rb, 0px)) top 7px !important;";
    const ohneDreher = "-webkit-appearance:none; appearance:none; margin:0;";
    return `
      ${regel(zu(""), an)}
      ${regel(zu("[data-pebs-x-eng]"), eng)}
      ${regel(zu("").map((s) => `textarea${s}`), oben)}
      ${regel(zu("[data-pebs-x-eng]").map((s) => `input[type="number"]${s}::-webkit-inner-spin-button`), ohneDreher)}
      @media (any-hover: hover) {
        ${regel(ueber(""), an)}
        ${regel(ueber("[data-pebs-x-eng]"), eng)}
        ${regel(ueber("").map((s) => `textarea${s}`), oben)}
        ${regel(ueber("[data-pebs-x-eng]").map((s) => `input[type="number"]${s}::-webkit-inner-spin-button`), ohneDreher)}
        ${v}[data-pebs-x-ueber] { cursor:pointer !important; background-image:${bild(0.9)} !important; }
      }
      textarea[data-pebs-x]:not([data-pebs-x="aus"]):read-write { padding-right:30px !important; }
      input[type="search"][data-pebs-x]:not([data-pebs-x="aus"])::-webkit-search-cancel-button { -webkit-appearance:none; appearance:none; display:none; }
    `;
  }
}
PebsLeeren.TYPEN = ["text", "search", "number", "email", "url", "tel", "password"];
PebsLeeren.gebunden = new WeakMap();
// ------------------------------------------------------------------ Ende „✕ zum Leeren“

// ------------------------------------------------------------------ Markieren und kopieren (gleich in allen peBs-Karten)
// Home Assistant sperrt im Dashboard das Markieren (hui-root: user-select:none). Der Baustein macht Texte und Zahlen der
// Karte wieder markierbar (am Handy lange drücken, am Rechner ziehen oder doppelklicken); Knöpfe, Reiter und Schalter
// bleiben ausgenommen. Solange etwas markiert oder ein Zettel offen ist, hält halten() das Neuzeichnen an und holt es
// danach nach. Der Klick am Ende einer Markierung löst nichts aus. In Diagrammen öffnet ein Tipp auf einen Teil mit
// data-tip (HTML) oder SVG-<title> einen Zettel mit den Werten: Er bleibt stehen, bis woanders getippt wird, lässt sich
// markieren und kopiert mit „Kopieren“ alles. zeigen(html|{text}, ereignis, element[, behaelter]) öffnet ihn auch für eigene Tooltips.
// Optionen: nurIn = nur diese Teile markierbar, tips = eigene Tooltips der Karte (bei offenem Zettel ausgeblendet),
// aktionen = weitere Teile, die selbst etwas tun (dort kein Zettel), titel = auch der Hinweistext (title) von HTML-Teilen.
class PebsMarkieren {
  constructor(wurzel, optionen = {}) {
    this.wurzel = wurzel;
    this.opt = optionen;
    this.wartet = new Map(); // aufgeschobenes Neuzeichnen, je Aufruf nur das letzte
    this.zettelEl = null;
    this.tippsBlatt = null;
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsMarkieren.stil(optionen));
      const neu = [blatt];
      if (optionen.tips) {
        this.tippsBlatt = new CSSStyleSheet();
        this.tippsBlatt.replaceSync(`${optionen.tips} { visibility:hidden !important; }`);
        this.tippsBlatt.disabled = true;
        neu.push(this.tippsBlatt);
      }
      wurzel.adoptedStyleSheets = [...(wurzel.adoptedStyleSheets || []), ...neu];
    } catch (e) {
      /* ältere Browser: ohne eigenen Stil */
    }
    if (!wurzel || typeof wurzel.addEventListener !== "function") return; // ohne echtes DOM (Tests)
    wurzel.addEventListener("pointerdown", (e) => this._runter(e), true);
    wurzel.addEventListener("click", (e) => this._klickVorher(e), true);
    wurzel.addEventListener("click", (e) => this._klickNachher(e));
    PebsMarkieren.global();
  }

  static stil(o) {
    return `${o.nurIn || ":host"} { -webkit-user-select:text; user-select:text; -webkit-touch-callout:default; }
    ${PebsMarkieren.NICHT_MARKIERBAR} { -webkit-user-select:none; user-select:none; }
    input, textarea, [contenteditable]:not([contenteditable="false"]) { -webkit-user-select:text; user-select:text; }
    .pebs-mk-zettel { position:absolute; z-index:30; box-sizing:border-box; min-width:130px; max-width:min(300px, calc(100% - 8px));
      padding:8px 10px 6px; border-radius:10px; border:1px solid var(--divider-color, #ddd); text-align:left; white-space:normal;
      background:var(--card-background-color, var(--ha-card-background, #fff)); color:var(--primary-text-color, #212121);
      box-shadow:0 4px 14px rgba(0,0,0,.22); font-size:.82rem; line-height:1.4; font-weight:normal; letter-spacing:normal;
      -webkit-user-select:text; user-select:text; pointer-events:auto; cursor:auto; }
    .pebs-mk-inhalt { overflow-wrap:anywhere; }
    .pebs-mk-inhalt.pebs-mk-text { white-space:pre-line; }
    .pebs-mk-leiste { display:flex; justify-content:flex-end; gap:6px; margin-top:6px; }
    .pebs-mk-zettel button { all:unset; display:inline-flex; align-items:center; box-sizing:border-box; padding:3px 10px; min-height:26px;
      border-radius:13px; border:1px solid var(--divider-color, #ddd); font:inherit; font-size:.78rem; line-height:1.2;
      color:var(--primary-color, #03a9f4); background:transparent; cursor:pointer; -webkit-user-select:none; user-select:none; }
    .pebs-mk-zettel button:focus-visible { outline:2px solid var(--primary-color, #03a9f4); outline-offset:1px; }
    .pebs-mk-zettel button.pebs-mk-zu { color:var(--secondary-text-color, #727272); }`;
  }

  // Markierter Text in dieser Karte?
  markiert() {
    let s = null;
    try {
      s = this.wurzel.getSelection ? this.wurzel.getSelection() : document.getSelection();
    } catch (e) {
      s = null;
    }
    if (!s || s.isCollapsed || !s.rangeCount || !String(s).trim()) return false;
    const drin = (n) => !!n && (n === this.wurzel.host || this.wurzel.contains(n));
    if (drin(s.anchorNode) || drin(s.focusNode)) return true;
    try {
      const r = s.getComposedRanges ? s.getComposedRanges({ shadowRoots: [this.wurzel] })[0] : null;
      return !!r && (drin(r.startContainer) || drin(r.endContainer));
    } catch (e) {
      return false;
    }
  }

  belegt() {
    if (this.zettelEl && !this.zettelEl.isConnected) this.zettelZu(false);
    return !!this.zettelEl || this.markiert();
  }

  // Am Anfang des Neuzeichnens: if (this._mk.halten(() => this._render())) return; – später kommt jeder Aufruf einmal dran
  halten(weiter) {
    if (!this.belegt()) return false;
    const k = String(weiter);
    this.wartet.delete(k);
    this.wartet.set(k, weiter);
    PebsMarkieren.wartende.add(this);
    return true;
  }

  nachholen() {
    if (PebsMarkieren.unten || this.belegt()) return;
    PebsMarkieren.wartende.delete(this);
    const alle = [...this.wartet.values()];
    this.wartet.clear();
    alle.forEach((f) => {
      try {
        f();
      } catch (e) {
        console.error(e);
      }
    });
  }

  // Knopf antippen beendet die Markierung, damit er wirkt; in Text tippen erledigt der Browser selbst
  _runter(e) {
    if (e.button || !this.markiert()) return;
    let weg = !!this.opt.nurIn;
    for (const el of e.composedPath()) {
      if (el === this.wurzel) break;
      if (!el || el.nodeType !== 1) continue;
      if (el.matches(PebsMarkieren.STEUERUNG)) {
        weg = true;
        break;
      }
      const st = getComputedStyle(el);
      const us = st.userSelect || st.webkitUserSelect;
      if (us && us !== "auto") {
        weg = us === "none";
        break;
      }
    }
    if (weg) {
      try {
        document.getSelection().removeAllRanges();
      } catch (e2) {
        /* nichts */
      }
    }
  }

  // Ende einer Markierung (ziehen, doppelt oder dreifach klicken): nicht auf- und zuklappen oder auswählen
  _klickVorher(e) {
    if (e.button || !this.markiert()) return;
    let zusammenfassung = false;
    for (const el of e.composedPath()) {
      if (el === this.wurzel) break;
      if (!el || el.nodeType !== 1) continue;
      if (el.matches(PebsMarkieren.STEUERUNG)) return;
      if (el.localName === "summary") zusammenfassung = true;
    }
    e.stopImmediatePropagation();
    e.stopPropagation();
    if (zusammenfassung) e.preventDefault();
  }

  _klickNachher(e) {
    if (e.button || this.markiert()) return;
    let quelle = null;
    for (const el of e.composedPath()) {
      if (el === this.wurzel) break;
      if (!el || el.nodeType !== 1) continue;
      if (el.classList.contains("pebs-mk-zettel") || el.matches(PebsMarkieren.AKTION)) return;
      if (this.opt.aktionen && el.matches(this.opt.aktionen)) return;
      if (!quelle) quelle = PebsMarkieren.quelle(el, this.opt.titel);
    }
    if (!quelle) return;
    // erst nach den Klick-Handlern der Karte: zeichnet sie dabei neu, war es eine Aktion – dann kein Zettel
    const pfad = e.composedPath();
    const ort = { clientX: e.clientX, clientY: e.clientY, composedPath: () => pfad };
    setTimeout(() => {
      if (quelle.el.isConnected && !this.markiert()) {
        this.zeigen(quelle.html != null ? quelle.html : { text: quelle.text }, ort, quelle.el);
      }
    }, 0);
  }

  static quelle(el, mitTitel) {
    const tip = el.getAttribute("data-tip");
    if (tip && tip.trim()) return { el, html: tip };
    if (typeof SVGElement !== "undefined" && el instanceof SVGElement) {
      const t = [...el.children].find((k) => k.localName === "title");
      const text = t ? t.textContent.trim() : "";
      if (text) return { el, text };
    }
    const titel = mitTitel ? (el.getAttribute("title") || "").trim() : "";
    return titel ? { el, text: titel } : null;
  }

  // Zettel mit den Werten (html: Text mit HTML der Karte, sonst { text }); behaelter: wohin (auch die Wurzel selbst)
  zeigen(inhaltWert, ereignis, el, behaelter) {
    this.zettelZu(false);
    const pfad = ereignis && ereignis.composedPath ? ereignis.composedPath() : [];
    // Kind ohne eigenes Schatten-DOM (dort würde der Zettel nicht gezeigt), sonst die Wurzel selbst
    const ohne = (x) => x && x.nodeType === 1 && !x.shadowRoot && !/^(style|link|script|template)$/.test(x.localName);
    behaelter = behaelter
      || pfad.find((x) => x && x.localName === "ha-card" && this.wurzel.contains(x))
      || (el && el.closest && el.closest("ha-card"))
      || this.wurzel.querySelector("ha-card")
      || [...this.wurzel.children].find(ohne)
      || this.wurzel;
    const mass = behaelter.host || behaelter; // an der Wurzel selbst: an der Karte messen
    const z = document.createElement("div");
    z.className = "pebs-mk-zettel";
    z.setAttribute("role", "dialog");
    z.setAttribute("aria-label", "Werte");
    z.innerHTML = '<div class="pebs-mk-inhalt"></div><div class="pebs-mk-leiste">'
      + '<button type="button" class="pebs-mk-kopieren">Kopieren</button>'
      + '<button type="button" class="pebs-mk-zu" title="Schließen" aria-label="Schließen">✕</button></div>';
    const inhalt = z.firstElementChild;
    if (typeof inhaltWert === "string") inhalt.innerHTML = inhaltWert;
    else {
      inhalt.textContent = (inhaltWert && inhaltWert.text) || "";
      inhalt.classList.add("pebs-mk-text");
    }
    z.querySelector(".pebs-mk-kopieren").addEventListener("click", async (ev) => {
      ev.stopPropagation();
      const k = ev.currentTarget;
      const ok = await PebsMarkieren.kopieren(inhalt.innerText.trim());
      k.textContent = ok ? "✓ Kopiert" : "✗ Nicht kopiert";
      clearTimeout(k._uhr);
      k._uhr = setTimeout(() => { k.textContent = "Kopieren"; }, 1800);
    });
    z.querySelector(".pebs-mk-zu").addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.zettelZu();
    });
    if (getComputedStyle(mass).position === "static") mass.style.position = "relative";
    behaelter.appendChild(z);
    this.zettelEl = z;
    PebsMarkieren.offen.add(this);
    if (this.tippsBlatt) this.tippsBlatt.disabled = false;
    this._legen(z, mass, ereignis, el);
  }

  _legen(z, b, e, el) {
    const er = el && el.getBoundingClientRect ? el.getBoundingClientRect() : b.getBoundingClientRect();
    const x = e && e.clientX ? e.clientX : er.left + er.width / 2;
    const y = e && e.clientY ? e.clientY : er.top + er.height / 2;
    const br = b.getBoundingClientRect();
    const ox = br.left + b.clientLeft;
    const oy = br.top + b.clientTop;
    const zb = z.offsetWidth;
    const zh = z.offsetHeight;
    const bb = b.clientWidth;
    const bh = b.clientHeight;
    const links = Math.max(4, Math.min(x - ox - zb / 2, bb - zb - 4));
    let oben = y - oy + 16;
    if (oben + zh > bh - 4 && y - oy - zh - 16 >= 4) oben = y - oy - zh - 16;
    const st = getComputedStyle(b);
    const schneidet = st.overflowX !== "visible" || st.overflowY !== "visible";
    if (schneidet && (oben + zh > bh - 2 || oben < 2 || zb > bb - 8)) {
      // Karte zu klein und schneidet ab: über allem am Bildschirm festmachen
      z.style.position = "fixed";
      const fl = Math.max(4, Math.min(x - zb / 2, window.innerWidth - zb - 4));
      const fo = y + 16 + zh > window.innerHeight - 4 ? Math.max(4, y - zh - 16) : y + 16;
      z.style.left = `${fl}px`;
      z.style.top = `${fo}px`;
      const ist = z.getBoundingClientRect(); // ein Vorfahr mit transform verschiebt „fixed“ – ausgleichen
      z.style.left = `${2 * fl - ist.left}px`;
      z.style.top = `${2 * fo - ist.top}px`;
      return;
    }
    z.style.left = `${links}px`;
    z.style.top = `${oben}px`;
  }

  zettelZu(nachholen = true) {
    if (this.zettelEl) this.zettelEl.remove();
    this.zettelEl = null;
    PebsMarkieren.offen.delete(this);
    if (this.tippsBlatt) this.tippsBlatt.disabled = true;
    if (nachholen) PebsMarkieren.spaeter();
  }

  static async kopieren(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {
      /* weiter mit dem alten Weg */
    }
    const feld = document.createElement("textarea");
    feld.value = text;
    feld.setAttribute("readonly", "");
    feld.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;";
    document.body.appendChild(feld);
    feld.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (e) {
      ok = false;
    }
    feld.remove();
    return ok;
  }

  static spaeter(ms = 150) {
    clearTimeout(PebsMarkieren.uhr);
    PebsMarkieren.uhr = setTimeout(() => [...PebsMarkieren.wartende].forEach((m) => m.nachholen()), ms);
  }

  static global() {
    if (PebsMarkieren.bereit || typeof document === "undefined" || typeof document.addEventListener !== "function") return;
    PebsMarkieren.bereit = true;
    document.addEventListener("selectionchange", () => PebsMarkieren.spaeter());
    window.addEventListener("pointerdown", (e) => {
      PebsMarkieren.unten = true;
      const pfad = e.composedPath();
      [...PebsMarkieren.offen].forEach((m) => {
        if (!pfad.includes(m.zettelEl)) m.zettelZu();
      });
      // Tipp außerhalb einer wartenden Karte beendet deren Markierung – wo nichts markierbar ist, hebt der Browser
      // sie sonst nicht auf und die Karte bliebe angehalten
      if (!e.button) {
        [...PebsMarkieren.wartende].forEach((m) => {
          if (!pfad.includes(m.wurzel.host) && m.markiert()) {
            try {
              document.getSelection().removeAllRanges();
            } catch (e2) {
              /* nichts */
            }
          }
        });
      }
    }, true);
    const hoch = () => {
      PebsMarkieren.unten = false;
      PebsMarkieren.spaeter(300);
    };
    window.addEventListener("pointerup", hoch, true);
    window.addEventListener("pointercancel", hoch, true);
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") [...PebsMarkieren.offen].forEach((m) => m.zettelZu());
    }, true);
  }
}
PebsMarkieren.wartende = new Set();
PebsMarkieren.offen = new Set();
PebsMarkieren.unten = false;
PebsMarkieren.LEER = { halten: () => false, zeigen() {}, zettelZu() {}, markiert: () => false };
PebsMarkieren.STEUERUNG = "button, a[href], input, select, textarea, label, option, [role=tab], [role=link], [role=menuitem], "
  + "[role=option], [role=checkbox], [role=switch], [role=slider], [contenteditable]:not([contenteditable=false]), ha-icon-button, "
  + "ha-button, mwc-button, ha-switch, ha-checkbox, ha-radio, ha-select, ha-textfield, ha-slider, ha-formfield";
PebsMarkieren.AKTION = `${PebsMarkieren.STEUERUNG}, summary, [role=button], [data-aktion], [data-action], [data-a], [data-tab], [data-pick], [onclick]`;
PebsMarkieren.NICHT_MARKIERBAR = "button, label, select, option, [role=tab], [role=switch], [role=checkbox], [draggable=true], "
  + "ha-icon, ha-svg-icon, ha-state-icon, ha-icon-button, ha-button, mwc-button, ha-switch, ha-checkbox, ha-radio, ha-slider, ha-select";
// ------------------------------------------------------------------ Ende „Markieren und kopieren“

class PebsYoutubeSerienKarte extends HTMLElement {
  // Rückmeldung beim Speichern (Knopf blinkt, dann ✓ oder ✗)
  get _sp() {
    if (!this.__sp) this.__sp = new PebsSpeichern(this.shadowRoot);
    return this.__sp;
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    PebsPosition.anbinden(this.shadowRoot);
    this._mk = new PebsMarkieren(this.shadowRoot);
    PebsLeeren.anbinden(this.shadowRoot);
    PebsAktualisieren.anbinden(this.shadowRoot);
    this._d = null;
    this._fehler = "";
    this._tab = "abos"; // abos, serien (Abos ohne „Mitspielen“) oder listen (Übersicht, mit _wahl ein Abo bzw. eine Liste), schlange, playlists (eigene bei YouTube) oder einstellungen
    this._wahl = ""; // Kennung des geöffneten Abos oder der Liste, leer: Übersicht
    this._voll = null; // geöffnetes Abo mit allen Folgen
    this._texte = null; // Treffer in den Beschreibungen: { suche, serie, treffer, fehlen }
    this._listenVoll = null; // geöffnete Liste mit ihren Videos
    this._listenSort = "dazu";
    this._auswahl = null; // Mehrfachauswahl: Set mit Video-Kennungen, null: aus
    this._fenster = null; // Fenster „Hinzufügen“: { serie, ids, geaendert, suche }
    this._ytPl = null; // eigene YouTube-Playlists und Stand des Google-Kontos, erst geladen, wenn der Bereich offen ist
    this._plVoll = null; // geöffnete Playlist mit ihren Videos
    this._plSuche = "";
    this._plSort = "name";
    this._plDoppelt = false;
    this._plWahl = null; // Mehrfachauswahl in der Übersicht der Playlists: Set, null: aus
    this._pvWahl = null; // Mehrfachauswahl der Videos einer Playlist: Set aus „Kennung#das wievielte Mal“, null: aus
    this._plFrage = null; // Rückfrage vor dem Löschen oder Entfernen: { art: "loeschen" | "raus" | "videos", ids } (raus ohne ids: alle Playlists)
    this._pz = null; // Zusammenführen vorbereiten: { ids, ziel, ohne: Set, name, loeschen, vorschau }
    this._zieht = false; // in der Warteschlange wird gerade eine Zeile gezogen: so lange nichts neu zeichnen
    this._zug = null; // Rückmeldung nach dem Ziehen: { id, text, art }
    this._aboSuche = "";
    this._sort = { abos: "name", serien: "name" }; // je Reiter eigene Sortierung, siehe _aboSort
    this._offene = null; // „Einzelne Videos“: alle offenen Videos der Abos mit „Mitspielen“
    this._offeneZeigen = 25;
    this._nurStern = false;
    this._fertigAuf = false; // Gruppe „Alles gesehen“ aufgeklappt?
    try { this._fertigAuf = localStorage.getItem(`${DOMAIN}_fertig_auf`) === "1"; } catch (_e) { /* ohne Speicher: zugeklappt */ }
    try { const g = localStorage.getItem(`${DOMAIN}_sortierung`); if (g in ABO_SORTIERUNG) this._sort.abos = g; const s = localStorage.getItem(`${DOMAIN}_sortierung_serien`); if (s in ABO_SORTIERUNG && s !== "offen") this._sort.serien = s; } catch (_e) { /* ohne Speicher: A–Z */ }
    this._ort = "tv";
    try { const o = localStorage.getItem(`${DOMAIN}_ort`); if (o in ORT) this._ort = o; } catch (_e) { /* ohne Speicher: Fernseher */ }
    this._ruecksprung = "herkunft";
    try { const g = localStorage.getItem(`${DOMAIN}_ruecksprung`); if (g in RUECKSPRUNG) this._ruecksprung = g; } catch (_e) { /* ohne Speicher: Herkunft */ }
    this._herkunft = null; // { id, top }: angetippte Zeile der Übersicht und ihre Höhe auf dem Bildschirm
    this._aboOpt = false; // Einstellungen des geöffneten Abos
    this._frage = ""; // Rückfrage vor „Alle als gesehen“
    this._filter = "offen";
    this._filterFrei = true; // noch nichts angetippt: Es gilt die eingestellte Standardansicht
    this._suche = "";
    this._anzahl = 25;
    this._auf = "";
    this._offen = new Set(); // aufgeklappte Bereiche bleiben beim Neuzeichnen offen
    this._teile = {};
    this._gebaut = false;
    PebsKlappen.anbinden(this.shadowRoot);
    this.shadowRoot.addEventListener("toggle", (e) => {
      const n = e.target?.dataset?.offen;
      if (n) { if (e.target.open) this._offen.add(n); else this._offen.delete(n); }
    }, true);
    this.shadowRoot.addEventListener("click", (e) => { if (e.target?.id === "fenster") this._fensterZu(); else this._klick(e); });
    // „Auf diesem Gerät“: Home Assistant fragt gleich nach der Stelle, statt auf den Takt der App zu warten
    this.shadowRoot.addEventListener("click", (e) => {
      const a = e.composedPath().find((x) => x instanceof HTMLElement && x.dataset?.handy);
      if (!a) return;
      const [serie, folge] = a.dataset.handy.split("|");
      this._hass.callWS({ type: `${DOMAIN}/handy`, serie, folge }).catch(() => {});
    });
    this.shadowRoot.addEventListener("close", (e) => { if (e.target?.id === "fenster" && this._fenster) this._fensterZu(); }, true); // Zurück-Taste, Esc
    this.shadowRoot.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target?.localName === "input") e.target.closest(".reihe")?.querySelector("button")?.click();
    });
    this.shadowRoot.addEventListener("pointerdown", (e) => this._ziehen(e));
    this.shadowRoot.addEventListener("input", (e) => {
      if (e.target?.id === "listensuche" && this._fenster) { this._fenster.suche = e.target.value; this._listenFiltern(); }
      if (e.target?.id === "suche") { this._suche = e.target.value; this._anzahl = 25; this._textSuche(); this._render(); }
      if (e.target?.id === "plsuche") { this._plSuche = e.target.value; this._anzahl = 25; this._render(); }
      if (e.target?.id === "abosuche") { this._aboSuche = e.target.value; this._render(); }
    });
  }

  static getStubConfig() { return {}; }

  setConfig(config) { this._config = config || {}; }

  getCardSize() { return 12; }

  getGridOptions() { return { columns: "full", min_columns: 6 }; }

  set hass(hass) {
    const erst = !this._hass;
    this._hass = hass;
    if (erst) { this._laden(); this._abonnieren(); return; }
    // Fernseher an oder aus, Lautstärke: steht nicht in den eigenen Daten
    const tv = this._d?.tv, z = tv && [hass.states?.[tv.start], hass.states?.[tv.ton]];
    if (z && (z[0] !== this._tvStand?.[0] || z[1] !== this._tvStand?.[1])) { this._tvStand = z; this._setzen("laeuft", this._laeuft()); }
  }

  connectedCallback() { if (this._hass && !this._abo) { this._laden(); this._abonnieren(); } }

  disconnectedCallback() {
    if (this._abo) { Promise.resolve(this._abo).then((ab) => ab && ab()).catch(() => {}); this._abo = null; }
  }

  async _laden() {
    try {
      this._d = await this._hass.callWS({ type: `${DOMAIN}/daten` });
      this._fehler = "";
    } catch (e) {
      this._fehler = e?.message || String(e);
    }
    this._standardansicht();
    await this._folgenLaden();
    this._render();
  }

  /* Reiter „Serien“ (ab 1.24.0): Abos ohne Haken „Mitspielen“. Zeigt die Karte nur ein Abo, gibt es die Reiter nicht. */
  get _aboSort() { return this._sort[this._tab === "serien" ? "serien" : "abos"]; }

  _aboReiter(id) { return !this._config?.serie && this._d?.serien.some((s) => s.id === id && !s.in_allen) ? "serien" : "abos"; }

  _imReiter() { return this._serien().filter((s) => this._config?.serie || s.in_allen === (this._tab !== "serien")); }

  _standardansicht() { if (this._filterFrei && ["abos", "serien", "einstellungen"].includes(this._tab) && this._d?.filter in FILTER) this._filter = this._d.filter; }

  /* Folgen des geöffneten Abos nur holen, wenn sich dort etwas geändert hat (Listen können sehr lang sein) */
  async _folgenLaden() {
    if (this._tab === "listen") {
      if (!this._listeOffen()) return;
      try {
        const liste = await this._hass.callWS({ type: `${DOMAIN}/liste`, liste: this._wahl });
        if (this._wahl === liste.id) this._listenVoll = liste;
        this._folgenFehler = "";
      } catch (e) {
        this._folgenFehler = e?.message || String(e);
      }
      return;
    }
    if (this._tab === "playlists") {
      try {
        this._ytPl = await this._hass.callWS({ type: `${DOMAIN}/playlists` });
        if (this._wahl && this._plOffen()) { const p = await this._hass.callWS({ type: `${DOMAIN}/playlist`, playlist: this._wahl }); if (p.id === this._wahl) this._plVoll = p; }
        this._folgenFehler = "";
      } catch (e) {
        this._folgenFehler = e?.message || String(e);
      }
      return;
    }
    const s = this._serie();
    if (!s && this._tab === "abos" && this._aboSort === "offen") {
      try {
        this._offene = await this._hass.callWS({ type: `${DOMAIN}/offene` });
        this._folgenFehler = "";
      } catch (e) {
        this._folgenFehler = e?.message || String(e);
      }
      return;
    }
    if (!s || (this._voll?.id === s.id && this._voll.nr === s.nr)) return;
    try {
      const voll = await this._hass.callWS({ type: `${DOMAIN}/serie`, serie: s.id });
      if (this._serie()?.id === voll.id) this._voll = voll;
      this._folgenFehler = "";
    } catch (e) {
      this._folgenFehler = e?.message || String(e);
    }
  }

  _abonnieren() {
    if (!this._hass?.connection || this._abo) return;
    this._abo = this._hass.connection.subscribeMessage((e) => {
      if (e && "laeuft" in e) { this._stelle(e.laeuft); return; }
      clearTimeout(this._neuUhr);
      this._neuUhr = setTimeout(() => this._laden(), 300);
    }, { type: `${DOMAIN}/abonnieren` }).catch(() => { this._abo = null; });
  }

  /* Nur die laufende Stelle hat sich geändert – ohne die ganze Folgenliste neu zu holen */
  _stelle(l) {
    if (!this._d) return;
    const alt = this._d.laeuft;
    this._d.laeuft = l && alt?.folge === l.folge ? { ...l, nachbarn: alt.nachbarn } : l;
    for (const f of l ? [...(this._voll?.id === l.serie ? this._voll.folgen : []), ...(this._listenVoll?.videos || []), ...(this._offene?.videos || []), ...(this._d.schlange?.videos || [])] : []) {
      if (f.id === l.folge && !f.gesehen && l.stelle >= f.stelle) { f.stelle = l.stelle; f.geschaetzt = l.geschaetzt; }
    }
    this._render();
  }

  async _dienst(name, daten = {}) {
    const r = await this._hass.callWS({ type: "call_service", domain: DOMAIN, service: name, service_data: daten, return_response: true });
    await this._laden();
    return r?.response || {};
  }

  /* „Alle als gesehen“ und zurück: Knopf und Folgen verschwinden dabei – nicht an ihnen festhalten, sondern dort bleiben,
     wo danach „Rückgängig“ bzw. wieder die Leiste steht */
  async _abhaken(daten) {
    const bleiben = () => PebsPosition.zeigen(this.shadowRoot.getElementById("leiste"), { glatt: false });
    const r = await this._hass.callWS({ type: "call_service", domain: DOMAIN, service: "alle_gesehen", service_data: daten, return_response: true });
    bleiben();
    await this._laden();
    bleiben();
    return r?.response || {};
  }

  // ------------------------------------------------------------ Zeichnen

  _serien() {
    const alle = this._d?.serien || [];
    const nur = this._config?.serie;
    return nur ? alle.filter((s) => s.id === nur || s.name === nur) : alle;
  }

  /* Das geöffnete Abo (Kopfdaten). Zeigt die Karte laut Einstellung nur ein Abo, ist es immer offen. */
  _serie() {
    const alle = this._serien();
    if (this._config?.serie) return alle[0] || null;
    return alle.find((s) => s.id === this._wahl) || null;
  }

  /* Beschreibungen durchsucht Home Assistant, kurz nachdem man aufgehört hat zu tippen */
  _textSuche() {
    clearTimeout(this._suchUhr);
    const s = this._serie(), suche = this._suche.trim();
    if (!s || suche.length < 3) { this._texte = null; return; }
    this._suchUhr = setTimeout(async () => {
      let antwort;
      try {
        antwort = await this._hass.callWS({ type: `${DOMAIN}/suche`, serie: s.id, text: suche });
      } catch (e) {
        antwort = { treffer: {}, fehlen: 0, fehler: e?.message || String(e) };
      }
      if (this._suche.trim() !== suche || this._serie()?.id !== s.id) return; // inzwischen anderes gesucht
      this._texte = { suche, serie: s.id, ...antwort };
      this._render();
    }, 400);
  }

  _listen() { return [...(this._d?.listen || [])].sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true })); }

  _listeOffen() { return (this._tab === "listen" && this._d?.listen?.find((l) => l.id === this._wahl)) || null; }

  _plOffen() { return (this._tab === "playlists" && this._ytPl?.liste.find((p) => p.id === this._wahl)) || null; }

  _folgen(s) { return s && this._voll?.id === s.id ? this._voll.folgen : null; }

  _render() {
    if (!this._hass || this._zieht) return;
    if (this._mk.halten(() => this._render())) return;
    const w = this.shadowRoot;
    if (!this._gebaut) {
      w.innerHTML = `<style>${this._css()}</style><ha-card><div id="kopf"></div><div id="auto"></div><div id="laeuft"></div><div id="handys"></div><div id="reihe"></div><div id="opt"></div><div id="weiter"></div><div id="leiste"></div><div id="zurueck"></div><div id="inhalt"></div><div id="auswahl"></div><div id="erkl"></div></ha-card><dialog id="fenster" aria-label="Hinzufügen"></dialog>`;
      this._gebaut = true;
      this._teile = {};
    }
    const listen = this._tab === "listen", l = this._listeOffen(), schlange = this._tab === "schlange", playlists = this._tab === "playlists", p = this._plOffen();
    if (this._wahl && ["abos", "serien"].includes(this._tab) && this._serie()) this._tab = this._aboReiter(this._wahl); // Haken „Mitspielen“ geändert
    const da = !!this._d, abos = ["abos", "serien"].includes(this._tab), s = abos ? this._serie() : null, folgen = this._folgen(s);
    const uebersicht = da && abos && !s && this._serien().length > 0;
    this._setzen("kopf", this._kopf(s, l, p));
    this._setzen("auto", da && (s || uebersicht) ? this._auto(s) : "");
    this._setzen("laeuft", da ? this._laeuft() : "");
    this._setzen("handys", da ? this._handys() : "");
    this._setzen("reihe", da ? this._reihe(s, uebersicht && this._tab === "abos") : "");
    this._setzen("opt", s && this._aboOpt ? this._aboEinstellungen(s) : l && this._aboOpt ? this._listenEinstellungen(l) : "");
    this._setzen("weiter", s && folgen ? this._weiter(s, folgen) : da && schlange ? this._schlangeStart() : "");
    this._setzen("leiste", s ? (folgen?.length ? this._leiste(s, folgen) : "") : uebersicht ? this._aboLeiste() : l ? this._listenLeiste(l) : da && schlange ? this._schlangeLink() : playlists ? (p ? this._plLeisteEine(p) : this._plLeiste()) : "");
    this._setzen("zurueck", da && abos ? this._zurueck(s) : "");
    this._setzen("inhalt", this._fehler && !da ? this._hinweis("fehler", "mdi:alert-circle-outline", `<b>${HERKUNFT} antwortet nicht.</b><br>${esc(this._fehler)}`)
      : !da ? `<p class="leise">Wird geladen …</p>` : listen ? (l ? this._listenVideos(l) : this._listenUebersicht()) : schlange ? this._schlange() : playlists ? (p ? this._plVideos(p) : this._playlists()) : !abos ? this._einstellungen() : s ? this._liste(s, folgen) : this._abos());
    this._setzen("auswahl", s && this._auswahl ? this._auswahlLeiste() : da && playlists && !p && this._ytPl ? this._plWahlLeiste(this._ytPl) : da && playlists && p ? this._pvWahlLeiste(p) : "");
    this._setzen("erkl", ""); // ab 1.26.0: Erklärungen stehen hinter dem Fragezeichen über der Karte
    this._plZeichnen(s);
    const fenster = w.getElementById("fenster");
    this._setzen("fenster", this._fenster ? this._fensterInhalt() : "");
    if (this._fenster && !fenster.open) fenster.showModal();
    else if (!this._fenster && fenster.open) fenster.close();
  }

  /* ab 1.26.0: Fragezeichen und Zahnrad über der Karte (Baustein PebsLeiste). Erklärungen: nur die zur offenen Ansicht,
     darunter „Allgemein“; Einstellungen: früher eine eigene Ansicht, jetzt der blaue Bereich. */
  _plZeichnen(s) {
    const tab = this._tab;
    const hier = s ? ["alle", "ausgelassen", "suche", "liste"] : tab === "schlange" ? ["schlange"] : tab === "playlists" ? ["playlists"] : tab === "listen" ? ["listen"] : ["abos", "reihe"];
    PebsLeiste.zeichnen(this, this._d ? {
      hilfe: () => [["Zu dieser Ansicht", this._erklaerungen(hier)], ["Allgemein", this._erklaerungen(["neu", "ort", "fernbedienung", "aktualisieren", "tv", "geraet", "auto"])]],
      einst: () => this._einstellungen(),
      version: VERSION,
      schonen: true,
    } : {});
  }

  pebsEinstellungenPlatz() { return PebsLeiste.platz(this); }

  /* Ansicht wechseln: Abo öffnen (id), Übersicht ("") */
  async _gehe(tab, id = "") {
    const vorher = this._wahl;
    this.shadowRoot.activeElement?.blur?.(); // sonst bliebe das Suchfeld der alten Ansicht stehen
    if (id !== this._wahl) Object.assign(this, { _wahl: id, _anzahl: 25, _auf: "", _suche: "", _filter: tab === "listen" ? "alle" : this._d?.filter || "offen", _filterFrei: true, _aboOpt: false, _auswahl: null, _pvWahl: null });
    this._tab = tab;
    this._standardansicht();
    this._frage = "";
    this._plFrage = null;
    this._render();
    if (!(tab !== "einstellungen" && !id && vorher && this._zurueckZurZeile(vorher))) PebsPosition.zeigen(this.shadowRoot.getElementById("kopf"), { ganz: true, glatt: false });
    if (id || tab === "playlists" || (tab === "abos" && this._aboSort === "offen")) { await this._folgenLaden(); this._render(); }
  }

  /* Bereich nur neu setzen, wenn sich sein HTML geändert hat und niemand gerade darin tippt */
  _setzen(id, html) {
    const el = this.shadowRoot.getElementById(id);
    if (this._zieht || !el || this._teile[id] === html) return;
    const aktiv = this.shadowRoot.activeElement;
    if (aktiv && el.contains(aktiv) && /^(INPUT|TEXTAREA|SELECT)$/.test(aktiv.tagName)) return;
    // Angefangene Eingaben überstehen das Neuzeichnen
    const alt = new Map([...el.querySelectorAll("input, select")].filter((f) => f.dataset.start !== undefined).map((f) => [f.dataset.feld, f]));
    el.innerHTML = html;
    for (const f of el.querySelectorAll("[data-start]")) {
      const v = alt.get(f.dataset.feld);
      if (!v) continue;
      if (f.type === "checkbox") { if (String(v.checked) !== v.dataset.start) f.checked = v.checked; }
      else if (v.value !== v.dataset.start) f.value = v.value;
    }
    this._teile[id] = html;
  }

  _hinweis(art, icon, html) { return `<div class="hinweis ${art}"><ha-icon icon="${icon}"></ha-icon><div>${html}</div></div>`; }

  _kopf(s, l, p) {
    const d = this._d, abos = this._tab !== "einstellungen", nurEins = !!this._config?.serie;
    const akt = (mehr, holt, titel) => `<button type="button" class="knopf flach klein" data-pebs-ak${holt ? `="laeuft"` : ""} data-aktion="aktualisieren" ${mehr} title="${titel}"><ha-icon icon="mdi:refresh"></ha-icon><span>Aktualisieren</span></button>`;
    const zahnrad = (aktion, text, an) => `<button type="button" class="knopf flach klein${an ? " an" : ""}" data-aktion="${aktion}" aria-label="${text}" title="${text}"><ha-icon icon="mdi:cog-outline"></ha-icon></button>`;
    if (l) {
      return `<button type="button" class="knopf flach klein zurueck" data-aktion="uebersicht"><ha-icon icon="mdi:arrow-left"></ha-icon><span>Alle Listen</span></button>
        <div class="kopf"><div class="titel"><ha-icon icon="mdi:playlist-play"></ha-icon><span>${esc(l.name)}</span></div><div class="knoepfe">${zahnrad("abo-opt", "Liste umbenennen oder löschen", this._aboOpt)}</div></div>`;
    }
    if (p) {
      return `<button type="button" class="knopf flach klein zurueck" data-aktion="uebersicht"><ha-icon icon="mdi:arrow-left"></ha-icon><span>Alle Playlists</span></button>
        <div class="kopf"><div class="titel"><ha-icon icon="mdi:youtube"></ha-icon><span>${esc(p.name)}</span></div></div>`;
    }
    if (abos && s) {
      return `${nurEins ? "" : this._blaettern(s)}
        <div class="kopf"><div class="titel">${s.bild ? `<img class="kanal" src="${esc(s.bild)}" alt="" referrerpolicy="no-referrer">` : `<ha-icon icon="mdi:television-play"></ha-icon>`}<span>${esc(s.name || s.link)}</span></div>
        <div class="knoepfe">${d.schluessel ? akt(`data-serie="${esc(s.id)}"`, s.holt, "Nur dieses Abo aktualisieren") : ""}<button type="button" class="knopf flach klein${s.stern ? " an" : ""}" data-aktion="stern" data-serie="${esc(s.id)}" data-wert="${s.stern ? 0 : 1}" aria-pressed="${!!s.stern}" aria-label="Lieblings-Abo" title="${s.stern ? "Nicht mehr oben zeigen" : "Als Lieblings-Abo oben zeigen"}"><ha-icon icon="${s.stern ? "mdi:star" : "mdi:star-outline"}"></ha-icon></button>${zahnrad("abo-opt", "Einstellungen für dieses Abo", this._aboOpt)}${nurEins ? `<button type="button" class="knopf flach klein" data-aktion="tab" aria-label="Schlüssel und Fernseher" title="Schlüssel und Fernseher"><ha-icon icon="mdi:television"></ha-icon></button>` : ""}</div></div>`;
    }
    return `<div class="kopf"><div class="titel"><ha-icon icon="mdi:television-play"></ha-icon><span>${esc(this._config?.titel || HERKUNFT)}</span></div>
      <div class="knoepfe">${abos ? `${d?.schluessel && this._serien().length && this._tab !== "playlists" ? akt("", d.holt, "Alle Abos aktualisieren") : ""}`
        : `<button type="button" class="knopf flach klein" data-aktion="tab"><ha-icon icon="mdi:arrow-left"></ha-icon><span>${nurEins ? "Folgen" : "Zurück"}</span></button>`}</div></div>${abos && d ? `<div class="bereiche${this._hass.user?.is_admin ? " fuenf" : " vier"}" role="tablist">${[["abos", "mdi:youtube-subscription", "Abos", d.serien.filter((x) => x.in_allen).length], ["serien", "mdi:television-classic", "Serien", d.serien.filter((x) => !x.in_allen).length], ["schlange", "mdi:playlist-play", "Warteschlange", d.schlange?.videos.length || 0], ["listen", "mdi:playlist-star", "Meine Listen", d.listen.length], ...(this._hass.user?.is_admin ? [["playlists", "mdi:youtube", "Playlists", this._ytPl?.liste.length]] : [])].map(([id, icon, text, n]) => `<button type="button" role="tab" class="${this._tab === id ? "an" : ""}" aria-selected="${this._tab === id}" data-aktion="bereich" data-wert="${id}"><ha-icon icon="${icon}"></ha-icon><span>${text}${n === undefined ? "" : ` (${zahl(n)})`}</span>${id === "abos" ? this._neuChip(d.serien) : id === "serien" ? this._serienChip(d.serien) : ""}</button>`).join("")}</div>` : ""}`;
  }

  // ------------------------------------------------------------ Aktualisieren, nacheinander abspielen

  /* Wann zuletzt aktualisiert wurde; in der Übersicht dazu die Zahl nicht gesehener Videos und der Abstand in Minuten */
  _auto(s) {
    const a = this._d.auto;
    if (s) return s.aktualisiert ? `<p class="leise auto">${pebsStand(s.aktualisiert)}</p>` : "";
    const wirksam = a.minuten && Math.max(a.minuten, a.mindestens);
    const feld = this._hass.user?.is_admin
      ? `<label>Automatisch alle <input type="number" inputmode="numeric" min="0" max="10080" step="1" data-feld="minuten" data-start="${a.minuten}" value="${a.minuten}" aria-label="Aktualisieren alle … Minuten"> Minuten</label><button type="button" class="knopf flach klein" data-aktion="minuten">Speichern</button>`
      : `<span>${a.minuten ? `Automatisch alle ${zahl(wirksam)} Minuten` : "Nicht automatisch"}</span>`;
    const hinweis = !a.minuten ? "Aktualisiert wird nur mit dem Knopf." : wirksam > a.minuten ? `Bei deinen Abos reicht das Tageskontingent von YouTube nur für alle ${zahl(wirksam)} Minuten.` : "";
    const serien = this._tab === "serien", alle = this._serien().filter((x) => x.in_allen !== serien), ohne = serien ? 0 : this._serien().length - alle.length; // ohne Haken „Mitspielen“ zählt ein Abo hier nicht
    const neu = alle.reduce((n, x) => n + x.anzahl - x.gesehen, 0), wo = alle.filter((x) => x.anzahl > x.gesehen).length;
    const anzahl = `<div class="anzahl${neu && !serien ? "" : " null"}"><b>${zahl(neu)}</b><div><span>${serien ? (neu === 1 ? "Folge" : "Folgen") : neu === 1 ? "neues Video" : "neue Videos"} noch nicht gesehen</span>${neu ? `<small>in ${zahl(wo)} von ${zahl(alle.length)} ${serien ? (alle.length === 1 ? "Serie" : "Serien") : "Abos"} · zusammen ${spanne(alle.reduce((n, x) => n + x.rest_sekunden, 0))}</small>` : ""}${ohne ? `<small>${zahl(ohne)} ${ohne === 1 ? "Abo steht" : "Abos stehen"} unter „Serien“ und ${ohne === 1 ? "zählt" : "zählen"} nicht mit</small>` : ""}${serien ? "<small>Zählt im Menü und bei „Abos“ nicht mit</small>" : ""}</div></div>`;
    return `${anzahl}<div class="auto"><span>${pebsStand(a.am)}</span><div class="auto-feld">${feld}</div>${hinweis ? `<small>${hinweis}</small>` : ""}</div>`;
  }

  /* Läuft gerade etwas nacheinander: was danach kommt. Sonst der Knopf zum Starten – im Abo für dieses, in der Übersicht für alle */
  _reihe(s, alle) {
    const r = this._d.reihe;
    if (r) {
      const n = r.naechste;
      return `<div class="laeuft"><ha-icon icon="mdi:playlist-play"></ha-icon><div><small>${r.serie === "schlange" ? "Warteschlange läuft" : `Nacheinander: ${r.serie ? esc(r.name) : "alle Abos"}`}</small><b>${r.startet ? "Nächste Folge startet …" : n ? `Danach: ${esc(n.titel)}` : r.serie === "schlange" ? "Das ist das letzte Video" : "Das ist die letzte Folge"}</b>${n ? `<small>${r.serie && r.serie !== "schlange" ? "" : `${esc(n.abo)} · `}noch ${zahl(r.offen)} ${r.serie === "schlange" ? (r.offen === 1 ? "Video" : "Videos") : r.offen === 1 ? "Folge" : "Folgen"}, ${spanne(r.rest)}</small>` : ""}</div>
        <div class="knoepfe">${n && !this._d.laeuft ? `<button type="button" class="knopf flach klein" data-aktion="reihe" data-wert="weiter"><ha-icon icon="mdi:skip-next"></ha-icon><span>Nächste</span></button>` : ""}<button type="button" class="knopf flach klein" data-aktion="reihe" data-wert="stopp"><ha-icon icon="mdi:stop"></ha-icon><span>Beenden</span></button></div></div>`;
    }
    const wer = s ? [s] : alle ? this._d.serien.filter((x) => x.in_allen) : [];
    const n = wer.reduce((x, y) => x + y.anzahl - y.gesehen, 0);
    if (!n) return "";
    const ohne = s ? 0 : this._d.serien.filter((x) => !x.in_allen && x.anzahl > x.gesehen).length;
    // Auf diesem Gerät: ein Link, aus dem YouTube selbst eine Wiedergabeliste macht
    const offen = s ? (this._folgen(s) || []).filter((f) => !f.weg && !f.gesehen).sort((x, y) => (x.datum < y.datum ? -1 : x.datum > y.datum ? 1 : x.id < y.id ? -1 : 1)) : this._d.offen_alle || [];
    const geraet = offen.length ? `<a class="knopf flach" data-handy="|" href="${esc(ytReihe(offen))}" target="_blank" rel="noopener"><ha-icon icon="mdi:cellphone-play"></ha-icon><span>Auf diesem Gerät</span></a>` : "";
    return `<div class="reihe-start"><b>${n === 1 ? "Offene Folge" : `Alle ${zahl(n)} offenen nacheinander`} abspielen</b><small>Älteste zuerst · ${spanne(wer.reduce((x, y) => x + y.rest_sekunden, 0))}${ohne ? ` · ohne ${zahl(ohne)} ${ohne === 1 ? "Abo" : "Abos"}` : ""}${n > GERAET_HOECHSTENS ? ` · auf diesem Gerät die ersten ${GERAET_HOECHSTENS}` : ""}</small>
      <div class="knoepfe"><button type="button" class="knopf" data-aktion="reihe" data-wert="start" data-serie="${esc(s?.id || "")}"><ha-icon icon="mdi:television-play"></ha-icon><span>Am Fernseher</span></button>${geraet}</div></div>`;
  }

  /* Zurück in der Übersicht: die Zeile wieder genau dorthin rücken, wo die angetippte auf dem Bildschirm stand */
  /* Angetippte Zeile der Übersicht und ihre Nachbarn, damit „Alle Abos“ wieder dorthin führt */
  _stelleMerken(el) {
    const zeile = el.closest("[data-video]") || el, id = (x) => x.dataset.video || x.dataset.serie;
    const alle = [...this.shadowRoot.querySelectorAll(".abo, [data-video]")], i = alle.indexOf(zeile);
    return { id: id(zeile), top: zeile.getBoundingClientRect().top, danach: [...alle.slice(i + 1), ...alle.slice(0, Math.max(0, i)).reverse()].map(id) };
  }

  _zurueckZurZeile(zuletzt) {
    const h = this._herkunft;
    const finden = (id) => [...this.shadowRoot.querySelectorAll(".abo, [data-video]")].find((x) => (x.dataset.video || x.dataset.serie) === id);
    const ziel = (this._ruecksprung === "zuletzt" ? finden(zuletzt) : h && finden(h.id)) || finden(zuletzt) || (h && finden(h.id))
      || h?.danach?.map(finden).find(Boolean); // die Zeile ist weg, z. B. jetzt unter „Alles gesehen“: die nächste rückt an ihre Stelle
    if (!ziel) return false;
    PebsPosition.zeigen(ziel, { ganz: true, glatt: false });
    if (!h) return true;
    const id = ziel.dataset.video || ziel.dataset.serie;
    const ruecken = () => {
      const z = !this._wahl && finden(id);
      const dy = z ? z.getBoundingClientRect().top - h.top : 0;
      if (Math.abs(dy) >= 1) PebsPosition.rollen(z, dy, false);
    };
    ruecken();
    requestAnimationFrame(ruecken); // die Seite kennt ihre neue Höhe manchmal erst im nächsten Bild
    return true;
  }

  /* Vorheriges und nächstes Abo in der Reihenfolge der Liste (Sortierung und Suche wie eingestellt) */
  _nachbarn(s) {
    let liste = this._aboListe();
    if (!liste.some((x) => x.id === s.id)) liste = this._aboListe("");
    const i = liste.findIndex((x) => x.id === s.id);
    return [liste[i - 1], liste[i + 1]];
  }

  _blaettern(s) {
    const [vor, nach] = this._nachbarn(s);
    const knopf = (x, wohin, icon, text) => `<button type="button" class="knopf flach klein blatt ${wohin}" data-aktion="blaettern" data-wohin="${wohin}"${x ? ` data-serie="${esc(x.id)}" title="${text}: ${esc(x.name || x.link)}" aria-label="${text}: ${esc(x.name || x.link)}"` : ` disabled aria-label="${text}: keins"`}><ha-icon icon="${icon}"></ha-icon><span>${x ? esc(x.name || x.link) : wohin === "vor" ? "Anfang" : "Ende"}</span></button>`;
    return `<div class="blaettern">${knopf(vor, "vor", "mdi:chevron-left", "Vorheriges Abo")}<button type="button" class="knopf flach klein" data-aktion="uebersicht"><ha-icon icon="mdi:format-list-bulleted"></ha-icon><span>${this._tab === "serien" ? "Alle Serien" : "Alle Abos"}</span></button>${knopf(nach, "nach", "mdi:chevron-right", "Nächstes Abo")}</div>`;
  }

  // ------------------------------------------------------------ Übersicht aller Abos

  _aboLeiste() {
    const einzeln = this._aboSort === "offen", mitNeuen = this._serien().filter((s) => s.in_allen && s.anzahl > s.gesehen);
    const serien = this._tab === "serien", ein = serien ? "Serie" : "Abo", alle = this._imReiter(), offen = alle.filter((s) => s.in_allen).reduce((n, s) => n + s.anzahl - s.gesehen, 0);
    return `<input id="abosuche" class="suchfeld" type="search" placeholder="${einzeln ? "Video oder Abo suchen" : `${ein} suchen`}" aria-label="${einzeln ? "Video oder Abo suchen" : `${ein} suchen`}" value="${esc(this._aboSuche)}">
      <div class="chips sortieren"><span><ha-icon icon="mdi:sort"></ha-icon>Sortieren</span>${Object.entries(ABO_SORTIERUNG).filter(([id]) => !serien || id !== "offen").map(([id, text]) => `<button type="button" class="chip${this._aboSort === id ? " an" : ""}" data-aktion="abo-sortieren" data-wert="${id}" aria-pressed="${this._aboSort === id}">${text}</button>`).join("")}</div>
      ${einzeln && mitNeuen.some((s) => s.stern) ? `<div class="chips"><button type="button" class="chip${this._nurStern ? " an" : ""}" data-aktion="nur-stern" aria-pressed="${this._nurStern}">★ Nur Lieblings-Abos</button></div>` : ""}
      <div class="summe"><span>${einzeln ? `${offen === 1 ? "1 neues Video" : `${zahl(offen)} neue Videos`} in ${mitNeuen.length === 1 ? "1 Abo" : `${zahl(mitNeuen.length)} Abos`}` : `${zahl(alle.length)} ${alle.length === 1 ? ein : `${ein}${serien ? "n" : "s"}`}`}</span>${offen ? this._alleKnopf("", offen) : ""}</div>`;
  }

  _alleWo() { const n = this._serien().filter((s) => s.in_allen && s.anzahl > s.gesehen).length; return ` in ${zahl(n)} ${n === 1 ? "Abo" : "Abos"}`; }

  /* Knopf „Alle als gesehen“ mit Rückfrage; id leer: alle Abos mit Haken „Mitspielen“ */
  _alleKnopf(id, offen, un = false) {
    const frage = this._frage === (id || "alle") + (un ? "-un" : "");
    return `<button type="button" class="knopf flach klein${frage ? " warnung" : ""}" data-aktion="alle-gesehen" data-serie="${esc(id)}"${un ? ` data-un="1"` : ""}><ha-icon icon="${un ? "mdi:eye-off-outline" : "mdi:check-all"}"></ha-icon><span>${frage ? `Wirklich ${zahl(offen)} ${offen === 1 ? "Folge" : "Folgen"}${id ? "" : this._alleWo()} ${un ? "wieder öffnen" : "abhaken"}?` : `Alle als ${un ? "ungesehen" : "gesehen"} markieren`}</span></button>`;
  }

  _zurueck(s) {
    const r = this._d.rueckgaengig;
    if (!r || new Date(r.bis) < Date.now() || (s ? r.serie !== s.id : r.serie && !r.titel)) return "";
    return `<div class="laeuft"><ha-icon icon="${r.gesehen ? "mdi:check-all" : "mdi:eye-off-outline"}"></ha-icon><div><b>${r.titel ? `„${esc(r.titel)}“` : `${zahl(r.anzahl)} ${r.anzahl === 1 ? "Folge" : "Folgen"}`} ${r.gesehen ? "abgehakt" : "wieder ungesehen"}</b><small>Lässt sich 10 Minuten lang zurücknehmen</small></div><button type="button" class="knopf flach klein" data-aktion="rueckgaengig"><ha-icon icon="mdi:undo"></ha-icon><span>Rückgängig</span></button></div>`;
  }

  _aboListe(suche = this._aboSuche) {
    const alle = this._imReiter(), such = norm(suche.trim());
    const nachName = (a, b) => sortierName(a).localeCompare(sortierName(b), "de", { numeric: true });
    let liste = alle.filter((s) => !such || norm(s.name || s.link).includes(such));
    if (this._aboSort === "neu") liste.reverse(); // gespeichert sind sie in der Reihenfolge des Hinzufügens
    else if (SORT_FOLGE[this._aboSort]) {
      // Abos ohne offene Folge ans Ende, dort nach dem neuesten Video
      const feld = SORT_FOLGE[this._aboSort], tag = (f) => f?.datum || "", nachDatum = (x, y) => tag(x).localeCompare(tag(y));
      liste.sort((a, b) => (a[feld] ? 0 : 1) - (b[feld] ? 0 : 1)
        || (a[feld] && this._aboSort === "alt" ? nachDatum(a[feld], b[feld]) : a[feld] ? nachDatum(b[feld], a[feld]) : nachDatum(b.neueste, a.neueste)) || nachName(a, b));
    } else liste.sort((a, b) => (buchstabe(a) === "0–9" ? 1 : 0) - (buchstabe(b) === "0–9" ? 1 : 0) || nachName(a, b));
    // Lieblings-Abos zuerst, dann die mit Neuem, zuletzt alles Gesehene
    return liste.map((s) => [this._aboTeil(s), s]).sort((a, b) => a[0] - b[0]).map(([, s]) => s);
  }

  _aboTeil(s) { return s.stern ? 0 : s.anzahl && s.anzahl <= s.gesehen && !s.fehler ? 2 : 1; }

  /* Alle offenen Videos aller Abos in einer Liste, neueste zuerst (ab 1.23.0) */
  _offeneVideos() {
    const d = this._offene;
    if (!d) return this._folgenFehler ? this._hinweis("fehler", "mdi:alert-circle-outline", esc(this._folgenFehler)) : `<p class="leise">Videos werden geladen …</p>`;
    const worte = norm(this._aboSuche.trim()).split(/\s+/).filter(Boolean), stern = this._nurStern && d.videos.some((f) => f.stern);
    const alle = d.videos.filter((f) => (!stern || f.stern) && enthaelt(`${f.titel} ${f.abo}`, worte));
    if (!alle.length) return `<p class="leise">${worte.length ? "Kein passendes Video." : "Alles gesehen. Neue Videos erscheinen hier von selbst."}</p>`;
    const je = new Map(this._serien().map((s) => [s.id, s])), mehr = alle.length - this._offeneZeigen;
    const gemerkt = new Set([...(this._d.listen || []).flatMap((l) => l.ids), ...(this._d.schlange?.videos || []).map((v) => v.id)]);
    let letzte = "";
    const zeilen = alle.slice(0, this._offeneZeigen).map((f) => {
      const g = zeitraum(f.datum), n = g === letzte ? 0 : alle.filter((x) => zeitraum(x.datum) === g).length;
      letzte = g;
      return `${n ? `<h3 class="gruppe">${g} <span class="g-zahl" title="${zahl(n)} noch nicht gesehen">${zahl(n)}</span></h3>` : ""}${je.has(f.serie) ? this._offenZeile(je.get(f.serie), f, gemerkt) : ""}`;
    }).join("");
    return `<div class="folgen">${zeilen}</div>${mehr > 0 ? `<div class="knoepfe mitte"><button type="button" class="knopf flach klein" data-aktion="mehr-offene" data-pebs-weiter>${Math.min(mehr, 50)} weitere zeigen (noch ${zahl(mehr)})</button></div>` : ""}${d.anzahl > d.videos.length ? `<p class="leise">Hier stehen die neuesten ${zahl(d.videos.length)} von ${zahl(d.anzahl)} Videos.</p>` : ""}`;
  }

  _offenZeile(s, f, gemerkt) {
    const auf = this._auf === f.id, drin = gemerkt.has(f.id);
    return `<div class="folge${auf ? " auf" : ""}" data-video="${esc(f.id)}"><div class="z-reihe"><button type="button" class="zeile" data-aktion="auf" data-folge="${esc(f.id)}" aria-expanded="${auf}">
      <span class="klein-bild"><img src="${bild(f.id)}" alt="" loading="lazy"><i>${zeit(f.dauer)}</i>${this._balken(f)}</span>
      <span class="z-text"><b>${f.stelle ? `<span class="marke">Angefangen</span>` : ""}${esc(f.titel)}</b><small>${f.stern ? `<span class="stern">★</span> ` : ""}${esc(f.abo)} · ${datum(f.datum)}${f.stelle ? ` · ${dauerText(f)}` : ""}</small></span></button>
      <button type="button" class="plus" data-aktion="folge" data-feld-name="gesehen" data-wert="1" data-serie="${esc(s.id)}" data-folge="${esc(f.id)}" aria-label="Als gesehen abhaken" title="Als gesehen abhaken"><ha-icon icon="mdi:check"></ha-icon></button>
      <button type="button" class="plus${drin ? " drin" : ""}" data-aktion="merken" data-serie="${esc(s.id)}" data-folge="${esc(f.id)}" aria-label="Zu Warteschlange oder Listen hinzufügen" title="Zu Warteschlange oder Listen hinzufügen"><ha-icon icon="${drin ? "mdi:playlist-check" : "mdi:plus"}"></ha-icon></button></div>${auf ? this._details(s, f, true) : ""}</div>`;
  }

  _abos() {
    if (!this._serien().length) return this._liste(null);
    const serien = this._tab === "serien", such = norm(this._aboSuche.trim());
    // Treffer der Suche, die im anderen Reiter stehen
    const dort = such ? this._serien().filter((s) => s.in_allen === serien && norm(s.name || s.link).includes(such)).length : 0;
    const mehr = dort ? `<div class="knoepfe mitte"><button type="button" class="knopf flach klein" data-aktion="bereich" data-wert="${serien ? "abos" : "serien"}"><ha-icon icon="mdi:arrow-right"></ha-icon><span>${zahl(dort)} Treffer unter „${serien ? "Abos" : "Serien"}“ zeigen</span></button></div>` : "";
    if (this._aboSort === "offen") return this._offeneVideos() + mehr;
    const liste = this._aboListe();
    if (!liste.length) return such ? `<p class="leise">${serien ? "Keine passende Serie." : "Kein passendes Abo."}</p>${mehr}` : this._hinweis("info", "mdi:information-outline", serien
      ? "<b>Noch keine Serie.</b><br>Hier stehen Abos, die nicht mitzählen sollen, z. B. eine lange Serie: Abo öffnen → Zahnrad → Haken „Mitspielen …“ ausschalten."
      : "Alle deine Abos stehen unter „Serien“.");
    const fertig = (s) => (s.fehler ? "Nicht geholt" : s.anzahl ? "Alles gesehen" : "Ohne Video");
    const gruppe = { name: buchstabe, video: (s) => (s.offen_neu ? zeitraum(s.offen_neu.datum) : fertig(s)), alt: (s) => (!s.offen_alt ? fertig(s) : vorTagen(s.offen_alt.datum) < 30 ? zeitraum(s.offen_alt.datum) : String(new Date(s.offen_alt.datum).getFullYear())), neu: () => "" }[this._aboSort];
    const teil = (n) => liste.filter((s) => this._aboTeil(s) === n), lieb = teil(0), normal = teil(1), alt = teil(2);
    const block = (titel, abos, chip = this._neuChip(abos)) => (abos.length ? `<h3 class="gruppe">${titel} ${chip}</h3>${abos.map((s) => this._aboZeile(s)).join("")}` : "");
    const auf = this._fertigAuf || !!this._aboSuche.trim(); // beim Suchen stehen alle Treffer offen da
    const klappe = (klasse, text) => `<button type="button" class="${klasse}" data-aktion="fertig-auf"${PebsKlappen.kopf(auf)} aria-expanded="${auf}">${text}</button>`;
    const gesehen = !alt.length ? "" : this._aboSuche.trim() ? block("Alles gesehen", alt, `<span class="g-zahl grau">${zahl(alt.length)}</span>`)
      : `<h3 class="gruppe fertig-kopf">${klappe("klappe", `<span>Alles gesehen <span class="g-zahl grau" title="${zahl(alt.length)} ${serien ? "Serien" : "Abos"} ohne neue Videos">${zahl(alt.length)}</span></span>`)}</h3>${auf ? `${alt.map((s) => this._aboZeile(s)).join("")}${PebsKlappen.fuss('data-aktion="fertig-auf"', "„Alles gesehen“ zuklappen")}` : ""}`;
    let letzte = "";
    return `<div class="abos">${block(`<span class="stern">★</span> ${serien ? "Lieblings-Serien" : "Lieblings-Abos"}`, lieb)}${lieb.length && normal.length && this._aboSort === "neu" ? `<h3 class="gruppe">${serien ? "Weitere Serien" : "Weitere Abos"} ${this._neuChip(normal)}</h3>` : ""}${normal.map((s) => { const g = gruppe(s), kopf = g !== letzte ? `<h3 class="gruppe">${esc(g)} ${this._neuChip(normal.filter((x) => gruppe(x) === g))}</h3>` : ""; letzte = g; return kopf + this._aboZeile(s); }).join("")}${gesehen}</div>${mehr}`;
  }

  /* Neue Videos der Abos mit Haken „Mitspielen“ – dieselbe Zählung wie die Zahl links im Menü (ab 1.17.0) */
  _neuChip(serien) {
    const n = serien.filter((s) => s.in_allen).reduce((x, s) => x + Math.max(0, s.anzahl - s.gesehen), 0);
    return n ? `<span class="g-zahl" title="${zahl(n)} noch nicht gesehen">${zahl(n)}</span>` : "";
  }

  /* Offene Folgen der Abos ohne „Mitspielen“: nur eine Anzahl, zählt nirgends mit – deshalb grau */
  _serienChip(serien) {
    const n = serien.filter((s) => !s.in_allen).reduce((x, s) => x + Math.max(0, s.anzahl - s.gesehen), 0);
    return n ? `<span class="g-zahl grau" title="${zahl(n)} noch nicht gesehen, zählt nicht mit">${zahl(n)}</span>` : "";
  }

  _aboZeile(s) {
    const offen = s.anzahl - s.gesehen, n = s[SORT_FOLGE[this._aboSort]] || s.neueste;
    const unten = s.fehler ? `<small class="rot">${esc(s.fehler)}</small>`
      : n ? `<small class="eine">${esc(n.titel)}</small><small>${datum(n.datum)}${offen ? ` · noch ${spanne(s.rest_sekunden)}` : ""}${this._aboSort === "neu" && s.hinzugefuegt ? ` · hinzugefügt ${datum(s.hinzugefuegt)}` : ""}</small>`
        : `<small>${s.holt || s.wartet ? (this._d.schluessel ? "Folgen werden geladen …" : "wartet auf den Schlüssel") : "Keine Folgen gefunden"}</small>`;
    return `<button type="button" class="zeile abo${offen ? " hat-neue" : ""}" data-aktion="serie" data-serie="${esc(s.id)}">
      <span class="klein-bild">${n ? `<img src="${bild(n.id)}" alt="" loading="lazy">` : ""}</span>
      <span class="z-text"><b>${s.stern ? `<span class="stern">★</span> ` : ""}${esc(s.name || s.link)} <span class="offen${offen && s.in_allen ? "" : " null"}" title="${zahl(offen)} nicht gesehen${offen && !s.in_allen ? " – ohne Haken „Mitspielen“, zählt oben nicht mit" : ""}">${zahl(offen)}</span></b>${unten}</span>
      <ha-icon icon="${s.holt ? "mdi:refresh" : "mdi:chevron-right"}"${s.holt ? ` class="dreht"` : ""}></ha-icon></button>`;
  }

  // ------------------------------------------------------------ Warteschlange

  _schlangeStart() {
    const alle = this._d.schlange?.videos || [], am = alle.filter((f) => f.da), r = this._d.reihe;
    if (!alle.length || r?.serie === "schlange") return "";
    const rest = alle.reduce((n, f) => n + Math.max(0, f.dauer - (f.gesehen ? 0 : f.stelle)), 0);
    return `<div class="reihe-start"><b>${alle.length === 1 ? "1 Video" : `${zahl(alle.length)} Videos`} in der Warteschlange</b><small>Zusammen ${spanne(rest)}${alle.length > GERAET_HOECHSTENS ? ` · auf diesem Gerät die ersten ${GERAET_HOECHSTENS}` : ""}</small>
      <div class="knoepfe">${am.length ? `<button type="button" class="knopf" data-pebs-ak data-aktion="s-start"><ha-icon icon="mdi:television-play"></ha-icon><span>Am Fernseher</span></button>` : ""}<a class="knopf flach" data-handy="|" href="${esc(ytReihe(alle))}" target="_blank" rel="noopener"><ha-icon icon="mdi:cellphone-play"></ha-icon><span>Auf diesem Gerät</span></a></div></div>`;
  }

  _schlangeLink() {
    return `<div class="reihe"><input type="text" inputmode="url" data-feld="s-link" data-start="" placeholder="YouTube-Link einfügen" aria-label="YouTube-Link"><button type="button" class="knopf klein" data-aktion="s-link" data-wert="ende">Ans Ende</button><button type="button" class="knopf flach klein" data-aktion="s-link" data-wert="naechste">Als Nächstes</button></div>`;
  }

  _schlange() {
    const { videos = [], weg = [] } = this._d.schlange || {};
    const zeilen = videos.map((f, i) => this._schlangeZeile(f, i, videos.length)).join("");
    return `${zeilen ? `<div class="folgen">${zeilen}</div><div class="knoepfe mitte"><button type="button" class="knopf flach klein" data-aktion="s-leeren"><ha-icon icon="mdi:playlist-remove"></ha-icon><span>Warteschlange leeren</span></button></div>`
      : `<p class="leise">Noch leer. Tippe in einem Abo auf das + neben einem Video oder füge oben einen Link ein.</p>`}${this._schlangeWeg(weg)}`;
  }

  _schlangeZeile(f, i, anzahl) {
    const auf = this._auf === f.id, dran = this._d.laeuft?.folge === f.id || (this._d.reihe?.serie === "schlange" && this._d.reihe.aktuell === f.id);
    const zug = this._zug?.id === f.id ? `<small class="${this._zug.art === "laeuft" ? "pebs-sp-laeuft" : this._zug.art === "fehler" ? "rot" : "gut-text"}">${esc(this._zug.text)}</small>` : "";
    return `<div class="folge sreihe${dran ? " neu" : ""}${auf ? " auf" : ""}"><div class="z-reihe"><button type="button" class="griff" data-griff="${esc(f.id)}" aria-label="Ziehen zum Verschieben" title="Ziehen zum Verschieben"><ha-icon icon="mdi:drag-horizontal-variant"></ha-icon></button><button type="button" class="zeile" data-aktion="auf" data-folge="${esc(f.id)}" aria-expanded="${auf}">
      <span class="klein-bild"><img src="${bild(f.id)}" alt="" loading="lazy" draggable="false"><i>${zeit(f.dauer)}</i>${this._balken(f)}</span>
      <span class="z-text"><b>${dran ? `<span class="marke">Läuft</span>` : ""}${esc(f.titel)}</b><small>${esc(f.abo)} · ${dauerText(f)}</small>${zug}</span></button>
      <button type="button" class="plus" data-aktion="s-weg" data-folge="${esc(f.id)}" aria-label="Herausnehmen" title="Herausnehmen"><ha-icon icon="mdi:close"></ha-icon></button></div>${auf ? this._schlangeDetails(f, i, anzahl) : ""}</div>`;
  }

  _schlangeDetails(f, i, anzahl) {
    const zu = `data-serie="${esc(f.serie)}" data-folge="${esc(f.id)}"`, weiter = f.stelle > 0 && !f.gesehen;
    const knopf = (aktion, mehr, icon, text, aus) => `<button type="button" class="knopf flach klein" data-aktion="${aktion}" ${zu} ${mehr}${aus ? " disabled" : ""}><ha-icon icon="${icon}"></ha-icon><span>${text}</span></button>`;
    return `<div class="details">${f.da ? "" : `<p class="leise">Das Video ist bei YouTube oder im Abo nicht mehr da. Am Fernseher wird es übersprungen.</p>`}${this._startKnoepfe({ id: f.serie }, f, "s-start", f.da)}
      <div class="knoepfe">${knopf("s-platz", `data-platz="1" data-wert="oben"`, "mdi:arrow-collapse-up", "Ganz nach oben", !i)}${knopf("s-platz", `data-platz="${i}" data-wert="hoch"`, "mdi:arrow-up", "Nach oben", !i)}${knopf("s-platz", `data-platz="${i + 2}" data-wert="runter"`, "mdi:arrow-down", "Nach unten", i === anzahl - 1)}${knopf("s-platz", `data-platz="${anzahl}" data-wert="ende"`, "mdi:arrow-collapse-down", "Ans Ende", i === anzahl - 1)}</div>
      <div class="knoepfe">${f.da && !f.gesehen ? knopf("folge", `data-feld-name="gesehen" data-wert="1"`, "mdi:check", "Gesehen") : ""}${this._d.serien.some((s) => s.id === f.serie) ? knopf("serie", "", "mdi:youtube-subscription", "Zum Abo") : ""}</div></div>`;
  }

  /* Papierkorb: Gesehenes und Herausgenommenes, das Neueste oben */
  _schlangeWeg(weg) {
    if (!weg.length) return "";
    const schub = weg.filter((f) => f.weg_am === weg[0].weg_am);
    const wann = (iso) => new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    return `<details class="erkl" data-offen="s-weg"${this._offen.has("s-weg") ? " open" : ""}><summary><ha-icon icon="mdi:history"></ha-icon><span>Zuletzt gesehen und entfernt (${zahl(weg.length)})</span></summary><div>
      ${schub.length > 1 ? `<div class="knoepfe"><button type="button" class="knopf flach klein" data-aktion="s-zurueck" data-alle="1"><ha-icon icon="mdi:undo"></ha-icon><span>Die letzten ${zahl(schub.length)} zurückholen</span></button></div>` : ""}
      ${weg.map((f) => `<div class="folge weg-zeile"><span class="klein-bild"><img src="${bild(f.id)}" alt="" loading="lazy"></span><span class="z-text"><b>${esc(f.titel)}</b><small>${esc(f.abo)} · ${f.grund === "gesehen" ? "gesehen" : "entfernt"} ${wann(f.weg_am)}</small></span><button type="button" class="knopf flach klein" data-aktion="s-zurueck" data-folge="${esc(f.id)}">Zurückholen</button></div>`).join("")}</div></details>`;
  }

  /* Zeile am Griff verschieben. Gespeichert wird erst beim Loslassen. */
  _ziehen(e) {
    const griff = e.composedPath().find((x) => x instanceof HTMLElement && x.classList.contains("griff"));
    if (!griff || e.button || this._zieht) return;
    const zeile = griff.closest(".sreihe"), alle = [...this.shadowRoot.querySelectorAll(".sreihe")], von = alle.indexOf(zeile);
    const box = PebsPosition.rollbar(this), roll = box.scrollTop, kopf = PebsPosition.kopf(this), start = e.clientY;
    const masse = alle.map((z) => { const r = z.getBoundingClientRect(); return { mitte: r.top + r.height / 2, hoehe: r.height }; });
    let y = start, nach = von, bildNr = 0;
    this._zieht = true;
    zeile.classList.add("zieht");
    try { griff.setPointerCapture(e.pointerId); } catch (_e) { /* ohne: Ereignisse kommen trotzdem, solange der Finger auf dem Griff ist */ }
    const legen = () => {
      const dy = y - start + box.scrollTop - roll, mitte = masse[von].mitte + dy, halb = masse[von].hoehe / 2;
      // Vorbei ist eine Zeile, sobald die gezogene ihre Mitte überdeckt
      nach = masse.filter((m, i) => i !== von && m.mitte < mitte + (i > von ? halb : -halb)).length;
      alle.forEach((z, i) => { z.style.transform = i === von ? `translateY(${dy}px)` : i > von && i <= nach ? `translateY(${-masse[von].hoehe}px)` : i < von && i >= nach ? `translateY(${masse[von].hoehe}px)` : ""; });
    };
    const rollen = () => { // am Rand des Bildschirms weiterrollen
      const unten = window.innerHeight - 70, oben = kopf + 50;
      const weit = y > unten ? Math.min(14, (y - unten) / 4) : y < oben ? -Math.min(14, (oben - y) / 4) : 0;
      if (weit && Math.abs(y - start) > 8) { box.scrollTop += weit; legen(); }
      bildNr = requestAnimationFrame(rollen);
    };
    bildNr = requestAnimationFrame(rollen);
    const bewegt = (ev) => { if (ev.pointerId === e.pointerId) { y = ev.clientY; legen(); } };
    const ende = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      cancelAnimationFrame(bildNr);
      griff.removeEventListener("pointermove", bewegt);
      for (const art of ["pointerup", "pointercancel", "lostpointercapture"]) griff.removeEventListener(art, ende);
      for (const z of alle) z.style.transform = "";
      zeile.classList.remove("zieht");
      this._zieht = false;
      const halt = PebsPosition.gebunden.get(this.shadowRoot);
      if (halt) { halt.loslassen(); halt.frei = Date.now() + 1500; } // die Zeile bleibt dort, wo man sie abgelegt hat
      if (ev.type === "pointerup" && nach !== von) this._ablegen(griff.dataset.griff, nach);
      else this._render();
    };
    griff.addEventListener("pointermove", bewegt);
    for (const art of ["pointerup", "pointercancel", "lostpointercapture"]) griff.addEventListener(art, ende);
  }

  async _ablegen(id, nach) {
    const videos = this._d.schlange.videos, i = videos.findIndex((f) => f.id === id);
    if (i >= 0) videos.splice(nach, 0, ...videos.splice(i, 1)); // sofort zeigen, dann speichern
    const zug = (this._zug = { id, text: "Wird gespeichert …", art: "laeuft" });
    this._render();
    try {
      await this._dienst("warteschlange", { aktion: "verschieben", folgen: [id], platz: nach + 1 });
      Object.assign(zug, { text: "✓ Gespeichert", art: "ok" });
    } catch (e) {
      Object.assign(zug, { text: `✗ Nicht gespeichert: ${e?.message || e}`, art: "fehler" });
      await this._laden();
    }
    this._render();
    setTimeout(() => { if (this._zug === zug) { this._zug = null; this._render(); } }, zug.art === "ok" ? 2500 : 6000);
  }

  // ------------------------------------------------------------ Eigene Playlists bei YouTube

  _plLeiste() {
    const d = this._ytPl;
    if (!d?.liste.length) return "";
    const chip = (aktion, id, text, an) => `<button type="button" class="chip${an ? " an" : ""}" data-aktion="${aktion}" data-wert="${id}" aria-pressed="${an}">${text}</button>`;
    const n = d.doppelt.length;
    return `<input id="plsuche" class="suchfeld" type="search" placeholder="Playlist suchen" aria-label="Playlist suchen" value="${esc(this._plSuche)}">
      <div class="chips sortieren"><span><ha-icon icon="mdi:sort"></ha-icon>Sortieren</span>${Object.entries(PL_SORTIERUNG).map(([id, text]) => chip("pl-sortieren", id, text, !this._plDoppelt && this._plSort === id)).join("")}${n ? chip("pl-doppelt", "1", `Vermutlich doppelt (${zahl(n)})`, this._plDoppelt) : ""}${chip("pl-wahl", "1", this._plWahl ? "Auswahl beenden" : "Mehrere auswählen", !!this._plWahl)}</div>
      <div class="auto"><span>${pebsStand(d.am)}</span>${d.konto.verbunden ? `<button type="button" class="knopf flach klein" data-pebs-ak${d.holt ? `="laeuft"` : ""} data-aktion="pl-holen"><ha-icon icon="mdi:refresh"></ha-icon><span>Aktualisieren</span></button>` : ""}</div>`;
  }

  _playlists() {
    const d = this._ytPl;
    if (!d) return this._folgenFehler ? this._hinweis("fehler", "mdi:alert-circle-outline", esc(this._folgenFehler)) : `<p class="leise">Playlists werden geladen …</p>`;
    const oben = `${d.fehler && d.konto.verbunden ? this._hinweis("fehler", "mdi:alert-circle-outline", esc(d.fehler)) : ""}${d.konto.verbunden && !d.konto.anmelden ? "" : this._plVerbinden(d.konto)}${this._plAuftraege(d)}`;
    const unten = `${this._plSicherungen(d)}${d.konto.verbunden ? `<div class="knoepfe mitte"><button type="button" class="knopf flach klein${this._wegFrage === "konto" ? " warnung" : ""}" data-aktion="konto-trennen"><ha-icon icon="mdi:link-off"></ha-icon><span>${this._wegFrage === "konto" ? "Wirklich trennen?" : "Google-Konto trennen"}</span></button></div>` : ""}`;
    if (!d.liste.length) return `${oben}${d.konto.verbunden ? `<p class="leise">${d.holt ? "Playlists werden bei YouTube geholt …" : "Keine eigenen Playlists gefunden."}</p>` : ""}${unten}`;
    const worte = norm(this._plSuche.trim()).split(/\s+/).filter(Boolean), passt = (p) => enthaelt(p.name, worte);
    if (this._plDoppelt) {
      const je = new Map(d.liste.map((p) => [p.id, p]));
      const gruppen = d.doppelt.map((g) => ({ ...g, alle: g.ids.map((i) => je.get(i)).filter(Boolean) })).filter((g) => g.alle.some(passt));
      return `${oben}${gruppen.length ? gruppen.map((g) => `<h3 class="gruppe">${g.gruende.map((x) => PL_GRUND[x]).join(", ").replace(/^./, (z) => z.toUpperCase())}</h3><div class="abos">${g.alle.map((p) => this._plZeile(p)).join("")}</div>${this._plZusammen(g.ids) || `<div class="knoepfe"><button type="button" class="knopf klein" data-aktion="pz" data-ids="${esc(g.ids.join(","))}"><ha-icon icon="mdi:call-merge"></ha-icon><span>Zusammenführen …</span></button><button type="button" class="knopf flach klein" data-aktion="pl-nicht" data-ids="${esc(g.ids.join(","))}">Nicht doppelt</button></div>`}`).join("") : `<p class="leise">Keine passende Playlist.</p>`}${d.ausgeblendet ? `<div class="knoepfe mitte"><button type="button" class="knopf flach klein" data-aktion="pl-wieder">${zahl(d.ausgeblendet)} ausgeblendete ${d.ausgeblendet === 1 ? "Gruppe" : "Gruppen"} wieder zeigen</button></div>` : ""}${unten}`;
    }
    const nachName = (a, b) => (buchstabe(a) === "0–9" ? 1 : 0) - (buchstabe(b) === "0–9" ? 1 : 0) || sortierName(a).localeCompare(sortierName(b), "de", { numeric: true });
    const liste = d.liste.filter(passt).sort({ name: nachName, anzahl: (a, b) => b.anzahl - a.anzahl || nachName(a, b), neu: (a, b) => b.angelegt.localeCompare(a.angelegt) }[this._plSort]);
    let letzte = "";
    const zeilen = liste.map((p) => { const g = this._plSort === "name" ? buchstabe(p) : "", kopf = g !== letzte ? `<h3 class="gruppe">${esc(g)}</h3>` : ""; letzte = g; return kopf + this._plZeile(p); }).join("");
    const w = this._plWahl;
    const mitWeg = d.liste.filter((p) => p.weg), weg = mitWeg.reduce((n, p) => n + p.weg, 0), raus = !w && weg && !this._plRausLaeuft() && d.konto.schreiben ? this._plFrageRaus([], weg, mitWeg.length) : "";
    if (w && this._plFrage?.art === "loeschen") return `${oben}${this._plFrageLoeschen(d)}${zeilen ? `<div class="abos">${zeilen}</div>` : ""}${unten}`;
    return `${oben}${raus}${w && w.size > 1 && this._plZusammen([...w]) || ""}${zeilen ? `<div class="abos">${zeilen}</div>` : `<p class="leise">Keine passende Playlist.</p>`}${unten}`;
  }

  /* Klebt unten am Bildrand, damit man nach dem Anhaken nicht nach oben rollen muss */
  _plWahlLeiste(d) {
    const w = this._plWahl, worte = norm(this._plSuche.trim()).split(/\s+/).filter(Boolean), liste = d.liste.filter((p) => enthaelt(p.name, worte));
    if (!w || this._plFrage || this._pz) return "";
    return `<div class="auswahl"><b>${zahl(w.size)} ausgewählt</b><div class="knoepfe"><button type="button" class="knopf klein" data-aktion="pz" data-ids="${esc([...w].join(","))}"${w.size < 2 ? " disabled" : ""}><ha-icon icon="mdi:call-merge"></ha-icon><span>Zusammenführen …</span></button>${d.konto.schreiben ? `<button type="button" class="knopf klein" data-aktion="pl-frage" data-wert="loeschen" data-ids="${esc([...w].join(","))}"${w.size ? "" : " disabled"}><ha-icon icon="mdi:delete-outline"></ha-icon><span>Löschen …</span></button>` : ""}<button type="button" class="knopf flach klein" data-aktion="pl-alle" data-ids="${esc(liste.map((p) => p.id).join(","))}">${liste.length && liste.every((p) => w.has(p.id)) ? "Keine" : worte.length ? "Alle Treffer" : "Alle"} auswählen</button></div></div>`;
  }

  /* Rückfrage bzw. Zusammenführen steht über der Liste */
  _plZeigen() { PebsPosition.zeigen(this.shadowRoot.querySelector("#inhalt .pz, #leiste .pz"), { ganz: true }); }

  _plRausLaeuft() { return this._ytPl.auftraege.some((a) => a.art === "raus" && a.stand !== "fertig"); }

  _plTage(n) { const t = Math.ceil(n / 180); return t > 1 ? ` Wegen des Tageslimits von YouTube dauert das etwa ${zahl(t)} Tage.` : ""; }

  _plFrageLoeschen(d) {
    const alle = this._plFrage.ids.map((i) => d.liste.find((p) => p.id === i)).filter(Boolean), n = alle.length, videos = alle.reduce((s, p) => s + p.anzahl, 0);
    return `<section class="pz"><h3>${n === 1 ? "Diese Playlist" : `Diese ${zahl(n)} Playlists`} bei YouTube löschen?</h3><ul>${alle.map((p) => `<li>${esc(p.name)} <small>(${zahl(p.anzahl)} ${p.anzahl === 1 ? "Video" : "Videos"})</small></li>`).join("")}</ul>
      <p class="leise">Zusammen ${zahl(videos)} ${videos === 1 ? "Video" : "Videos"}. Vorher sichert Home Assistant den Inhalt, unter „Gelöschte Playlists“ lassen sie sich neu anlegen.${this._plTage(n)}</p>
      <div class="knoepfe"><button type="button" class="knopf warnung" data-aktion="pl-ja"${n ? "" : " disabled"}><ha-icon icon="mdi:delete-outline"></ha-icon><span>${n === 1 ? "1 Playlist" : `${zahl(n)} Playlists`} löschen</span></button><button type="button" class="knopf flach klein" data-aktion="pl-nein">Nicht löschen</button></div></section>`;
  }

  /* Hinweis mit Knopf, nach dem Antippen die Rückfrage. ids leer: alle Playlists */
  _plFrageRaus(ids, n, listen) {
    const was = n === 1 ? "1 nicht mehr verfügbares Video" : `${zahl(n)} nicht mehr verfügbare Videos`, wo = ids.length ? "" : ` in ${listen === 1 ? "1 Playlist" : `${zahl(listen)} Playlists`}`, f = this._plFrage;
    if (f?.art !== "raus" || f.ids.join() !== ids.join()) return `<div class="auto"><span><b>${was}</b>${wo}</span><button type="button" class="knopf klein" data-aktion="pl-frage" data-wert="raus" data-ids="${esc(ids.join(","))}"><ha-icon icon="mdi:broom"></ha-icon><span>${n === 1 ? "Entfernen" : "Alle entfernen"} …</span></button></div>`;
    return `<section class="pz"><h3>${was}${wo} entfernen?</h3>
      <p class="leise">Das sind Videos, die bei YouTube gelöscht oder auf privat gestellt wurden. Vor dem Entfernen fragt Home Assistant bei YouTube noch einmal nach. Zurückholen lassen sie sich danach nicht, alle anderen Videos bleiben.${this._plTage(n)}</p>
      <div class="knoepfe"><button type="button" class="knopf warnung" data-aktion="pl-ja"><ha-icon icon="mdi:broom"></ha-icon><span>${n === 1 ? "Entfernen" : "Alle entfernen"}</span></button><button type="button" class="knopf flach klein" data-aktion="pl-nein">Nicht entfernen</button></div></section>`;
  }

  _plZeile(p) {
    const w = !this._plDoppelt && this._plWahl, an = !!w && w.has(p.id);
    return `<button type="button" class="zeile abo${an ? " gewaehlt" : ""}" data-aktion="${w ? "pl-waehlen" : "playlist"}" data-serie="${esc(p.id)}"${w ? ` aria-pressed="${an}"` : ""}><span class="klein-bild">${p.bild && p.anzahl ? `<img src="${esc(p.bild)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}</span>
      <span class="z-text"><b>${esc(p.name)}</b><small>${zahl(p.anzahl)} ${p.anzahl === 1 ? "Video" : "Videos"} · ${PL_SICHT[p.sicht] || "privat"} · angelegt ${datum(p.angelegt)}${p.weg ? ` · ${zahl(p.weg)} nicht mehr verfügbar` : ""}</small></span><ha-icon icon="${w ? (an ? "mdi:checkbox-marked" : "mdi:checkbox-blank-outline") : "mdi:chevron-right"}"></ha-icon></button>`;
  }

  _plLeisteEine(p) {
    return `<div class="auto"><span>${zahl(p.anzahl)} ${p.anzahl === 1 ? "Video" : "Videos"} · ${PL_SICHT[p.sicht] || "privat"} · angelegt ${datum(p.angelegt)}</span><a class="knopf flach klein" href="https://www.youtube.com/playlist?list=${encodeURIComponent(p.id)}" target="_blank" rel="noopener"><ha-icon icon="mdi:open-in-new"></ha-icon><span>Bei YouTube öffnen</span></a></div>
      ${this._ytPl.konto.schreiben ? `<div class="reihe"><input type="text" maxlength="150" data-feld="plname-${esc(p.id)}" data-start="${esc(p.name)}" value="${esc(p.name)}" aria-label="Name der Playlist"><button type="button" class="knopf klein" data-aktion="pl-name" data-serie="${esc(p.id)}">Umbenennen</button><button type="button" class="knopf flach klein${this._wegFrage === p.id ? " warnung" : ""}" data-aktion="pl-loeschen" data-serie="${esc(p.id)}">${this._wegFrage === p.id ? "Wirklich bei YouTube löschen?" : "Löschen"}</button></div>${p.weg && !this._plRausLaeuft() ? this._plFrageRaus([p.id], p.weg) : ""}` : ""}
      ${this._ytPl.auftraege.some((a) => ["raus", "videos"].includes(a.art) && a.quellen.includes(p.id)) ? this._plAuftraege({ auftraege: this._ytPl.auftraege.filter((a) => ["raus", "videos"].includes(a.art) && a.quellen.includes(p.id)) }) : ""}
      <input id="suche" class="suchfeld" type="search" placeholder="Video suchen" aria-label="Video suchen" value="${esc(this._suche)}">
      ${this._ytPl.konto.schreiben && p.anzahl ? `<div class="chips"><button type="button" class="chip${this._pvWahl ? " an" : ""}" data-aktion="pv-wahl" aria-pressed="${!!this._pvWahl}">${this._pvWahl ? "Auswahl beenden" : "Mehrere auswählen"}</button></div>` : ""}`;
  }

  /* Videos der offenen Playlist mit Schlüssel, passend zur Suche. Ein Video kann mehrmals drinstehen. */
  _pvListe(p) {
    if (this._plVoll?.id !== p.id) return [];
    const worte = norm(this._suche.trim()).split(/\s+/).filter(Boolean), zahl = new Map(), geht = new Set(this._plVoll.geht || []);
    return this._plVoll.videos.map((v) => { const n = zahl.get(v.id) || 0, key = `${v.id}#${n}`; zahl.set(v.id, n + 1); return { ...v, key, geht: geht.has(key) }; }).filter((v) => enthaelt(`${v.titel} ${v.kanal}`, worte));
  }

  _pvWahlLeiste(p) {
    const w = this._pvWahl;
    if (!w || this._plFrage) return "";
    const frei = this._pvListe(p).filter((v) => !v.geht);
    return `<div class="auswahl"><b>${zahl(w.size)} ausgewählt</b><div class="knoepfe"><button type="button" class="knopf klein" data-aktion="pl-frage" data-wert="videos" data-ids="${esc([...w].join(","))}"${w.size ? "" : " disabled"}><ha-icon icon="mdi:playlist-remove"></ha-icon><span>Entfernen …</span></button><button type="button" class="knopf flach klein" data-aktion="pv-alle">${frei.length && frei.every((v) => w.has(v.key)) ? "Keine" : this._suche.trim() ? "Alle Treffer" : "Alle"} auswählen</button></div></div>`;
  }

  _pvFrage(p) {
    const ids = new Set(this._plFrage.ids), zahlen = new Map(), alle = this._plVoll.videos.filter((v) => { const n = zahlen.get(v.id) || 0; zahlen.set(v.id, n + 1); return ids.has(`${v.id}#${n}`); }), n = alle.length;
    return `<section class="pz"><h3>${n === 1 ? "Dieses Video" : `Diese ${zahl(n)} Videos`} aus „${esc(p.name)}“ entfernen?</h3><ul>${alle.slice(0, 15).map((v) => `<li>${v.da ? esc(v.titel) : "Nicht mehr verfügbares Video"}</li>`).join("")}${n > 15 ? `<li>und ${zahl(n - 15)} weitere</li>` : ""}</ul>
      <p class="leise">Sie verschwinden nur aus dieser Playlist, bei YouTube selbst bleiben die Videos. Eine Sicherung gibt es dafür nicht.${this._plTage(n)}</p>
      <div class="knoepfe"><button type="button" class="knopf warnung" data-aktion="pl-ja" data-serie="${esc(p.id)}"${n ? "" : " disabled"}><ha-icon icon="mdi:playlist-remove"></ha-icon><span>${n === 1 ? "1 Video" : `${zahl(n)} Videos`} entfernen</span></button><button type="button" class="knopf flach klein" data-aktion="pl-nein">Nicht entfernen</button></div></section>`;
  }

  _plVideos(p) {
    if (this._plVoll?.id !== p.id) return this._folgenFehler ? this._hinweis("fehler", "mdi:alert-circle-outline", esc(this._folgenFehler)) : `<p class="leise">Videos werden geladen …</p>`;
    const worte = norm(this._suche.trim()).split(/\s+/).filter(Boolean);
    const w = this._pvWahl, frage = this._plFrage?.art === "videos" ? this._pvFrage(p) : "";
    const alle = this._pvListe(p), schlange = new Set((this._d.schlange?.videos || []).map((v) => v.id));
    if (!alle.length) return `<p class="leise">${worte.length ? "Kein passendes Video." : "Diese Playlist ist leer."}</p>`;
    if (w) return `${frage}<div class="abos">${alle.slice(0, this._anzahl).map((v) => { const an = w.has(v.key); return `<button type="button" class="zeile abo${an ? " gewaehlt" : ""}" data-aktion="pv-waehlen" data-folge="${esc(v.key)}" aria-pressed="${an}"${v.geht ? " disabled" : ""}><span class="klein-bild">${v.da ? `<img src="${bild(v.id)}" alt="" loading="lazy">` : ""}</span><span class="z-text"><b>${v.da ? esc(v.titel) : "Nicht mehr verfügbares Video"}</b><small>${esc(v.kanal)}${v.geht ? `${v.kanal ? " · " : ""}wird entfernt` : ""}</small></span><ha-icon icon="${v.geht ? "mdi:timer-sand" : an ? "mdi:checkbox-marked" : "mdi:checkbox-blank-outline"}"></ha-icon></button>`; }).join("")}</div>${this._mehr(alle.length)}`;
    return `<div class="folgen">${alle.slice(0, this._anzahl).map((v) => `<div class="folge weg-zeile"><span class="klein-bild">${v.da ? `<img src="${bild(v.id)}" alt="" loading="lazy">` : ""}</span><span class="z-text"><b>${v.da ? esc(v.titel) : "Nicht mehr verfügbares Video"}</b><small>${esc(v.kanal)}${v.geht ? `${v.kanal ? " · " : ""}wird entfernt` : ""}</small></span>${v.da ? `<button type="button" class="plus${schlange.has(v.id) ? " drin" : ""}" data-aktion="pl-schlange" data-folge="${esc(v.id)}" aria-label="Ans Ende der Warteschlange" title="Ans Ende der Warteschlange"><ha-icon icon="${schlange.has(v.id) ? "mdi:playlist-check" : "mdi:playlist-plus"}"></ha-icon></button>` : ""}</div>`).join("")}</div>${this._mehr(alle.length)}`;
  }

  _plAuftraege(d) {
    return d.auftraege.map((a) => {
      const was = { neu: "wird neu angelegt", loeschen: "wird gelöscht", raus: "wird aufgeräumt", videos: "wird aufgeräumt" }[a.art] || "wird zusammengeführt", fertig = a.gesamt - a.offen;
      const text = a.stand === "fertig" ? (a.fehler ? `Fertig, aber: ${esc(a.fehler)}` : a.art === "neu" ? "Neu angelegt" : a.art === "loeschen" ? "Gelöscht" : a.art === "videos" ? `${a.gesamt === 1 ? "1 Video" : `${zahl(a.gesamt)} Videos`} entfernt` : a.art === "raus" ? `${a.gesamt === 1 ? "1 nicht mehr verfügbares Video" : `${zahl(a.gesamt)} nicht mehr verfügbare Videos`} entfernt` : a.loeschen ? "Zusammengeführt, die übrigen sind gelöscht" : "Zusammengeführt")
        : a.stand === "fehler" ? `Angehalten: ${esc(a.fehler)}` : a.stand === "wartet" ? `${esc(a.fehler)} Weiter geht es von selbst ${zeitpunkt(a.weiter_ab)}.` : `${zahl(fertig)} von ${zahl(a.gesamt)} ${{ loeschen: "Playlists gelöscht", raus: "Videos entfernt", videos: "Videos entfernt" }[a.art] || "Videos eingefügt"}`;
      return `<div class="laeuft auftrag"><ha-icon icon="${a.stand === "fertig" ? (a.fehler ? "mdi:alert-circle-outline" : "mdi:check-circle") : a.stand === "laeuft" ? "mdi:sync" : "mdi:pause-circle"}"${a.stand === "laeuft" ? ` class="dreht"` : ""}></ha-icon><div><b>${esc(a.name)}</b><small>${a.stand === "laeuft" ? `${was} · ` : ""}${text}</small></div>
        <div class="knoepfe">${a.stand === "fehler" ? `<button type="button" class="knopf flach klein" data-aktion="pl-nochmal" data-auftrag="${esc(a.id)}">Noch einmal</button>` : ""}<button type="button" class="knopf flach klein" data-aktion="pl-abbrechen" data-auftrag="${esc(a.id)}">${a.stand === "fertig" ? "Ausblenden" : "Abbrechen"}</button></div></div>`;
    }).join("");
  }

  /* Zusammenführen vorbereiten. Bei YouTube ändert erst der letzte Knopf etwas, und der steht erst nach der Vorschau da. */
  _plZusammen(ids) {
    const z = this._pz;
    if (!z || z.ids.join() !== ids.join()) return "";
    const alle = z.ids.map((i) => this._ytPl.liste.find((p) => p.id === i)).filter(Boolean), v = z.vorschau, quellen = z.ids.filter((i) => i !== z.ziel && !z.ohne.has(i));
    const zu = `<button type="button" class="knopf flach klein" data-aktion="pz-zu">Schließen</button>`;
    if (!this._ytPl.konto.schreiben) return `<section class="pz"><h3>Schreibrecht nötig</h3><p>Bisher darf Home Assistant deine Playlists nur lesen. Zum Zusammenführen und Löschen musst du dich einmal neu bei Google anmelden und das Verwalten erlauben. Geändert wird danach nur, was du hier bestätigst.</p><div class="knoepfe"><button type="button" class="knopf klein" data-aktion="konto-schreiben"><ha-icon icon="mdi:link"></ha-icon><span>Schreibrecht erlauben</span></button>${zu}</div></section>`;
    const zeilen = alle.map((p) => `<div class="pz-zeile"><span><b>${esc(p.name)}</b> <small>${zahl(p.anzahl)} ${p.anzahl === 1 ? "Video" : "Videos"}</small></span>${p.id === z.ziel ? `<span class="marke">bleibt</span>` : `<button type="button" class="chip" data-aktion="pz-ziel" data-serie="${esc(p.id)}">Diese behalten</button><button type="button" class="chip${z.ohne.has(p.id) ? "" : " an"}" data-aktion="pz-ohne" data-serie="${esc(p.id)}" aria-pressed="${!z.ohne.has(p.id)}">${z.ohne.has(p.id) ? "nicht dabei" : "✓ dabei"}</button>`}</div>`).join("");
    const m = quellen.length;
    const vorschau = v ? `<div class="hinweis"><ha-icon icon="mdi:information-outline"></ha-icon><div><b>${v.dazu.length === 1 ? "1 Video kommt" : `${zahl(v.dazu.length)} Videos kommen`} dazu</b>${v.schon ? `, ${zahl(v.schon)} ${v.schon === 1 ? "ist" : "sind"} schon drin` : ""}.${v.verloren && z.loeschen ? ` ${zahl(v.verloren)} bei YouTube nicht mehr ${v.verloren === 1 ? "verfügbares Video fällt" : "verfügbare Videos fallen"} weg.` : ""}${v.tage > 1 ? ` Wegen des Tageslimits von YouTube dauert das etwa ${zahl(v.tage)} Tage.` : ""}
        ${v.dazu.length ? `<details data-offen="pz-dazu"${this._offen.has("pz-dazu") ? " open" : ""}><summary>Diese Videos ansehen</summary><ul>${v.dazu.map((x) => `<li>${esc(x.titel)}</li>`).join("")}</ul></details>` : ""}</div></div>
      <div class="knoepfe"><button type="button" class="knopf" data-aktion="pz-los"><ha-icon icon="mdi:call-merge"></ha-icon><span>${z.loeschen ? `Zusammenführen und ${m === 1 ? "1 Playlist" : `${zahl(m)} Playlists`} löschen` : "Zusammenführen"}</span></button>${zu}</div>`
      : `<div class="knoepfe"><button type="button" class="knopf klein" data-aktion="pz-vorschau"${m ? "" : " disabled"}>Vorschau</button>${zu}</div>`;
    return `<section class="pz"><h3>Zusammenführen</h3>${zeilen}
      <label>Name danach <input type="text" maxlength="150" data-feld="pz-name" data-start="${esc(z.name)}" value="${esc(z.name)}"></label>
      <div class="chips"><button type="button" class="chip${z.loeschen ? " an" : ""}" data-aktion="pz-loeschen" aria-pressed="${z.loeschen}">${z.loeschen ? "✓ " : ""}Übrige danach löschen</button></div>
      <p class="leise">${z.loeschen ? "Gelöscht wird erst, wenn alle Videos nachweislich angekommen sind. Vorher sichert Home Assistant den Inhalt." : "Die übrigen Playlists bleiben unverändert stehen."}</p>${vorschau}</section>`;
  }

  _plSicherungen(d) {
    if (!d.sicherungen.length) return "";
    return `<details class="erkl" data-offen="pl-sicher"${this._offen.has("pl-sicher") ? " open" : ""}><summary><ha-icon icon="mdi:history"></ha-icon><span>Gelöschte Playlists (${zahl(d.sicherungen.length)})</span></summary><div>${d.sicherungen.map((s) => `<div class="folge weg-zeile"><span class="z-text"><b>${esc(s.name)}</b><small>${zahl(s.anzahl)} ${s.anzahl === 1 ? "Video" : "Videos"} · gelöscht ${zeitpunkt(s.am)}</small></span>${d.konto.schreiben ? `<button type="button" class="knopf flach klein" data-aktion="pl-neu" data-sicherung="${esc(s.id)}">Neu anlegen</button>` : ""}</div>`).join("")}</div></details>`;
  }

  async _plAendern(aktion, mehr = {}) {
    const r = await this._hass.callWS({ type: `${DOMAIN}/playlist_aendern`, aktion, ...mehr });
    this._ytPl = r.playlists;
    return r.ergebnis;
  }

  /* Anmeldung bei Google in einem eigenen Tab – die Karte sieht nie ein Passwort */
  _plVerbinden(k) {
    if (k.anmelden) {
      return `<section><h3>Bei Google bestätigen</h3><ol><li><a href="${esc(k.anmelden)}" target="_blank" rel="noopener"><b>Anmeldung bei Google öffnen</b></a>, das Konto wählen und den Zugriff auf YouTube erlauben.</li>
        <li>Danach kommt eine Seite wie <b>„Website nicht erreichbar“</b>. Das ist richtig so.</li><li>Oben in die Adresszeile tippen, die <b>ganze Adresse kopieren</b> (sie beginnt mit 127.0.0.1) und hier einfügen:</li></ol>
        <div class="reihe"><input type="text" inputmode="url" autocomplete="off" data-feld="konto-adresse" data-start="" placeholder="http://127.0.0.1:43110/?…" aria-label="Kopierte Adresse"><button type="button" class="knopf klein" data-aktion="konto-fertig">Fertig</button></div>
        <div class="knoepfe"><button type="button" class="knopf flach klein" data-aktion="konto-abbrechen">Abbrechen</button></div></section>`;
    }
    const offen = this._offen.has("konto-anleitung") || !k.eingetragen;
    return `<section><h3>Google-Konto verbinden</h3>${k.fehler ? this._hinweis("fehler", "mdi:alert-circle-outline", esc(k.fehler)) : ""}
      <p>Damit Home Assistant deine YouTube-Playlists lesen kann. Ändern oder löschen kann es damit nichts, solange du das nicht eigens erlaubst.</p>
      ${k.eingetragen ? `<div class="knoepfe"><button type="button" class="knopf" data-aktion="konto-verbinden" data-wert="alt"><ha-icon icon="mdi:link"></ha-icon><span>Neu verbinden</span></button></div>` : ""}
      <details data-offen="konto-anleitung"${offen ? " open" : ""}><summary>${k.eingetragen ? "Anderen Zugang eintragen" : "So legst du den Zugang an (etwa 5 Minuten, einmalig)"}</summary><ol>
      <li><a href="https://console.cloud.google.com/auth/overview/personal" target="_blank" rel="noopener">„Persönlicher Modus“ bei Google öffnen</a>, mit dem Google-Konto deiner Playlists. „Neues Projekt erstellen“ stehen lassen.</li>
      <li>Als Anwendungstyp <b>„Desktopanwendung“</b> wählen und erstellen.</li>
      <li><a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener">YouTube Data API v3</a> öffnen, oben das neue Projekt „personal-mode-app“ auswählen und <b>Aktivieren</b> drücken.</li>
      <li>Client-ID und Clientschlüssel hier einfügen. Google zeigt den Schlüssel nur einmal.</li></ol>
      <label>Client-ID <input type="text" autocomplete="off" data-feld="client_id" data-start="" placeholder="….apps.googleusercontent.com"></label>
      <label>Clientschlüssel <input type="password" autocomplete="off" data-feld="client_secret" data-start=""></label>
      <div class="knoepfe"><button type="button" class="knopf" data-aktion="konto-verbinden"><ha-icon icon="mdi:link"></ha-icon><span>Verbinden</span></button></div></details></section>`;
  }

  async _konto(aktion, mehr = {}) {
    this._ytPl = await this._hass.callWS({ type: `${DOMAIN}/konto`, aktion, ...mehr });
    this._render();
    return true;
  }

  // ------------------------------------------------------------ Eigene Listen

  _neueListe(feld, text) {
    return `<div class="reihe"><input type="text" maxlength="60" data-feld="${feld}" data-start="" placeholder="Neue Liste, z. B. Später ansehen" aria-label="Name der neuen Liste"><button type="button" class="knopf klein" data-aktion="liste-neu" data-von="${feld}">${text}</button></div>`;
  }

  _listenUebersicht() {
    const zeilen = this._listen().map((l) => `<button type="button" class="zeile abo" data-aktion="liste" data-serie="${esc(l.id)}">
      <span class="klein-bild">${l.neueste ? `<img src="${bild(l.neueste.id)}" alt="" loading="lazy">` : ""}</span>
      <span class="z-text"><b>${esc(l.name)}</b><small>${l.anzahl ? `${zahl(l.anzahl)} ${l.anzahl === 1 ? "Video" : "Videos"} · ${zahl(l.offen)} nicht gesehen` : "Noch leer"}</small>${l.neueste ? `<small class="eine">Zuletzt: ${esc(l.neueste.titel)}</small>` : ""}</span>
      <ha-icon icon="mdi:chevron-right"></ha-icon></button>`).join("");
    return `${zeilen ? `<div class="abos">${zeilen}</div>` : `<p class="leise">Noch keine Liste. Lege hier eine an oder tippe in einem Abo auf das + neben einem Video.</p>`}${this._neueListe("liste-neu", "Anlegen")}`;
  }

  _listenEinstellungen(l) {
    return `<section class="abo-opt"><h3>Diese Liste</h3><label>Name <input type="text" maxlength="60" data-feld="listenname-${esc(l.id)}" data-start="${esc(l.name)}" value="${esc(l.name)}"></label>
      <div class="knoepfe"><button type="button" class="knopf klein" data-aktion="liste-name" data-liste="${esc(l.id)}">Speichern</button><button type="button" class="knopf flach klein${this._wegFrage === l.id ? " warnung" : ""}" data-aktion="liste-weg" data-liste="${esc(l.id)}">${this._wegFrage === l.id ? "Wirklich löschen?" : "Liste löschen"}</button></div><p class="leise">Beim Löschen bleiben die Videos in ihren Abos.</p></section>`;
  }

  _listenLeiste(l) {
    if (!l.anzahl) return "";
    const chip = (aktion, id, text, an) => `<button type="button" class="chip${an ? " an" : ""}" data-aktion="${aktion}" data-wert="${id}" aria-pressed="${an}">${text}</button>`;
    return `<div class="leiste"><div class="chips">${[["alle", `Alle ${zahl(l.anzahl)}`], ["offen", `Offen ${zahl(l.offen)}`], ["gesehen", `Gesehen ${zahl(l.anzahl - l.offen)}`]].map(([id, text]) => chip("filter", id, text, this._filter === id)).join("")}</div>
      <input id="suche" class="suchfeld" type="search" placeholder="Video suchen" aria-label="Video suchen" value="${esc(this._suche)}"></div>
      <div class="chips sortieren"><span><ha-icon icon="mdi:sort"></ha-icon>Sortieren</span>${Object.entries(LISTEN_SORTIERUNG).map(([id, text]) => chip("listen-sortieren", id, text, this._listenSort === id)).join("")}</div>`;
  }

  _listenVideos(l) {
    if (!l.anzahl) return `<p class="leise">Noch leer. Tippe in einem Abo auf das + neben einem Video.</p>`;
    if (this._listenVoll?.id !== l.id) return this._folgenFehler ? this._hinweis("fehler", "mdi:alert-circle-outline", esc(this._folgenFehler)) : `<p class="leise">Videos werden geladen …</p>`;
    const such = norm(this._suche.trim()), worte = such.split(/\s+/).filter(Boolean);
    const alle = this._listenVoll.videos.filter((f) => (this._filter === "alle" || f.gesehen === (this._filter === "gesehen")) && (!such || enthaelt(`${f.titel} ${f.abo}`, worte)));
    if (this._listenSort === "dazu") alle.reverse(); // gespeichert in der Reihenfolge des Hinzufügens
    else alle.sort((a, b) => a.datum.localeCompare(b.datum) * (this._listenSort === "neu" ? -1 : 1));
    if (!alle.length) return `<p class="leise">${such ? "Kein passendes Video." : "Hier ist nichts."}</p>`;
    return `<div class="folgen">${this._zeilen(alle, (f, gemerkt) => this._zeile({ id: f.serie }, f, gemerkt, l))}</div>${this._mehr(alle.length)}`;
  }

  _listenDetails(l, s, f) {
    const zu = `data-serie="${esc(s.id)}" data-folge="${esc(f.id)}"`;
    const knopf = (aktion, mehr, icon, text) => `<button type="button" class="knopf flach klein" data-aktion="${aktion}" ${zu} ${mehr}><ha-icon icon="${icon}"></ha-icon><span>${text}</span></button>`;
    return `<div class="details">${f.da ? this._startKnoepfe(s, f) : `<p class="leise">Das Video ist in keinem deiner Abos mehr. Am Fernseher lässt es sich deshalb nicht starten.</p><div class="knoepfe"><a class="knopf flach" href="${esc(ytLink(f))}" target="_blank" rel="noopener"><ha-icon icon="mdi:cellphone-play"></ha-icon><span>Auf diesem Gerät</span></a></div>`}
      <div class="knoepfe">${f.da ? knopf("folge", `data-feld-name="gesehen" data-wert="${f.gesehen ? 0 : 1}"`, f.gesehen ? "mdi:eye-off-outline" : "mdi:check", f.gesehen ? "Wieder offen" : "Gesehen") : ""}
      ${f.da ? knopf("s-dazu", `data-wert="naechste"`, "mdi:playlist-play", "Als Nächstes") : ""}
      ${knopf("aus-liste", `data-liste="${esc(l.id)}"`, "mdi:playlist-remove", "Aus der Liste nehmen")}${f.da ? knopf("serie", "", "mdi:youtube-subscription", "Zum Abo") : ""}</div></div>`;
  }

  _auswahlLeiste() {
    const n = this._auswahl.size;
    return `<div class="auswahl"><b>${zahl(n)} ausgewählt</b><div class="knoepfe"><button type="button" class="knopf klein" data-aktion="auswahl-merken"${n ? "" : " disabled"}><ha-icon icon="mdi:playlist-plus"></ha-icon><span>Hinzufügen</span></button><button type="button" class="knopf flach klein" data-aktion="auswahl">Beenden</button></div></div>`;
  }

  _fensterInhalt() {
    const { ids } = this._fenster, listen = this._listen();
    const drin = ids.every((i) => this._d.schlange?.videos.some((v) => v.id === i));
    const s = (wert, icon, text) => `<button type="button" class="knopf${wert === "naechste" ? "" : " flach"}" data-aktion="s-dazu" data-wert="${wert}"><ha-icon icon="${icon}"></ha-icon><span>${text}</span></button>`;
    return `<div class="f-kopf"><b>${ids.length === 1 ? "Video" : `${zahl(ids.length)} Videos`} hinzufügen</b><button type="button" class="knopf flach klein" data-aktion="fenster-zu">Fertig</button></div>
      <h3>Warteschlange</h3>${drin ? `<p class="leise">${ids.length === 1 ? "Steht" : "Stehen"} schon in der Warteschlange.</p>` : ""}<div class="knoepfe">${s("naechste", "mdi:playlist-play", "Als Nächstes")}${s("ende", "mdi:playlist-plus", "Ans Ende")}</div>
      <h3>Meine Listen</h3>${listen.length ? `<input id="listensuche" class="suchfeld" type="search" placeholder="Liste suchen" aria-label="Liste suchen" value="${esc(this._fenster.suche || "")}"><p class="leise">Antippen fügt hinzu, noch einmal antippen nimmt wieder heraus.</p><div class="f-listen">${listen.map((l) => {
        const drin = ids.filter((i) => l.ids.includes(i)).length;
        return `<button type="button" class="f-liste" data-aktion="in-liste" data-liste="${esc(l.id)}"${this._listePasst(l.name) ? "" : " hidden"} aria-pressed="${drin === ids.length}"><ha-icon icon="${drin === ids.length ? "mdi:checkbox-marked" : drin ? "mdi:minus-box-outline" : "mdi:checkbox-blank-outline"}"></ha-icon><span>${esc(l.name)}</span></button>`;
      }).join("")}</div><p class="leise keine"${listen.some((l) => this._listePasst(l.name)) ? " hidden" : ""}>Keine Liste mit diesem Namen.</p>` : ""}${this._neueListe("liste-neu-fenster", "Anlegen und hinzufügen")}`;
  }

  _listePasst(name) { return enthaelt(name, norm(this._fenster?.suche || "").split(/\s+/).filter(Boolean)); }

  /* Beim Tippen nur ein- und ausblenden – neu gezeichnet würde das Suchfeld den Cursor verlieren */
  _listenFiltern() {
    let da = false;
    for (const l of this.shadowRoot.querySelectorAll("#fenster .f-liste")) { l.hidden = !this._listePasst(l.textContent); da ||= !l.hidden; }
    const keine = this.shadowRoot.querySelector("#fenster .keine");
    if (keine) keine.hidden = da;
  }

  _fensterZu() {
    const fertig = this._fenster?.geaendert;
    this._fenster = null;
    this.shadowRoot.activeElement?.blur?.();
    if (fertig) this._auswahl = null; // erledigt – Auswahl aufheben
    this._render();
  }

  // ------------------------------------------------------------ Ein Abo

  _aboEinstellungen(s) {
    const admin = !!this._hass.user?.is_admin, start = s.start_ab && this._folgen(s)?.find((f) => f.id === s.start_ab);
    const feld = (name, wert, mehr = "") => `<input type="text" data-feld="${name}-${esc(s.id)}" data-start="${esc(wert)}" value="${esc(wert)}" ${mehr}>`;
    return `<section class="abo-opt"><h3>Einstellungen für dieses Abo</h3><label>Name ${feld("name", s.name)}</label>
      <label>Auslassen, wenn im Titel steht ${feld("ohne_worte", s.ohne_worte.join(", "), `placeholder="z. B. Trailer, Umbau"`)}</label>
      <label class="haken"><input type="checkbox" data-feld="shorts-${esc(s.id)}" data-start="${s.shorts}"${s.shorts ? " checked" : ""}> Shorts mitzählen</label>
      <label class="haken"><input type="checkbox" data-feld="in_allen-${esc(s.id)}" data-start="${s.in_allen}"${s.in_allen ? " checked" : ""}> Mitspielen, wenn alle Abos nacheinander laufen, oben in der Übersicht mitzählen und dort bei „Alle als gesehen markieren“ dabei sein. Ohne Haken steht das Abo im Reiter „Serien“.</label>
      <p>${s.start_ab ? `Serie beginnt mit <b>${esc(start ? start.titel : "gewählter Folge")}</b>.` : "Die Serie beginnt mit der ersten Folge. Eine andere wählst du bei der Folge mit „Serie beginnt hier“."}</p>
      <div class="knoepfe"><button type="button" class="knopf klein" data-aktion="serie-speichern" data-serie="${esc(s.id)}">Speichern</button>
      ${s.start_ab ? `<button type="button" class="knopf flach klein" data-aktion="serienstart" data-serie="${esc(s.id)}" data-folge="">Mit der ersten Folge beginnen</button>` : ""}
      ${admin ? `<button type="button" class="knopf flach klein" data-aktion="serie-weg" data-serie="${esc(s.id)}">${this._wegFrage === s.id ? "Wirklich entfernen?" : "Abo entfernen"}</button>` : ""}</div></section>`;
  }

  _tvAn() { const z = this._hass?.states?.[this._d?.tv?.start]?.state; return !!z && !["off", "standby", "unavailable", "unknown"].includes(z); }

  /* Was gerade läuft, dazu die Fernbedienung – die gibt es, solange der Fernseher an ist */
  _laeuft() {
    const l = this._d.laeuft, r = this._d.reihe, an = this._tvAn();
    if (!l && !an) return "";
    const knopf = (daten, icon, text, mehr = "") => `<button type="button" class="knopf flach klein" ${daten} title="${text}"${mehr}><ha-icon icon="${icon}"></ha-icon><span>${text}</span></button>`;
    const kopf = l ? `<ha-icon icon="${l.spielt ? "mdi:play-circle" : "mdi:pause-circle"}"></ha-icon><div><small>${l.spielt ? "Läuft gerade am Fernseher" : "Angehalten am Fernseher"}</small><b>${esc(l.titel)}</b><small>${l.geschaetzt ? "ca. " : ""}${zeit(l.stelle)} von ${zeit(l.dauer)} · noch ${zeit(l.dauer - l.stelle)}</small></div>`
      : `<ha-icon icon="mdi:television"></ha-icon><div><b>Fernseher ist an</b></div>`;
    // Ohne Nachbarn (kommen erst mit der nächsten ganzen Ansicht) bleiben die Knöpfe benutzbar
    const vor = r ? r.vorherige : l?.nachbarn?.vorherige !== "", nach = r ? !!r.naechste : l?.nachbarn?.naechste !== "";
    const wechsel = (richtung, icon, text, geht) => knopf(`data-pebs-ak data-aktion="wechseln" data-wert="${richtung}"`, icon, text, geht ? "" : " disabled");
    const folgen = l ? `<div class="fb">${wechsel("vorherige", "mdi:skip-previous", "Vorherige", vor)}${knopf(`data-aktion="pause"`, l.spielt ? "mdi:pause" : "mdi:play", l.spielt ? "Pause" : "Weiter")}${wechsel("naechste", "mdi:skip-next", "Nächste", nach)}</div>` : "";
    return `<div class="laeuft fern">${kopf}${folgen}${an ? `<div class="fb">${this._ton()}${knopf(`data-aktion="tv-aus"`, "mdi:power", "TV aus")}</div>` : ""}</div>`;
  }

  /* Was gerade in der YouTube-App auf Handy oder Tablet läuft; „Am Fernseher“ macht an der gemeldeten Stelle weiter */
  _handys() {
    return (this._d.handys?.laeuft || []).map((h) => `<div class="laeuft fern"><ha-icon icon="${h.spielt ? "mdi:cellphone-play" : "mdi:cellphone"}"></ha-icon><div><small>${h.spielt ? "Läuft gerade auf" : "Angehalten auf"} ${esc(h.name)}</small><b>${esc(h.titel)}</b><small>zuletzt gemeldet ${zeit(h.stelle)} von ${zeit(h.dauer)}</small></div><div class="fb"><button type="button" class="knopf flach klein" data-pebs-ak data-aktion="start" data-serie="${esc(h.serie)}" data-folge="${esc(h.folge)}"><ha-icon icon="mdi:television-play"></ha-icon><span>Am Fernseher weiter</span></button></div></div>`).join("");
  }

  /* Lautstärke: Prozent nur, wenn das Gerät sie auch meldet und annimmt (nur Tasten: kein echter Wert) */
  _ton() {
    const z = this._hass.states?.[this._d.tv.ton], a = z?.attributes || {}, kann = (n) => !!((a.supported_features || 0) & n);
    if (!z || z.state === "unavailable" || !(kann(4) || kann(1024))) return "";
    const rund = (wert, icon, text, an) => `<button type="button" class="knopf flach klein rund${an ? " an" : ""}" data-aktion="ton" data-wert="${wert}" title="${text}" aria-label="${text}"><ha-icon icon="${icon}"></ha-icon></button>`;
    const wert = a.is_volume_muted ? "Stumm" : kann(4) && typeof a.volume_level === "number" ? `${Math.round(a.volume_level * 100)} %` : "Ton";
    return `<span class="ton">${kann(8) ? rund("stumm", a.is_volume_muted ? "mdi:volume-off" : "mdi:volume-high", a.is_volume_muted ? "Ton wieder an" : "Stumm", a.is_volume_muted) : ""}${rund("leiser", "mdi:minus", "Leiser")}<b>${wert}</b>${rund("lauter", "mdi:plus", "Lauter")}</span>`;
  }

  _balken(f) { return f.stelle > 0 && !f.gesehen ? `<span class="balken"><span style="width:${Math.min(100, (f.stelle / f.dauer) * 100).toFixed(1)}%"></span></span>` : ""; }

  _weiter(s, folgen) {
    if (s.fehler) return this._hinweis("fehler", "mdi:alert-circle-outline", `<b>${esc(s.name || s.link)}:</b> ${esc(s.fehler)}`);
    const f = folgen.find((x) => x.id === s.naechste);
    const stand = s.anzahl ? `<p class="leise">${zahl(s.gesehen)} von ${zahl(s.anzahl)} Folgen gesehen · noch ${spanne(s.rest_sekunden)}</p>` : "";
    if (!f) return s.anzahl ? stand + this._hinweis("gut", "mdi:check-circle", "<b>Alles gesehen.</b> Neue Folgen erscheinen hier von selbst.") : "";
    const l = this._d.laeuft;
    if (l && l.folge === f.id) return stand;
    return `${stand}<div class="weiter"><div class="gross"><img src="${bild(f.id)}" alt="" loading="lazy">${this._balken(f)}</div><div class="w-text"><small>${f.stelle ? "Weiterschauen" : "Nächste Folge"} · Folge ${f.nr}</small><b>${esc(f.titel)}</b><small>${datum(f.datum)} · ${dauerText(f)}</small>${this._startKnoepfe(s, f)}</div></div>`;
  }

  /* Beide Ziele nebeneinander, das auf diesem Gerät bevorzugte zuerst und gefüllt; „Von vorn“ gehört zum bevorzugten */
  _startKnoepfe(s, f, aktion = "start", tv = true) {
    const zu = `data-serie="${esc(s.id)}" data-folge="${esc(f.id)}"`, handy = `data-handy="${esc(`${s.id}|${f.id}`)}"`;
    const weiter = f.stelle > 0 && !f.gesehen, ab = weiter ? ` ab ${f.geschaetzt ? "ca. " : ""}${zeit(f.stelle)}` : "";
    const hier = this._ort === "geraet" || !tv;
    const amTv = (flach, vorn, icon, text) => `<button type="button" class="knopf${flach ? " flach" : ""}" data-pebs-ak data-aktion="${aktion}"${vorn ? ` data-vorn="1"` : ""} ${zu}><ha-icon icon="${icon}"></ha-icon><span>${text}</span></button>`;
    const amGeraet = (flach, vorn, icon, text) => `<a class="knopf${flach ? " flach" : ""}" ${handy} href="${esc(ytLink(f, vorn || f.gesehen))}" target="_blank" rel="noopener"><ha-icon icon="${icon}"></ha-icon><span>${text}</span></a>`;
    const ziele = [tv ? amTv(hier, false, "mdi:television-play", `Am Fernseher${ab}`) : "", amGeraet(!hier, false, "mdi:cellphone-play", `Auf diesem Gerät${ab}`)];
    if (hier) ziele.reverse();
    return `<div class="knoepfe">${ziele.join("")}${weiter ? (hier ? amGeraet : amTv)(true, true, "mdi:skip-backward", "Von vorn") : ""}</div>`;
  }

  _leiste(s, folgen) {
    const offen = s.anzahl - s.gesehen, weg = folgen.filter((f) => f.weg).length;
    const knopf = (id, text) => `<button type="button" class="chip${this._filter === id ? " an" : ""}" data-aktion="filter" data-wert="${id}">${text}</button>`;
    return `<div class="leiste"><div class="chips">${knopf("alle", `Alle ${zahl(s.anzahl)}`)}${knopf("offen", `Offen ${zahl(offen)}`)}${knopf("gesehen", `Gesehen ${zahl(s.gesehen)}`)}${weg ? knopf("weg", `Ausgelassen ${zahl(weg)}`) : ""}</div>
      <input id="suche" class="suchfeld" type="search" placeholder="Folge suchen" aria-label="Folge suchen" value="${esc(this._suche)}"></div>
      <div class="chips sortieren"><span><ha-icon icon="mdi:sort"></ha-icon>Sortieren</span>${reihenfolgen(s).map(([id, text]) => `<button type="button" class="chip${s.reihenfolge === id ? " an" : ""}" data-aktion="sortieren" data-serie="${esc(s.id)}" data-wert="${id}" aria-pressed="${s.reihenfolge === id}">${text}</button>`).join("")}</div><div class="knoepfe">${offen ? this._alleKnopf(s.id, offen) : ""}${s.gesehen ? this._alleKnopf(s.id, s.gesehen, true) : ""}<button type="button" class="knopf flach klein${this._auswahl ? " an" : ""}" data-aktion="auswahl" aria-pressed="${!!this._auswahl}"><ha-icon icon="mdi:checkbox-multiple-marked-outline"></ha-icon><span>${this._auswahl ? "Auswahl beenden" : "Mehrere auswählen"}</span></button></div>`;
  }

  _liste(s, folgen) {
    if (!s) {
      return this._hinweis("", "mdi:youtube", `<b>Noch kein Abo.</b><br>Füge in den Einstellungen den Link zu einem YouTube-Kanal, einer Playlist oder einem Video ein.<div class="knoepfe"><button type="button" class="knopf klein" data-aktion="tab">Einstellungen öffnen</button></div>`);
    }
    if (!folgen) return this._folgenFehler ? this._hinweis("fehler", "mdi:alert-circle-outline", esc(this._folgenFehler)) : `<p class="leise">Folgen werden geladen …</p>`;
    if (!folgen.length) {
      if (!this._d.schluessel) return this._hinweis("", "mdi:key-outline", `<b>„${esc(s.name || s.link)}“ ist vorgemerkt.</b><br>Es fehlt noch der kostenlose YouTube-Schlüssel, dann wird die Folgenliste geladen.<div class="knoepfe"><button type="button" class="knopf klein" data-aktion="tab">Schlüssel eintragen</button></div>`);
      return s.fehler ? "" : `<p class="leise">${s.holt || s.wartet ? "Folgen werden geladen …" : "Keine Folgen gefunden."}</p>`;
    }
    const such = norm(this._suche.trim()), worte = such.split(/\s+/).filter(Boolean);
    const texte = this._texte?.serie === s.id && this._texte.suche === this._suche.trim() ? this._texte : null;
    const wo = (f) => f.weg ? "weg" : f.gesehen ? "gesehen" : "offen";
    const treffer = such ? folgen.filter((f) => enthaelt(f.titel, worte) || (texte && f.id in texte.treffer)) : folgen;
    // „Alle“: Offenes und Gesehenes gemeinsam in der eingestellten Reihenfolge, Ausgelassenes bleibt für sich
    const alle = treffer.filter((f) => this._filter === "alle" ? !f.weg : wo(f) === this._filter);
    if (this._filter === "gesehen" && s.reihenfolge !== "datum_neu") alle.reverse(); // zuletzt Gesehenes nach oben
    const kopf = such ? this._suchKopf(s, treffer, alle.length, texte, wo) : "";
    if (!alle.length) return kopf || `<p class="leise">Hier ist nichts.</p>`;
    return `${kopf}<div class="folgen">${this._zeilen(alle, (f, gemerkt) => this._zeile(s, f, gemerkt, null, such && !enthaelt(f.titel, worte) ? texte?.treffer[f.id] : ""))}</div>${this._mehr(alle.length)}`;
  }

  /* Über den Treffern: Anzahl, Treffer unter den anderen Filtern, Stand der Beschreibungen, Suche bei YouTube */
  _suchKopf(s, treffer, hier, texte, wo) {
    const namen = { alle: "Alle", offen: "Offen", gesehen: "Gesehen", weg: "Ausgelassen" };
    const mehr = (this._filter === "alle" ? ["weg"] : ["offen", "gesehen", "weg"].filter((id) => id !== this._filter)).map((id) => [id, treffer.filter((f) => wo(f) === id).length]).filter(([, n]) => n);
    const lang = this._suche.trim().length >= 3;
    const stand = !lang ? "Ab 3 Zeichen werden auch die Beschreibungen durchsucht."
      : !texte ? "Beschreibungen werden durchsucht …"
        : texte.fehler ? `Beschreibungen nicht durchsucht: ${esc(texte.fehler)}`
          : `Gesucht in Titeln und Beschreibungen.${texte.fehlen ? ` ${zahl(texte.fehlen)} Beschreibungen werden noch geladen.` : ""}`;
    return `<div class="suchkopf"><p><b>${hier ? `${zahl(hier)} Treffer` : "Kein Treffer"} unter „${namen[this._filter]}“</b> <small>${stand}</small></p><div class="chips">${mehr.map(([id, n]) => `<button type="button" class="chip" data-aktion="filter" data-wert="${id}">${zahl(n)} unter „${namen[id]}“</button>`).join("")}${s.art === "kanal" && s.kanal_id ? `<a class="chip" href="https://www.youtube.com/channel/${encodeURIComponent(s.kanal_id)}/search?query=${encodeURIComponent(this._suche.trim())}" target="_blank" rel="noopener">Im Kanal bei YouTube suchen</a>` : ""}</div></div>`;
  }

  _zeilen(alle, zeile) {
    const gemerkt = new Set([...(this._d.listen || []).flatMap((l) => l.ids), ...(this._d.schlange?.videos || []).map((v) => v.id)]);
    return alle.slice(0, this._anzahl).map((f) => zeile(f, gemerkt)).join("");
  }

  _mehr(anzahl) {
    const mehr = anzahl - this._anzahl;
    return `${mehr > 0 ? `<div class="knoepfe mitte"><button type="button" class="knopf flach klein" data-aktion="mehr" data-pebs-weiter>${Math.min(mehr, 50)} weitere zeigen (noch ${zahl(mehr)})</button></div>` : ""}`;
  }

  /* Eine Folge; liste: Zeile in einer eigenen Liste */
  _zeile(s, f, gemerkt, liste, fund = "") {
    const wahl = !liste && this._auswahl, an = !!wahl && wahl.has(f.id), auf = !wahl && this._auf === f.id;
    const icon = wahl ? (an ? "mdi:checkbox-marked" : "mdi:checkbox-blank-outline") : f.gesehen ? "mdi:check-circle" : "";
    const neu = this._filter === "alle" && !f.gesehen; // nur dort stehen Offenes und Gesehenes gemischt
    return `<div class="folge${neu ? " neu" : ""}${auf ? " auf" : ""}${an ? " gewaehlt" : ""}${f.gesehen ? " fertig" : ""}"><div class="z-reihe"><button type="button" class="zeile" data-aktion="${wahl ? "waehlen" : "auf"}" data-folge="${esc(f.id)}"${wahl ? ` aria-pressed="${an}"` : `${PebsKlappen.kopf(auf)} aria-expanded="${auf}"`}>
      <span class="klein-bild"><img src="${bild(f.id)}" alt="" loading="lazy"><i>${zeit(f.dauer)}</i>${this._balken(f)}</span>
      <span class="z-text"><b>${neu ? `<span class="marke">${f.stelle ? "Angefangen" : "Neu"}</span>` : ""}${f.nr && !liste ? `${f.nr}. ` : ""}${esc(f.titel)}</b><small>${liste ? `${esc(f.abo)} · ` : ""}${datum(f.datum)} · ${dauerText(f)}${f.weg && !liste ? ` · ausgelassen: ${esc(f.weg)}` : ""}</small>${fund ? `<small class="fund">Beschreibung: ${esc(fund)}</small>` : ""}</span>
      ${icon ? `<ha-icon icon="${icon}"></ha-icon>` : ""}</button>${wahl ? "" : `<button type="button" class="plus${gemerkt.has(f.id) ? " drin" : ""}" data-aktion="merken" data-serie="${esc(s.id)}" data-folge="${esc(f.id)}" aria-label="Zu Warteschlange oder Listen hinzufügen" title="Zu Warteschlange oder Listen hinzufügen"><ha-icon icon="${gemerkt.has(f.id) ? "mdi:playlist-check" : "mdi:plus"}"></ha-icon></button>`}</div>${auf ? `${liste ? this._listenDetails(liste, s, f) : this._details(s, f)}${PebsKlappen.fuss(`data-aktion="auf" data-folge="${esc(f.id)}"`)}` : ""}</div>`;
  }

  _details(s, f, gemischt = false) {
    const knopf = (daten, icon, text) => `<button type="button" class="knopf flach klein" data-aktion="folge" data-serie="${esc(s.id)}" data-folge="${esc(f.id)}" ${daten}><ha-icon icon="${icon}"></ha-icon><span>${text}</span></button>`;
    return `<div class="details">${this._startKnoepfe(s, f)}<div class="knoepfe">
      <button type="button" class="knopf flach klein" data-aktion="s-dazu" data-wert="naechste" data-serie="${esc(s.id)}" data-folge="${esc(f.id)}"><ha-icon icon="mdi:playlist-play"></ha-icon><span>Als Nächstes</span></button>
      ${f.weg ? knopf(`data-feld-name="uebersprungen" data-wert="0"`, "mdi:playlist-plus", "In die Serie aufnehmen") : `${knopf(`data-feld-name="gesehen" data-wert="${f.gesehen ? 0 : 1}"`, f.gesehen ? "mdi:eye-off-outline" : "mdi:check", f.gesehen ? "Wieder offen" : "Gesehen")}
      ${f.gesehen || gemischt ? "" : knopf(`data-feld-name="bis_hier_gesehen" data-wert="1"`, "mdi:check-all", s.reihenfolge === "datum_neu" ? "Diese und ältere gesehen" : "Bis hier alles gesehen")}
      ${knopf(`data-feld-name="uebersprungen" data-wert="1"`, "mdi:playlist-remove", "Auslassen")}`}
      ${gemischt ? `<button type="button" class="knopf flach klein" data-aktion="serie" data-serie="${esc(s.id)}"><ha-icon icon="mdi:youtube-subscription"></ha-icon><span>Zum Abo</span></button>` : s.start_ab === f.id ? "" : `<button type="button" class="knopf flach klein" data-aktion="serienstart" data-serie="${esc(s.id)}" data-folge="${esc(f.id)}"><ha-icon icon="mdi:flag-outline"></ha-icon><span>Serie beginnt hier</span></button>`}</div>
      <div class="stelle"><label>Aufgehört bei <input type="text" inputmode="text" size="7" data-feld="stelle-${esc(f.id)}" data-start="${f.stelle ? zeit(f.stelle) : ""}" value="${f.stelle ? zeit(f.stelle) : ""}" placeholder="12:34"></label>
      <button type="button" class="knopf flach klein" data-aktion="stelle" data-serie="${esc(s.id)}" data-folge="${esc(f.id)}">Speichern</button></div></div>`;
  }

  // ------------------------------------------------------------ Einstellungen

  _einstellungen() {
    const d = this._d, admin = !!this._hass.user?.is_admin;
    const wahl = (name, wert, liste, leer) => `<select data-feld="${name}" data-start="${esc(wert)}">${leer ? `<option value="">${leer}</option>` : ""}${liste.map(([id, t]) => `<option value="${esc(id)}"${id === wert ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
    const offen = (n) => `data-offen="${n}"${this._offen.has(n) ? " open" : ""}`;
    const schluessel = `<section><h3>YouTube-Schlüssel</h3>${d.schluessel ? `<p class="gut-text"><ha-icon icon="mdi:check-circle"></ha-icon> Eingetragen</p>` : `<p>Mit dem kostenlosen Schlüssel holt Home Assistant die Folgenlisten bei YouTube.</p>`}
      ${admin ? `<div class="reihe"><input type="password" autocomplete="off" data-feld="schluessel" data-start="" placeholder="${d.schluessel ? "Neuen Schlüssel eintragen" : "Schlüssel einfügen"}" aria-label="YouTube-Schlüssel"><button type="button" class="knopf klein" data-aktion="schluessel">Speichern</button></div>` : "<p>Eintragen kann ihn nur ein Administrator.</p>"}
      <details ${offen("anleitung")}><summary>So bekommst du den Schlüssel (etwa 5 Minuten)</summary><ol>
      <li><a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Google Cloud öffnen</a>, mit deinem Google-Konto anmelden und ein Projekt anlegen, z. B. „Home Assistant YouTube“.</li>
      <li><a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener">YouTube Data API v3</a> öffnen, oben das Projekt prüfen und <b>Aktivieren</b> drücken.</li>
      <li><a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener">Anmeldedaten</a> öffnen → <b>Anmeldedaten erstellen</b> → <b>API-Schlüssel</b>. Bei „API-Einschränkungen“ nur „YouTube Data API v3“ auswählen.</li>
      <li>Den Schlüssel kopieren, oben einfügen und speichern.</li></ol></details></section>`;
    const tv = d.tv, tvListe = (l) => l.map((x) => [x.id, `${x.name} (${x.id})`]);
    return `${schluessel}<section><h3>Neues Abo</h3>
      <div class="reihe"><input type="text" inputmode="url" data-feld="link" data-start="" placeholder="Link zu Kanal, Playlist oder Video" aria-label="YouTube-Link"><button type="button" class="knopf klein" data-aktion="hinzu">Hinzufügen</button></div>
      <p class="leise">Name, Filter und Entfernen findest du in jedem Abo oben rechts über das Zahnrad.</p></section>
      <section><h3>Fernseher</h3><label>Starten über (Android TV Remote) ${wahl("tv_start", tv.start, tvListe(tv.auswahl_start), "bitte wählen")}</label>
      <label>Stelle lesen über (Google Cast) ${wahl("tv_status", tv.status, tvListe(tv.auswahl_status), "bitte wählen")}</label>
      <label>Lautstärke regeln über ${wahl("tv_ton", tv.ton === tv.start ? "" : tv.ton, tvListe(tv.auswahl_ton.filter((x) => x.id !== tv.start)), "Fernseher selbst")}</label>
      ${admin ? `<div class="knoepfe"><button type="button" class="knopf klein" data-aktion="tv">Speichern</button></div>` : ""}</section>
      ${this._handyWahl(admin)}
      <section><h3>Abspielen auf</h3><p>Dieser Knopf steht bei jeder Folge vorn und ist farbig, „Von vorn“ gehört dazu:</p><div class="chips">${Object.entries(ORT).map(([id, text]) => `<button type="button" class="chip${this._ort === id ? " an" : ""}" data-aktion="ort" data-wert="${id}" aria-pressed="${this._ort === id}">${text}</button>`).join("")}</div><p class="leise">Gilt sofort und nur für dieses Gerät. Der andere Knopf steht immer daneben.</p></section>
      <section><h3>Standardansicht</h3><p>Beim Öffnen zeigt ein Abo diese Folgen:</p><div class="chips">${Object.entries(FILTER).map(([id, text]) => `<button type="button" class="chip${d.filter === id ? " an" : ""}" data-aktion="standard" data-wert="${id}" aria-pressed="${d.filter === id}"${admin ? "" : " disabled"}>${text}</button>`).join("")}</div><p class="leise">Gilt für alle Abos und auf allen Geräten.${admin ? "" : " Ändern kann das nur ein Administrator."}</p></section>
      ${this._config?.serie ? "" : `<section><h3>Zurück zur Übersicht</h3><p>„Alle Abos“ führt in der Liste zurück an diese Stelle:</p><div class="chips">${Object.entries(RUECKSPRUNG).map(([id, text]) => `<button type="button" class="chip${this._ruecksprung === id ? " an" : ""}" data-aktion="ruecksprung" data-wert="${id}" aria-pressed="${this._ruecksprung === id}">${text}</button>`).join("")}</div><p class="leise">Gilt sofort und nur für dieses Gerät.</p></section>`}`;
  }

  _handyWahl(admin) {
    const h = this._d.handys || { auswahl: [], gewaehlt: [] };
    const zeilen = h.auswahl.map((x) => { const an = h.gewaehlt.includes(x.id); return `<label class="haken"><input type="checkbox" data-feld="handy-${esc(x.id)}" data-start="${an}"${an ? " checked" : ""}${admin ? "" : " disabled"}> ${esc(x.name)}${x.da ? "" : " (Sensor fehlt)"}</label>`; }).join("");
    return `<section><h3>Handys und Tablets</h3><p>Von diesen Geräten kommt die Stelle aus der YouTube-App von selbst zurück:</p>${zeilen || `<p class="leise">Noch kein Gerät mit eingeschaltetem Sensor „Media session“.</p>`}
      ${admin && zeilen ? `<div class="knoepfe"><button type="button" class="knopf klein" data-aktion="handys">Speichern</button></div>` : ""}
      <p class="leise">Fehlt ein Gerät? Dort in der Home-Assistant-App unter Einstellungen → Companion App → Sensoren verwalten „Media session“ einschalten und den Benachrichtigungszugriff erlauben.</p></section>`;
  }

  _erklaerungen(nur) {
    const e = (id, titel, html) => nur && !nur.includes(id) ? "" : `<details class="erkl" data-offen="e-${id}"${this._offen.has(`e-${id}`) ? " open" : ""}><summary><ha-icon icon="mdi:information-outline"></ha-icon><span>${titel}</span></summary><div>${html}</div></details>`;
    return e("neu", "Fragezeichen und Zahnrad (neu in 1.26)", `<ul>
      <li>Alle Erklärungen stehen jetzt hinter dem <b>Fragezeichen</b> rechts über der Karte – immer nur die zur Ansicht, die gerade offen ist (Übersicht, ein Abo, Warteschlange, Listen, Playlists), und darunter „Allgemein“.</li>
      <li>Das <b>Zahnrad</b> daneben öffnet die Einstellungen direkt unter der Zeile; die Ansicht darunter bleibt stehen. Das Zahnrad in der Kopfzeile der Übersicht gibt es nicht mehr, das Zahnrad im Abo (Name, Filter, Entfernen) bleibt.</li>
      <li>Nur die beiden Zeichen öffnen. Der Bereich ist grün (Erklärungen) bzw. blau (Einstellungen) umrandet und lässt sich oben und unten über die Zeile mit dem Pfeil schließen.</li>
      <li>Jede aufklappbare Zeile zeigt rechts einen Doppelpfeil und reagiert auf ganzer Breite; offen steht an ihrem Ende „Zuklappen“.</li>
      <li><b>Neu in 1.28:</b> Folgen und „Alles gesehen“ haben rechts den Doppelpfeil, reagieren auf ganzer Breite und haben unten die Zeile „Zuklappen“.</li>
      <li><b>Neu in 1.26.1:</b> Alles, was sich auf- und zuklappen lässt, ist hinterlegt – zugeklappt grau, aufgeklappt hellgrün (in den Einstellungen hellblau), und zwar die Zeile oben und die Zeile „Zuklappen“ unten. Seit 1.26.2 sind diese Zeilen schmaler. Seit 1.26.3 stehen in den Einstellungen keine feinen Trennlinien mehr zwischen den Abschnitten – die grauen Balken der Überschriften trennen schon. Seit 1.26.4 steht die Versionsnummer nicht mehr unten in den Erklärungen, sondern rechts in der Kopfzeile, links neben dem Pfeil. Seit 1.26.5 gibt es in den Einstellungen keinen Leerraum mehr vor den Überschriften-Balken.</li></ul>`)
      + e("ort", "Am Fernseher oder auf diesem Gerät? (neu in 1.22)", `<ul>
      <li>Bei jeder Folge stehen beide Knöpfe nebeneinander: <b>Am Fernseher</b> und <b>Auf diesem Gerät</b>. Ist sie angefangen, steht bei beiden die Stelle dabei, z. B. „ab 0:56“ – beide machen dort weiter.</li>
      <li>Welcher vorn steht, stellst du unter Zahnrad → „Abspielen auf“ ein, für jedes Handy und Tablet einzeln.</li></ul>`)
      + e("abos", "Übersicht der Abos", `<ul>
      <li><b>Einzelne Videos (neu in 1.23):</b> zeigt statt der Abos alle noch nicht gesehenen Videos untereinander, das neueste zuerst, nach „Heute“, „Gestern“ usw. gruppiert. ✓ hakt ein Video ab (10 Minuten lang zurücknehmbar), + legt es in die Warteschlange oder eine Liste, Antippen zeigt die Startknöpfe. Es sind dieselben Videos, die die große Zahl oben zählt.</li>
      <li><b>Lieblings-Abos (neu in 1.23):</b> Der Stern oben im Abo stellt es in jeder Sortierung an den Anfang. Bei „Einzelne Videos“ lassen sich nur die Videos der Lieblings-Abos zeigen.</li>
      <li><b>Reiter „Serien“ (neu in 1.24):</b> Abos ohne den Haken „Mitspielen“ stehen nicht mehr unten in der Liste, sondern oben neben „Abos“ in einem eigenen Reiter, mit eigener Sortierung. Die graue Zahl dort sind ihre offenen Folgen; sie zählen im Menü und bei „Abos“ nicht mit. Verschieben: Abo öffnen → Zahnrad → „Mitspielen …“ aus- oder einschalten und speichern. Die Suche zeigt unten an, wenn es im anderen Reiter Treffer gibt.</li>
      <li><b>Alles gesehen (neu in 1.23):</b> Abos ohne neue Videos sind unter „Alles gesehen“ zusammengeklappt; Antippen klappt sie auf, das merkt sich dieses Gerät. Beim Suchen werden sie immer mit angezeigt.</li>
      <li><b>Bilder groß ansehen (neu in 1.27):</b> Zwei Finger auf einem Vorschaubild oder Kanalbild auseinanderziehen – es öffnet groß, mit Zoom und „Drucken“. Ein einzelner Tipp macht weiter dasselbe wie immer. Am Rechner: Strg halten und am Mausrad drehen. Die Videos selbst laufen am Fernseher oder in der YouTube-App, darauf hat diese Karte keinen Einfluss (in der App am Handy vergrößern zwei Finger im Vollbild). Braucht den peBs Assistenten (ab 1.124).</li>
      <li><b>Volle Breite (neu in 1.25):</b> Die Karte nutzt immer die ganze Breite des Fensters – am Handy, am Tablet und am Rechner. Sie ist nicht mehr auf eine feste Breite begrenzt und steht nicht mehr schmal in der Mitte.</li>
      <li><b>Nach einem Neustart (neu in 1.20.1):</b> Neu geholt wird erst, wenn Home Assistant fertig gestartet ist – ein paar Minuten danach ist alles aktuell. So hält das Einlesen den Start nicht auf.</li>
      <li><b>Zuletzt aktualisiert (neu in 1.18):</b> Beim ⟳ steht immer mit Datum und Uhrzeit, wann die Daten zuletzt geholt wurden. Drückst du darauf, dreht es sich, bis es fertig ist – danach steht dort die neue Zeit.</li>
      <li>Jede Zeile ist ein Abo mit dem Bild seines neuesten Videos, bei den beiden „ungesehen“-Sortierungen mit dem Video, nach dem sortiert ist. Antippen öffnet das Abo.</li>
      <li><b>Blättern (neu in 1.3):</b> Im Abo stehen oben links das vorherige und oben rechts das nächste Abo – in der eingestellten Sortierung. Ist eine Abo-Suche eingetragen, blätterst du nur durch deren Treffer.</li>
      <li><b>Zurück (neu in 1.3):</b> „Alle Abos“ führt genau an die Stelle der Liste, an der du sie verlassen hast. Unter Zahnrad → „Zurück zur Übersicht“ kannst du stattdessen das zuletzt angesehene Abo wählen.</li>
      <li><b>Große Zahl oben (neu in 1.6):</b> so viele Videos hast du in allen Abos zusammen noch nicht gesehen, dazu ihre gesamte Dauer. <b>Neu in 1.7:</b> Abos, bei denen im Zahnrad „Mitspielen …“ ausgeschaltet ist, zählen hier nicht mit. Darunter steht, wie viele das sind; ihre eigene Zahl neben dem Namen bleibt.</li>
      <li><b>Zahl neben dem Namen:</b> so viele Folgen hast du noch nicht gesehen. <b>Neu in 1.8:</b> groß auf farbigem Feld, die ganze Zeile ist farbig hinterlegt. Eine 0 bleibt klein und grau. Ausgelassenes, z. B. Shorts, zählt nicht mit.</li>
      <li><b>Sortieren:</b> „Einzelne Videos“, „A–Z“ mit Buchstaben als Zwischenüberschrift (Sonderzeichen am Anfang zählen nicht), „Neuestes ungesehen“, „Ältestes ungesehen“ oder „Hinzugefügt“ (zuletzt hinzugefügte oben). Die Auswahl merkt sich dieses Gerät.</li>
      <li><b>Nach ungesehenen Videos sortieren (neu in 1.19):</b> „Neuestes ungesehen“ stellt das Abo mit dem jüngsten noch nicht gesehenen Video nach oben, „Ältestes ungesehen“ das mit dem ältesten. Ausgelassenes zählt nicht.</li>
      <li><b>Alle als gesehen markieren:</b> in der Übersicht für alle Abos, im Abo nur für dieses. <b>Neu in 1.10:</b> Abos, bei denen im Zahnrad „Mitspielen …“ ausgeschaltet ist, bleiben in der Übersicht unberührt. Danach zählt die Zahl neben dem Namen nur noch neue Videos. „Alle als ungesehen markieren“ (neu in 1.4) macht im Abo das Gegenteil. 10 Minuten lang lässt sich beides zurücknehmen, solange Home Assistant nicht neu startet.</li></ul>`)
      + e("schlange", "Warteschlange (neu in 1.12)", `<ul>
      <li>Ersetzt „Als Nächstes abspielen“ der YouTube-App. Sie liegt in Home Assistant und ist deshalb auf Handy und Tablet dieselbe. Tippst du aus Versehen ein anderes Video an, bleibt sie, wie sie ist.</li>
      <li><b>Einreihen:</b> auf das <b>+</b> neben einem Video tippen, dann „Als Nächstes“ oder „Ans Ende“. Videos ohne Abo: in YouTube auf „Teilen“ → „Link kopieren“ und den Link oben in der Warteschlange einfügen.</li>
      <li><b>Reihenfolge:</b> am Griff links ziehen oder das Video antippen und die Pfeile benutzen. Abgespielt wird immer genau in dieser Reihenfolge.</li>
      <li><b>Am Fernseher</b> laufen die Videos nacheinander. Startest du hier zwischendurch ein anderes Video, geht es danach mit der Warteschlange weiter. Wählst du es am Fernseher selbst mit der Fernbedienung, tippst du danach hier wieder auf „Am Fernseher“.</li>
      <li><b>„Nächste“</b> überspringt nur: Das Video bleibt in der Warteschlange und kommt beim nächsten Start wieder dran.</li>
      <li><b>Auf diesem Gerät</b> öffnet die ersten ${GERAET_HOECHSTENS} als Wiedergabeliste bei YouTube. Was du dort schaust, erfährt Home Assistant nicht: Tippe danach das Video an und auf „Gesehen“.</li>
      <li><b>Zurückholen:</b> Gesehenes und mit ✕ Entferntes steht unten unter „Zuletzt gesehen und entfernt“ und kommt von dort an seinen alten Platz zurück.</li></ul>`)
      + (this._hass.user?.is_admin ? e("playlists", "Playlists von YouTube (neu in 1.13)", `<ul>
      <li>Zeigt alle eigenen Playlists deines Google-Kontos, auch private, von A–Z, nach Zahl der Videos oder nach Anlegedatum. Das Suchfeld findet jeden Teil des Namens.</li>
      <li><b>Vermutlich doppelt:</b> Playlists mit gleichem oder ähnlichem Namen und solche, die großteils dieselben Videos enthalten. „Teil 1“ und „Teil 2“ zählen dabei nicht als ähnlich, große Sammellisten nicht als doppelt. „Nicht doppelt“ blendet eine Gruppe aus.</li>
      <li><b>Zusammenführen (neu in 1.14):</b> bei den doppelten oder über „Mehrere auswählen“. Du wählst, welche Playlist und welcher Name bleibt, siehst in der Vorschau, was dazukommt, und bestätigst. Videos, die schon drin sind, kommen nicht doppelt hinein.</li>
      <li><b>Löschen (neu in 1.14):</b> Nach dem Zusammenführen wird eine Playlist nur gelöscht, wenn alle ihre Videos angekommen sind. Vorher sichert Home Assistant den Inhalt. Unter „Gelöschte Playlists“ lässt sie sich neu anlegen, als neue Playlist mit neuem Link.</li>
      <li><b>Mehrere löschen (neu in 1.15):</b> „Mehrere auswählen“, Playlists anhaken, „Löschen …“. „Alle auswählen“ hakt alle an, nach einer Suche nur die Treffer. Vor dem Löschen siehst du die Namen und bestätigst.</li>
      <li><b>Einzelne Videos entfernen (neu in 1.16):</b> Playlist öffnen, „Mehrere auswählen“, Videos anhaken, „Entfernen …“. Sie verschwinden nur aus dieser Playlist. Eine Sicherung gibt es dafür nicht.</li>
      <li><b>Nicht mehr verfügbare Videos entfernen (neu in 1.15):</b> Der Knopf „Alle entfernen …“ steht über der Übersicht (für alle Playlists) und in jeder betroffenen Playlist (nur für diese). Gemeint sind Videos, die bei YouTube gelöscht oder privat sind. Nur in Deutschland gesperrte erkennt Home Assistant nicht.</li>
      <li>YouTube erlaubt rund 200 Änderungen am Tag. Reicht das nicht, wartet der Auftrag und läuft am nächsten Tag von selbst weiter.</li>
      <li>Playlist antippen zeigt ihre Videos. Das Symbol daneben legt ein Video ans Ende der Warteschlange.</li>
      <li>Home Assistant darf hier <b>nur lesen</b>, bis du das Schreibrecht erlaubst. Auch dann ändert es nur, was du bestätigst. „Später ansehen“ gibt YouTube nicht heraus.</li>
      <li>Geholt wird einmal am Tag und mit „Aktualisieren“. Den Bereich sehen nur Administratoren.</li>
      <li><b>Google-Konto trennen</b> widerruft den Zugriff bei Google und löscht die Kopie in Home Assistant, auch die Sicherungen gelöschter Playlists.</li></ul>`) : "")
      + e("reihe", "Nacheinander abspielen (neu in 1.6)", `<ul>
      <li>Unter <b>„Alle … offenen nacheinander abspielen“</b> wählst du, wo es läuft. <b>„Am Fernseher“</b> schaltet ihn bei Bedarf ein und startet die älteste nicht gesehene Folge. Ist sie zu Ende, startet von selbst die nächste – immer nach Datum, auch wenn die Liste „Neueste zuerst“ zeigt.</li>
      <li><b>„Auf diesem Gerät“ (neu in 1.11)</b> öffnet die offenen Folgen als Wiedergabeliste bei YouTube, der Fernseher bleibt aus. YouTube nimmt höchstens ${GERAET_HOECHSTENS} auf einmal und beginnt die erste Folge immer von vorn. Was du dort schaust, erfährt Home Assistant nicht: Hake es danach selbst ab, z. B. mit „Alle als gesehen markieren“.</li>
      <li>Im Abo läuft nur dieses, in der Übersicht laufen <b>alle Abos</b> gemischt. Angefangene Folgen gehen an der gespeicherten Stelle weiter.</li>
      <li>Soll ein Abo bei „alle Abos“ nicht dabei sein, z. B. eine lange Serie: im Abo über das Zahnrad „Mitspielen …“ ausschalten. Dann zählt es auch bei der großen Zahl in der Übersicht nicht mit (neu in 1.7).</li>
      <li>Am Fernseher: <b>„Nächste“</b> überspringt die laufende Folge, sie bleibt offen. <b>„Beenden“</b> lässt sie zu Ende laufen, danach kommt nichts mehr.</li>
      <li>Am Fernseher endet es auch, wenn du den Fernseher ausschaltest, dort länger etwas anderes schaust, selbst eine Folge startest oder Home Assistant neu startet.</li></ul>`)
      + e("fernbedienung", "Fernbedienung (neu in 1.9)", `<ul>
      <li>Sie erscheint oben, solange der Fernseher an ist. <b>„TV aus“</b> schaltet ihn aus, die Stelle der Folge bleibt gespeichert.</li>
      <li><b>− und +</b> ändern die Lautstärke, das Lautsprecher-Symbol schaltet stumm. Kommt der Ton aus einem anderen Gerät, z. B. einer Soundbar: Zahnrad in der Übersicht → Fernseher → „Lautstärke regeln über“.</li>
      <li><b>„Vorherige“ und „Nächste“</b> starten die Folge darüber oder darunter in der Liste des Abos, so wie sie dort sortiert ist, auch schon gesehene. Läuft „Nacheinander abspielen“, geht es in dessen Reihenfolge vor und zurück.</li></ul>`)
      + e("listen", "Eigene Listen (neu in 1.4)", `<ul>
      <li><b>+</b> neben einem Video öffnet deine Listen: antippen fügt hinzu, noch einmal antippen nimmt wieder heraus. Dort lässt sich auch gleich eine neue Liste anlegen. Ein Listen-Symbol statt + heißt: Das Video steht schon in einer Liste oder in der Warteschlange.</li>
      <li><b>Liste suchen (neu in 1.12):</b> Im selben Fenster stehen die Listen von A–Z, das Suchfeld darüber zeigt nur passende. So legst du keine doppelt an.</li>
      <li><b>Mehrere auswählen:</b> im Abo über der Folgenliste einschalten, Videos antippen und unten auf „Hinzufügen“.</li>
      <li><b>Meine Listen</b> findest du oben in der Übersicht. Umbenennen und Löschen geht in der Liste über das Zahnrad.</li>
      <li>Die Listen gibt es nur in Home Assistant, nicht bei YouTube. „Gesehen“ und die Stelle gelten gemeinsam mit dem Abo.</li>
      <li>Entfernst du ein Abo, bleiben seine Videos in den Listen, starten dann aber nur noch auf diesem Gerät.</li></ul>`)
      + e("alle", "Alle Folgen auf einmal (neu in 1.5)", `<ul>
      <li><b>„Alle“</b> über der Folgenliste zeigt Offenes und Gesehenes zusammen, in der Reihenfolge, die unter „Sortieren“ eingestellt ist.</li>
      <li>Was du noch nicht gesehen hast, ist farbig hinterlegt und trägt <b>„Neu“</b>, oder <b>„Angefangen“</b>, wenn eine Stelle gespeichert ist. Gesehenes hat einen grünen Haken.</li>
      <li><b>Standardansicht (neu in 1.6):</b> Unter Zahnrad in der Übersicht legst du fest, ob ein Abo mit „Offen“, „Alle“ oder „Gesehen“ aufgeht.</li>
      <li>Ausgelassenes, z. B. Shorts, steht weiterhin nur unter „Ausgelassen“.</li>
      <li>In deinen eigenen Listen ist Nichtgesehenes unter „Alle“ genauso markiert.</li></ul>`)
      + e("ausgelassen", "Was heißt „Ausgelassen“? (neu in 1.18.1)", `<p>Ausgelassene Videos gehören nicht zur Serie: Sie werden nie als nächste Folge vorgeschlagen und zählen bei „Offen“, „Gesehen“ und „Alle“ nicht mit. Der Grund steht bei jedem Video neben dem Datum:</p><ul>
      <li><b>Short:</b> ein Kurzvideo von YouTube, oder das Video ist höchstens 60 Sekunden lang. Passiert automatisch.</li>
      <li><b>von Hand:</b> Du hast bei der Folge auf „Auslassen“ getippt.</li>
      <li><b>vor dem Serienstart:</b> Das Video kommt vor der Folge, bei der du „Serie beginnt hier“ gewählt hast.</li>
      <li><b>Titelwort:</b> Im Titel steht ein Wort, das du im Zahnrad des Abos ausgeschlossen hast.</li>
      <li><b>Wieder aufnehmen:</b> einzeln unter „Ausgelassen“ antippen → „In die Serie aufnehmen“. Alle Shorts eines Abos: im Abo Zahnrad → „Shorts mitzählen“ → speichern.</li></ul>`)
      + e("suche", "Video in einem Abo suchen (neu in 1.4)", `<ul>
      <li><b>Markieren und kopieren:</b> Texte und Zahlen lange antippen (Handy, Tablet) oder mit der Maus ziehen bzw. doppelt klicken – dann wie gewohnt kopieren. Solange etwas markiert ist, zeichnet sich die Karte nicht neu, damit die Markierung bleibt; danach holt sie es nach.</li>
      <li><b>Ansicht bleibt stehen:</b> Was du antippst, bleibt an seiner Stelle auf dem Bildschirm – auch wenn die Karte neu zeichnet oder kurz lädt. Aufgeklapptes rollt nur so weit ins Bild, dass sein Anfang zu sehen ist.</li>
      <li><b>✕ zum Leeren:</b> Steht in einem Such- oder Eingabefeld etwas, zeigt es rechts ein ✕ – in Suchfeldern immer, in den anderen Feldern, während du darin schreibst (am Rechner auch beim Darüberfahren). Ein Tipp darauf leert das Feld; ein Suchfeld leert sich, ohne dass die Tastatur aufgeht. Strg+Z holt den Text gleich danach zurück. Datum und Uhrzeit haben kein ✕.</li>
      <li>„Folge suchen“ über der Folgenliste durchsucht Titel und ab 3 Zeichen auch die <b>Beschreibungen</b>. Bei mehreren Wörtern müssen alle vorkommen, die Reihenfolge ist egal.</li>
      <li>Steht ein Wort nur in der Beschreibung, zeigt die Zeile die Fundstelle.</li>
      <li>Treffer unter „Offen“, „Gesehen“ und „Ausgelassen“ stehen getrennt; die Knöpfe darüber wechseln dorthin. „Alle“ durchsucht Offenes und Gesehenes zusammen.</li>
      <li><b>Gesprochener Text</b> lässt sich nicht durchsuchen: YouTube gibt Untertitel über seine offizielle Schnittstelle nur an den Besitzer des Videos heraus. „Im Kanal bei YouTube suchen“ öffnet stattdessen die Suche von YouTube.</li></ul>`)
      + e("aktualisieren", "Was macht „Aktualisieren“?", `<ul>
      <li>In der Übersicht fragt der Knopf bei YouTube für <b>alle</b> Abos nach neuen Videos, im Abo nur für <b>dieses</b>.</li>
      <li><b>Von selbst (neu in 1.6):</b> Unter dem Knopf trägst du ein, alle wie viele Minuten das passiert; 0 schaltet es aus. Daneben steht, wann zuletzt alle Abos aktualisiert wurden, im Abo der Zeitpunkt für dieses.</li>
      <li>YouTube erlaubt je Schlüssel 10.000 Abrufe am Tag. Der kürzeste mögliche Abstand hängt deshalb von der Zahl deiner Abos ab, gerade sind es ${zahl(this._d.auto.mindestens)} Minuten.</li>
      <li><b>Neu in 1.2:</b> Bei Kanälen werden nur noch die neuen Videos geholt, mehrere Abos gleichzeitig. Die ganze Liste kommt etwa alle 1 bis 2 Wochen dran, dann verschwinden auch gelöschte Videos. Playlists werden immer ganz geholt.</li></ul>`)
      + e("tv", "Wie funktioniert das Weiterschauen?", `<ul>
      <li><b>Am Fernseher starten</b> schaltet den Fernseher bei Bedarf ein und öffnet die Folge in seiner YouTube-App – mit dem Konto, das dort angemeldet ist.</li>
      <li>Während der Wiedergabe merkt sich Home Assistant alle 15 Sekunden die Stelle. Wer mittendrin ausschaltet, macht mit „Am Fernseher ab …“ dort weiter.</li>
      <li>Sind höchstens die letzten 5 % übrig (höchstens 90 Sekunden), gilt die Folge als gesehen und die nächste rückt nach.</li>
      <li>Auch Folgen, die du mit der Fernbedienung startest, werden an Titel und Länge erkannt.</li>
      <li>„ca.“ heißt: Der Fernseher hat die Stelle nicht gemeldet, sie ist aus der Laufzeit geschätzt.</li></ul>`)
      + e("liste", "Reihenfolge, Serienstart und Auslassen", `<ul>
      <li><b>Sortieren:</b> Über der Folgenliste stellst du für jedes Abo „Älteste zuerst“ oder „Neueste zuerst“ ein, bei Playlists auch deren eigene Reihenfolge. Die Auswahl bleibt gespeichert.</li>
      <li>Die nächste Folge richtet sich danach: bei „Älteste zuerst“ die Folge nach der zuletzt gesehenen, bei „Neueste zuerst“ immer die neueste offene. Die Folgennummern zählen in beiden Fällen ab der ältesten.</li>
      <li>Folge antippen: starten, abhaken, „Bis hier alles gesehen“, auslassen, Stelle von Hand setzen oder „Serie beginnt hier“ – alles davor wird dann ausgelassen.</li>
      <li>Ausgelassenes steht unter „Ausgelassen“ und lässt sich dort wieder aufnehmen. Neue Folgen kommen mit jeder Aktualisierung dazu.</li></ul>`)
      + e("geraet", "Auf dem Handy oder im Auto", `<p>„Auf diesem Gerät“ öffnet die Folge an der gespeicherten Stelle in der YouTube-App. Mit YouTube Premium läuft der Ton auch bei ausgeschaltetem Bildschirm weiter, im Auto über Bluetooth.</p><ul>
      <li><b>Stelle kommt von selbst zurück (neu in 1.21):</b> Hörst oder schaust du auf einem ausgewählten Handy oder Tablet, merkt sich Home Assistant die Stelle. Am Fernseher geht es mit „Am Fernseher ab …“ dort weiter, zu Ende gehörte Folgen werden abgehakt.</li>
      <li>Welche Geräte mitzählen, stellst du unter Zahnrad → „Handys und Tablets“ ein. Nötig ist dort der Sensor „Media session“ der Home-Assistant-App.</li>
      <li>Erkannt werden auch Folgen, die du direkt in der YouTube-App startest – an Titel und Länge, manchmal erst nach einigen Minuten. Über „Auf diesem Gerät“ geht es schneller.</li>
      <li>Während der Wiedergabe fragt Home Assistant jede Minute nach. Dazu muss das Handy Home Assistant erreichen, unterwegs also mit Verbindung nach Hause. Reißt sie ab, gilt die zuletzt gemeldete Stelle.</li>
      <li>Andere Videos werden nicht mitgeschrieben, nur Folgen deiner Abos und der Warteschlange.</li></ul>`)
      + e("auto", "Für Kacheln, Sprache und Automationen", `<p>Der Knopf <code>button.${DOMAIN}_weiterschauen</code> startet die nächste Folge der zuletzt geschauten Serie, <code>sensor.${DOMAIN}_naechste_folge</code> zeigt ihren Titel. Die Aktion <code>${DOMAIN}.abspielen</code> startet eine bestimmte Serie oder Folge, <code>${DOMAIN}.nacheinander</code> alle offenen Folgen.</p>`)
      + ""; // ab 1.26.4: die Versionsnummer steht rechts in der Kopfzeile des grünen und des blauen Bereichs (PebsLeiste, version)
  }

  // ------------------------------------------------------------ Bedienung

  _wert(feld) {
    const f = [...this.shadowRoot.querySelectorAll("[data-feld]")].find((x) => x.dataset.feld === feld);
    return f ? (f.type === "checkbox" ? f.checked : f.value.trim()) : undefined;
  }

  _leeren(...felder) {
    for (const f of this.shadowRoot.querySelectorAll("[data-feld]")) if (felder.includes(f.dataset.feld)) f.value = "";
  }

  _klick(e) {
    const el = e.composedPath().find((x) => x instanceof HTMLElement && x.dataset?.aktion);
    if (!el || !this.shadowRoot.contains(el)) return;
    const { aktion: a, serie, folge } = el.dataset;
    const ak = PebsAktualisieren.anbinden(this.shadowRoot);
    if (a === "tab") {
      PebsLeiste.oeffnen(this, "einst", !PebsLeiste.offen(this, "einst")); // ab 1.26.0: keine eigene Ansicht mehr
    } else if (a === "bereich") { if (this._tab !== el.dataset.wert) { this._herkunft = null; this._gehe(el.dataset.wert); } }
    else if (a === "liste") { this._herkunft = { id: serie, top: el.getBoundingClientRect().top }; this._gehe("listen", serie); }
    else if (a === "playlist") { this._herkunft = { id: serie, top: el.getBoundingClientRect().top }; this._gehe("playlists", serie); }
    else if (a === "pl-sortieren") { this._plSort = el.dataset.wert; this._plDoppelt = false; this._render(); }
    else if (a === "pl-doppelt") { this._plDoppelt = !this._plDoppelt; this._plWahl = this._plFrage = null; this._render(); }
    else if (a === "pl-wahl") { this._plWahl = this._plWahl ? null : new Set(); this._plDoppelt = false; this._pz = this._plFrage = null; this._render(); }
    else if (a === "pl-waehlen") { if (!this._plWahl.delete(serie)) this._plWahl.add(serie); this._pz = this._plFrage = null; this._render(); }
    else if (a === "pl-alle") { const ids = el.dataset.ids.split(",").filter(Boolean), weg = ids.every((i) => this._plWahl.has(i)); ids.forEach((i) => (weg ? this._plWahl.delete(i) : this._plWahl.add(i))); this._pz = this._plFrage = null; this._render(); }
    else if (a === "pv-wahl") { this._pvWahl = this._pvWahl ? null : new Set(); this._plFrage = null; this._render(); }
    else if (a === "pv-waehlen") { if (!this._pvWahl.delete(folge)) this._pvWahl.add(folge); this._plFrage = null; this._render(); }
    else if (a === "pv-alle") { const frei = this._pvListe(this._plOffen()).filter((v) => !v.geht), weg = frei.every((v) => this._pvWahl.has(v.key)); frei.forEach((v) => (weg ? this._pvWahl.delete(v.key) : this._pvWahl.add(v.key))); this._render(); }
    else if (a === "pl-frage") { this._plFrage = { art: el.dataset.wert, ids: el.dataset.ids.split(",").filter(Boolean) }; this._render(); this._plZeigen(); }
    else if (a === "pl-nein") { this._plFrage = null; this._render(); }
    else if (a === "pl-ja") {
      const f = this._plFrage, loeschen = f.art === "loeschen";
      this._sp.speichern(el, async () => {
        if (f.art === "videos") {
          await this._plAendern("videos_entfernen", { playlist: serie, videos: f.ids });
          this._plFrage = this._pvWahl = null;
          await this._folgenLaden();
          this._render();
          PebsPosition.zeigen(this.shadowRoot.getElementById("leiste"), { ganz: true, glatt: false }); // die Liste ist neu aufgebaut
          return true;
        }
        await this._plAendern(loeschen ? "mehrere_loeschen" : "entruempeln", f.ids.length ? { quellen: f.ids } : {});
        this._plFrage = null;
        if (loeschen) this._plWahl = null;
        this._render();
        return true;
      }, { laeuft: "Wird gestartet …", ok: "✓ Läuft", fehler: "✗ Nicht gestartet" });
    }
    else if (a === "pz") {
      const ids = el.dataset.ids.split(","), groesste = [...ids].sort((x, y) => (this._ytPl.liste.find((p) => p.id === y)?.anzahl || 0) - (this._ytPl.liste.find((p) => p.id === x)?.anzahl || 0))[0];
      this._pz = { ids, ziel: groesste, ohne: new Set(), name: this._ytPl.liste.find((p) => p.id === groesste)?.name || "", loeschen: true, vorschau: null };
      this._render();
      this._plZeigen();
    } else if (a === "pz-zu") { this._pz = null; this._render(); }
    else if (a === "pz-ziel") { const alt = this._wert("pz-name"), vorher = this._pz.name; Object.assign(this._pz, { ziel: serie, vorschau: null, name: alt !== vorher ? alt : this._ytPl.liste.find((p) => p.id === serie).name }); this._pz.ohne.delete(serie); this._render(); }
    else if (a === "pz-ohne") { if (!this._pz.ohne.delete(serie)) this._pz.ohne.add(serie); this._pz.vorschau = null; this._render(); }
    else if (a === "pz-loeschen") { this._pz.loeschen = !this._pz.loeschen; this._render(); }
    else if (a === "pz-vorschau" || a === "pz-los") {
      const z = this._pz, los = a === "pz-los", name = this._wert("pz-name"), quellen = z.ids.filter((i) => i !== z.ziel && !z.ohne.has(i));
      this._sp.speichern(el, async () => {
        if (!name) return "Bitte einen Namen eingeben.";
        this.shadowRoot.activeElement?.blur?.();
        const r = await this._plAendern(los ? "zusammenfuehren" : "vorschau", { ziel: z.ziel, quellen, name, ...(los ? { loeschen: z.loeschen } : {}) });
        if (los) { this._pz = null; this._plWahl = null; } else if (this._pz === z) z.vorschau = r;
        this._render();
        return true;
      }, los ? { laeuft: "Wird gestartet …", ok: "✓ Läuft", fehler: "✗ Nicht gestartet" } : { laeuft: "YouTube wird gefragt …", ok: "✓ Vorschau", fehler: "✗ Nicht möglich" });
    } else if (a === "pl-nicht") this._sp.speichern(el, async () => { await this._plAendern("nicht_doppelt", { quellen: el.dataset.ids.split(",") }); this._render(); return true; }, { laeuft: "Wird ausgeblendet …", ok: "✓ Ausgeblendet", fehler: "✗ Nicht ausgeblendet" });
    else if (a === "pl-wieder") this._sp.speichern(el, async () => { await this._plAendern("wieder_zeigen"); this._render(); return true; });
    else if (a === "pl-abbrechen" || a === "pl-nochmal") this._sp.speichern(el, async () => { await this._plAendern(a.slice(3), { auftrag: el.dataset.auftrag }); this._render(); return true; }, { laeuft: "…", ok: "✓", fehler: "✗" });
    else if (a === "pl-neu") this._sp.speichern(el, async () => { await this._plAendern("neu_anlegen", { sicherung: el.dataset.sicherung }); this._render(); return true; }, { laeuft: "Wird angelegt …", ok: "✓ Läuft", fehler: "✗ Nicht angelegt" });
    else if (a === "pl-name") this._sp.speichern(el, async () => { const name = this._wert(`plname-${serie}`); this.shadowRoot.activeElement?.blur?.(); await this._plAendern("umbenennen", { playlist: serie, name }); this._render(); return true; });
    else if (a === "pl-loeschen") {
      if (this._wegFrage !== serie) {
        this._wegFrage = serie;
        this._render();
        setTimeout(() => { if (this._wegFrage === serie) { this._wegFrage = ""; this._render(); } }, 6000);
        return;
      }
      this._wegFrage = "";
      this._sp.speichern(el, async () => { await this._plAendern("loeschen", { playlist: serie }); this._gehe("playlists"); return true; }, { laeuft: "Wird gelöscht …", ok: "✓ Gelöscht", fehler: "✗ Nicht gelöscht" });
    } else if (a === "konto-schreiben") this._sp.speichern(el, async () => { await this._konto("verbinden", { schreiben: true }); this._pz = null; this._render(); PebsPosition.zeigen(this.shadowRoot.getElementById("kopf"), { ganz: true }); return true; }, { laeuft: "Wird vorbereitet …", ok: "✓ Weiter bei Google", fehler: "✗ Nicht möglich" });
    else if (a === "pl-holen") ak.aktualisieren(el, () => this._konto("holen"));
    else if (a === "pl-schlange") this._sp.speichern(el, () => this._dienst("warteschlange", { aktion: "ende", link: `https://youtu.be/${folge}` }), { laeuft: "…", ok: "✓", fehler: "✗" });
    else if (a === "konto-verbinden") {
      this._sp.speichern(el, async () => {
        const neu = el.dataset.wert !== "alt", client_id = neu ? this._wert("client_id") : "", client_secret = neu ? this._wert("client_secret") : "";
        if (neu && !(client_id && client_secret)) return "Bitte Client-ID und Clientschlüssel eintragen.";
        this.shadowRoot.activeElement?.blur?.();
        return this._konto("verbinden", { client_id, client_secret });
      }, { laeuft: "Wird verbunden …", ok: "✓ Weiter bei Google", fehler: "✗ Nicht verbunden" });
    } else if (a === "konto-fertig") {
      this._sp.speichern(el, async () => {
        const adresse = this._wert("konto-adresse");
        if (!adresse) return "Bitte die kopierte Adresse einfügen.";
        this.shadowRoot.activeElement?.blur?.();
        return this._konto("abschliessen", { adresse });
      }, { laeuft: "Wird verbunden …", ok: "✓ Verbunden", fehler: "✗ Nicht verbunden" });
    } else if (a === "konto-abbrechen") this._sp.speichern(el, () => this._konto("abbrechen"), { laeuft: "Wird abgebrochen …", ok: "✓ Abgebrochen", fehler: "✗ Nicht abgebrochen" });
    else if (a === "konto-trennen") {
      if (this._wegFrage !== "konto") {
        this._wegFrage = "konto";
        this._render();
        setTimeout(() => { if (this._wegFrage === "konto") { this._wegFrage = ""; this._render(); } }, 6000);
        return;
      }
      this._wegFrage = "";
      this._sp.speichern(el, () => this._konto("trennen"), { laeuft: "Wird getrennt …", ok: "✓ Getrennt", fehler: "✗ Nicht getrennt" });
    }
    else if (a === "listen-sortieren") { this._listenSort = el.dataset.wert; this._render(); }
    else if (a === "auswahl") { this._auswahl = this._auswahl ? null : new Set(); this._auf = ""; this._render(); }
    else if (a === "waehlen") { if (!this._auswahl.delete(folge)) this._auswahl.add(folge); this._render(); }
    else if (a === "merken" || a === "auswahl-merken") {
      this.shadowRoot.activeElement?.blur?.();
      const ids = a === "merken" ? [folge] : [...this._auswahl];
      // In einer Liste kann das Abo schon weg sein – dort sucht die Integration das Video selbst
      this._fenster = { serie: this._tab === "listen" ? "" : this._serie().id, ids, geaendert: false, suche: "" };
      this._render();
    } else if (a === "fenster-zu") this._fensterZu();
    else if (a === "s-dazu") {
      const w = folge ? null : this._fenster, ids = folge ? [folge] : w?.ids, wert = el.dataset.wert;
      if (!ids) return;
      const von = folge ? (this._tab === "listen" ? "" : serie) : w.serie;
      this._sp.speichern(el, async () => {
        await this._dienst("warteschlange", { aktion: wert, folgen: ids, ...(von ? { serie: von } : {}) });
        if (w) w.geaendert = true;
        return true;
      }, { laeuft: "Wird eingereiht …", ok: wert === "naechste" ? "✓ Kommt als Nächstes" : "✓ Steht am Ende", fehler: "✗ Nicht eingereiht" });
    } else if (a === "s-link") {
      this._sp.speichern(el, async () => {
        const link = this._wert("s-link");
        if (!link) return "Bitte einen Link einfügen.";
        this.shadowRoot.activeElement?.blur?.();
        await this._dienst("warteschlange", { aktion: el.dataset.wert, link });
        this._leeren("s-link");
        return true;
      }, { laeuft: "Wird eingereiht …", ok: "✓ Eingereiht", fehler: "✗ Nicht eingereiht" });
    } else if (a === "s-start") ak.aktualisieren(el, () => this._dienst("nacheinander", { schlange: true, ...(folge ? { folge } : {}), von_vorn: !!el.dataset.vorn }), { laeuft: "Fernseher startet …", ok: "Gestartet", fehler: "Nicht gestartet" });
    else if (a === "s-platz") this._sp.speichern(el, () => this._dienst("warteschlange", { aktion: "verschieben", folgen: [folge], platz: Number(el.dataset.platz) }));
    else if (a === "s-weg") this._sp.speichern(el, () => this._dienst("warteschlange", { aktion: "entfernen", folgen: [folge] }), { laeuft: "…", ok: "✓", fehler: "✗" });
    else if (a === "s-leeren") this._sp.speichern(el, () => this._dienst("warteschlange", { aktion: "leeren" }), { laeuft: "Wird geleert …", ok: "✓ Geleert", fehler: "✗ Nicht geleert" });
    else if (a === "s-zurueck") {
      const weg = this._d.schlange.weg, folgen = el.dataset.alle ? weg.filter((f) => f.weg_am === weg[0].weg_am).map((f) => f.id) : [folge];
      this._sp.speichern(el, () => this._dienst("warteschlange", { aktion: "zurueck", folgen }), { laeuft: "Wird zurückgeholt …", ok: "✓ Zurück", fehler: "✗ Nicht möglich" });
    }
    else if (a === "in-liste") {
      const l = this._d.listen.find((x) => x.id === el.dataset.liste), w = this._fenster;
      if (!l || !w) return;
      const entfernen = w.ids.every((i) => l.ids.includes(i));
      this._sp.speichern(el, async () => {
        const antwort = await this._dienst("liste_videos", { liste: l.id, folgen: w.ids, entfernen, ...(w.serie && !entfernen ? { serie: w.serie } : {}) });
        w.geaendert = true;
        return antwort;
      }, { ok: `✓ ${entfernen ? "Aus" : "In"} „${l.name}“`, fehler: "✗ Nicht geändert" });
    } else if (a === "liste-neu") {
      const w = this._fenster, feld = el.dataset.von;
      this._sp.speichern(el, async () => {
        const name = this._wert(feld);
        if (!name) return "Bitte einen Namen eingeben.";
        this.shadowRoot.activeElement?.blur?.();
        await this._dienst("liste_anlegen", { name, ...(w ? { folgen: w.ids, ...(w.serie ? { serie: w.serie } : {}) } : {}) });
        this._leeren(feld);
        if (w) w.geaendert = true;
        return true;
      }, { ok: "✓ Angelegt", fehler: "✗ Nicht angelegt" });
    } else if (a === "liste-name") this._sp.speichern(el, () => this._dienst("liste_aendern", { liste: el.dataset.liste, name: this._wert(`listenname-${el.dataset.liste}`) }));
    else if (a === "aus-liste") this._sp.speichern(el, () => this._dienst("liste_videos", { liste: el.dataset.liste, folgen: [folge], entfernen: true }), { laeuft: "Wird entfernt …", ok: "✓ Entfernt", fehler: "✗ Nicht entfernt" });
    else if (a === "liste-weg") {
      const id = el.dataset.liste;
      if (this._wegFrage !== id) {
        this._wegFrage = id;
        this._render();
        setTimeout(() => { if (this._wegFrage === id) { this._wegFrage = ""; this._render(); } }, 6000);
        return;
      }
      this._sp.speichern(el, () => this._dienst("liste_entfernen", { liste: id }), { laeuft: "Wird gelöscht …", ok: "✓ Gelöscht", fehler: "✗ Nicht gelöscht" })
        .then(() => { this._wegFrage = ""; if (this._wahl === id && !this._listeOffen()) this._gehe("listen"); });
    }
    else if (a === "serie") { this._herkunft = ["abos", "serien"].includes(this._tab) ? this._stelleMerken(el) : null; this._gehe(this._aboReiter(serie), serie); }
    else if (a === "stern") this._sp.speichern(el, () => this._dienst("serie_aendern", { serie, stern: el.dataset.wert === "1" }), { laeuft: "…", ok: "✓", fehler: "✗" });
    else if (a === "nur-stern") { this._nurStern = !this._nurStern; this._offeneZeigen = 25; this._render(); }
    else if (a === "mehr-offene") { this._offeneZeigen += 50; this._render(); }
    else if (a === "fertig-auf") {
      this._fertigAuf = !this._fertigAuf;
      try { localStorage.setItem(`${DOMAIN}_fertig_auf`, this._fertigAuf ? "1" : "0"); } catch (_e) { /* gilt dann nur bis zum Neuladen */ }
      this._render();
      if (!this._fertigAuf) PebsPosition.zeigen(this.shadowRoot.querySelector(".fertig-kopf"), { glatt: false });
    }
    else if (a === "blaettern") { if (serie) this._gehe(this._aboReiter(serie), serie); }
    else if (a === "ort") {
      this._ort = el.dataset.wert;
      try { localStorage.setItem(`${DOMAIN}_ort`, this._ort); } catch (_e) { /* gilt dann nur bis zum Neuladen */ }
      this._render();
    } else if (a === "ruecksprung") {
      this._ruecksprung = el.dataset.wert;
      try { localStorage.setItem(`${DOMAIN}_ruecksprung`, this._ruecksprung); } catch (_e) { /* gilt dann nur bis zum Neuladen */ }
      this._render();
    }
    else if (a === "uebersicht") this._gehe(["listen", "playlists", "serien"].includes(this._tab) ? this._tab : "abos");
    else if (a === "abo-opt") { this._aboOpt = !this._aboOpt; this._render(); }
    else if (a === "abo-sortieren") {
      const serien = this._tab === "serien";
      this._sort[serien ? "serien" : "abos"] = el.dataset.wert;
      try { localStorage.setItem(`${DOMAIN}_sortierung${serien ? "_serien" : ""}`, el.dataset.wert); } catch (_e) { /* gilt dann nur bis zum Neuladen */ }
      this._auf = "";
      this._offeneZeigen = 25;
      this._render();
      if (this._aboSort === "offen") this._folgenLaden().then(() => this._render());
    } else if (a === "alle-gesehen") {
      const un = !!el.dataset.un, wer = (serie || "alle") + (un ? "-un" : "");
      clearTimeout(this._frageUhr);
      if (this._frage !== wer) {
        this._frage = wer;
        this._render();
        this._frageUhr = setTimeout(() => { this._frage = ""; this._render(); }, 6000);
        return;
      }
      this._sp.speichern(el, () => this._abhaken(serie ? { serie, ungesehen: un } : { alle: true }), { laeuft: un ? "Wird geöffnet …" : "Wird abgehakt …", ok: un ? "✓ Wieder offen" : "✓ Abgehakt", fehler: "✗ Nicht geändert" })
        .finally(() => { if (this._frage === wer) { this._frage = ""; this._render(); } });
    } else if (a === "rueckgaengig") this._sp.speichern(el, () => this._abhaken({ rueckgaengig: true }), { laeuft: "Wird zurückgenommen …", ok: "✓ Zurückgenommen", fehler: "✗ Nicht möglich" });
    else if (a === "filter") { this._filter = el.dataset.wert; this._filterFrei = false; this._anzahl = 25; this._render(); }
    else if (a === "sortieren") {
      if (this._serie()?.reihenfolge === el.dataset.wert) return;
      this._anzahl = 25;
      this._sp.speichern(el, () => this._dienst("serie_aendern", { serie, reihenfolge: el.dataset.wert }), { laeuft: "Wird sortiert …", ok: "✓ Sortiert", fehler: "✗ Nicht sortiert" });
    } else if (a === "mehr") { this._anzahl += 50; this._render(); }
    else if (a === "auf") { this._auf = this._auf === folge ? "" : folge; this._render(); }
    else if (a === "aktualisieren") ak.aktualisieren(el, async () => { const r = await this._dienst("aktualisieren", serie ? { serie } : {}); return r.fehler?.length ? r.fehler.join("; ") : true; });
    else if (a === "start") ak.aktualisieren(el, () => this._dienst("abspielen", { serie, folge, von_vorn: !!el.dataset.vorn }), { laeuft: "Fernseher startet …", ok: "Gestartet", fehler: "Nicht gestartet" });
    else if (a === "reihe") {
      const aktion = el.dataset.wert;
      if (aktion === "stopp") this._sp.speichern(el, () => this._dienst("nacheinander", { aktion }), { laeuft: "Wird beendet …", ok: "✓ Beendet", fehler: "✗ Nicht beendet" });
      else ak.aktualisieren(el, () => this._dienst("nacheinander", { aktion, ...(serie ? { serie } : {}) }), { laeuft: "Fernseher startet …", ok: "Gestartet", fehler: "Nicht gestartet" });
    }
    else if (a === "minuten") {
      this._sp.speichern(el, async () => {
        const minuten = this._wert("minuten");
        if (!minuten) return "Bitte die Minuten eintragen, 0 schaltet es aus.";
        this.shadowRoot.activeElement?.blur?.();
        return this._dienst("einstellungen", { minuten });
      });
    } else if (a === "standard") {
      if (this._d.filter === el.dataset.wert) return;
      this._filterFrei = true;
      this._sp.speichern(el, () => this._dienst("einstellungen", { filter: el.dataset.wert }));
    } else if (a === "pause") this._hass.callService("media_player", "media_play_pause", { entity_id: this._d.tv.status }).catch(() => {});
    else if (a === "wechseln") ak.aktualisieren(el, () => this._dienst("wechseln", { richtung: el.dataset.wert }), { laeuft: "Startet …", ok: "Gestartet", fehler: "Nicht gestartet" });
    else if (a === "tv-aus") this._sp.speichern(el, async () => { await this._hass.callService("media_player", "turn_off", { entity_id: this._d.tv.start }); return true; }, { laeuft: "Wird ausgeschaltet …", ok: "✓ Aus", fehler: "✗ Nicht ausgeschaltet" });
    else if (a === "ton") {
      const ton = this._d.tv.ton, w = el.dataset.wert;
      this._hass.callService("media_player", w === "stumm" ? "volume_mute" : w === "lauter" ? "volume_up" : "volume_down",
        { entity_id: ton, ...(w === "stumm" ? { is_volume_muted: !this._hass.states[ton]?.attributes?.is_volume_muted } : {}) }).catch(() => {}); // Fehler meldet Home Assistant selbst
    }
    else if (a === "folge") this._sp.speichern(el, () => this._dienst("folge_aendern", { serie, folge, [el.dataset.feldName]: el.dataset.wert === "1" }));
    else if (a === "stelle") {
      this._sp.speichern(el, async () => {
        const stelle = this._wert(`stelle-${folge}`);
        if (!stelle) return "Bitte die Stelle eintragen, z. B. 12:34.";
        return this._dienst("folge_aendern", { serie, folge, stelle });
      });
    } else if (a === "serienstart") this._sp.speichern(el, () => this._dienst("serie_aendern", { serie, start_ab: folge }));
    else if (a === "schluessel") {
      this._sp.speichern(el, async () => {
        const schluessel = this._wert("schluessel");
        if (!schluessel) return "Bitte den Schlüssel einfügen.";
        await this._hass.callWS({ type: `${DOMAIN}/schluessel`, schluessel });
        this._leeren("schluessel");
        await this._laden();
        return true;
      });
    } else if (a === "hinzu") {
      this._sp.speichern(el, async () => {
        const link = this._wert("link");
        if (!link) return "Bitte einen Link einfügen.";
        const r = await this._dienst("serie_hinzufuegen", { link });
        this._leeren("link");
        return r.fehler?.length ? r.fehler.join("; ") : true;
      });
    } else if (a === "serie-speichern") {
      this._sp.speichern(el, () => this._dienst("serie_aendern", { serie, ...Object.fromEntries(["name", "ohne_worte", "shorts", "in_allen"].map((f) => [f, this._wert(`${f}-${serie}`)])) }));
    } else if (a === "serie-weg") {
      if (this._wegFrage !== serie) {
        this._wegFrage = serie;
        this._render();
        setTimeout(() => { if (this._wegFrage === serie) { this._wegFrage = ""; this._render(); } }, 6000);
        return;
      }
      this._wegFrage = "";
      this._sp.speichern(el, () => this._dienst("serie_entfernen", { serie }), { laeuft: "Wird entfernt …", ok: "✓ Entfernt", fehler: "✗ Nicht entfernt" }).then(() => { if (!this._serie()) this._gehe(this._tab === "serien" ? "serien" : "abos"); });
    } else if (a === "handys") this._sp.speichern(el, () => this._dienst("einstellungen", { handys: (this._d.handys?.auswahl || []).map((x) => x.id).filter((id) => this._wert(`handy-${id}`)) }));
    else if (a === "tv") this._sp.speichern(el, () => this._dienst("einstellungen", { tv_start: this._wert("tv_start"), tv_status: this._wert("tv_status"), tv_ton: this._wert("tv_ton") }));
  }

  _css() {
    return `
      :host { display: block; --ink: var(--primary-text-color, #191919); --ink2: var(--secondary-text-color, #666); --rand: var(--divider-color, rgba(128,128,128,.3)); --akzent: var(--primary-color, #257de0); --wash: color-mix(in srgb, var(--ink) 5%, transparent); --gut: var(--success-color, #2e7d32); --rot: var(--error-color, #c62828); }
      ha-card { padding: 12px 16px; color: var(--ink); box-sizing: border-box; font-size: 14px; line-height: 1.4; }
      .kopf { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; } .kopf .titel { flex: 1 1 200px; }
      .titel { font-size: 20px; font-weight: 600; display: flex; align-items: center; gap: 8px; min-width: 0; } .titel ha-icon { color: var(--akzent); }
      .knoepfe { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin: 8px 0; } .kopf .knoepfe { flex-wrap: nowrap; margin: 0; } .mitte { justify-content: center; }
      .knopf { display: inline-flex; align-items: center; gap: 5px; border: 1px solid var(--akzent); background: var(--akzent); color: var(--text-primary-color, #fff); border-radius: 20px; padding: 8px 14px; font: inherit; cursor: pointer; text-decoration: none; }
      .knopf.flach { background: transparent; color: var(--akzent); border-color: var(--rand); } .knopf.klein { font-size: 13px; padding: 6px 11px; } .knopf ha-icon { --mdc-icon-size: 18px; }
      .leise { color: var(--ink2); font-size: 13px; margin: 8px 0; } small { color: var(--ink2); font-size: 12px; } a { color: var(--akzent); }
      .chips { display: flex; gap: 6px; flex-wrap: wrap; margin: 8px 0; } .chip { font: inherit; font-size: 13px; color: var(--ink); background: transparent; border: 1px solid var(--rand); border-radius: 16px; padding: 5px 11px; cursor: pointer; } .chip.an { background: var(--akzent); border-color: var(--akzent); color: var(--text-primary-color, #fff); }
      .hinweis { display: flex; gap: 10px; border: 1px solid var(--rand); border-radius: 12px; padding: 12px; margin: 10px 0; } .hinweis ha-icon { flex: none; color: var(--akzent); } .hinweis.fehler ha-icon { color: var(--rot); } .hinweis.gut ha-icon { color: var(--gut); }
      .laeuft { display: flex; align-items: center; gap: 10px; background: var(--wash); border-radius: 12px; padding: 10px 12px; margin: 10px 0; } .laeuft > div { flex: 1; min-width: 0; display: flex; flex-direction: column; } .laeuft > ha-icon { color: var(--akzent); flex: none; }
      .weiter { display: flex; gap: 14px; border: 1px solid var(--rand); border-radius: 14px; padding: 12px; margin: 8px 0 12px; } .gross { position: relative; flex: 0 0 40%; aspect-ratio: 16/9; border-radius: 10px; overflow: hidden; background: #000; align-self: flex-start; } .gross img, .klein-bild img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .w-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; } .w-text b { font-size: 16px; font-weight: 600; overflow-wrap: anywhere; } .w-text .knoepfe { margin-bottom: 0; }
      .balken { position: absolute; left: 0; right: 0; bottom: 0; height: 4px; background: rgba(255,255,255,.45); } .balken span { display: block; height: 100%; background: var(--akzent); }
      .leiste { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
      input:not([type=checkbox]), select { font: inherit; color: var(--ink); background: var(--card-background-color, transparent); border: 1px solid var(--rand); border-radius: 8px; padding: 8px 9px; min-width: 0; box-sizing: border-box; }
      .sortieren { align-items: center; } .sortieren > span { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; color: var(--ink2); } .sortieren ha-icon { --mdc-icon-size: 17px; }
      #suche { flex: 1 1 160px; max-width: 280px; } #abosuche { width: 100%; margin-top: 10px; }
      .knopf.zurueck { margin-bottom: 10px; } .knopf:disabled { opacity: .45; cursor: default; }
      .bereiche { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; background: var(--wash); border-radius: 12px; padding: 4px; margin-top: 10px; } .bereiche button { display: flex; align-items: center; justify-content: center; gap: 6px; font: inherit; color: var(--ink2); background: none; border: 0; border-radius: 9px; padding: 9px 6px; cursor: pointer; } .bereiche button.an { background: var(--card-background-color, #fff); color: var(--akzent); font-weight: 600; box-shadow: 0 1px 3px rgba(0,0,0,.18); } .bereiche ha-icon { --mdc-icon-size: 19px; }
      .z-reihe { display: flex; align-items: center; } .z-reihe .zeile { flex: 1; min-width: 0; } .plus { flex: none; width: 44px; height: 44px; display: grid; place-items: center; border: 1px solid var(--rand); border-radius: 50%; background: none; color: var(--akzent); cursor: pointer; margin: 0 2px 0 6px; } .plus.drin { background: var(--wash); border-color: var(--akzent); }
      .bereiche.fuenf { grid-template-columns: repeat(5, minmax(0, 1fr)); } @media (max-width: 1000px) { .bereiche.fuenf button { flex-direction: column; gap: 2px; font-size: 13px; padding: 7px 2px; } }
      .bereiche.vier { grid-template-columns: repeat(4, minmax(0, 1fr)); } #plsuche { width: 100%; margin-top: 10px; } .pz { border: 1px solid var(--akzent); border-radius: 14px; padding: 6px 12px 10px; } .pz-zeile { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 6px 0; border-bottom: 1px solid var(--rand); } .pz-zeile > span:first-child { flex: 1 1 160px; overflow-wrap: anywhere; } .pz .chip { min-height: 34px; } .auftrag { flex-wrap: wrap; } .auftrag > div:first-of-type { flex: 1 1 200px; } .auftrag > .knoepfe { flex: none; flex-direction: row; margin: 0; }
      .griff { flex: none; width: 36px; align-self: stretch; min-height: 48px; display: grid; place-items: center; border: 0; background: none; color: var(--ink2); padding: 0; cursor: grab; touch-action: none; } .sreihe { background: var(--card-background-color, #fff); } .sreihe:not(.zieht) { transition: transform .15s; } .sreihe.zieht { position: relative; z-index: 3; box-shadow: 0 4px 16px rgba(0,0,0,.35); cursor: grabbing; } .weg-zeile { display: flex; align-items: center; gap: 10px; padding: 6px 0; } .weg-zeile .klein-bild { flex-basis: 80px; } .weg-zeile .knopf { flex: none; } [hidden] { display: none !important; } #listensuche { width: 100%; }
      .gewaehlt { background: color-mix(in srgb, var(--akzent) 12%, transparent); border-radius: 10px; } .gewaehlt .zeile > ha-icon { color: var(--akzent); }
      .auswahl { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; background: var(--card-background-color, #fff); border: 1px solid var(--akzent); border-radius: 14px; padding: 6px 12px; box-shadow: 0 2px 10px rgba(0,0,0,.25); } .auswahl .knoepfe { margin: 0; } #auswahl { position: sticky; bottom: calc(10px + env(safe-area-inset-bottom, 0px)); z-index: 2; margin-top: 8px; }
      dialog { border: 0; border-radius: 16px; padding: 14px 16px; width: min(440px, calc(100vw - 32px)); max-height: 80vh; box-sizing: border-box; overflow: auto; color: var(--ink); background: var(--card-background-color, #fff); font-size: 14px; line-height: 1.4; box-shadow: 0 6px 30px rgba(0,0,0,.35); } dialog::backdrop { background: rgba(0,0,0,.45); }
      .f-kopf { display: flex; justify-content: space-between; align-items: center; gap: 8px; } .f-kopf b { font-size: 16px; } .f-liste { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 46px; font: inherit; font-size: 15px; text-align: left; color: var(--ink); background: none; border: 0; border-bottom: 1px solid var(--rand); padding: 8px 4px; cursor: pointer; } .f-liste ha-icon { color: var(--akzent); flex: none; } .f-liste span { overflow-wrap: anywhere; }
      .suchkopf p { margin: 6px 0; } .suchkopf .chips { margin: 6px 0; } a.chip { text-decoration: none; color: var(--akzent); } .fund { overflow-wrap: anywhere; font-style: italic; }
      .blaettern { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: 6px; margin-bottom: 10px; } .blaettern .knopf { min-width: 0; min-height: 38px; } .blatt span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .blatt ha-icon { flex: none; } .blatt.vor { justify-self: start; max-width: 100%; } .blatt.nach { justify-self: end; max-width: 100%; flex-direction: row-reverse; } .blatt:disabled { opacity: .45; cursor: default; } .knopf.an { background: var(--wash); border-color: var(--akzent); } .knopf.warnung { color: var(--rot); border-color: var(--rot); } .knopf.warnung:not(.flach) { background: var(--rot); color: #fff; } .kanal { width: 34px; height: 34px; border-radius: 50%; object-fit: cover; flex: none; } .titel span { overflow-wrap: anywhere; }
      .anzahl { display: flex; align-items: center; gap: 12px; background: color-mix(in srgb, var(--akzent) 14%, transparent); border-radius: 12px; padding: 8px 14px; margin: 10px 0; } .anzahl > b { font-size: 32px; line-height: 1.1; color: var(--akzent); } .anzahl > div { display: flex; flex-direction: column; } .anzahl span { font-size: 15px; font-weight: 600; } .anzahl.null { background: var(--wash); } .anzahl.null > b { color: var(--ink2); }
      .auto { display: flex; align-items: center; justify-content: space-between; gap: 4px 12px; flex-wrap: wrap; font-size: 13px; color: var(--ink2); margin: 8px 0; } .auto b { color: var(--ink); font-weight: 500; } .auto-feld { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; } .auto-feld input { width: 84px; margin: 0 2px; } .auto > small { flex-basis: 100%; }
      .reihe-start { display: flex; flex-direction: column; gap: 2px; margin: 10px 0; } .reihe-start .knoepfe { margin: 6px 0 0; } #reihe .laeuft { flex-wrap: wrap; } #reihe .laeuft > div:first-of-type { flex: 1 1 200px; } #reihe .laeuft .knoepfe { flex: none; flex-direction: row; margin: 0; } .rest { color: var(--akzent); font-weight: 600; }
      .fern { flex-wrap: wrap; } .fern > div:first-of-type { flex: 1 1 220px; } .laeuft > .fb { display: flex; flex-direction: row; flex: 0 0 auto; flex-wrap: wrap; align-items: center; gap: 6px 10px; } .fb .knopf:disabled { opacity: .45; cursor: default; } .ton { display: inline-flex; align-items: center; gap: 4px; } .ton b { min-width: 48px; text-align: center; } .knopf.rund { min-width: 42px; min-height: 42px; padding: 0; justify-content: center; border-radius: 50%; }
      .summe { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; color: var(--ink2); font-size: 13px; margin: 8px 0; }
      .g-zahl { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px; font-size: 12px; font-weight: 600; line-height: 1; letter-spacing: 0; flex: none; background: var(--accent-color, #ff9800); color: var(--text-accent-color, #fff); }
      .g-zahl.grau { background: color-mix(in srgb, var(--secondary-text-color, #727272) 20%, transparent); color: var(--primary-text-color, #212121); }
      .g-summe { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin: 10px 0; font-size: 14px; } .g-gesamt { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; } .g-plus { color: var(--secondary-text-color); }
      .g-chip { display: inline-flex; align-items: center; gap: 6px; font: inherit; font-size: 13px; cursor: pointer; color: var(--primary-text-color); background: color-mix(in srgb, var(--f, var(--primary-color)) 13%, var(--card-background-color, #fff)); border: 1px solid color-mix(in srgb, var(--f, var(--primary-color)) 40%, transparent); border-radius: 18px; padding: 5px 10px; }
      .g-chip ha-icon { --mdc-icon-size: 18px; color: var(--f, var(--primary-color)); }
      .g-bereich { background: color-mix(in srgb, var(--f, var(--primary-color)) 13%, var(--card-background-color, #fff)); border: 1px solid color-mix(in srgb, var(--f, var(--primary-color)) 40%, transparent); border-left: 6px solid var(--f, var(--primary-color)); border-radius: 12px; padding: 10px 12px; margin: 18px 0; }
      .g-bereich > h3, .g-bereich > h4 { display: flex; align-items: center; gap: 8px; font-size: 16px; margin: 0 0 8px; } .g-bereich > h3 ha-icon, .g-bereich > h4 ha-icon { --mdc-icon-size: 21px; color: var(--f, var(--primary-color)); flex: none; }
      .stern { color: var(--accent-color, #ff9800); } .fertig-kopf { padding: 0; } .klappe { width: 100%; display: flex; justify-content: space-between; align-items: center; min-height: 44px; padding: 4px; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
      .gruppe { margin: 14px 0 2px; padding: 0 4px 4px; font-size: 15px; color: var(--akzent); border-bottom: 1px solid var(--rand); } .zeile.abo { border-bottom: 1px solid var(--rand); } .abo .offen { display: inline-block; min-width: 14px; margin-left: 6px; padding: 1px 8px; border-radius: 999px; background: var(--akzent); color: var(--text-primary-color, #fff); font-size: 15px; line-height: 1.25; font-weight: 700; text-align: center; vertical-align: middle; } .abo .offen.null { min-width: 0; padding: 0 7px; background: var(--wash); color: var(--ink2); font-size: 13px; font-weight: 400; } .zeile.abo.hat-neue { background: color-mix(in srgb, var(--akzent) 12%, transparent); box-shadow: inset 4px 0 0 var(--akzent); padding-left: 12px; } .abo .z-text b { font-size: 15px; }
      .eine { display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; } .rot { color: var(--rot); } .dreht { animation: dreht 1.1s linear infinite; } @keyframes dreht { to { transform: rotate(360deg); } } @media (prefers-reduced-motion: reduce) { .dreht { animation: none; } }
      .folge.neu { background: color-mix(in srgb, var(--akzent) 14%, transparent); box-shadow: inset 4px 0 0 var(--akzent); } .neu .zeile { padding-left: 12px; } .neu .z-text b { font-weight: 700; } .marke { display: inline-block; background: var(--akzent); color: var(--text-primary-color, #fff); border-radius: 9px; padding: 1px 8px; margin-right: 6px; font-size: 11px; font-weight: 700; }
      .folge { border-bottom: 1px solid var(--rand); } .folge.auf { border-radius: 10px; } .folge.auf:not(.neu) { background: var(--wash); }
      .zeile { display: flex; align-items: center; gap: 10px; width: 100%; border: 0; background: none; color: inherit; font: inherit; text-align: left; padding: 8px 4px; cursor: pointer; } .zeile > ha-icon { flex: none; color: var(--ink2); } .fertig .zeile > ha-icon { color: var(--gut); }
      .klein-bild { position: relative; flex: 0 0 112px; aspect-ratio: 16/9; border-radius: 8px; overflow: hidden; background: #000; } .klein-bild i { position: absolute; right: 4px; bottom: 6px; font-style: normal; font-size: 11px; color: #fff; background: rgba(0,0,0,.75); border-radius: 4px; padding: 0 4px; }
      .z-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; } .z-text b { font-weight: 500; overflow-wrap: anywhere; }
      .details { padding: 0 8px 10px; } .stelle { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px; }
      section { border-top: 1px solid var(--rand); padding: 6px 0 12px; margin-top: 10px; } h3 { font-size: 16px; margin: 8px 0; } section p { margin: 6px 0; }
      section label { display: flex; flex-direction: column; gap: 4px; margin: 10px 0; font-size: 13px; } section label.haken { flex-direction: row; align-items: center; } section select { width: 100%; }
      .reihe { display: flex; gap: 8px; margin: 8px 0; flex-wrap: wrap; } .reihe input { flex: 1 1 200px; } .gut-text { color: var(--gut); display: flex; align-items: center; gap: 5px; }
      summary { cursor: pointer; padding: 4px 0; } section ol { padding-left: 20px; } section li { margin: 6px 0; }
      .erkl { border-top: 1px solid var(--rand); font-size: 13px; } .erkl summary { display: flex; align-items: center; gap: 6px; color: var(--ink2); padding: 8px 0; list-style: none; } .erkl summary::-webkit-details-marker { display: none; } .erkl ha-icon { --mdc-icon-size: 17px; } .erkl ul { padding-left: 18px; margin: 4px 0 10px; } .erkl li { margin: 4px 0; } .erkl code { overflow-wrap: anywhere; } #erkl { margin-top: 14px; } .version { font-size: 11px; color: var(--ink2); }
      @media (max-width: 560px) { .weiter { flex-direction: column; } .gross { flex: none; width: 100%; } #suche { max-width: none; } .klein-bild { flex-basis: 96px; } .bereiche button { flex-direction: column; gap: 2px; font-size: 12px; padding: 7px 2px; } .bereiche.fuenf { grid-template-columns: repeat(3, minmax(0, 1fr)); } .bereiche.vier { grid-template-columns: 1fr 1fr; } .bereiche.vier button { flex-direction: row; gap: 6px; font-size: 13px; } }
    `;
  }
}

if (!customElements.get("pebs-youtube-serien-karte")) {
  customElements.define("pebs-youtube-serien-karte", PebsYoutubeSerienKarte);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "pebs-youtube-serien-karte", name: "peBs YouTube-Serien", description: "YouTube-Kanäle der Reihe nach als Serie am Fernseher schauen, mit Weiterschauen" });
}
