(function () {
  var link = document.getElementById('ggp-bug-link');
  if (!link) return;

  var ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  var browser = '';
  var m;
  if ((m = ua.match(/Edg\/(\d+)/))) browser = 'Edge ' + m[1];
  else if ((m = ua.match(/OPR\/(\d+)/))) browser = 'Opera ' + m[1];
  else if ((m = ua.match(/(?:Chrome|CriOS)\/(\d+)/))) browser = 'Chrome ' + m[1];
  else if ((m = ua.match(/(?:Firefox|FxiOS)\/(\d+)/))) browser = 'Firefox ' + m[1];
  else if ((m = ua.match(/Version\/(\d+).*Safari\//))) browser = 'Safari ' + m[1];

  var os = '';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(ua)) os = 'Linux';

  var parts = [];
  if (browser && os) parts.push(browser + ' on ' + os);
  else if (browser) parts.push(browser);
  else if (os) parts.push(os);

  if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerHeight > 0) {
    parts.push(Math.round(window.innerWidth) + '×' + Math.round(window.innerHeight));
  }

  var params = new URLSearchParams();
  params.set('template', 'bug_report.yml');
  if (typeof window !== 'undefined' && window.location && window.location.href) {
    params.set('page_url', String(window.location.href).slice(0, 500));
  }
  if (parts.length > 0) {
    params.set('environment', parts.join(' · '));
  }
  link.href = 'https://github.com/ggp-org/ggp-website/issues/new?' + params.toString();
})();
