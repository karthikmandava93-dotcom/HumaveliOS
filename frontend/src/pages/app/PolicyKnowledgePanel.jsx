import {useEffect,useRef,useState} from 'react';
import {apiRequest} from '../../lib/api';

export function PolicyKnowledgePanel({onOpenSource}){
  const [question,setQuestion]=useState(''),[result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const pending=useRef(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  function edit(value){
    pending.current?.abort();pending.current=null;setBusy(false);setQuestion(value);setResult(null);setError('');
  }
  async function search(event){
    event.preventDefault();
    if(pending.current||question.trim().length<2)return;
    const ctl=new AbortController();pending.current=ctl;setBusy(true);setError('');setResult(null);
    try{
      const response=await apiRequest('/compliance/knowledge/v1/search',{method:'POST',body:{question:question.trim()},signal:ctl.signal});
      if(ctl.signal.aborted)return;
      if(response?.schema_version!=='1.0'||response.mode!=='extractive_rules_v1'||response.scope!=='current_published_only'||
        !['matches','no_match','refine_query'].includes(response.status)||!Array.isArray(response.items)||response.items.length>5||
        response.items.some(item=>!Number.isInteger(item.policy_id)||item.policy_id<1||!Number.isInteger(item.revision)||item.revision<1||typeof item.code!=='string'||!(/^[A-Z0-9_]+$/).test(item.code)||typeof item.title!=='string'||typeof item.excerpt!=='string'||!item.excerpt.trim()||!['passage_match','heading_match'].includes(item.match_type))||
        ((response.status==='matches')!==Boolean(response.items.length)))throw Error('Policy evidence could not be verified.');
      setResult(response);
    }catch(err){if(!ctl.signal.aborted)setError(err.message||'Policy knowledge search unavailable.');}
    finally{if(pending.current===ctl){pending.current=null;setBusy(false);}}
  }
  return <section className="surface-card hr-ops-panel hcm-policy-knowledge" aria-label="Policy knowledge base">
    <h2>Policy knowledge base</h2>
    <p>Find relevant passages from current published employee policies. Results are exact excerpts, not generated legal advice or approval decisions.</p>
    <form className="hr-ops-form" onSubmit={search}>
      <label>Policy question<input className="form-input" maxLength={300} required value={question} onChange={e=>edit(e.target.value)} placeholder="e.g. How do I request emergency leave?"/></label>
      <button className="btn btn-primary" disabled={busy||question.trim().length<2} type="submit">Search policy evidence</button>
    </form>
    {busy&&<p role="status">Searching published policies…</p>}
    {error&&<p role="alert">{error}</p>}
    {result?.status==='refine_query'&&<p role="status">Use a more specific question with up to 12 meaningful terms.</p>}
    {result?.status==='no_match'&&<p role="status">No relevant published policy passage was found. Ask HR or try more specific wording.</p>}
    {result?.status==='matches'&&<div style={{display:'grid',gridTemplateColumns:'minmax(0,1fr)',gap:'.75rem'}}>
      <p><strong>Related policy evidence</strong> · {result.items.length} {result.items.length===1?'source':'sources'}</p>
      {result.items.map(source=><article className="hr-ops-comment" key={source.policy_id}>
        <strong>{source.title}</strong><p>{source.code} · Revision {source.revision}</p>
        {source.match_type==='heading_match'&&<p>Heading matched; excerpt is for reference.</p>}
        <blockquote style={{margin:'8px 0',whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{source.excerpt}</blockquote>
        <button type="button" className="btn btn-secondary" onClick={()=>onOpenSource(source)}>Open source {source.code} r{source.revision}</button>
      </article>)}
    </div>}
  </section>;
}
