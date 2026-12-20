/* Guida: alla prima apertura chiede se mostrarla; poi si riapre dal tasto Guida (sul telefono nel menu File).
   Quattro capitoli, prima l'essenziale poi i dettagli. La risposta alla domanda resta nel dispositivo. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var KEY = 'satb-guida', benv = $('dlgBenv'), dlg = $('dlgGuida');
  if (!benv || !dlg) return;
  var N = 4, cur = 0;
  function show(i, focusTab) {
    cur = Math.max(0, Math.min(N - 1, i));
    for (var k = 0; k < N; k++) {
      var on = k === cur, t = $('gt' + k);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      $('gp' + k).hidden = !on;
    }
    if (focusTab) $('gt' + cur).focus();
    var dots = dlg.querySelectorAll('.gdots i');
    for (var d = 0; d < dots.length; d++) dots[d].className = d === cur ? 'on' : '';
    $('guidaPrev').disabled = cur === 0;
    $('guidaNext').textContent = cur === N - 1 ? 'Comincia' : 'Avanti';
    $('guidaBody').scrollTop = 0;
  }
  function seen() { try { localStorage.setItem(KEY, '1'); } catch (e) { /* niente memoria */ } }
  function open(i) {
    if (benv.open) benv.close();
    seen(); show(i || 0);
    if (!dlg.open) dlg.showModal();
  }
  for (var k = 0; k < N; k++) (function (k) { $('gt' + k).addEventListener('click', function () { show(k); }); })(k);
  dlg.querySelector('.gtabs').addEventListener('keydown', function (e) {
    var m = { ArrowRight: 1, ArrowLeft: -1, Home: -99, End: 99 }[e.key];
    if (!m) return;
    e.preventDefault(); show(cur + m, true);
  });
  $('guidaPrev').addEventListener('click', function () { show(cur - 1); });
  $('guidaNext').addEventListener('click', function () { if (cur === N - 1) dlg.close(); else show(cur + 1); });
  $('guidaClose').addEventListener('click', function () { dlg.close(); });
  $('guidaBtn').addEventListener('click', function () { open(0); });
  if ($('startGuida')) $('startGuida').addEventListener('click', function () { open(0); });
  $('benvSi').addEventListener('click', function () { open(0); });
  $('benvNo').addEventListener('click', function () { seen(); benv.close(); });
  benv.addEventListener('cancel', seen);
  // la domanda solo alla prima apertura; le prove automatiche non la vedono, a meno di ?guida nell'indirizzo
  var first = false;
  try { first = !localStorage.getItem(KEY); } catch (e) { first = false; }
  var forced = /[?&]guida\b/.test(location.search);
  if (forced || (first && !navigator.webdriver)) setTimeout(function () { if (!document.querySelector('dialog[open]')) benv.showModal(); }, 600);
})();
