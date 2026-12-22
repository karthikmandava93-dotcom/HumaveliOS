import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';

const CRITERIA = [
  ['role_knowledge', 'Role knowledge'],
  ['problem_solving', 'Problem solving'],
  ['communication', 'Job-related communication'],
  ['practical_demonstration', 'Practical demonstration'],
];
const EMPTY = Object.fromEntries(CRITERIA.map(([key]) => [key, 0]));
const LABELS = ['Not assessed', '1 — Limited evidence', '2 — Developing', '3 — Meets expectations', '4 — Strong evidence', '5 — Exceptional evidence'];
const PAGE_SIZE = 20;

export default function InterviewScorecardsPanel({ candidateId }) {
  const [open, setOpen] = useState(false);
  return <section style={{marginTop: 16, marginBottom: 16}}>
    <button type="button" className="btn btn-secondary" aria-expanded={open} onClick={() => setOpen(value => !value)}>Interview scorecards</button>
    {open && <Scorecards candidateId={candidateId} />}
  </section>;
}

function Scorecards({ candidateId }) {
  const [data, setData] = useState(null);
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [round, setRound] = useState('');
  const [ratings, setRatings] = useState(EMPTY);
  const [evidence, setEvidence] = useState('');
  const [saving, setSaving] = useState(false);
  const endpoint = '/candidates/' + candidateId + '/interview-scorecards';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiRequest(endpoint + '?offset=' + page * PAGE_SIZE + '&limit=' + PAGE_SIZE)
      .then(result => { if (active) setData(result); })
      .catch(err => { if (active) { setData(null); setError(err.message || 'Unable to load scorecards.'); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [endpoint, page, revision]);

  const ownRounds = data?.own_rounds || [];
  const available = Array.from({length:10}, (_, i) => i + 1).filter(n => !ownRounds.includes(n));
  const ready = !loading && !saving && available.includes(Number(round)) &&
    Object.values(ratings).some(v => v > 0) && evidence.trim().length >= 10 && evidence.trim().length <= 2000;

  async function submit(event) {
    event.preventDefault();
    if (!ready || !data?.can_submit) return;
    setSaving(true); setError(''); setNotice('');
    try {
      await apiRequest(endpoint, {
        method: 'POST',
        body: { round_number: Number(round), ...ratings, evidence: evidence.trim() },
      });
      setRound(''); setRatings(EMPTY); setEvidence('');
      setNotice('Interview scorecard recorded.');
      setLoading(true); setPage(0); setRevision(value => value + 1);
    } catch (err) { setError(err.message || 'Unable to record scorecard.'); }
    finally { setSaving(false); }
  }

  return <section aria-label="Interview scorecard workspace" style={{marginTop:12, minWidth:0, overflowWrap:'anywhere'}}>
    <h3>Interview feedback</h3>
    <p>Record job-related observations only. Scorecards are permanent, one per HR reviewer per round, and do not change the hiring stage.</p>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {loading ? <p role="status">Loading scorecards…</p> : !data ? <button type="button" className="btn btn-secondary" onClick={() => setRevision(value => value+1)}>Retry</button> : <>
      {data.can_submit && available.length > 0 ? <form onSubmit={submit}>
        <div className="form-field">
          <label className="form-label">Interview round
            <select className="form-select" value={round} onChange={e=>setRound(e.target.value)} disabled={saving} required>
              <option value="">Select round</option>
              {available.map(n=><option key={n} value={n}>Round {n}</option>)}
            </select>
          </label>
        </div>
        {CRITERIA.map(([key,label])=><div className="form-field" key={key}>
          <label className="form-label">{label}
            <select className="form-select" value={ratings[key]} onChange={e=>setRatings(old=>({...old,[key]:Number(e.target.value)}))} disabled={saving}>
              {LABELS.map((name,i)=><option key={i} value={i}>{name}</option>)}
            </select>
          </label>
        </div>)}
        <div className="form-field">
          <label className="form-label">Job-related evidence
            <textarea className="form-input" rows={4} minLength={10} maxLength={2000} value={evidence} onChange={e=>setEvidence(e.target.value)} disabled={saving} required />
          </label>
          <small>{evidence.length}/2000 characters. Do not include sensitive personal or protected characteristics.</small>
        </div>
        <button type="submit" className="btn btn-primary" disabled={!ready}>{saving ? 'Recording…' : 'Record scorecard'}</button>
      </form> : <p>{data.can_submit ? 'You have recorded every available interview round.' : 'New scorecards can only be recorded in the Interview stage.'}</p>}
      <h3 style={{marginTop:16}}>Recorded scorecards</h3>
      {data.records.length === 0 && <p>No scorecards recorded.</p>}
      {data.records.map(record=><article key={record.id} className="surface-card" style={{padding:12, marginBottom:10, minWidth:0}}>
        <strong>Round {record.round_number}{record.own_review ? ' · Your scorecard' : ''}</strong>
        <p>{record.reviewer} · {new Date(record.created_at).toLocaleString()}</p>
        {CRITERIA.map(([key,label])=><div key={key}><strong>{label}: </strong>{LABELS[record.ratings[key]] || 'Not assessed'}</div>)}
        <p style={{whiteSpace:'pre-wrap'}}>{record.evidence}</p>
      </article>)}
      {(page > 0 || data.has_more) && <div className="ats-tabs">
        <button type="button" className="btn btn-secondary" disabled={page===0 || saving} onClick={()=>setPage(n=>n-1)}>Previous scorecards</button>
        <button type="button" className="btn btn-secondary" disabled={!data.has_more || saving} onClick={()=>setPage(n=>n+1)}>Next scorecards</button>
      </div>}
    </>}
  </section>;
}
