import { useState } from 'react';
import toast from 'react-hot-toast';

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

// Unpaid applications have no entry here and are not shown.
// Processing, ready and collected only occur on older applications; collected ones
// show no label and can be processed like any other.
const STATUSES = {
  paid: { label: 'New', badge: 'bg-yellow-100 text-yellow-800' },
  processing: { label: 'Processing', badge: 'bg-blue-100 text-blue-800' },
  ready: { label: 'Ready to collect', badge: 'bg-indigo-100 text-indigo-800' },
  collected: {},
  dispatched: { label: 'Dispatched', badge: 'bg-green-100 text-green-800' },
};

const formatDate = (value) => (
  value ? new Date(value).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '—'
);

// The calendar date in India as YYYY-MM-DD, which is what date inputs use
const indiaDate = (value) => (
  new Date(new Date(value).getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10)
);

const inputClass = 'mt-1.5 w-full border border-slate-300 bg-white p-3 text-sm rounded-lg text-slate-900 outline-none focus:ring-1 focus:ring-[#002147] focus:border-[#002147]';

const DispatchModal = ({ application, token, onClose, onSaved }) => {
  const today = indiaDate(Date.now());
  const [trackingId, setTrackingId] = useState(application.trackingId || '');
  const [dispatchDate, setDispatchDate] = useState(application.dispatchedAt ? indiaDate(application.dispatchedAt) : today);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/physical-certificates/${application._id}/dispatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ trackingId, dispatchDate })
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.message || 'Something went wrong');
        setSaving(false);
        return;
      }
      if (data.emailSent) toast.success('Dispatched. The student has been emailed.');
      else toast.error('Dispatch details saved, but the email could not be sent.', { duration: 8000 });
      onClose();
      onSaved();
    } catch (err) {
      toast.error('Could not reach the server');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dispatch-title"
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-7 py-5">
          <div>
            <h3 id="dispatch-title" className="text-lg font-bold text-slate-900">Dispatch Certificate</h3>
            <p className="text-sm text-slate-500">Enter the Speed Post details. They will be emailed to the student.</p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="text-2xl leading-none text-slate-400 hover:text-slate-700">
            &times;
          </button>
        </div>

        <div className="space-y-5 px-7 py-5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            <p className="font-mono font-semibold text-slate-800">{application.applicationNo}</p>
            <p>{application.candidateName} (Roll No: {application.rollNo})</p>
            <p>Email: {application.contact?.email}</p>
            <p>Paid on {formatDate(application.paidAt)}</p>
          </div>

          <label className="block text-sm font-semibold text-slate-700">
            Speed Post Tracking ID <span className="text-red-500">*</span>
            <input
              type="text"
              required
              autoFocus
              autoComplete="off"
              maxLength={20}
              placeholder="e.g. EE123456789IN"
              value={trackingId}
              onChange={(e) => setTrackingId(e.target.value.toUpperCase())}
              className={`${inputClass} font-mono`}
            />
          </label>

          <label className="block text-sm font-semibold text-slate-700">
            Date of Dispatch <span className="text-red-500">*</span>
            <input
              type="date"
              required
              max={today}
              value={dispatchDate}
              onChange={(e) => setDispatchDate(e.target.value)}
              className={inputClass}
            />
          </label>
        </div>

        <div className="flex justify-end gap-3 px-7 pb-6">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-slate-200 px-5 py-2.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#002147] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#12427a] disabled:opacity-50"
          >
            {saving ? 'Sending...' : 'Confirm & Send Email'}
          </button>
        </div>
      </form>
    </div>
  );
};

const ApplicationAction = ({ application, onProcess }) => {
  if (application.status === 'dispatched') {
    return (
      <div className="space-y-1 whitespace-nowrap text-xs">
        <p>Dispatched {formatDate(application.dispatchedAt)}</p>
        {!application.dispatchEmailSentAt && <p className="font-semibold text-red-600">Email not sent</p>}
        <button onClick={onProcess} className="font-semibold text-[#002147] underline hover:text-[#12427a]">
          Edit / resend email
        </button>
      </div>
    );
  }

  return (
    <button
      onClick={onProcess}
      className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700"
    >
      Process
    </button>
  );
};

const AdminPhysicalCertificates = ({ applications, token, onChange }) => {
  const [processing, setProcessing] = useState(null); // the application in the modal
  const visible = applications.filter((a) => STATUSES[a.status]);

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold text-slate-800">Certificates</h2>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left">
          <thead className="bg-slate-50 border-b">
            <tr>
              {['Application', 'Student', 'Certificate', 'Contact', 'Payment', 'Action'].map((heading) => (
                <th key={heading} className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {visible.map((a) => (
              <tr key={a._id} className="align-top text-sm text-slate-600">
                <td className="px-5 py-3">
                  {/* The Speed Post ID the admin entered; blank until then */}
                  {a.trackingId && <p className="font-mono font-semibold text-slate-800">{a.trackingId}</p>}
                  <p className="text-xs text-slate-500 mb-1">Applied {formatDate(a.createdAt)}</p>
                  {STATUSES[a.status].label && (
                    <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${STATUSES[a.status].badge}`}>
                      {STATUSES[a.status].label}
                    </span>
                  )}
                </td>
                <td className="px-5 py-3">
                  <p className="font-semibold text-slate-800">{a.candidateName}</p>
                  <p className="text-xs">Roll No: {a.rollNo}</p>
                  {a.enrolmentNo && <p className="text-xs">Enrolment: {a.enrolmentNo}</p>}
                </td>
                <td className="px-5 py-3">
                  <p className="font-semibold text-slate-800">{a.certificateType === 'degree' ? 'Degree' : 'Diploma'}</p>
                  <p className="text-xs">{[a.courseName, a.subject, a.semester].filter(Boolean).join(' / ')}</p>
                  <p className="text-xs">No: {a.certificateNo || 'Not generated yet'}</p>
                </td>
                <td className="px-5 py-3 min-w-[200px]">
                  <p className="font-semibold text-slate-800">{a.contact?.fullName}</p>
                  <p className="text-xs">{a.contact?.phone}</p>
                  <p className="text-xs">{a.contact?.email}</p>
                </td>
                <td className="px-5 py-3 whitespace-nowrap">
                  <p className="font-semibold text-slate-800">₹{a.amount}</p>
                  {a.paidAt && <p className="text-xs">Paid {formatDate(a.paidAt)}</p>}
                  {a.paymentId && <p className="text-xs font-mono">{a.paymentId}</p>}
                </td>
                <td className="px-5 py-3">
                  <ApplicationAction application={a} onProcess={() => setProcessing(a)} />
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan="6" className="p-12 text-center text-slate-400">No paid applications yet</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {processing && (
        <DispatchModal
          application={processing}
          token={token}
          onClose={() => setProcessing(null)}
          onSaved={onChange}
        />
      )}
    </div>
  );
};

export default AdminPhysicalCertificates;
