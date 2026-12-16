const test=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../src/app/repository-summary.ts'),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const compiled={exports:{}};
new Function('module','exports',js)(compiled,compiled.exports);
const {parseRepository,summarizeRepository}=compiled.exports;
test('accept only fixed GitHub owner and repository identifiers',()=>{
 assert.deepEqual(parseRepository('https://github.com/example/demo.git'),{owner:'example',repo:'demo'});
 assert.deepEqual(parseRepository('example/demo'),{owner:'example',repo:'demo'});
 for(const input of ['https://evil.example/a/b','example/..','example/a?token=x','example/a/b','example/a%2Fb','example/a\\b','https://github.com@example.com/a/b'])assert.equal(parseRepository(input),null);
});
test('public summary omits pull requests, bodies and secrets; preserves unavailable sections',()=>{
 const result=summarizeRepository({full_name:'example/demo',private:false,token:'hidden'},[{number:1,title:'Issue',body:'not returned'},{number:2,pull_request:{},title:'PR'}],null);
 assert.equal(result.issues.length,1);assert.equal(result.issues[0].body,undefined);assert.equal(result.repository.token,undefined);assert.equal(result.runs,null);
});
