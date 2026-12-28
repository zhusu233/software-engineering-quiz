/* 软件工程 · 期末刷题 —— 交互逻辑（原生 JS，无依赖） */
(function () {
  'use strict';

  var BANK = window.QUIZ_BANK || [];
  var KIND_LABEL = { choice: '单选', judge: '判断', fill: '填空', short: '简答', trans: '翻译' };
  var FILTERS = [
    { key: 'all', label: '全部' },
    { key: 'choice', label: '单选' },
    { key: 'judge', label: '判断' },
    { key: 'fill', label: '填空' },
    { key: 'short', label: '简答' },
    { key: 'trans', label: '翻译' },
    { key: 'wrong', label: '错题' },
    { key: 'star', label: '收藏' }
  ];
  var CHAPS = ['all', '第1章', '第2章', '第3章', '第5章', '第6章', '第7章', '第8章'];
  var LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
  var LS_KEY = 'cuit-se-quiz-v1';

  var $ = function (id) { return document.getElementById(id); };
  var card = $('card'), chipsEl = $('chips'), chapChipsEl = $('chapChips');
  var statText = $('statText'), statFill = $('statFill');
  var sheetMask = $('sheetMask'), sheetGrid = $('sheetGrid'), toastEl = $('toast');
  var prevBtn = $('prevBtn'), nextBtn = $('nextBtn'), sheetBtn = $('sheetBtn');

  function defaultState() {
    return { answers: {}, marks: {}, stars: {}, peeked: {}, drafts: {}, filter: 'all', chap: 'all', idx: 0 };
  }
  var S = load();

  function load() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        var d = defaultState();
        for (var k in d) if (o[k] !== undefined) d[k] = o[k];
        return d;
      }
    } catch (e) { /* ignore */ }
    return defaultState();
  }
  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) { /* ignore */ }
  }

  /* ---------- text formatting ---------- */
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function inline(t) {
    return esc(t)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  }
  function fmt(s) {
    var lines = String(s == null ? '' : s).split('\n'), out = [], buf = [], pre = false, prebuf = [];
    function flushText() {
      if (buf.length) { out.push('<p>' + buf.map(inline).join('<br>') + '</p>'); buf = []; }
    }
    lines.forEach(function (ln) {
      if (ln.trim().slice(0, 3) === '```') {
        if (!pre) { flushText(); pre = true; prebuf = []; }
        else { out.push('<pre>' + esc(prebuf.join('\n')) + '</pre>'); pre = false; prebuf = []; }
        return;
      }
      if (pre) prebuf.push(ln); else buf.push(ln);
    });
    if (pre) out.push('<pre>' + esc(prebuf.join('\n')) + '</pre>');
    flushText();
    return out.join('');
  }

  /* ---------- filtering ---------- */
  function isWrong(q) {
    var a = S.answers[q.id];
    if (a && a.correct === false) return true;
    return S.marks[q.id] === 'nope';
  }
  function baseList() {
    return BANK.filter(function (q) { return S.chap === 'all' || q.chap === S.chap; });
  }
  function listFor(key) {
    var arr = baseList();
    if (key === 'all') return arr;
    if (key === 'wrong') return arr.filter(isWrong);
    if (key === 'star') return arr.filter(function (q) { return !!S.stars[q.id]; });
    return arr.filter(function (q) { return q.kind === key; });
  }
  function curList() { return listFor(S.filter); }

  function classify(q) {
    var a = S.answers[q.id];
    if (a && typeof a.correct === 'boolean') return a.correct ? 'ok' : 'bad';
    if (S.peeked[q.id]) return 'seen';
    return '';
  }

  function relTime(ts) {
    if (!ts) return '';
    var d = Date.now() - ts;
    if (d < 60 * 1000) return '刚刚';
    if (d < 3600 * 1000) return Math.floor(d / 60000) + ' 分钟前';
    if (d < 86400 * 1000) return Math.floor(d / 3600000) + ' 小时前';
    return Math.floor(d / 86400000) + ' 天前';
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toastEl.classList.remove('show'); }, 1400);
  }

  /* ---------- fill / translation grading ---------- */
  function normText(s) {
    return String(s == null ? '' : s)
      .replace(/[\uFF01-\uFF5E]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0); })
      .replace(/[\s\u3000]+/g, '')
      .replace(/[，,。.、；;:：!！?？"'“”‘’()（）]/g, '')
      .toLowerCase();
  }
  function altSet(part) {
    var out = {};
    function add(x) { x = normText(x); if (x) out[x] = 1; }
    add(part);
    var stripped = part.replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '').trim();
    add(stripped);
    var re = /[（(]([^）)]*)[）)]/g, m;
    while ((m = re.exec(part))) {
      var inner = m[1].replace(/^或/, '').trim();
      add(inner);
      add(stripped + inner);
    }
    if (part.indexOf('/') >= 0) part.split('/').forEach(add);
    return Object.keys(out);
  }
  function fillSets(q) {
    var parts = String(q.answer).split(/[；;]/).map(function (s) { return s.trim(); }).filter(Boolean);
    return parts.map(altSet);
  }
  function splitUser(s) {
    return String(s == null ? '' : s).split(/[;；,，、\n]/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function checkTyped(q, input) {
    var sets = fillSets(q);
    var toks = splitUser(input).map(normText).filter(Boolean);
    if (!toks.length) return false;
    if (toks.length === sets.length) {
      var ok = true;
      for (var i = 0; i < sets.length; i++) {
        if (sets[i].indexOf(toks[i]) < 0) { ok = false; break; }
      }
      if (ok) return true;
    }
    var flat = normText(input);
    if (flat === normText(q.answer)) return true;
    var concat = sets.map(function (s) { return s[0]; }).join('');
    if (flat === concat) return true;
    return false;
  }

  /* ---------- top / chips ---------- */
  function renderTop() {
    var done = 0, right = 0, graded = 0;
    BANK.forEach(function (q) {
      var a = S.answers[q.id];
      if (a) done++;
      if (a && typeof a.correct === 'boolean') { graded++; if (a.correct) right++; }
    });
    var pct = graded ? Math.round(right / graded * 100) : 0;
    statText.textContent = '已做 ' + done + '/' + BANK.length + (graded ? ' · ' + pct + '%' : '');
    statFill.style.width = (BANK.length ? (done / BANK.length * 100) : 0) + '%';
  }

  function renderChips() {
    var html = '';
    FILTERS.forEach(function (f) {
      var n = listFor(f.key).length;
      html += '<button type="button" class="chip' + (S.filter === f.key ? ' on' : '') + '" data-filter="' + f.key + '">' +
        f.label + '<span class="cnt">' + n + '</span></button>';
    });
    chipsEl.innerHTML = html;

    var h = '';
    CHAPS.forEach(function (ch) {
      var n = ch === 'all' ? BANK.length : BANK.filter(function (q) { return q.chap === ch; }).length;
      h += '<button type="button" class="chip' + (S.chap === ch ? ' on' : '') + '" data-chap="' + ch + '">' +
        (ch === 'all' ? '全部章' : ch) + '<span class="cnt">' + n + '</span></button>';
    });
    chapChipsEl.innerHTML = h;
  }

  /* ---------- main render ---------- */
  function render() {
    renderTop();
    renderChips();
    var list = curList();
    if (!list.length) {
      card.innerHTML = '<div style="text-align:center;padding:34px 10px;color:#7a8794">' +
        (S.filter === 'star' ? '还没有收藏题目 —— 点题目右上角的 ☆ 收藏' :
         S.filter === 'wrong' ? '太好了，没有错题 🎉' : '这里暂时没有题目') + '</div>';
      prevBtn.disabled = nextBtn.disabled = true;
      return;
    }
    prevBtn.disabled = nextBtn.disabled = false;
    if (S.idx < 0) S.idx = 0;
    if (S.idx >= list.length) S.idx = list.length - 1;
    var q = list[S.idx];
    var rec = S.answers[q.id];
    var answered = !!(rec && typeof rec.correct === 'boolean');
    var peeked = !!S.peeked[q.id];
    var showAns = answered || peeked;
    var isChoice = (q.kind === 'choice' || q.kind === 'judge');
    var isTyped = (q.kind === 'fill' || q.kind === 'trans');

    var html = '';
    html += '<div class="qtop">' +
      '<span class="qcount">第 ' + (S.idx + 1) + ' / ' + list.length + ' 题</span>' +
      '<span class="kind kind-' + q.kind + '">' + KIND_LABEL[q.kind] + '</span>' +
      '<span class="tag">' + esc(q.tag || '') + '</span>' +
      '<button type="button" class="starbtn' + (S.stars[q.id] ? ' on' : '') + '" data-act="star" aria-label="收藏">' +
        (S.stars[q.id] ? '★' : '☆') + '</button>' +
      '</div>';

    html += '<div class="qtext">' + fmt(q.q) + '</div>';

    if (isChoice) {
      html += '<div class="opts">';
      for (var i = 0; i < q.options.length; i++) {
        var cls = 'opt';
        if (showAns) {
          if (i === q.answer) cls += ' is-right';
          else if (answered && rec.chosen === i) cls += ' is-wrong';
        }
        var letter = q.kind === 'judge' ? (i === 0 ? '✓' : '✕') : LETTERS[i];
        html += '<button type="button" class="' + cls + '" data-act="pick" data-i="' + i + '"' +
          (answered ? ' disabled' : '') + '>' +
          '<span class="letter">' + letter + '</span><span class="otext">' + inline(q.options[i]) + '</span></button>';
      }
      html += '</div>';

      if (answered) {
        html += '<div class="feedback ' + (rec.correct ? 'ok' : 'bad') + '">' +
          (rec.correct ? '✓ 回答正确' : '✗ 回答错误 · 正确答案：' + (q.kind === 'judge' ? q.options[q.answer] : LETTERS[q.answer])) +
          '</div>';
      }
    } else if (isTyped) {
      var draft = (S.drafts[q.id] !== undefined) ? S.drafts[q.id] : ((rec && rec.given) || '');
      html += '<div class="fillrow">' +
        '<input class="fillinput" id="fillInput" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" ' +
        'placeholder="' + (q.kind === 'fill' ? '输入答案（多个空用；分隔）' : '输入答案') + '" value="' + esc(draft) + '"' +
        (answered ? ' disabled' : '') + '>' +
        (answered ? '' : '<button type="button" class="submitbtn" data-act="submitfill">提交</button>') +
        '</div>';
      if (answered) {
        html += '<div class="feedback ' + (rec.correct ? 'ok' : 'bad') + '">' +
          (rec.correct ? '✓ 回答正确' : '✗ 回答错误') + '</div>';
        if (rec.given) html += '<div class="given">你的答案：' + esc(rec.given) + '</div>';
      }
      if (q.kind === 'fill') {
        html += '<div class="draft-label">多个空用「；」分隔，括号内的内容可省略。</div>';
      }
    } else {
      html += '<div class="draft-label">先自己写一写作答要点（选填，自动保存）</div>' +
        '<textarea class="draft" id="draft" placeholder="写下关键词 / 要点…">' + esc(S.drafts[q.id] || '') + '</textarea>';
    }

    if (!showAns) {
      html += '<button type="button" class="pokebtn" data-act="peek">' +
        (isChoice ? '直接查看答案与解析' : (q.kind === 'short' ? '查看参考答案' : '直接查看答案')) + '</button>';
    }

    if (showAns) {
      html += '<div class="answerbox">';
      if (isChoice) {
        html += '<div class="ahead">正确答案：' + (q.kind === 'judge' ? q.options[q.answer] : LETTERS[q.answer]) + '</div>';
        if (q.explain) html += '<div class="atext">' + fmt(q.explain) + '</div>';
      } else {
        html += '<div class="ahead">参考答案</div><div class="atext">' + fmt(q.answer) + '</div>';
        if (q.explain) html += '<div class="atext">' + fmt(q.explain) + '</div>';
      }
      html += '</div>';

      var mk = S.marks[q.id] || '';
      html += '<div class="rate"><span class="rlabel">这题我</span>' +
        '<button type="button" data-act="mark" data-mark="master"' + (mk === 'master' ? ' class="on"' : '') + '>掌握</button>' +
        '<button type="button" data-act="mark" data-mark="fuzzy"' + (mk === 'fuzzy' ? ' class="on"' : '') + '>不熟</button>' +
        '<button type="button" data-act="mark" data-mark="nope"' + (mk === 'nope' ? ' class="on"' : '') + '>不会</button>' +
        '</div>';
    }

    html += '<div class="qtools">';
    if (answered) html += '<button type="button" class="retry" data-act="retry">重做本题</button>';
    var meta = '';
    if (rec) meta = '已练 ' + (rec.times || 1) + ' 次' + (rec.ts ? ' · 上次 ' + relTime(rec.ts) : '');
    else if (peeked) meta = '已看过答案';
    html += '<span class="qmeta">' + meta + '</span></div>';

    card.innerHTML = html;
    card.dataset.qid = q.id;
  }

  /* ---------- actions ---------- */
  function current() {
    var list = curList();
    return list[S.idx] || null;
  }

  function pick(i) {
    var q = current();
    if (!q) return;
    var rec = S.answers[q.id];
    if (rec && typeof rec.correct === 'boolean') return;
    var correct = (i === q.answer);
    S.answers[q.id] = {
      chosen: i,
      correct: correct,
      ts: Date.now(),
      times: (rec && rec.times ? rec.times : 0) + 1
    };
    save();
    render();
  }

  function submitFill() {
    var q = current();
    if (!q) return;
    if (q.kind !== 'fill' && q.kind !== 'trans') return;
    var rec = S.answers[q.id];
    if (rec && typeof rec.correct === 'boolean') return;
    var el = document.getElementById('fillInput');
    var val = el ? el.value : '';
    if (!val || !val.trim()) { toast('先输入答案'); return; }
    var correct = checkTyped(q, val);
    S.answers[q.id] = {
      given: val.trim(),
      correct: correct,
      ts: Date.now(),
      times: (rec && rec.times ? rec.times : 0) + 1
    };
    save();
    render();
  }

  function peek() {
    var q = current();
    if (!q) return;
    S.peeked[q.id] = true;
    save();
    render();
  }

  function retry() {
    var q = current();
    if (!q) return;
    delete S.answers[q.id];
    delete S.peeked[q.id];
    save();
    render();
  }

  function toggleStar() {
    var q = current();
    if (!q) return;
    if (S.stars[q.id]) { delete S.stars[q.id]; toast('已取消收藏'); }
    else { S.stars[q.id] = true; toast('已收藏'); }
    save(); render();
  }

  function setMark(m) {
    var q = current();
    if (!q) return;
    if (S.marks[q.id] === m) delete S.marks[q.id]; else S.marks[q.id] = m;
    save(); render();
  }

  function go(delta) {
    var list = curList();
    if (!list.length) return;
    var n = S.idx + delta;
    if (n < 0) n = list.length - 1;
    if (n >= list.length) n = 0;
    S.idx = n;
    save(); render();
    window.scrollTo(0, 0);
  }

  /* ---------- events ---------- */
  card.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (act === 'pick') pick(Number(el.getAttribute('data-i')));
    else if (act === 'submitfill') submitFill();
    else if (act === 'peek') peek();
    else if (act === 'retry') retry();
    else if (act === 'star') toggleStar();
    else if (act === 'mark') setMark(el.getAttribute('data-mark'));
  });

  card.addEventListener('input', function (e) {
    var q = current();
    if (!q) return;
    if (e.target && e.target.id === 'draft') { S.drafts[q.id] = e.target.value; save(); }
    else if (e.target && e.target.id === 'fillInput') { S.drafts[q.id] = e.target.value; save(); }
  });

  card.addEventListener('keydown', function (e) {
    if (e.target && e.target.id === 'fillInput' && e.key === 'Enter') {
      e.preventDefault();
      submitFill();
    }
  });

  chipsEl.addEventListener('click', function (e) {
    var el = e.target.closest('[data-filter]');
    if (!el) return;
    S.filter = el.getAttribute('data-filter');
    S.idx = 0;
    save(); render();
    window.scrollTo(0, 0);
  });

  chapChipsEl.addEventListener('click', function (e) {
    var el = e.target.closest('[data-chap]');
    if (!el) return;
    S.chap = el.getAttribute('data-chap');
    S.idx = 0;
    save(); render();
    window.scrollTo(0, 0);
  });

  prevBtn.addEventListener('click', function () { go(-1); });
  nextBtn.addEventListener('click', function () { go(1); });
  sheetBtn.addEventListener('click', function () { openSheet(); });

  $('sheetClose').addEventListener('click', closeSheet);
  sheetMask.addEventListener('click', function (e) { if (e.target === sheetMask) closeSheet(); });

  function closeSheet() { sheetMask.classList.add('hidden'); }

  function openSheet() {
    var list = curList();
    var html = '';
    list.forEach(function (q, i) {
      var cls = classify(q);
      html += '<button type="button" class="tile ' + cls + (i === S.idx ? ' cur' : '') + '" data-i="' + i + '">' + (i + 1) + '</button>';
    });
    sheetGrid.innerHTML = html || '<div style="color:#7a8794;font-size:13px;padding:8px">暂无题目</div>';
    sheetMask.classList.remove('hidden');
  }

  sheetGrid.addEventListener('click', function (e) {
    var el = e.target.closest('[data-i]');
    if (!el) return;
    S.idx = Number(el.getAttribute('data-i'));
    save();
    closeSheet();
    render();
    window.scrollTo(0, 0);
  });

  $('resetBtn').addEventListener('click', function () {
    if (confirm('确定清除本机的所有刷题记录（答案、收藏、标记、草稿）吗？')) {
      var keepFilter = S.filter, keepChap = S.chap;
      S = defaultState();
      S.filter = keepFilter; S.chap = keepChap;
      save(); closeSheet(); render();
      toast('已重置');
    }
  });

  $('randomBtn').addEventListener('click', function () {
    var list = curList();
    if (!list.length) return;
    S.idx = Math.floor(Math.random() * list.length);
    save(); closeSheet(); render();
    window.scrollTo(0, 0);
  });

  $('starModeBtn').addEventListener('click', function () {
    S.filter = (S.filter === 'star') ? 'all' : 'star';
    S.idx = 0; save(); closeSheet(); render();
  });

  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key;
    var q = current();
    var isChoice = q && (q.kind === 'choice' || q.kind === 'judge');
    if (isChoice) {
      var idx = -1;
      if (/^[1-4]$/.test(k)) idx = Number(k) - 1;
      else if (/^[a-dA-D]$/.test(k)) idx = LETTERS.indexOf(k.toUpperCase());
      if (idx >= 0 && idx < q.options.length) { e.preventDefault(); pick(idx); return; }
    }
    if (k === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if (k === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (k === 's' || k === 'S') { toggleStar(); }
    else if (k === 'p' || k === 'P') { peek(); }
  });

  /* ---------- boot ---------- */
  $('totalCount').textContent = String(BANK.length);
  render();
})();
