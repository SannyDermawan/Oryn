import { brand, icon, resultCard, exampleRule } from './shared.js';
import { workspace } from './workspace.js';

const demo = '/app?example=tasks';
const paste = '/app?mode=paste';
const sample = {
  rule: exampleRule,
  verdict: 'Regression detected',
  before: { passed: 2, total: 2, status: 'Pass', failed: 0 },
  after: {
    passed: 1, total: 2, status: 'Fail', failed: 1,
    evidence: [{ index: 1, id: 42, path: '/1/completed', actual: false, expected: true, reason: 'value mismatch' }]
  }
};

function actionLinks() {
  return `<div class="launch-actions">
    <a class="launch" href="${demo}">Try live example ${icon('arrow', 15)}</a>
    <a class="secondary-launch" href="${paste}">Use my responses ${icon('code', 15)}</a>
  </div>`;
}

function editor(side) {
  const candidate = side === 'After';
  const rows = [
    '[', '  { <i>"id"</i>: <em>41</em>, <i>"completed"</i>: <b>true</b> },',
    '  { <i>"id"</i>: <em>42</em>, <i>"completed"</i>: ' + (candidate ? '<strong>false</strong>' : '<b>true</b>') + ' }', ']'
  ];
  return `<section class="lp-editor">
    <div class="lp-file"><span>${icon('code', 15)} ${side.toLowerCase()}.json</span><small>2 items</small></div>
    <div class="lp-code">${rows.map((row, index) => `<div class="${index === 2 ? (candidate ? 'changed' : 'baseline') : ''}"><small>${index+1}</small><code>${row}</code></div>`).join('')}</div>
  </section>`;
}

function productPreview() {
  return `<figure class="lp-preview" id="preview" aria-label="Example API behavior check for Task 42">
    <figcaption><span class="window-dots" aria-hidden="true"><i></i><i></i><i></i></span>
      <span>${icon('terminal', 14)} Oryn Workspace</span><small>Example result</small></figcaption>
    <div class="lp-product"><aside aria-label="Example contents"><small>Workspace</small>
      <div class="selected">${icon('layers')} Tasks example</div><div>${icon('code')} before.json</div><div>${icon('code')} after.json</div>
      <small>Condition</small><div>${icon('sliders')} completed</div></aside>
      <div class="lp-pane"><div class="lp-title"><span>${icon('branch', 17)} API behavior check</span><small>Task #42</small></div>
      <div class="lp-editors">${editor('Before')}${editor('After')}</div>
      <div class="lp-condition">${icon('sliders', 14)} Rule <code>completed equals true</code></div>
      ${resultCard(sample, true)}</div>
    </div></figure>`;
}

const steps = [
  { tab: 'Compare responses', title: 'Bring two snapshots.', text: 'Paste the baseline and candidate as JSON arrays. Each item keeps its original index, even when the order changes.', visual: '<div class="mini-doc"><small>before.json</small><code>{ "id": 42, "completed": <b>true</b> }</code></div><div class="mini-doc"><small>after.json</small><code>{ "id": 42, "completed": <strong>false</strong> }</code></div>' },
  { tab: 'Confirm a rule', title: 'Say what should hold.', text: 'Describe the behavior you expect. Review the exact field, operator and value before running the same check on both snapshots.', visual: '<div class="mini-doc"><small>Expectation</small><p>Every returned task must be completed.</p></div><div class="mini-doc"><small>Rule preview</small><code>completed equals <b>true</b></code></div>' },
  { tab: 'Inspect evidence', title: 'Find the item that failed.', text: 'Follow the path to the failing value. Copy the result, its expected value and its actual value into a pull request.', visual: '<div class="mini-doc"><small>After &nbsp; / &nbsp; Task #42</small><code>/1/completed</code></div><div class="mini-doc"><small>Value mismatch</small><code>Expected <b>true</b> &nbsp; Received <strong>false</strong></code></div>' }
];

function workflow() {
  return `<section class="lp-workflow" id="workflow"><h2>How it works</h2>
    <fieldset class="lp-tour"><legend>Explore the workflow</legend>
    ${steps.map((step, i) => `<input class="tour-radio" type="radio" id="step-${i}" name="workflow-step" ${i === 0 ? 'checked' : ''}>
      <label for="step-${i}">${step.tab}</label>`).join('')}
    ${steps.map((step, i) => `<article class="tour-slide slide-${i}"><div><h3>${step.title}</h3><p>${step.text}</p></div>
      <div class="tour-visual">${step.visual}</div></article>`).join('')}
    </fieldset></section>`;
}

const questions = [
  ['What can I paste into Oryn?', 'Use two JSON arrays of flat objects. Each snapshot supports up to 500 items and 128 KiB. Field values can be strings, numbers, booleans or null.'],
  ['Do both responses need the same IDs or order?', 'Each item is checked independently against the same rule. Oryn keeps its original array index and includes its ID in the evidence when available.'],
  ['What does the AI do?', 'The agent translates your expectation into a proposed rule. You review the condition, then the Python evaluator applies it to both snapshots. If the provider is unavailable, you can select a rule manually.'],
  ['What happens to my data?', 'Your draft lives in this browser tab until you refresh or close it. Interpretation sends field names, types and your expectation to the model. Running the check sends the snapshots to the Oryn server. Use sanitized responses.'],
  ['What if one response is empty?', 'The verdict is Inconclusive. The populated side still shows its pass count and evidence for any items that failed.'],
  ['Can I share the result in a pull request?', 'Yes. Copy report creates Markdown with the rule, both pass counts and the paths of failing items. Editing a snapshot marks the old result as stale until you run the check again.']
];

