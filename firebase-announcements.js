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
const eventConfigRef = doc(db, "gameConfig", "events");
const giftConfigRef = doc(db, "gameConfig", "gifts");
const $ = id => document.getElementById(id);
let publicUnsubscribe = null;
let adminUnsubscribe = null;
let editingId = null;
let adminDocs = [];
let publicDocs = [];
let editingGiftId = null;
let giftAdminData = [];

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
  root.hidden = true;
  root.innerHTML = `
    <div><header style="display:flex;align-items:center;justify-content:space-between;gap:8px"><h3>🛠 管理者画面</h3><button type="button" id="cbAdminClose">閉じる ✕</button></header>
    <p class="cb-status" id="cbAnnouncementAuthState">管理者ログインが必要です。</p>
    <div class="cb-login-row" id="cbAnnouncementLogin">
      <label>管理者メールアドレス<input id="cbAnnouncementEmail" type="email" autocomplete="username" placeholder="登録したメールアドレス"></label>
      <label>パスワード<input id="cbAnnouncementPassword" type="password" autocomplete="current-password" placeholder="管理者パスワード"></label>
      <div class="cb-actions"><button type="button" class="primary" id="cbAnnouncementLoginButton">管理者ログイン</button></div>
    </div>
    <div id="cbAnnouncementEditor" hidden>
      <div class="cb-actions"><button type="button" id="cbAdminTabEvent" aria-pressed="true">🎉 イベント管理</button><button type="button" id="cbAdminTabNews" aria-pressed="false">📢 お知らせ管理</button><button type="button" id="cbAdminTabGifts" aria-pressed="false">🎁 プレゼント管理</button></div>
      <section id="cbAdminEventSection">
        <h4>イベント管理</h4>
        <p id="cbAdminEventStatus" class="cb-status">イベント設定を読み込んでいます。</p>
        <div class="cb-admin-grid">
          <label>開催開始日<input id="cbAdminEventStart" type="date"></label>
          <label>開催終了日<input id="cbAdminEventEnd" type="date"></label>
        </div>
        <div class="cb-actions">
          <button type="button" class="primary" id="cbAdminEventEnable">イベントを開催する</button>
          <button type="button" id="cbAdminEventDisable">イベントを終了する</button>
          <button type="button" id="cbAdminEventSave">開催日程を保存</button>
        </div>
        <p class="cb-status">イベント内容・キャラクター・報酬などはゲームプログラム側で管理する。</p>
      </section>
      <section id="cbAdminNewsSection" hidden>
      <h4>お知らせ管理</h4>
      <div class="cb-admin-grid">
        <label class="cb-wide">タイトル<input id="cbAnnouncementTitle" maxlength="80" placeholder="例：新エリア追加のお知らせ"></label>
        <label>カテゴリ<select id="cbAnnouncementCategory"><option>コース追加</option><option>キャラ追加</option><option>イベント</option><option>アップデート</option><option>その他</option></select></label>
        <label>公開日時<input id="cbAnnouncementPublishAt" type="datetime-local"></label>
        <label class="cb-wide">本文<textarea id="cbAnnouncementBody" maxlength="3000" placeholder="お知らせの内容を入力"></textarea></label>
        <label class="cb-wide"><span><input id="cbAnnouncementPublished" type="checkbox" style="width:auto"> 公開設定にする（公開日時までは表示されません）</span></label>
      </div>
      <div class="cb-actions"><button type="button" class="primary" id="cbAnnouncementSave">お知らせを追加</button><button type="button" id="cbAnnouncementReset">入力をクリア</button></div>
      <div id="cbAnnouncementAdminList" class="cb-admin-list"></div>
      </section>
      <section id="cbAdminGiftSection" hidden>
        <h4>プレゼント管理</h4><p class="cb-status">全プレイヤー向けのプレゼントを作成できます。報酬は受け取ったブラウザごとに1回付与されます。</p>
        <div class="cb-admin-grid">
          <label class="cb-wide">タイトル<input id="cbGiftTitle" maxlength="80" placeholder="例：アップデート記念プレゼント"></label>
          <label class="cb-wide">メッセージ<textarea id="cbGiftMessage" maxlength="500" placeholder="プレゼントの内容を入力"></textarea></label>
          <div class="cb-wide cb-gift-group"><strong>🪙 コイン</strong><label>配布するコイン数<input id="cbGiftCoin" type="number" min="0" step="1" value="0" inputmode="numeric"></label></div><div class="cb-wide cb-gift-group"><strong>🎫 チケット</strong><label>1連チケット<select id="cbGiftTicket1"><option value="0">0枚</option><option value="1">1枚</option><option value="2">2枚</option><option value="3">3枚</option></select></label><label>10連チケット<select id="cbGiftTicket10"><option value="0">0枚</option><option value="1">1枚</option><option value="2">2枚</option><option value="3">3枚</option></select></label></div><div class="cb-wide cb-gift-group"><strong>✨ 便利アイテム</strong><label>コイン2倍アイテム<select id="cbGiftCoin2x"><option value="0">0個</option><option value="1">1個</option><option value="2">2個</option><option value="3">3個</option></select></label><label>経験値2倍アイテム<select id="cbGiftExp2x"><option value="0">0個</option><option value="1">1個</option><option value="2">2個</option><option value="3">3個</option></select></label></div><div class="cb-wide cb-gift-group"><strong>👤 キャラクター</strong><label class="cb-wide">プレゼントするキャラクター<select id="cbGiftCharacterId"><option value="">キャラクターを選択しない</option></select></label><label>キャラクター個数<input id="cbGiftCharacterCount" type="number" min="0" step="1" value="0" inputmode="numeric"></label></div><label>受取期限（任意）<input id="cbGiftExpiresAt" type="date"></label>
          <label class="cb-wide"><span><input id="cbGiftEnabled" type="checkbox" style="width:auto" checked> 配布を有効にする</span></label>
        </div><div class="cb-actions"><button type="button" class="primary" id="cbGiftSave">プレゼントを配布</button><button type="button" id="cbGiftReset">入力をクリア</button></div><div id="cbGiftAdminList" class="cb-admin-list"></div>
      </section>
      <div class="cb-actions"><button type="button" id="cbAnnouncementLogout">ログアウト</button></div>
    </div>
    <p class="cb-status" id="cbAnnouncementStatus" role="status"></p></div>`;
  document.body.append(root);
  const launcher=document.createElement("button"); launcher.id="cbAdminLauncher"; launcher.type="button"; launcher.textContent="🔐 管理者"; document.body.append(launcher);
  launcher.addEventListener("click",()=>{root.hidden=false;});
  $("cbAdminClose").addEventListener("click",()=>{root.hidden=true;});
  root.addEventListener("click",event=>{if(event.target===root)root.hidden=true;});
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
  $("cbAdminTabEvent").addEventListener("click",()=>{ $("cbAdminEventSection").hidden=false; $("cbAdminNewsSection").hidden=true; $("cbAdminTabEvent").setAttribute("aria-pressed","true"); $("cbAdminTabNews").setAttribute("aria-pressed","false"); });
  $("cbAdminTabNews").addEventListener("click",()=>showAdminSection("news"));
  $("cbAdminTabEvent").addEventListener("click",()=>showAdminSection("event"));
  $("cbAdminTabGifts").addEventListener("click",()=>showAdminSection("gifts"));
  $("cbGiftSave").addEventListener("click",saveGiftAdmin);
  $("cbGiftReset").addEventListener("click",resetGiftForm);
  $("cbAdminEventEnable").addEventListener("click",()=>saveEventConfig({enabled:true}));
  $("cbAdminEventDisable").addEventListener("click",()=>saveEventConfig({enabled:false}));
  $("cbAdminEventSave").addEventListener("click",()=>{ const start=$("cbAdminEventStart").value,end=$("cbAdminEventEnd").value; if(!start||!end||start>end){showStatus("開催日程を正しく入力してください。",true);return;} saveEventConfig({start,end,enabled:true}); });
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

