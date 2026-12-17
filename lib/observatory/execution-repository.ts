import 'server-only';
import {createHash} from 'node:crypto';
import {canonicalExecutionJson,digestExecutionSubmission,type Access,type ExecutionContext,type ExecutionReview,type ExecutionClaim,type ExecutionSubmit,type Recovery,type ExecutionFence} from './execution-route';
interface Client{rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:{message:string}|null}>}
export function createExecutionRepository(client:Client){
 async function call(name:string,args:Record<string,unknown>){const {data,error}=await client.rpc(name,args);if(error){const code=['FORBIDDEN','VERSION_CONFLICT','IDEMPOTENCY_CONFLICT','INVALID_TRANSITION','SNAPSHOT_DRIFT','REVIEWER_CHANGED','EVIDENCE_REQUIRED','DIGEST_MISMATCH','DEPENDENCIES_NOT_DONE','CLAIM_CONFLICT','CLAIM_EXPIRED','CLAIM_OWNER_MISMATCH','CLAIM_VERSION_CONFLICT','CLAIM_NOT_ELIGIBLE','CLAIM_REWORK_RECONCILIATION_REQUIRED','OPERATION_FENCED','FENCE_CONFLICT'].find(c=>error.message.includes(c));throw Error(code??'UNAVAILABLE');}return data;}
 const args=(a:Access)=>({p_agent_id:a.agentId,p_is_project_owner:a.isProjectOwner,p_project_key:a.projectKey,p_work_item_id:a.id});
 async function read(a:Access):Promise<ExecutionContext>{const data=await call('read_concerto_execution_context',args(a));if(!data||typeof data!=='object'||!Array.isArray((data as ExecutionContext).items))throw Error('UNAVAILABLE');return data as ExecutionContext;}
 async function custody(kind:'claim'|'submit',a:Access&{mutation:ExecutionClaim|ExecutionSubmit}){const fingerprint=createHash('sha256').update(canonicalExecutionJson({kind,agentId:a.agentId,id:a.id,projectKey:a.projectKey,...a.mutation})).digest('hex');return call('apply_concerto_execution_custody',{...args(a),p_kind:kind,p_mutation:a.mutation,p_request_fingerprint:fingerprint});}
 return {read,async resume(a:Access&{mutation:Recovery}){
  const m=a.mutation;
  const fingerprint=createHash('sha256').update(canonicalExecutionJson({kind:'claim',agentId:m.operationAgentId,id:a.id,projectKey:a.projectKey,...m.originalClaim})).digest('hex');
  return call('authorize_concerto_resume',{...args(a),p_mutation:m,p_request_fingerprint:fingerprint});
 },async fence(a:Access&{mutation:ExecutionFence}){const m=a.mutation;const fingerprint=createHash('sha256').update(canonicalExecutionJson({kind:'claim',agentId:m.operationAgentId,id:a.id,projectKey:a.projectKey,...m.originalClaim})).digest('hex');return call('fence_concerto_execution_claim',{...args(a),p_mutation:m,p_request_fingerprint:fingerprint});},async custody(a:Access&{mutation:ExecutionClaim}){const fingerprint=createHash('sha256').update(canonicalExecutionJson({kind:'claim',agentId:a.agentId,id:a.id,projectKey:a.projectKey,...a.mutation})).digest('hex');return call('read_concerto_execution_custody',{...args(a),p_mutation:a.mutation,p_request_fingerprint:fingerprint});},claim:(a:Access&{mutation:ExecutionClaim})=>custody('claim',a),submit:(a:Access&{mutation:ExecutionSubmit})=>custody('submit',a),async review(a:Access&{mutation:ExecutionReview}){const m=a.mutation;const requestFingerprint=createHash('sha256').update(canonicalExecutionJson({agentId:a.agentId,id:a.id,projectKey:a.projectKey,...m})).digest('hex');
 const receipt=await call('read_observatory_agent_work_item_operation',{p_agent_id:a.agentId,p_is_project_owner:a.isProjectOwner,p_project_ref:a.projectKey,p_idempotency_key:m.idempotencyKey,p_operation_agent_id:a.agentId}) as {requestFingerprint:string;workItemId:string;result:unknown}|null;
 if(receipt){if(receipt.requestFingerprint!==requestFingerprint||receipt.workItemId!==a.id)throw Error('IDEMPOTENCY_CONFLICT');return receipt.result;}
 const context=await read(a);const item=context.items.find(i=>i.id===a.id);if(!item)throw Error('FORBIDDEN');
 // SQL checks exact replay first. A changed current version is deliberately sent
 // through so an already-applied operation can return its original receipt.
 const digest=digestExecutionSubmission(a.id,item.version,item.evidence);
 return call('apply_concerto_execution_review',{...args(a),p_mutation:m,p_request_fingerprint:requestFingerprint,p_evidence_snapshot:item.evidence,p_computed_digest:digest});}};
}
