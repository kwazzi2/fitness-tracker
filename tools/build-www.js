// Сборка www/ из исходников приложения (для Capacitor/Android)
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const www = path.join(root, 'www');
const items = ['index.html', 'manifest.webmanifest', 'css', 'js', 'vendor', 'fonts', 'icons'];

fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www, { recursive: true });

const copy = (src, dest) => {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const f of fs.readdirSync(src)) copy(path.join(src, f), path.join(dest, f));
  } else fs.copyFileSync(src, dest);
};
for (const it of items) copy(path.join(root, it), path.join(www, it));
console.log('www built:', fs.readdirSync(www).join(', '));
