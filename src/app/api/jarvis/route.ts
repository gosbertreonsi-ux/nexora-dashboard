import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const core = 'http://127.0.0.1:8082';
const origins = new Set(['http://127.0.0.1:3010', 'http://localhost:3010']);
const hosts = new Set(['127.0.0.1:3010', 'localhost:3010']);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function response(value: unknown, status = 200) {
  return NextResponse.json(value, {status, headers: {'Cache-Control':'no-store'}});
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin') || '';
  const host = request.headers.get('host') || '';
  if (!origins.has(origin) || !hosts.has(host) || origin !== 'http://' + host ||
      request.headers.has('x-forwarded-host') && request.headers.get('x-forwarded-host') !== host) {
    return response({error:'Local dashboard origin required'},403);
  }
  const auth = request.headers.get('authorization') || '';
  if (!/^Bearer [a-f0-9]{64}$/i.test(auth)) return response({error:'Local token required'},401);
  let input: Record<string, unknown>;
  try {
    const declaredLength = Number(request.headers.get('content-length') || 0);
    if (declaredLength > 32000) return response({error:'Request too large'},413);
    const raw = await request.text();
    if (Buffer.byteLength(raw, 'utf8') > 32000) return response({error:'Request too large'},413);
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    input = value as Record<string, unknown>;
  } catch { return response({error:'Invalid request'},400); }
  const id = typeof input.id === 'string' && uuid.test(input.id) ? input.id : '';
  let path: string, method = 'GET', body: unknown;
  switch (input.operation) {
    case 'connect': path = '/v1/tasks'; break;
    case 'ask': path = '/v1/ask'; method = 'POST'; body = {question:input.question,remember:input.remember === true}; break;
    case 'plan': path = '/v1/plan'; method = 'POST'; body = {goal:input.goal}; break;
    case 'memory': path = '/v1/memory'; break;
    case 'clear-memory': path = '/v1/memory'; method = 'DELETE'; break;
    case 'tasks': path = '/v1/tasks'; break;
    case 'capabilities': path = '/v1/capabilities'; break;
    case 'apps': path = '/v1/apps'; break;
    case 'prepare-app': path = '/v1/apps/prepare'; method = 'POST'; body = {appId:input.appId}; break;
    case 'confirm-app': path = '/v1/apps/confirm'; method = 'POST'; body = {ticketId:input.ticketId,approved:input.approved === true}; break;
    case 'cancel-app': path = '/v1/apps/cancel'; method = 'POST'; body = {ticketId:input.ticketId}; break;
    case 'diagnostics': path = '/v1/capabilities/read'; method = 'POST'; body = {id:input.capabilityId}; break;
    case 'save': path = '/v1/tasks'; method = 'POST'; body = input.plan; break;
    case 'transition':
      if (!id) return response({error:'Invalid task ID'},400);
      path = '/v1/tasks/' + id + '/transition'; method = 'POST';
      body = {action:input.action,expectedVersion:input.expectedVersion,stepId:input.stepId}; break;
    case 'remove':
      if (!id || typeof input.version !== 'number' || !Number.isSafeInteger(input.version) || input.version < 1) return response({error:'Invalid task version'},400);
      path = '/v1/tasks/' + id + '?version=' + input.version; method = 'DELETE'; break;
    default: return response({error:'Unsupported operation'},400);
  }
  try {
    // Verify the expected local service before forwarding the token.
    const health = await fetch(core + '/health',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3000)});
    const state = await health.json();
    if (!health.ok || state.service !== 'nexora-jarvis' || state.phase !== 8 || state.features?.tasks !== true || state.features?.nativeExecution !== false)
      return response({error:'Start the Phase 8 secure JARVIS core on port 8082'},503);
    const result = await fetch(core + path, {
      method, headers:{Authorization:auth,...(body === undefined ? {} : {'Content-Type':'application/json'})},
      ...(body === undefined ? {} : {body:JSON.stringify(body)}),
      cache:'no-store', redirect:'error', signal:AbortSignal.timeout(125000)
    });
    return response(await result.json(),result.status);
  } catch { return response({error:'Local JARVIS unavailable or timed out. Check port 8082.'},503); }
}
