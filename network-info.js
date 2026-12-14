const NAME = 'network-info'

function httpGet(opt) {
  const o = { ...opt }
  if (o.params) {
    const qs = Object.entries(o.params).filter(([, v]) => v != null && v !== '')
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')
    if (qs) o.url += (o.url.includes('?') ? '&' : '?') + qs
    delete o.params
  }
  return $task.fetch(o).then(r => ({ status: r.statusCode, body: r.body, headers: r.headers }))
}
function msg(title, subt, desc) { $notify(title, subt, desc); console.log(title, subt, desc) }
function log(...a) { console.log(a.join(' ')) }
function logErr(e) { console.log('❗️' + NAME + ', 错误!', e?.message || e) }
function done(result) { $done(result) }

let arg = {}
if (typeof $argument !== 'undefined') {
  for (const item of $argument.split('&')) {
    const i = item.indexOf('=')
    if (i > 0) {
      try { arg[item.slice(0, i)] = decodeURIComponent(item.slice(i + 1)) } catch (e) { arg[item.slice(0, i)] = item.slice(i + 1) }
    }
  }
}
if (typeof $environment !== 'undefined' && $environment?.executor === 'event-network') arg.TYPE = 'EVENT'
if (!isInteraction() && !isRequest()) arg.TYPE = 'EVENT'
if (isRequest()) arg = { ...arg, ...parseQueryString($request.url) }

const keyc = 'pin', keyd = 'gan'
const HEDGE_MS = 700

let result = {}, proxy_policy = '', title = '', content = ''