function showAdminSection(which){const event=which==="event",news=which==="news",gifts=which==="gifts";$("cbAdminEventSection").hidden=!event;$("cbAdminNewsSection").hidden=!news;$("cbAdminGiftSection").hidden=!gifts;$("cbAdminTabEvent").setAttribute("aria-pressed",String(event));$("cbAdminTabNews").setAttribute("aria-pressed",String(news));$("cbAdminTabGifts").setAttribute("aria-pressed",String(gifts));if(gifts){populateGiftCharacterOptions();renderGiftAdminList();}}
function populateGiftCharacterOptions(){const select=$("cbGiftCharacterId");if(!select)return;const selected=select.value,characters=Array.isArray(window.CB_CHARACTER_OPTIONS)?window.CB_CHARACTER_OPTIONS:[];select.replaceChildren(new Option("キャラクターを選択しない",""));characters.slice().sort((a,b)=>a.name.localeCompare(b.name,"ja")).forEach(c=>select.add(new Option(c.name+"（"+c.rarity+"）",c.id)));if(selected&&characters.some(c=>c.id===selected))select.value=selected;}
function resetGiftForm(){editingGiftId=null;["Title","Message","CharacterId","ExpiresAt"].forEach(k=>{$("cbGift"+k).value="";});["Coin","Ticket1","Ticket10","Coin2x","Exp2x","CharacterCount"].forEach(k=>{$("cbGift"+k).value="0";});$("cbGiftEnabled").checked=true;$("cbGiftSave").textContent="プレゼントを配布";}
function fillGiftForm(g){editingGiftId=g.id;populateGiftCharacterOptions();$("cbGiftTitle").value=g.title||"";$("cbGiftMessage").value=g.message||"";const r=g.rewards||{};for(const [field,key] of [["Coin","coin"],["Ticket1","ticket1"],["Ticket10","ticket10"],["Coin2x","coin2x"],["Exp2x","exp2x"],["CharacterCount","characterCount"]])$("cbGift"+field).value=Number(r[key])||0;$("cbGiftCharacterId").value=r.characterId||"";$("cbGiftExpiresAt").value=g.expiresAt||"";$("cbGiftEnabled").checked=g.enabled!==false;$("cbGiftSave").textContent="変更を保存";showStatus("プレゼントを編集中です。");}
function renderGiftAdminList(){const list=$("cbGiftAdminList");if(!list)return;list.replaceChildren();if(!giftAdminData.length){const p=document.createElement("p");p.className="cb-status";p.textContent="配布したプレゼントはありません。";list.append(p);return;}giftAdminData.forEach(g=>{const row=document.createElement("div");row.className="cb-admin-item";const label=document.createElement("span");label.textContent=(g.title||"プレゼント")+" ／ "+(g.enabled===false?"停止中":"配布中")+(g.expiresAt?" ／ 期限 "+g.expiresAt:"");const actions=document.createElement("div");const edit=document.createElement("button");edit.type="button";edit.textContent="編集";edit.addEventListener("click",()=>fillGiftForm(g));const remove=document.createElement("button");remove.type="button";remove.textContent="削除";remove.addEventListener("click",async()=>{if(!confirm("このプレゼントを削除しますか？"))return;giftAdminData=giftAdminData.filter(x=>x.id!==g.id);await persistGiftAdminData("プレゼントを削除しました。");});actions.append(edit,remove);row.append(label,actions);list.append(row);});}
async function persistGiftAdminData(message){try{await setDoc(giftConfigRef,{items:giftAdminData,updatedAt:new Date().toISOString()},{merge:true});showStatus(message);resetGiftForm();renderGiftAdminList();}catch(e){console.error("Crystal Blast gifts save:",e);showStatus("プレゼントを保存できません。Firestoreルールを確認してください。",true);}}
async function saveGiftAdmin(){populateGiftCharacterOptions();const title=$("cbGiftTitle").value.trim(),message=$("cbGiftMessage").value.trim(),characterId=$("cbGiftCharacterId").value,characterCount=Math.max(0,Math.floor(Number($("cbGiftCharacterCount").value)||0));if(!title){showStatus("タイトルを入力してください。",true);return;}if(characterCount>0&&!characterId){showStatus("キャラクターを選択した場合は個数を入力してください。",true);return;}if(characterId&&characterCount<=0){showStatus("キャラクター個数を1以上に設定してください。",true);return;}const rewards={coin:Math.max(0,Math.floor(Number($("cbGiftCoin").value)||0)),ticket1:Math.min(3,Math.max(0,Math.floor(Number($("cbGiftTicket1").value)||0))),ticket10:Math.min(3,Math.max(0,Math.floor(Number($("cbGiftTicket10").value)||0))),coin2x:Math.min(3,Math.max(0,Math.floor(Number($("cbGiftCoin2x").value)||0))),exp2x:Math.min(3,Math.max(0,Math.floor(Number($("cbGiftExp2x").value)||0))),characterId,characterCount};if(!Object.entries(rewards).some(([k,v])=>k==="characterId"?!!v&&characterCount>0:k==="characterCount"?false:Number(v)>0)){showStatus("配布する報酬を1つ以上設定してください。",true);return;}const old=giftAdminData.find(x=>x.id===editingGiftId);const gift={id:editingGiftId||("gift_"+crypto.randomUUID()),title,message,rewards,expiresAt:$("cbGiftExpiresAt").value,enabled:$("cbGiftEnabled").checked,createdAt:old?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};if(editingGiftId)giftAdminData=giftAdminData.map(x=>x.id===editingGiftId?gift:x);else giftAdminData.unshift(gift);await persistGiftAdminData("プレゼントを保存しました。");}
function startPublicGiftFeed(){onSnapshot(giftConfigRef,snapshot=>{const data=snapshot.exists()?snapshot.data():{};window.CB_REMOTE_GIFTS=Array.isArray(data.items)?data.items:[];window.dispatchEvent(new Event("cb-gifts-updated"));},error=>{console.error("Crystal Blast gifts feed:",error);window.CB_REMOTE_GIFTS=window.CB_REMOTE_GIFTS||[];window.dispatchEvent(new Event("cb-gifts-updated"));});}
function renderEventAdmin(data) {
  const event = data || {};
  const start = event.start || "2027-01-01";
  const end = event.end || "2027-01-14";
  const enabled = !!event.enabled;
  $("cbAdminEventStart").value = start;
  $("cbAdminEventEnd").value = end;
  const today = new Date().toLocaleDateString("sv-SE");
  const active = enabled && start <= end && today >= start && today <= end;
  const state = active ? "開催中（全プレイヤー参加可能）" : enabled && today < start ? "開催前（管理者のみ確認可能）" : enabled && today > end ? "開催終了" : "未開催（管理者のみ確認可能）";
  $("cbAdminEventStatus").textContent = "正月限定イベント：" + state + " ／ " + start + " ～ " + end;
}
async function saveEventConfig(changes) {
  try {
    const snap = await getDoc(eventConfigRef);
    const old = snap.exists() ? snap.data() : {enabled:false,start:"2027-01-01",end:"2027-01-14"};
    const next = {...old,...changes,updatedAt:new Date().toISOString()};
    if (next.start > next.end) { showStatus("開催開始日と終了日を正しく入力してください。",true); return; }
    await setDoc(eventConfigRef,next,{merge:true});
    window.CB_EVENT_CONFIG = {newYearEvent:next};
    renderEventAdmin(next);
    window.dispatchEvent(new Event("cb-event-config-updated"));
    showStatus("イベント設定を保存しました。");
  } catch (e) {
    console.error("Crystal Blast event config:",e);
    showStatus("イベント設定を保存できません。Firestoreルールを確認してください。",true);
  }
}
async function initializeEventConfig() {
  try {
    let snap = await getDoc(eventConfigRef);
    if (!snap.exists()) {
      await setDoc(eventConfigRef,{enabled:false,start:"2027-01-01",end:"2027-01-14",updatedAt:new Date().toISOString()});
      snap = await getDoc(eventConfigRef);
    }
    const data = snap.data();
    window.CB_EVENT_CONFIG = {newYearEvent:data};
    renderEventAdmin(data);
    window.dispatchEvent(new Event("cb-event-config-updated"));
  } catch (e) {
    console.error("Crystal Blast event config load:",e);
    showStatus("イベント設定を読み込めません。Firestoreルールを確認してください。",true);
  }
}
async function refreshPublicAnnouncements() {
  try {
    // 既存データには publishAt が Timestamp 以外（ISO文字列・未設定）のものも
    // 含まれる可能性があるため、Firestore側で Timestamp 比較せず全件取得して判定する。
    const snapshot = await getDocs(announcementsRef);
    const now = Date.now();
    const normalizeDate = value => {
      if (!value) return null;
      if (typeof value.toDate === "function") return value.toDate();
      if (value instanceof Date) return value;
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    };
    window.CB_REMOTE_ANNOUNCEMENTS = snapshot.docs
      .map(s => ({id:s.id,...s.data(),remote:true}))
      .filter(n => n.published === true)
      .map(n => {
        const publishDate = normalizeDate(n.publishAt) || normalizeDate(n.createdAt);
        // 公開日時が欠けた旧データも、公開設定済みなら一覧から失わない。
        if (publishDate && publishDate.getTime() > now) return null;
        const displayDate = publishDate ? formatDate(publishDate) : "";
        return {
          ...n,
          title: escapeHtml(n.title),
          date: displayDate,
          body: `<span class="announcement-category">${escapeHtml(n.category || "お知らせ")}</span><p>${escapeHtml(n.body).split(String.fromCharCode(10)).join("<br>")}</p>`,
          _sortTime: publishDate ? publishDate.getTime() : 0
        };
      })
      .filter(Boolean)
      .sort((a,b) => b._sortTime-a._sortTime)
      .map(({_sortTime,...item}) => item);
    window.dispatchEvent(new Event("cb-announcements-updated"));
  } catch (error) {
    console.error("Firebase announcements feed:",error);
    window.CB_ANNOUNCEMENTS_LOAD_ERROR = error?.code || error?.message || "unknown";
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
onSnapshot(eventConfigRef,snapshot=>{if(snapshot.exists()){const data=snapshot.data();window.CB_EVENT_CONFIG={newYearEvent:data};renderEventAdmin(data);window.dispatchEvent(new Event("cb-event-config-updated"));}},error=>console.error("Crystal Blast event config listener:",error));
// 公開お知らせの取得は refreshPublicAnnouncements() で行う。
// 未定義の startPublicFeed() を呼ぶと、ここで処理が停止して認証状態監視が登録されない。
refreshPublicAnnouncements();
startPublicGiftFeed();
setInterval(refreshPublicAnnouncements,60000);
onAuthStateChanged(auth,user => {
  const isAdmin = !!user && user.uid === ADMIN_UID;
  window.dispatchEvent(new CustomEvent('cb-admin-auth-changed',{detail:{isAdmin}}));
  $("cbAnnouncementAuthState").textContent = isAdmin ? "管理者・開発者としてログイン中" : user ? "このアカウントには管理権限がありません。" : "管理者ログインが必要です。";
  $("cbAnnouncementLogin").hidden = isAdmin;
  $("cbAnnouncementEditor").hidden = !isAdmin;
  if (isAdmin) { startAdminFeed(); initializeEventConfig(); if (!$("cbAnnouncementPublishAt").value) resetForm(); getDoc(giftConfigRef).then(s=>{const d=s.exists()?s.data():{};giftAdminData=Array.isArray(d.items)?d.items:[];renderGiftAdminList();}).catch(e=>showStatus("プレゼント一覧を読み込めません。Firestoreルールを確認してください。",true)); } else { stopAdminFeed();giftAdminData=[];renderGiftAdminList(); }
});
