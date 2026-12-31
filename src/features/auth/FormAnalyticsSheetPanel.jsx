import React, { useState } from 'react';
import { Download, Eye, FileSpreadsheet } from 'lucide-react';
import {
  downloadFormExcelSheet,
  setFormClosedStatus,
} from '../../api/discussion';

export default function FormAnalyticsSheetPanel({
  formId,
  analytics,
  canEditForm,
  cardClass,
  subCardClass,
  mutedText,
  onReload,
  onError,
  onSuccess,
}) {
  const [viewMode, setViewMode] = useState('responses');
  const [downloading, setDownloading] = useState(false);

  const fields = analytics?.form?.fields || [];
  const visits = analytics?.visits || [];
  const responses = analytics?.responses || [];
  const sheet = analytics?.form?.sheet;

  const handleExcelDownload = async () => {
    setDownloading(true);
    if (onError) onError('');
    try {
      const filename = await downloadFormExcelSheet(
        formId,
        sheet?.filename || 'soluper-form-sheet.xlsx',
      );
      if (onSuccess) onSuccess(`Downloaded Excel sheet "${filename}".`);
    } catch (err) {
      if (onError) onError(err?.message || 'Unable to download Excel spreadsheet.');
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadCsv = () => {
    if (!analytics?.form) return;
    const header = [
      'Respondent Name',
      'Username',
      'Role',
      'Submitted At',
      ...fields.map((f) => f.label),
    ];
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = responses.map((r) => [
      r.user?.displayName || '',
      r.user?.username || '',
      r.user?.role || '',
      new Date(r.submittedAt).toISOString(),
      ...fields.map((f) => {
        const val = r.answers?.[f.id];
        return Array.isArray(val) ? val.join('; ') : val || '';
      }),
    ]);
    const csv = [header, ...rows].map((row) => row.map(escape).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${analytics.form.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-responses.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={`p-4 border space-y-4 ${subCardClass}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider">
            Visitors ({visits.length}) · Responses ({responses.length})
          </div>
          {sheet && (
            <div className={`text-[11px] mt-0.5 ${mutedText}`}>
              Linked Backend Excel Sheet: {sheet.filename} ({sheet.rowCount} rows synced)
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditForm && (
            <button
              type="button"
              onClick={() =>
                setFormClosedStatus(formId, !analytics.form.isClosed).then(onReload)
              }
              className="px-2.5 py-1 text-[11px] font-bold uppercase border border-slate-500/40 rounded-lg"
            >
              {analytics.form.isClosed ? 'Reopen Form' : 'Close Form'}
            </button>
          )}
          <button
            type="button"
            disabled={downloading}
            onClick={handleExcelDownload}
            className="px-3 py-1 text-[11px] font-bold uppercase border border-emerald-500/50 text-emerald-400 rounded-lg hover:bg-emerald-500/10 inline-flex items-center gap-1 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {downloading ? 'Preparing...' : 'Download Excel (.xlsx)'}
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="px-2.5 py-1 text-[11px] font-bold uppercase border border-amber-500/40 text-amber-500 rounded-lg inline-flex items-center gap-1"
          >
            <Download className="w-3 h-3" /> Export CSV
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          ['responses', 'Replies List'],
          ['sheet', 'Live Split Sheet'],
          ['visitors', 'Visited By'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setViewMode(key)}
            className={`px-3 py-1 text-[11px] font-bold uppercase border rounded-lg ${
              viewMode === key
                ? 'bg-amber-600 border-amber-600 text-white'
                : 'border-slate-500/30'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {viewMode === 'visitors' && (
        <div className="space-y-1.5">
          {visits.length === 0 ? (
            <p className={`text-xs ${mutedText}`}>No visits recorded yet.</p>
          ) : (
            visits.map((v) => (
              <div
                key={v.id}
                className="text-xs flex flex-wrap items-center justify-between gap-2 border-b border-current/10 pb-1"
              >
                <span>
                  <Eye className="w-3 h-3 inline mr-1 text-amber-500" />
                  {v.user?.displayName} (@{v.user?.username} · {v.user?.role})
                </span>
                <span className={v.hasReplied ? 'text-emerald-400 font-semibold' : mutedText}>
                  {v.hasReplied ? 'Replied' : 'Visited only'} · {v.visitCount}x ·{' '}
                  {new Date(v.lastVisitedAt).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {viewMode === 'responses' && (
        <div className="space-y-2">
          {responses.length === 0 ? (
            <p className={`text-xs ${mutedText}`}>No responses submitted yet.</p>
          ) : (
            responses.map((r) => (
              <div key={r.id} className={`p-3 border space-y-1 ${cardClass}`}>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                  <span>
                    {r.user?.displayName} (@{r.user?.username} · {r.user?.role})
                  </span>
                  <span className={`text-[11px] font-normal ${mutedText}`}>
                    {new Date(r.submittedAt).toLocaleString()}
                    {r.syncedToGoogle ? ' · Synced to Google Form' : ''}
                  </span>
                </div>
                {fields.map((f) => {
                  const ans = r.answers?.[f.id];
                  return (
                    <div key={f.id} className="text-xs">
                      <span className={mutedText}>{f.label}: </span>
                      <span>{Array.isArray(ans) ? ans.join(', ') : ans || '—'}</span>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      )}

      {viewMode === 'sheet' && (
        <div className="overflow-x-auto border border-current/15 rounded-xl">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-current/15 bg-amber-500/10">
                <th className="p-2 font-bold">#</th>
                <th className="p-2 font-bold">Respondent</th>
                <th className="p-2 font-bold">Role</th>
                <th className="p-2 font-bold">Submitted</th>
                {fields.map((f) => (
                  <th key={f.id} className="p-2 font-bold">
                    {f.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {responses.length === 0 ? (
                <tr>
                  <td colSpan={4 + fields.length} className={`p-3 text-center ${mutedText}`}>
                    Sheet initialized and synced — waiting for first form submission.
                  </td>
                </tr>
              ) : (
                responses.map((r, idx) => (
                  <tr key={r.id} className="border-b border-current/10">
                    <td className="p-2">{idx + 1}</td>
                    <td className="p-2 font-semibold">
                      {r.user?.displayName} (@{r.user?.username})
                    </td>
                    <td className="p-2">{r.user?.role}</td>
                    <td className="p-2 whitespace-nowrap">
                      {new Date(r.submittedAt).toLocaleString()}
                    </td>
                    {fields.map((f) => {
                      const ans = r.answers?.[f.id];
                      return (
                        <td key={f.id} className="p-2">
                          {Array.isArray(ans) ? ans.join(', ') : ans || '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
