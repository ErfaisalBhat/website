import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

const GROUPS = [
  { title: 'Diploma', physical: 'diplomaPhysical', online: 'diplomaOnline' },
  { title: 'Degree', physical: 'degreePhysical', online: 'degreeOnline' },
];
const FEE_KEYS = GROUPS.flatMap(({ physical, online }) => [physical, online]);

// The inputs hold text, so that a field can be empty while it is being edited
const toForm = (fees) => Object.fromEntries(FEE_KEYS.map((key) => [key, String(fees[key])]));

const FeeInput = ({ label, hint, value, onChange }) => (
  <label className="block text-xs font-semibold text-slate-700">
    {label}
    <div className="mt-1.5 flex items-center rounded-lg border border-slate-300 bg-white focus-within:border-[#002147] focus-within:ring-1 focus-within:ring-[#002147]">
      <span className="pl-3 text-sm font-normal text-slate-500">₹</span>
      <input
        type="number"
        required
        min="0"
        max="100000"
        step="1"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg bg-transparent p-2.5 text-sm font-normal text-slate-900 outline-none"
      />
    </div>
    <span className="mt-1 block text-[11px] font-normal text-slate-500">{hint}</span>
  </label>
);

const AdminCertificateFees = ({ token }) => {
  const [form, setForm] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch(`${API_URL}/api/admin/certificate-fees`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setForm(toForm(await res.json()));
      } catch (err) {
        console.error('Error fetching certificate fees:', err);
        setLoadFailed(true);
      }
    };
    load();
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/certificate-fees`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(Object.fromEntries(FEE_KEYS.map((key) => [key, Number(form[key])])))
      });
      const data = await res.json();
      if (res.ok) {
        setForm(toForm(data));
        toast.success('Fees saved');
      } else {
        toast.error(data.message || 'Could not save the fees');
      }
    } catch (err) {
      toast.error('Could not reach the server');
    } finally {
      setSaving(false);
    }
  };

  const setFee = (key) => (value) => setForm((current) => ({ ...current, [key]: value }));

  return (
    <div className="bg-white p-5 md:p-6 rounded-xl border border-slate-200">
      <h2 className="text-xl font-semibold tracking-tight text-slate-900 mb-1">Certificate Fees</h2>
      <p className="text-xs text-slate-500 mb-5">New fees apply to students as soon as you save.</p>

      {loadFailed && <p role="alert" className="text-sm text-red-700">Could not load the fees. Please refresh the page.</p>}
      {!form && !loadFailed && <p className="text-sm text-slate-500">Loading...</p>}

      {form && (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {GROUPS.map(({ title, physical, online }) => (
              <fieldset key={title} className="rounded-xl border border-slate-200 p-5 space-y-4">
                <legend className="px-2 text-sm font-semibold text-slate-900">{title}</legend>
                <FeeInput
                  label="Physical certificate"
                  hint="Enter 0 to stop taking applications."
                  value={form[physical]}
                  onChange={setFee(physical)}
                />
                <FeeInput
                  label="Online certificate"
                  hint="Charged once 180 days have passed since the result. Enter 0 to keep downloads free."
                  value={form[online]}
                  onChange={setFee(online)}
                />
              </fieldset>
            ))}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full bg-[#002147] text-white py-2.5 rounded-lg font-semibold text-sm hover:bg-[#12427a] transition-all shadow-sm disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Fees'}
          </button>
        </form>
      )}
    </div>
  );
};

export default AdminCertificateFees;
