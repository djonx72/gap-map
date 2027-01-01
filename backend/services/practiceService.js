import supabaseAdmin from '../lib/supabaseAdmin.js';
import { loadEvents } from '../evidence/index.js';
import { buildSessions, conceptState } from './evidence/evidenceMath.js';
import { ensureItems, toStudentItem, getHint, gradeItemAnswer, revealItem, recordServed, recordResult, reportItem } from './itemPoolService.js';
import { PRACTICE_QUESTIONS, PRACTICE_SESSIONS_PER_DAY } from '../config/engineConstants.js';
import { AiBusyError, AiUnavailableError } from '../ai/guard/aiErrors.js';
import { recordConceptProgress } from './conceptProgressService.js';

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode, publicMessage: message });
const dayStart = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString(); };

async function graphAndAllowed(studentId) {
  const [{ data: enrollments, error: ee }, { data: classes, error: ce }, { data: concepts, error: co }, { data: edges, error: pe }] = await Promise.all([
    supabaseAdmin.from('class_enrollments').select('class_id').eq('student_id', studentId),
    supabaseAdmin.from('classes').select('id, subject').is('deleted_at', null),
    supabaseAdmin.from('concepts').select('id, name, subject'),
    supabaseAdmin.from('concept_prerequisites').select('concept_id, prerequisite_id'),
  ]);
  if (ee || ce || co || pe) throw fail(500, 'Unable to load practice concepts right now.');
  const enrolled = new Set((enrollments || []).map((x) => x.class_id));
  const subjects = new Set((classes || []).filter((c) => enrolled.has(c.id)).map((c) => c.subject).filter(Boolean));
  const allowed = new Set((concepts || []).filter((c) => subjects.has(c.subject)).map((c) => c.id));
  const prereqs = new Map(); for (const e of edges || []) { if (!prereqs.has(e.concept_id)) prereqs.set(e.concept_id, []); prereqs.get(e.concept_id).push(e.prerequisite_id); }
  const walk = (id, seen = new Set()) => { for (const p of prereqs.get(id) || []) if (!seen.has(p)) { seen.add(p); allowed.add(p); walk(p, seen); } };
  for (const id of [...allowed]) walk(id);
  return { allowed, concepts: new Map((concepts || []).map((c) => [c.id, c])), prereqs };
}

async function stateAt(studentId, conceptId, at) {
  const events = await loadEvents({ studentIds: [studentId], sources: ['quiz', 'diagnostic', 'practice'] });
  const sessions = buildSessions(events.filter((e) => e.concept_id === conceptId));
  return conceptState(sessions, at ? { asOf: at } : {});
}
async function profileMap(studentId) {
  const events = await loadEvents({ studentIds: [studentId], sources: ['quiz', 'diagnostic', 'practice'] });
  const sessions = buildSessions(events);
  const map = new Map();
  for (const s of sessions) { if (!map.has(s.concept_id)) map.set(s.concept_id, []); map.get(s.concept_id).push(s); }
  return new Map([...map].map(([id, ss]) => [id, conceptState(ss)]));
}
function gapDepth(id, prereqs, states, seen = new Set()) {
  if (seen.has(id)) return 0; seen.add(id);
  const gaps = (prereqs.get(id) || []).filter((p) => states.get(p)?.level === 'gap');
  return gaps.length ? 1 + Math.max(...gaps.map((p) => gapDepth(p, prereqs, states, new Set(seen)))) : 0;
}
function deepestGap(id, prereqs, states, seen = new Set()) {
  if (seen.has(id)) return null; seen.add(id);
  const gaps = (prereqs.get(id) || []).filter((p) => states.get(p)?.level === 'gap');
  if (!gaps.length) return null;
  return gaps.map((p) => deepestGap(p, prereqs, states, new Set(seen)) || p).sort((a,b) => gapDepth(b,prereqs,states)-gapDepth(a,prereqs,states))[0];
}