function playground() {
  return `<section class="lp-band" id="playground"><div class="lp-feature">
    <div class="feature-copy"><p class="section-kicker">Interactive example</p><h2>One value changes the verdict.</h2>
      <p>Change Task #42 in the candidate response, then run the check. Both snapshots use the same rule.</p></div>
    <form class="lp-lab" id="lab-form"><div class="lab-bar">${icon('terminal')} Tasks / filter check</div>
      <div class="lab-body"><div class="lab-rule">Expected <code>completed equals true</code></div>
      <label for="lab-value">After · Task #42</label><div class="lab-controls"><code>completed</code>
      <select id="lab-value"><option>false</option><option>true</option></select>
      <button class="launch" type="submit">Run check ${icon('play', 12)}</button></div>
      <output id="lab-output" aria-live="polite">Ready to check both snapshots.</output></div></form>
    </div></section>`;
}

function ruleCatalog() {
  const cards = [
    ['layers', 'Presence', 'exists', 'Require the field on every item, including items where its value is null.', 'customer_id exists'],
    ['code', 'JSON type', 'type', 'Catch a response that sends a string where consumers expect a number.', 'quantity type number'],
    ['sliders', 'Exact value', 'equals', 'Check that every item returned by a filter matches the requested value.', 'status equals "paid"']
  ];
  return `<section class="lp-rules" id="rules"><p class="section-kicker">Rule reference</p><h2>What can you check?</h2>
    <div class="rule-grid">${cards.map(([glyph,title,op,description,example]) => `<article><div class="rule-glyph">${icon(glyph, 23)}<code>${op}</code></div>
      <h3>${title}</h3><p>${description}</p><pre>${example}</pre></article>`).join('')}</div></section>`;
}

function faq() {
  return `<section class="lp-band"><div class="lp-faq" id="faq"><div class="feature-copy"><p class="section-kicker">FAQ</p>
    <h2>Frequently asked questions.</h2></div><div class="faq-items">${questions.map(([q,a]) =>
      `<details><summary>${q}<span aria-hidden="true">+</span></summary><p>${a}</p></details>`).join('')}</div></div></section>`;
}

function footer() {
  const groups = [
    ['Product', [['Product preview','#preview'],['How it works','#workflow'],['Interactive example','#playground']]],
    ['Workspace', [['Open app','/app'],['Load Tasks example',demo],['Use my responses',paste]]],
    ['Resources', [['Rule reference','#rules'],['FAQ','#faq'],['Before JSON','/api/demo/tasks/before'],['After JSON','/api/demo/tasks/after']]]
  ];
  return `<footer class="lp-directory"><div class="directory-grid"><div class="directory-brand">${brand}
    <p>API behavior checks for developers and reviewers.</p></div>
    ${groups.map(([name,links]) => `<div><h3>${name}</h3>${links.map(([label,url]) =>
      `<a href="${url}">${label}</a>`).join('')}</div>`).join('')}</div>
    <div class="directory-bottom"><small>Oryn · Cortensor Hackathon #5</small><a href="#top">Back to top ↑</a></div></footer>`;
}

function activatePlayground() {
  const form = document.querySelector('#lab-form');
  const choice = form.querySelector('select');
  const output = form.querySelector('output');
  const button = form.querySelector('button');
  choice.onchange = () => {
    output.textContent = 'Ready to check the updated response.';
    output.removeAttribute('data-outcome');
  };
  form.onsubmit = async event => {
    event.preventDefault();
    button.disabled = choice.disabled = true;
    form.setAttribute('aria-busy', 'true');
    output.textContent = 'Checking both snapshots…';
    output.removeAttribute('data-outcome');
    const before = [{id:41, completed:true}, {id:42, completed:true}];
    const after = [before[0], {id:42, completed:choice.value === 'true'}];
    try {
      const response = await fetch('/api/run', {method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({before, after, rule:exampleRule, revision:1})});
      if (!response.ok) throw new Error();
      const result = await response.json();
      output.dataset.outcome = result.after.failed ? 'fail' : 'pass';
      output.textContent = result.verdict + ' · Before ' + result.before.passed + '/' + result.before.total
        + ' · After ' + result.after.passed + '/' + result.after.total
        + (result.after.failed ? ' · ' + result.after.evidence[0].path : '');
    } catch {
      output.textContent = 'The check could not reach Oryn. Try Run check again.';
    } finally {
      form.removeAttribute('aria-busy');
      button.disabled = choice.disabled = false;
    }
  };
}

function landing() {
  document.getElementById('root').innerHTML = `<div class="lp" id="top">
    <header class="lp-header"><nav aria-label="Main navigation">${brand}
      <div class="nav-island"><a href="#preview">Product</a><a href="#workflow">How it works</a><a href="#faq">FAQ</a></div>
      <a class="open-app" href="/app">Open app ${icon('up', 13)}</a></nav></header>
    <main><section class="lp-stage"><div class="lp-stars" aria-hidden="true"></div><div class="signal-field" aria-hidden="true"><i></i><i></i></div><div class="lp-hero">
      <a class="hero-pill" href="#preview"><span aria-hidden="true">&#10022;</span> Explore the Tasks example ${icon('arrow', 12)}</a>
      <h1>Your API returns 200.<br><span>Does it still work?</span></h1>
      <p>Check an expectation against two JSON responses and see exactly which items fail.</p>
      ${actionLinks()}</div>${productPreview()}</section>
      ${workflow()}${playground()}${ruleCatalog()}${faq()}
      <section class="lp-close" id="release"><div class="lp-orbit" aria-hidden="true"></div><h2>Catch a broken filter<br>before shipping.</h2>
      <p>Both versions return HTTP 200. Only the candidate returns an unfinished task.</p>${actionLinks()}</section>
    </main>${footer()}</div>`;
  if (typeof document.querySelector === 'function') activatePlayground();
}

if (location.pathname === '/app') workspace();
else landing();
