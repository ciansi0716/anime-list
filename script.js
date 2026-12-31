// 公開版「動畫清單」：排版與操作比照私人版；目錄資料為公開 data.json
// （只有編號/名稱/日期/集數/圖片/網評/完結/類型，沒有站主的狀態/評分/備註）。
// 每位使用者的狀態/評分/備註/新增編輯存在自己的個人清單：
// Firebase 設定完成後走 Google 登入雲端同步（users/{uid}/items），
// 未設定前為示範模式，存在瀏覽器本機。
const defaultImg = "https://placehold.co/200x300/e0e0e0/333333?text=待更新&font=roboto";

// 圖片載入失敗自動重試（Bangumi 等圖床同時載入太多會斷線，重試通常就好）
window.__imgRetry = function(img) {
    const tries = Number(img.dataset.tries || 0);
    if (tries >= 3 || img.src.includes('placehold.co')) { img.onerror = null; img.src = defaultImg; return; }
    img.dataset.tries = tries + 1;
    const base = img.dataset.orig || img.src;
    img.dataset.orig = base;
    setTimeout(() => { img.src = base + (base.includes('?') ? '&' : '?') + 'retry=' + (tries + 1); }, 800 * (tries + 1));
};


let allAnimeData = [];
let currentFilteredData = [];

// DOM 元素
const gridContainer = document.getElementById('anime-grid');
const filterSelect = document.getElementById('category-filter');
const typeSelect = document.getElementById('type-filter');
const finishedSelect = document.getElementById('finished-filter');
const sortSelect = document.getElementById('sort-select');
const searchInput = document.getElementById('search-input');
const btnAdd = document.getElementById('btn-add');
const detailModal = document.getElementById('detail-modal');
const formModal = document.getElementById('form-modal');
const animeForm = document.getElementById('anime-form');

// --- 3. 登入狀態 UI（原同步按鈕位置） ---
function updateSyncUI() {
    const btn = document.getElementById('btn-sync');
    const status = document.getElementById('sync-status');
    if (btn) btn.textContent = currentUser ? '登出' : (window.FIREBASE_CONFIG ? 'Google 登入' : '示範模式');
    if (status) status.textContent = currentUser
        ? '已登入：' + (currentUser.displayName || currentUser.email || '') + (isAdmin() ? '（站長：新增/編輯可存共用目錄）' : '')
        : (window.FIREBASE_CONFIG ? '尚未登入：登入後清單會雲端同步。'
                                  : '示範模式：清單只存在這台裝置，Firebase 設定後改為 Google 登入同步。');
}

// 完結狀態：讀 finished 欄位；true=已完結、false=未完結、沒資料=null（不顯示標籤）
function normalizeFinished(v) {
    if (v === true || v === 1) return true;
    if (v === false || v === 0) return false;
    const s = String(v ?? '').trim().toLowerCase();
    if (['true','1','已完結','完結','finished','completed','complete','done'].includes(s)) return true;
    if (['false','0','未完結','播出中','airing','ongoing','not_finished','unfinished'].includes(s)) return false;
    return null;
}
function finishedBadgeHtml(item, inline = false) {
    if (item.finished === null || item.finished === undefined) return '';
    const cls = item.finished ? 'finished' : 'unfinished';
    const label = item.finished ? '已完結' : '未完結';
    return `<span class="finished-badge${inline ? ' inline' : ''} ${cls}">${label}</span>`;
}

function normalizeAnime(id, d) {
    return {
        id: id,
        title: d.name || d.title || "",
        date: d.date || "",
        episodes: d.episodes ?? "",
        rating: "",
        image: d.image || "",
        note: "",
        status: 'unwatched',
        statusText: '未觀看',
        type: d.type || 'single',
        webScore: (d.webScore === undefined || d.webScore === null || d.webScore === '') ? null : Number(d.webScore),
        finished: normalizeFinished(d.finished),
        updatedAt: 0,
    };
}

// --- 個人清單 overlay：status/rating/note/自訂欄位/deleted，key = 動畫編號 ---
let catalogData = [];
let staticCatalogData = [];
let catalogOverrides = new Map();
let personalMap = new Map();
const ADMIN_EMAIL = window.ADMIN_EMAIL || 'rita99866@gmail.com';
function isAdmin() { return !!(currentUser && currentUser.email === ADMIN_EMAIL); }
let currentUser = null;
let fb = null;
const LS_KEY = 'anime-list-mine-v2';

