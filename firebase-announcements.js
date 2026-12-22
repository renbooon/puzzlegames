import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore, collection, query, where, onSnapshot, getDocs, Timestamp, addDoc, updateDoc, deleteDoc, doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyB4sROaOcTtKiTdarfaIKe-9ndrhUway0c",
  authDomain: "crystal-blast-12a89.firebaseapp.com",
  projectId: "crystal-blast-12a89",
  storageBucket: "crystal-blast-12a89.firebasestorage.app",
  messagingSenderId: "930650881464",
  appId: "1:930650881464:web:5fe0c2ac4e1e4537e2a34d"
};
const ADMIN_UID = "nG6WHD5F3uNwVA0AQMSH3SpGjpI3";
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const announcementsRef = collection(db, "announcements");
const $ = id => document.getElementById(id);
let publicUnsubscribe = null;
let adminUnsubscribe = null;
let editingId = null;
let adminDocs = [];
let publicDocs = [];

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch]));
}
function localDateTimeValue(date = new Date()) {
  const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0,16);
}
function showStatus(message, isError = false) {
  const el = $("cbAnnouncementStatus");
  if (el) { el.textContent = message; el.style.color = isError ? "#c45b45" : ""; }
}
function formatDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("ja-JP",{year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
}
function renderAdminList() {
  const list = $("cbAnnouncementAdminList");
  if (!list) return;
  list.replaceChildren();
  if (!adminDocs.length) {
    const empty = document.createElement("p");
    empty.className = "cb-status";
    empty.textContent = "登録されているお知らせはありません。";
    list.append(empty);
    return;
  }
  for (const item of adminDocs) {
    const row = document.createElement("div");
    row.className = "cb-admin-item";
    const label = document.createElement("span");
    label.textContent = `${item.title} ／ ${item.published ? "公開設定" : "下書き"}`;
    const actions = document.createElement("div");
    const edit = document.createElement("button");
    edit.type = "button"; edit.textContent = "編集";
    edit.addEventListener("click", () => fillForm(item));
    const remove = document.createElement("button");
    remove.type = "button"; remove.textContent = "削除";
    remove.addEventListener("click", async () => {
      if (!confirm("このお知らせを削除しますか？")) return;
      try { await deleteDoc(doc(db,"announcements",item.id)); showStatus("お知らせを削除しました。"); }
      catch (e) { showStatus("削除できませんでした。権限と接続を確認してください。",true); }
    });
    actions.append(edit,remove); row.append(label,actions); list.append(row);
  }
}
function fillForm(item) {
  editingId = item.id;
  $("cbAnnouncementTitle").value = item.title || "";
  $("cbAnnouncementCategory").value = item.category || "アップデート";
  $("cbAnnouncementBody").value = item.body || "";
  $("cbAnnouncementPublishAt").value = localDateTimeValue((item.publishAt?.toDate ? item.publishAt.toDate() : new Date(item.publishAt || Date.now())));
  $("cbAnnouncementPublished").checked = !!item.published;
  $("cbAnnouncementSave").textContent = "変更を保存";
  showStatus("編集中です。内容を変更して保存してください。");
}
function resetForm() {
  editingId = null;
  $("cbAnnouncementTitle").value = "";
  $("cbAnnouncementCategory").value = "アップデート";
  $("cbAnnouncementBody").value = "";
  $("cbAnnouncementPublishAt").value = localDateTimeValue();
  $("cbAnnouncementPublished").checked = false;
  $("cbAnnouncementSave").textContent = "お知らせを追加";
}
function ensureAdminUI() {
  if ($("cbAnnouncementAdmin")) return;
  const root = document.createElement("section");
  root.id = "cbAnnouncementAdmin";
  root.innerHTML = `
    <h3>📢 お知らせ管理（Firebase共有）</h3>
    <p class="cb-status" id="cbAnnouncementAuthState">管理者ログインが必要です。</p>
    <div class="cb-login-row" id="cbAnnouncementLogin">
      <label>管理者メールアドレス<input id="cbAnnouncementEmail" type="email" autocomplete="username" placeholder="登録したメールアドレス"></label>
      <label>パスワード<input id="cbAnnouncementPassword" type="password" autocomplete="current-password" placeholder="管理者パスワード"></label>
      <div class="cb-actions"><button type="button" class="primary" id="cbAnnouncementLoginButton">管理者ログイン</button></div>
    </div>
    <div id="cbAnnouncementEditor" hidden>
      <div class="cb-actions"><button type="button" id="cbMigrateNewYear">正月イベントのお知らせ3件を移行</button></div>
      <div class="cb-admin-grid">
        <label class="cb-wide">タイトル<input id="cbAnnouncementTitle" maxlength="80" placeholder="例：新エリア追加のお知らせ"></label>
        <label>カテゴリ<select id="cbAnnouncementCategory"><option>コース追加</option><option>キャラ追加</option><option>イベント</option><option>アップデート</option><option>その他</option></select></label>
        <label>公開日時<input id="cbAnnouncementPublishAt" type="datetime-local"></label>
        <label class="cb-wide">本文<textarea id="cbAnnouncementBody" maxlength="3000" placeholder="お知らせの内容を入力"></textarea></label>
        <label class="cb-wide"><span><input id="cbAnnouncementPublished" type="checkbox" style="width:auto"> 公開設定にする（公開日時までは表示されません）</span></label>
      </div>
      <div class="cb-actions"><button type="button" class="primary" id="cbAnnouncementSave">お知らせを追加</button><button type="button" id="cbAnnouncementReset">入力をクリア</button><button type="button" id="cbAnnouncementLogout">ログアウト</button></div>
      <div id="cbAnnouncementAdminList" class="cb-admin-list"></div>
    </div>
    <p class="cb-status" id="cbAnnouncementStatus" role="status"></p>`;
  $("devAnnouncementControls").append(root);
  $("cbAnnouncementLoginButton").addEventListener("click", async () => {
    const button = $("cbAnnouncementLoginButton");
    const email = $("cbAnnouncementEmail").value.trim();
    const password = $("cbAnnouncementPassword").value;
    if (!email || !password) { showStatus("メールアドレスとパスワードを入力してください。",true); return; }
    if (button.disabled) return;

    const originalLabel = button.textContent;
    let timeoutId;
    button.disabled = true;
    button.textContent = "ログイン中…";
    showStatus("Firebaseに接続しています。しばらく待ってください。");
    try {
      await Promise.race([
        signInWithEmailAndPassword(auth,email,password),
        new Promise((_, reject) => {
          timeoutId = setTimeout(() => {
            const error = new Error("Firebase authentication timed out");
            error.code = "auth/timeout";
            reject(error);
          }, 20000);
        })
      ]);
      $("cbAnnouncementPassword").value = "";
      showStatus("管理者としてログインしました。");
    } catch (e) {
      console.error("Crystal Blast admin login:", e);
      const code = e?.code || "unknown";
      showStatus(
        code === "auth/timeout"
          ? "ログイン応答がありません（auth/timeout）。通信またはFirebase接続を確認してください。"
          : `ログインできませんでした（${code}）。`,
        true
      );
    } finally {
      clearTimeout(timeoutId);
      button.disabled = false;
      button.textContent = originalLabel;
    }
  });
  $("cbMigrateNewYear").addEventListener("click", async () => {
    const templates = window.CB_NEWYEAR_ANNOUNCEMENTS || [];
    if (templates.length !== 3) { showStatus("正月イベントのお知らせデータを読み込めません。",true); return; }
    const button = $("cbMigrateNewYear");
    button.disabled = true;
    let created = 0, skipped = 0;
    try {
      for (const item of templates) {
        const ref = doc(db,"announcements",item.id);
        const existing = await getDoc(ref);
        if (existing.exists()) { skipped++; continue; }
        await setDoc(ref,{
          title:item.title, body:item.body, category:item.category,
          publishAt:Timestamp.fromDate(new Date(item.date+"T00:00:00")),
          published:true, createdAt:new Date().toISOString(), updatedAt:new Date().toISOString()
        });
        created++;
      }
      await refreshPublicAnnouncements();
      showStatus(`正月イベントのお知らせを移行しました（新規 ${created}件／登録済み ${skipped}件）。`);
    } catch (e) {
      console.error("Crystal Blast New Year announcement migration:",e);
      showStatus("移行できませんでした。Firestoreルールと通信を確認してください。",true);
    } finally { button.disabled = false; }
  });
  $("cbAnnouncementLogout").addEventListener("click", async () => { await signOut(auth); showStatus("ログアウトしました。"); });
  $("cbAnnouncementReset").addEventListener("click", resetForm);
  $("cbAnnouncementSave").addEventListener("click", async () => {
    const title = $("cbAnnouncementTitle").value.trim();
    const body = $("cbAnnouncementBody").value.trim();
    const localDate = $("cbAnnouncementPublishAt").value;
    if (!title || !body || !localDate) { showStatus("タイトル・本文・公開日時を入力してください。",true); return; }
    const publishAt = Timestamp.fromDate(new Date(localDate));
    const payload = { title, body, category:$("cbAnnouncementCategory").value, publishAt, published:$("cbAnnouncementPublished").checked, updatedAt:new Date().toISOString() };
    try {
      if (editingId) await updateDoc(doc(db,"announcements",editingId),payload);
      else await addDoc(announcementsRef,{...payload,createdAt:new Date().toISOString()});
      resetForm();
      showStatus("お知らせを保存しました。");
    } catch (e) { showStatus("保存できませんでした。管理者UIDとFirestoreルールを確認してください。",true); }
  });
}
async function refreshPublicAnnouncements() {
  try {
    const publicQuery = query(announcementsRef,where("published","==",true),where("publishAt","<=",Timestamp.now()));
    const snapshot = await getDocs(publicQuery);
    window.CB_REMOTE_ANNOUNCEMENTS = snapshot.docs.map(s => {
      const n = {id:s.id,...s.data(),remote:true};
      const publishDate = n.publishAt?.toDate ? n.publishAt.toDate() : new Date(n.publishAt);
      return {...n,title:escapeHtml(n.title),date:formatDate(publishDate),body:`<span class="announcement-category">${escapeHtml(n.category || "お知らせ")}</span><p>${escapeHtml(n.body).split(String.fromCharCode(10)).join("<br>")}</p>`};
    }).sort((a,b) => {
      const da = a.publishAt?.toMillis ? a.publishAt.toMillis() : 0;
      const db = b.publishAt?.toMillis ? b.publishAt.toMillis() : 0;
      return db-da;
    });
    window.dispatchEvent(new Event("cb-announcements-updated"));
  } catch (error) {
    console.error("Firebase announcements feed:",error);
    window.CB_REMOTE_ANNOUNCEMENTS = window.CB_REMOTE_ANNOUNCEMENTS || [];
    window.dispatchEvent(new Event("cb-announcements-updated"));
  }
}
function startAdminFeed() {
  if (adminUnsubscribe) return;
  adminUnsubscribe = onSnapshot(announcementsRef,snapshot => {
    adminDocs = snapshot.docs.map(s => ({id:s.id,...s.data()})).sort((a,b)=>{const da=a.publishAt?.toMillis?a.publishAt.toMillis():0;const db=b.publishAt?.toMillis?b.publishAt.toMillis():0;return db-da;});
    renderAdminList();
  }, error => showStatus("管理一覧を読み込めません。Firestoreルールを確認してください。",true));
}
function stopAdminFeed() {
  if (adminUnsubscribe) adminUnsubscribe();
  adminUnsubscribe = null; adminDocs = [];
  renderAdminList();
}
ensureAdminUI();
// 公開お知らせの取得は refreshPublicAnnouncements() で行う。
// 未定義の startPublicFeed() を呼ぶと、ここで処理が停止して認証状態監視が登録されない。
refreshPublicAnnouncements();
setInterval(refreshPublicAnnouncements,60000);
onAuthStateChanged(auth,user => {
  const isAdmin = !!user && user.uid === ADMIN_UID;
  $("cbAnnouncementAuthState").textContent = isAdmin ? "管理者としてログイン中" : user ? "このアカウントには管理権限がありません。" : "管理者ログインが必要です。";
  $("cbAnnouncementLogin").hidden = isAdmin;
  $("cbAnnouncementEditor").hidden = !isAdmin;
  if (isAdmin) { startAdminFeed(); if (!$("cbAnnouncementPublishAt").value) resetForm(); } else stopAdminFeed();
});