!(async () => {
  let SSID = '', LAN = '', LAN_IPv4 = '', LAN_IPv6 = ''
  if (typeof $network !== 'undefined') {
    const v4 = $network?.v4?.primaryAddress, v6 = $network?.v6?.primaryAddress
    if (arg.SSID == 1) SSID = $network?.wifi?.ssid || ''
    if (v4 && arg.LAN == 1) LAN_IPv4 = v4
    if (v6 && arg.LAN == 1 && arg.IPv6 == 1) LAN_IPv6 = v6
  }
  LAN = (LAN_IPv4 || LAN_IPv6) ? ['LAN:', LAN_IPv4, maskIP(LAN_IPv6)].filter(Boolean).join(' ') + '\n\n' : ''
  SSID = SSID ? `SSID: ${SSID}\n\n` : ''

  const isIPv6Enable = arg.IPv6 == 1
  const entranceChain = (async () => {
    const { IP, POLICY } = await getEntranceInfo()
    if (!IP) return { POLICY, ENTRANCE_IP: '', info: null }
    const { IP: resolved } = await resolveDomain(IP)
    const ENTRANCE_IP = (resolved || IP).trim()
    const info = await Promise.all([getDirectInfo(ENTRANCE_IP), getProxyInfo(ENTRANCE_IP)])
    return { POLICY, ENTRANCE_IP, info }
  })()

  const directInfoP = getDirectRequestInfo()
  const proxyInfoP = getProxyInfo()
  const qualityP = proxyInfoP.then(p => getQuality(p?.PROXY_IP)).catch(() => '')
  const cnASNP = directInfoP.then(d => d?.CN_INFO?.includes('ASN:') ? '' : getASN(d?.CN_IP)).catch(() => '')
  const [directInfo, proxyInfo, directV6, proxyV6, entrance] = await Promise.all([
    directInfoP,
    proxyInfoP,
    isIPv6Enable ? getDirectInfoIPv6() : Promise.resolve({}),
    isIPv6Enable ? getProxyInfoIPv6() : Promise.resolve({}),
    entranceChain,
  ])
  let { CN_IP = '', CN_INFO = '', CN_POLICY = '' } = directInfo || {}
  let { PROXY_IP = '', PROXY_INFO = '' } = proxyInfo || {}
  let PROXY_POLICY = entrance.POLICY || ''
  let ENTRANCE_IP = entrance.ENTRANCE_IP || ''
  let CN_IPv6 = directV6?.CN_IPv6 || ''
  let PROXY_IPv6 = proxyV6?.PROXY_IPv6 || ''


  let ENTRANCE = ''
  if (ENTRANCE_IP && ENTRANCE_IP !== PROXY_IP && entrance.info) {
    const [{ CN_INFO: E1 = '', isCN = false } = {}, { PROXY_INFO: E2 = '', PROXY_ASN = '' } = {}] = entrance.info
    const entranceASN = PROXY_ASN || (E1 && isCN ? await getASN(ENTRANCE_IP) : '')
    if (E1 && isCN) ENTRANCE = `入口 IP: ${maskIP(ENTRANCE_IP) || '-'}\n${maskAddr(insertASN(E1, entranceASN))}`
    if (E2) {
      const e2 = insertASN(E2, entranceASN)
      ENTRANCE = ENTRANCE
        ? `${ENTRANCE.replace(/^(.*?):/gim, '$11:')}\n${maskAddr(e2.replace(/^(.*?):/gim, '$12:'))}`
        : `入口 IP: ${maskIP(ENTRANCE_IP) || '-'}\n${maskAddr(e2)}`
    }
  }
  CN_INFO = insertASN(CN_INFO, await cnASNP)
  ENTRANCE = ENTRANCE ? `${ENTRANCE}\n\n` : ''

  CN_IPv6 = (CN_IPv6 && isIPv6(CN_IPv6) && isIPv6Enable) ? `\n${maskIP(CN_IPv6)}` : ''
  PROXY_IPv6 = (PROXY_IPv6 && isIPv6(PROXY_IPv6) && isIPv6Enable) ? `\n${maskIP(PROXY_IPv6)}` : ''
  CN_INFO = CN_INFO ? `\n${CN_INFO}` : ''
  const policy_prefix = '节点: '
  PROXY_POLICY = PROXY_POLICY === 'DIRECT' ? `${policy_prefix}直连` : (PROXY_POLICY ? `${policy_prefix}${maskAddr(PROXY_POLICY) || '-'}` : '')
  proxy_policy = PROXY_POLICY
  PROXY_INFO = PROXY_INFO ? `\n${PROXY_INFO}` : ''
  title = PROXY_POLICY || '网络信息 📶'
  const QUALITY = await qualityP
  content = `${SSID}${LAN}${CN_POLICY}本地 IP: ${maskIP(CN_IP) || '-'}${CN_IPv6}${maskAddr(CN_INFO)}\n\n${ENTRANCE}落地 IP: ${maskIP(PROXY_IP) || '-'}${PROXY_IPv6}${maskAddr(PROXY_INFO)}${QUALITY}`
  if (!isInteraction()) content += `\n执行时间: ${new Date().toTimeString().split(' ')[0]}`

  {
    if (arg.TYPE === 'EVENT') {
      await notify(
        `🇨🇳 ${maskIP(CN_IP) || '-'} ✈️ ${maskIP(PROXY_IP) || '-'}`.replace(/\s+/g, ' ').trim(),
        `${maskAddr(CN_INFO.replace(/(位置|运营商).*?:/g, '').replace(/\n/g, ' '))}`.replace(/\s+/g, ' ').trim(),
        `${maskAddr(PROXY_INFO.replace(/(位置|运营商).*?:/g, '').replace(/\n/g, ' '))}${CN_IPv6 ? `\n🌐 ${CN_IPv6.replace(/\n+/g, '')}` : ''}${PROXY_IPv6 ? `\n🌐 ${PROXY_IPv6.replace(/\n+/g, '')}` : ''}${SSID ? `\n${SSID}` : '\n'}${LAN}`.replace(/\s+/g, ' ').trim()
      )
    } else await notify('网络信息 📶', title, content)
  }
})()
  .catch(async e => {
    logErr(e)
    title = '⚠️'
    content = `${e?.message || e?.error || e}`
    await notify('网络信息 📶', title, content)
  })
  .finally(() => {
    if (isRequest()) {
      result = { response: { status: 200, body: JSON.stringify({ title, content }, null, 2),
        headers: { 'Content-Type': 'application/json; charset=UTF-8', 'Access-Control-Allow-Origin': '*' } } }
    } else result = { title, content, ...arg }
    if (isInteraction()) {
      const html = `<div style="font-family: -apple-system; font-size: large">${escapeHtml(`\n${content}`).replace(/^(本地 IP|入口 IP\d?|落地 IP):\s*(.*)$/gim, '<span style="color: #0a84ff; font-weight: bold">▌$1:</span> <span style="font-weight: bold">$2</span>')
        .replace(/^(位置|运营商|组织|SSID|LAN|策略|节点|代理策略|执行时间)(\d?):/gim, '<span style="color: #64d2ff; font-weight: bold">$1$2:</span>')
        .replace(/^▌(IP 属性|风险评分)$/gim, '<span style="color: #0a84ff; font-weight: bold">▌$1</span>')
        .replace(/^(IPinfo|IP2Location|ip-api) ([^\n]*)$/gim, (m, name, val) => {
          const color = /^(家宽|住宅|政府|教育|手机|银行|军队|图书馆|组织)/.test(val) ? '#00a67d' : /^(CDN|代理|机房|搜索引擎|保留)/i.test(val) ? '#ff3b30' : /^商业/.test(val) ? '#ff9500' : ''
          return `<span style="color: #64d2ff; font-weight: bold">${name}</span> ${color ? `<span style="color: ${color}; font-weight: 600">${val}</span>` : val}`
        })
        .replace(/^● (IPPure|IP2Location|Scamalytics) ([^\n]*?)(低风险|中风险|高风险|极高风险)$/gim, (m, name, mid, label) => {
          const color = label === '低风险' ? '#00a67d' : label === '中风险' ? '#ff9500' : label === '高风险' ? '#ff3b30' : '#8e0000'
          return `<span style="color: ${color}">●</span> <span style="color: #64d2ff; font-weight: bold">${name}</span> <span style="color: ${color}; font-weight: 600">${mid}${label}</span>`
        })
        .replace(/\n/g, '<br/>')}</div>`
      done({ title: proxy_policy ? proxy_policy.replace(/^节点:\s*/, '') : '网络信息 📶', htmlMessage: html })
    } else done(result)
  })