function rebuildData() {
    const byId = new Map();
    for (const item of catalogData) byId.set(String(item.id), { ...item });
    for (const [id, p] of personalMap) {
        if (p.deleted) { byId.delete(String(id)); continue; }
        const inCatalog = byId.has(String(id));
        const base = byId.get(String(id)) || normalizeAnime(id, p);
        const merged = { ...base };
        // 目錄項目：個人 overlay 只套狀態/評分/備註，目錄欄位以共用目錄為準，
        // 站長更新集數/完結/名稱後所有人跟著更新，不被舊個人副本蓋掉。
        const keys = inCatalog ? ['rating','note'] : ['title','date','episodes','image','type','rating','note'];
        for (const k of keys) {
            if (p[k] !== undefined && p[k] !== null && p[k] !== '') merged[k] = p[k];
        }
        if (p.status) {
            merged.status = p.status;
            merged.statusText = { watched:'已觀看', unwatched:'未觀看', dropped:'沒興趣', partial_watched:'部分看完' }[p.status] || '未觀看';
        }
        if (!inCatalog && p.webScore !== undefined && p.webScore !== null) merged.webScore = p.webScore;
        if (!inCatalog && p.finished !== undefined && p.finished !== null) merged.finished = p.finished;
        byId.set(String(id), merged);
    }
    allAnimeData = [...byId.values()];
}
function localLoad() {
    try { personalMap = new Map(Object.entries(JSON.parse(localStorage.getItem(LS_KEY)) || {})); }
    catch (e) { personalMap = new Map(); }
}
function localSave() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(Object.fromEntries(personalMap))); } catch (e) {}
}
async function persistPersonal(id) {
    const p = personalMap.get(String(id));
    if (fb && currentUser) {
        const ref = fb.doc(fb.db, 'users', currentUser.uid, 'items', String(id));
        if (p) await fb.setDoc(ref, p); else await fb.deleteDoc(ref);
    } else localSave();
}
function applyCatalogOverrides() {
    const byId = new Map(staticCatalogData.map(i => [String(i.id), { ...i }]));
    for (const [id, o] of catalogOverrides) {
        if (o.deleted) { byId.delete(String(id)); continue; }
        const base = byId.get(String(id)) || normalizeAnime(id, o);
        const merged = { ...base };
        if (o.title || o.name) merged.title = o.title || o.name;
        for (const k of ['date','episodes','image','type']) if (o[k] !== undefined && o[k] !== null && o[k] !== '') merged[k] = o[k];
        if (o.webScore !== undefined && o.webScore !== null && o.webScore !== '') merged.webScore = Number(o.webScore);
        if (o.finished !== undefined && o.finished !== null) merged.finished = normalizeFinished(o.finished);
        byId.set(String(id), merged);
    }
    catalogData = [...byId.values()];
}
async function loadCatalogOverrides() {
    if (!fb) return;
    try {
        const snap = await fb.getDocs(fb.collection(fb.db, 'catalog'));
        catalogOverrides = new Map(snap.docs.map(d => [d.id, d.data()]));
        applyCatalogOverrides();
    } catch (e) { console.warn('共用目錄更新讀取失敗（規則未發布或離線），先用靜態目錄', e); }
}
async function persistCatalog(id, data) {
    if (!isAdmin()) throw new Error('只有站長能更新共用目錄');
    await fb.setDoc(fb.doc(fb.db, 'catalog', String(id)), { ...data, updatedAt: Date.now() });
    catalogOverrides.set(String(id), { ...data });
    applyCatalogOverrides();
}
function requireLogin() {
    if (window.FIREBASE_CONFIG && !currentUser) {
        alert('請先用 Google 登入，才能管理自己的清單。');
        return false;
    }
    return true;
}
async function initAuth() {
    if (!window.FIREBASE_CONFIG) { localLoad(); rebuildData(); applyFilterAndSort(); updateSyncUI(); return; }
    const [{ initializeApp }, authMod, fsMod] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js'),
        import('https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js')]);
    const app = initializeApp(window.FIREBASE_CONFIG);
    fb = { auth: authMod.getAuth(app), db: fsMod.getFirestore(app),
           GoogleAuthProvider: authMod.GoogleAuthProvider,
           signInWithPopup: authMod.signInWithPopup, signOut: authMod.signOut,
           collection: fsMod.collection, getDocs: fsMod.getDocs,
           doc: fsMod.doc, setDoc: fsMod.setDoc, deleteDoc: fsMod.deleteDoc,
           writeBatch: fsMod.writeBatch };
    await loadCatalogOverrides();
    rebuildData(); applyFilterAndSort();
    authMod.onAuthStateChanged(fb.auth, async (u) => {
        currentUser = u;
        if (u) {
            const snap = await fb.getDocs(fb.collection(fb.db, 'users', u.uid, 'items'));
            personalMap = new Map(snap.docs.map(d => [d.id, d.data()]));
        } else personalMap = new Map();
        rebuildData(); applyFilterAndSort(); updateSyncUI();
    });
}
async function fetchAnimeData() {
    try {
        gridContainer.innerHTML = '<p class="loading-text">資料載入中，請稍候...</p>';
        const res = await fetch('data.json');
        const data = await res.json();
        staticCatalogData = data.items.map(d => normalizeAnime(d.id, d));
        applyCatalogOverrides();
        rebuildData();
        applyFilterAndSort();
        initAuth();
    } catch (error) {
        console.error('目錄讀取錯誤:', error);
        gridContainer.innerHTML = '<p>讀取失敗，請檢查網路。</p>';
    }
}
fetchAnimeData();

// --- 4. 篩選、排序與系列分組 ---
const expandedSeries = new Set();

function seriesKey(item) {
    const id = String(item.id || '');
    return id.includes('-') ? id.split('-')[0] : id;
}
function seasonNum(item) {
    const parts = String(item.id || '').split('-');
    const n = parseInt(parts[1], 10);
    return isNaN(n) ? 999 : n;
}
function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
// 已觀看顯示自己的評分；未觀看/沒興趣顯示網評
function scoreDisplay(item, full = false) {
    if (item.status === 'watched') {
        const r = Number(item.rating);
        const icon = r >= 4 ? '🩷' : r === 3 ? '🧡' : r >= 1 ? '❌' : '';
        return r ? `${icon}${r}` : '';
    }
    const has = item.webScore !== null && item.webScore !== undefined && item.webScore !== '' && !isNaN(item.webScore);
    if (!has) return '';
    return full ? `⭐網評 ${Number(item.webScore).toFixed(1)}` : `⭐${Number(item.webScore).toFixed(1)}`;
}

