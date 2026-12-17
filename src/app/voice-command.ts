export type NavigatorTab='chat'|'plan'|'tasks'|'memory'|'system'|'apps'|'projects'|'integrations'|'gravity'|'workflows';
export type AppId='notepad'|'calculator';
export type VoiceCommand =
 | {kind:'navigate';tab:NavigatorTab}
 | {kind:'ask'|'plan';text:string}
 | {kind:'workflow';id:'computer-health'|'workspace-readiness'}
 | {kind:'app-request'|'app-confirm';appId:AppId}
 | {kind:'status'|'time'|'tasks'|'help'|'stop'|'cancel'|'unknown'};
const navigation:Record<string,NavigatorTab>={
 'chat':'chat','planner':'plan','tasks':'tasks','memory':'memory','system':'system','applications':'apps','projects':'projects','integrations':'integrations','gravity':'gravity','workflows':'workflows'
};
export function parseVoiceCommand(raw:string):VoiceCommand|null{
 const input=raw.trim();
 if(input.length>1100)return null;
 const wake=/^(?:hey\s+)?jarvis(?:[\s,]+)(.+)$/i.exec(input);
 if(!wake)return null;
 const body=wake[1].trim().replace(/[.!?]+$/,'').trim();
 const key=body.toLowerCase().replace(/\s+/g,' ');
 if(key==='stop listening'||key==='stop navigator')return {kind:'stop'};
 if(key==='cancel launch')return {kind:'cancel'};
 if(key==='help'||key==='what can you do')return {kind:'help'};
 if(key==='system status'||key==='check computer')return {kind:'status'};
 if(key==='what time is it'||key==='current time')return {kind:'time'};
 if(key==='read my tasks'||key==='task summary')return {kind:'tasks'};
 if(key==='run computer health')return {kind:'workflow',id:'computer-health'};
 if(key==='run nexora readiness')return {kind:'workflow',id:'workspace-readiness'};
 const open=/^open (notepad|calculator)$/.exec(key);
 if(open)return {kind:'app-request',appId:open[1] as AppId};
 const confirm=/^confirm open (notepad|calculator)$/.exec(key);
 if(confirm)return {kind:'app-confirm',appId:confirm[1] as AppId};
 const nav=/^(?:show|go to|open) (.+)$/.exec(key);
 if(nav&&Object.hasOwn(navigation,nav[1]))return {kind:'navigate',tab:navigation[nav[1]]};
 const question=/^ask\s+(.+)$/i.exec(body);
 if(question&&question[1].length<=1000)return {kind:'ask',text:question[1]};
 const plan=/^(?:make a plan for|plan)\s+(.+)$/i.exec(body);
 if(plan&&plan[1].length<=1000)return {kind:'plan',text:plan[1]};
 return {kind:'unknown'};
}