export async function recommendations(studentId) {
  const g = await graphAndAllowed(studentId); const states = await profileMap(studentId);
  if (![...states.values()].some((s) => s.score !== null)) return { recommendations: [], hint: 'Take a quiz first to get personalized practice recommendations.' };
  const candidates = [...g.allowed].map((id) => ({ id, state: states.get(id) })).filter((x) => x.state && ['gap','developing'].includes(x.state.level));
  const selected = new Map();
  for (const x of candidates) { const id = x.state.level === 'gap' ? (deepestGap(x.id,g.prereqs,states) || x.id) : x.id; if (!selected.has(id)) selected.set(id, states.get(id)); }
  const list = [...selected].map(([id,s]) => ({ id, state:s, depth:gapDepth(id,g.prereqs,states) }));
  const { data: diag } = await supabaseAdmin.from('diagnostic_sessions').select('resolved_concept_id, finished_at').eq('student_id',studentId).eq('status','finished').not('resolved_concept_id','is',null).order('finished_at',{ascending:false}).limit(1).maybeSingle();
  if (diag?.resolved_concept_id && g.allowed.has(diag.resolved_concept_id) && states.has(diag.resolved_concept_id) && !selected.has(diag.resolved_concept_id)) selected.set(diag.resolved_concept_id, states.get(diag.resolved_concept_id));
  list.sort((a,b) => Number(b.id === diag?.resolved_concept_id)-Number(a.id === diag?.resolved_concept_id) || b.depth-a.depth || (a.state.score ?? 0)-(b.state.score ?? 0));
  return { recommendations: list.slice(0,3).map((x) => ({ concept_id:x.id, name:g.concepts.get(x.id)?.name ?? 'Concept', reason:x.id === diag?.resolved_concept_id ? 'Your recent diagnostic found a foundation to strengthen.' : `This builds toward ${g.concepts.get(x.id)?.name ?? 'your next topic'}.` })) };
}

async function owned(studentId, id) {
  const { data, error } = await supabaseAdmin.from('practice_sessions').select('*').eq('id',id).eq('student_id',studentId).maybeSingle();
  if (error) throw fail(500,'Unable to load practice session.'); if (!data) throw fail(404,'Practice session not found.'); return data;
}
async function itemById(id) { const { data,error } = await supabaseAdmin.from('concept_items').select('*').eq('id',id).maybeSingle(); if(error||!data) throw fail(500,'Practice item unavailable.'); return data; }
async function payload(session) {
  if (session.status === 'finished') return summary(session);
  const item = await itemById(session.item_ids[session.current_index]);
  return { session_id:session.id, status:'active', step_order:session.current_index+1, total:session.item_ids.length, item:toStudentItem(item) };
}
async function summary(session) {
  const { data: answers = [] } = await supabaseAdmin.from('practice_answers').select('verdict').eq('session_id',session.id);
  const { data: concept } = await supabaseAdmin.from('concepts').select('name').eq('id',session.concept_id).maybeSingle();
  const before = await stateAt(session.student_id,session.concept_id,session.started_at); const after = await stateAt(session.student_id,session.concept_id,session.finished_at);
  return { session_id:session.id,status:'finished',correct:answers.filter(a=>a.verdict==='correct').length,total:session.item_ids.length,concept_name:concept?.name ?? 'Concept',profile_level_before:before.level,profile_level_after:after.level,encouragement:'Every answer helps you build a stronger foundation.' };
}

