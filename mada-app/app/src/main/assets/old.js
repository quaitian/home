// نسخ WebView القديمة لا تفهم بقية الملفات. هذا الملف وحده بصياغة ES5.
window.onload = function () {
  if (window.app) return;
  var p = document.createElement('p');
  p.style.cssText = 'margin:0;padding:80px 24px;font:500 18px/1.8 sans-serif;color:#1d1220';
  p.textContent = 'يحتاج «مضى» إلى نسخة أحدث من Android System WebView. حدّثها من متجر Play ثم افتح التطبيق من جديد.';
  document.body.appendChild(p);
};