// 詳細頁分數：沒分數就空白並隱藏疊圖，不顯示—
function updateModalScore(anime) {
    const txt = scoreDisplay(anime);
    const el = document.getElementById('modal-score-overlay');
    if (!el) return;
    el.textContent = txt;
    el.style.display = txt ? '' : 'none';
}
// 詳細頁我的評分：只有已觀看才顯示，星星直接按（再按同一顆取消）
function renderModalStars(anime) {
    const wrap = document.getElementById('modal-my-rating');
    const stars = document.getElementById('modal-stars');
    if (!wrap || !stars) return;
    if (anime.status !== 'watched') { wrap.style.display = 'none'; stars.innerHTML = ''; return; }
    wrap.style.display = '';
    const val = parseInt(anime.rating) || 0;
    stars.innerHTML = '';
    for (let i = 1; i <= 5; i++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = '⭐';
        b.className = i <= val ? 'star-on' : 'star-off';
        b.setAttribute('aria-label', '評分 ' + i + ' 星');
        b.onclick = async () => {
            anime.rating = (parseInt(anime.rating) === i) ? '' : i;
            renderModalStars(anime);
            updateModalScore(anime);
            await saveAnimeFields(anime, { rating: anime.rating });
        };
        stars.appendChild(b);
    }
}
function applyFilterAndSort() {
    const keyword = searchInput.value.toLowerCase().trim();
    const category = filterSelect.value;
    const type = typeSelect.value;
    const finishedFilter = finishedSelect ? finishedSelect.value : 'all';
    const sortType = sortSelect.value;
    const filtering = !!(keyword || category !== 'all' || type !== 'all' || finishedFilter !== 'all');

    const passes = (item) => {
        if (keyword && !String(item.title).toLowerCase().includes(keyword)) return false;
        if (category !== 'all' && category !== 'partial_watched' && item.status !== category) return false;
        if (type !== 'all' && item.type !== type) return false;
        // 已完結/部分完結是系列層級判定（見下方整組判定），不在這裡逐季擋，
        // 否則同系列不同季會被拆開、展開時缺季；只顯示第一季代表卡＋共N季展開
        if (finishedFilter === 'unfinished' && item.finished !== false) return false;
        if (finishedFilter === 'unknown' && item.finished !== null && item.finished !== undefined) return false;
        return true;
    };

    // 代表卡去重：快取若殘留改編號前的舊 ID（同名同日期、不同系列編號，
    // 例如天降之物第2期 0031-02 與舊 0032-02），未看完等篩選會多出一張獨立卡。
    // 同 ID 只留一筆；同名同日期只留系列筆數較多那組的（正式系列），
    // 整理刪除同步後快取本身也會清掉，這裡先確保畫面不重複。
    const seriesSizes = new Map();
    for (const item of allAnimeData) {
        const k = seriesKey(item);
        seriesSizes.set(k, (seriesSizes.get(k) || 0) + 1);
    }
    const byId = new Map();
    for (const item of allAnimeData) {
        const prev = byId.get(String(item.id));
        if (!prev || (item.updatedAt || 0) >= (prev.updatedAt || 0)) byId.set(String(item.id), item);
    }
    const byTitleDate = new Map();
    for (const item of byId.values()) {
        const title = String(item.title || '').trim();
        if (!title || !item.date) { byTitleDate.set('id:' + item.id, item); continue; }
        const k = title + '|' + item.date;
        const prev = byTitleDate.get(k);
        if (!prev) { byTitleDate.set(k, item); continue; }
        const sizeDiff = (seriesSizes.get(seriesKey(item)) || 0) - (seriesSizes.get(seriesKey(prev)) || 0);
        if (sizeDiff > 0 || (sizeDiff === 0 && String(item.id) < String(prev.id))) byTitleDate.set(k, item);
    }
    const dedupedData = [...byTitleDate.values()];

    // 依系列編號分組；任一季符合篩選，整組出現（不會被第一季藏起來）
    const groups = new Map();
    for (const item of dedupedData) {
        const key = seriesKey(item);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
    }
    // 同系列依編號排序：編號已依分支相關性分組（同分支連續、分支內依日期），不再純依日期跨分支交錯
    const seriesDateSort = (a, b) => seasonNum(a) - seasonNum(b) || String(a.id).localeCompare(String(b.id));
    let groupList = [];
    for (const [key, members] of groups) {
        members.sort(seriesDateSort);
        let matched = members.filter(passes);
        if (category === 'partial_watched') {
            // 部分看完：多季中至少一季已觀看、至少一季未觀看
            const partial = members.some(m => m.status === 'partial_watched') || (members.length > 1 && members.some(m => m.status === 'watched') && members.some(m => m.status === 'unwatched'));
            if (!partial || matched.length === 0) continue;
            // 篩未完結時只直接顯示符合的季，不把整組都攤開
            if (finishedFilter !== 'unfinished') matched = members;
        }
        if (matched.length === 0) continue;
        // 篩已完結是系列層級：多季只要其中一季未完結，整個系列就不算已完結；
        // 至少一季已完結才算（全未知不算）。符合的系列不同季放一起：
        // 只顯示第一季代表卡，點共N季展開全部季，不逐季散開成獨立卡
        if (finishedFilter === 'finished') {
            if (!members.some(m => m.finished === true) || members.some(m => m.finished === false)) continue;
            matched = members;
        }
        // 篩部分完結也是系列層級：系列裡同時有已完結的季和未完結的季才算
        // （passes 不逐筆擋 partial_finished，這裡整組判定；顯示照常第一季代表卡＋共N季展開）
        if (finishedFilter === 'partial_finished' &&
            !(members.some(m => m.finished === true) && members.some(m => m.finished === false))) continue;
        const rep = members.reduce((a, b) => seasonNum(b) < seasonNum(a) ? b : a, members[0]);
        groupList.push({ key, members, matched, rep });
    }

    const dateVal = (item) => { const t = item.date ? new Date(item.date).getTime() : NaN; return isNaN(t) ? null : t; };
    // 日期排序一律取第一季（rep）日期，與卡片顯示日期一致，不受篩選到哪一季影響；沒日期排最後
    groupList.sort((ga, gb) => {
        const A = ga.matched, B = gb.matched;
        if (sortType === 'newest' || sortType === 'oldest') {
            const da = dateVal(ga.rep), db = dateVal(gb.rep);
            if (da === null && db === null) return 0;
            if (da === null) return 1;
            if (db === null) return -1;
            return sortType === 'newest' ? db - da : da - db;
        }
        if (sortType === 'id_asc') return String(ga.rep.id).localeCompare(String(gb.rep.id));
        if (sortType === 'id_desc') return String(gb.rep.id).localeCompare(String(ga.rep.id));
        if (sortType === 'rating_desc') return Math.max(...B.map(i => Number(i.rating) || 0)) - Math.max(...A.map(i => Number(i.rating) || 0));
        if (sortType === 'rating_asc') return Math.max(...A.map(i => Number(i.rating) || 0)) - Math.max(...B.map(i => Number(i.rating) || 0));
        if (sortType === 'web_desc') {
            // 網評排序：以畫面顯示的代表列（第一季）網評為準高→低，
            // 與列表上看到的分數一致（已觀看不顯示網評但仍用其網評排序），沒分數排最後
            const wa = (ga.rep.webScore === null || ga.rep.webScore === undefined || isNaN(ga.rep.webScore)) ? -1 : ga.rep.webScore;
            const wb = (gb.rep.webScore === null || gb.rep.webScore === undefined || isNaN(gb.rep.webScore)) ? -1 : gb.rep.webScore;
            return wb - wa;
        }
        if (sortType === 'seasons_desc' || sortType === 'seasons_asc') {
            // 季數排序：以系列總筆數（含劇場版/外傳/特別篇，與卡片「共N季」一致）為準，
            // 不受篩選到哪一季影響；同季數再比編號小→大，順序固定
            const diff = sortType === 'seasons_desc'
                ? gb.members.length - ga.members.length
                : ga.members.length - gb.members.length;
            return diff || String(ga.rep.id).localeCompare(String(gb.rep.id));
        }
        return 0;
    });

    currentFilteredData = groupList;
    renderAnime(groupList, filtering, finishedFilter);
}

