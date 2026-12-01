export const $ = id => document.getElementById(id);
export const esc = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
export const brand = '<a class="brand" href="/" aria-label="Oryn home"><img src="/assets/mark.svg" width="35" height="35" alt="">Oryn</a>';
export const icon = (name, size=16) => {
  const paths = {arrow:'M4 12h15m-6-6 6 6-6 6',up:'M6 18 18 6M7 6h11v11',play:'m8 5 11 7-11 7z',code:'m8 7-5 5 5 5m8-10 5 5-5 5',check:'m4 12 5 5L20 6',layers:'m3 7 9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4',alert:'m12 3 10 17H2zM12 9v4m0 3v.1',branch:'M6 4v16m0-7h6a6 6 0 0 0 6-6V4',terminal:'m4 7 5 5-5 5m8 0h8',copy:'M8 8h12v13H8zM4 16V3h12',sliders:'M3 7h7m4 0h7M3 17h12m4 0h2M10 4v6m6 4v6'};
  return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';
};
export const exampleRule = {op:"equals",field:"completed",value:true};
export const exampleText = "Every returned task must be completed.";
const literal = v => JSON.stringify(v);
export const ruleText = r => r.field+' '+(r.op==='type'?'type '+r.type:r.op==='equals'?'equals '+literal(r.value):'exists');
export function display(value) {
  const text = literal(value);
  if (text.length <= 96) return esc(text);
  return '<span class="value-preview">' + esc(text.slice(0, 93)) +
    '…</span><details class="value-detail"><summary>View value</summary><code>' +
    esc(text.slice(0, 2048)) + (text.length > 2048 ? '…' : '') + '</code></details>';
}
export function evidenceRow(side, item){
  const actual = 'actual' in item ? display(item.actual) : 'missing';
  return '<div class="evidence"><span class="side">'+side+'</span><code>'+esc(item.path)+'</code>'+('id' in item?'<small>ID '+display(item.id)+'</small>':'')+'<span>Expected <b>'+display(item.expected)+'</b></span><span>Received <b class="coral">'+actual+'</b></span><small>'+esc(item.reason)+'</small></div>';
}
export function resultCard(result, preview=false){
  const warn=['Regression detected','Fails in both versions'].includes(result.verdict);
  const tone=warn?'coral':result.verdict==='Inconclusive'?'amber':'mint';
  const sides=['before','after'].map(k=>{
    const s=result[k], name=k==='before'?'Before':'After';
    return '<div class="counts"><span>'+name+'</span><strong>'+s.passed+' / '+s.total+'</strong><small>'+s.status+'</small></div>';
  }).join('');
  const details=['before','after'].map(k=>{
    const s=result[k], name=k==='before'?'Before':'After';
    if(!s.failed)return '';
    const rows=s.evidence.map(i=>evidenceRow(name,i)).join('');
    return preview?rows:'<details open><summary>'+name+' evidence · '+s.failed+' failed</summary>'+rows+(s.truncated?'<p>'+s.truncated+' additional violations omitted.</p>':'')+'</details>';
  }).join('');
  return '<div class="result"><div class="resulthead"><div><div class="micro">'+(preview?'Example result':'Check result')+'</div><h3 id="verdict" tabindex="-1" class="'+tone+'">'+icon(warn?'alert':tone==='amber'?'sliders':'check',21)+esc(result.verdict)+'</h3></div><div class="totals">'+sides+'</div></div>'+details+'</div>';
}
export function report(r){
 const lines=['## '+r.verdict,'Rule: '+ruleText(r.rule)];
 for(const k of ['before','after']){
  const s=r[k], side=k==='before'?'Before':'After';
  lines.push(side+': '+s.passed+' of '+s.total+' passed ('+s.status+').');
  for(const e of s.evidence)lines.push('- '+side+' '+JSON.stringify(e.path)+('id' in e?' (id '+literal(e.id)+')':'')+': expected '+literal(e.expected)+', got '+('actual'in e?literal(e.actual):'missing')+' ('+e.reason+').');
  if(s.truncated)lines.push(s.truncated+' additional violations omitted.');
 }
 return lines.join('\n');
}
