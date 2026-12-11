// ─────────────────────────────────────────────────────────────
// 할 일 앱 (Firestore)
//  - 데이터 모델: 컬렉션 todos / 문서 { text, done, ownerId, createdAt }
//  - 로그인: 처음엔 익명, 원하면 Google 계정을 연결(link)합니다 (2단계).
//  - 내 할 일만 보이도록 where('ownerId', '==', 내 uid) 로 조회합니다.
// ─────────────────────────────────────────────────────────────
(function () {
  firebase.initializeApp(window.FIREBASE_CONFIG);
  const auth = firebase.auth();
  const db = firebase.firestore();

  const $ = (id) => document.getElementById(id);
  let uid = null;
  let unsubscribe = null; // 실시간 구독 해제 함수 (uid가 바뀔 때 이전 구독을 끊습니다)

  function showMsg(text, isErr) {
    const el = $("msg");
    el.className = isErr ? "err" : "msg";
    el.textContent = text;
  }

  // ── 로그인 ──
  const googleProvider = new firebase.auth.GoogleAuthProvider();

  auth.onAuthStateChanged((user) => {
    if (!user) {
      // 아무도 없으면 익명으로 시작 (나중에 Google 계정을 연결할 수 있음)
      auth.signInAnonymously().catch((e) => showMsg("로그인 실패: " + e.message, true));
      return;
    }
    uid = user.uid;
    renderAuth(user);
    listen();
  });

  function renderAuth(user) {
    if (user.isAnonymous) {
      $("authInfo").textContent = "익명으로 사용 중 (Google로 연결하면 다른 기기에서도 이어서 볼 수 있어요)";
      $("googleBtn").style.display = "";
      $("logoutBtn").style.display = "none";
    } else {
      $("authInfo").textContent = "로그인됨: " + (user.email || "Google 계정");
      $("googleBtn").style.display = "none";
      $("logoutBtn").style.display = "";
    }
  }

  // Google 로그인
  //  - 익명 상태면 "연결(link)": uid가 그대로라서 기존 할 일이 그대로 따라옵니다.
  //  - 그 Google 계정이 이미 다른 uid에 연결돼 있으면, 그 계정으로 전환합니다.
  //    이 경우 익명 상태에서 만든 할 일은 옮겨지지 않습니다.
  $("googleBtn").onclick = () => {
    const current = auth.currentUser;
    const action =
      current && current.isAnonymous
        ? current.linkWithPopup(googleProvider)
        : auth.signInWithPopup(googleProvider);

    action
      .then(() => {
        renderAuth(auth.currentUser);
        showMsg("Google 로그인 완료");
      })
      .catch((e) => {
        if (e.code === "auth/credential-already-in-use" && e.credential) {
          return auth.signInWithCredential(e.credential).then(() =>
            showMsg("이미 연결된 Google 계정으로 전환했습니다. 익명 때 만든 할 일은 보이지 않습니다.")
          );
        }
        if (e.code === "auth/popup-closed-by-user") {
          return showMsg("로그인 창이 닫혔습니다.", true);
        }
        showMsg("Google 로그인 실패: " + e.message, true);
      });
  };

  // 로그아웃하면 자동으로 새 익명 계정이 만들어집니다 (그래서 목록이 비어 보임)
  $("logoutBtn").onclick = () => auth.signOut();

  // ── 실시간 조회: 내 할 일만, 최신순 ──
  // 주의: where(ownerId) + orderBy(createdAt) 조합은 "복합 색인"이 필요합니다.
  // 처음 실행하면 콘솔 오류에 만들기 링크가 나옵니다. 그 링크로 색인을 만드세요.
  function listen() {
    if (unsubscribe) unsubscribe();
    unsubscribe = db
      .collection("todos")
      .where("ownerId", "==", uid)
      .orderBy("createdAt", "desc")
      .onSnapshot(
        (snap) => render(snap),
        (e) => {
          console.error(e);
          showMsg("목록 불러오기 실패: " + e.message, true);
        }
      );
  }

  // ── 화면 그리기 (textContent 사용: 입력값이 HTML로 실행되지 않습니다) ──
  function render(snap) {
    const list = $("list");
    list.textContent = "";
    if (snap.empty) {
      const p = document.createElement("p");
      p.textContent = "아직 할 일이 없습니다. 위에서 추가해 보세요.";
      list.appendChild(p);
      return;
    }
    snap.forEach((doc) => {
      const data = doc.data();
      const row = document.createElement("div");
      row.className = "row";

      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = data.done === true;
      check.onchange = () => {
        db.collection("todos")
          .doc(doc.id)
          .update({ done: check.checked })
          .catch((e) => showMsg("변경 실패: " + e.message, true));
      };

      const text = document.createElement("span");
      text.textContent = data.text;
      if (data.done) text.className = "done";

      const del = document.createElement("button");
      del.textContent = "삭제";
      del.className = "btn-gray";
      del.onclick = () => {
        db.collection("todos")
          .doc(doc.id)
          .delete()
          .catch((e) => showMsg("삭제 실패: " + e.message, true));
      };

      row.append(check, text, del);
      list.appendChild(row);
    });
  }

  // ── 추가 ──
  $("addForm").onsubmit = (e) => {
    e.preventDefault();
    const input = $("todoInput");
    const text = input.value.trim();
    if (!text || text.length > 100) {
      return showMsg("할 일은 1~100자로 입력해 주세요.", true);
    }
    if (!uid) return showMsg("로그인 중입니다. 잠시 후 다시 눌러 주세요.", true);

    db.collection("todos")
      .add({
        text: text,
        done: false,
        ownerId: uid,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      })
      .then(() => {
        input.value = "";
        showMsg("추가했습니다.");
      })
      .catch((e) => showMsg("추가 실패: " + e.message, true));
  };
})();
