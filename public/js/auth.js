/* Evolve Console account authentication and private cloud snapshot linking. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const status = $("auth-status");
  const gameStatus = $("game-settings-status");
  const say = message => { if(status) status.textContent = message; };
  const sayGame = message => { if(gameStatus) gameStatus.textContent = message; };
  const config = window.EVOLVE_FIREBASE_CONFIG;
  const required = ["auth-signin","auth-signup","auth-reset","auth-google"];
  if (!window.firebase || !config || !config.apiKey || config.apiKey.includes("PASTE_") || !config.appId || config.appId.includes("PASTE_")) {
    say("Firebase web app config is missing. Add the Web API key and App ID from Firebase Project settings → Your apps → Web app.");
    required.forEach(id=>$(id).disabled=true);
    return;
  }
  try {
    if (!firebase.apps.length) firebase.initializeApp(config);
  } catch(e) { say("Firebase initialization failed: "+e.message); return; }
  const auth = firebase.auth();
  const db = firebase.firestore();
  const google = new firebase.auth.GoogleAuthProvider();
  google.setCustomParameters({prompt:"select_account"});
  const authForm=$("auth-form"), signed=$("auth-signed-in"), settings=$("game-settings");
  const username=$("auth-username"), email=$("auth-email"), password=$("auth-password");
  const gameIdInput=$("game-id"), cloudToggle=$("cloud-sync");
  let activeGameId="", liveGameId="", cloudEnabled=false, lastCloudWrite=0, loadingSettings=false;
  function displayLiveGameId(id) {
    liveGameId=typeof id==="string" && /^EV-[A-F0-9]{32}$/.test(id) ? id : "";
    $("live-game-id-value").textContent=liveGameId || "Waiting for game…";
    $("live-game-id-status").textContent=liveGameId
      ? (activeGameId && activeGameId!==liveGameId ? "Detected ID differs from the account-linked ID. Cloud snapshots are paused until they match." : "ID received from the running game.")
      : "Launch this console from your game’s [Analytics] menu to receive its ID.";
  }
  window.updateEvolveLiveGameId=displayLiveGameId;
  const profileRef=()=>db.collection("users").doc(auth.currentUser.uid);
  const snapshotRef=()=>profileRef().collection("game").doc("current");
  function validateEmail() {
    const value=email.value.trim();
    if(!value || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error("Enter a valid email address.");
    return value;
  }
  function validatePassword() {
    if(password.value.length<6) throw new Error("Password must be at least 6 characters.");
    return password.value;
  }
  async function run(action) {
    try { await action(); }
    catch(e) { say(e.message || "Authentication failed."); }
  }
  function makeGameId() {
    const bytes=new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return "EV-"+Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
  }
  function validGameId(value) { return /^EV-[A-F0-9]{32}$/.test(value); }
  async function loadCloudSnapshot(showMessage=true) {
    if(!auth.currentUser || !activeGameId || !cloudEnabled) {
      if(showMessage) sayGame("Add a Game ID and enable cloud snapshots first.");
      return false;
    }
    try {
      const doc=await snapshotRef().get();
      if(!doc.exists) {
        if(showMessage) sayGame("No cloud snapshot yet. Open the game with this console and keep live connection active.");
        return false;
      }
      const data=doc.data();
      if(data.gameId!==activeGameId || !data.state || typeof data.state!=="object") {
        if(showMessage) sayGame("Snapshot does not match the Game ID saved in settings.");
        return false;
      }
      const savedAt=data.updatedAt && data.updatedAt.toDate ? data.updatedAt.toDate() : new Date(data.sentAt || Date.now());
      if(typeof window.importCloudSnapshot==="function") {
        const imported=window.importCloudSnapshot(data.state,savedAt,activeGameId);
        if(showMessage) sayGame(imported ? "Imported the latest cloud snapshot." : "Live game is already connected; keeping live data instead of the cloud snapshot.");
        return imported;
      }
      if(showMessage) sayGame("Cloud snapshot found, but the analytics renderer is not ready.");
      return false;
    } catch(e) {
      if(showMessage) sayGame("Could not read cloud snapshot: "+(e.message || "Firestore error"));
      return false;
    }
  }
  async function saveSettings() {
    if(!auth.currentUser) throw new Error("Sign in before saving Game ID settings.");
    const id=gameIdInput.value.trim().toUpperCase();
    if(!validGameId(id)) throw new Error("Generate a Game ID or enter one in EV- followed by 32 hexadecimal characters.");
    const enabled=cloudToggle.checked;
    await profileRef().set({
      gameId:id,
      cloudSync:enabled,
      updatedAt:firebase.firestore.FieldValue.serverTimestamp()
    },{merge:true});
    activeGameId=id;
    cloudEnabled=enabled;
    sayGame("Settings saved for this account. "+(enabled?"Cloud snapshots are enabled.":"Cloud snapshots are off."));
    if(enabled) await loadCloudSnapshot(false);
  }
  $("game-id-use-live").addEventListener("click",()=>{ if(!liveGameId){sayGame("No game ID detected yet. Open this console from the game's [Analytics] menu.");return;} gameIdInput.value=liveGameId; sayGame("Detected game ID copied into account settings. Save settings to link it."); });
  $("game-id-generate").addEventListener("click",()=>{ gameIdInput.value=makeGameId(); sayGame("New ID generated. Use the detected game's ID if you want to link this account to that game."); });
  $("game-settings-save").addEventListener("click",()=>run(saveSettings));
  $("cloud-load").addEventListener("click",()=>run(()=>loadCloudSnapshot(true)));
  $("auth-signup").addEventListener("click",()=>run(async()=>{
    const name=username.value.trim();
    if(name.length<2 || name.length>32) throw new Error("Choose a username between 2 and 32 characters.");
    const credential=await auth.createUserWithEmailAndPassword(validateEmail(),validatePassword());
    await credential.user.updateProfile({displayName:name});
    await credential.user.sendEmailVerification();
    say("Account created. Check your email to verify your address.");
  }));
  $("auth-signin").addEventListener("click",()=>run(async()=>{
    await auth.signInWithEmailAndPassword(validateEmail(),password.value);
    say("Signed in successfully.");
  }));
  $("auth-reset").addEventListener("click",()=>run(async()=>{
    await auth.sendPasswordResetEmail(validateEmail());
    say("Password reset email sent. Check your inbox and spam folder.");
  }));
  $("auth-google").addEventListener("click",()=>run(async()=>{
    await auth.signInWithPopup(google);
    say("Signed in with Google.");
  }));
  $("auth-signout").addEventListener("click",()=>run(()=>auth.signOut()));
  async function loadAccountSettings(user) {
    loadingSettings=true;
    settings.hidden=false;
    try {
      const doc=await profileRef().get();
      const data=doc.exists?doc.data():{};
      activeGameId=typeof data.gameId==="string"?data.gameId:"";
      cloudEnabled=data.cloudSync===true;
      gameIdInput.value=activeGameId;
      cloudToggle.checked=cloudEnabled;
      if(cloudEnabled && activeGameId) await loadCloudSnapshot(false);
      sayGame(activeGameId ? "Game ID loaded from your account." : "Generate a Game ID, then save settings.");
    } catch(e) {
      sayGame("Could not load account settings: "+(e.message || "Firestore error"));
    } finally { loadingSettings=false; }
  }
  cloudToggle.addEventListener("change",()=>{ if(!loadingSettings) sayGame("Cloud sync setting changed. Select Save settings to apply it."); });
  auth.onAuthStateChanged(user=>{
    authForm.hidden=!!user; signed.hidden=!user; settings.hidden=!user;
    if(user) {
      $("auth-user-label").textContent="Signed in as "+(user.displayName || user.email || "Google account");
      $("auth-description").textContent="Account authenticated. Your Game ID and optional cloud snapshot settings are stored under your private account.";
      say(user.emailVerified ? "Signed in · email verified." : "Signed in · email verification pending.");
      loadAccountSettings(user);
    } else {
      activeGameId=""; cloudEnabled=false;
      gameIdInput.value=""; cloudToggle.checked=false;
      $("auth-description").textContent="Create an account or sign in. Password reset emails are available. Google sign-in requires enabling the Google provider in Firebase.";
      say("Signed out.");
      sayGame("Sign in to configure your Game ID.");
    }
  });
  window.EvolveCloudSync={
    async saveLiveState(state,sentAt,gameId) {
      if(!auth.currentUser || !cloudEnabled || !activeGameId || !state || typeof state!=="object") return;
      if(!gameId || gameId!==activeGameId) {
        sayGame(gameId ? "Cloud snapshot paused: detected game ID does not match the ID linked to this account." : "Cloud snapshot paused: waiting for the game ID.");
        return;
      }
      const now=Date.now();
      if(now-lastCloudWrite<30000) return;
      let serialized;
      try { serialized=JSON.stringify(state); } catch(e) { sayGame("Cloud snapshot skipped: game state could not be serialized."); return; }
      if(!serialized || serialized.length>700000) {
        sayGame("Cloud snapshot skipped: this save is too large for a safe single Firestore document.");
        return;
      }
      lastCloudWrite=now;
      try {
        await snapshotRef().set({
          gameId:activeGameId,
          state:JSON.parse(serialized),
          sentAt:sentAt || now,
          updatedAt:firebase.firestore.FieldValue.serverTimestamp()
        });
        sayGame("Cloud snapshot saved · latest live state is linked to "+activeGameId+".");
      } catch(e) {
        sayGame("Cloud snapshot failed: "+(e.message || "Firestore error"));
      }
    }
  };
})();