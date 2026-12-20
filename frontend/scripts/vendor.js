/**
 * Copies the third-party browser assets from node_modules into frontend/vendor
 * so that the demo works fully offline (no CDN dependency during a review).
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const vendor = path.join(root, 'vendor');

function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  console.log('copied', path.relative(root, to));
}

fs.mkdirSync(vendor, { recursive: true });

// Bootstrap 5
copy(
  path.join(root, 'node_modules/bootstrap/dist/css/bootstrap.min.css'),
  path.join(vendor, 'bootstrap/bootstrap.min.css')
);
copy(
  path.join(root, 'node_modules/bootstrap/dist/js/bootstrap.bundle.min.js'),
  path.join(vendor, 'bootstrap/bootstrap.bundle.min.js')
);

// Bootstrap Icons (CSS references ./fonts/*)
copy(
  path.join(root, 'node_modules/bootstrap-icons/font/bootstrap-icons.min.css'),
  path.join(vendor, 'bootstrap-icons/bootstrap-icons.min.css')
);
const iconFonts = path.join(root, 'node_modules/bootstrap-icons/font/fonts');
for (const file of fs.readdirSync(iconFonts)) {
  copy(path.join(iconFonts, file), path.join(vendor, 'bootstrap-icons/fonts', file));
}

// html5-qrcode scanner (UMD build exposes window.Html5Qrcode)
copy(
  path.join(root, 'node_modules/html5-qrcode/html5-qrcode.min.js'),
  path.join(vendor, 'html5-qrcode/html5-qrcode.min.js')
);

console.log('\nVendor assets ready.');
