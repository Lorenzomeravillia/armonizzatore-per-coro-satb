/* Veste grafica: sul telefono titolo del brano, Editor e menu File stanno in una sola riga,
   così la partitura comincia più in alto. Sposta elementi esistenti (con i loro ascoltatori), non ne rifà la logica. */
(function () {
  var doc = document.getElementById('store'), dt = doc && doc.querySelector('.dtitle'), acts = doc && doc.querySelector('.acts');
  if (!doc || !dt || !acts) return;
  var mark = document.createElement('span');
  mark.className = 'mark'; mark.setAttribute('aria-hidden', 'true');
  mark.innerHTML = '<b>S</b><b>C</b><b>T</b><b>B</b>';
  doc.insertBefore(mark, dt);
  var tools = document.createElement('span'); tools.className = 'dtools';
  var ed = document.getElementById('openEd2');
  var file = document.createElement('button');
  file.type = 'button'; file.className = 'btn small filebtn'; file.id = 'fileBtn';
  file.setAttribute('aria-expanded', 'false'); file.setAttribute('aria-controls', 'fileActs');
  file.textContent = 'File';
  acts.id = 'fileActs';
  if (ed) tools.appendChild(ed);
  tools.appendChild(file);
  doc.insertBefore(tools, acts);
  file.addEventListener('click', function () {
    var on = !doc.classList.contains('fileopen');
    doc.classList.toggle('fileopen', on); file.setAttribute('aria-expanded', on ? 'true' : 'false');
  });
  acts.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('button')) { doc.classList.remove('fileopen'); file.setAttribute('aria-expanded', 'false'); }
  });
})();
