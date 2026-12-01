/* Evolve Console account authentication (Firebase Auth). */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const status = $("auth-status");
  const say = message => { if(status) status.textContent = message; };
  const config = window.EVOLVE_FIREBASE_CONFIG;
  if (!window.firebase || !config || !config.apiKey || config.apiKey.includes("PASTE_") || !config.appId || config.appId.includes("PASTE_")) {
    say("Firebase web app config is missing. Add your Web API key and App ID in js/firebase-config.js (Project settings → Your apps).");
    ["auth-signin","auth-signup","auth-reset","auth-google"].forEach(id=>$(id).disabled=true);
    return;
  }
  try {
    if (!firebase.apps.length) firebase.initializeApp(config);
  } catch(e) { say("Firebase initialization failed: "+e.message); return; }
  const auth = firebase.auth();
  const google = new firebase.auth.GoogleAuthProvider();
  google.setCustomParameters({prompt:"select_account"});
  const authForm=$("auth-form"), signed=$("auth-signed-in");
  const username=$("auth-username"), email=$("auth-email"), password=$("auth-password");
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
  auth.onAuthStateChanged(user=>{
    authForm.hidden=!!user; signed.hidden=!user;
    if(user) {
      $("auth-user-label").textContent="Signed in as "+(user.displayName || user.email || "Google account");
      $("auth-description").textContent="Account authenticated. Cloud save synchronization will be connected after the Firestore database and access rules are configured.";
      say(user.emailVerified ? "Signed in · email verified." : "Signed in · email verification pending.");
    } else {
      $("auth-description").textContent="Create an account or sign in. Password reset emails are available. Google sign-in requires enabling the Google provider in Firebase.";
    }
  });
})();
