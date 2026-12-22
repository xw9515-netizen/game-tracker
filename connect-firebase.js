// Copy the firebaseConfig block from Firebase, then run: node connect-firebase.js
// It reads the copied text, saves only the settings the site needs, and prints none of them.
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const text = execFileSync('pbpaste', { encoding: 'utf8' }), found = {};
for (const k of ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId']) { const m = text.match(new RegExp(`["']?\\b${k}["']?\\s*:\\s*["']([\\w.:-]+)["']`)); if (m) found[k] = m[1]; }
const missing = ['apiKey', 'authDomain', 'projectId', 'appId'].filter((k) => !found[k]);
if (missing.length) { console.log('That does not look like the Firebase block. Copy the whole firebaseConfig { ... } part, then run this again.'); process.exit(1); }
fs.writeFileSync(path.join(__dirname, 'public', 'firebase-config.js'), '// Settings of the Firebase web app, for Google sign-in. These are public by design: firestore.rules protects people\'s data.\nexport default ' + JSON.stringify(found, null, 2) + ';\n');
console.log('Saved. Google sign-in is connected.');
