import {$,brand,esc,icon,exampleRule,exampleText,resultCard,report,ruleText} from './shared.js';
import {parseSnapshot,summarize} from './validate.js';
const sides=['before','after'];
function editor(k) {
 const baseline = k === 'before';
 const label = baseline ? 'Before' : 'After';
 const description = baseline ? 'Original response' : 'Updated response';
 return `<section class="editor snap-${k}">
   <div class="file"><label for="${k}"><span class="file-icon">${icon('code')}</span>
     <span><b>${label}</b><small>${description}</small></span></label><span id="${k}Count"></span></div>
   <textarea spellcheck="false" id="${k}" aria-describedby="${k}Error" placeholder='Paste a JSON array here'></textarea>
   <div class="editorfoot"><small id="${k}Source">Pasted response</small><button id="${k}Format" class="textbtn">Format JSON</button></div>
   <div id="${k}Error" class="error"></div></section>`;
}

export function workspace() {
 document.title='Compare API responses · Oryn';
 const steps = ['Add responses', 'Set a rule', 'View results'];
 $('root').innerHTML=`<div class="studio"><header><nav class="wrap">${brand}<span class="crumb">/ &nbsp; Workspace</span><a class="right" href="/#workflow">How it works</a></nav></header>
 <main class="wrap work"><div class="worktitle"><div><h1>Compare API responses</h1>
 <p>Check whether the same expectation holds before and after an API change.</p></div><button id="reset">Reset check</button></div>
 <nav class="stage-nav" aria-label="Check progress">${steps.map((label,i)=>`<button id="tab${i}" type="button" aria-controls="panel${i}"><span>${i+1}</span>${label}</button>`).join('')}</nav>
 <section class="stage-panel" id="panel0"><div class="stage-heading"><div><h2 tabindex="-1">Add your responses</h2>
 <p>Paste both JSON arrays below, or load a sample to try a complete check.</p></div><button id="load">${icon('layers')} Load example</button></div>
 <div class="editors">${sides.map(editor).join('')}</div>
 <div class="stage-bottom"><small id="nextHint"></small><button class="primary" id="continue">Continue to rule ${icon('arrow')}</button></div>
 <details class="data-note"><summary>Data format and privacy</summary><p>Use sanitized arrays of up to 500 flat objects per response (128 KiB each). Refreshing clears this tab. Only field names, types and your expectation go to the model. Oryn receives your snapshots when you run the check.</p></details></section>
 <section class="stage-panel" id="panel1" hidden><div class="stage-heading"><div><h2 tabindex="-1">What should be true for every item?</h2>
 <p>Describe one condition. You’ll review the exact rule before Oryn checks either response.</p></div></div>
 <div class="rule-input"><label for="expectation">Your expectation</label><textarea rows="2" id="expectation" maxlength="500" placeholder="For example, every order must have status equal to paid."></textarea>
 <div class="rule-actions"><button id="interpret" class="primary">${icon('sliders')} Interpret rule</button><button id="manualChoice">Choose rule manually</button><button id="sampleChoice" hidden>Use example rule</button></div></div><div id="proposal"></div></section>
 <section class="stage-panel" id="panel2" hidden><div class="stage-heading"><div><h2 tabindex="-1">Your check results</h2><p>Compare the pass counts, then inspect the items that failed.</p></div><button id="modify">Edit responses</button></div><div id="output"></div></section>
 <div id="status" role="status" aria-live="polite"></div></main></div>`;

 function showStage(index, focus=true) {

  steps.forEach((_,i)=>{
   $('panel'+i).hidden=i!==index;
   const tab=$('tab'+i);
   if(i===index)tab.setAttribute('aria-current','step');else tab.removeAttribute('aria-current');
  });
  if(focus){$('status').replaceChildren();$('panel'+index).querySelector('h2').focus();}
 }
 steps.forEach((_,i)=>$('tab'+i).onclick=()=>showStage(i));
 $('continue').onclick=()=>showStage(1);
 $('modify').onclick=()=>showStage(0);
 showStage(0,false);
 let rev=0,rule=null,result=null,fields=[],valid=false,busy=false,confirmedField;
 const sources={before:'Pasted response',after:'Pasted response'};
 const status=text=>{$('status').textContent=text;};
 function validate(){
  let both=true;const rows=[];
  for(const k of sides){
   let error='';let count='';
   try{if(!$(k).value.trim())both=false;else{const list=parseSnapshot($(k).value);rows.push(...list);count=list.length+' items';}}
   catch(e){error='⚠ '+e.message;both=false;}
   $(k+'Error').textContent=error;$(k).setAttribute('aria-invalid',String(Boolean(error)));$(k+'Count').textContent=count;$(k+'Source').textContent=sources[k];
  }
  try{fields=summarize(rows);}catch(e){both=false;status(e.message);}
  $('tab0').disabled=busy;
  $('continue').disabled=$('tab1').disabled=!both||busy;
  $('tab2').disabled=!result||busy;
  $('manualChoice').disabled=!both||!fields.length||busy;
  $('sampleChoice').hidden=!fields.some(f=>f.name==='completed')||$('expectation').value!==exampleText;
  $('sampleChoice').disabled=busy;
  $('reset').disabled=busy||!($('before').value||$('after').value||$('expectation').value);
  $('nextHint').textContent=both?'Both responses are ready. Next, choose what to check.':'Add a valid Before and After response to continue.';
  valid=both&&Boolean($('expectation').value.trim());$('interpret').disabled=!valid||busy;
 }
 function changed(expect=false){
  rev++;busy=false;rule=null;confirmedField=undefined;$('proposal').replaceChildren();status('');$('interpret').innerHTML=icon('sliders')+' Interpret rule';
  if(expect){result=null;$('output').replaceChildren();}
  if(result){$('output').innerHTML='<div class="notice">Inputs changed. Interpret the rule again to refresh this result.</div>'+resultCard(result)+'<button disabled>Copy report</button>';}
  validate();
 }
 const hasDraft=()=>sides.some(k=>$(k).value)||$('expectation').value;
 async function load(ask=true){
  if(ask&&hasDraft()&&!confirm('Replace this draft with the Tasks example?'))return;
  const current=++rev;busy=true;validate();status('Loading example…');
  try{
   const responses=await Promise.all(sides.map(async k=>{const r=await fetch('/api/demo/tasks/'+k);if(!r.ok)throw Error();return [await r.json(),r.status];}));
   if(current!==rev)return;
   responses.forEach(([rows,http],i)=>{const k=sides[i];$(k).value='[' + '\n  ' + rows.map(row=>JSON.stringify(row)).join(',\n  ') + '\n]';sources[k]='Demo endpoint · HTTP '+http;});
   $('expectation').value=exampleText;changed(true);showStage(0,false);status('Tasks example loaded. Continue to choose a rule.');
  }catch{if(current===rev){busy=false;validate();status('Could not load both snapshots. ');const b=document.createElement('button');b.textContent='Retry load';b.onclick=()=>load(false);$('status').append(b);}}
 }
 function preview(r,summary,origin){
  rule=r;$('proposal').innerHTML='<section class="formpanel"><div class="micro mint">'+origin+'</div><h2>'+esc(summary)+'</h2><code>'+esc(ruleText(r))+'</code><details><summary>Rule JSON</summary><pre>'+esc(JSON.stringify(r))+'</pre></details><div class="actions"><button id="edit">Edit expectation</button><button class="primary" id="run">Confirm &amp; run '+icon('arrow')+'</button></div></section>';
  $('edit').onclick=()=>{changed(true);$('expectation').focus();};$('run').onclick=run;
 }
 async function post(url,body){
  const r=await fetch('/api/'+url,{method:'POST',headers:{'Content-Type':'application/json'},body});const d=await r.json();if(!r.ok)throw Error(d.message+(d.retryAfter?' Retry in '+d.retryAfter+'s.':''));return d;
 }
 function manualRule(){
  rev++;rule=null;result=null;output.replaceChildren();status('');validate();
  const options=fields.map(f=>'<option value="'+esc(f.name)+'">'+esc(f.name)+'</option>').join('');
  $('proposal').innerHTML='<section class="formpanel"><div class="micro amber">Manual rule</div><h2>Choose a condition to check</h2><div class="manual-fields"><label>Field<select id="fieldName">'+options+'</select></label><label>Condition<select id="operation"><option value="equals">Equals</option><option value="exists">Exists</option><option value="type">Has type</option></select></label><label id="literalLabel">JSON value<input id="literal" placeholder=\'e.g. "paid" or true\'></label><label id="typeLabel" hidden>JSON type<select id="jsonType"><option>string</option><option>number</option><option>boolean</option><option>null</option></select></label></div><button id="reviewManual">Review rule</button></section>';
  $('operation').onchange=()=>{
   $('literalLabel').hidden=$('operation').value!=='equals';
   $('typeLabel').hidden=$('operation').value!=='type';
  };
  $('reviewManual').onclick=()=>{
   const r={op:$('operation').value,field:$('fieldName').value};
   if(r.op==='type')r.type=$('jsonType').value;
   if(r.op==='equals'){
    try{
     const v=JSON.parse($('literal').value);
     if((v!==null && typeof v==='object')||(typeof v==='number' && !Number.isFinite(v)))throw Error();
     r.value=v;
    }catch{status('Enter one JSON scalar, such as "paid", true, 42 or null.');$('literal').focus();return;}
   }
   status('Review your manually selected condition.');
   preview(r,'Check every item against this condition.','Manual rule preview');
  };
 }
 async function interpret(){
  if(!valid||busy)return;const cur=++rev;busy=true;rule=null;$('proposal').replaceChildren();$('output').replaceChildren();result=null;validate();status('Interpreting expectation…');
  try{const d=await post('interpret',JSON.stringify({fields,expectation:$('expectation').value,revision:cur,confirmedField}));if(cur!==rev||d.revision!==cur)return;
   status('');if(d.kind==='rule')preview(d.rule,d.summary,'Rule preview');else{
    $('proposal').innerHTML='<section class="formpanel"><div class="micro amber">Clarification needed</div><h2>'+esc(d.question)+'</h2><div id="options" class="actions"></div></section>';
    for(const name of d.options){const b=document.createElement('button');b.textContent=name;b.onclick=()=>{const msg=$('expectation').value+' Use field '+JSON.stringify(name)+'.';if(msg.length>500){status('Shorten the expectation to include your field choice.');return;}$('expectation').value=msg;changed(true);confirmedField=name;interpret();};$('options').append(b);}
   }
  }catch(e){if(cur!==rev)return;status(e.message+' Retry interpretation or choose a rule manually.');
  }finally{if(cur===rev){busy=false;validate();}}
 }
 async function run(){
  if(!rule||busy)return;const cur=rev;busy=true;validate();$('run').disabled=true;status('Checking both snapshots…');
  try{
   // Preserve exact numeric tokens from the editors for the Python evaluator.
   const body='{"before":'+$('before').value+',"after":'+$('after').value+',"rule":'+JSON.stringify(rule)+',"revision":'+cur+'}';
   const d=await post('run',body);if(cur!==rev||d.revision!==cur)return;result=d;showStage(2,false);status('Check complete.');
   $('output').innerHTML=resultCard(d)+'<div class="reportfoot"><code>'+esc(ruleText(rule))+'</code><button id="copy">'+icon('copy')+' Copy report</button></div>';$('verdict').focus();$('copy').onclick=async()=>{const value=report(d);try{await navigator.clipboard.writeText(value);if(cur===rev)status('Copied');}catch{if(cur!==rev)return;status('Select and copy the report below.');let t=$('manual');if(!t){t=document.createElement('textarea');t.id='manual';t.readOnly=true;t.setAttribute('aria-label','Markdown report');$('output').append(t);}t.value=value;t.focus();t.select();}};
  }catch(e){if(cur===rev)status(e.message+' Retry with Confirm & run.');}finally{if(cur===rev){busy=false;validate();$('run').disabled=false;}}
 }
 for(const k of sides){$(k).oninput=()=>{if(sources[k]!=='Pasted response')sources[k]='Edited sample';changed();};$(k+'Format').onclick=()=>{try{parseSnapshot($(k).value);$(k).value=pretty($(k).value);$(k).oninput();}catch{validate();$(k).focus();}};}
 $('expectation').oninput=()=>changed(true);$('interpret').onclick=interpret;$('load').onclick=()=>load();
 $('reset').onclick=()=>{if(hasDraft()&&!confirm('Clear your current draft?'))return;for(const k of sides){$(k).value='';sources[k]='Pasted response';}$('expectation').value='';changed(true);$('before').focus();};
 $('manualChoice').onclick=manualRule;
 $('sampleChoice').onclick=()=>{
  rev++;result=null;$('output').replaceChildren();validate();
  status('Using the Tasks example rule.');
  preview(exampleRule,'Every item must have completed equal to true.','Example rule');
 };
 validate();if(new URLSearchParams(location.search).get('example')==='tasks')load(false);
}
// Token-preserving formatter for validated JSON.
function pretty(raw){
 const tokens=raw.match(/"(?:\\.|[^"\\])*"|[^\s"{}\[\],:]+|[{}\[\],:]/g)||[];let depth=0,out='';
 const newline=()=> '\n'+'  '.repeat(depth);
 tokens.forEach((t,i)=>{if(t==='['||t==='{'){out+=t;depth++;if(!['}',']'].includes(tokens[i+1]))out+=newline();}
 else if(t===']'||t==='}'){depth--;if(!['{','['].includes(tokens[i-1]))out+=newline();out+=t;}
 else if(t===',')out+=','+newline();else if(t===':')out+=': ';else out+=t;});return out;
}
