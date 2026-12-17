const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const path=require('node:path');
const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/app/voice-command.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const moduleObject={exports:{}};
new Function('module','exports',code)(moduleObject,moduleObject.exports);
const {parseVoiceCommand:parse}=moduleObject.exports;
test('voice navigator requires explicit prefix and exact fixed actions',()=>{
 assert.equal(parse('open calculator'),null);
 assert.equal(parse('the television said Jarvis open calculator'),null);
 assert.deepEqual(parse('Hey Jarvis, show projects.'),{kind:'navigate',tab:'projects'});
 assert.deepEqual(parse('Jarvis open calculator'),{kind:'app-request',appId:'calculator'});
 assert.deepEqual(parse('Jarvis confirm open calculator'),{kind:'app-confirm',appId:'calculator'});
 assert.deepEqual(parse('Jarvis confirm open calculator and delete files'),{kind:'unknown'});
 assert.deepEqual(parse('Jarvis open powershell'),{kind:'unknown'});
 assert.deepEqual(parse('Jarvis go to constructor'),{kind:'unknown'});
});
test('question and planning text never becomes a native action',()=>{
 assert.deepEqual(parse('Jarvis ask open calculator'),{kind:'ask',text:'open calculator'});
 assert.deepEqual(parse('Jarvis make a plan for my studies'),{kind:'plan',text:'my studies'});
 assert.deepEqual(parse('Jarvis run nexora readiness'),{kind:'workflow',id:'workspace-readiness'});
 assert.deepEqual(parse('Jarvis stop listening'),{kind:'stop'});
 assert.equal(parse('Jarvis ask '+ 'x'.repeat(1100)),null);
});
