import { useEffect, useState } from 'react';
import { Users, Layers, ClipboardList, AlertTriangle, Plus, UserCheck } from 'lucide-react';
import { apiFetch, formatIST } from '../api';

export default function AdminDashboard() {
  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [batches, setBatches] = useState([]);
  const [tasksData, setTasksData] = useState({ tasks: [], overdueList: [] });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Forms
  const [newBatch, setNewBatch] = useState({ name: '', start_date: '', end_date: '' });
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    password: '',
    role: 'student',
    batch_id: '',
    mentor_id: '',
  });
  const [assignModal, setAssignModal] = useState(null);

  async function loadAll() {
    try {
      const [ov, us, ba, tk] = await Promise.all([
        apiFetch('/api/admin/overview'),
        apiFetch('/api/admin/users'),
        apiFetch('/api/admin/batches'),
        apiFetch('/api/admin/tasks'),
      ]);
      setOverview(ov);
      setUsers(us.users);
      setBatches(ba.batches);
      setTasksData(tk);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const mentors = users.filter((u) => u.role === 'mentor');
  const students = users.filter((u) => u.role === 'student');

  async function handleCreateBatch(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/admin/batches', {
        method: 'POST',
        body: JSON.stringify(newBatch),
      });
      setNewBatch({ name: '', start_date: '', end_date: '' });
      setNotice('Batch created successfully');
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCreateUser(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          ...newUser,
          batch_id: newUser.batch_id ? Number(newUser.batch_id) : null,
          mentor_id: newUser.mentor_id ? Number(newUser.mentor_id) : null,
        }),
      });
      setNewUser({ name: '', email: '', password: '', role: 'student', batch_id: '', mentor_id: '' });
      setNotice(
        res.user.intern_id
          ? `Student created with Intern ID ${res.user.intern_id}`
          : `${res.user.role} account created`
      );
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleAssignStudent(e) {
    e.preventDefault();
    if (!assignModal) return;
    setError('');
    try {
      await apiFetch(`/api/admin/students/${assignModal.id}/assign`, {
        method: 'PATCH',
        body: JSON.stringify({
          batch_id: assignModal.batch_id ? Number(assignModal.batch_id) : null,
          mentor_id: assignModal.mentor_id ? Number(assignModal.mentor_id) : null,
        }),
      });
      setAssignModal(null);
      setNotice('Student assignment updated');
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggleUserStatus(u) {
    try {
      await apiFetch(`/api/admin/users/${u.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Admin Console</h1>
          <p className="text-sm text-slate-500">Manage batches, mentors, interns, and portal-wide progress</p>
        </div>
        <div className="flex gap-2 bg-white p-1 rounded-xl border border-slate-200 shadow-xs">
          {[
            ['overview', 'Overview'],
            ['users', 'Users & Allocation'],
            ['batches', 'Batches'],
            ['tasks', 'All Tasks & Overdue'],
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

      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard icon={Users} label="Total Interns" value={overview.totalStudents} color="indigo" />
            <StatCard icon={UserCheck} label="Mentors" value={overview.totalMentors} color="emerald" />
            <StatCard icon={Layers} label="Active Batches" value={overview.totalBatches} color="sky" />
            <StatCard icon={AlertTriangle} label="Overdue Assignments" value={overview.overdueCount} color="rose" />
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6">
            <h2 className="text-base font-semibold text-slate-800 mb-3 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              Overdue Work Across All Batches
            </h2>
            {tasksData.overdueList.length === 0 ? (
              <p className="text-sm text-slate-500">No overdue assignments right now.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2 pr-4">Intern ID</th>
                      <th className="py-2 pr-4">Student</th>
                      <th className="py-2 pr-4">Task</th>
                      <th className="py-2 pr-4">Mentor</th>
                      <th className="py-2">Due Date (IST)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tasksData.overdueList.map((item) => (
                      <tr key={item.assignment_id}>
                        <td className="py-2.5 pr-4 font-mono text-xs text-slate-600">{item.intern_id}</td>
                        <td className="py-2.5 pr-4 font-medium text-slate-800">{item.student_name}</td>
                        <td className="py-2.5 pr-4">
                          #{item.task_number} — {item.task_title}
                        </td>
                        <td className="py-2.5 pr-4 text-slate-600">{item.mentor_name}</td>
                        <td className="py-2.5 text-rose-600 font-medium">{formatIST(item.due_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleCreateUser} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 h-fit">
            <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
              <Plus className="w-4 h-4 text-indigo-600" /> Create Account
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Role</label>
              <select
                value={newUser.role}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="student">Student (Intern)</option>
                <option value="mentor">Mentor</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={newUser.name}
                onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g. Kavya Reddy"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
              <input
                type="email"
                required
                value={newUser.email}
                onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="kavya@spirex.org"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Temporary Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="Min 6 characters"
              />
            </div>

            {newUser.role === 'student' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Assign Batch</label>
                  <select
                    value={newUser.batch_id}
                    onChange={(e) => setNewUser({ ...newUser, batch_id: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="">— Select Batch —</option>
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Assign Mentor</label>
                  <select
                    value={newUser.mentor_id}
                    onChange={(e) => setNewUser({ ...newUser, mentor_id: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="">— Select Mentor —</option>
                    {mentors.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium cursor-pointer"
            >
              Create Account
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 overflow-x-auto">
            <h2 className="text-base font-semibold text-slate-800 mb-4">All Accounts ({users.length})</h2>
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-3">Name / ID</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Batch / Mentor</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 pr-3">
                      <div className="font-medium text-slate-900">{u.name}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                      {u.intern_id && (
                        <span className="inline-block mt-0.5 text-[11px] font-mono bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded">
                          {u.intern_id}
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-3 capitalize">
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-600">
                      {u.role === 'student' ? (
                        <>
                          <div>Batch: {u.batch_name || 'Unassigned'}</div>
                          <div>Mentor: {u.mentor_name || 'Unassigned'}</div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          u.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {u.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 space-x-2">
                      {u.role === 'student' && (
                        <button
                          onClick={() =>
                            setAssignModal({
                              id: u.id,
                              name: u.name,
                              batch_id: u.batch_id || '',
                              mentor_id: u.mentor_id || '',
                            })
                          }
                          className="text-xs text-indigo-600 hover:underline font-medium cursor-pointer"
                        >
                          Allocate
                        </button>
                      )}
                      {u.role !== 'admin' && (
                        <button
                          onClick={() => toggleUserStatus(u)}
                          className="text-xs text-slate-500 hover:underline cursor-pointer"
                        >
                          {u.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'batches' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleCreateBatch} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 h-fit">
            <h2 className="text-base font-semibold text-slate-800">Create New Batch</h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Batch Name</label>
              <input
                type="text"
                required
                value={newBatch.name}
                onChange={(e) => setNewBatch({ ...newBatch, name: e.target.value })}
                placeholder="e.g. 2027-Spring-01"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Start Date</label>
              <input
                type="date"
                required
                value={newBatch.start_date}
                onChange={(e) => setNewBatch({ ...newBatch, start_date: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">End Date</label>
              <input
                type="date"
                required
                value={newBatch.end_date}
                onChange={(e) => setNewBatch({ ...newBatch, end_date: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium cursor-pointer"
            >
              Create Batch
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="text-base font-semibold text-slate-800 mb-4">Batches ({batches.length})</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {batches.map((b) => (
                <div key={b.id} className="rounded-lg border border-slate-200 p-4">
                  <div className="font-semibold text-slate-900">{b.name}</div>
                  <div className="text-xs text-slate-500 mt-1">
                    {b.start_date} → {b.end_date}
                  </div>
                  <div className="mt-3 text-xs font-medium text-indigo-700 bg-indigo-50 inline-block px-2 py-0.5 rounded">
                    {b.student_count} Interns
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'tasks' && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 overflow-x-auto">
          <h2 className="text-base font-semibold text-slate-800 mb-4 flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-indigo-600" /> All Tasks Across Mentors
          </h2>
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Title</th>
                <th className="py-2 pr-3">Mentor</th>
                <th className="py-2 pr-3">Due (IST)</th>
                <th className="py-2 pr-3">Assigned</th>
                <th className="py-2 pr-3">Approved</th>
                <th className="py-2">Overdue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tasksData.tasks.map((t) => (
                <tr key={t.id}>
                  <td className="py-2.5 pr-3 font-mono text-xs">#{t.task_number}</td>
                  <td className="py-2.5 pr-3 font-medium text-slate-900">{t.title}</td>
                  <td className="py-2.5 pr-3 text-slate-600">{t.mentor_name}</td>
                  <td className="py-2.5 pr-3 text-xs text-slate-600">{formatIST(t.due_at)}</td>
                  <td className="py-2.5 pr-3">{t.assigned_count}</td>
                  <td className="py-2.5 pr-3 text-emerald-700 font-medium">{t.approved_count}</td>
                  <td className="py-2.5 text-rose-600 font-medium">{t.overdue_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {assignModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleAssignStudent} className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-semibold text-slate-900">Allocate {assignModal.name}</h3>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Batch</label>
              <select
                value={assignModal.batch_id}
                onChange={(e) => setAssignModal({ ...assignModal, batch_id: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">— Unassigned —</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Mentor</label>
              <select
                value={assignModal.mentor_id}
                onChange={(e) => setAssignModal({ ...assignModal, mentor_id: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">— Unassigned —</option>
                {mentors.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAssignModal(null)}
                className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-sm bg-indigo-600 text-white font-medium hover:bg-indigo-700 cursor-pointer"
              >
                Save Allocation
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function StatCard({ icon: Icon, label, value, color }) {
  const colors = {
    indigo: 'bg-indigo-50 text-indigo-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    sky: 'bg-sky-50 text-sky-600',
    rose: 'bg-rose-50 text-rose-600',
  };
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 flex items-center gap-4">
      <div className={`p-3 rounded-xl ${colors[color]}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <div className="text-2xl font-bold text-slate-900">{value}</div>
        <div className="text-xs font-medium text-slate-500">{label}</div>
      </div>
    </div>
  );
}
