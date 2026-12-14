function flagOf(cc) {
  if (cc === 'UK') cc = 'GB';
  if (cc === 'TW') cc = 'CN';
  if (!cc || cc.length !== 2) return '';
  const base = 0x1F1E6;
  return String.fromCodePoint(base + cc.charCodeAt(0) - 65) +
         String.fromCodePoint(base + cc.charCodeAt(1) - 65);
}

var obj = null;
if ($response.statusCode != 200) {
  $done(null);
} else {
  try { obj = JSON.parse($response.body); } catch (e) {}
  if (obj) {
    var flag = flagOf(obj.countryCode);
    var title = (flag ? flag + ' ' : '') + obj.country;
    var subtitle = obj.regionName + ' ' + obj.city + ' ' + obj.query;
    var description = '\nIP: ' + obj.query +
      '\n运营商: ' + (obj.as || obj.isp || '-') +
      '\n\n';
    $done({title: title, subtitle: subtitle, ip: obj.query, description: description});
  } else {
    $done(null);
  }
}
