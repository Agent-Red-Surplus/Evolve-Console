/* Evolve Console account authentication and one-key cloud save linking. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const status = $("auth-status"), gameStatus = $("game-settings-status");
  const say = message => { if(status) status.textContent=message; };
  const sayGame = message => { if(gameStatus) gameStatus.textContent=message; };
  const config = window.EVOLVE_FIREBASE_CONFIG;
  const required=["auth-signin","auth-signup","auth-reset","auth-google"];
  if(!window.firebase || !config || !config.apiKey || config.apiKey.includes("PASTE_") || !config.appId || config.appId.includes("PASTE_")){
    say("Firebase Web app config is missing. Add the Web API key and App ID in the console repository Actions secrets.");
    required.forEach(id=>$(id).disabled=true); return;
  }
  try { if(!firebase.apps.length) firebase.initializeApp(config); }
  catch(e){ say("Firebase initialization failed: "+e.message); return; }
  const auth=firebase.auth(), db=firebase.firestore(), rtdb=typeof firebase.database==="function"?firebase.database():null, google=new firebase.auth.GoogleAuthProvider();
  google.setCustomParameters({prompt:"select_account"});
  const authForm=$("auth-form"), signed=$("auth-signed-in"), settings=$("game-settings");
  const username=$("auth-username"), email=$("auth-email"), password=$("auth-password");
  let activeGameKey="", loadingAccount=false, snapshotUnsubscribe=null, realtimeUnsubscribe=null, firestoreFallbackAttempted=false, realtimeAvailable=!!rtdb;
  const profileRef=()=>db.collection("users").doc(auth.currentUser.uid);
  const linkRef=key=>db.collection("gameLinks").doc(key);
  const validKey=value=>/^EVK-[A-F0-9]{64}$/.test(value||"");
  // Always try the decoder packaged with this Console first. It is same-origin
  // and does not depend on the separate game deployment being available.
  let decoderLoadPromise=null;
  function ensureDecoder(){
    if(window.LZString&&typeof window.LZString.decompressFromBase64==="function")return Promise.resolve();
    if(decoderLoadPromise)return decoderLoadPromise;
    const localDecoder=new URL("./js/lz-string.min.js",document.baseURI).href;
    const githubGame="https://agent-red-surplus.github.io/Evolve-modded/lib/lz-string.min.js";
    const firebaseGame="https://evolve-modded-d6d9e.web.app/lib/lz-string.min.js";
    const candidates=[localDecoder,...((location.hostname==="github.io"||location.hostname.endsWith(".github.io"))?[githubGame,firebaseGame]:[firebaseGame,githubGame])];
    decoderLoadPromise=(async()=>{
      for(const src of candidates){
        try{
          await new Promise((resolve,reject)=>{
            const script=document.createElement("script");
            script.src=src+(src.includes("?")?"&":"?")+"v=20261202-decoderretry2";
            script.onload=()=>window.LZString&&typeof window.LZString.decompressFromBase64==="function"?resolve():reject(new Error("Script loaded, but LZString was not exposed."));
            script.onerror=()=>reject(new Error("Could not load decoder script: "+src));
            document.head.appendChild(script);
          });
          return;
        }catch(e){console.warn("Cloud save decoder fallback:",e.message);}
      }
      decoderLoadPromise=null;
      throw new Error("LZ-String decoder failed on the Console and both game hosts. Refresh the page; if it repeats, check whether the browser blocks these sites.");
    })();
    return decoderLoadPromise;
  }
  function makeKey(){
    const bytes=new Uint8Array(32); crypto.getRandomValues(bytes);
    return "EVK-"+Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
  }
  async function run(action){ try{await action();}catch(e){say(e.message||"Request failed.");sayGame(e.message||"Request failed.");} }
  async function ensureOneGameKey(){
    const userRef=profileRef();
    const key=await db.runTransaction(async tx=>{
      const userDoc=await tx.get(userRef), data=userDoc.exists?userDoc.data():{};
      if(validKey(data.gameKey)){
        const gameRef=linkRef(data.gameKey), gameDoc=await tx.get(gameRef);
        if(!gameDoc.exists) tx.set(gameRef,{ownerUid:auth.currentUser.uid,gameKey:data.gameKey,state:"",sentAt:0,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
        return data.gameKey;
      }
      const newKey=makeKey(), gameRef=linkRef(newKey);
      tx.set(userRef,{gameId:firebase.firestore.FieldValue.delete(),cloudSync:firebase.firestore.FieldValue.delete(),gameKey:newKey,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});
      tx.set(gameRef,{ownerUid:auth.currentUser.uid,gameKey:newKey,state:"",sentAt:0,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
      return newKey;
    });
    if(rtdb){
      try{
        const ref=rtdb.ref("gameLinks/"+key);
        const result=await ref.transaction(current=>{
          if(current===null)return {ownerUid:auth.currentUser.uid,gameKey:key,state:"",sentAt:0};
          if(current.ownerUid!==auth.currentUser.uid||current.gameKey!==key)return;
          return current;
        });
        if(!result.committed)throw new Error("Realtime cloud key ownership check failed.");
      }catch(e){
        realtimeAvailable=false;
        sayGame("Fast cloud channel unavailable; keeping your existing Firestore cloud save active. "+(e.message||""));
      }
    }
    return key;
  }
  async function loadLatestSnapshot(showStatus=true){
    if(!auth.currentUser||!activeGameKey) return false;
    try{
      const doc=await linkRef(activeGameKey).get();
      if(!doc.exists){if(showStatus)sayGame("Your game key is linked, but the game has not uploaded a snapshot yet.");return false;}
      const data=doc.data();
      if(data.ownerUid!==auth.currentUser.uid||data.gameKey!==activeGameKey){if(showStatus)sayGame("Cloud key ownership check failed.");return false;}
      if(typeof data.state!=="string"||!data.state){if(showStatus)sayGame("Waiting for the game on your computer to send its first cloud snapshot.");return false;}
      await ensureDecoder();
      const decoded=LZString.decompressFromBase64(data.state);
      if(!decoded) throw new Error("The cloud save could not be decompressed.");
      const state=JSON.parse(decoded);
      const savedAt=data.updatedAt&&data.updatedAt.toDate?data.updatedAt.toDate():new Date(data.sentAt||Date.now());
      const imported=typeof window.importCloudSnapshot==="function"&&window.importCloudSnapshot(state,savedAt,activeGameKey);
      if(showStatus)sayGame(imported?"Latest cloud save loaded automatically.":"Live game data is already newer; showing the live state.");
      return !!imported;
    }catch(e){if(showStatus)sayGame("Could not load cloud save: "+(e.message||"Firestore error"));return false;}
  }
  function startSnapshotListener(){
    if(snapshotUnsubscribe){snapshotUnsubscribe();snapshotUnsubscribe=null;}
    if(realtimeUnsubscribe&&rtdb){rtdb.ref("gameLinks/"+activeGameKey).off("value",realtimeUnsubscribe);realtimeUnsubscribe=null;}
    if(!activeGameKey||!auth.currentUser)return;
    firestoreFallbackAttempted=false;
    if(!realtimeAvailable){
      snapshotUnsubscribe=linkRef(activeGameKey).onSnapshot(async doc=>{
        try{
          if(!doc.exists)return;
          const data=doc.data();
          if(data.ownerUid!==auth.currentUser.uid||data.gameKey!==activeGameKey||typeof data.state!=="string"||!data.state)return;
          await ensureDecoder();
          const decoded=LZString.decompressFromBase64(data.state);
          if(!decoded)throw new Error("The cloud save could not be decompressed.");
          const imported=window.importCloudSnapshot(JSON.parse(decoded),data.updatedAt&&data.updatedAt.toDate?data.updatedAt.toDate():new Date(data.sentAt||Date.now()),activeGameKey);
          sayGame(imported?"Latest Firestore backup loaded.":"Showing the newer game state.");
        }catch(e){sayGame("Cloud backup could not be decoded: "+(e.message||e));}
      },error=>sayGame("Cloud snapshot listener failed: "+(error.message||error)));
      return;
    }
    const ref=rtdb.ref("gameLinks/"+activeGameKey);
    const onValue=async snapshot=>{
      try{
        const data=snapshot.val();
        if(!data||data.ownerUid!==auth.currentUser.uid||data.gameKey!==activeGameKey){
          sayGame("Waiting for a verified Realtime Database snapshot from your game.");
          return;
        }
        if(typeof data.state!=="string"||!data.state){
          if(!firestoreFallbackAttempted){
            firestoreFallbackAttempted=true;
            const oldDoc=await linkRef(activeGameKey).get();
            if(oldDoc.exists){
              const old=oldDoc.data();
              if(old.ownerUid===auth.currentUser.uid&&old.gameKey===activeGameKey&&typeof old.state==="string"&&old.state){
                await ensureDecoder();
                const decoded=LZString.decompressFromBase64(old.state);
                if(decoded){
                  const imported=window.importCloudSnapshot(JSON.parse(decoded),old.updatedAt&&old.updatedAt.toDate?old.updatedAt.toDate():new Date(old.sentAt||Date.now()),activeGameKey);
                  sayGame(imported?"Existing Firestore save loaded; waiting for fast cloud updates.":"Showing the newer game state; waiting for fast cloud updates.");
                  return;
                }
              }
            }
          }
          sayGame("Your cloud key is linked. Waiting for the first Realtime Database snapshot.");
          return;
        }
        await ensureDecoder();
        const decoded=LZString.decompressFromBase64(data.state);
        if(!decoded)throw new Error("The Realtime Database snapshot could not be decompressed.");
        const imported=window.importCloudSnapshot(JSON.parse(decoded),new Date(data.sentAt||Date.now()),activeGameKey);
        sayGame(imported?"Latest near-real-time cloud snapshot loaded.":"Showing the newer game state; cloud snapshot is current.");
      }catch(e){sayGame("Realtime cloud snapshot could not be decoded: "+(e.message||e));}
    };
    realtimeUnsubscribe=onValue;
    ref.on("value",onValue,error=>{
      sayGame("Fast cloud channel unavailable; switching back to the existing Firestore cloud save. "+(error.message||error));
      realtimeAvailable=false;
      ref.off("value",onValue);
      realtimeUnsubscribe=null;
      startSnapshotListener();
    });
  }
  async function loadAccount(user){
    loadingAccount=true; settings.hidden=false;
    try{
      activeGameKey=await ensureOneGameKey();
      $("game-key-value").textContent=activeGameKey;
      $("game-key-copy").disabled=false;
      $("game-key-recover").disabled=false;
      sayGame("One permanent cloud key is saved to your account. Loading the latest snapshot…");
      // Firestore's onSnapshot immediately supplies the current document and then
      // future changes. Avoid a separate get() followed by the same initial event.
      startSnapshotListener();
    }catch(e){
      activeGameKey="";
      $("game-key-value").textContent="Could not load key";
      $("game-key-copy").disabled=true;
      $("game-key-recover").disabled=false;
      sayGame("Could not create/load your account's cloud key. Firestore rules may need deployment: "+(e.message||"Firestore error"));
    }finally{loadingAccount=false;}
  }
  $("game-key-recover").addEventListener("click",()=>run(async()=>{
    if(!auth.currentUser)throw new Error("Sign in to recover your account cloud key.");
    activeGameKey=await ensureOneGameKey();
    $("game-key-value").textContent=activeGameKey;
    $("game-key-copy").disabled=false;
    $("game-key-recover").disabled=false;
    sayGame("Recovered the same permanent cloud key from your account. No new key was generated.");
    startSnapshotListener();
  }));
  $("game-key-copy").addEventListener("click",()=>run(async()=>{
    if(!validKey(activeGameKey))throw new Error("Your account cloud key is not ready.");
    await navigator.clipboard.writeText(activeGameKey);
    sayGame("Cloud key copied. In your game, click [Attach Cloud Key] and paste it.");
  }));
  $("auth-signup").addEventListener("click",()=>run(async()=>{
    const name=username.value.trim();
    if(name.length<2||name.length>32)throw new Error("Choose a username between 2 and 32 characters.");
    const credential=await auth.createUserWithEmailAndPassword(email.value.trim(),password.value);
    await credential.user.updateProfile({displayName:name});
    await credential.user.sendEmailVerification();
    say("Account created. Check your email to verify your address.");
  }));
  $("auth-signin").addEventListener("click",()=>run(async()=>{
    await auth.signInWithEmailAndPassword(email.value.trim(),password.value);say("Signed in successfully.");
  }));
  $("auth-reset").addEventListener("click",()=>run(async()=>{
    const value=email.value.trim();if(!value)throw new Error("Enter your account email first.");
    await auth.sendPasswordResetEmail(value);say("Password reset email sent. Check your inbox and spam folder.");
  }));
  $("auth-google").addEventListener("click",()=>run(async()=>{await auth.signInWithPopup(google);say("Signed in with Google.");}));
  $("auth-signout").addEventListener("click",()=>run(async()=>{
    // Force a full page reload after Firebase clears the session. This resets
    // account UI, listeners, and any cached signed-in state in the current tab.
    await auth.signOut();
    window.location.reload();
  }));
  auth.onAuthStateChanged(user=>{
    authForm.hidden=!!user;signed.hidden=!user;settings.hidden=!user;
    if(user){
      $("auth-user-label").textContent="Signed in as "+(user.displayName||user.email||"Google account");
      $("auth-description").textContent="Your account stores one permanent cloud key and automatically loads the latest game snapshot.";
      say(user.emailVerified?"Signed in · email verified.":"Signed in · email verification pending.");
      loadAccount(user);
    }else{
      if(snapshotUnsubscribe){snapshotUnsubscribe();snapshotUnsubscribe=null;}
      if(realtimeUnsubscribe&&rtdb&&activeGameKey){rtdb.ref("gameLinks/"+activeGameKey).off("value",realtimeUnsubscribe);realtimeUnsubscribe=null;}
      activeGameKey="";
      $("game-key-value").textContent="Sign in to create your one cloud key";
      $("game-key-copy").disabled=true;
      $("game-key-recover").disabled=true;
      say("Signed out.");sayGame("Sign in to view your account cloud key.");
    }
  });
})();
