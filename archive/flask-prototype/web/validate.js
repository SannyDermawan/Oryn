// Parse the flat grammar directly so duplicate keys remain observable.
export function parseSnapshot(text){
 if(new TextEncoder().encode(text).length>131072)throw Error('Snapshot exceeds 128 KiB.');
 let pos=0;
 const space=()=>{while(/[ \t\n\r]/.test(text.charAt(pos)) && pos<text.length)pos++;};
 function fail(message){const lines=text.slice(0,pos).split('\n');throw Error(message+' · line '+lines.length+', column '+(lines.at(-1).length+1));}
 function take(c){space();if(text[pos]!==c)return false;pos++;return true;}
 function str(){space();const start=pos;if(text[pos++]!=='"')fail('Expected a quoted key');while(pos<text.length){const ch=text[pos++];if(ch==='\\')pos++;else if(ch==='"'){try{return JSON.parse(text.slice(start,pos));}catch{fail('Invalid string');}}}fail('Unterminated string');}
 function scalar(){
  space();if(text[pos]==='"')return str();
  const m=/^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(text.slice(pos));
  if(!m)fail('Expected a scalar JSON value');
  pos+=m[0].length;const value=JSON.parse(m[0]);if(typeof value==='number'&&!Number.isFinite(value))fail('Number outside supported range');return value;
 }
 if(!take('['))fail('Expected an array of flat objects');
 const rows=[];
 if(!take(']')){do{
  if(!take('{'))fail('Each item must be a flat object');
  const row=Object.create(null);
  if(!take('}')){do{const key=str();if(Object.hasOwn(row,key))fail('Duplicate key '+JSON.stringify(key));if(!take(':'))fail('Expected a colon');row[key]=scalar();}while(take(','));if(!take('}'))fail('Expected closing brace');}
  rows.push(row);if(rows.length>500)fail('Maximum 500 items per snapshot');
 }while(take(','));if(!take(']'))fail('Expected closing bracket');}
 space();if(pos!==text.length)fail('Unexpected trailing input');return rows;
}
export function summarize(rows){
 const fields=new Map();
 for(const row of rows)for(const [key,value] of Object.entries(row)){
  if(!fields.has(key))fields.set(key,new Set());fields.get(key).add(value===null?'null':typeof value);
 }
 if(fields.size>100)throw Error('At most 100 distinct fields across both snapshots.');
 return Array.from(fields,([name,types])=>({name,types:[...types]}));
}