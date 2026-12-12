const fs = require('fs');

const fixtures = JSON.parse(fs.readFileSync('fixtures.json', 'utf8'));

// Squad database — the ONLY source for the six descriptive lineup columns.
const squad = JSON.parse(fs.readFileSync('players.json', 'utf8')).players;
const missingPlayers = new Set();
let printCount = 0;
let pitchCount = 0;
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, '').trim();
function playerByName(name){
  const n = norm(name);
  let hit = squad.find(p => norm(p.name) === n);
  if (hit) return hit;
  // surname fallback, e.g. "Emi Martinez" vs "Emiliano Martínez"
  const last = n.split(' ').slice(-1)[0];
  const cands = squad.filter(p => norm(p.name).split(' ').slice(-1)[0] === last);
  return cands.length === 1 ? cands[0] : null;
}

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

function slug(name){
  return name.toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');
}
function fileFor(fx){
  if (fx.slug) return `${fx.slug}.html`;          // cup ties carry an explicit slug
  const n = String(fx.gw).padStart(2,'0');
  return `gw${n}-${slug(fx.opponent)}.html`;
}
// Date-ordered list drives prev/next nav, so cup ties sit in the right place.
function ordered(){
  return [...fixtures].sort((a,b)=> a.date.localeCompare(b.date));
}
function isPL(fx){ return (fx.competition || 'Premier League') === 'Premier League'; }
function compLabel(fx){
  return isPL(fx) ? `${fx.roundLabel || 'Matchweek '+fx.gw} / 38` : `${fx.competition} &middot; ${fx.roundLabel}`;
}
function prettyDate(iso){
  const [y,m,d] = iso.split('-').map(Number);
  return `${MONTHS[m-1]} ${d}, ${y}`;
}
function prettyDateShort(iso){
  const [y,m,d] = iso.split('-').map(Number);
  return `${MONTHS[m-1].slice(0,3)} ${d}`;
}