const delay = ms => new Promise(r => setTimeout(r, ms))
async function getQuality(ip) {
  if (!ip || !isIPv4(ip)) return ''
  const p = encodeURIComponent(ip)
  const direct = { opts: { policy: 'DIRECT' }, timeout: 2 }
  const retry = async (fn, n = 2) => {
    for (let i = 0; i < n; i++) {
      const r = await fn().catch(() => null)
      if (r) return r
    }
    return null
  }
  const backend = db => retry(async () => {
    const r = await http({ url: `https://ipinfo.check.place/${p}?db=${db}`, headers: UA_MAC, timeout: 2 })
    const b = parseBody(r)
    return b && Object.keys(b).length ? b : null
  })
  const ip2FallbackP = http({ ...direct, url: `https://www.ip2location.io/${p}`, headers: UA_MAC }).then(r => {
    const html = r.body || ''
    const usage = html.match(/Usage\s*Type<\/label>\s*<p[^>]*>\s*\(([A-Z]+(?:\/[A-Z]+)*)\)/i)
    const fraud = html.match(/Fraud\s*Score<\/label>\s*<p[^>]*>\s*(\d+(?:\.\d+)?)/i)
    return (usage || fraud) ? { usage_type: usage?.[1]?.toUpperCase(), fraud_score: fraud ? Number(fraud[1]) : undefined } : null
  }).catch(() => null)
  const scamFallbackP = http({ ...getNodeOpt(), url: `https://scamalytics.com/ip/${p}`, headers: UA_MAC, timeout: 2 }).then(r => {
    const m = (r.body || '').match(/Fraud\s*Score\b[\s\S]*?(\d{1,3})/i)
    return m ? { scamalytics: { scamalytics_score: Number(m[1]) } } : null
  }).catch(() => null)
  const [ipinfo, ip2raw, ippure, scamRaw, ipApiCom] = await Promise.all([
    retry(() => http({ ...getNodeOpt(), url: `https://ipinfo.io/widget/demo/${p}`, headers: UA_MAC, timeout: 2 }).then(r => parseBody(r)?.data || null)),
    backend('ip2location'),
    http({ ...getNodeOpt(), url: 'https://my.ippure.com/v1/info', headers: UA_MAC, timeout: 2 }).then(parseBody).catch(() => null),
    backend('scamalytics'),
    http({ ...direct, url: `http://ip-api.com/json/${p}?fields=status,proxy,hosting,mobile`, headers: UA_MAC }).then(parseBody).catch(() => null),
  ])
  let ip2 = ip2raw
  if (!ip2?.usage_type && ip2?.fraud_score === undefined) ip2 = await Promise.race([ip2FallbackP, delay(1500).then(() => null)])
  let scam = scamRaw
  if (scam?.scamalytics?.scamalytics_score === undefined && scam?.scamalytics_score === undefined) scam = await Promise.race([scamFallbackP, delay(1500).then(() => null)])
  const typeMap = { ISP: '家宽', RES: '住宅', RESIDENTIAL: '住宅', COM: '商业', BUSINESS: '商业', COMMERCIAL: '商业', DCH: '机房', HOSTING: '机房', MOB: '手机', MOBILE: '手机', CDN: 'CDN', EDU: '教育', GOV: '政府', ORG: '组织', BANKING: '银行', MIL: '军队', LIB: '图书馆', RSV: '保留', SES: '搜索引擎' }
  const fmtType = t => {
    if (!t) return ''
    const clean = String(t).trim()
    const zh = typeMap[clean.split('/')[0].trim().toUpperCase()] || clean
    return zh.toLowerCase() === clean.toLowerCase() ? zh : `${zh}(${clean})`
  }
  const ipApiType = ipApiCom?.status === 'success'
    ? (ipApiCom.hosting ? '机房(hosting)' : ipApiCom.mobile ? '手机(mobile)' : ipApiCom.proxy ? '代理(proxy)' : '家宽(isp)')
    : ''
  const types = [
    ['IPinfo', ipinfo?.asn?.type],
    ['IP2Location', ip2?.usage_type],
    ['ip-api', ipApiType],
  ].filter(([, t]) => t).sort((a, b) => a[0].length - b[0].length).map(([n, t]) => n === 'ip-api' ? `${n} ${t}` : `${n} ${fmtType(t)}`)
  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : null }
  const risk = (name, score, table) => {
    if (score === null || score === undefined) return ''
    const hit = table.find(([min]) => score >= min)
    return hit ? `● ${name} ${score} · ${hit[1]}` : ''
  }
  const risks = [
    ['IPPure', ippure?.ip === ip ? risk('IPPure', num(ippure.fraudScore), [[80, '极高风险'], [70, '高风险'], [40, '中风险'], [0, '低风险']]) : ''],
    ['IP2Location', risk('IP2Location', num(ip2?.fraud_score), [[66, '高风险'], [33, '中风险'], [0, '低风险']])],
    ['Scamalytics', risk('Scamalytics', num(scam?.scamalytics?.scamalytics_score ?? scam?.scamalytics_score), [[90, '极高风险'], [60, '高风险'], [20, '中风险'], [0, '低风险']])],
  ].filter(([, line]) => line).sort((a, b) => a[0].length - b[0].length).map(([, line]) => line)
  let out = ''
  if (types.length) out += `\n\n▌IP 属性\n${types.join('\n')}`
  if (risks.length) out += `\n\n▌风险评分\n${risks.join('\n')}`
  return out
}

