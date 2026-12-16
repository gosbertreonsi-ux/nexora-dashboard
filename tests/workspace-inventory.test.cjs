const test=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../src/app/workspace-inventory.ts'),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const compiled={exports:{}};
new Function('module','exports',js)(compiled,compiled.exports);
const {inspectMetadata}=compiled.exports;
const file=(webkitRelativePath,size=100)=>({webkitRelativePath,size});
test('inventory only keeps selected relative metadata and detects technology hints',()=>{
 const result=inspectMetadata([file('project/package.json'),file('project/tsconfig.json'),file('project/src/index.ts'),file('project/.env'),file('project/node_modules/a.js'),file('project/credentials.json'),file('project/key.pem'),file('project/../private.txt'),file('other/README.md')]);
 assert.equal(result.total,3);assert.equal(result.excluded,6);assert.equal(result.bytes,300);
 assert.deepEqual(result.technologies,['Node.js / JavaScript','TypeScript']);
 assert.ok(result.entries.every(e=>!e.path.includes('project/')));
});
test('inventory bounds scanning and retained metadata',()=>{
 const result=inspectMetadata(Array.from({length:21000},(_,i)=>file('project/src/file'+i+'.ts',1)));
 assert.equal(result.scanned,20000);assert.equal(result.total,20000);assert.equal(result.entries.length,2000);assert.equal(result.truncated,true);
});
