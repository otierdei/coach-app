/* Reserve source: sends new Muse files from one Drive folder to Vital. The shortcut stays the main source and always wins.
   Setup: script properties ADRESSE (address from Vital, Einstellungen > Einrichtung) and ORDNER (folder id), then run einrichten() once. */
function einrichten() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('weiterleiten').timeBased().everyMinutes(30).create();
  weiterleiten();
}
function weiterleiten() {
  var p = PropertiesService.getScriptProperties(), seit = Number(p.getProperty('SEIT') || Date.now() - 7 * 864e5), neu = seit, liste = [];
  var it = DriveApp.getFolderById(p.getProperty('ORDNER')).getFiles();
  while (it.hasNext()) { var f = it.next(), t = f.getLastUpdated().getTime(); if (/^muse-.*\.json$/.test(f.getName()) && t > seit) liste.push([t, f]); }
  liste.sort(function (a, b) { return a[0] - b[0]; });
  for (var i = 0; i < liste.length; i++) {
    var r = UrlFetchApp.fetch(p.getProperty('ADRESSE'), { method: 'post', contentType: 'application/json', payload: liste[i][1].getBlob().getDataAsString('UTF-8'), muteHttpExceptions: true }), c = r.getResponseCode();
    if (c !== 200 && c !== 400) break; // 400 = unreadable file, skip it; anything else: try again next time
    neu = liste[i][0];
  }
  p.setProperty('SEIT', String(neu));
}
