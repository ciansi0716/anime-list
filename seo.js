// SEO 專屬頁：完整還原主站詳細資料頁欄位，個人資料存 users/{uid}/items
(function () {
  var A = window.ANIME || {};
  var personal = {};       // 自己的 overlay（status/rating/note/自訂欄位）
  var user = null, fb = null;
  var $ = function (id) { return document.getElementById(id); };

  window.imgRetry = function (img) {
    var t = Number(img.dataset.tries || 0);
    if (t >= 3) { img.onerror = null; return; }
    img.dataset.tries = t + 1;
    var b = img.dataset.orig || img.src; img.dataset.orig = b;
    setTimeout(function () { img.src = b + (b.indexOf('?') > -1 ? '&' : '?') + 'retry=' + (t + 1); }, 800 * (t + 1));
  };

  function isAdmin() { return !!(user && user.email === (window.ADMIN_EMAIL || 'rita99866@gmail.com')); }
  function requireLogin() {
    if (!user) { alert('請先用 Google 登入，才能管理自己的清單。'); return false; }
    return true;
  }
  function scoreText() {
    if (personal.status === 'watched' && Number(personal.rating)) {
      var r = Number(personal.rating);
      return (r >= 4 ? '🩷' : r === 3 ? '🧡' : '❌') + r;
    }
    return A.webScore ? '⭐' + Number(A.webScore).toFixed(1) : '';
  }
  function render() {
    $('title').textContent = A.name;
    document.title = A.name + ' 集數／' + (A.finished || '') + ' | 動畫清單';
    var img = $('cover'); if (A.image && img.getAttribute('src') !== A.image) { img.dataset.tries = 0; delete img.dataset.orig; img.src = A.image; }
    img.alt = A.name + ' 封面';
    var fbadge = $('finished');
    if (A.finished) { fbadge.style.display = ''; fbadge.className = 'finished-badge ' + (A.finished === '已完結' ? 'finished' : 'unfinished'); fbadge.textContent = A.finished; }
    else fbadge.style.display = 'none';
    $('eps').textContent = '🎬 ' + (A.episodes ? A.episodes + ' 集' : '-- 集');
    $('date').textContent = '📅 ' + (A.date || '--');
    $('web-score').textContent = A.webScore ? '⭐ ' + Number(A.webScore).toFixed(1) : '';
    $('score-overlay').textContent = scoreText();
    $('status-select').value = personal.status || '';
    $('note').textContent = personal.note || '';
    renderStars($('stars'), personal.rating, function (v) {
      if (!requireLogin()) { render(); return; }
      personal.rating = v; render(); savePersonal({ rating: v });
    });
    var q = encodeURIComponent(String(A.name).replace(/[\(（].*$/, '').trim());
    $('link-bahamut').href = 'https://ani.gamer.com.tw/search.php?keyword=' + q;
    $('link-bilibili').href = 'https://search.bilibili.com/all?keyword=' + q;
    $('link-google').href = 'https://www.google.com/search?q=' + q;
    $('login-hint').textContent = user
      ? '已登入 ' + (user.email || '') + '，狀態／評分／備註存在你自己的清單。'
      : '登入 Google 後可存你的狀態、評分、備註。';
    $('btn-login').textContent = user ? '登出' : 'Google 登入';
    $('admin-row').style.display = isAdmin() ? '' : 'none';
  }
  function renderStars(el, val, onPick) {
    el.innerHTML = '';
    var v = parseInt(val) || 0;
    for (var i = 1; i <= 5; i++) {
      (function (i) {
        var b = document.createElement('button');
        b.type = 'button'; b.textContent = '⭐';
        b.className = i <= v ? 'star-on' : 'star-off';
        b.setAttribute('aria-label', '評分 ' + i + ' 星');
        b.onclick = function () { onPick(v === i ? '' : i); };
        el.appendChild(b);
      })(i);
    }
  }
  async function savePersonal(fields) {
    if (!fb || !user) return;
    try {
      await fb.setDoc(fb.doc(fb.db, 'users', user.uid, 'items', String(A.id)), fields, { merge: true });
    } catch (e) { console.error('個人清單儲存失敗', e); alert('儲存失敗：' + e.message); }
  }
  async function saveCatalog(data) {
    await fb.setDoc(fb.doc(fb.db, 'catalog', String(A.id)), Object.assign({}, data, { updatedAt: Date.now() }));
  }


  // 編輯表單 DOM（欄位同主站，由共用程式產生以瘦身靜態頁）
  document.body.insertAdjacentHTML('beforeend',
  '<div id="form-modal" class="modal"><div class="modal-content">' +
  '<button class="modal-close" id="form-close" type="button" aria-label="關閉">&times;</button>' +
  '<div class="form-header"><h2>🎀 編輯動畫</h2><button id="btn-delete" type="button" class="delete-btn">刪除</button></div>' +
  '<form id="anime-form">' +
  '<div class="form-group"><label>名稱</label><input type="text" id="f-title" required></div>' +
  '<div class="form-row"><div class="form-group grow"><label>編號</label><input type="text" id="f-id" readonly style="background:#e9ecef"></div>' +
  '<div class="form-group grow"><label>日期</label><input type="date" id="f-date"></div>' +
  '<div class="form-group"><label>集數</label><input type="text" id="f-eps"></div></div>' +
  '<div class="form-group"><label>圖片連結</label><input type="text" id="f-img" placeholder="https://..."></div>' +
  '<div class="form-row" id="admin-row" style="display:none">' +
  '<div class="form-group grow"><label>儲存範圍（站長）</label><select id="f-scope"><option value="catalog">共用目錄（所有人更新）</option><option value="personal">只存我的清單</option></select></div>' +
  '<div class="form-group grow"><label>完結狀態</label><select id="f-finished"><option value="">未知</option><option value="true">已完結</option><option value="false">未完結</option></select></div>' +
  '<div class="form-group grow"><label>網評</label><input type="number" id="f-webscore" step="0.1" min="0" max="10"></div></div>' +
  '<div class="form-group"><label>備註</label><input type="text" id="f-note"></div>' +
  '<div class="form-row"><div class="form-group grow"><label>狀態</label><select id="f-status"><option value="unwatched">⚪ 未看完</option><option value="partial_watched">🟣 部分看完</option><option value="dropped">🟠 沒興趣</option><option value="watched">🟢 已觀看</option></select></div>' +
  '<div class="form-group grow"><label>我的評分</label><div class="stars" id="f-stars"></div></div>' +
  '<div class="form-group grow"><label>類型</label><select id="f-type"><option value="單季">單季</option><option value="多季">多季</option></select></div></div>' +
  '<button type="submit" class="submit-btn" id="f-submit">儲存</button></form></div></div>');

  // 狀態 / 備註 / 標題（同主站詳細頁行為）
  $('status-select').onchange = function () {
    if (!requireLogin()) { this.value = personal.status || ''; return; }
    personal.status = this.value; render(); savePersonal({ status: personal.status });
  };
  var noteEl = $('note');
  noteEl.onblur = function () {
    var v = noteEl.innerText.trim();
    if (v === (personal.note || '')) return;
    if (!requireLogin()) { render(); return; }
    personal.note = v; savePersonal({ note: v });
  };
  noteEl.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); noteEl.blur(); } };
  var titleEl = $('title');
  titleEl.onblur = async function () {
    var v = titleEl.innerText.trim();
    if (!v || v === A.name) { titleEl.innerText = A.name; return; }
    if (!requireLogin()) { render(); return; }
    A.name = v; render();
    if (isAdmin()) {
      try { await saveCatalog({ title: v, date: A.date || '', episodes: A.episodes || '', image: A.image || '', type: A.type || 'single', finished: A.finished === '已完結' ? true : A.finished === '未完結' ? false : null, webScore: A.webScore ?? null, deleted: false }); }
      catch (e) { console.error('共用目錄更新失敗', e); }
    }
    personal.title = v; savePersonal({ title: v });
  };
  titleEl.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); titleEl.blur(); } };

  // 編輯表單（欄位同主站：名稱/編號/日期/集數/圖片/站長範圍/備註/狀態/評分/類型/刪除）
  var formRating = '';
  function openForm() {
    if (!requireLogin()) return;
    $('f-title').value = A.name;
    $('f-id').value = A.id;
    $('f-date').value = (A.date || '').replace(/\//g, '-');
    $('f-eps').value = A.episodes || '';
    $('f-img').value = A.image || '';
    $('f-note').value = personal.note || '';
    $('f-status').value = personal.status || 'unwatched';
    $('f-type').value = A.type === 'multi' ? '多季' : '單季';
    $('f-scope').value = 'catalog';
    $('f-finished').value = A.finished === '已完結' ? 'true' : A.finished === '未完結' ? 'false' : '';
    $('f-webscore').value = A.webScore ?? '';
    formRating = personal.rating || '';
    renderFormStars();
    $('form-modal').style.display = 'block';
  }
  function renderFormStars() { renderStars($('f-stars'), formRating, function (v) { formRating = v; renderFormStars(); }); }
  $('btn-edit').onclick = openForm;
  $('form-close').onclick = function () { $('form-modal').style.display = 'none'; };
  $('anime-form').onsubmit = async function (e) {
    e.preventDefault();
    if (!requireLogin()) return;
    var btn = $('f-submit'); btn.disabled = true; btn.textContent = '處理中...';
    try {
      var scope = isAdmin() ? $('f-scope').value : 'personal';
      var fields = {
        title: $('f-title').value, date: $('f-date').value, episodes: $('f-eps').value,
        image: $('f-img').value, type: $('f-type').value === '多季' ? 'multi' : 'single'
      };
      if (scope === 'catalog') {
        var fin = $('f-finished').value, ws = $('f-webscore').value;
        await saveCatalog(Object.assign({}, fields, {
          finished: fin === 'true' ? true : fin === 'false' ? false : null,
          webScore: ws === '' ? null : Number(ws), deleted: false
        }));
        A.name = fields.title; A.date = fields.date; A.episodes = fields.episodes;
        A.image = fields.image; A.type = fields.type;
        A.finished = fin === 'true' ? '已完結' : fin === 'false' ? '未完結' : '';
        A.webScore = ws === '' ? null : Number(ws);
      }
      personal = Object.assign({}, personal, fields, {
        status: $('f-status').value, rating: formRating, note: $('f-note').value
      });
      delete personal.deleted;
      await savePersonal(personal);
      if (scope !== 'catalog') { A.name = fields.title; A.date = fields.date; A.episodes = fields.episodes; A.image = fields.image; A.type = fields.type; }
      $('form-modal').style.display = 'none';
      render();
    } catch (err) { alert('錯誤：' + err.message); }
    finally { btn.disabled = false; btn.textContent = '儲存'; }
  };
  $('btn-delete').onclick = async function () {
    if (!requireLogin()) return;
    if (!confirm('確定要刪除「' + A.name + '」嗎？')) return;
    try {
      var scope = isAdmin() ? $('f-scope').value : 'personal';
      if (scope === 'catalog') { await saveCatalog({ deleted: true }); alert('已從共用目錄刪除！'); }
      else { personal = { deleted: true }; await savePersonal(personal); alert('已刪除！'); }
      $('form-modal').style.display = 'none';
      location.href = '../';
    } catch (err) { alert('刪除失敗：' + err.message); }
  };

  $('btn-login').onclick = async function () {
    if (!fb) return;
    try {
      if (user) await fb.signOut(fb.auth);
      else await fb.signInWithPopup(fb.auth, new fb.GoogleAuthProvider());
    } catch (e) { console.error('登入失敗', e); }
  };

  async function init() {
    render();
    if (!window.FIREBASE_CONFIG) return;
    var mods = await Promise.all([
      import('https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js')]);
    var app = mods[0].initializeApp(window.FIREBASE_CONFIG);
    fb = {
      auth: mods[1].getAuth(app), db: mods[2].getFirestore(app),
      GoogleAuthProvider: mods[1].GoogleAuthProvider,
      signInWithPopup: mods[1].signInWithPopup, signOut: mods[1].signOut,
      doc: mods[2].doc, getDoc: mods[2].getDoc, setDoc: mods[2].setDoc
    };
    // 站長共用目錄更新（同主站 catalog 覆蓋）
    try {
      var cs = await fb.getDoc(fb.doc(fb.db, 'catalog', String(A.id)));
      if (cs.exists()) {
        var o = cs.data();
        if (!o.deleted) {
          if (o.title || o.name) A.name = o.title || o.name;
          ['date', 'episodes', 'image', 'type'].forEach(function (k) { if (o[k] !== undefined && o[k] !== null && o[k] !== '') A[k] = o[k]; });
          if (o.webScore !== undefined && o.webScore !== null && o.webScore !== '') A.webScore = Number(o.webScore);
          if (o.finished !== undefined && o.finished !== null) A.finished = o.finished === true || o.finished === '已完結' ? '已完結' : '未完結';
        }
      }
    } catch (e) { console.warn('共用目錄讀取失敗', e); }
    mods[1].onAuthStateChanged(fb.auth, async function (u) {
      user = u; personal = {};
      if (u) {
        try {
          var s = await fb.getDoc(fb.doc(fb.db, 'users', u.uid, 'items', String(A.id)));
          if (s.exists() && !s.data().deleted) personal = s.data();
        } catch (e) { console.warn('個人清單讀取失敗', e); }
      }
      render();
    });
    render();
  }
  init();
})();