function hedge(primary, backups, valid) {
  return new Promise(resolve => {
    const fns = [primary, ...backups]
    const timers = []
    let done = false, launched = 0, finished = 0
    const launchNext = () => {
      if (done || launched >= fns.length) return
      const fn = fns[launched++]
      const timer = setTimeout(launchNext, HEDGE_MS)
      timers.push(timer)
      Promise.resolve().then(fn).then(r => {
        finished++
        if (done) return
        if (valid(r)) { done = true; timers.forEach(clearTimeout); resolve(r) }
        else if (finished === fns.length) { done = true; timers.forEach(clearTimeout); resolve(r || {}) }
        else if (launched === finished) { clearTimeout(timer); launchNext() }
      }).catch(() => {
        finished++
        if (done) return
        if (finished === fns.length) { done = true; timers.forEach(clearTimeout); resolve({}) }
        else if (launched === finished) { clearTimeout(timer); launchNext() }
      })
    }
    launchNext()
  })
}

async function getEntranceInfo() {
  let IP = '', POLICY = ''
  try {
    if (isInteraction()) {
      const nodeName = $environment.params
      const { ret, error } = await $configuration.sendMessage({ action: 'get_server_description', content: nodeName })
      if (error) throw new Error(error)
      IP = Object.values(ret)[0].match(/.+?\s*?=\s*?(.+?):\d+\s*?,.+/)?.[1] || ''
      POLICY = nodeName
    }
  } catch (e) { logErr(`获取入口信息错误: ${e.message || e}`) }
  return { IP, POLICY }
}

async function getDirectRequestInfo() {
  const { CN_IP, CN_INFO } = await getDirectInfo()
  return { CN_IP, CN_INFO, CN_POLICY: '' }
}