// --- 5. 渲染橫排明細 ---
function rowHtml(anime, group, isRep, filtering, hideExpand = false) {
    const displayImg = anime.image ? anime.image : defaultImg;
    // 排序選「我的評分」時：有評分顯示自己的，沒評分右下空白（不顯示網評，避免搞混）
    const ratingSort = sortSelect.value === 'rating_desc' || sortSelect.value === 'rating_asc';
    const cardScore = ratingSort
        ? (Number(anime.rating) ? scoreDisplay({ ...anime, status: 'watched' }) : '')
        : scoreDisplay(anime);
    const showExpand = isRep && !hideExpand && group.members.length > 1;
    // 預設收起：篩選/搜尋/選多季都不自動展開，只有使用者點「共N季」才展開
    const expanded = expandedSeries.has(group.key);
    return `
        <div class="card-img-wrap">
            <img class="row-img" src="${escapeHtml(displayImg)}" onerror="window.__imgRetry(this)" alt="${escapeHtml(anime.title)}" loading="lazy" referrerpolicy="no-referrer">
            ${finishedBadgeHtml(anime)}
            ${cardScore ? `<div class="score-overlay">${escapeHtml(cardScore)}</div>` : ''}
        </div>
        <div class="row-info">
            <h3>${/^\d{4}-\d{2}$/.test(String(anime.id)) ? `<a class="seo-link" href="anime/${escapeHtml(anime.id)}.html" style="color:inherit;text-decoration:none;">${escapeHtml(anime.title)}</a>` : escapeHtml(anime.title)}</h3>
            <p class="row-meta">${escapeHtml(anime.date || '')}</p>
            <div class="row-bottom">
                ${(isRep && group.members.length > 1 && group.members.every(m => m.status === 'watched')) ? '<span class="status-badge all-watched">全看完</span>' : `<span class="status-badge ${anime.status}">${anime.statusText}</span>`}
                ${showExpand ? `<button type="button" class="expand-btn" data-series="${escapeHtml(group.key)}" aria-expanded="${expanded}">共${group.members.length}季 ${expanded ? '∧' : '∨'}</button>` : ''}
            </div>
        </div>`;
}

// 目前畫面上的系列資料（供展開/收起時局部增刪卡片，不整頁重繪）
let renderedGroups = new Map();
let renderedFiltering = false;

function seasonCards(group) {
    // 展開：其他季由上到下少到多；篩選中只顯示符合的季（外加第一季代表列）
    const others = group.members.filter(m => m !== group.rep && (!renderedFiltering || group.matched.includes(m)));
    return others.map(m => {
        const sub = document.createElement('div');
        sub.className = 'anime-row season-row';
        sub.dataset.seasonOf = group.key;
        sub.dataset.animeId = m.id;
        sub.innerHTML = rowHtml(m, group, false, renderedFiltering);
        return sub;
    });
}

function renderAnime(groupList, filtering, finishedFilter = 'all') {
    gridContainer.innerHTML = '';
    renderedGroups = new Map(groupList.map(g => [g.key, g]));
    renderedFiltering = filtering;
    if (groupList.length === 0) {
        gridContainer.innerHTML = "<p style='text-align:center;'>沒有符合條件的動畫。</p>";
        return;
    }
    const frag = document.createDocumentFragment();
    let cardCount = 0;
    const maybeAd = () => {
        cardCount++;
        if (cardCount % 12 === 0) {
            const ad = document.createElement('div');
            ad.className = 'ad-slot';
            ad.textContent = '📢 廣告';
            frag.appendChild(ad);
        }
    };
    for (const group of groupList) {
        if (finishedFilter === 'unfinished') {
            // 篩未完結：符合的其他季直接顯示，不藏在展開裡，也不顯示第一季代表列
            for (const member of group.matched) {
                const card = document.createElement('div');
                card.className = 'anime-row';
                card.dataset.series = group.key;
                card.dataset.animeId = member.id;
                card.innerHTML = rowHtml(member, group, false, filtering, true);
                frag.appendChild(card); maybeAd();
            }
            continue;
        }
        // 篩已完結（及其他情況）：正常只顯示第一季，點共N季才展開
        const card = document.createElement('div');
        card.className = 'anime-row';
        card.dataset.series = group.key;
        card.dataset.animeId = group.rep.id;
        card.innerHTML = rowHtml(group.rep, group, true, filtering);
        frag.appendChild(card); maybeAd();
        if (expandedSeries.has(group.key) && group.members.length > 1) {
            for (const sub of seasonCards(group)) frag.appendChild(sub);
        }
    }
    gridContainer.appendChild(frag);
}

