const fs = require('fs');
const path = require('path');

const cssStyle = fs.readFileSync(path.join(__dirname, 'css', 'style.css'), 'utf8');
const cssForms = fs.readFileSync(path.join(__dirname, 'css', 'forms.css'), 'utf8');
const cssLanding = fs.readFileSync(path.join(__dirname, 'css', 'landing.css'), 'utf8');
const jsCalc = fs.readFileSync(path.join(__dirname, 'js', 'calculations.js'), 'utf8');
const jsData = fs.readFileSync(path.join(__dirname, 'js', 'forms-data.js'), 'utf8');
const jsStorage = fs.readFileSync(path.join(__dirname, 'js', 'storage.js'), 'utf8');
const jsSupabase = fs.readFileSync(path.join(__dirname, 'js', 'supabase-client.js'), 'utf8');
const jsAuth = fs.readFileSync(path.join(__dirname, 'js', 'auth.js'), 'utf8');
const jsTransactions = fs.readFileSync(path.join(__dirname, 'js', 'transactions.js'), 'utf8');
const jsApp = fs.readFileSync(path.join(__dirname, 'js', 'app.js'), 'utf8');

let html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

// Replace CSS
html = html.replace(
  '<link rel="stylesheet" href="css/style.css">\n  <link rel="stylesheet" href="css/forms.css">\n  <link rel="stylesheet" href="css/landing.css">',
  `<style>\n${cssStyle}\n\n${cssForms}\n\n${cssLanding}\n</style>`
);

// Replace JS
const bundle = `<script>\n${jsCalc}\n\n${jsData}\n\n${jsStorage}\n\n${jsSupabase}\n\n${jsAuth}\n\n${jsTransactions}\n\n${jsApp}\n</script>`;
html = html.replace(
  /<script src="js\/calculations\.js"><\/script>\s*<script src="js\/forms-data\.js"><\/script>\s*<script src="js\/storage\.js"><\/script>\s*<script src="js\/supabase-client\.js"><\/script>\s*<script src="js\/auth\.js"><\/script>\s*<script src="js\/transactions\.js"><\/script>\s*<script src="js\/app\.js"><\/script>/,
  bundle
);

fs.writeFileSync(path.join(__dirname, 'appscript', 'Page.html'), html, 'utf8');
console.log('Successfully created appscript/Page.html - size:', fs.statSync(path.join(__dirname, 'appscript', 'Page.html')).size);
