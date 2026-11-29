/* ELD site search: loads a small index of every page and searches it in the browser (no outside service). */
(function () {
  var input = document.getElementById('search-q');
  var list = document.getElementById('search-results');
  var status = document.getElementById('search-status');
  var help = document.getElementById('search-help');
  if (!input || !list) return;

  var STOP = ' a an and are as at be by can do does for from how i in is it me my of on or the to we what when where which who why will with you your about much any get there their this that our us '.split(' ');
  var SYN = { price: ['cost', 'pricing', 'quote'], cost: ['price', 'pricing', 'quote'], prices: ['price', 'cost'], costs: ['cost', 'price'],
    quote: ['quotation', 'price'], ring: ['arena'], menage: ['arena'], manege: ['arena'], footing: ['surface', 'sand'],
    harrow: ['spread-a-bar', 'grader'], leveller: ['spread-a-bar', 'grader'], leveler: ['spread-a-bar', 'grader'],
    grader: ['spread-a-bar', 'maintenance'], drag: ['spread-a-bar'], job: ['employment'], jobs: ['employment'], career: ['employment'], careers: ['employment'],
    work: ['employment', 'projects'], founder: ['todd'], owner: ['todd'], drain: ['drainage'], drains: ['drainage'], buy: ['shop', 'order'], purchase: ['shop', 'order'], phone: ['contact', 'call'], email: ['contact'] };

  function norm(s) {
    return (s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/(\d+)\s*m?\s*(?:x|by)\s*(\d+)\s*m?\b/g, '$1m $2m')
      .replace(/[’']/g, '');
  }
  function words(s) {
    var out = [];
    norm(s).replace(/[a-z0-9]+(?:-[a-z0-9]+)*/g, function (w) {
      out.push(w);
      if (w.indexOf('-') > -1) { out.push(w.replace(/-/g, '')); w.split('-').forEach(function (p) { if (p) out.push(p); }); }
    });
    return out;
  }
  function stem(w) {
    if (w.length > 5 && /ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (w.length > 5 && /ing$/.test(w)) return w.slice(0, -3);
    if (w.length > 4 && /es$/.test(w) && !/(ses|ues)$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) return w.slice(0, -1);
    return w;
  }

  var docs = null, loading = null;
  function load() {
    if (loading) return loading;
    loading = fetch(window.ELD_SEARCH || '/assets/search-index.json').then(function (r) { return r.json(); }).then(function (data) {
      docs = data.map(function (d) {
        var f = { t: words(d.t), d: words(d.d), h: words(d.h), s: words(d.s), x: words(d.x) };
        return { raw: d, f: f };
      });
      return docs;
    });
    return loading;
  }

  // How well one query term matches a list of words: exact 1, stem/prefix .7, none 0
  function hit(term, list) {
    var best = 0, n = 0, st = stem(term);
    for (var i = 0; i < list.length; i++) {
      var w = list[i];
      if (w === term) { best = 1; n++; }
      else if (stem(w) === st || (term.length > 2 && w.indexOf(term) === 0)) { if (best < .7) best = .7; n++; }
    }
    return { s: best, n: n };
  }
  var WEIGHT = { t: 14, h: 6, d: 5, s: 3 };
  function scoreTerm(term, doc) {
    var total = 0;
    for (var k in WEIGHT) { var r = hit(term, doc.f[k]); total += r.s * WEIGHT[k]; }
    var b = hit(term, doc.f.x);
    total += b.s * Math.min(b.n, 6);
    return total;
  }

  function search(q) {
    var raw = words(q);
    var terms = raw.filter(function (w) { return STOP.indexOf(w) < 0; });
    if (!terms.length) terms = raw;
    terms = terms.filter(function (w, i) { return terms.indexOf(w) === i; });
    if (!terms.length) return { terms: [], results: [], partial: false };
    // per-document score for each term (synonyms count a little less)
    var table = docs.map(function (doc) {
      return terms.map(function (t) {
        var s = scoreTerm(t, doc);
        if (!s && SYN[t]) SYN[t].forEach(function (alt) { s = Math.max(s, scoreTerm(alt, doc) * .8); });
        return s;
      });
    });
    // rarer words matter more: "drainage" outweighs "arena", which is on almost every page
    var idf = terms.map(function (t, i) {
      var df = table.filter(function (row) { return row[i] > 0; }).length;
      return Math.log(1 + docs.length / (1 + df));
    });
    var scored = docs.map(function (doc, di) {
      var score = 0, matched = 0;
      table[di].forEach(function (s, i) { if (s) { matched++; score += s * idf[i]; } });
      // phrase bonus: the whole query appears as written
      var phrase = norm(q).trim();
      if (terms.length > 1 && phrase.length > 4) {
        if (norm(doc.raw.t).indexOf(phrase) > -1) score += 20;
        else if (norm(doc.raw.x).indexOf(phrase) > -1 || norm(doc.raw.d).indexOf(phrase) > -1) score += 8;
      }
      return { doc: doc, score: score, matched: matched };
    }).filter(function (r) { return r.matched; });
    var full = scored.filter(function (r) { return r.matched === terms.length; });
    var partial = !full.length && scored.length > 0;
    var res = (full.length ? full : scored).sort(function (a, b) { return b.matched - a.matched || b.score - a.score; });
    return { terms: terms, results: res.slice(0, 20), partial: partial, idf: idf };
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function rx(terms) {
    var parts = [];
    terms.forEach(function (t) { parts.push(t); var s = stem(t); if (s !== t) parts.push(s); if (SYN[t]) parts = parts.concat(SYN[t]); });
    parts = parts.filter(function (p) { return p.length > 1; }).map(function (p) { return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/-/g, '[- ]?'); });
    return parts.length ? new RegExp('\\b(' + parts.join('|') + ')[a-z]*', 'gi') : null;
  }
  function mark(text, re) { return re ? esc(text).replace(re, '<mark>$&</mark>') : esc(text); }
  function snippet(d, terms, idf) {
    var text = d.x || d.d || '';
    var res = terms.map(function (t) { return rx([t]); });
    var hits = [];
    res.forEach(function (r, i) { if (!r) return; var m; r.lastIndex = 0; while ((m = r.exec(text)) && hits.length < 400) hits.push({ at: m.index, i: i }); });
    if (!hits.length) return d.d || text.slice(0, 180);
    var best = null, bestScore = -1;
    hits.forEach(function (h) {
      var seen = {}, sc = 0;
      hits.forEach(function (o) { if (o.at >= h.at - 60 && o.at <= h.at + 140 && !seen[o.i]) { seen[o.i] = 1; sc += idf[o.i] || 1; } });
      if (sc > bestScore) { bestScore = sc; best = h; }
    });
    var start = Math.max(0, best.at - 70), end = Math.min(text.length, best.at + 150);
    if (start > 0) { var sp = text.indexOf(' ', start); if (sp > -1 && sp < best.at) start = sp + 1; }
    if (end < text.length) { var sp2 = text.lastIndexOf(' ', end); if (sp2 > best.at) end = sp2; }
    return (start > 0 ? '… ' : '') + text.slice(start, end) + (end < text.length ? ' …' : '');
  }

  function render(q) {
    var r = search(q);
    var re = rx(r.terms);
    list.innerHTML = r.results.map(function (x) {
      var d = x.doc.raw;
      return '<li class="search-result"><a href="' + esc(d.u) + '"><span class="sr-section">' + esc(d.s || 'Equestrian Land Developments') + '</span>' +
        '<span class="sr-title">' + mark(d.t, re) + '</span><span class="sr-snip">' + mark(snippet(d, r.terms, r.idf), re) + '</span></a></li>';
    }).join('');
    if (!r.results.length) status.innerHTML = 'No pages found for <strong>' + esc(q) + '</strong>. Try fewer or different words.';
    else status.innerHTML = r.results.length + (r.results.length === 1 ? ' page' : ' pages') + ' found for <strong>' + esc(q) + '</strong>' +
      (r.partial ? ' <span class="muted">(showing pages that match some of your words)</span>' : '');
    help.hidden = false;
  }

  var timer;
  function run(push) {
    var q = input.value.trim();
    var url = q ? '/search/?q=' + encodeURIComponent(q).replace(/%20/g, '+') : '/search/';
    try { history.replaceState(null, '', url); } catch (e) {}
    if (q.length < 2) { list.innerHTML = ''; status.textContent = q ? 'Keep typing…' : ''; help.hidden = true; return; }
    status.textContent = docs ? status.textContent : 'Searching…';
    load().then(function () { if (input.value.trim() === q) render(q); })
      .catch(function () { status.textContent = 'Sorry, search isn\'t working right now. Please use the menu or call us.'; help.hidden = false; });
  }
  input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(run, 140); });
  input.form.addEventListener('submit', function (e) { e.preventDefault(); clearTimeout(timer); run(); var first = list.querySelector('a'); if (first && window.matchMedia('(max-width: 640px)').matches) input.blur(); });
  input.addEventListener('focus', load, { once: true });

  var q0 = new URLSearchParams(location.search).get('q');
  if (q0) { input.value = q0; run(); }
  else load();
  if (!('ontouchstart' in window)) input.focus();
})();