// 展開/收起與卡片點擊：統一用事件委派綁在容器上，
// 重繪後不用重新綁定，也不會被卡片點擊攔截；
// 展開/收起只局部增刪該系列的季卡片，不整頁重繪、不跳捲動位置。
gridContainer.addEventListener('click', (e) => {
    if (e.target.closest('a.seo-link')) return; // 標題連結到 SEO 專屬頁，不開彈窗
    const btn = e.target.closest('.expand-btn');
    if (btn) {
        e.preventDefault();
        e.stopPropagation();
        const key = btn.dataset.series;
        const group = renderedGroups.get(key);
        if (!group) return;
        const repCard = btn.closest('.anime-row');
        if (expandedSeries.has(key)) {
            expandedSeries.delete(key);
            gridContainer.querySelectorAll(`.season-row[data-season-of="${CSS.escape(key)}"]`).forEach(el => el.remove());
            btn.textContent = `共${group.members.length}季 ∨`;
            btn.setAttribute('aria-expanded', 'false');
        } else {
            expandedSeries.add(key);
            let anchor = repCard;
            for (const sub of seasonCards(group)) { anchor.after(sub); anchor = sub; }
            btn.textContent = `共${group.members.length}季 ∧`;
            btn.setAttribute('aria-expanded', 'true');
        }
        return;
    }
    const card = e.target.closest('.anime-row');
    if (!card) return;
    const group = renderedGroups.get(card.dataset.series || card.dataset.seasonOf);
    if (!group) return;
    const anime = group.members.find(m => String(m.id) === card.dataset.animeId) || group.rep;
    openDetailModal(anime);
});

// --- 6. 詳細彈窗 ---
function setText(id, v) { const el = document.getElementById(id); if (el) el.innerText = v; }
function openDetailModal(anime) {
    // 先顯示彈窗，避免任一欄位出錯時整頁打不開（新舊版快取混載防護）
    if (detailModal) { detailModal.style.display = 'block'; document.body.style.overflow = 'hidden'; }
    try { openDetailModalInner(anime); } catch (e) { console.error('詳細頁開啟錯誤', e); }
}
function openDetailModalInner(anime) {
    setText('modal-title', anime.title);
    const imgEl = document.getElementById('modal-img');
    imgEl.src = anime.image ? anime.image : defaultImg;
    imgEl.referrerPolicy = "no-referrer"; imgEl.dataset.tries = 0; delete imgEl.dataset.orig; imgEl.onerror = function() { window.__imgRetry(this); };
    const statusSelect = document.getElementById('modal-status');
    if (statusSelect) { statusSelect.value = anime.status;
    statusSelect.onchange = async () => {
        const map = { watched:['已觀看','TRUE'], unwatched:['未觀看','FALSE'], dropped:['沒興趣','沒興趣'], partial_watched:['部分看完','partial_watched'] };
        anime.status = statusSelect.value;
        anime.statusText = map[anime.status][0];
        updateModalScore(anime);
        renderModalStars(anime);
        await saveAnimeFields(anime, { watchStatus: map[anime.status][1] });
    }; }
    setText('modal-eps', anime.episodes ? anime.episodes + '集' : '--集');
    updateModalScore(anime);
    renderModalStars(anime);
    { const fb = document.getElementById('modal-finished');
      if (fb) {
          if (anime.finished === null || anime.finished === undefined) { fb.style.display = 'none'; fb.textContent = ''; }
          else {
              fb.style.display = '';
              fb.className = 'finished-badge ' + (anime.finished ? 'finished' : 'unfinished');
              fb.textContent = anime.finished ? '已完結' : '未完結';
          }
      } }
    setText('modal-date', anime.date);
    setText('modal-note', anime.note || "");

    let searchTitle = anime.title.replace(/[\(（].*$/, '').trim();
    const encoded = encodeURIComponent(searchTitle);
    { const _l=document.getElementById('link-bahamut'); if(_l) _l.href = `https://ani.gamer.com.tw/search.php?keyword=${encoded}`; }
    { const _l=document.getElementById('link-bilibili'); if(_l) _l.href = `https://search.bilibili.com/all?keyword=${encoded}`; }
    { const _l=document.getElementById('link-google'); if(_l) _l.href = `https://www.google.com/search?q=${encoded}`; }

    const titleEl = document.getElementById('modal-title');
    if (titleEl) titleEl.onblur = async () => {
        const v = titleEl.innerText.trim();
        if (!v || v === anime.title) { titleEl.innerText = anime.title; return; }
        anime.title = v;
        await saveAnimeFields(anime, { title: v });
        openDetailModal(anime);
    };
    if (titleEl) titleEl.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); titleEl.blur(); } };
    const noteEl = document.getElementById('modal-note');
    if (noteEl) noteEl.onblur = async () => {
        const v = noteEl.innerText.trim();
        if (v === (anime.note || "")) return;
        anime.note = v;
        await saveAnimeFields(anime, { notes: v });
    };
    if (noteEl) noteEl.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); noteEl.blur(); } };

    { const _b=document.getElementById('btn-edit'); if(_b) _b.onclick = () => openEditForm(anime); }

    const relatedArea = document.getElementById('related-series-area');
    const relatedList = document.getElementById('related-list');
    if (!relatedArea || !relatedList) return;
    relatedList.innerHTML = '';
    if (anime.id && String(anime.id).includes('-')) {
        const currentSeriesId = String(anime.id).split('-')[0];
        const siblings = allAnimeData.filter(item => {
            if (!item.id || !String(item.id).includes('-')) return false;
            return String(item.id).split('-')[0] === currentSeriesId;
        });
        if (siblings.length > 1) {
            siblings.sort((a, b) => String(a.id).localeCompare(String(b.id))); // 同系列依編號（分支相關性分組順序）
            siblings.forEach(item => {
                const btn = document.createElement('div');
                const isCurrent = (item.id === anime.id);
                btn.className = isCurrent ? 'related-item current' : 'related-item';
                btn.innerHTML = `<span class="related-title">${escapeHtml(item.title)}</span><span class="related-right">${finishedBadgeHtml(item, true)}${scoreDisplay(item) ? `<span class="related-score">${escapeHtml(scoreDisplay(item))}</span>` : ''}<span class="status-badge ${item.status}">${escapeHtml(item.statusText)}</span></span>`;
                if (!isCurrent) btn.onclick = () => openDetailModal(item);
                relatedList.appendChild(btn);
            });
            relatedArea.style.display = 'block';
        } else { relatedArea.style.display = 'none'; }
    } else { relatedArea.style.display = 'none'; }

    detailModal.style.display = "block";
    document.body.style.overflow = "hidden";
}


