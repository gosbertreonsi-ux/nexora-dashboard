export const workflows = [
 {id:'computer-health',title:'Computer health',description:'Inspect resources, operating system and local clock.',steps:[{id:'resources',label:'System resources'},{id:'platform',label:'Operating system'},{id:'clock',label:'Local clock'}]},
 {id:'workspace-readiness',title:'Nexora readiness',description:'Check local task storage, memory, Ollama and Gravity.',steps:[{id:'tasks',label:'Task storage'},{id:'memory',label:'Conversation memory'},{id:'ollama',label:'Ollama model'},{id:'gravity',label:'Gravity and PostgreSQL'}]}
] as const;
export type WorkflowId=typeof workflows[number]['id'];
export type StepId=typeof workflows[number]['steps'][number]['id'];
export type StepResult={id:StepId;label:string;status:'passed'|'attention'|'failed';detail:string};
export type WorkflowReport={id:WorkflowId;title:string;startedAt:string;finishedAt:string;status:'passed'|'attention'|'failed';steps:StepResult[]};
