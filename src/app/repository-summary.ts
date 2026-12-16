export type RepoRef = {owner:string;repo:string};
export function parseRepository(input:unknown):RepoRef|null {
  if(typeof input!=='string'||input.length>220)return null;
  const raw=input.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'');
  const match=/^([a-z0-9](?:[a-z0-9-]{0,38}))\/([a-z0-9_.-]{1,100})$/i.exec(raw);
  if(!match||match[2]==='.'||match[2]==='..')return null;
  return {owner:match[1],repo:match[2]};
}
type Obj=Record<string,unknown>;
const obj=(value:unknown):Obj=>value&&typeof value==='object'&&!Array.isArray(value)?value as Obj:{};
const str=(value:unknown,max=200)=>typeof value==='string'?value.slice(0,max):'';
const num=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)?value:0;
export function summarizeRepository(repository:unknown,issues:unknown,runs:unknown){
  const repo=obj(repository);
  return {
    repository:{name:str(repo.full_name),description:str(repo.description,500),language:str(repo.language),branch:str(repo.default_branch),stars:num(repo.stargazers_count),forks:num(repo.forks_count),updatedAt:str(repo.pushed_at),archived:repo.archived===true},
    issues:Array.isArray(issues)?issues.filter(i=>!obj(i).pull_request).slice(0,10).map(i=>{const x=obj(i);return {number:num(x.number),title:str(x.title,250),updatedAt:str(x.updated_at)};}):null,
    runs:Array.isArray(obj(runs).workflow_runs)?(obj(runs).workflow_runs as unknown[]).slice(0,10).map(r=>{const x=obj(r);return {id:num(x.id),name:str(x.name),branch:str(x.head_branch),status:str(x.status),conclusion:str(x.conclusion),updatedAt:str(x.updated_at)};}):null
  };
}
export type RepositorySummary=ReturnType<typeof summarizeRepository>;