// 詳細頁直接編輯儲存（存到自己的個人清單，不跳警告框）
async function saveAnimeFields(anime, changes) {
    if (!requireLogin()) return;
    const statusMap = { TRUE:'watched', FALSE:'unwatched', '沒興趣':'dropped', partial_watched:'partial_watched' };
    if (changes.title !== undefined && isAdmin()) {
        try { await persistCatalog(anime.id, { title: changes.title, date: anime.date || '', episodes: anime.episodes || '', image: anime.image || '', type: anime.type || 'single', finished: anime.finished ?? null, webScore: anime.webScore ?? null, deleted: false }); } catch (e) { console.error('共用目錄更新失敗', e); }
    }
    const inCatalog = catalogData.some(c => String(c.id) === String(anime.id));
    const p = { ...(personalMap.get(String(anime.id)) || {}) };
    if (!inCatalog) {
        p.title = anime.title; p.date = anime.date || ''; p.episodes = anime.episodes || '';
        p.image = anime.image || ''; p.type = anime.type || 'single';
    }
    p.rating = anime.rating || ''; p.note = anime.note || '';
    p.status = statusMap[changes.watchStatus] || anime.status;
    if (changes.title !== undefined) p.title = changes.title;
    if (changes.rating !== undefined) p.rating = changes.rating;
    if (changes.notes !== undefined) p.note = changes.notes;
    delete p.deleted;
    personalMap.set(String(anime.id), p);
    try { await persistPersonal(anime.id); } catch (e) { console.error('個人清單儲存失敗', e); }
    rebuildData(); applyFilterAndSort();
}

