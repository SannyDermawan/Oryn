import assert from 'node:assert/strict';
import test from 'node:test';
import {parseSnapshot,summarize} from '../web/validate.js';
import {report} from '../web/shared.js';
test('parser rejects invalid input and decoded duplicate keys',()=>{
 for(const s of ['{}','[null]','[{"x":{}}]','[{"x":1,"\\u0078":2}]','[{}]x','[{},]','[{"x":1e400}]',JSON.stringify(Array(501).fill({})),' '.repeat(131073)]) assert.throws(()=>parseSnapshot(s));
});
test('field union preserves names and mixed scalar types',()=>{
 const rows=parseSnapshot('[{"__proto__":null,"x":true},{"x":1,"a/b":"~"}]');
 assert.deepEqual(summarize(rows),[{name:'__proto__',types:['null']},{name:'x',types:['boolean','number']},{name:'a/b',types:['string']}]);
});
test('Markdown explains missing fields',()=>{
 const side={passed:0,total:1,status:'Fail',evidence:[{index:0,path:'/0/x',reason:'missing',expected:null}],truncated:0};
 assert.match(report({before:side,after:side,rule:{op:'equals',field:'x',value:null},verdict:'Fails in both versions'}),/expected null, got missing/);
});