function head(title, description){
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>${title}</title>
<meta name="description" content="${description}">
<meta property="og:type" content="article">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta name="theme-color" content="#0B1526">
<link rel="stylesheet" href="styles.css">
</head>
<body>
<div class="wrap">`;
}
const FOOT_CLOSE = `</div>
</body>
</html>
`;

function topnav(fx){
  const seq = ordered();
  const i = seq.findIndex(f => fileFor(f) === fileFor(fx));
  const next = i >= 0 && i < seq.length-1 ? seq[i+1] : null;
  return `<div class="topnav">
  <a href="index.html">&larr; Season schedule</a>
  <span class="crest">${compLabel(fx)}</span>
  ${next ? `<a href="${fileFor(next)}">Next: ${next.opponent} &rarr;</a>` : `<span></span>`}
</div>`;
}

function gamePage(fx){
  const vs = fx.homeAway === 'H' ? `Chelsea<span class="v">versus</span>${fx.opponent}` : `${fx.opponent}<span class="v">versus</span>Chelsea`;
  const where = fx.homeAway === 'H' ? `${fx.venue}, ${fx.venueCity}` : `${fx.venue}, ${fx.venueCity}`;
  const haWord = fx.homeAway === 'H' ? 'home' : 'away';
  const title = `${fx.homeAway==='H' ? 'Chelsea v '+fx.opponent : fx.opponent+' v Chelsea'} — ${isPL(fx) ? fx.roundLabel : fx.competition+' '+fx.roundLabel} Briefing`;
  const desc = `Chelsea ${haWord} to ${fx.opponent} on ${prettyDate(fx.date)}. Kickoff time, US broadcast and odds, updated as they're confirmed.`;

  const kickBlock = fx.kickoffCT !== 'TBD'
    ? `<div class="kick">
        <div class="big"><span>Kickoff — Central time</span><b>${fx.kickoffCT}</b></div>
        <div class="alt"><span>Local, UK</span><b>${fx.kickoffUK}</b></div>
      </div>`
    : `<div class="kick tbd">
        <div class="big"><span>Kickoff time</span><b>Not yet announced</b></div>
        <div class="alt"><span>Confirmed date</span><b>${prettyDateShort(fx.date)}</b></div>
      </div>`;

  const broadcastRow = fx.broadcastUS
    ? `<div class="info-row"><dt>Channel</dt><dd><b>${fx.broadcastUS}</b><span class="yes">confirmed</span></dd></div>`
    : `<div class="info-row"><dt>Channel</dt><dd class="pending">Not yet announced. The Premier League gives at least five to six weeks' notice of UK broadcast picks, and NBC Sports assigns the US channel (NBC, USA Network, or Peacock-exclusive) on a similar timetable — check back closer to matchday.</dd></div>`;

  const oddsSection = fx.oddsChe
    ? `<div class="odds">
        <div class="odd che"><div class="team">Chelsea</div><div class="price">${fx.oddsChe}</div></div>
        <div class="odd"><div class="team">Draw</div><div class="price">${fx.oddsDraw}</div></div>
        <div class="odd"><div class="team">${fx.opponent}</div><div class="price">${fx.oddsOpp}</div></div>
      </div>
      <div class="bar" role="img" aria-label="Fair win probability"><i class="b-che" style="width:${fx.fairChe}%"></i><i class="b-drw" style="width:${fx.fairDraw}%"></i><i class="b-ful" style="width:${fx.fairOpp}%"></i></div>
      <p class="bar-key">Fair probability, margin removed: <b>Chelsea ~${fx.fairChe}%</b> · Draw ~${fx.fairDraw}% · ${fx.opponent} ~${fx.fairOpp}%</p>`
    : `<div class="tbd-block"><b>Odds not yet posted.</b><br>Mainstream books generally open markets on a match one to two weeks out. Check back as matchday approaches.</div>`;

  
// Collapsed sourcing/verification log. Valuable audit trail, but it must not be
// the bottom half of the page — that is what the 21k-char notes blob became.
function researchBlock(fx){
  const t = (fx.researchLog || '').trim();
  if (!t) return '';
  let paras = t.split(/\n\s*\n/).filter(p => p.trim());
  // Legacy entries arrived as one run-on block. Chunk long ones on sentence
  // boundaries so the log is skimmable when opened.
  paras = paras.flatMap(p => {
    if (p.length <= 1400) return [p];
    const sents = p.split(/(?<=[.!?])\s+(?=[A-Z])/);
    const out = []; let buf = '';
    for (const sen of sents){
      if (buf && (buf + ' ' + sen).length > 1200){ out.push(buf); buf = sen; }
      else buf = buf ? buf + ' ' + sen : sen;
    }
    if (buf) out.push(buf);
    return out;
  });
  const md = x => String(x).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  return `<details class="reslog">
    <summary>Sourcing and verification log (${paras.length} ${paras.length === 1 ? 'entry' : 'entries'})</summary>
    ${paras.map(p => `<p>${md(p.trim())}</p>`).join('')}
  </details>`;
}

// Report sections render as headed blocks. A single blob is not an option.
  function reportBlocks(fx){
    const secs = [
      ['Team news',                 fx.reportTeamNews],
      ['What changed from the projection', fx.reportChanges],
      ['The tactical read',         fx.reportTactical],
      ['What to watch',             fx.reportWatch],
    ].filter(([,v]) => v && String(v).trim());

    if (secs.length){
      const md = t => String(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
      return secs.map(([h,body]) =>
        `<div class="report-sec"><h3>${h}</h3>${
          String(body).split(/\n\s*\n/).map(p=>`<p>${md(p.trim())}</p>`).join('')
        }</div>`).join('');
    }
    // Fallback: split legacy single-blob notes into paragraphs so it is never a wall.
    if (fx.lineupNote){
      const t = String(fx.lineupNote).trim();
      const paras = t.split(/\n\s*\n/).length > 1
        ? t.split(/\n\s*\n/)
        : t.split(/(?<=\.)\s+(?=[A-Z])/).reduce((acc,s,i)=>{
            const g = Math.floor(i/3); (acc[g] ||= []).push(s); return acc;
          },[]).map(g=>g.join(' '));
      return `<div class="report-sec">${paras.map(p=>`<p>${p.trim()}</p>`).join('')}</div>`;
    }
    return '';
  }
  function xiList(xi){
    const rows = xi.map(p => {
      const rec = playerByName(p.name);
      if (!rec) missingPlayers.add(p.name);
      const r = rec || {};
      const [statVal, statLabel] = String(r.stat || '').split('|');
      const dash = '&mdash;';
      return `      <tr>
        <td class="num">${r.number || '&ndash;'}<small>${p.pos || ''}</small></td>
        <td class="who"><b>${p.name}</b><span>${r.position || p.pos || ''}</span>${r.isNew ? '<span class="new">new signing</span>' : ''}</td>
        <td data-l="Country">${r.country || dash}</td>
        <td data-l="At Chelsea">${r.atChelsea || dash}</td>
        <td data-l="Previously">${r.previously || dash}</td>
        <td data-l="Playing style">${r.style || dash}</td>
        <td data-l="Key stats">${statVal ? `${statLabel ? `<span class="stat-season">${statLabel}</span>` : ''}${statVal}` : dash}</td>
      </tr>`;
    }).join('\n');

    return `<table>
    <thead>
      <tr>
        <th scope="col">No.</th>
        <th scope="col">Player / position</th>
        <th scope="col">From</th>
        <th scope="col">At Chelsea</th>
        <th scope="col">Previously</th>
        <th scope="col">Playing style</th>
        <th scope="col">Key stats</th>
      </tr>
    </thead>
    <tbody>
${rows}
    </tbody>
  </table>`;
  }

  let lineupSection;
  if (fx.lineupStatus === 'confirmed' && fx.lineupXI && fx.lineupXI.length){
    lineupSection = `<div class="lineup-head"><span class="badge-confirmed">Confirmed</span><span style="font-family:'Roboto Mono',monospace;font-size:12px;color:var(--muted)">Official starting XI${fx.lineupConfirmedAt ? ` &middot; replaced the projection at ${fx.lineupConfirmedAt}` : ''}</span></div>
      ${xiList(fx.lineupXI)}
      ${reportBlocks(fx)}
      ${fx.lineupSource ? `<p class="lineup-source">Source: ${fx.lineupSource}</p>` : ''}`;
  } else if (fx.lineupStatus === 'projected' && fx.lineupXI && fx.lineupXI.length){
    lineupSection = `<div class="lineup-head"><span class="badge-projected">Projected</span><span style="font-family:'Roboto Mono',monospace;font-size:12px;color:var(--muted)">Not yet officially confirmed</span></div>
      <div class="lineup-caveat">This is a projection built from team news and press-conference hints — not the official lineup. It will be replaced automatically with the confirmed XI once the club announces it, typically 60–75 minutes before kickoff.</div>
      ${xiList(fx.lineupXI)}
      ${reportBlocks(fx)}
      ${fx.lineupSource ? `<p class="lineup-source">Basis: ${fx.lineupSource}</p>` : ''}`;
  } else {
    lineupSection = `<div class="tbd-block"><b>Lineup not yet projected.</b><br>Team news, injuries and Xabi Alonso's selection pattern will come into focus in the days before kickoff — this section will be filled in as matchday nears, then replaced with the confirmed XI shortly before kickoff.</div>`;
  }

  const notes = fx.notes ? `<div class="verdict">${fx.notes}</div>` : '';

  return head(title, desc) + `
${topnav(fx)}
<header class="hero">
  <p class="eyebrow">${isPL(fx) ? `Premier League 2026/27 &middot; ${fx.roundLabel}` : `${fx.competition} 2026/27 &middot; ${fx.roundLabel}`}</p>
  <h1 class="fixture">${vs}</h1>
  <p class="subline">${where} · <strong>${prettyDate(fx.date)}${fx.day ? ' ('+fx.day+')' : ''}</strong> · Chelsea ${haWord}</p>
  ${kickBlock}
  <p class="stamp">${fx.lastUpdated ? `Last updated ${fx.lastUpdated}` : `Not yet updated &mdash; fixture only`}</p>
</header>

<section>
  <p class="kicker">Watching in the United States</p>
  <h2>Broadcast</h2>
  <dl class="info">
    ${broadcastRow}
    <div class="info-row"><dt>Streaming</dt><dd class="pending">Typically simulcast to Peacock only for NBC-branded games; USA Network games generally require a pay-TV login (YouTube TV, Hulu + Live TV, cable/satellite).</dd></div>
  </dl>
</section>

<section>
  <p class="kicker">The odds</p>
  <h2>Match odds</h2>
  ${oddsSection}
</section>

<section>
  <p class="kicker">${fx.lineupStatus === 'confirmed' ? 'The official XI' : 'The likely XI'}</p>
  <h2>${fx.lineupStatus === 'confirmed' ? 'Confirmed lineup' : 'Projected lineup'}</h2>
  ${(fx.lineupXI && fx.lineupXI.length) ? `<p class="printlink"><a href="pdf/${(fx.gw===1?'gw01-fulham':fileFor(fx).replace(/\.html$/,''))}-print.pdf">Teamsheet PDF (8.5 &times; 11) &darr;</a> <a href="pdf/${(fx.gw===1?'gw01-fulham':fileFor(fx).replace(/\.html$/,''))}-pitch.pdf">Pitch map PDF (landscape, 2pp) &darr;</a></p>` : ''}
  ${lineupSection}
</section>

${notes ? `<section>${notes}</section>` : ''}
${researchBlock(fx) ? `<section>${researchBlock(fx)}</section>` : ''}

<footer>
  <b>${isPL(fx) ? `${fx.roundLabel} of 38.` : `${fx.competition} &mdash; ${fx.roundLabel}.`}</b> ${fx.lastUpdated ? `This page last updated <b>${fx.lastUpdated}</b>.` : `No updates to this page yet &mdash; nothing beyond the fixture itself has been confirmed.`} ${isPL(fx) ? `Fixture per the Premier League's official 2026/27 release; subject to change for broadcast selection or cup involvement.` : `Cup fixture; subject to change for broadcast selection.`} Updated automatically as new information is confirmed.
</footer>
` + FOOT_CLOSE;
}

// ---------------- Homepage ----------------
function homePage(){
  let rows = '';
  let lastMonthKey = '';
  const todayISO = new Date().toISOString().slice(0,10);
  for (const fx of ordered()){
    const [y,m] = fx.date.split('-').map(Number);
    const monthKey = `${MONTHS[m-1]} ${y}`;
    if (monthKey !== lastMonthKey){
      rows += `<div class="month-head">${monthKey}</div>`;
      lastMonthKey = monthKey;
    }
    const href = fx.gw === 1 ? 'gw01-fulham.html' : fileFor(fx);
    const haBadge = fx.homeAway === 'H' ? '<span class="ha h">H</span>' : '<span class="ha a">A</span>';
    const timeStr = fx.kickoffCT !== 'TBD' ? fx.kickoffCT + ' CT' : 'time TBD';
    const marker = isPL(fx) ? String(fx.gw) : '<span class="cupmark">CUP</span>';
    const compTag = isPL(fx) ? '' : ` &middot; <span class="comptag">${fx.competition}, ${fx.roundLabel}</span>`;
    rows += `<a class="gamerow${isPL(fx) ? '' : ' cup'}" href="${href}">
      <div class="gwno">${marker}</div>
      <div class="mid"><b>${haBadge}${fx.opponent}</b><span>${prettyDateShort(fx.date)}, ${y} · ${fx.venue}${compTag}</span></div>
      <div class="side">${timeStr}</div>
    </a>`;
  }

  // "Up next" = first fixture whose date is today or later.
  const next = ordered().find(f => f.date >= todayISO) || ordered()[ordered().length-1];
  const nextHref = next.gw === 1 ? 'gw01-fulham.html' : fileFor(next);
  const nextBlock = next ? `<a class="nextup" href="${nextHref}">
    <div class="tag">Up next &middot; ${isPL(next) ? next.roundLabel : next.competition+' '+next.roundLabel}</div>
    <div class="match">${next.homeAway==='H' ? 'Chelsea vs '+next.opponent : next.opponent+' vs Chelsea'}</div>
    <div class="meta">${prettyDate(next.date)} · ${next.venue}, ${next.venueCity} ${next.kickoffCT!=='TBD' ? '· '+next.kickoffCT+' CT' : ''}</div>
    <div class="cta">Open full briefing &rarr;</div>
  </a>` : '';

  return head('Chelsea 2026/27 — Full Season Briefing', 'Every Chelsea fixture for 2026/27 across the Premier League, Carabao Cup and FA Cup: kickoff times in Central time, US broadcast info, odds and projected lineups.') + `
<header class="season-hero">
  <p class="crest">Chelsea FC 2026/27</p>
  <h1>Chelsea<br>Season Briefing</h1>
  <p>Every competitive match — Premier League, Carabao Cup and FA Cup. Kickoff times in Central time, US broadcast info, odds and the projected lineup, filled in as each matchday approaches. Site last updated ${prettyDate(new Date().toISOString().slice(0,10))}; each match page shows its own last-updated date.</p>
  ${nextBlock}
</header>

<section style="margin-top:8px">
  <p class="kicker">The full schedule</p>
  <h2>${fixtures.length} fixtures</h2>
  <div class="legend"><span><span class="ha h">H</span> Home — Stamford Bridge</span><span><span class="ha a">A</span> Away</span><span><span class="cupmark">CUP</span> Cup tie</span></div>
  <div class="gamelist" style="margin-top:18px">
    ${rows}
  </div>
</section>

<footer>
  <b>Site last updated ${prettyDate(new Date().toISOString().slice(0,10))}.</b> This date reflects the last time any match page changed, not a daily rebuild &mdash; individual match pages carry their own last-updated dates. Source: Chelsea FC and Premier League official fixture announcements. Fixtures subject to change for broadcast selection, weather, or cup-competition rescheduling. This site updates automatically as new information (kickoff times, US broadcaster, odds, and projected lineups) is confirmed closer to each match.
</footer>
` + FOOT_CLOSE;
}

// ---------------- Write files ----------------
for (const fx of fixtures){
  if (fx.gw === 1) continue; // gw1 is hand-built separately (gw01-fulham.html)
  fs.writeFileSync(fileFor(fx), gamePage(fx));
}
const NOTES_CAP = 420, SOURCE_CAP = 240;
const tooLong = [];
for (const f of fixtures){
  const who = f.gw ? `GW${f.gw}` : `${f.competition} ${f.roundLabel}`;
  if ((f.notes || '').length > NOTES_CAP)
    tooLong.push(`${who} v ${f.opponent}: notes ${f.notes.length} chars (cap ${NOTES_CAP})`);
  if ((f.lineupSource || '').length > SOURCE_CAP)
    tooLong.push(`${who} v ${f.opponent}: lineupSource ${f.lineupSource.length} chars (cap ${SOURCE_CAP})`);
}
if (tooLong.length){
  console.error('\n*** BUILD FAILED — a field grew into a wall of text:');
  for (const l of tooLong) console.error('      ' + l);
  console.error('*** notes = short stable context only. lineupSource = one citation line.');
  console.error('*** Move the overflow into researchLog, which renders collapsed.\n');
  process.exit(1);
}

const blobOffenders = fixtures.filter(f => (f.lineupNote && String(f.lineupNote).trim())
                                        && (f.lineupXI && f.lineupXI.length));
if (blobOffenders.length){
  console.error('\n*** BUILD FAILED — deprecated lineupNote used instead of the four report fields:');
  for (const f of blobOffenders){
    const who = f.gw ? `GW${f.gw}` : `${f.competition} ${f.roundLabel}`;
    console.error(`      ${who} vs ${f.opponent}  (${String(f.lineupNote).length} chars)`);
  }
  console.error('*** Move that prose into reportTeamNews / reportChanges / reportTactical /');
  console.error('*** reportWatch and clear lineupNote. See the end of scripts/lineup-prompt.md.\n');
  process.exit(1);
}

fs.writeFileSync('index.html', homePage());
console.log('Generated', fixtures.length - 1, 'template pages + index.html');
// Duplicate squad numbers among CURRENT players (departed ones keep their old
// number so historical teamsheets still render correctly, and are skipped here).
{
  const byNum = {};
  for (const p of squad){
    if (p.departed) continue;
    const n = p.number;
    if (!n || n === 'TBC') continue;
    (byNum[n] = byNum[n] || []).push(p.name);
  }
  const clashes = Object.entries(byNum).filter(([, names]) => names.length > 1);
  if (clashes.length){
    console.log('\n*** WARNING: duplicate squad numbers in the current squad:');
    for (const [n, names] of clashes) console.log(`      #${n}: ${names.join(', ')}`);
    console.log('*** One of them has probably changed number or left. Fix players.json.\n');
  }
}