const asnCache = {}
function getASN(ip) {
  if (!ip) return Promise.resolve('')
  if (!asnCache[ip]) asnCache[ip] = (async () => {
    try {
      const body = parseBody(await http({ url: `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=as`, headers: UA_MAC }))
      return body?.as || ''
    } catch (e) { return '' }
  })()
  return asnCache[ip]
}
function insertASN(info, asn) {
  if (!asn) return info
  if (!info) return `运营商: ${asn}`
  if (info.includes(asn.split(' ')[0])) return info
  return info.replace(/运营商:\s*(?:-\s*)?/, `运营商: ${asn} `)
}

const UA_MAC = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' }
function parseBody(res) { try { return typeof res.body === 'string' ? JSON.parse(res.body || '{}') : res.body } catch (e) { return {} } }
function fmtInfo(flag, country, region, city, isp, org, asn) {
  if (!country && !region && !city && !isp && !asn) return ''
  return [
    (country || region || city) ? ['位置:', flag, (country || '').replace(/\s*中国\s*/, ''), region, city].filter(Boolean).join(' ') : undefined,
    ['运营商:', asn, isp].filter(Boolean).join(' ') === '运营商:' ? '运营商: -' : ['运营商:', asn, isp].filter(Boolean).join(' '),
    arg.ORG == 1 ? ['组织:', org || '-'].join(' ') : undefined,
  ].filter(Boolean).join('\n')
}

async function getDirectInfo(ip) {
  const main = async () => {
    const body = parseBody(await http({ url: `https://rmb.${keyc}${keyd}.com.cn/itam/mas/linden/ip/request`, params: { ip }, headers: UA_MAC }))
    const cc = body?.data?.countryIsoCode
    return { CN_IP: ip || body?.data?.ip || '', isCN: cc === 'CN',
      CN_INFO: simplifyAddr(fmtInfo(getflag(cc), body?.data?.country, body?.data?.region, body?.data?.city, body?.data?.isp, body?.data?.org)) }
  }
  if (ip) { try { return await main() } catch (e) { return { CN_IP: ip, CN_INFO: '', isCN: false } } }
  const ipip = async () => {
    const body = parseBody(await http({ url: 'https://myip.ipip.net/json', headers: UA_MAC }))
    const loc = body?.data?.location || []
    return { CN_IP: body?.data?.ip || '', isCN: loc[0] === '中国',
      CN_INFO: simplifyAddr(fmtInfo(getflag(loc[0] === '中国' ? 'CN' : ''), loc[0], loc[1], loc[2], loc[4])) }
  }
  const bili = async () => {
    const body = parseBody(await http({ url: 'https://api.bilibili.com/x/web-interface/zone', headers: UA_MAC }))
    const d = body?.data || {}
    return { CN_IP: d.addr || '', isCN: d.country === '中国',
      CN_INFO: simplifyAddr(fmtInfo(getflag(d.country === '中国' ? 'CN' : ''), d.country, d.province, d.city, d.isp)) }
  }
  return hedge(main, [ipip, bili], r => r && r.CN_IP)
}

async function getProxyInfo(ip) {
  const main = async () => {
    const p = ip ? `/${encodeURIComponent(ip)}` : ''
    const body = parseBody(await http({ ...(ip ? {} : getNodeOpt()), url: `http://ip-api.com/json${p}?lang=zh-CN`,
      headers: { 'User-Agent': 'Mozilla/5.0 (iPhone CPU iPhone OS 13_2_3 like Mac OS X)' } }))
    return { PROXY_IP: ip || body?.query || '', PROXY_ASN: body?.as || '',
      PROXY_INFO: simplifyAddr(fmtInfo(getflag(body?.countryCode), body?.country, body?.regionName?.split(/\s+or\s+/)[0], body?.city, body?.isp || body?.org || body?.as, body?.org, body?.as)) }
  }
  if (ip) { try { return await main() } catch (e) { return { PROXY_IP: ip, PROXY_INFO: '' } } }
  const ipsb = async () => {
    const body = parseBody(await http({ ...getNodeOpt(), url: 'https://api-ipv4.ip.sb/geoip', headers: UA_MAC }))
    return { PROXY_IP: body?.ip || '',
      PROXY_INFO: simplifyAddr(fmtInfo(getflag(body?.country_code), body?.country, body?.region, body?.city, body?.isp || body?.organization, body?.organization, body?.asn ? `AS${body.asn}` : '')) }
  }
  return hedge(main, [ipsb], r => r && r.PROXY_IP)
}

