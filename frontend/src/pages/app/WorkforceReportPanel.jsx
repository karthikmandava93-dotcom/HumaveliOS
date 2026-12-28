import { useState } from 'react';
import { Download } from 'lucide-react';
import { reportSections, reportRows, reportCsv, reportTemplateStorageKey, loadReportTemplates, normalizeReportTemplates, MAX_REPORT_TEMPLATES } from '../../lib/workforceReport';

export function WorkforceReportPanel({ analytics, role, userId, stale = false }) {
  const available = reportSections(analytics, role);
  const [selected, setSelected] = useState(['workforce']);
  const [error, setError] = useState('');
  const rows = reportRows(available, selected);
  const storageKey = reportTemplateStorageKey(userId, role);
  const [templates, setTemplates] = useState(() => {
    try { return loadReportTemplates(window.localStorage, storageKey, role); } catch { return []; }
  });
  const [templateName, setTemplateName] = useState('');
  const [chosenTemplate, setChosenTemplate] = useState('');
  const [templateNotice, setTemplateNotice] = useState('');
  const currentKeys = available.filter(section => selected.includes(section.key)).map(section => section.key);
  const activeTemplate = templates.find(template => template.name === chosenTemplate);
  const trimmedName = templateName.trim();
  const nameExists = templates.some(template => template.name.toLowerCase() === trimmedName.toLowerCase());

  function persistTemplates(next, message) {
    try {
      const clean = normalizeReportTemplates(next, role);
      window.localStorage.setItem(storageKey, JSON.stringify(clean));
      setTemplates(clean);
      setTemplateNotice(message);
      setError('');
      return true;
    } catch {
      setError('Templates could not be saved on this browser. Your report selection is unchanged.');
      return false;
    }
  }

  function saveTemplate() {
    if (!storageKey || !trimmedName || nameExists || !currentKeys.length || templates.length >= MAX_REPORT_TEMPLATES) return;
    if (persistTemplates([...templates, {name:trimmedName, keys:currentKeys}], 'Template saved on this browser.')) {
      setChosenTemplate(trimmedName);
      setTemplateName('');
    }
  }

  function applyTemplate() {
    if (!activeTemplate) return;
    const keys = available.filter(section => activeTemplate.keys.includes(section.key)).map(section => section.key);
    setSelected(keys);
    setTemplateNotice(keys.length === activeTemplate.keys.length ? 'Template applied to current analytics.' : 'Template applied; unavailable sections were skipped.');
  }

  function deleteTemplate() {
    if (activeTemplate && persistTemplates(templates.filter(template => template.name !== chosenTemplate), 'Template removed.')) setChosenTemplate('');
  }

  function download() {
    if (stale || !rows.length) return;
    setError('');
    let url;
    let link;
    try {
      url = URL.createObjectURL(new Blob([reportCsv(rows)], { type: 'text/csv;charset=utf-8' }));
      link = document.createElement('a');
      link.href = url;
      link.download = 'humavelios-workforce-report-' + new Date().toISOString().slice(0, 10) + '.csv';
      document.body.appendChild(link);
      link.click();
    } catch {
      setError('Could not download the report. Please try again.');
    } finally {
      link?.remove();
      if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  if (!available.length) return null;
  return (
    <section className="surface-card" aria-labelledby="workforce-report-title" style={{ padding: '1.4rem', display: 'grid', gap: '1rem', minWidth: 0 }}>
      <div>
        <h2 id="workforce-report-title" style={{ fontSize: '1.1rem' }}>Workforce report builder</h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem' }}>
          Choose aggregate metrics from the current analytics snapshot. {role === 'manager' ? 'Direct reports only.' : 'Uses your existing analytics access.'} No individual employee records are included.
        </p>
      </div>
      {stale&&<p>Export unavailable until analytics refresh succeeds. Your report selection is preserved.</p>}
      <fieldset style={{ margin: 0, minWidth: 0, border: 0, padding: 0 }}>
        <legend style={{ fontWeight: 600, marginBottom: '0.5rem' }}>Report sections</legend>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem 1.3rem' }}>
          {available.map(({ key, label }) => (
            <label key={key} style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', fontSize: '0.86rem' }}>
              <input type="checkbox" checked={selected.includes(key)} onChange={e => {
                const checked = e.target.checked;
                setSelected(previous => checked ? [...previous, key] : previous.filter(item => item !== key));
              }} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelected(available.map(section => section.key))}>Select all</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelected([])}>Clear selection</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={download} disabled={stale||!rows.length}><Download size={16} aria-hidden="true" /> Download CSV</button>
      </div>
      {storageKey && <section aria-label="Saved report templates" style={{display:'grid',gap:'0.65rem',minWidth:0}}>
        <h3 style={{fontSize:'0.95rem'}}>Saved report templates</h3>
        <p style={{fontSize:'0.8rem',color:'var(--text-secondary)'}}>Save section selections on this browser for this account and role. Report data is not saved. Scheduled reports are not included.</p>
        <label className="form-label">Template name
          <input className="form-input" maxLength={48} value={templateName} onChange={e=>{setTemplateName(e.target.value);setTemplateNotice('');}} placeholder="e.g. Monthly workforce" />
        </label>
        <button className="btn btn-secondary btn-sm" type="button" disabled={!trimmedName || nameExists || !currentKeys.length || templates.length >= MAX_REPORT_TEMPLATES} onClick={saveTemplate}>Save report template</button>
        {nameExists && <small>A template with this name already exists.</small>}
        {templates.length >= MAX_REPORT_TEMPLATES && <small>Maximum 10 templates. Remove one before saving another.</small>}
        <label className="form-label">Saved template
          <select className="form-select" value={chosenTemplate} onChange={e=>{setChosenTemplate(e.target.value);setTemplateNotice('');}}>
            <option value="">Select a template</option>
            {templates.map(template=><option key={template.name} value={template.name}>{template.name}</option>)}
          </select>
        </label>
        <div style={{display:'flex',flexWrap:'wrap',gap:'0.5rem'}}>
          <button className="btn btn-secondary btn-sm" type="button" disabled={!activeTemplate} onClick={applyTemplate}>Apply template</button>
          <button className="btn btn-secondary btn-sm" type="button" disabled={!activeTemplate} onClick={deleteTemplate}>Remove template</button>
        </div>
        {templateNotice && <p aria-live="polite" style={{fontSize:'0.85rem'}}>{templateNotice}</p>}
      </section>}
      {error && <p role="alert" className="app-alert app-alert--error">{error}</p>}
      <p role="status" style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>{rows.length} report rows selected</p>
      {rows.length ? (
        <div role="region" aria-label="Report preview" tabIndex={0} style={{ overflow: 'auto', maxHeight: '22rem', minWidth: 0 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.86rem' }}>
            <thead><tr>{['Section', 'Metric', 'Value', 'Unit'].map(label => <th key={label} scope="col" style={{ padding: '0.55rem', background: 'var(--bg-page)' }}>{label}</th>)}</tr></thead>
            <tbody>{rows.map((row, index) => <tr key={index}>{[row.section, row.metric, row.value, row.unit].map((value, i) => <td key={i} style={{ padding: '0.55rem', overflowWrap: 'anywhere', borderBottom: '1px solid var(--bg-page)' }}>{value}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>Select at least one section to preview and export a report.</p>}
    </section>
  );
}