if (missingPlayers.size){
  console.log('\n*** WARNING: no players.json record for: ' + [...missingPlayers].join(', '));
  console.log('*** Those rows rendered with em dashes. Add them to players.json.\n');
}


// Print-only truncation: keeps the sheet to a single page.
function firstSentence(t, max){
  if (!t) return '';
  const s = String(t).trim();
  const m = s.match(/^(.*?[.!?])(\s|$)/);
  let out = m ? m[1] : s;
  if (out.length > max) out = out.slice(0, max - 1).replace(/[\s,;:]+\S*$/, '') + '\u2026';
  return out;
}
function clip(t, max){
  if (!t) return '';
  const s = String(t).trim();
  return s.length <= max ? s : s.slice(0, max - 1).replace(/[\s,;:]+\S*$/, '') + '\u2026';
}

// ---- Printable teamsheet: US Letter portrait, black on white. ----
function printPage(fx){
  const xi = fx.lineupXI || [];
  if (!xi.length) return null;

  const confirmed = fx.lineupStatus === 'confirmed';
  const vs = fx.homeAway === 'H'
    ? `Chelsea v ${fx.opponent}`
    : `${fx.opponent} v Chelsea`;
  const compLine = isPL(fx)
    ? `Premier League 2026/27 &middot; ${fx.roundLabel}`
    : `${fx.competition} 2026/27 &middot; ${fx.roundLabel}`;

  const dash = '&mdash;';
  // showPos=false for substitutes: we do not know what position they will play,
  // so the match-position column and the per-row pos label are omitted.
  const buildRows = (list, showPos) => list.map(p => {
    const r = playerByName(p.name) || {};
    const [statVal, statLabel] = String(r.stat || '').split('|');
    return `      <tr>
        <td class="p-no">${r.number && r.number !== 'TBC' ? r.number : '&ndash;'}${showPos ? `<small>${p.pos || ''}</small>` : ''}</td>
        <td class="p-name"><b>${p.name}</b><span>${showPos ? (r.position || p.pos || '') : (r.position || '')}</span></td>
        <td>${r.country || dash}</td>
        <td>${clip(r.atChelsea, 58) || dash}</td>
        <td>${clip(r.previously, 62) || dash}</td>
        <td>${firstSentence(r.style, 150) || dash}</td>
        <td class="p-ks">${statVal ? `${statLabel ? `<span class="lbl">${statLabel}</span>` : ''}${statVal}` : dash}</td>
      </tr>`;
  }).join('\n');

  const rows = buildRows(xi, true);
  const subs = fx.lineupSubs || [];
  const subRows = subs.length ? buildRows(subs, false) : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${vs} — printable teamsheet</title>
<link rel="stylesheet" href="print.css">
</head>
<body>
<div class="sheet">
  <div class="ph">
    <p class="comp">${compLine}</p>
    <h1>${vs}</h1>
    <p class="meta">${fx.venue}, ${fx.venueCity} &middot; ${prettyDate(fx.date)}${fx.day ? ' ('+fx.day+')' : ''} &middot; Kickoff ${fx.kickoffCT !== 'TBD' ? fx.kickoffCT + ' Central' : 'TBD'}${fx.kickoffUK && fx.kickoffUK !== 'TBD' ? ' / ' + fx.kickoffUK + ' UK' : ''}</p>
    <span class="status${confirmed ? '' : ' proj'}">${confirmed ? 'Official starting XI' : 'Projected XI — not confirmed'}</span>
  </div>

  <table>
    <colgroup>
      <col class="c-no"><col class="c-pl"><col class="c-fr"><col class="c-ch">
      <col class="c-pv"><col class="c-st"><col class="c-ks">
    </colgroup>
    <thead>
      <tr>
        <th>No.</th><th>Player / position</th><th>From</th><th>At Chelsea</th>
        <th>Previously</th><th>Playing style</th><th>Key stats</th>
      </tr>
    </thead>
    <tbody>
${rows}
    </tbody>
  </table>

  <p class="pfoot">${confirmed
      ? `Official starting XI${fx.lineupConfirmedAt ? `, confirmed ${fx.lineupConfirmedAt}` : ''}.`
      : `Projection only — the official XI is published 60&ndash;75 minutes before kickoff.`}
    ${fx.lastUpdated ? `Last updated ${fx.lastUpdated}.` : ''}
    chelsea-fc-2026-27.netlify.app</p>
</div>
${subRows ? `
<div class="sheet subs">
  <div class="ph">
    <p class="comp">${compLine}</p>
    <h1>${vs} &mdash; substitutes</h1>
    <p class="meta">${fx.venue}, ${fx.venueCity} &middot; ${prettyDate(fx.date)} &middot; Kickoff ${fx.kickoffCT !== 'TBD' ? fx.kickoffCT + ' Central' : 'TBD'}</p>
    <span class="status">Named bench &middot; ${subs.length} players</span>
  </div>

  <table>
    <colgroup>
      <col class="c-no"><col class="c-pl"><col class="c-fr"><col class="c-ch">
      <col class="c-pv"><col class="c-st"><col class="c-ks">
    </colgroup>
    <thead>
      <tr>
        <th>No.</th><th>Player</th><th>From</th><th>At Chelsea</th>
        <th>Previously</th><th>Playing style</th><th>Key stats</th>
      </tr>
    </thead>
    <tbody>
${subRows}
    </tbody>
  </table>

  <p class="pfoot">Bench as named on the official team sheet${fx.lineupConfirmedAt ? `, ${fx.lineupConfirmedAt}` : ''}. Match position is not shown &mdash; it depends on when and where they come on.
    chelsea-fc-2026-27.netlify.app</p>
</div>` : ''}

  <div class="noprint"><button onclick="window.print()">Print / Save as PDF</button></div>
</body>
</html>
`;
}

// ---- Emit printable teamsheets (must run after printPage is defined) ----
for (const fx of fixtures){
  const html = printPage(fx);
  if (!html) continue;
  const base = (fx.gw === 1) ? 'gw01-fulham' : fileFor(fx).replace(/\.html$/, '');
  fs.writeFileSync(base + '-print.html', html);
  printCount++;
}
console.log('Printable teamsheets:', printCount);

// ---- Landscape pitch map, two pages (GK left, then GK right) ----
const { layout: pitchLayout } = require('./pitch.js');

function pitchPage(fx){
  const xi = fx.lineupXI || [];
  if (!xi.length) return null;

  const spots = pitchLayout(xi);
  const vs = fx.homeAway === 'H' ? `Chelsea v ${fx.opponent}` : `${fx.opponent} v Chelsea`;
  const compLine = isPL(fx) ? `Premier League &middot; ${fx.roundLabel}`
                            : `${fx.competition} &middot; ${fx.roundLabel}`;
  const confirmed = fx.lineupStatus === 'confirmed';

  // mirror=false -> GK on the left; mirror=true -> GK on the right
  const page = (mirror) => {
    const markers = spots.map(s => {
      const left = mirror ? (100 - s.depth) : s.depth;
      const top  = mirror ? (100 - s.lane) : s.lane;
      const rec  = playerByName(s.name) || {};
      const num  = rec.number && rec.number !== 'TBC' ? rec.number : '&ndash;';
      return `      <div class="pl" style="left:${left}%;top:${top}%">
        <div class="num">${num}</div>
        <div class="nm">${s.name}</div>
        <div class="ps">${s.pos}</div>
      </div>`;
    }).join('\n');

    return `  <div class="page">
    <div class="hd">
      <h1>${vs}</h1>
      <span class="meta">${compLine} &middot; ${prettyDate(fx.date)} &middot; ${fx.kickoffCT !== 'TBD' ? fx.kickoffCT + ' CT' : 'TBD'} &middot; ${fx.venue}</span>
      <span class="dir">${mirror ? 'Attacking &larr; left' : 'Attacking right &rarr;'}</span>
    </div>
    <div class="pitch">
      <div class="halfway"></div><div class="circle"></div>
      <div class="box l"></div><div class="box r"></div>
      <div class="six l"></div><div class="six r"></div>
${markers}
    </div>
    <div class="ft">
      <span>${confirmed ? 'Official starting XI' : 'Projected XI — not confirmed'}${fx.lineupConfirmedAt ? ', ' + fx.lineupConfirmedAt : ''}</span>
      <span>chelsea-fc-2026-27.netlify.app</span>
    </div>
  </div>`;
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${vs} — pitch map</title>
<link rel="stylesheet" href="pitch.css">
</head>
<body>
${page(false)}
${page(true)}
  <div class="noprint"><button onclick="window.print()">Print / Save as PDF</button></div>
</body>
</html>
`;
}

for (const fx of fixtures){
  const html = pitchPage(fx);
  if (!html) continue;
  const base = (fx.gw === 1) ? 'gw01-fulham' : fileFor(fx).replace(/\.html$/, '');
  fs.writeFileSync(base + '-pitch.html', html);
  pitchCount++;
}
console.log('Pitch maps:', pitchCount);