export async function start(studentId, conceptId) {
  const g=await graphAndAllowed(studentId); if(!g.allowed.has(conceptId)) throw fail(400,'This concept is not available for your practice.');
  const { data: today,error:ce }=await supabaseAdmin.from('practice_sessions').select('id').eq('student_id',studentId).gte('started_at',dayStart());
  if(ce) throw fail(500,'Unable to check practice limit.'); if((today||[]).length>=PRACTICE_SESSIONS_PER_DAY) throw fail(429,"You've reached today's practice limit. Try again tomorrow.");
  const { data: prior=[] }=await supabaseAdmin.from('practice_sessions').select('id,started_at').eq('student_id',studentId).eq('concept_id',conceptId).order('started_at',{ascending:false}).limit(1);
  let easy=true; if(prior[0]) { const {data:pa=[]}=await supabaseAdmin.from('practice_answers').select('verdict').eq('session_id',prior[0].id); if(pa.length && pa.filter(a=>a.verdict==='correct').length/pa.length>=0.4) easy=false; }
  const {data:seen=[]}=await supabaseAdmin.from('practice_answers').select('item_id, practice_sessions!inner(started_at)').eq('practice_sessions.student_id',studentId).gte('practice_sessions.started_at',new Date(Date.now()-30*86400000).toISOString());
  const exclude=seen.map(x=>x.item_id); let items=await ensureItems(conceptId,{difficulty:'easy',count:easy?PRACTICE_QUESTIONS:1,excludeIds:exclude});
  if(!easy && items.length<PRACTICE_QUESTIONS) items=[...items,...await ensureItems(conceptId,{difficulty:'medium',count:PRACTICE_QUESTIONS-1,excludeIds:[...exclude,...items.map(i=>i.id)]})];
  if(items.length<PRACTICE_QUESTIONS) items=await ensureItems(conceptId,{count:PRACTICE_QUESTIONS,excludeIds:[]});
  if(items.length<PRACTICE_QUESTIONS) throw fail(503,'Practice items are temporarily unavailable.');
  const started=new Date().toISOString(); const before=await stateAt(studentId,conceptId,started);
  const {data:s,error}=await supabaseAdmin.from('practice_sessions').insert({student_id:studentId,concept_id:conceptId,item_ids:items.map(i=>i.id),current_index:0,profile_before:{level:before.level,score:before.score,as_of:started}}).select('*').single();
  if(error) throw fail(500,'Unable to start practice session.'); await recordServed(items[0].id); return payload(s);
}
export async function resume(studentId,id) { return payload(await owned(studentId,id)); }
export async function hint(studentId,id) {
  const s=await owned(studentId,id); if(s.status!=='active') throw fail(409,'Practice session is finished.'); const order=s.current_index+1;
  const item=await itemById(s.item_ids[s.current_index]); const {error}=await supabaseAdmin.from('practice_answers').upsert({session_id:id,step_order:order,item_id:item.id,verdict:'ungraded',hint_used:true,answer:null,answered_at:null},{onConflict:'session_id,step_order'});
  if(error) throw fail(500,'Unable to save hint usage.'); return getHint(item);
}
export async function answer(studentId,id,{step_order,answer}) {
  const s=await owned(studentId,id); if(step_order<=s.current_index) { const {data:old}=await supabaseAdmin.from('practice_answers').select('*').eq('session_id',id).eq('step_order',step_order).maybeSingle(); if(old) { const updated=await owned(studentId,id); return {verdict:old.verdict,...revealItem(await itemById(old.item_id)),...(updated.status==='finished'?{summary:await summary(updated)}:{next:await payload(updated)})}; } }
  if(s.status!=='active'||step_order!==s.current_index+1) throw fail(409,'This practice step is no longer current.');
  const item=await itemById(s.item_ids[s.current_index]); const {data:prior}=await supabaseAdmin.from('practice_answers').select('hint_used').eq('session_id',id).eq('step_order',step_order).maybeSingle();
  let graded; try { graded=await gradeItemAnswer(item,answer); } catch(e) { if(e instanceof AiBusyError || e instanceof AiUnavailableError || e?.statusCode===503) throw fail(503,'Grading is temporarily busy. Please try again.'); throw e; }
  const now=new Date().toISOString(); const {data:savedAnswer,error:ae}=await supabaseAdmin.from('practice_answers').upsert({session_id:id,step_order,item_id:item.id,answer,verdict:graded.verdict,hint_used:Boolean(prior?.hint_used),answered_at:now},{onConflict:'session_id,step_order'}).select('id').single(); if(ae) throw fail(500,'Unable to save your answer.');
  try { await recordConceptProgress(studentId,s.concept_id,savedAnswer?.id); }
  catch (progressError) { console.error('[practiceService.answer] Snapshot write failed:',progressError?.message || progressError); }
  await recordResult(item.id,graded.verdict==='correct'); const nextIndex=s.current_index+1; const done=nextIndex>=s.item_ids.length; const {data:updated,error:ue}=await supabaseAdmin.from('practice_sessions').update({current_index:nextIndex,status:done?'finished':'active',finished_at:done?now:null}).eq('id',id).select('*').single(); if(ue) throw fail(500,'Unable to save practice progress.');
  if(done) { const after=await stateAt(studentId,s.concept_id,now); const {data:finished,error:fe}=await supabaseAdmin.from('practice_sessions').update({profile_after:{level:after.level,score:after.score,as_of:now}}).eq('id',id).select('*').single(); if(fe) throw fail(500,'Unable to save practice summary.'); Object.assign(updated,finished); }
  else await recordServed(s.item_ids[nextIndex]);
  return {verdict:graded.verdict,...revealItem(item),...(done?{summary:await summary(updated)}:{next:await payload(updated)})};
}
export async function report(studentId,itemId,reason) { return reportItem(itemId,studentId,reason); }
