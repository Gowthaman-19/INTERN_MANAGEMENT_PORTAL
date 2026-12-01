import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, AlertTriangle, Send, ExternalLink, History } from 'lucide-react';
import { apiFetch, formatIST } from '../api';

const STATUS_BADGE = {
  approved: { bg: 'bg-emerald-100 text-emerald-800', label: 'Approved' },
  submitted: { bg: 'bg-sky-100 text-sky-800', label: 'Submitted (In Review)' },
  needs_changes: { bg: 'bg-amber-100 text-amber-800', label: 'Needs Changes' },
  not_submitted: { bg: 'bg-slate-100 text-slate-700', label: 'Not Submitted' },
};

export default function StudentDashboard() {
  const [dashboard, setDashboard] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [selectedTask, setSelectedTask] = useState(null);
  const [githubUrl, setGithubUrl] = useState('');
  const [screenshot1, setScreenshot1] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadAll() {
    try {
      const [dash, tk] = await Promise.all([
        apiFetch('/api/student/dashboard'),
        apiFetch('/api/student/tasks'),
      ]);
      setDashboard(dash);
      setTasks(tk.tasks);
      if (tk.tasks.length > 0 && !selectedTask) {
        setSelectedTask(tk.tasks[0]);
      } else if (selectedTask) {
        const updated = tk.tasks.find((t) => t.assignment_id === selectedTask.assignment_id);
        if (updated) setSelectedTask(updated);
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!selectedTask) return;
    setError('');
    setNotice('');
    try {
      const res = await apiFetch(`/api/student/tasks/${selectedTask.assignment_id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          github_url: githubUrl,
          screenshot_urls: screenshot1 ? [screenshot1] : [],
          notes,
        }),
      });
      setNotice(res.message);
      setGithubUrl('');
      setScreenshot1('');
      setNotes('');
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  if (!dashboard) {
    return <div className="text-sm text-slate-500">Loading your dashboard...</div>;
  }

  const { profile, stats } = dashboard;

  return (
    <div className="space-y-6">
      {/* Profile & Summary Banner */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">{profile.name}</h1>
            <span className="px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-mono text-xs font-semibold">
              {profile.intern_id}
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Batch: <span className="font-medium text-slate-700">{profile.batch_name || 'Unassigned'}</span> • Mentor:{' '}
            <span className="font-medium text-slate-700">{profile.mentor_name || 'Unassigned'}</span>
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <MiniStat label="Approved" value={`${stats.approved}/${stats.totalAssigned}`} tone="emerald" />
          <MiniStat label="In Review" value={stats.submitted} tone="sky" />
          <MiniStat label="Needs Changes" value={stats.needsChanges} tone="amber" />
          <MiniStat label="Overdue" value={stats.overdue} tone="rose" />
        </div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}
      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Task List */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2 h-fit">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 px-2 pb-1">
            My Daily Tasks ({tasks.length})
          </h2>
          {tasks.length === 0 ? (
            <p className="text-sm text-slate-500 px-2">No tasks assigned yet.</p>
          ) : (
            tasks.map((t) => {
              const active = selectedTask?.assignment_id === t.assignment_id;
              const badge = STATUS_BADGE[t.status] || STATUS_BADGE.not_submitted;
              return (
                <button
                  key={t.assignment_id}
                  onClick={() => setSelectedTask(t)}
                  className={`w-full text-left p-3 rounded-lg border transition cursor-pointer ${
                    active
                      ? 'border-indigo-500 bg-indigo-50/50'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-slate-500">Task #{t.task_number}</span>
                    <div className="flex items-center gap-1">
                      {t.is_overdue && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-100 text-rose-700">
                          Overdue
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${badge.bg}`}>
                        {badge.label}
                      </span>
                    </div>
                  </div>
                  <div className="font-medium text-slate-900 mt-1 text-sm">{t.title}</div>
                  <div className="text-xs text-slate-500 mt-1">Due: {formatIST(t.due_at)}</div>
                </button>
              );
            })
          )}
        </div>

        {/* Selected Task Detail & Submission */}
        <div className="lg:col-span-2 space-y-6">
          {selectedTask ? (
            <>
              <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono text-indigo-600 font-semibold">
                      TASK #{selectedTask.task_number}
                    </div>
                    <h2 className="text-xl font-bold text-slate-900 mt-0.5">{selectedTask.title}</h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Assigned by {selectedTask.mentor_name} • Due {formatIST(selectedTask.due_at)}
                    </p>
                  </div>
                  {selectedTask.is_overdue && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-700">
                      <AlertTriangle className="w-3.5 h-3.5" /> Overdue (Late submission allowed)
                    </span>
                  )}
                </div>

                <p className="text-sm text-slate-700">{selectedTask.description}</p>

                {selectedTask.instructions && (
                  <div className="bg-slate-50 rounded-lg p-4 border border-slate-200">
                    <div className="text-xs font-semibold uppercase text-slate-500 mb-1.5">Instructions</div>
                    <pre className="text-sm text-slate-700 whitespace-pre-wrap font-sans">
                      {selectedTask.instructions}
                    </pre>
                  </div>
                )}

                {selectedTask.status !== 'approved' ? (
                  <form onSubmit={handleSubmit} className="pt-4 border-t border-slate-200 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-800">
                      {selectedTask.submissions.length > 0 ? 'Resubmit Work' : 'Submit Your Work'}
                    </h3>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        GitHub Repository URL *
                      </label>
                      <input
                        type="url"
                        required
                        value={githubUrl}
                        onChange={(e) => setGithubUrl(e.target.value)}
                        placeholder="https://github.com/username/repo"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Output Screenshot URL (optional)
                      </label>
                      <input
                        type="url"
                        value={screenshot1}
                        onChange={(e) => setScreenshot1(e.target.value)}
                        placeholder="https://..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Brief summary of what you built..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                      {selectedTask.submissions.length > 0 ? 'Submit New Attempt' : 'Submit Task'}
                    </button>
                  </form>
                ) : (
                  <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" />
                    This task has been approved by your mentor!
                  </div>
                )}
              </div>

              {/* Submission History */}
              <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
                <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                  <History className="w-4 h-4 text-slate-500" />
                  Submission History ({selectedTask.submissions.length})
                </h3>
                {selectedTask.submissions.length === 0 ? (
                  <p className="text-sm text-slate-500">No submissions yet for this task.</p>
                ) : (
                  <div className="space-y-3">
                    {selectedTask.submissions.map((s) => (
                      <div key={s.id} className="rounded-lg border border-slate-200 p-4 space-y-2 text-sm">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800">Attempt #{s.attempt_number}</span>
                          <span className="text-xs text-slate-500">{formatIST(s.submitted_at)}</span>
                        </div>
                        <a
                          href={s.github_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-indigo-600 hover:underline text-xs font-medium"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> {s.github_url}
                        </a>
                        {s.notes && <p className="text-slate-600 text-xs">{s.notes}</p>}
                        {s.mentor_feedback && (
                          <div className="bg-amber-50 border border-amber-200 rounded p-2.5 text-xs text-amber-900">
                            <span className="font-semibold">Mentor Feedback:</span> {s.mentor_feedback}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              Select a task on the left to view instructions and submit your work.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MiniStat({ label, value, tone }) {
  const tones = {
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    sky: 'bg-sky-50 text-sky-700 border-sky-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    rose: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  return (
    <div className={`px-3.5 py-2 rounded-lg border text-center min-w-[84px] ${tones[tone]}`}>
      <div className="text-lg font-bold leading-tight">{value}</div>
      <div className="text-[11px] font-medium">{label}</div>
    </div>
  );
}
