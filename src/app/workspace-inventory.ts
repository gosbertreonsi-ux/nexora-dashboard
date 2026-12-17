export type FileMetadata = {webkitRelativePath:string;size:number};
export type Entry = {path:string;size:number};
export type Inventory = {root:string;entries:Entry[];total:number;bytes:number;excluded:number;scanned:number;truncated:boolean;technologies:string[]};
const excludedDirs = new Set(['node_modules','vendor','dist','build','coverage','__pycache__','venv','target','bin','obj','secrets','credentials']);
const excludedNames = /^(?:\.env(?:\..*)?|.*\.(?:pem|key|pfx|p12|kdbx)|(?:credentials|secrets|service-account)(?:[.-].*)?|id_(?:rsa|ed25519)(?:\.pub)?)$/i;
const MAX_SCAN=20000, MAX_ENTRIES=2000;
export function inspectMetadata(files:ArrayLike<FileMetadata>): Inventory {
  const root=files[0]?.webkitRelativePath?.split('/')[0] || '';
  const entries:Entry[]=[];const technologies=new Set<string>();
  let total=0,bytes=0,excluded=0;
  const scanned=Math.min(files.length,MAX_SCAN);
  for(let i=0;i<scanned;i++){
    const f=files[i];const parts=f.webkitRelativePath.split('/');
    if(parts.length<2||parts[0]!==root||parts.some(p=>!p||p==='.'||p==='..'||p.includes('\\')||/[\x00-\x1f]/.test(p))){excluded++;continue;}
    const relative=parts.slice(1);
    const name=relative[relative.length-1].toLowerCase();
    if(relative.some(p=>p.startsWith('.')||excludedDirs.has(p.toLowerCase()))||excludedNames.test(name)){excluded++;continue;}
    if(!Number.isSafeInteger(f.size)||f.size<0){excluded++;continue;}
    total++;bytes+=f.size;
    if(entries.length<MAX_ENTRIES)entries.push({path:relative.join('/'),size:f.size});
    if(name==='package.json')technologies.add('Node.js / JavaScript');
    if(name==='tsconfig.json')technologies.add('TypeScript');
    if(/^next\.config\./.test(name))technologies.add('Next.js');
    if(/^vite\.config\./.test(name))technologies.add('Vite');
    if(['requirements.txt','pyproject.toml','pipfile'].includes(name))technologies.add('Python');
    if(name==='schema.prisma')technologies.add('Prisma');
    if(['dockerfile','compose.yaml','compose.yml','docker-compose.yml','docker-compose.yaml'].includes(name))technologies.add('Docker');
    if(name==='cargo.toml')technologies.add('Rust');
    if(name==='go.mod')technologies.add('Go');
    if(name==='pom.xml'||name==='build.gradle'||name==='build.gradle.kts')technologies.add('Java / Gradle');
  }
  entries.sort((a,b)=>a.path.localeCompare(b.path));
  return {root,entries,total,bytes,excluded,scanned,truncated:files.length>MAX_SCAN||total>MAX_ENTRIES,technologies:Array.from(technologies).sort()};
}