async function getDirectInfoIPv6() {
  const a = async () => ({ CN_IPv6: ((await http({ url: 'https://ipv6.ddnspod.com', headers: UA_MAC }))?.body || '').trim() })
  const b = async () => ({ CN_IPv6: ((await http({ url: 'https://api6.ipify.org', headers: UA_MAC }))?.body || '').trim() })
  return hedge(a, [b], r => r && isIPv6(r.CN_IPv6))
}

async function getProxyInfoIPv6(ip) {
  const a = async () => ({ PROXY_IPv6: ((await http({ ...(ip ? {} : getNodeOpt()), url: 'https://api-ipv6.ip.sb/ip', headers: UA_MAC }))?.body || '').trim() })
  const b = async () => ({ PROXY_IPv6: ((await http({ ...(ip ? {} : getNodeOpt()), url: 'https://api6.ipify.org', headers: UA_MAC }))?.body || '').trim() })
  return hedge(a, [b], r => r && isIPv6(r.PROXY_IPv6))
}

async function http(opt = {}) {
  const timeoutMs = parseFloat(opt.timeout || arg.TIMEOUT || 2.5) * 1000
  let timer = null
  try {
    return await Promise.race([
      httpGet(opt),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('HTTP TIMEOUT')), timeoutMs) }),
    ])
  } catch (err) {
    logErr(`HTTP请求超时或失败: ${opt.url}`)
    return { body: '' }
  } finally { if (timer) clearTimeout(timer) }
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
function simplifyAddr(addr) {
  if (!addr) return ''
  return addr.split(/\n/).map(i => Array.from(new Set(i.split(/\s+/))).join(' ')).join('\n')
}
function maskAddr(addr) {
  if (!addr || arg.MASK != 1) return addr
  const parts = addr.split(' ')
  return parts.length >= 3
    ? [parts[0], '*', parts[parts.length - 1]].join(' ')
    : addr.substring(0, Math.floor(addr.length / 3)) + '*'.repeat(Math.floor(addr.length / 3)) + addr.substring(2 * Math.floor(addr.length / 3))
}
function maskIP(ip) {
  if (!ip || arg.MASK != 1) return ip
  return ip.includes('.') ? [...ip.split('.').slice(0, 2), '*', '*'].join('.')
    : [...ip.split(':').slice(0, 4), '*', '*', '*', '*'].join(':')
}
function getflag(e) {
  if (!e || arg.FLAG == 0) return ''
  e = e.toUpperCase()
  if (e === 'UK') e = 'GB'
  if (e === 'TW') e = 'CN'
  try { return String.fromCodePoint(...e.toUpperCase().split('').map(c => 127397 + c.charCodeAt(0))) } catch (err) { return '' }
}
function parseQueryString(url) {
  if (!url || !url.includes('?')) return {}
  const out = {}
  for (const pair of url.split('?')[1].split('&')) {
    const i = pair.indexOf('=')
    if (i < 0) continue
    try { out[decodeURIComponent(pair.slice(0, i))] = decodeURIComponent(pair.slice(i + 1)) } catch (e) {}
  }
  return out
}

async function resolveDomain(domain) {
  domain = (domain || '').trim()
  if (isIPv4(domain)) return { IP: domain }
  if (isIPv6(domain)) return { IP: domain }
  try {
    const resp = await http({ url: `http://223.6.6.6/resolve?name=${domain}&type=A&short=1` })
    const answers = JSON.parse(resp.body || '[]')
    if (answers.length) return { IP: answers[answers.length - 1] }
  } catch (e) {}
  try {
    const resp = await http({ url: `http://223.6.6.6/resolve?name=${domain}&type=AAAA&short=1` })
    const answers = JSON.parse(resp.body || '[]')
    return { IP: answers[answers.length - 1] }
  } catch (e) { return { IP: '' } }
}

const IPV4_REGEX = /^((25[0-5]|(2[0-4]|1\d|[1-9]|)\d)(\.(?!$)|$)){4}$/
const IPV6_REGEX = /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))$/
function isIPv4(ip) { return IPV4_REGEX.test(ip) }
function isIPv6(ip) { return IPV6_REGEX.test(ip) }

function isRequest() { return typeof $request !== 'undefined' }
function isInteraction() { return typeof $environment !== 'undefined' && $environment?.executor === 'event-interaction' }
function getNodeOpt() { return isInteraction() ? { opts: { policy: $environment.params } } : {} }
async function notify(title, subt, desc, opts) {
  if (arg.TYPE === 'EVENT' || arg.notify == 1) msg(title, subt, desc, opts)
  else log('ℹ️', title, subt, desc)
}
