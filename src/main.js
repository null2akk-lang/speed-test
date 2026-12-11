(() => {
  "use strict";
  const BASE = "https://speed.cloudflare.com";
  const DUR = 8000;            // длительность фазы загрузки/отдачи, мс
  const CIRC = 2 * Math.PI * 110;
  const $ = id => document.getElementById(id);

  /* ---------- i18n ---------- */
  const L = {
    ru: {
      title: "Насколько быстр ваш интернет", sub: "Один тест. Четыре показателя.",
      start: "Начать", again: "Повторить", running: "Идёт тест…",
      ping: "Пинг", jitter: "Джиттер", dl: "Загрузка", ul: "Отдача",
      ip: "IP-адрес", isp: "Провайдер", loc: "Расположение", srv: "Сервер",
      history: "История", clear: "Очистить", empty: "Здесь появятся ваши замеры.",
      pPing: "Измеряем задержку", pDl: "Загрузка", pUl: "Отдача", pDone: "Готово",
      error: "Не удалось выполнить тест. Проверьте подключение и повторите.",
      note: "Тест выполняется в браузере и даёт приблизительный результат. На него влияют Wi-Fi, VPN и нагрузка на устройство."
    },
    en: {
      title: "How fast is your internet", sub: "One test. Four numbers.",
      start: "Start", again: "Test again", running: "Testing…",
      ping: "Ping", jitter: "Jitter", dl: "Download", ul: "Upload",
      ip: "IP address", isp: "Provider", loc: "Location", srv: "Server",
      history: "History", clear: "Clear", empty: "Your results will appear here.",
      pPing: "Measuring latency", pDl: "Download", pUl: "Upload", pDone: "Done",
      error: "The test failed. Check your connection and try again.",
      note: "The test runs in your browser and gives an approximate result. Wi-Fi, VPN and device load can affect it."
    }
  };
  let lang = (navigator.language || "").startsWith("ru") ? "ru" : "en";
  try { const s = localStorage.getItem("lang"); if (s) lang = s; } catch (e) {}
  const t = k => L[lang][k];

  function applyLang() {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i]").forEach(el => {
      if (el.id === "go") return;
      el.textContent = t(el.dataset.i);
    });
    document.querySelectorAll("[data-lang]").forEach(b =>
      b.setAttribute("aria-pressed", b.dataset.lang === lang));
    $("go").textContent = running ? t("running") : (hasRun ? t("again") : t("start"));
    renderHistory();
  }

  /* ---------- gauge ---------- */
  const bar = $("bar");
  bar.style.strokeDasharray = CIRC;
  bar.style.strokeDashoffset = CIRC;
  let target = 0, shown = 0;

  function setTarget(v) { target = v; }
  function frame() {
    shown += (target - shown) * 0.14;
    if (Math.abs(target - shown) < 0.01) shown = target;
    const f = Math.min(1, Math.log10(1 + shown) / Math.log10(1001)); // 0–1000 Mbps, логарифмическая шкала
    bar.style.strokeDashoffset = CIRC * (1 - f);
    $("value").textContent = shown >= 100 ? Math.round(shown) : shown.toFixed(shown >= 10 ? 1 : 2);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  /* ---------- helpers ---------- */
  const fmt = v => v >= 100 ? Math.round(v) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
  const bust = () => "&r=" + Math.random().toString(36).slice(2);
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function setLive(id) {
    ["ping", "jitter", "dl", "ul"].forEach(k => $("s-" + k).classList.toggle("live", k === id));
  }
  function setUnit(u) { $("unit").textContent = u; }

  // Измеритель скорости: первую секунду считаем прогревом (TCP slow start) и не учитываем
  function makeMeter(cb) {
    const t0 = performance.now();
    let bytes = 0, b1 = 0, t1 = null, speed = 0;
    const id = setInterval(() => {
      const now = performance.now();
      if (t1 === null && now - t0 >= 1000) { t1 = now; b1 = bytes; }
      const b = t1 === null ? bytes : bytes - b1;
      const from = t1 === null ? t0 : t1;
      const dt = (now - from) / 1000;
      if (dt > 0.2) { speed = b * 8 / 1e6 / dt; cb(speed); }
    }, 150);
    return { add: n => { bytes += n; }, stop: () => { clearInterval(id); return speed; } };
  }

  /* ---------- tests ---------- */
  async function testPing() {
    const times = [];
    for (let i = 0; i < 11; i++) {
      const s = performance.now();
      await fetch(`${BASE}/__down?bytes=0${bust()}`, { cache: "no-store" });
      times.push(performance.now() - s);
      await sleep(40);
    }
    times.shift(); // первый запрос включает установку соединения
    const sorted = [...times].sort((a, b) => a - b);
    const ping = sorted[Math.floor(sorted.length / 2)];
    let jit = 0;
    for (let i = 1; i < times.length; i++) jit += Math.abs(times[i] - times[i - 1]);
    return { ping, jitter: jit / (times.length - 1) };
  }

  async function testDownload() {
    const ctrl = new AbortController();
    const meter = makeMeter(s => { setTarget(s); });
    const t0 = performance.now();
    const worker = async () => {
      while (performance.now() - t0 < DUR) {
        try {
          const r = await fetch(`${BASE}/__down?bytes=25000000${bust()}`, { cache: "no-store", signal: ctrl.signal });
          const rd = r.body.getReader();
          for (;;) {
            const { done, value } = await rd.read();
            if (done) break;
            meter.add(value.length);
          }
        } catch (e) { if (e.name === "AbortError") return; throw e; }
      }
    };
    const timer = setTimeout(() => ctrl.abort(), DUR);
    try { await Promise.all([worker(), worker(), worker(), worker()]); }
    finally { clearTimeout(timer); }
    return meter.stop();
  }

  async function testUpload() {
    const chunk = new Uint8Array(2 * 1024 * 1024);
    for (let i = 0; i < chunk.length; i += 65536)
      crypto.getRandomValues(chunk.subarray(i, i + 65536));
    const blob = new Blob([chunk]);
    const meter = makeMeter(s => { setTarget(s); });
    const t0 = performance.now();
    const active = new Set();
    let failed = 0;
    const worker = () => new Promise(async resolve => {
      while (performance.now() - t0 < DUR) {
        await new Promise(done => {
          const x = new XMLHttpRequest();
          let last = 0;
          active.add(x);
          x.open("POST", `${BASE}/__up?r=${Math.random().toString(36).slice(2)}`);
          x.upload.onprogress = e => { meter.add(e.loaded - last); last = e.loaded; };
          x.onload = x.onabort = () => { active.delete(x); done(); };
          x.onerror = () => { active.delete(x); failed++; done(); };
          x.send(blob);
        });
        if (failed > 3) break;
      }
      resolve();
    });
    const timer = setTimeout(() => active.forEach(x => x.abort()), DUR);
    await Promise.all([worker(), worker(), worker()]);
    clearTimeout(timer);
    const s = meter.stop();
    if (!s) throw new Error("upload");
    return s;
  }

  async function loadMeta() {
    try {
      const m = await (await fetch(`${BASE}/meta`, { cache: "no-store" })).json();
      $("i-ip").textContent = m.clientIp || "–";
      $("i-isp").textContent = m.asOrganization || "–";
      $("i-loc").textContent = [m.city, m.country].filter(Boolean).join(", ") || "–";
      $("i-srv").textContent = m.colo ? "Cloudflare " + m.colo : "Cloudflare";
    } catch (e) { /* информация необязательна */ }
  }

  /* ---------- history ---------- */
  const KEY = "speedtest-history";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  const save = a => { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} };

  function renderHistory() {
    const list = load();
    const ul = $("hist");
    $("clear").style.display = list.length ? "" : "none";
    if (!list.length) { ul.innerHTML = `<li class="empty" style="display:block">${t("empty")}</li>`; return; }
    ul.innerHTML = list.map(r => {
      const d = new Date(r.t).toLocaleString(lang === "ru" ? "ru-RU" : "en-US", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      return `<li><span class="when">${d}</span><span>↓ ${fmt(r.dl)}</span><span>↑ ${fmt(r.ul)}</span><span>${Math.round(r.ping)} ms</span></li>`;
    }).join("");
  }

  /* ---------- run ---------- */
  let running = false, hasRun = false;

  async function run() {
    if (running) return;
    running = true;
    $("go").disabled = true;
    $("go").textContent = t("running");
    $("err").textContent = "";
    ["ping", "jitter", "dl", "ul"].forEach(k => $("n-" + k).textContent = "–");
    setTarget(0);
    try {
      setLive("ping"); setUnit("ms"); $("phase").textContent = t("pPing");
      const p = await testPing();
      $("n-ping").textContent = Math.round(p.ping);
      $("n-jitter").textContent = p.jitter.toFixed(1);
      setTarget(p.ping);

      setLive("dl"); setUnit("Mbps"); setTarget(0); shown = 0; $("phase").textContent = t("pDl");
      const dl = await testDownload();
      $("n-dl").textContent = fmt(dl);

      setLive("ul"); setTarget(0); $("phase").textContent = t("pUl");
      const ul = await testUpload();
      $("n-ul").textContent = fmt(ul);

      setLive(null); setTarget(dl); $("phase").textContent = t("pDone");
      const h = load(); h.unshift({ t: Date.now(), ping: p.ping, dl, ul }); save(h.slice(0, 8));
      renderHistory();
    } catch (e) {
      setLive(null); setTarget(0); $("phase").textContent = "";
      $("err").textContent = t("error");
    } finally {
      running = false; hasRun = true;
      $("go").disabled = false;
      $("go").textContent = t("again");
    }
  }

  /* ---------- init ---------- */
  $("go").addEventListener("click", run);
  $("clear").addEventListener("click", () => { save([]); renderHistory(); });
  document.querySelectorAll("[data-lang]").forEach(b => b.addEventListener("click", () => {
    lang = b.dataset.lang;
    try { localStorage.setItem("lang", lang); } catch (e) {}
    applyLang();
  }));
  applyLang();
  loadMeta();
})();