// --- 7. 新增/修改表單 ---
function openEditForm(anime = null) {
    detailModal.style.display = "none";
    formModal.style.display = "block";
    const sheetSelect = document.getElementById('form-sheet-select');
    const statusSelect = document.getElementById('form-status-select');
    const adminRow = document.getElementById('admin-scope-row');
    if (adminRow) adminRow.style.display = isAdmin() ? '' : 'none';
    const scopeSelect = document.getElementById('form-scope-select');
    if (scopeSelect) scopeSelect.value = 'catalog';
    const finSelect = document.getElementById('form-finished-select');
    if (finSelect) finSelect.value = anime ? (anime.finished === true ? 'true' : anime.finished === false ? 'false' : '') : '';
    const wsInput = document.getElementById('form-webscore');
    if (wsInput) wsInput.value = anime && anime.webScore !== null && anime.webScore !== undefined ? anime.webScore : '';

    if (anime) {
        document.getElementById('form-header-title').innerText = "🎀 編輯動畫";
        const delBtn = document.getElementById('btn-delete'); delBtn.style.display = ''; delBtn.onclick = () => deleteAnime(anime);
        document.getElementById('form-action').value = "edit";
        document.getElementById('form-id').value = anime.id;
        document.getElementById('form-id').readOnly = true; 
        document.getElementById('form-id').style.backgroundColor = "#e9ecef";
        sheetSelect.value = (anime.type === 'multi') ? "多季" : "單季";
        
        statusSelect.value = anime.status;
        
        document.getElementById('form-title-input').value = anime.title;
        if (anime.date) {
            let d = new Date(anime.date.replace(/\//g, '-')); 
            if (!isNaN(d.getTime())) {
                let year = d.getFullYear();
                let month = ('0' + (d.getMonth() + 1)).slice(-2);
                let day = ('0' + d.getDate()).slice(-2);
                document.getElementById('form-date').value = `${year}-${month}-${day}`;
            } else { document.getElementById('form-date').value = ""; }
        } else { document.getElementById('form-date').value = ""; }
        document.getElementById('form-eps').value = anime.episodes;
        document.getElementById('form-rating').value = anime.rating || ''; renderFormStars();
        document.getElementById('form-img').value = anime.image;
        document.getElementById('form-note').value = anime.note;
    } else {
        document.getElementById('form-header-title').innerText = "🎀 新增動畫";
        document.getElementById('btn-delete').style.display = 'none';
        document.getElementById('form-action').value = "add";
        document.getElementById('anime-form').reset();
        document.getElementById('form-id').readOnly = false;
        document.getElementById('form-id').style.backgroundColor = "white";
        sheetSelect.value = "單季";
        statusSelect.value = "unwatched";
        document.getElementById('form-rating').value = ''; renderFormStars();
    }
}

// --- 8. 提交寫入 Firebase 與 同步試算表 ---
animeForm.onsubmit = async (e) => {
    e.preventDefault();
    if (!requireLogin()) return;
    const btn = document.querySelector('.submit-btn');
    const originalText = btn.innerText;
    btn.innerText = "處理中..."; btn.disabled = true;
    try {
        const newId = document.getElementById('form-id').value.trim();
        const scope = isAdmin() ? (document.getElementById('form-scope-select')?.value || 'catalog') : 'personal';
        if (scope === 'catalog') {
            const fin = document.getElementById('form-finished-select')?.value;
            const ws = document.getElementById('form-webscore')?.value;
            await persistCatalog(newId, {
                title: document.getElementById('form-title-input').value,
                date: document.getElementById('form-date').value,
                episodes: document.getElementById('form-eps').value,
                image: document.getElementById('form-img').value,
                type: document.getElementById('form-sheet-select').value === '多季' ? 'multi' : 'single',
                finished: fin === 'true' ? true : fin === 'false' ? false : null,
                webScore: ws === '' || ws === undefined ? null : Number(ws),
                deleted: false,
            });
            // 站長自己的狀態/評分/備註仍存個人清單
            const pp = { ...(personalMap.get(String(newId)) || {}) };
            pp.status = document.getElementById('form-status-select').value;
            pp.rating = document.getElementById('form-rating').value;
            pp.note = document.getElementById('form-note').value;
            delete pp.deleted;
            personalMap.set(String(newId), pp);
            await persistPersonal(newId);
            closeModal('form-modal');
            rebuildData(); applyFilterAndSort();
            return;
        }
        const p = { ...(personalMap.get(String(newId)) || {}) };
        p.title = document.getElementById('form-title-input').value;
        p.date = document.getElementById('form-date').value;
        p.episodes = document.getElementById('form-eps').value;
        p.rating = document.getElementById('form-rating').value;
        p.image = document.getElementById('form-img').value;
        p.note = document.getElementById('form-note').value;
        p.status = document.getElementById('form-status-select').value;
        p.type = document.getElementById('form-sheet-select').value === '多季' ? 'multi' : 'single';
        delete p.deleted;
        personalMap.set(String(newId), p);
        await persistPersonal(newId);
        closeModal('form-modal');
        rebuildData(); applyFilterAndSort();
    } catch (error) { alert("錯誤：" + error.message); }
    finally { btn.innerText = originalText; btn.disabled = false; }
};

// --- 9. 刪除（從自己的清單移除；共用目錄不受影響） ---
async function deleteAnime(anime) {
    if (!requireLogin()) return;
    if (!confirm(`確定要刪除「${anime.title}」嗎？`)) return;
    try {
        const scope = isAdmin() ? (document.getElementById('form-scope-select')?.value || 'catalog') : 'personal';
        if (scope === 'catalog') {
            await persistCatalog(anime.id, { deleted: true });
            alert("已從共用目錄刪除！");
            closeModal('form-modal'); closeModal('detail-modal');
            rebuildData(); applyFilterAndSort();
            return;
        }
        const isCatalog = catalogData.some(c => String(c.id) === String(anime.id));
        if (isCatalog) personalMap.set(String(anime.id), { deleted: true });
        else personalMap.delete(String(anime.id));
        await persistPersonal(anime.id);
        alert("已刪除！");
        closeModal('form-modal'); closeModal('detail-modal');
        rebuildData(); applyFilterAndSort();
    } catch (error) { alert("刪除失敗：" + error.message); }
}

function getStarString(rating) {
    if (!rating) return "";
    const s = Math.max(0, Math.min(5, parseInt(rating)));
    return "★".repeat(s) + "☆".repeat(5 - s);
}
function closeModal(id) {
    document.getElementById(id).style.display = "none";
    document.body.style.overflow = "auto";
}
window.closeModal = closeModal; 

// 🌟 修改點擊視窗外圍的行為
window.onclick = (e) => {
    // 只允許點擊背景關閉「詳細資訊」彈窗 (detailModal)
    // 移除了 formModal，這樣點表單外面的黑色背景就不會把表單關掉
    if (e.target == detailModal) {
        closeModal('detail-modal');
    }
}

// 搜尋/篩選/類型改變時，系列回到預設收起
const resetExpandAndApply = () => { expandedSeries.clear(); applyFilterAndSort(); };
// 入口連結參數：?finished=finished 已完結清單、?sort=newest 本季新番
try {
    const __params = new URLSearchParams(location.search);
    const __fin = __params.get('finished');
    if (__fin && finishedSelect && [...finishedSelect.options].some(o => o.value === __fin)) finishedSelect.value = __fin;
    const __sort = __params.get('sort');
    if (__sort && [...sortSelect.options].some(o => o.value === __sort)) sortSelect.value = __sort;
} catch (e) {}
searchInput.addEventListener('input', resetExpandAndApply);
filterSelect.addEventListener('change', resetExpandAndApply);
typeSelect.addEventListener('change', resetExpandAndApply);
if (finishedSelect) finishedSelect.addEventListener('change', resetExpandAndApply);
sortSelect.addEventListener('change', resetExpandAndApply);
btnAdd.addEventListener('click', () => { if (requireLogin()) openEditForm(null); });

// 登入按鈕（原同步按鈕位置）：點開顯示登入狀態，面板按鈕登入/登出
const btnSync = document.getElementById('btn-sync');
const syncPanel = document.getElementById('sync-panel');
const btnResync = document.getElementById('btn-resync');
async function toggleLogin() {
    if (!window.FIREBASE_CONFIG) { alert('示範模式：清單只存在這台裝置。Firebase 設定完成後即可 Google 登入同步。'); return; }
    if (!fb) return;
    try {
        if (currentUser) await fb.signOut(fb.auth);
        else await fb.signInWithPopup(fb.auth, new fb.GoogleAuthProvider());
    } catch (e) { alert('登入失敗：' + e.message); }
}
if (btnSync && syncPanel) {
    btnSync.addEventListener('click', () => {
        const open = syncPanel.style.display !== 'none';
        syncPanel.style.display = open ? 'none' : '';
        btnSync.setAttribute('aria-expanded', String(!open));
        updateSyncUI();
    });
}
if (btnResync) btnResync.addEventListener('click', toggleLogin);
// 卡片放大左右+-：100/150/200%，只首頁卡片(grid)，資料頁不放大；記住選擇
const ZOOM_LEVELS = [100, 150, 200];
let zoomIdx = Math.max(0, ZOOM_LEVELS.indexOf(parseInt(localStorage.getItem('animeCardZoom')) || 100));
function applyCardZoom() {
    const grid = document.getElementById('anime-grid');
    const label = document.getElementById('zoom-label');
    const outBtn = document.getElementById('btn-zoom-out');
    const inBtn = document.getElementById('btn-zoom-in');
    const level = ZOOM_LEVELS[zoomIdx];
    if (grid) {
        grid.classList.remove('zoom-100', 'zoom-150', 'zoom-200');
        grid.classList.add('zoom-' + level);
    }
    if (label) label.textContent = level + '%';
    if (outBtn) outBtn.disabled = zoomIdx === 0;
    if (inBtn) inBtn.disabled = zoomIdx === ZOOM_LEVELS.length - 1;
    try { localStorage.setItem('animeCardZoom', String(level)); } catch (e) {}
}
const btnZoomOut = document.getElementById('btn-zoom-out');
const btnZoomIn = document.getElementById('btn-zoom-in');
if (btnZoomOut) btnZoomOut.addEventListener('click', () => { if (zoomIdx > 0) { zoomIdx--; applyCardZoom(); } });
if (btnZoomIn) btnZoomIn.addEventListener('click', () => { if (zoomIdx < ZOOM_LEVELS.length - 1) { zoomIdx++; applyCardZoom(); } });
applyCardZoom();
updateSyncUI();

// 編輯頁點星星評分
function renderFormStars() {
    const wrap = document.getElementById('form-stars');
    const val = parseInt(document.getElementById('form-rating').value) || 0;
    wrap.innerHTML = '';
    for (let i = 1; i <= 5; i++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = '⭐';
        b.className = i <= val ? 'star-on' : 'star-off';
        b.onclick = () => {
            const cur = parseInt(document.getElementById('form-rating').value) || 0;
            document.getElementById('form-rating').value = (cur === i) ? '' : i;
            renderFormStars();
        };
        wrap.appendChild(b);
    }
}
renderFormStars();

fetchAnimeData();
// --- 匯入／匯出個人資料（登入後，入口在登入面板） ---
const IE_STATUS_TEXT = { unwatched:'未看完', partial_watched:'部分看完', dropped:'沒興趣', watched:'已觀看' };
const IE_STATUS_CODE = { '未看完':'unwatched', '未觀看':'unwatched', unwatched:'unwatched',
    '部分看完':'partial_watched', partial_watched:'partial_watched',
    '沒興趣':'dropped', dropped:'dropped', '已觀看':'watched', watched:'watched' };
function ieRows() {
    const names = new Map(allAnimeData.map(a => [String(a.id), a.title]));
    const rows = [];
    for (const [id, p] of personalMap) {
        if (!p || p.deleted) continue;
        if (!p.status && !p.rating && !p.note && !p.title) continue;
        rows.push({ id: String(id), name: p.title || names.get(String(id)) || '',
            status: IE_STATUS_TEXT[p.status] || '', rating: p.rating ?? '', note: p.note || '' });
    }
    return rows.sort((a, b) => a.id.localeCompare(b.id));
}
function ieDownload(filename, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function ieStamp() { return new Date().toISOString().slice(0, 10).replace(/-/g, ''); }
function exportCSV() {
    if (!requireLogin()) return;
    const rows = ieRows();
    const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const csv = '\ufeff編號,名稱,狀態,評分,備註\n' +
        rows.map(r => [r.id, r.name, r.status, r.rating, r.note].map(esc).join(',')).join('\n');
    ieDownload('動畫清單_我的資料_' + ieStamp() + '.csv', csv, 'text/csv;charset=utf-8');
    alert('已匯出 ' + rows.length + ' 筆 CSV。');
}
function exportJSON() {
    if (!requireLogin()) return;
    const rows = ieRows().map(r => ({ 編號:r.id, 名稱:r.name, 狀態:r.status, 評分:r.rating, 備註:r.note }));
    ieDownload('動畫清單_我的資料_' + ieStamp() + '.json',
        JSON.stringify({ exportedAt: new Date().toISOString(), items: rows }, null, 2), 'application/json');
    alert('已匯出 ' + rows.length + ' 筆 JSON。');
}
function parseCSV(text) {
    text = text.replace(/^\ufeff/, '');
    const rows = []; let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
            else cell += c;
        } else if (c === '"') quoted = true;
        else if (c === ',') { row.push(cell); cell = ''; }
        else if (c === '\n' || c === '\r') {
            if (c === '\r' && text[i + 1] === '\n') i++;
            row.push(cell); cell = '';
            if (row.some(v => v.trim() !== '')) rows.push(row);
            row = [];
        } else cell += c;
    }
    row.push(cell);
    if (row.some(v => v.trim() !== '')) rows.push(row);
    if (!rows.length) return [];
    const head = rows[0].map(h => h.trim());
    return rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
function ieNormalize(raw) {
    const get = (...keys) => { for (const k of keys) if (raw[k] !== undefined && raw[k] !== null) return raw[k]; return ''; };
    const id = String(get('編號', 'id', 'ID')).trim();
    if (!id) return null;
    const data = {};
    const status = IE_STATUS_CODE[String(get('狀態', 'status')).trim()];
    if (status) data.status = status;
    const rating = String(get('評分', 'rating')).trim();
    if (rating !== '' && !isNaN(Number(rating))) data.rating = String(Math.max(0, Math.min(5, Math.round(Number(rating)))));
    const note = String(get('備註', 'note'));
    if (note !== '') data.note = note;
    const name = String(get('名稱', 'name', 'title')).trim();
    const inCatalog = catalogData.some(c => String(c.id) === id);
    if (!inCatalog && name) data.title = name;
    if (!Object.keys(data).length) return null;
    return { id, data };
}
async function importFile(file) {
    if (!requireLogin()) return;
    let rawList;
    try {
        const text = await file.text();
        if (/\.json$/i.test(file.name) || text.trim().startsWith('{') || text.trim().startsWith('[')) {
            const parsed = JSON.parse(text);
            rawList = Array.isArray(parsed) ? parsed : (parsed.items || []);
        } else rawList = parseCSV(text);
    } catch (e) { alert('檔案讀取失敗，請確認是匯出的 CSV／JSON。'); return; }
    const items = rawList.map(ieNormalize).filter(Boolean);
    if (!items.length) { alert('檔案裡沒有可匯入的資料（需要編號欄位）。'); return; }
    if (!confirm('將匯入 ' + items.length + ' 筆資料，依編號寫回你的清單（狀態／評分／備註會覆蓋同編號的舊值）。確定匯入嗎？')) return;
    try {
        if (fb && currentUser) {
            for (let i = 0; i < items.length; i += 400) {
                const batch = fb.writeBatch(fb.db);
                for (const { id, data } of items.slice(i, i + 400)) {
                    batch.set(fb.doc(fb.db, 'users', currentUser.uid, 'items', id), data, { merge: true });
                }
                await batch.commit();
            }
        }
        for (const { id, data } of items) {
            personalMap.set(id, { ...(personalMap.get(id) || {}), ...data });
            delete personalMap.get(id).deleted;
        }
        if (!fb || !currentUser) localSave();
        rebuildData(); applyFilterAndSort();
        alert('匯入完成，共 ' + items.length + ' 筆。');
    } catch (e) { alert('匯入失敗：' + e.message); }
}
document.getElementById('btn-export-csv')?.addEventListener('click', exportCSV);
document.getElementById('btn-export-json')?.addEventListener('click', exportJSON);
document.getElementById('btn-import')?.addEventListener('click', () => {
    if (requireLogin()) document.getElementById('import-file')?.click();
});
document.getElementById('import-file')?.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) importFile(f);
});
