import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, AlertCircle, Plus, ExternalLink, Send } from 'lucide-react';
import { apiFetch, formatIST } from '../api';

const CELL_STYLES = {
  approved: { bg: 'bg-emerald-100 text-emerald-800 border-emerald-200', label: 'Approved' },
  submitted: { bg: 'bg-sky-100 text-sky-800 border-sky-200', label: 'Submitted' },
  needs_changes: { bg: 'bg-amber-100 text-amber-800 border-amber-200', label: 'Changes' },
  not_submitted: { bg: 'bg-slate-100 text-slate-600 border-slate-200', label: 'Pending' },
  overdue: { bg: 'bg-rose-100 text-rose-800 border-rose-200 font-semibold', label: 'Overdue' },
};

export default function MentorDashboard() {
  const [tab, setTab] = useState('tracking');
  const [tracking, setTracking] = useState({ students: [], tasks: [], cellMap: {}, overdueList: [] });
  const [submissions, setSubmissions] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [students, setStudents] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Review state
  const [feedbackMap, setFeedbackMap] = useState({});

  // Create task form
  const [taskForm, setTaskForm] = useState({
    task_number: 4,
    title: '',
    description: '',
    instructions: '',
    release_at: '',
    due_at: '',
    status: 'published',
    target_mode: 'all',
    student_ids: [],
  });

  async function loadAll() {
    try {
      const [tr, sub, tk, st] = await Promise.all([
        apiFetch('/api/mentor/tracking'),
        apiFetch('/api/mentor/submissions'),
        apiFetch('/api/mentor/tasks'),
        apiFetch('/api/mentor/students'),
      ]);
      setTracking(tr);
      setSubmissions(sub.submissions);
      setTasks(tk.tasks);
      setStudents(st.students);
      if (tk.tasks.length > 0) {
        const maxNum = Math.max(...tk.tasks.map((t) => t.task_number));
        setTaskForm((prev) => ({ ...prev, task_number: maxNum + 1 }));
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleReview(assignmentId, decision) {
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/mentor/assignments/${assignmentId}/review`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          feedback: feedbackMap[assignmentId] || '',
        }),
      });
      setNotice(`Submission marked as ${decision.replace('_', ' ')}`);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCreateTask(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await apiFetch('/api/mentor/tasks', {
        method: 'POST',
        body: JSON.stringify({
          ...taskForm,
          task_number: Number(taskForm.task_number),
          release_at: taskForm.release_at || new Date().toISOString(),
          due_at: new Date(taskForm.due_at).toISOString(),
        }),
      });
      setNotice(`Task #${res.task.task_number} created and assigned to ${res.assigned_count} student(s)`);
      setTaskForm((prev) => ({
        ...prev,
        title: '',
        description: '',
        instructions: '',
        due_at: '',
        student_ids: [],
      }));
      setTab('tracking');
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handlePublish(taskId) {
    try {
      await apiFetch(`/api/mentor/tasks/${taskId}/publish`, { method: 'PATCH' });
      setNotice('Task published');
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  function toggleStudentSelection(id) {
    setTaskForm((prev) => {
      const exists = prev.student_ids.includes(id);
      return {
        ...prev,
        student_ids: exists ? prev.student_ids.filter((x) => x !== id) : [...prev.student_ids, id],
      };
    });
  }

  const pendingReviewCount = submissions.filter((s) => s.assignment_status === 'submitted').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Mentor Workspace</h1>
          <p className="text-sm text-slate-500">Track assigned interns, publish tasks, and review submissions</p>
        </div>
        <div className="flex flex-wrap gap-2 bg-white p-1 rounded-xl border border-slate-200 shadow-xs">
          {[
            ['tracking', 'Tracking Matrix'],
            ['reviews', `Reviews (${pendingReviewCount})`],
            ['tasks', 'Tasks & Create'],
            ['students', `My Interns (${students.length})`],
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition cursor-pointer ${
                tab === key ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}
      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      {tab === 'tracking' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-base font-semibold text-slate-800">Student-Wise Task Matrix</h2>
              <div className="flex flex-wrap gap-2 text-xs">
                {Object.entries(CELL_STYLES).map(([k, v]) => (
                  <span key={k} className={`px-2 py-0.5 rounded border ${v.bg}`}>
                    {v.label}
                  </span>
                ))}
                <span className="px-2 py-0.5 rounded border border-slate-200 text-slate-400">— Not Assigned</span>
              </div>
            </div>

            {tracking.students.length === 0 ? (
              <p className="text-sm text-slate-500">No students are currently assigned to you.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="py-2.5 pr-4">Intern</th>
                      {tracking.tasks.map((t) => (
                        <th key={t.id} className="py-2.5 px-2 text-center min-w-[100px]" title={t.title}>
                          <div>Task {t.task_number}</div>
                          <div className="font-normal text-[10px] text-slate-400 truncate max-w-[110px]">
                            {t.title}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tracking.students.map((st) => (
                      <tr key={st.id}>
                        <td className="py-3 pr-4">
                          <div className="font-medium text-slate-900">{st.name}</div>
                          <div className="text-xs font-mono text-slate-500">{st.intern_id}</div>
                        </td>
                        {tracking.tasks.map((t) => {
                          const cell = tracking.cellMap[`${st.id}_${t.id}`];
                          if (!cell) {
                            return (
                              <td key={t.id} className="py-3 px-2 text-center text-slate-300 font-medium">
                                —
                              </td>
                            );
                          }
                          const style = CELL_STYLES[cell.status] || CELL_STYLES.not_submitted;
                          return (
                            <td key={t.id} className="py-3 px-2 text-center">
                              <span
                                className={`inline-block px-2.5 py-1 rounded-md text-xs border ${style.bg}`}
                              >
                                {style.label}
                                {cell.is_late ? ' (Late)' : ''}
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="text-base font-semibold text-slate-800 mb-3 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-500" />
              Overdue List ({tracking.overdueList.length})
            </h2>
            {tracking.overdueList.length === 0 ? (
              <p className="text-sm text-slate-500">All assigned tasks are on track!</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {tracking.overdueList.map((o) => (
                  <div key={o.assignment_id} className="py-2.5 flex items-center justify-between text-sm">
                    <div>
                      <span className="font-medium text-slate-900">{o.student_name}</span>{' '}
                      <span className="text-xs font-mono text-slate-500">({o.intern_id})</span> — Task #{o.task_number}:{' '}
                      {o.task_title}
                    </div>
                    <span className="text-xs font-semibold text-rose-600 bg-rose-50 px-2.5 py-1 rounded-full">
                      {o.days_overdue}d overdue
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'reviews' && (
        <div className="space-y-4">
          {submissions.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              No student submissions yet.
            </div>
          ) : (
            submissions.map((sub) => (
              <div key={sub.assignment_id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono text-slate-500">
                      {sub.intern_id} • Attempt #{sub.attempt_number}
                      {sub.is_late ? ' • Late Submission' : ''}
                    </div>
                    <h3 className="text-base font-semibold text-slate-900">
                      {sub.student_name} — Task #{sub.task_number}: {sub.task_title}
                    </h3>
                    <div className="text-xs text-slate-500">Submitted: {formatIST(sub.submitted_at)}</div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                      (CELL_STYLES[sub.assignment_status] || CELL_STYLES.submitted).bg
                    }`}
                  >
                    {(CELL_STYLES[sub.assignment_status] || CELL_STYLES.submitted).label}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <a
                    href={sub.github_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-indigo-600 hover:underline font-medium"
                  >
                    <ExternalLink className="w-4 h-4" />
                    {sub.github_url}
                  </a>
                  {sub.screenshot_urls.map((url, idx) => (
                    <a
                      key={idx}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
                    >
                      Screenshot {idx + 1}
                    </a>
                  ))}
                </div>

                {sub.notes && (
                  <p className="text-sm text-slate-600 bg-slate-50 rounded-lg p-3 border border-slate-100">
                    {sub.notes}
                  </p>
                )}

                {sub.mentor_feedback && (
                  <div className="text-xs text-slate-600">
                    <span className="font-semibold">Previous feedback:</span> {sub.mentor_feedback}
                  </div>
                )}

                <div className="pt-2 flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={feedbackMap[sub.assignment_id] ?? ''}
                    onChange={(e) => setFeedbackMap({ ...feedbackMap, [sub.assignment_id]: e.target.value })}
                    placeholder="Write feedback for the student (required if requesting changes)..."
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    onClick={() => handleReview(sub.assignment_id, 'approved')}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Approve
                  </button>
                  <button
                    onClick={() => handleReview(sub.assignment_id, 'needs_changes')}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-sm font-medium cursor-pointer"
                  >
                    <Clock className="w-4 h-4" /> Request Changes
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'tasks' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleCreateTask} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 h-fit">
            <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
              <Plus className="w-4 h-4 text-indigo-600" /> Create Task
            </h2>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Task #</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={taskForm.task_number}
                  onChange={(e) => setTaskForm({ ...taskForm, task_number: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
                <select
                  value={taskForm.status}
                  onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="published">Publish Now / On Release</option>
                  <option value="draft">Save as Draft</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Title</label>
              <input
                type="text"
                required
                value={taskForm.title}
                onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                placeholder="e.g. Build Login Form with Validation"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
              <textarea
                required
                rows={2}
                value={taskForm.description}
                onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Instructions</label>
              <textarea
                rows={3}
                value={taskForm.instructions}
                onChange={(e) => setTaskForm({ ...taskForm, instructions: e.target.value })}
                placeholder="Step-by-step instructions..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Release At (optional)</label>
                <input
                  type="datetime-local"
                  value={taskForm.release_at}
                  onChange={(e) => setTaskForm({ ...taskForm, release_at: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Due Date *</label>
                <input
                  type="datetime-local"
                  required
                  value={taskForm.due_at}
                  onChange={(e) => setTaskForm({ ...taskForm, due_at: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Assign To</label>
              <select
                value={taskForm.target_mode}
                onChange={(e) => setTaskForm({ ...taskForm, target_mode: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="all">All My Assigned Interns ({students.length})</option>
                <option value="individual">Select Individual Interns</option>
              </select>
            </div>

            {taskForm.target_mode === 'individual' && (
              <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg p-2.5 space-y-1.5">
                {students.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={taskForm.student_ids.includes(s.id)}
                      onChange={() => toggleStudentSelection(s.id)}
                    />
                    <span>{s.name}</span>
                    <span className="text-xs font-mono text-slate-400">{s.intern_id}</span>
                  </label>
                ))}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4" /> Create Task
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-800">Created Tasks ({tasks.length})</h2>
            <div className="divide-y divide-slate-100">
              {tasks.map((t) => (
                <div key={t.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs bg-slate-100 px-2 py-0.5 rounded">#{t.task_number}</span>
                      <span className="font-semibold text-slate-900">{t.title}</span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full ${
                          t.status === 'published'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {t.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      Due: {formatIST(t.due_at)} • Assigned: {t.assigned_count} • Approved: {t.approved_count}
                    </div>
                  </div>
                  {t.status === 'draft' && (
                    <button
                      onClick={() => handlePublish(t.id)}
                      className="text-xs px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                    >
                      Publish
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'students' && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-base font-semibold text-slate-800 mb-4">Assigned Interns</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {students.map((s) => (
              <div key={s.id} className="rounded-lg border border-slate-200 p-4">
                <div className="font-semibold text-slate-900">{s.name}</div>
                <div className="text-xs font-mono text-indigo-600 mt-0.5">{s.intern_id}</div>
                <div className="text-xs text-slate-500 mt-1">{s.email}</div>
                <div className="text-xs text-slate-500 mt-2">Batch: {s.batch_name || 'Unassigned'}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
